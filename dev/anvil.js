(function () {
  const MAX_KEEPER_BATCH = 40;
  const LOAN_RPC_CHUNK = 25;
  const MULTICALL_BATCH_SIZE = 100;
  const LOAN_SCAN_WINDOW = 200;
  const LOANS_PER_PAGE = 20;
  const ETH_GAS_BUFFER = 5000000000000000n;
  const ETH_GAS_BUFFER_LOW = 500000000000000n;
  const { t, applyDom, toggleLang, getLang } = window.BasaltumI18n;
  const $ = (id) => document.getElementById(id);

  let refreshSeq = 0;
  let mintPreviewSeq = 0;
  let burnPreviewSeq = 0;

  function debounce(fn, ms = 180) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  }

  const state = {
    mode: "anvil",
    connState: "disconnected",
    provider: null,
    chainId: 0n,
    abi: null,
    iface: null,
    contractRead: null,
    contractAddr: "",
    accounts: [],
    selectedAccount: "",
    useMulticall: false,
    keeperWatermark: 0n,
    loanPage: 1,
    loanWindowEnd: null,
    txPending: false,
    walletListenersAttached: false,
    snap: null
  };

  function setConnState(key) {
    state.connState = key;
    const el = $("connStatus");
    el.textContent = t(key);
    el.className = key === "connected" ? "badge ok" : "badge err";
  }

  function showBanner(msg) {
    const b = $("banner");
    if (!msg) { b.classList.add("hidden"); return; }
    b.textContent = msg;
    b.classList.remove("hidden");
  }

  function log(msg, type = "info") {
    const box = $("logBox");
    const ts = new Date().toLocaleTimeString();
    const line = document.createElement("div");
    line.className = `log-${type}`;
    line.textContent = `[${ts}] ${msg}`;
    box.prepend(line);
  }

  function fmt(wei, dec = 6) {
    const s = ethers.formatEther(wei ?? 0n);
    const [i, d = ""] = s.split(".");
    const cut = d.slice(0, dec).replace(/0+$/, "");
    return cut ? `${i}.${cut}` : i;
  }

  function shortAddr(a) {
    return a ? `${a.slice(0, 6)}...${a.slice(-4)}` : "-";
  }

  function parseDecimalWei(raw, fieldLabel) {
    const cleaned = (raw || "").trim().replace(",", ".");
    if (!cleaned) throw new Error(t("errEnterValue", { field: fieldLabel }));
    if (!/^\d+(\.\d{1,18})?$/.test(cleaned)) {
      throw new Error(t("errInvalidNum", { field: fieldLabel }));
    }
    const val = ethers.parseEther(cleaned);
    if (val <= 0n) throw new Error(t("errGreaterZero", { field: fieldLabel }));
    return val;
  }

  function decodeError(err) {
    const data = err?.data || err?.info?.error?.data || err?.error?.data;
    if (data && typeof data === "string" && data.startsWith("0x") && state.iface) {
      try {
        const parsed = state.iface.parseError(data);
        if (parsed) {
          const args = parsed.args?.length ? `(${parsed.args.map((x) => x.toString()).join(", ")})` : "()";
          return t("errRevert", { detail: `${parsed.name}${args}` });
        }
      } catch {}
    }
    if (err?.code === "ACTION_REJECTED" || err?.code === 4001) return t("errUserRejected");
    return err?.shortMessage || err?.reason || err?.message || String(err);
  }

  function setTxButtons(disabled) {
    $("txBusyBadge").classList.toggle("hidden", !disabled);
    const liqLen = state.snap?.liquidatableIds?.length || 0;
    document.querySelectorAll(".tx-btn").forEach((btn) => {
      if (btn.id === "btnBatchLiq") btn.disabled = disabled || liqLen === 0;
      else btn.disabled = disabled;
    });
  }

  function fillPct(inputId, sourceKey, pct) {
    const rawBal = state.snap?.[sourceKey] || 0n;
    if (rawBal === 0n) return;
    let base = rawBal;
    if (sourceKey === "userEth") {
      const tenth = rawBal / 10n;
      const reserve = tenth > ETH_GAS_BUFFER
        ? ETH_GAS_BUFFER
        : (tenth > ETH_GAS_BUFFER_LOW ? tenth : ETH_GAS_BUFFER_LOW);
      base = rawBal > reserve ? rawBal - reserve : 0n;
    }
    if (base === 0n) return;
    const val = pct === 100 ? base : (base * BigInt(pct)) / 100n;
    if (val === 0n) return;
    $(inputId).value = ethers.formatEther(val);
    $(inputId).dispatchEvent(new Event("input"));
  }

  function updateModeUI() {
    const mode = $("connMode").value;
    $("anvilAccountWrap").classList.toggle("hidden", mode === "wallet");
    $("walletAccountWrap").classList.toggle("hidden", mode !== "wallet");
    $("accountCardTitle").textContent = mode === "wallet" ? t("devWalletTitle") : t("devAccountTitle");
    $("btnConnect").textContent = mode === "wallet" ? t("connectWallet") : t("devConnectBtn");
  }

  function populateAccountSelect() {
    const sel = $("accountSelect");
    sel.innerHTML = "";
    state.accounts.forEach((acc, idx) => {
      const opt = document.createElement("option");
      opt.value = acc;
      opt.textContent = `${t("devAcctPrefix", { idx })} — ${acc}`;
      if (acc === state.selectedAccount) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function attachWalletListeners() {
    if (state.walletListenersAttached || !window.ethereum) return;
    state.walletListenersAttached = true;

    window.ethereum.on("accountsChanged", (accs) => {
      if (state.mode !== "wallet") return;
      if (!accs || !accs.length) {
        ++refreshSeq;
        state.selectedAccount = "";
        if (state.snap) {
          state.snap.userEth = 0n;
          state.snap.userBalt = 0n;
          state.snap.userStaked = 0n;
          state.snap.userEarned = 0n;
        }
        $("walletAddrDisplay").textContent = "-";
        $("userEth").textContent = "-";
        $("userBalt").textContent = "-";
        $("userStaked").textContent = "-";
        $("userEarned").textContent = "-";
        $("userShare").textContent = t("shareFmt", { pct: "0.00" });
        setConnState("disconnected");
        renderLoansTable();
        return;
      }
      state.selectedAccount = ethers.getAddress(accs[0]);
      $("walletAddrDisplay").textContent = state.selectedAccount;
      setConnState("connected");
      log(`Wallet account -> ${shortAddr(state.selectedAccount)}`, "info");
      refresh();
    });

    window.ethereum.on("chainChanged", () => {
      if (state.mode !== "wallet") return;
      connect();
    });
  }

  async function loadAbi() {
    const res = await fetch("../frontend/abi.json");
    if (!res.ok) throw new Error("Missing ../frontend/abi.json");
    const artifact = await res.json();
    state.abi = artifact.abi;
    state.iface = new ethers.Interface(artifact.abi);
  }

  async function connect() {
    let provider = null;
    try {
      showBanner("");
      if (!state.abi) await loadAbi();

      const mode = $("connMode").value;
      const contractAddr = $("contractAddr").value.trim();
      if (!ethers.isAddress(contractAddr)) throw new Error(t("errInvalidAddr"));

      localStorage.setItem("balt_dev_mode", mode);
      localStorage.setItem("balt_dev_addr", contractAddr);

      let nextAccount = state.selectedAccount;
      if (mode === "wallet") {
        if (!window.ethereum) throw new Error(t("errNoWallet"));
        attachWalletListeners();
        provider = new ethers.BrowserProvider(window.ethereum);
        const accs = await provider.send("eth_requestAccounts", []);
        if (!accs || !accs.length) throw new Error(t("errConnectFirst"));
        nextAccount = ethers.getAddress(accs[0]);
      } else {
        const rpcUrl = $("rpcUrl").value.trim();
        localStorage.setItem("balt_dev_rpc", rpcUrl);
        provider = new ethers.JsonRpcProvider(rpcUrl);
        const accounts = await provider.send("eth_accounts", []);
        if (!accounts.length) throw new Error("RPC returned no unlocked accounts.");
        state.accounts = accounts;
        if (!accounts.includes(nextAccount)) nextAccount = accounts[0];
      }

      const net = await provider.getNetwork();
      const code = await provider.getCode(contractAddr);
      if (!code || code === "0x") {
        throw new Error(t("errNoCode", { addr: contractAddr, id: net.chainId }));
      }

      if (state.provider instanceof ethers.JsonRpcProvider) {
        state.provider.destroy?.();
      }
      state.mode = mode;
      state.selectedAccount = nextAccount;
      if (mode === "wallet") {
        $("walletAddrDisplay").textContent = nextAccount;
      } else {
        populateAccountSelect();
      }

      state.provider = provider;
      state.chainId = net.chainId;
      state.contractAddr = contractAddr;
      state.contractRead = new ethers.Contract(contractAddr, state.abi, provider);
      state.useMulticall = await window.BasaltumMulticall.detect(provider);
      state.keeperWatermark = 0n;
      state.loanPage = 1;
      state.loanWindowEnd = null;

      $("anvilTimeCard").classList.toggle("hidden", net.chainId !== 31337n);
      setConnState("connected");
      $("chainBadge").textContent = `Chain: ${net.chainId}`;
      log(`${t("connected")} (${mode}) | ${shortAddr(contractAddr)} | Chain ${net.chainId}`, "ok");
      await refresh();
    } catch (err) {
      if (provider instanceof ethers.JsonRpcProvider) {
        provider.destroy?.();
      }
      setConnState("error");
      const msg = decodeError(err);
      showBanner(msg);
      log(msg, "err");
    }
  }

  async function getWriteContract() {
    if (!state.provider || !state.contractAddr || !state.selectedAccount) {
      throw new Error(t("errConnectFirst"));
    }
    const signer = state.mode === "wallet"
      ? await state.provider.getSigner()
      : await state.provider.getSigner(state.selectedAccount);
    return new ethers.Contract(state.contractAddr, state.abi, signer);
  }

  async function scanAllLiquidatable(c, nextLoanId, tag) {
    if (state.keeperWatermark > nextLoanId) state.keeperWatermark = 0n;
    let cursor = state.keeperWatermark;
    let firstActiveGlobal = nextLoanId;
    let firstActiveLocked = false;
    const allIds = [];
    let totalTip = 0n;
    let activeTag = tag;
    const maxPages = 10;
    let pages = 0;

    while (cursor < nextLoanId && pages < maxPages) {
      let res;
      if (activeTag) {
        try {
          res = await c.getLiquidatableLoans(cursor, 200n, activeTag);
        } catch {
          activeTag = null;
          res = await c.getLiquidatableLoans(cursor, 200n);
        }
      } else {
        res = await c.getLiquidatableLoans(cursor, 200n);
      }
      const [ids, tip, nextScanId, firstActiveId] = res;
      if (!firstActiveLocked) {
        firstActiveGlobal = firstActiveId;
        if (firstActiveId < nextScanId) firstActiveLocked = true;
      }
      for (const id of ids) allIds.push(Number(id));
      totalTip += tip;
      if (nextScanId <= cursor) break;
      cursor = nextScanId;
      pages++;
    }
    if (firstActiveGlobal > state.keeperWatermark && firstActiveGlobal <= nextLoanId) {
      state.keeperWatermark = firstActiveGlobal;
    }
    return { allIds, totalTip, firstActiveGlobal, scanTruncated: cursor < nextLoanId };
  }

  async function refresh() {
    if (!state.contractRead || !state.selectedAccount) return;
    const seq = ++refreshSeq;
    try {
      const core = await window.BasaltumMulticall.fetchCoreSnapshot({
        provider: state.provider,
        contract: state.contractRead,
        contractAddr: state.contractAddr,
        userAddr: state.selectedAccount,
        iface: state.iface,
        useMulticall: state.useMulticall
      });

      const { allIds, totalTip, firstActiveGlobal, scanTruncated } = await scanAllLiquidatable(
        state.contractRead,
        core.nextLoanId,
        core.pinnedTag
      );

      const minId = Number(firstActiveGlobal);
      const maxId = Number(core.nextLoanId);
      let winEnd = state.loanWindowEnd !== null ? Math.min(state.loanWindowEnd, maxId) : maxId;
      if (winEnd < minId) winEnd = maxId;
      const winStart = Math.max(minId, winEnd - LOAN_SCAN_WINDOW);

      const activeLoans = await window.BasaltumMulticall.fetchLoansWindow({
        provider: state.provider,
        contract: state.contractRead,
        contractAddr: state.contractAddr,
        iface: state.iface,
        startId: winStart,
        endId: winEnd,
        useMulticall: state.useMulticall,
        batchSize: MULTICALL_BATCH_SIZE,
        fallbackChunk: LOAN_RPC_CHUNK,
        blockTag: core.pinnedTag
      });
      if (seq !== refreshSeq) return;

      state.snap = {
        ...core,
        liquidatableIds: allIds,
        totalTip,
        firstActiveGlobal,
        scanTruncated,
        activeLoans,
        loanWinStart: winStart,
        loanWinEnd: winEnd,
        loanMinId: minId,
        loanMaxId: maxId
      };

      renderAll();
    } catch (err) {
      log(decodeError(err), "err");
    }
  }

  function syncTableLabels() {
    document.querySelectorAll("table").forEach((table) => {
      const headers = Array.from(table.querySelectorAll("thead th")).map((th) =>
        th.textContent.trim()
      );
      if (!headers.length) return;
      table.querySelectorAll("tbody tr").forEach((tr) => {
        Array.from(tr.children).forEach((cell, idx) => {
          if (!cell.hasAttribute("colspan") && headers[idx]) {
            cell.setAttribute("data-label", headers[idx]);
          }
        });
      });
    });
  }

  function renderAll() {
    setConnState(state.connState);
    updateModeUI();
    if (state.mode === "anvil" && state.accounts.length) populateAccountSelect();
    const s = state.snap;
    if (!s) return;

    const dt = new Date(Number(s.nowTs) * 1000).toLocaleString();
    $("blockTimeBadge").textContent = t("devBlockFmt", { num: s.blockNumber, dt });
    $("userEth").textContent = `${fmt(s.userEth, 4)} ETH`;
    $("userBalt").textContent = `${fmt(s.userBalt, 4)} BALT`;
    $("userStaked").textContent = `${fmt(s.userStaked, 4)} BALT`;

    const totalBacking = s.backingReserve + s.totalBorrowed;
    const obligations = s.backingReserve + s.stakingEthReserved;
    const physicalExcess = s.physBal - obligations;
    const unlockedSupply = s.totalSupply - s.totalCollateralLocked;
    const unlockedLiability = s.totalSupply > 0n ? (unlockedSupply * totalBacking) / s.totalSupply : 0n;
    const bankRunBuffer = s.backingReserve - unlockedLiability;
    const inv10Ok = s.totalStaked > 0n || s.stakingEthReserved === s.totalAccruedRewards;
    const isSolvent = s.physBal >= obligations && s.backingReserve >= unlockedLiability && inv10Ok;
    const covPct = unlockedLiability > 0n ? Number((s.backingReserve * 10000n) / unlockedLiability) / 100 : 100;

    $("solvencyBadge").textContent = isSolvent ? t("solventFull") : t("solventAlert");
    $("solvencyBadge").className = isSolvent ? "badge ok" : "badge err";
    $("mFloor").textContent = `${fmt(s.floorPrice, 8)} ETH`;
    $("mSupply").textContent = t("mSupplySub", { sup: fmt(s.totalSupply, 2), col: fmt(s.totalCollateralLocked, 2) });
    $("mTotalBacking").textContent = `${fmt(totalBacking, 6)} ETH`;
    $("mLiquidVsBorrowed").textContent = t("mLiquidVsBorrowed", { liq: fmt(s.backingReserve, 4), bor: fmt(s.totalBorrowed, 4) });
    $("mPhysical").textContent = `${fmt(s.physBal, 6)} ETH`;
    $("mObligations").textContent = t("mObligations", { obl: fmt(obligations, 4), exc: fmt(physicalExcess, 6) });
    $("mBankRun").textContent = `${covPct.toFixed(2)}%`;
    $("mBankRun").style.color = bankRunBuffer >= 0n ? "var(--green)" : "var(--red)";
    $("mBankRunSub").textContent = t("mBankRunSub", { buf: fmt(bankRunBuffer, 4), inv10: inv10Ok ? "OK" : "FAIL" });

    $("userEarned").textContent = `${fmt(s.userEarned, 6)} ETH`;
    const sharePct = s.totalStaked > 0n ? Number((s.userStaked * 10000n) / s.totalStaked) / 100 : 0;
    $("userShare").textContent = t("shareFmt", { pct: sharePct.toFixed(2) });
    $("mTotalStaked").textContent = `${fmt(s.totalStaked, 2)} BALT`;
    $("mStakingEth").textContent = t("poolSubFmt", { res: fmt(s.stakingEthReserved, 5), acc: fmt(s.totalAccruedRewards, 5) });

    if (s.rewardRate > 0n && s.periodFinish > s.nowTs) {
      const remHours = Number(s.periodFinish - s.nowTs) / 3600;
      $("streamBadge").textContent = t("streamActive", { rate: fmt(s.rewardRate * 86400n, 4), hours: remHours.toFixed(1) });
      $("streamBadge").className = "badge ok";
    } else {
      $("streamBadge").textContent = t("streamInactive");
      $("streamBadge").className = "badge";
    }

    const minStr = fmt(s.minCollateral, 2);
    $("minColBadge").textContent = t("minColBadge", { min: minStr });
    $("borrowIn").placeholder = t("borrowPlaceholder", { min: minStr });
    renderLoansTable();

    $("keeperWatermark").textContent = `firstActiveId: ${s.firstActiveGlobal.toString()} / ${s.nextLoanId.toString()}${s.scanTruncated ? " " + t("scanPartialTag") : ""}`;
    const allIds = s.liquidatableIds;
    $("keeperIds").textContent = allIds.length
      ? `[${allIds.slice(0, 12).join(", ")}${allIds.length > 12 ? `, ... (+${allIds.length - 12})` : ""}]`
      : t("keeperNone");
    $("keeperTip").textContent = `${fmt(s.totalTip, 6)} ETH`;
    const batchLen = Math.min(allIds.length, MAX_KEEPER_BATCH);
    $("btnBatchLiq").textContent = allIds.length > MAX_KEEPER_BATCH
      ? t("keeperBatchSliceBtn", { n: batchLen, total: allIds.length })
      : t("keeperBatchBtn", { n: batchLen });
    $("btnBatchLiq").disabled = state.txPending || allIds.length === 0;

    updateMintPreview();
    updateBurnPreview();
    updateBorrowPreview();
    window.BasaltumCalculator.render({ floorPrice: s.floorPrice, minCollateral: s.minCollateral });
    syncTableLabels();
  }

  function renderLoansTable() {
    const tbody = $("loansBody");
    const pagBar = $("loansPagination");
    const winWrap = $("loansWindowWrap");
    const s = state.snap;

    if (!s) {
      pagBar.classList.add("hidden");
      tbody.innerHTML = `<tr><td colspan="8" style="color:var(--muted)">${t("noConnLoans")}</td></tr>`;
      return;
    }
    if (s.nextLoanId === 0n) {
      pagBar.classList.add("hidden");
      tbody.innerHTML = `<tr><td colspan="8" style="color:var(--muted)">${t("noLoansEver")}</td></tr>`;
      return;
    }

    const onlyMine = $("filterMyLoans").checked;
    const ordered = s.activeLoans.slice().sort((a, b) => b.id - a.id);
    const visible = onlyMine
      ? ordered.filter(({ loan }) => loan.borrower.toLowerCase() === state.selectedAccount.toLowerCase())
      : ordered;

    const totalPages = Math.max(1, Math.ceil(visible.length / LOANS_PER_PAGE));
    if (state.loanPage > totalPages) state.loanPage = totalPages;
    if (state.loanPage < 1) state.loanPage = 1;

    const hasOlder = s.loanWinStart > s.loanMinId;
    const hasNewer = s.loanWinEnd < s.loanMaxId;
    const showWin = hasOlder || hasNewer;
    const showPag = totalPages > 1 || showWin;

    pagBar.classList.toggle("hidden", !showPag);
    $("loansPageInfo").textContent = t("pageOf", { page: state.loanPage, total: totalPages, count: visible.length });
    $("btnLoansPrevPage").disabled = state.loanPage <= 1;
    $("btnLoansNextPage").disabled = state.loanPage >= totalPages;

    winWrap.classList.toggle("hidden", !showWin);
    if (showWin) {
      $("loansWindowInfo").textContent = t("loanWindowFmt", {
        start: s.loanWinStart,
        end: Math.max(s.loanWinStart, s.loanWinEnd - 1)
      });
      $("btnLoansOlderWin").disabled = !hasOlder;
      $("btnLoansNewerWin").disabled = !hasNewer;
    }

    if (!visible.length) {
      const winVars = { start: s.loanWinStart, end: Math.max(s.loanWinStart, s.loanWinEnd - 1) };
      const msg = onlyMine
        ? (showWin ? t("noMyLoansInWindow", winVars) : t("noMyLoans"))
        : (showWin ? t("noActiveLoansInWindow", winVars) : t("noActiveLoans", { total: s.nextLoanId.toString() }));
      tbody.innerHTML = `<tr><td colspan="8" style="color:var(--muted)">${msg}</td></tr>`;
      return;
    }

    const pageItems = visible.slice((state.loanPage - 1) * LOANS_PER_PAGE, state.loanPage * LOANS_PER_PAGE);
    tbody.innerHTML = pageItems.map(({ id, loan, debt }) => {
      const [principal, interest, totalDue] = debt;
      const expired = s.nowTs > loan.dueDate;
      const isMine = loan.borrower.toLowerCase() === state.selectedAccount.toLowerCase();
      const dueStr = new Date(Number(loan.dueDate) * 1000).toLocaleDateString(getLang());
      const daysLeft = (Number(loan.dueDate - s.nowTs) / 86400).toFixed(1);
      const dis = state.txPending ? "disabled" : "";

      const statusHtml = expired
        ? `<span class="badge err">${t("expiredTag")}</span>`
        : `<span class="badge ok">${daysLeft}d (${dueStr})</span>`;

      const actionsHtml = expired
        ? `<button class="green sm tx-btn" data-action="liq-single" data-id="${id}" ${dis}>${t("liquidateSingleBtn")}</button>`
        : `<div class="row" style="gap:6px;">
             <button class="sec sm tx-btn" data-action="extend" data-id="${id}" ${dis}>${t("renewBtn")}</button>
             <button class="sm tx-btn" data-action="repay" data-id="${id}" ${dis}>${t("repayBtn")}</button>
           </div>`;

      return `
        <tr>
          <td>#${id}</td>
          <td>${shortAddr(loan.borrower)} ${isMine ? `<span class="badge warn">${t("youTag")}</span>` : ""}</td>
          <td>${fmt(loan.collateral, 4)}</td>
          <td>${fmt(principal, 5)}</td>
          <td>${fmt(interest, 6)}</td>
          <td>${fmt(totalDue, 5)}</td>
          <td>${statusHtml}</td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    }).join("");
    syncTableLabels();
  }

  async function updateMintPreview() {
    const seq = ++mintPreviewSeq;
    const raw = $("mintEthIn").value.trim();
    if (!raw || !state.contractRead) { $("mintPreview").textContent = t("previewEnterEth"); return; }
    try {
      const ethIn = parseDecimalWei(raw, "ETH");
      const [out, fee] = await state.contractRead.previewMint(ethIn);
      if (seq !== mintPreviewSeq) return;
      $("mintPreview").textContent = t("previewMintFmt", { out: fmt(out, 4), fee: fmt(fee, 5) });
    } catch {
      if (seq === mintPreviewSeq) $("mintPreview").textContent = t("invalidAmount");
    }
  }

  async function updateBurnPreview() {
    const seq = ++burnPreviewSeq;
    const raw = $("burnBaltIn").value.trim();
    if (!raw || !state.contractRead) { $("burnPreview").textContent = t("previewEnterBalt"); return; }
    try {
      const baltIn = parseDecimalWei(raw, "BALT");
      const [out, fee] = await state.contractRead.previewBurn(baltIn);
      if (seq !== burnPreviewSeq) return;
      $("burnPreview").textContent = t("previewBurnFmt", { out: fmt(out, 5), fee: fmt(fee, 5) });
    } catch {
      if (seq === burnPreviewSeq) $("burnPreview").textContent = t("invalidAmount");
    }
  }

  function updateBorrowPreview() {
    const raw = $("borrowIn").value.trim();
    const s = state.snap;
    if (!raw || !s || !s.totalSupply) {
      $("borrowPreview").textContent = t("borrowEstEmpty");
      $("borrowPreview").style.color = "var(--muted)";
      return;
    }
    try {
      const col = parseDecimalWei(raw, "BALT");
      const floorVal = (col * (s.backingReserve + s.totalBorrowed)) / s.totalSupply;
      const prin = (floorVal * 9000n) / 10000n;
      const okMin = floorVal >= s.minCollateral;
      $("borrowPreview").textContent = t("borrowEstFmt", {
        floor: fmt(floorVal, 4),
        prin: fmt(prin, 4),
        mark: okMin ? "✓" : t("belowMinMark")
      });
      $("borrowPreview").style.color = okMin ? "var(--green)" : "var(--red)";
    } catch {
      $("borrowPreview").textContent = t("invalidAmount");
      $("borrowPreview").style.color = "var(--muted)";
    }
  }

  function applySlippage(amount) {
    const pct = parseFloat(($("slippagePct").value || "0.5").replace(",", "."));
    const bps = BigInt(Math.max(0, Math.min(5000, Math.round((Number.isFinite(pct) ? pct : 0.5) * 100))));
    return (amount * (10000n - bps)) / 10000n;
  }

  async function execTx(label, builder) {
    if (state.txPending) return;
    state.txPending = true;
    setTxButtons(true);
    try {
      const floorBefore = state.snap?.floorPrice || 0n;
      log(t("msgPreparing", { label }), "info");
      const tx = await builder();
      log(t("msgSent", { label, hash: tx.hash.slice(0, 12) }), "info");
      const rcpt = await tx.wait();
      await refresh();
      log(
        t("msgSuccess", {
          label,
          gas: rcpt.gasUsed.toString(),
          before: fmt(floorBefore, 8),
          after: fmt(state.snap?.floorPrice || 0n, 8)
        }),
        "ok"
      );
    } catch (err) {
      log(t("msgError", { label, err: decodeError(err) }), "err");
    } finally {
      state.txPending = false;
      setTxButtons(false);
    }
  }

  async function advanceTime(seconds) {
    if (!state.provider || state.chainId !== 31337n || state.txPending) return;
    state.txPending = true;
    setTxButtons(true);
    let tempRpc = null;
    try {
      const rpcProvider = state.mode === "wallet"
        ? (tempRpc = new ethers.JsonRpcProvider($("rpcUrl").value.trim() || "http://127.0.0.1:8545"))
        : state.provider;
      await rpcProvider.send("evm_increaseTime", [Math.floor(seconds)]);
      await rpcProvider.send("evm_mine", []);
      log(t("msgTimeMoved", { days: (seconds / 86400).toFixed(2) }), "info");
      await refresh();
    } catch (err) {
      log(decodeError(err), "err");
    } finally {
      tempRpc?.destroy?.();
      state.txPending = false;
      setTxButtons(false);
    }
  }

  const actions = {
    mint: () => execTx("mint", async () => {
      const ethIn = parseDecimalWei($("mintEthIn").value, "ETH");
      const c = await getWriteContract();
      const [out] = await c.previewMint(ethIn);
      return c.mint(applySlippage(out), { value: ethIn });
    }),
    burn: () => execTx("burn", async () => {
      const baltIn = parseDecimalWei($("burnBaltIn").value, "BALT");
      const c = await getWriteContract();
      const [out] = await c.previewBurn(baltIn);
      return c.burn(baltIn, applySlippage(out));
    }),
    borrow: () => execTx("borrow", async () => {
      const col = parseDecimalWei($("borrowIn").value, "BALT");
      const ben = $("borrowBeneficiary").value.trim();
      const c = await getWriteContract();
      if (ben) {
        if (!ethers.isAddress(ben)) throw new Error(t("errInvalidBeneficiary"));
        return c.borrowFor(col, ben);
      }
      return c.borrow(col);
    }),
    extend: (id) => execTx(`extendLoan(#${id})`, async () => {
      const c = await getWriteContract();
      const [[, maxInterest], [, interest]] = await Promise.all([c.getLoanTerms(id), c.getLoanDebt(id)]);
      const buf = (maxInterest / 4320n) + 1n;
      const sendVal = interest + buf > maxInterest ? maxInterest : interest + buf;
      return c.extendLoan(id, { value: sendVal });
    }),
    repay: (id) => execTx(`repay(#${id})`, async () => {
      const c = await getWriteContract();
      const [[principal, maxInterest], [, , totalDue]] = await Promise.all([c.getLoanTerms(id), c.getLoanDebt(id)]);
      const buf = (maxInterest / 4320n) + 1n;
      const maxTotal = principal + maxInterest;
      const sendVal = totalDue + buf > maxTotal ? maxTotal : totalDue + buf;
      return c.repay(id, { value: sendVal });
    }),
    liqSingle: (id) => execTx(`liquidate(#${id})`, async () => (await getWriteContract()).liquidateExpiredLoan(id)),
    liqBatch: () => {
      const batch = (state.snap?.liquidatableIds || []).slice(0, MAX_KEEPER_BATCH);
      if (!batch.length) return;
      execTx(`liquidateBatch(${batch.length})`, async () => (await getWriteContract()).liquidateExpiredLoans(batch));
    },
    stake: () => execTx("stake", async () => {
      const amt = parseDecimalWei($("stakeIn").value, "BALT");
      const ben = $("stakeBeneficiary").value.trim();
      const c = await getWriteContract();
      if (ben) {
        if (!ethers.isAddress(ben)) throw new Error(t("errInvalidBeneficiary"));
        return c.stakeFor(amt, ben);
      }
      return c.stake(amt);
    }),
    unstake: () => execTx("unstake", async () => (await getWriteContract()).unstake(parseDecimalWei($("unstakeIn").value, "BALT"))),
    claim: () => execTx("claimRewards", async () => {
      const rec = $("stakingRecipient")?.value.trim();
      const c = await getWriteContract();
      if (rec) {
        if (
          !ethers.isAddress(rec) ||
          rec.toLowerCase() === ethers.ZeroAddress ||
          rec.toLowerCase() === state.contractAddr.toLowerCase()
        ) {
          throw new Error(t("errInvalidBeneficiary"));
        }
        return c.claimRewardsTo(rec);
      }
      return c.claimRewards();
    }),
    exit: () => execTx("exit", async () => {
      const rec = $("stakingRecipient")?.value.trim();
      const c = await getWriteContract();
      if (rec) {
        if (
          !ethers.isAddress(rec) ||
          rec.toLowerCase() === ethers.ZeroAddress ||
          rec.toLowerCase() === state.contractAddr.toLowerCase()
        ) {
          throw new Error(t("errInvalidBeneficiary"));
        }
        return c.exitTo(rec);
      }
      return c.exit();
    })
  };

  function setupTabs() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-tab");
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
      });
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    applyDom();
    setupTabs();

    const savedMode = localStorage.getItem("balt_dev_mode");
    const savedRpc = localStorage.getItem("balt_dev_rpc");
    const savedAddr = localStorage.getItem("balt_dev_addr");
    if (savedMode) $("connMode").value = savedMode;
    if (savedRpc) $("rpcUrl").value = savedRpc;
    if (savedAddr) $("contractAddr").value = savedAddr;
    updateModeUI();

    $("langToggle").addEventListener("click", toggleLang);
    $("connMode").addEventListener("change", updateModeUI);
    $("btnConnect").addEventListener("click", connect);
    $("btnRefresh").addEventListener("click", refresh);
    $("btnClearLog").addEventListener("click", () => { $("logBox").innerHTML = ""; });
    $("accountSelect").addEventListener("change", (e) => {
      state.selectedAccount = e.target.value;
      log(`Actor -> ${shortAddr(state.selectedAccount)}`, "info");
      refresh();
    });

    document.querySelectorAll("button[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => advanceTime(Number(btn.getAttribute("data-jump"))));
    });
    $("btnAdvanceCustom").addEventListener("click", () => {
      const d = parseFloat(($("customDays").value || "").replace(",", "."));
      if (!Number.isFinite(d) || d <= 0) { log(t("errPositiveDays"), "err"); return; }
      advanceTime(d * 86400);
    });

    setConnState("disconnected");
    $("mintEthIn").addEventListener("input", debounce(updateMintPreview, 180));
    $("burnBaltIn").addEventListener("input", debounce(updateBurnPreview, 180));
    $("borrowIn").addEventListener("input", updateBorrowPreview);
    $("filterMyLoans").addEventListener("change", () => {
      state.loanPage = 1;
      renderLoansTable();
    });
    $("btnLoansPrevPage").addEventListener("click", () => {
      if (state.loanPage > 1) { state.loanPage--; renderLoansTable(); }
    });
    $("btnLoansNextPage").addEventListener("click", () => {
      state.loanPage++;
      renderLoansTable();
    });
    $("btnLoansOlderWin").addEventListener("click", () => {
      if (!state.snap || state.snap.loanWinStart <= state.snap.loanMinId) return;
      state.loanWindowEnd = state.snap.loanWinStart;
      state.loanPage = 1;
      refresh();
    });
    $("btnLoansNewerWin").addEventListener("click", () => {
      if (!state.snap) return;
      const nextEnd = state.snap.loanWinEnd + LOAN_SCAN_WINDOW;
      state.loanWindowEnd = nextEnd >= state.snap.loanMaxId ? null : nextEnd;
      state.loanPage = 1;
      refresh();
    });

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-pct-target]");
      if (!btn) return;
      fillPct(
        btn.getAttribute("data-pct-target"),
        btn.getAttribute("data-pct-source"),
        Number(btn.getAttribute("data-pct"))
      );
    });

    $("btnMint").addEventListener("click", actions.mint);
    $("btnBurn").addEventListener("click", actions.burn);
    $("btnBorrow").addEventListener("click", actions.borrow);
    $("btnStake").addEventListener("click", actions.stake);
    $("btnUnstake").addEventListener("click", actions.unstake);
    $("btnClaim").addEventListener("click", actions.claim);
    $("btnExit").addEventListener("click", actions.exit);
    $("btnBatchLiq").addEventListener("click", actions.liqBatch);

    $("loansBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const id = Number(btn.getAttribute("data-id"));
      const act = btn.getAttribute("data-action");
      if (act === "extend") actions.extend(id);
      else if (act === "repay") actions.repay(id);
      else if (act === "liq-single") actions.liqSingle(id);
    });

    window.BasaltumCalculator.bind(() => ({
      floorPrice: state.snap?.floorPrice || 0n,
      minCollateral: state.snap?.minCollateral || 500000000000000000n
    }));
    window.BasaltumCalculator.render({ floorPrice: 0n, minCollateral: 500000000000000000n });

    $("tab-simulator")?.addEventListener("input", syncTableLabels);
    $("tab-simulator")?.addEventListener("change", syncTableLabels);

    window.addEventListener("pageshow", (event) => {
      if (event.persisted && state.mode === "wallet") {
        window.location.reload();
      }
    });

    window.addEventListener("basaltum:langchange", renderAll);

    if ($("connMode").value === "anvil") connect();
  });
})();