(function () {
  const DICT = {
    es: {
      // Generales / Cabecera
      navHome: "Inicio",
      navWhitepaper: "Whitepaper",
      navLegal: "Aviso Legal",
      subtitleProd: "Dinero autónomo e inmutable respaldado en ETH nativo",
      subtitleDev: "Laboratorio Privado Anvil • Simulador y Consola de Pruebas",
      connectWallet: "Conectar Billetera",
      disconnect: "Desconectar",
      refresh: "Refrescar",
      rpcSettings: "RPC",
      rpcModalTitle: "Configuración de Nodo RPC (Lectura)",
      rpcModalHint: "Puedes usar tu propio nodo o proveedor RPC público para consultar datos directamente de la blockchain.",
      saveRpc: "Guardar RPC",
      resetRpc: "Restaurar",
      connected: "Conectado",
      readOnly: "Solo lectura",
      disconnected: "Desconectado",
      error: "Error",
      txPending: "Tx pendiente...",
      wrongNetwork: "Red incorrecta en tu billetera (actual: {actual}). Cambia a {expected} (Chain ID {expectedId}).",
      switchNetwork: "Cambiar red",
      contractLabel: "Contrato",
      viewExplorer: "Ver en explorador",

      // KPIs superiores
      kpiFloor: "Precio Piso Contable",
      kpiSolvency: "Estado de Solvencia",
      kpiWallet: "Tu Balance",
      solventOk: "SOLVENTE",
      solventFull: "SOLVENTE (VERIFICADO)",
      solventAlert: "ALERTA CONTABLE",
      connectToSeeBal: "Conecta tu billetera para operar",
      supplyShort: "Supply: {supply} BALT",
      bankRunShort: "Cobertura de retiros: {pct}%",
      stakedShort: "En staking: {staked} BALT",

      // Pestañas
      tabSwap: "Swap",
      tabLoans: "Préstamos",
      tabStaking: "Staking",
      tabSimulator: "Simulador",
      tabSolvency: "Solvencia y Keepers",

      // Swap
      swapTitle: "Swap Integrado (Mint +3% / Burn -2%)",
      slippageLabel: "Tolerancia de Slippage (%)",
      mintLabel: "Acuñar BALT (enviar ETH nativo)",
      mintPlaceholder: "Cantidad en ETH (ej. 2.0)",
      mintBtn: "Comprar BALT",
      burnLabel: "Quemar BALT (recibir ETH nativo)",
      burnPlaceholder: "Cantidad en BALT",
      burnBtn: "Vender BALT",
      previewEnterEth: "Vista previa: ingresa ETH",
      previewEnterBalt: "Vista previa: ingresa BALT",
      previewMintFmt: "Recibirás ≈ {out} BALT | Prima 3%: {fee} ETH",
      previewBurnFmt: "Recibirás ≈ {out} ETH | Comisión 2%: {fee} ETH",
      invalidAmount: "Monto inválido",

      // Staking
      stakingTitle: "Staking de Rendimiento Real (ETH Nativo • ventana móvil 7d)",
      streamActive: "Activo: {rate} ETH/día ({hours}h rest.)",
      streamInactive: "Stream inactivo",
      earnedLabel: "Recompensa Acumulada",
      shareFmt: "Participación: {pct}%",
      poolLabel: "Pool Global de Staking",
      poolSubFmt: "Reservado: {res} | Devengado: {acc}",
      stakeLabel: "Hacer Stake (mínimo 0.05 ETH en valor piso)",
      stakePlaceholder: "BALT a bloquear en staking",
      stakeBtn: "Stake",
      advStakeFor: "Avanzado: stakeFor (beneficiario tercero opcional)",
      beneficiaryPlaceholder: "0x... (vacío = tu cuenta)",
      unstakeLabel: "Retirar Stake (parcial debe mantener ≥ 0.05 ETH o retirar 100%)",
      unstakePlaceholder: "BALT a retirar",
      unstakeBtn: "Unstake",
      claimBtn: "Cobrar ETH",
      exitBtn: "Salir Completo (Exit)",
      advStakingTo: "Avanzado: enviar a otro destinatario (claimRewardsTo / exitTo)",

      // Préstamos
      loansTitle: "Préstamos Renovables sin Oráculos (90% LTV)",
      minColBadge: "Min colateral: {min} ETH piso",
      loansNoteHtml:
        "<strong>Condiciones:</strong> recibes el <strong>90%</strong> del valor piso inicial en ETH nativo. " +
        "Interés lineal: <strong>0.0556%/día sobre lo prestado</strong> · ~<strong>1.67%/mes</strong> · " +
        "<strong>10% a 180 días</strong> (~20.28% APR simple; 0.05%/día sobre valor piso) — pagas solo los segundos usados (mín. 1 día). " +
        "Plazo de <strong>180 días renovables</strong> indefinidamente. Al renovar o repagar se suma un colchón de +1 hora topado a <code>maxInterest</code>; el contrato reembolsa el exceso al wei.",
      borrowPlaceholder: "Colateral en BALT (mínimo equivalente a {min} ETH)",
      borrowBtn: "Abrir Préstamo",
      borrowEstEmpty: "Principal estimado: -",
      borrowEstFmt: "Valor piso: {floor} ETH → Principal 90%: {prin} ETH {mark}",
      belowMinMark: "(debajo del mínimo)",
      advBorrowFor: "Avanzado: borrowFor (prestatario titular opcional)",
      onlyMyLoans: "Solo mis préstamos",
      thId: "ID",
      thBorrower: "Prestatario",
      thCollateral: "Colateral (BALT)",
      thPrincipal: "Principal (ETH)",
      thInterest: "Interés Actual",
      thTotalDue: "Total a Pagar",
      thStatus: "Estado / Vencimiento",
      thActions: "Acciones",
      youTag: "TÚ",
      expiredTag: "VENCIDO",
      renewBtn: "Renovar (+180d)",
      repayBtn: "Repagar",
      liquidateSingleBtn: "Liquidar (1%)",
      noLoansEver: "Todavía no se han abierto préstamos.",
      noMyLoans: "No tienes préstamos activos con esta cuenta.",
      noActiveLoans: "No hay préstamos activos (total histórico: {total}).",
      noConnLoans: "Sin conexión o sin préstamos activos.",

      // Simulador de Looping
      simTitle: "Calculadora Visual de Looping (Simulador Ilustrativo)",
      simBadge: "Techo teórico: 7.64× piso (7.87× bruto)",
      simNote:
        "Proyección ilustrativa usando el precio piso y colateral mínimo vigentes. Asume precio piso constante durante la apertura (en la práctica tus primas elevan el piso) y descuenta prima de entrada (3%), interés diario (0.05%/día sobre colateral) y comisión de salida (2%).",
      simInitEth: "Capital inicial (ETH)",
      simLoops: "Vueltas de préstamo:",
      simDays: "Horizonte (días)",
      simGrowth: "Crecimiento estimado del Piso (%)",
      simRemintLast: "Re-acuñar el último principal prestado como BALT libre (máxima exposición)",
      simMinWarn: "Tope alcanzado: la siguiente vuelta cae debajo del mínimo ({min} ETH)",
      simExposure: "Exposición Total en BALT",
      simMultFmt: "{mult}× capital ({balt} BALT)",
      simDebt: "Deuda Principal + Interés",
      simIntFmt: "Interés ({days}d): {int} ETH",
      simBreakeven: "Break-Even Precio Piso",
      simFeesFmt: "Primas entrada (3%): {fees} ETH",
      simPnl: "PnL Neto Simulado (tras burn 2%)",
      simRoiFmt: "ROI: {roi}% (final: {final} ETH)",
      simBarTitle: "Composición de la posición abierta",
      simBarLegend: "Capital neto {eq}% | Deuda {debt}% | Primas {fee}%",
      simDetails: "Ver desglose paso a paso por vuelta (mint → borrow)",
      simThStep: "Vuelta",
      simThEthIn: "ETH Ingresado",
      simThFee: "Prima 3%",
      simThFloor: "Valor Piso",
      simThBalt: "BALT",
      simThBorrowed: "Préstamo 90% (ETH)",
      simStepFree: "{step} (libre)",
      simStepFinalFree: "Final (libre)",
      simEnterEth: "Ingresa un capital inicial en ETH.",

      // Solvencia y Keepers
      solvencyTitle: "Prueba de Solvencia en Vivo",
      mFloorLabel: "Precio Piso Contable (floorPrice)",
      mSupplySub: "Supply: {sup} BALT (Colateral: {col})",
      mTotalBackingLabel: "Respaldo Contable Total (R + B)",
      mLiquidVsBorrowed: "Líquido: {liq} | Prestado: {bor}",
      mPhysicalLabel: "Balance Físico vs Obligaciones",
      mObligations: "R + Staking: {obl} | Excedente: {exc}",
      mBankRunLabel: "Cobertura ante Retiros Masivos",
      mBankRunSub: "Margen: +{buf} ETH | Inv10: {inv10}",
      keeperTitle: "Keepers (Minería de Mantenimiento • 1% Propina)",
      keeperExpired: "Préstamos vencidos detectados:",
      keeperTip: "Propina total estimada:",
      keeperNone: "Ninguno",
      keeperBatchBtn: "Liquidar Lote ({n})",
      keeperBatchSliceBtn: "Liquidar Lote ({n} de {total})",

      // Dev / Anvil
      devModeLabel: "Modo de Conexión",
      devModeAnvil: "Anvil Local (RPC)",
      devModeWallet: "MetaMask / Rabby (EIP-1193)",
      devRpcLabel: "RPC Anvil",
      devContractLabel: "Contrato Basaltum",
      devConnectBtn: "Conectar",
      devAccountTitle: "Cuenta Activa (Anvil)",
      devWalletTitle: "Billetera EIP-1193",
      devSelectActor: "Cambiar actor Anvil (usuarios, terceros pagadores o keepers)",
      devWalletConnected: "Billetera conectada:",
      devEthBal: "ETH Disponible",
      devBaltBal: "BALT Libre",
      devStakedBal: "BALT en Staking",
      devTimeTitle: "Reloj EVM (Anvil Time Travel)",
      devBlockFmt: "Bloque #{num} • {dt}",
      devDay1: "+1 día",
      devDay2: "+2 días",
      devDay7: "+7 días (fin stream)",
      devDay179: "+179 días",
      devDay181: "+181 días (vencer)",
      devCustomDaysPlaceholder: "Días personalizados (ej. 10)",
      devAdvanceBtn: "Adelantar días",
      devTimeHint: "Envía evm_increaseTime y evm_mine directo al RPC local (funciona también en modo billetera).",
      devLogTitle: "Registro de Operaciones y Eventos",
      devClearLog: "Limpiar",
      devAcctPrefix: "Cuenta #{idx}",

      // Mensajes de transacción / errores
      errNoWallet: "No se detectó MetaMask, Rabby ni otra billetera EIP-1193 en este navegador.",
      errConnectFirst: "Conecta primero tu billetera para firmar transacciones.",
      errWrongNetwork: "Cambia tu billetera a la red {name} (Chain ID {id}) antes de operar.",
      errUserRejected: "Transacción rechazada por el usuario en la billetera.",
      errInvalidAddr: "Dirección de contrato inválida.",
      errNoCode: "No hay contrato desplegado en {addr} para Chain ID {id}.",
      errInvalidBeneficiary: "Dirección de beneficiario inválida.",
      errEnterValue: "Ingresa un valor válido en {field}.",
      errInvalidNum: "Formato numérico inválido en {field} (solo positivos, máx. 18 decimales).",
      errGreaterZero: "{field} debe ser mayor a 0.",
      errPositiveDays: "Ingresa una cantidad positiva de días.",
      errRevert: "Revert del contrato: {detail}",
      msgPreparing: "Preparando {label}...",
      msgSent: "Tx enviada ({label}): {hash}... esperando confirmación...",
      msgSuccess: "{label} confirmada | gas={gas} | piso={before} → {after}",
      msgError: "Error en {label}: {err}",
      msgTimeMoved: "Reloj Anvil adelantado {days} días",
      msgRpcSaved: "RPC actualizado a {rpc}",
      errInvalidRpcUrl: "URL RPC inválida (debe iniciar con https:// o http://).",
      prevPage: "← Anterior",
      nextPage: "Siguiente →",
      pageOf: "Página {page} / {total} ({count} activos)",
      loanWindowFmt: "Rango IDs: #{start}–#{end}",
      olderIds: "← IDs anteriores",
      newerIds: "IDs recientes →",
      wrongRpcNetwork: "El nodo RPC está en otra red (actual: {actual}). Se esperaba {expected} (Chain ID {expectedId}).",
      noMyLoansInWindow: "No tienes préstamos activos en el rango #{start}–#{end}. Usa ← IDs anteriores / IDs recientes → para revisar otros rangos.",
      noActiveLoansInWindow: "No hay préstamos activos en el rango #{start}–#{end}. Usa ← IDs anteriores / IDs recientes → para revisar otros rangos.",
      scanPartialTag: "(parcial)"
    },
    en: {
      // General / Header
      navHome: "Home",
      navWhitepaper: "Whitepaper",
      navLegal: "Legal & Risks",
      subtitleProd: "Autonomous, immutable currency backed by native ETH",
      subtitleDev: "Private Anvil Lab • Simulator & Testing Console",
      connectWallet: "Connect Wallet",
      disconnect: "Disconnect",
      refresh: "Refresh",
      rpcSettings: "RPC",
      rpcModalTitle: "Read RPC Node Settings",
      rpcModalHint: "Use your own node or any public RPC endpoint to query on-chain state directly.",
      saveRpc: "Save RPC",
      resetRpc: "Reset",
      connected: "Connected",
      readOnly: "Read-only",
      disconnected: "Disconnected",
      error: "Error",
      txPending: "Tx pending...",
      wrongNetwork: "Wrong wallet network (current: {actual}). Switch to {expected} (Chain ID {expectedId}).",
      switchNetwork: "Switch network",
      contractLabel: "Contract",
      viewExplorer: "View on explorer",

      // Top KPIs
      kpiFloor: "Accounting Floor Price",
      kpiSolvency: "Solvency Status",
      kpiWallet: "Your Balance",
      solventOk: "SOLVENT",
      solventFull: "SOLVENT (VERIFIED)",
      solventAlert: "ACCOUNTING ALERT",
      connectToSeeBal: "Connect wallet to interact",
      supplyShort: "Supply: {supply} BALT",
      bankRunShort: "Bank-run coverage: {pct}%",
      stakedShort: "Staked: {staked} BALT",

      // Tabs
      tabSwap: "Swap",
      tabLoans: "Loans",
      tabStaking: "Staking",
      tabSimulator: "Simulator",
      tabSolvency: "Solvency & Keepers",

      // Swap
      swapTitle: "Built-in Swap (Mint +3% / Burn -2%)",
      slippageLabel: "Slippage Tolerance (%)",
      mintLabel: "Mint BALT (send native ETH)",
      mintPlaceholder: "Amount in ETH (e.g. 2.0)",
      mintBtn: "Buy BALT",
      burnLabel: "Burn BALT (receive native ETH)",
      burnPlaceholder: "Amount in BALT",
      burnBtn: "Sell BALT",
      previewEnterEth: "Preview: enter ETH",
      previewEnterBalt: "Preview: enter BALT",
      previewMintFmt: "You receive ≈ {out} BALT | 3% fee: {fee} ETH",
      previewBurnFmt: "You receive ≈ {out} ETH | 2% fee: {fee} ETH",
      invalidAmount: "Invalid amount",

      // Staking
      stakingTitle: "Real-Yield Staking (Native ETH • 7d rolling stream)",
      streamActive: "Active: {rate} ETH/day ({hours}h left)",
      streamInactive: "Stream inactive",
      earnedLabel: "Accrued Rewards",
      shareFmt: "Pool share: {pct}%",
      poolLabel: "Global Staking Pool",
      poolSubFmt: "Reserved: {res} | Accrued: {acc}",
      stakeLabel: "Stake BALT (min 0.05 ETH floor value)",
      stakePlaceholder: "BALT to stake",
      stakeBtn: "Stake",
      advStakeFor: "Advanced: stakeFor (optional third-party beneficiary)",
      beneficiaryPlaceholder: "0x... (empty = your account)",
      unstakeLabel: "Unstake BALT (partial must keep ≥ 0.05 ETH or withdraw 100%)",
      unstakePlaceholder: "BALT to unstake",
      unstakeBtn: "Unstake",
      claimBtn: "Claim ETH",
      exitBtn: "Full Exit",
      advStakingTo: "Advanced: send to another recipient (claimRewardsTo / exitTo)",

      // Loans
      loansTitle: "Oracle-Free Renewable Loans (90% LTV)",
      minColBadge: "Min collateral: {min} ETH floor",
      loansNoteHtml:
        "<strong>Terms:</strong> receive <strong>90%</strong> of initial floor value in native ETH. " +
        "Linear interest: <strong>0.0556%/day on principal</strong> · ~<strong>1.67%/month</strong> · " +
        "<strong>10% over 180 days</strong> (~20.28% simple APR; 0.05%/day on floor value) — pay only for seconds used (min 1 day). " +
        "<strong>180-day renewable</strong> terms indefinitely. Renew/repay adds a +1 hour interest buffer capped at <code>maxInterest</code>; exact excess is refunded to the wei.",
      borrowPlaceholder: "BALT collateral (min equivalent to {min} ETH)",
      borrowBtn: "Open Loan",
      borrowEstEmpty: "Estimated principal: -",
      borrowEstFmt: "Floor value: {floor} ETH → 90% Principal: {prin} ETH {mark}",
      belowMinMark: "(below minimum)",
      advBorrowFor: "Advanced: borrowFor (optional loan owner)",
      onlyMyLoans: "Only my loans",
      thId: "ID",
      thBorrower: "Borrower",
      thCollateral: "Collateral (BALT)",
      thPrincipal: "Principal (ETH)",
      thInterest: "Current Interest",
      thTotalDue: "Total Due",
      thStatus: "Status / Maturity",
      thActions: "Actions",
      youTag: "YOU",
      expiredTag: "EXPIRED",
      renewBtn: "Renew (+180d)",
      repayBtn: "Repay",
      liquidateSingleBtn: "Liquidate (1%)",
      noLoansEver: "No loans have been opened yet.",
      noMyLoans: "No active loans for this account.",
      noActiveLoans: "No active loans (historical total: {total}).",
      noConnLoans: "Disconnected or no active loans.",

      // Looping Simulator
      simTitle: "Visual Looping Calculator (Illustrative Simulator)",
      simBadge: "Theoretical cap: 7.64× floor (7.87× gross)",
      simNote:
        "Illustrative projection using live floor price and minimum collateral. Assumes constant floor price during entry loops (in practice your mint fees slightly raise the floor) and deducts entry fees (3%), daily interest (0.05%/day on collateral), and exit fee (2%).",
      simInitEth: "Initial Capital (ETH)",
      simLoops: "Borrow loops:",
      simDays: "Horizon (days)",
      simGrowth: "Estimated Floor Growth (%)",
      simRemintLast: "Re-mint final borrowed principal as free BALT (max exposure)",
      simMinWarn: "Cap reached: next loop drops below minimum ({min} ETH)",
      simExposure: "Total BALT Exposure",
      simMultFmt: "{mult}× capital ({balt} BALT)",
      simDebt: "Principal Debt + Interest",
      simIntFmt: "Interest ({days}d): {int} ETH",
      simBreakeven: "Floor Price Break-Even",
      simFeesFmt: "Entry fees (3%): {fees} ETH",
      simPnl: "Simulated Net PnL (after 2% burn)",
      simRoiFmt: "ROI: {roi}% (final: {final} ETH)",
      simBarTitle: "Open position breakdown",
      simBarLegend: "Net equity {eq}% | Debt {debt}% | Fees {fee}%",
      simDetails: "View step-by-step loop breakdown (mint → borrow)",
      simThStep: "Loop",
      simThEthIn: "ETH In",
      simThFee: "3% Fee",
      simThFloor: "Floor Value",
      simThBalt: "BALT",
      simThBorrowed: "90% Loan (ETH)",
      simStepFree: "{step} (free)",
      simStepFinalFree: "Final (free)",
      simEnterEth: "Enter initial capital in ETH.",

      // Solvency & Keepers
      solvencyTitle: "Live Proof of Solvency",
      mFloorLabel: "Accounting Floor Price (floorPrice)",
      mSupplySub: "Supply: {sup} BALT (Collateral: {col})",
      mTotalBackingLabel: "Total Accounting Backing (R + B)",
      mLiquidVsBorrowed: "Liquid: {liq} | Borrowed: {bor}",
      mPhysicalLabel: "Physical Balance vs Liabilities",
      mObligations: "R + Staking: {obl} | Excess: {exc}",
      mBankRunLabel: "Bank-Run Coverage",
      mBankRunSub: "Buffer: +{buf} ETH | Inv10: {inv10}",
      keeperTitle: "Keepers (Maintenance Mining • 1% Tip)",
      keeperExpired: "Expired loans detected:",
      keeperTip: "Estimated total tip:",
      keeperNone: "None",
      keeperBatchBtn: "Liquidate Batch ({n})",
      keeperBatchSliceBtn: "Liquidate Batch ({n} of {total})",

      // Dev / Anvil
      devModeLabel: "Connection Mode",
      devModeAnvil: "Local Anvil (RPC)",
      devModeWallet: "MetaMask / Rabby (EIP-1193)",
      devRpcLabel: "Anvil RPC",
      devContractLabel: "Basaltum Contract",
      devConnectBtn: "Connect",
      devAccountTitle: "Active Account (Anvil)",
      devWalletTitle: "EIP-1193 Wallet",
      devSelectActor: "Switch Anvil actor (users, third-party payers, or keepers)",
      devWalletConnected: "Connected wallet:",
      devEthBal: "Available ETH",
      devBaltBal: "Free BALT",
      devStakedBal: "Staked BALT",
      devTimeTitle: "EVM Clock (Anvil Time Travel)",
      devBlockFmt: "Block #{num} • {dt}",
      devDay1: "+1 day",
      devDay2: "+2 days",
      devDay7: "+7 days (end stream)",
      devDay179: "+179 days",
      devDay181: "+181 days (expire)",
      devCustomDaysPlaceholder: "Custom days (e.g. 10)",
      devAdvanceBtn: "Advance days",
      devTimeHint: "Sends evm_increaseTime & evm_mine directly to local RPC (also works in wallet mode).",
      devLogTitle: "Operations & Events Log",
      devClearLog: "Clear",
      devAcctPrefix: "Account #{idx}",

      // Tx messages / errors
      errNoWallet: "No MetaMask, Rabby, or EIP-1193 wallet detected in this browser.",
      errConnectFirst: "Connect your wallet first to sign transactions.",
      errWrongNetwork: "Switch your wallet to {name} (Chain ID {id}) before transacting.",
      errUserRejected: "Transaction rejected by user in wallet.",
      errInvalidAddr: "Invalid contract address.",
      errNoCode: "No contract deployed at {addr} on Chain ID {id}.",
      errInvalidBeneficiary: "Invalid beneficiary address.",
      errEnterValue: "Enter a valid value for {field}.",
      errInvalidNum: "Invalid numeric format in {field} (positive numbers only, max 18 decimals).",
      errGreaterZero: "{field} must be greater than 0.",
      errPositiveDays: "Enter a positive number of days.",
      errRevert: "Contract revert: {detail}",
      msgPreparing: "Preparing {label}...",
      msgSent: "Tx sent ({label}): {hash}... awaiting confirmation...",
      msgSuccess: "{label} confirmed | gas={gas} | floor={before} → {after}",
      msgError: "Error in {label}: {err}",
      msgTimeMoved: "Anvil clock advanced {days} days",
      msgRpcSaved: "RPC updated to {rpc}",
      errInvalidRpcUrl: "Invalid RPC URL (must start with https:// or http://).",
      prevPage: "← Prev",
      nextPage: "Next →",
      pageOf: "Page {page} / {total} ({count} active)",
      loanWindowFmt: "ID range: #{start}–#{end}",
      olderIds: "← Older IDs",
      newerIds: "Newer IDs →",
      wrongRpcNetwork: "RPC node is on the wrong network (current: {actual}). Expected {expected} (Chain ID {expectedId}).",
      noMyLoansInWindow: "No active loans for this account in range #{start}–#{end}. Use ← Older IDs / Newer IDs → to check other ranges.",
      noActiveLoansInWindow: "No active loans in range #{start}–#{end}. Use ← Older IDs / Newer IDs → to check other ranges.",
      scanPartialTag: "(partial)"
    }
  };

  let currentLang = localStorage.getItem("balt_lang") || (navigator.language?.startsWith("es") ? "es" : "en");
  if (!DICT[currentLang]) currentLang = "es";

  function t(key, vars = {}) {
    let str = (DICT[currentLang] && DICT[currentLang][key]) || DICT.es[key] || key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
    return str;
  }

  function applyDom(root = document) {
    document.documentElement.lang = currentLang;
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = t(el.getAttribute("data-i18n"));
    });
    root.querySelectorAll("[data-i18n-html]").forEach((el) => {
      el.innerHTML = t(el.getAttribute("data-i18n-html"));
    });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.placeholder = t(el.getAttribute("data-i18n-placeholder"));
    });
    const toggle = document.getElementById("langToggle");
    if (toggle) {
      toggle.textContent = currentLang === "es" ? "ES | EN" : "EN | ES";
    }
  }

  function setLang(lang) {
    if (!DICT[lang]) return;
    currentLang = lang;
    localStorage.setItem("balt_lang", lang);
    applyDom();
    window.dispatchEvent(new CustomEvent("basaltum:langchange", { detail: lang }));
  }

  function toggleLang() {
    setLang(currentLang === "es" ? "en" : "es");
  }

  function getLang() {
    return currentLang;
  }

  window.BasaltumI18n = { t, applyDom, setLang, toggleLang, getLang };
})();