#!/usr/bin/env bash
set -euo pipefail

: "${RPC_URL:?Falta definir RPC_URL}"
: "${CONTRACT:?Falta definir CONTRACT}"

if ! [[ "$CONTRACT" =~ ^0x[0-9a-fA-F]{40}$ ]]; then
    echo "[keeper] Error: CONTRACT debe ser una direccion hex valida (0x + 40 caracteres)." >&2
    exit 1
fi
CONTRACT_LC=$(printf '%s' "$CONTRACT" | tr '[:upper:]' '[:lower:]')

TX_RPC_URL="${TX_RPC_URL:-$RPC_URL}"
SCAN_PAGE_SIZE="${SCAN_PAGE_SIZE:-200}"
MAX_BATCH_SIZE="${MAX_BATCH_SIZE:-15}"
PROFIT_MARGIN_PCT="${PROFIT_MARGIN_PCT:-150}"
MAX_GAS_MULTIPLIER="${MAX_GAS_MULTIPLIER:-2}"
GAS_LIMIT_BUFFER_PCT="${GAS_LIMIT_BUFFER_PCT:-130}"
RPC_TIMEOUT="${RPC_TIMEOUT:-30}"
TX_TIMEOUT="${TX_TIMEOUT:-120}"
PRIORITY_FEE_EXPLICIT=0
if [[ -n "${PRIORITY_FEE_WEI:-}" ]]; then
    PRIORITY_FEE_EXPLICIT=1
fi
PRIORITY_FEE_WEI="${PRIORITY_FEE_WEI:-100000000}"
STATE_FILE="${STATE_FILE:-.keeper_watermark_${CONTRACT_LC}}"
LOCK_FILE="${LOCK_FILE:-.keeper_lock_${CONTRACT_LC}}"

if ! [[ "$SCAN_PAGE_SIZE" =~ ^[0-9]+$ ]] || (( SCAN_PAGE_SIZE < 1 || SCAN_PAGE_SIZE > 500 )); then
    echo "[keeper] Error: SCAN_PAGE_SIZE debe ser un entero entre 1 y 500." >&2
    exit 1
fi

if ! [[ "$MAX_BATCH_SIZE" =~ ^[0-9]+$ ]] || (( MAX_BATCH_SIZE < 1 || MAX_BATCH_SIZE > 50 )); then
    echo "[keeper] Error: MAX_BATCH_SIZE debe ser un entero entre 1 y 50." >&2
    exit 1
fi

if ! [[ "$PROFIT_MARGIN_PCT" =~ ^[0-9]+$ ]] || (( PROFIT_MARGIN_PCT < 100 )); then
    echo "[keeper] Error: PROFIT_MARGIN_PCT debe ser un entero >= 100." >&2
    exit 1
fi

if ! [[ "$MAX_GAS_MULTIPLIER" =~ ^[0-9]+$ ]] || (( MAX_GAS_MULTIPLIER < 1 )); then
    echo "[keeper] Error: MAX_GAS_MULTIPLIER debe ser un entero >= 1." >&2
    exit 1
fi

if ! [[ "$PRIORITY_FEE_WEI" =~ ^[0-9]+$ ]]; then
    echo "[keeper] Error: PRIORITY_FEE_WEI debe ser un entero >= 0." >&2
    exit 1
fi

if ! [[ "$RPC_TIMEOUT" =~ ^[0-9]+$ ]] || (( RPC_TIMEOUT < 1 )); then
    echo "[keeper] Error: RPC_TIMEOUT debe ser un entero >= 1." >&2
    exit 1
fi

if ! [[ "$TX_TIMEOUT" =~ ^[0-9]+$ ]] || (( TX_TIMEOUT < 1 )); then
    echo "[keeper] Error: TX_TIMEOUT debe ser un entero >= 1." >&2
    exit 1
fi

if ! [[ "$GAS_LIMIT_BUFFER_PCT" =~ ^[0-9]+$ ]] || (( GAS_LIMIT_BUFFER_PCT < 100 || GAS_LIMIT_BUFFER_PCT > 300 )); then
    echo "[keeper] Error: GAS_LIMIT_BUFFER_PCT debe ser un entero entre 100 y 300." >&2
    exit 1
fi

# Prefer Foundry encrypted keystore (KEEPER_ACCOUNT) in production; allow raw key for Anvil via env
WALLET_ARGS=()
if [[ -n "${KEEPER_ACCOUNT:-}" ]]; then
    unset ETH_PRIVATE_KEY
    WALLET_ARGS+=(--account "$KEEPER_ACCOUNT")
    if [[ -n "${KEEPER_PASSWORD_FILE:-}" ]]; then
        if [[ ! -f "$KEEPER_PASSWORD_FILE" ]]; then
            echo "[keeper] Error: KEEPER_PASSWORD_FILE no existe: $KEEPER_PASSWORD_FILE" >&2
            exit 1
        fi
        PW_PERM=$(stat -c '%a' "$KEEPER_PASSWORD_FILE")
        if [[ "$PW_PERM" != "600" && "$PW_PERM" != "400" ]]; then
            echo "[keeper] Error: permisos inseguros ($PW_PERM) en $KEEPER_PASSWORD_FILE; ejecuta chmod 600." >&2
            exit 1
        fi
        WALLET_ARGS+=(--password-file "$KEEPER_PASSWORD_FILE")
    elif [[ ! -t 0 ]]; then
        echo "[keeper] Error: KEEPER_PASSWORD_FILE es obligatorio al usar KEEPER_ACCOUNT en modo no interactivo." >&2
        exit 1
    fi
elif [[ -n "${KEEPER_PRIVATE_KEY:-}" ]]; then
    export ETH_PRIVATE_KEY="$KEEPER_PRIVATE_KEY"
else
    echo "[keeper] Error: define KEEPER_ACCOUNT (produccion) o KEEPER_PRIVATE_KEY (local)." >&2
    exit 1
fi

# Temporary stderr capture file so warnings never corrupt stdout/JSON
ERR_TMP=$(mktemp)
trap 'rm -f "$ERR_TMP"' EXIT

# Single-instance lock
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
    echo "[keeper] Otra instancia ya esta ejecutandose para $CONTRACT_LC. Saliendo."
    exit 0
fi

if [[ -n "${KEEPER_PASSWORD_FILE:-}" || -n "${KEEPER_PRIVATE_KEY:-}" ]]; then
    if ! KEEPER_ADDR=$(timeout "$RPC_TIMEOUT" cast wallet address "${WALLET_ARGS[@]}" 2>"$ERR_TMP"); then
        echo "[keeper] ERROR obteniendo direccion del keeper: $(cat "$ERR_TMP")" >&2
        exit 1
    fi
else
    if ! KEEPER_ADDR=$(cast wallet address "${WALLET_ARGS[@]}" 2>"$ERR_TMP"); then
        echo "[keeper] ERROR obteniendo direccion del keeper: $(cat "$ERR_TMP")" >&2
        exit 1
    fi
fi
LIQUIDATED_TOPIC=$(cast sig-event "LoanLiquidated(uint256,address,uint256,uint256)" | tr '[:upper:]' '[:lower:]')

if ! NEXT_ID_HEX=$(timeout "$RPC_TIMEOUT" cast call "$CONTRACT" "nextLoanId()" --rpc-url "$RPC_URL" 2>"$ERR_TMP"); then
    echo "[keeper] ERROR de RPC consultando nextLoanId(): $(cat "$ERR_TMP")" >&2
    exit 1
fi
NEXT_ID=$(python3 -c '
import sys
h = sys.argv[1].strip().removeprefix("0x")
if len(h) != 64:
    raise SystemExit(f"[keeper] ERROR: respuesta ABI invalida en nextLoanId() (revisa CONTRACT/RPC): {sys.argv[1]}")
print(int(h, 16))
' "$NEXT_ID_HEX")

if [[ "$NEXT_ID" -eq 0 ]]; then
    echo "[keeper] No hay prestamos registrados todavia."
    exit 0
fi

LOW_WATERMARK=0
if [[ -f "$STATE_FILE" ]]; then
    LOW_WATERMARK=$(tr -d '[:space:]' < "$STATE_FILE")
fi

if [[ ! "$LOW_WATERMARK" =~ ^[0-9]+$ ]] || (( 10#$LOW_WATERMARK > 10#$NEXT_ID )); then
    LOW_WATERMARK=0
else
    LOW_WATERMARK=$((10#$LOW_WATERMARK))
fi

CURSOR="$LOW_WATERMARK"
NEW_WATERMARK="$LOW_WATERMARK"
WATERMARK_LOCKED=0
TOTAL_LIQUIDATED=0

while [[ "$CURSOR" -lt "$NEXT_ID" ]]; do
    if ! RAW_HEX=$(timeout "$RPC_TIMEOUT" cast call "$CONTRACT" \
        "getLiquidatableLoans(uint256,uint256)" \
        "$CURSOR" "$SCAN_PAGE_SIZE" \
        --rpc-url "$RPC_URL" 2>"$ERR_TMP"); then
        echo "[keeper] ERROR de RPC en getLiquidatableLoans($CURSOR, $SCAN_PAGE_SIZE): $(cat "$ERR_TMP")" >&2
        exit 1
    fi

    PARSED=$(python3 -c '
import sys
h = sys.argv[1].strip().removeprefix("0x")
if len(h) < 256:
    raise ValueError(f"Respuesta ABI inesperada: {sys.argv[1]}")
word = lambda i: int(h[i*64:(i+1)*64], 16)
arr_off = word(0) // 32
next_cursor = word(2)
first_active = word(3)
if len(h) < (arr_off + 1) * 64:
    raise ValueError(f"Offset ABI truncado en getLiquidatableLoans: len={len(h)}")
arr_len = word(arr_off)
if len(h) < (arr_off + 1 + arr_len) * 64:
    raise ValueError(f"Array ABI truncado en getLiquidatableLoans: len={len(h)}")
ids = [str(word(arr_off + 1 + i)) for i in range(arr_len)]
print(",".join(ids))
print(next_cursor)
print(first_active)
' "$RAW_HEX")

    IDS_CSV=$(printf '%s\n' "$PARSED" | sed -n '1p')
    NEXT_CURSOR=$(printf '%s\n' "$PARSED" | sed -n '2p')
    FIRST_ACTIVE=$(printf '%s\n' "$PARSED" | sed -n '3p')

    if [[ "$WATERMARK_LOCKED" -eq 0 ]]; then
        NEW_WATERMARK="$FIRST_ACTIVE"
        if [[ "$FIRST_ACTIVE" -lt "$NEXT_CURSOR" ]]; then
            WATERMARK_LOCKED=1
        fi
    fi

    if [[ -n "$IDS_CSV" ]]; then
        IFS=',' read -ra PAGE_IDS <<< "$IDS_CSV"
        TOTAL_IN_PAGE="${#PAGE_IDS[@]}"

        for ((offset = 0; offset < TOTAL_IN_PAGE; offset += MAX_BATCH_SIZE)); do
            SLICE=("${PAGE_IDS[@]:offset:MAX_BATCH_SIZE}")
            IFS=','
            BATCH="[${SLICE[*]}]"
            unset IFS

            # 1. Pre-flight simulation returning raw ABI hex for (liquidatedCount, totalTip)
            if ! SIM_HEX=$(timeout "$RPC_TIMEOUT" cast call "$CONTRACT" \
                "liquidateExpiredLoans(uint256[])" "$BATCH" \
                --from "$KEEPER_ADDR" \
                --rpc-url "$RPC_URL" 2>"$ERR_TMP"); then
                ERR_MSG=$(cat "$ERR_TMP")
                if grep -qiE "revert|custom error|LoanNotExpired" <<< "$ERR_MSG"; then
                    echo "[keeper] Lote $BATCH ya liquidado por terceros; continuando."
                    continue
                else
                    echo "[keeper] ERROR de RPC/red en simulacion de $BATCH: $ERR_MSG" >&2
                    exit 1
                fi
            fi

            LIVE_METRICS=$(python3 -c '
import sys
h = sys.argv[1].strip().removeprefix("0x")
if len(h) < 128:
    raise ValueError(f"Respuesta ABI inesperada en simulacion: {sys.argv[1]}")
count = int(h[0:64], 16)
tip = int(h[64:128], 16)
print(f"{count} {tip}")
' "$SIM_HEX")
            read -r LIVE_COUNT LIVE_TIP <<< "$LIVE_METRICS"

            if [[ "$LIVE_COUNT" -eq 0 || "$LIVE_TIP" -eq 0 ]]; then
                continue
            fi

            # 2. Gas estimation with separated stderr
            if ! GAS_EST_OUT=$(timeout "$RPC_TIMEOUT" cast estimate "$CONTRACT" \
                "liquidateExpiredLoans(uint256[])" "$BATCH" \
                --from "$KEEPER_ADDR" \
                --rpc-url "$RPC_URL" 2>"$ERR_TMP"); then
                ERR_MSG=$(cat "$ERR_TMP")
                if grep -qiE "revert|custom error|LoanNotExpired" <<< "$ERR_MSG"; then
                    echo "[keeper] Lote $BATCH liquidado antes de estimar gas; continuando."
                    continue
                else
                    echo "[keeper] ERROR de RPC/red en cast estimate de $BATCH: $ERR_MSG" >&2
                    exit 1
                fi
            fi

            GAS_EST=$(awk '{print $1}' <<< "$GAS_EST_OUT")
            if ! GAS_PRICE_OUT=$(timeout "$RPC_TIMEOUT" cast gas-price --rpc-url "$RPC_URL" 2>"$ERR_TMP"); then
                echo "[keeper] ERROR de RPC consultando gas-price: $(cat "$ERR_TMP")" >&2
                exit 1
            fi
            GAS_PRICE=$(awk '{print $1}' <<< "$GAS_PRICE_OUT")

            # 3. Profitability check + +25% baseFee cushion + bounded gasLimit & EIP-1559 fees
            PROFIT_CHECK=$(python3 -c '
import sys
tip = int(sys.argv[1])
gas_est = int(sys.argv[2])
gas_price = int(sys.argv[3])
margin = int(sys.argv[4])
max_mult = int(sys.argv[5])
prio_target = int(sys.argv[6])
prio_explicit = int(sys.argv[7])
gas_buf = int(sys.argv[8])

gas_limit = ((gas_est * gas_buf) // 100) + 40_000
est_cost = gas_est * gas_price
min_req = (est_cost * margin) // 100
max_profitable = (tip * 100) // (gas_est * margin) if gas_est > 0 else 0
if gas_price == 0:
    max_fee_cap = min(max_profitable, max(prio_target, 1_000_000_000))
    priority_fee = min(prio_target, max_fee_cap)
    profitable = 1 if (tip > 0 and max_profitable > 0 and max_fee_cap > 0) else 0
else:
    min_spike_cap = (gas_price * 125) // 100
    max_fee_cap = min(max_profitable, gas_price * max_mult)
    if prio_explicit == 1:
        priority_fee = min(prio_target, max_fee_cap)
    else:
        base_prio = min(prio_target, max_fee_cap, max(1, gas_price // 5))
        net_margin = max(0, tip - est_cost)
        dyn_prio = (net_margin // 20) // gas_est if gas_est > 0 else 0
        headroom = max(0, max_fee_cap - gas_price)
        priority_fee = min(max_fee_cap, max(base_prio, min(dyn_prio, headroom)))
    profitable = 1 if (tip >= min_req and max_profitable >= min_spike_cap and max_fee_cap > 0) else 0
print(f"{profitable} {est_cost} {max_fee_cap} {priority_fee} {gas_limit}")
' "$LIVE_TIP" "$GAS_EST" "$GAS_PRICE" "$PROFIT_MARGIN_PCT" "$MAX_GAS_MULTIPLIER" "$PRIORITY_FEE_WEI" "$PRIORITY_FEE_EXPLICIT" "$GAS_LIMIT_BUFFER_PCT")
            read -r IS_PROFITABLE EST_COST MAX_FEE_CAP PRIORITY_FEE GAS_LIMIT <<< "$PROFIT_CHECK"

            if [[ "$IS_PROFITABLE" -ne 1 ]]; then
                echo "[keeper] Lote $BATCH no rentable ahora (liveTip=$LIVE_TIP wei, estCost=$EST_COST wei, margen=${PROFIT_MARGIN_PCT}%)."
                continue
            fi

            # 4. Abort if keeper already has a pending tx in mempool (prevents duplicate sends / RBF collisions)
            if ! LATEST_NONCE=$(timeout "$RPC_TIMEOUT" cast nonce "$KEEPER_ADDR" --block latest --rpc-url "$RPC_URL" 2>"$ERR_TMP"); then
                echo "[keeper] ERROR de RPC consultando nonce latest: $(cat "$ERR_TMP")" >&2
                exit 1
            fi
            if ! PENDING_NONCE=$(timeout "$RPC_TIMEOUT" cast nonce "$KEEPER_ADDR" --block pending --rpc-url "$RPC_URL" 2>"$ERR_TMP"); then
                echo "[keeper] ERROR de RPC consultando nonce pending: $(cat "$ERR_TMP")" >&2
                exit 1
            fi
            LATEST_NONCE=$(awk '{print $1}' <<< "$LATEST_NONCE")
            PENDING_NONCE=$(awk '{print $1}' <<< "$PENDING_NONCE")
            if [[ "$LATEST_NONCE" =~ ^[0-9]+$ && "$PENDING_NONCE" =~ ^[0-9]+$ ]] && (( 10#$PENDING_NONCE > 10#$LATEST_NONCE )); then
                echo "[keeper] ERROR: tx pendiente en mempool (latest=$LATEST_NONCE, pending=$PENDING_NONCE); abortando para evitar duplicados." >&2
                exit 1
            fi

            echo "[keeper] Liquidando $BATCH ($LIVE_COUNT vivos | liveTip=$LIVE_TIP wei | gasEst=$GAS_EST | gasLimit=$GAS_LIMIT | maxFee=$MAX_FEE_CAP | prio=$PRIORITY_FEE)..."
            SEND_RC=0
            RECEIPT_JSON=$(timeout --foreground "$TX_TIMEOUT" cast send "$CONTRACT" \
                "liquidateExpiredLoans(uint256[])" "$BATCH" \
                --gas-limit "$GAS_LIMIT" \
                --gas-price "$MAX_FEE_CAP" \
                --priority-gas-price "$PRIORITY_FEE" \
                --rpc-url "$TX_RPC_URL" \
                "${WALLET_ARGS[@]}" \
                --json 2>"$ERR_TMP") || SEND_RC=$?

            if [[ "$SEND_RC" -ne 0 ]]; then
                if [[ "$SEND_RC" -eq 124 ]]; then
                    echo "[keeper] ERROR: timeout (${TX_TIMEOUT}s) esperando confirmacion de $BATCH (la tx puede seguir pendiente en mempool)." >&2
                    exit 1
                fi
                ERR_MSG=$(cat "$ERR_TMP")
                COMBINED_ERR="${ERR_MSG}"$'\n'"${RECEIPT_JSON:-}"
                if grep -qiE "replacement transaction underpriced|nonce too low|already known" <<< "$COMBINED_ERR"; then
                    echo "[keeper] ERROR: conflicto de nonce/mempool para $BATCH (revisa tx pendiente): $COMBINED_ERR" >&2
                    exit 1
                elif grep -qiE "revert|custom error|LoanNotExpired|status.*0x0|transaction failed|less than block base fee" <<< "$COMBINED_ERR"; then
                    echo "[keeper] Transaccion descartada/revertida para $BATCH; continuando."
                    continue
                else
                    echo "[keeper] ERROR de RPC/saldo en cast send para $BATCH (rc=$SEND_RC): $COMBINED_ERR" >&2
                    exit 1
                fi
            fi

            METRICS=$(python3 -c '
import json, sys
topic0 = sys.argv[1].lower()
contract = sys.argv[2].lower()
r = json.loads(sys.argv[3])
status = r.get("status")
ok = status in ("0x1", 1, True)
gas_used = int(r.get("gasUsed", "0x0"), 16) if isinstance(r.get("gasUsed"), str) else int(r.get("gasUsed", 0))
eff_price = int(r.get("effectiveGasPrice", "0x0"), 16) if isinstance(r.get("effectiveGasPrice"), str) else int(r.get("effectiveGasPrice", 0))
actual_cost = gas_used * eff_price
count = 0
actual_tip = 0
if ok:
    for l in r.get("logs", []):
        if l.get("address", "").lower() != contract:
            continue
        topics = l.get("topics", [])
        if topics and topics[0].lower() == topic0:
            count += 1
            data = l.get("data", "0x")[2:]
            if len(data) >= 128:
                actual_tip += int(data[64:128], 16)
net = actual_tip - actual_cost
print(f"{count} {gas_used} {eff_price} {actual_cost} {actual_tip} {net}")
' "$LIQUIDATED_TOPIC" "$CONTRACT" "$RECEIPT_JSON")
            read -r EXEC_COUNT GAS_USED EFF_PRICE ACTUAL_COST ACTUAL_TIP NET_PROFIT <<< "$METRICS"
            echo "[keeper] Confirmados=$EXEC_COUNT | gasReal=$GAS_USED (est=$GAS_EST) | costoReal=$ACTUAL_COST wei | tipReal=$ACTUAL_TIP wei | neto=$NET_PROFIT wei"
            TOTAL_LIQUIDATED=$((TOTAL_LIQUIDATED + EXEC_COUNT))
        done
    fi

    if (( NEXT_CURSOR <= CURSOR )); then
        echo "[keeper] ERROR: NEXT_CURSOR ($NEXT_CURSOR) no avanzo respecto a CURSOR ($CURSOR); abortando sin guardar watermark." >&2
        exit 1
    fi
    CURSOR="$NEXT_CURSOR"
done

# Atomic watermark persistence (only reached if no RPC errors occurred)
TMP_STATE="${STATE_FILE}.tmp.$$"
printf '%s\n' "$NEW_WATERMARK" > "$TMP_STATE"
mv -f "$TMP_STATE" "$STATE_FILE"

echo "[keeper] Ciclo terminado. Liquidados reales: $TOTAL_LIQUIDATED | LOW_WATERMARK=$NEW_WATERMARK / $NEXT_ID"