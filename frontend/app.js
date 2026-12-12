(function () {
  const CFG = window.BASALTUM_CONFIG;
  const RPC_STORAGE_KEY = `balt_prod_rpc_${CFG.CHAIN_ID}`;
  const WATERMARK_STORAGE_KEY = `balt_watermark_${CFG.CHAIN_ID}_${CFG.CONTRACT_ADDRESS.toLowerCase()}`;
  const ETH_GAS_BUFFER = 5000000000000000n; // 0.005 ETH reserva de gas para Mint
  const ETH_GAS_BUFFER_LOW = 500000000000000n; // 0.0005 ETH si el saldo es bajo
  const AUTO_REFRESH_MS = 24000; // ~2 bloques de Ethereum (solo pestaña visible)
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
    abi: null,
    iface: null,
    rpcUrl: localStorage.getItem(RPC_STORAGE_KEY) || CFG.DEFAULT_RPC_URL,
    readProvider: null,
    contractRead: null,
    walletProvider: null,
    walletChainId: 0n,
    account: "",
    usingWalletRead: false,
    useMulticall: false,
    keeperWatermark: 0n,
    loanPage: 1,
    loanWindowEnd: null,
    txPending: false,
    isRefreshing: false,
    lastRefreshAt: 0,
    autoRefreshTimer: null,
    listenersAttached: false,
    snap: null
  };

  function fmt(wei, dec = 6) {
    const s = ethers.formatEther(wei ?? 0n);
    const [i, d = ""] = s.split(".");
    const cut = d.slice(0, dec).replace(/0+$/, "");
    return cut ? `${i}.${cut}` : i;
  }

  function shortAddr(a) {
    return a ? `${a.slice(0, 6)}...${a.slice(-4)}` : "-";
  }

  function showToast(msg, type = "info") {
    const box = $("toastContainer");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 5500);
  }

  function showBanner(msg) {
    const b = $("banner");
    if (!msg) { b.classList.add("hidden"); return; }
    b.textContent = msg;
    b.classList.remove("hidden");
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
      if (btn.id === "btnBatchLiq") {
        btn.disabled = disabled || liqLen === 0;
      } else {
        btn.disabled = disabled;
      }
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

  async function ensureAbi() {
    if (state.abi) return;
    const res = await fetch("./abi.json");
    if (!res.ok) throw new Error("Missing abi.json");
    const data = await res.json();
    state.abi = data.abi;
    state.iface = new ethers.Interface(data.abi);
  }

  function loadPersistedWatermark() {
    if (CFG.CHAIN_ID === 31337) return 0n;
    const raw = localStorage.getItem(WATERMARK_STORAGE_KEY);
    if (raw && /^\d+$/.test(raw)) return BigInt(raw);
    return 0n;
  }

  async function initReadProvider() {
    await ensureAbi();
    if (!ethers.isAddress(CFG.CONTRACT_ADDRESS)) {
      throw new Error(t("errInvalidAddr"));
    }

    const provider = new ethers.JsonRpcProvider(state.rpcUrl);
    try {
      const net = await provider.getNetwork();
      if (net.chainId !== BigInt(CFG.CHAIN_ID)) {
        throw new Error(
          t("wrongRpcNetwork", {
            actual: net.chainId.toString(),
            expected: CFG.CHAIN_NAME,
            expectedId: CFG.CHAIN_ID
          })
        );
      }

      const code = await provider.getCode(CFG.CONTRACT_ADDRESS);
      if (!code || code === "0x") {
        throw new Error(t("errNoCode", { addr: CFG.CONTRACT_ADDRESS, id: net.chainId }));
      }
    } catch (err) {
      provider.destroy?.();
      throw err;
    }

    if (state.readProvider && state.readProvider !== state.walletProvider) {
      state.readProvider.destroy?.();
    }
    state.readProvider = provider;
    state.contractRead = new ethers.Contract(CFG.CONTRACT_ADDRESS, state.abi, provider);
    state.usingWalletRead = false;
    state.useMulticall = await window.BasaltumMulticall.detect(provider, CFG.MULTICALL3_ADDRESS);
    state.keeperWatermark = loadPersistedWatermark();
    state.loanPage = 1;
    state.loanWindowEnd = null;
    showBanner("");
    updateHeaderBadges();
    await refresh();
  }

  function updateHeaderBadges() {
    const netBadge = $("netBadge");
    if (state.account) {
      const wrong = state.walletChainId !== BigInt(CFG.CHAIN_ID);
      netBadge.textContent = wrong ? t("error") : `${CFG.CHAIN_NAME}`;
      netBadge.className = wrong ? "badge err" : "badge ok";
      $("btnWallet").textContent = shortAddr(state.account);
      $("btnWallet").title = t("disconnect");
      $("btnWallet").className = "sec";
      if (wrong) {
        $("wrongNetText").textContent = t("wrongNetwork", {
          actual: state.walletChainId.toString(),
          expected: CFG.CHAIN_NAME,
          expectedId: CFG.CHAIN_ID
        });
        $("wrongNetBanner").classList.remove("hidden");
      } else {
        $("wrongNetBanner").classList.add("hidden");
      }
    } else {
      netBadge.textContent = state.contractRead ? `${CFG.CHAIN_NAME} • ${t("readOnly")}` : t("disconnected");
      netBadge.className = state.contractRead ? "badge blue" : "badge err";
      $("btnWallet").textContent = t("connectWallet");
      $("btnWallet").title = "";
      $("btnWallet").className = "";
      $("wrongNetBanner").classList.add("hidden");
    }

    const linkEl = $("contractLink");
    if (linkEl) {
      if (CFG.EXPLORER_URL) {
        linkEl.href = `${CFG.EXPLORER_URL}/address/${CFG.CONTRACT_ADDRESS}`;
        linkEl.textContent = `${shortAddr(CFG.CONTRACT_ADDRESS)} (${t("viewExplorer")})`;
      } else {
        linkEl.removeAttribute("href");
        linkEl.textContent = CFG.CONTRACT_ADDRESS;
      }
    }
  }

  function clearWalletReadFallback() {
    if (!state.usingWalletRead) return;
    state.readProvider = null;
    state.contractRead = null;
    state.usingWalletRead = false;
    state.useMulticall = false;
  }

  async function syncWalletReadFallback() {
    const wp = state.walletProvider;
    if (!wp) return;
    if (state.contractRead && !state.usingWalletRead) return;

    if (state.walletChainId !== BigInt(CFG.CHAIN_ID)) {
      clearWalletReadFallback();
      return;
    }

    await ensureAbi();
    const code = await wp.getCode(CFG.CONTRACT_ADDRESS);
    if (state.walletProvider !== wp || (state.contractRead && !state.usingWalletRead)) return;
    if (!code || code === "0x") {
      clearWalletReadFallback();
      return;
    }

    const useMc = await window.BasaltumMulticall.detect(wp, CFG.MULTICALL3_ADDRESS);
    if (state.walletProvider !== wp || (state.contractRead && !state.usingWalletRead)) return;

    state.readProvider = wp;
    state.contractRead = new ethers.Contract(CFG.CONTRACT_ADDRESS, state.abi, wp);
    state.usingWalletRead = true;
    state.useMulticall = useMc;
    state.keeperWatermark = loadPersistedWatermark();
    showBanner("");
  }

  async function connectWallet() {
    try {
      if (!window.ethereum) {
        showToast(t("errNoWallet"), "err");
        return;
      }

      if (!state.listenersAttached) {
        state.listenersAttached = true;
        window.ethereum.on("accountsChanged", (accs) => {
          if (!state.walletProvider) return;
          if (!accs || !accs.length) {
            disconnectWallet();
            return;
          }
          state.account = ethers.getAddress(accs[0]);
          updateHeaderBadges();
          refresh();
        });
        window.ethereum.on("chainChanged", async () => {
          if (!state.walletProvider) return;
          try {
            const wp = new ethers.BrowserProvider(window.ethereum);
            state.walletProvider = wp;
            const net = await wp.getNetwork();
            if (state.walletProvider !== wp) return;
            state.walletChainId = net.chainId;
            await syncWalletReadFallback().catch(() => clearWalletReadFallback());
            if (state.walletProvider !== wp) return;
            updateHeaderBadges();
            refresh();
          } catch (err) {
            showToast(decodeError(err), "err");
          }
        });
      }

      const wp = new ethers.BrowserProvider(window.ethereum);
      const accs = await wp.send("eth_requestAccounts", []);
      if (!accs || !accs.length) return;
      const net = await wp.getNetwork();

      state.walletProvider = wp;
      state.account = ethers.getAddress(accs[0]);
      state.walletChainId = net.chainId;
      await syncWalletReadFallback().catch(() => clearWalletReadFallback());
      updateHeaderBadges();
      await refresh();
    } catch (err) {
      showToast(decodeError(err), "err");
    }
  }

  function disconnectWallet() {
    ++refreshSeq;
    state.account = "";
    state.walletProvider = null;
    state.walletChainId = 0n;
    clearWalletReadFallback();
    if (state.snap) {
      state.snap.userEth = 0n;
      state.snap.userBalt = 0n;
      state.snap.userStaked = 0n;
      state.snap.userEarned = 0n;
      renderAll();
    } else {
      updateHeaderBadges();
    }
    if (state.contractRead) refresh();
  }

  async function switchNetwork() {
    if (!window.ethereum) return;
    const hexChainId = "0x" + BigInt(CFG.CHAIN_ID).toString(16);
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: hexChainId }]
      });
    } catch (err) {
      if (err?.code === 4902 || err?.data?.originalError?.code === 4902) {
        try {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [{
              chainId: hexChainId,
              chainName: CFG.CHAIN_NAME,
              nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
              rpcUrls: [CFG.DEFAULT_RPC_URL],
              ...(CFG.EXPLORER_URL ? { blockExplorerUrls: [CFG.EXPLORER_URL] } : {})
            }]
          });
          return;
        } catch (addErr) {
          showToast(decodeError(addErr), "err");
          return;
        }
      }
      showToast(decodeError(err), "err");
    }
  }

  async function getWriteContract() {
    if (!state.account || !state.walletProvider) {
      throw new Error(t("errConnectFirst"));
    }
    const net = await state.walletProvider.getNetwork();
    state.walletChainId = net.chainId;
    if (net.chainId !== BigInt(CFG.CHAIN_ID)) {
      updateHeaderBadges();
      throw new Error(t("errWrongNetwork", { name: CFG.CHAIN_NAME, id: CFG.CHAIN_ID }));
    }
    const signer = await state.walletProvider.getSigner();
    return new ethers.Contract(CFG.CONTRACT_ADDRESS, state.abi, signer);
  }

  async function scanAllLiquidatable(c, nextLoanId, tag) {
    if (state.keeperWatermark > nextLoanId) {
      state.keeperWatermark = 0n;
      if (CFG.CHAIN_ID !== 31337) localStorage.removeItem(WATERMARK_STORAGE_KEY);
    }
    let cursor = state.keeperWatermark;
    let firstActiveGlobal = nextLoanId;
    let firstActiveLocked = false;
    const allIds = [];
    let totalTip = 0n;
    let activeTag = tag;
    const maxPages = 10; // hasta 2,000 IDs desde watermark por refresco en navegador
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
      if (CFG.CHAIN_ID !== 31337) {
        localStorage.setItem(WATERMARK_STORAGE_KEY, firstActiveGlobal.toString());
      }
    }
    return { allIds, totalTip, firstActiveGlobal, scanTruncated: cursor < nextLoanId };
  }

  function updateSyncBadge() {
    const el = $("liveSyncBadge");
    if (!el || !state.lastRefreshAt) return;
    const hhmmss = new Date(state.lastRefreshAt).toLocaleTimeString(getLang(), {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    el.textContent = `${hhmmss} • Auto 24s`;
    el.className = "badge ok";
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

  async function refresh() {
    if (!state.contractRead) return;
    const seq = ++refreshSeq;
    state.isRefreshing = true;
    try {
      const core = await window.BasaltumMulticall.fetchCoreSnapshot({
        provider: state.readProvider,
        contract: state.contractRead,
        contractAddr: CFG.CONTRACT_ADDRESS,
        userAddr: state.account,
        iface: state.iface,
        useMulticall: state.useMulticall,
        mcAddress: CFG.MULTICALL3_ADDRESS
      });

      const { allIds, totalTip, firstActiveGlobal, scanTruncated } = await scanAllLiquidatable(
        state.contractRead,
        core.nextLoanId,
        core.pinnedTag
      );

      const minId = Number(firstActiveGlobal);
      const maxId = Number(core.nextLoanId);
      const winSize = CFG.LOAN_SCAN_WINDOW || 200;
      let winEnd = state.loanWindowEnd !== null ? Math.min(state.loanWindowEnd, maxId) : maxId;
      if (winEnd < minId) winEnd = maxId;
      const winStart = Math.max(minId, winEnd - winSize);

      const activeLoans = await window.BasaltumMulticall.fetchLoansWindow({
        provider: state.readProvider,
        contract: state.contractRead,
        contractAddr: CFG.CONTRACT_ADDRESS,
        iface: state.iface,
        startId: winStart,
        endId: winEnd,
        useMulticall: state.useMulticall,
        mcAddress: CFG.MULTICALL3_ADDRESS,
        batchSize: CFG.MULTICALL_BATCH_SIZE || 100,
        fallbackChunk: CFG.LOAN_RPC_CHUNK || 25,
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
      state.lastRefreshAt = Date.now();
      updateSyncBadge();
      showBanner("");
      renderAll();
    } catch (err) {
      if (seq === refreshSeq) showBanner(decodeError(err));
    } finally {
      if (seq === refreshSeq) state.isRefreshing = false;
    }
  }

  function renderAll() {
    updateHeaderBadges();
    const s = state.snap;
    if (!s) return;

    const totalBacking = s.backingReserve + s.totalBorrowed;
    const obligations = s.backingReserve + s.stakingEthReserved;
    const physicalExcess = s.physBal - obligations;
    const unlockedSupply = s.totalSupply - s.totalCollateralLocked;
    const unlockedLiability = s.totalSupply > 0n ? (unlockedSupply * totalBacking) / s.totalSupply : 0n;
    const bankRunBuffer = s.backingReserve - unlockedLiability;
    const inv10Ok = s.totalStaked > 0n || s.stakingEthReserved === s.totalAccruedRewards;
    const isSolvent = s.physBal >= obligations && s.backingReserve >= unlockedLiability && inv10Ok;
    const covPct = unlockedLiability > 0n
      ? Number((s.backingReserve * 10000n) / unlockedLiability) / 100
      : 100;

    // Top KPI Strip
    $("kpiFloor").textContent = `${fmt(s.floorPrice, 8)} ETH`;
    $("kpiFloorSub").textContent = t("supplyShort", { supply: fmt(s.totalSupply, 2) });

    $("kpiSolvency").textContent = isSolvent ? t("solventOk") : t("solventAlert");
    $("kpiSolvency").style.color = isSolvent ? "var(--green)" : "var(--red)";
    $("kpiSolvencySub").textContent = t("bankRunShort", { pct: covPct.toFixed(2) });

    if (state.account) {
      $("kpiUserBalt").textContent = `${fmt(s.userBalt, 4)} BALT`;
      $("kpiUserSub").textContent = `${fmt(s.userEth, 4)} ETH | ${t("stakedShort", { staked: fmt(s.userStaked, 2) })}`;
    } else {
      $("kpiUserBalt").textContent = "-";
      $("kpiUserSub").textContent = t("connectToSeeBal");
    }

    // Solvency Tab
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

    // Staking Tab
    $("userEarned").textContent = `${fmt(s.userEarned, 6)} ETH`;
    const sharePct = s.totalStaked > 0n ? Number((s.userStaked * 10000n) / s.totalStaked) / 100 : 0;
    $("userShare").textContent = t("shareFmt", { pct: sharePct.toFixed(2) });
    $("mTotalStaked").textContent = `${fmt(s.totalStaked, 2)} BALT`;
    $("mStakingEth").textContent = t("poolSubFmt", { res: fmt(s.stakingEthReserved, 5), acc: fmt(s.totalAccruedRewards, 5) });

    if (s.rewardRate > 0n && s.periodFinish > s.nowTs) {
      const remHours = Number(s.periodFinish - s.nowTs) / 3600;
      const ethPerDay = s.rewardRate * 86400n;
      $("streamBadge").textContent = t("streamActive", { rate: fmt(ethPerDay, 4), hours: remHours.toFixed(1) });
      $("streamBadge").className = "badge ok";
    } else {
      $("streamBadge").textContent = t("streamInactive");
      $("streamBadge").className = "badge";
    }

    // Loans Tab
    const minStr = fmt(s.minCollateral, 2);
    $("minColBadge").textContent = t("minColBadge", { min: minStr });
    $("borrowIn").placeholder = t("borrowPlaceholder", { min: minStr });
    renderLoansTable();

    // Keeper Panel
    $("keeperWatermark").textContent = `firstActiveId: ${s.firstActiveGlobal.toString()} / ${s.nextLoanId.toString()}${s.scanTruncated ? " " + t("scanPartialTag") : ""}`;
    const allIds = s.liquidatableIds;
    $("keeperIds").textContent = allIds.length
      ? `[${allIds.slice(0, 12).join(", ")}${allIds.length > 12 ? `, ... (+${allIds.length - 12})` : ""}]`
      : t("keeperNone");
    $("keeperTip").textContent = `${fmt(s.totalTip, 6)} ETH`;

    const maxBatch = CFG.MAX_KEEPER_BATCH || 40;
    const batchLen = Math.min(allIds.length, maxBatch);
    $("btnBatchLiq").textContent = allIds.length > maxBatch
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
      ? ordered.filter(({ loan }) => state.account && loan.borrower.toLowerCase() === state.account.toLowerCase())
      : ordered;

    const perPage = CFG.LOANS_PER_PAGE || 20;
    const totalPages = Math.max(1, Math.ceil(visible.length / perPage));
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

    const pageItems = visible.slice((state.loanPage - 1) * perPage, state.loanPage * perPage);
    tbody.innerHTML = pageItems.map(({ id, loan, debt }) => {
      const [principal, interest, totalDue] = debt;
      const expired = s.nowTs > loan.dueDate;
      const isMine = state.account && loan.borrower.toLowerCase() === state.account.toLowerCase();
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
      const [tokensOut, fee] = await state.contractRead.previewMint(ethIn);
      if (seq !== mintPreviewSeq) return;
      $("mintPreview").textContent = t("previewMintFmt", { out: fmt(tokensOut, 4), fee: fmt(fee, 5) });
    } catch {
      if (seq === mintPreviewSeq) $("mintPreview").textContent = t("invalidAmount");
    }
  }

  async function updateBurnPreview() {
    const seq = ++burnPreviewSeq;
    const raw = $("burnBaltIn").value.trim();
    if (!raw || !state.contractRead) { $("burnPreview").textContent = t("previewEnterBalt"); return; }
    try {
      const tokensIn = parseDecimalWei(raw, "BALT");
      const [ethOut, fee] = await state.contractRead.previewBurn(tokensIn);
      if (seq !== burnPreviewSeq) return;
      $("burnPreview").textContent = t("previewBurnFmt", { out: fmt(ethOut, 5), fee: fmt(fee, 5) });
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
      const totalBacking = s.backingReserve + s.totalBorrowed;
      const floorVal = (col * totalBacking) / s.totalSupply;
      const principal = (floorVal * 9000n) / 10000n;
      const okMin = floorVal >= s.minCollateral;
      $("borrowPreview").textContent = t("borrowEstFmt", {
        floor: fmt(floorVal, 4),
        prin: fmt(principal, 4),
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
    const safePct = Number.isFinite(pct) ? pct : 0.5;
    const bps = BigInt(Math.max(0, Math.min(5000, Math.round(safePct * 100))));
    return (amount * (10000n - bps)) / 10000n;
  }

  async function execTx(label, builder) {
    if (state.txPending) return;
    state.txPending = true;
    setTxButtons(true);
    try {
      const floorBefore = state.snap?.floorPrice || 0n;
      showToast(t("msgPreparing", { label }), "info");
      const tx = await builder();
      showToast(t("msgSent", { label, hash: tx.hash.slice(0, 12) }), "info");
      const rcpt = await tx.wait();
      await refresh();
      showToast(
        t("msgSuccess", {
          label,
          gas: rcpt.gasUsed.toString(),
          before: fmt(floorBefore, 8),
          after: fmt(state.snap?.floorPrice || 0n, 8)
        }),
        "ok"
      );
    } catch (err) {
      showToast(t("msgError", { label, err: decodeError(err) }), "err");
    } finally {
      state.txPending = false;
      setTxButtons(false);
    }
  }

  // --- Escrituras (usan el contrato de la billetera también para lecturas pre-firma) ---
  const actions = {
    mint: () => execTx("mint", async () => {
      const ethIn = parseDecimalWei($("mintEthIn").value, "ETH");
      const c = await getWriteContract();
      const [previewOut] = await c.previewMint(ethIn);
      return c.mint(applySlippage(previewOut), { value: ethIn });
    }),
    burn: () => execTx("burn", async () => {
      const baltIn = parseDecimalWei($("burnBaltIn").value, "BALT");
      const c = await getWriteContract();
      const [previewOut] = await c.previewBurn(baltIn);
      return c.burn(baltIn, applySlippage(previewOut));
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
      const oneHourBuffer = (maxInterest / 4320n) + 1n;
      const sendVal = interest + oneHourBuffer > maxInterest ? maxInterest : interest + oneHourBuffer;
      return c.extendLoan(id, { value: sendVal });
    }),
    repay: (id) => execTx(`repay(#${id})`, async () => {
      const c = await getWriteContract();
      const [[principal, maxInterest], [, , totalDue]] = await Promise.all([c.getLoanTerms(id), c.getLoanDebt(id)]);
      const oneHourBuffer = (maxInterest / 4320n) + 1n;
      const maxTotal = principal + maxInterest;
      const sendVal = totalDue + oneHourBuffer > maxTotal ? maxTotal : totalDue + oneHourBuffer;
      return c.repay(id, { value: sendVal });
    }),
    liqSingle: (id) => execTx(`liquidate(#${id})`, async () => {
      const c = await getWriteContract();
      return c.liquidateExpiredLoan(id);
    }),
    liqBatch: () => {
      const batch = (state.snap?.liquidatableIds || []).slice(0, CFG.MAX_KEEPER_BATCH || 40);
      if (!batch.length) return;
      execTx(`liquidateBatch(${batch.length})`, async () => {
        const c = await getWriteContract();
        return c.liquidateExpiredLoans(batch);
      });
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
    unstake: () => execTx("unstake", async () => {
      const amt = parseDecimalWei($("unstakeIn").value, "BALT");
      const c = await getWriteContract();
      return c.unstake(amt);
    }),
    claim: () => execTx("claimRewards", async () => {
      const rec = $("stakingRecipient")?.value.trim();
      const c = await getWriteContract();
      if (rec) {
        if (
          !ethers.isAddress(rec) ||
          rec.toLowerCase() === ethers.ZeroAddress ||
          rec.toLowerCase() === CFG.CONTRACT_ADDRESS.toLowerCase()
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
          rec.toLowerCase() === CFG.CONTRACT_ADDRESS.toLowerCase()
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

  window.addEventListener("DOMContentLoaded", async () => {
    applyDom();
    setupTabs();

    $("customRpcInput").value = state.rpcUrl;
    $("langToggle").addEventListener("click", toggleLang);
    $("btnWallet").addEventListener("click", () => (state.account ? disconnectWallet() : connectWallet()));
    $("btnSwitchNet").addEventListener("click", switchNetwork);
    $("btnRefresh").addEventListener("click", refresh);
    $("btnRpcSettings").addEventListener("click", () => $("rpcDrawer").classList.toggle("hidden"));

    $("btnSaveRpc").addEventListener("click", async () => {
      const val = $("customRpcInput").value.trim();
      if (!/^https?:\/\/.+/i.test(val)) {
        showToast(t("errInvalidRpcUrl"), "err");
        return;
      }
      const prevRpc = state.rpcUrl;
      state.rpcUrl = val;
      try {
        await initReadProvider();
        localStorage.setItem(RPC_STORAGE_KEY, val);
        $("rpcDrawer").classList.add("hidden");
        showToast(t("msgRpcSaved", { rpc: val }), "info");
      } catch (err) {
        state.rpcUrl = prevRpc;
        $("customRpcInput").value = prevRpc;
        showToast(decodeError(err), "err");
      }
    });

    $("btnResetRpc").addEventListener("click", async () => {
      state.rpcUrl = CFG.DEFAULT_RPC_URL;
      localStorage.removeItem(RPC_STORAGE_KEY);
      $("customRpcInput").value = state.rpcUrl;
      $("rpcDrawer").classList.add("hidden");
      try { await initReadProvider(); } catch (err) { showBanner(decodeError(err)); }
    });

    // Inputs con debounce y botones de porcentaje (25/50/75/MAX)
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
      const winSize = CFG.LOAN_SCAN_WINDOW || 200;
      const nextEnd = state.snap.loanWinEnd + winSize;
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

    // Botones de transacción
    $("btnMint").addEventListener("click", actions.mint);
    $("btnBurn").addEventListener("click", actions.burn);
    $("btnBorrow").addEventListener("click", actions.borrow);
    $("btnStake").addEventListener("click", actions.stake);
    $("btnUnstake").addEventListener("click", actions.unstake);
    $("btnClaim").addEventListener("click", actions.claim);
    $("btnExit").addEventListener("click", actions.exit);
    $("btnBatchLiq").addEventListener("click", actions.liqBatch);

    // Delegación de eventos en tabla de préstamos
    $("loansBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const id = Number(btn.getAttribute("data-id"));
      const act = btn.getAttribute("data-action");
      if (act === "extend") actions.extend(id);
      else if (act === "repay") actions.repay(id);
      else if (act === "liq-single") actions.liqSingle(id);
    });

    // Simulador de Looping
    window.BasaltumCalculator.bind(() => ({
      floorPrice: state.snap?.floorPrice || 0n,
      minCollateral: state.snap?.minCollateral || 500000000000000000n
    }));
    window.BasaltumCalculator.render({ floorPrice: 0n, minCollateral: 500000000000000000n });

    const menuBtn = $("menuToggle");
    const siteNav = $("siteNav");
    if (menuBtn && siteNav) {
      menuBtn.addEventListener("click", () => siteNav.classList.toggle("open"));
      siteNav.querySelectorAll("a").forEach((a) => {
        a.addEventListener("click", () => siteNav.classList.remove("open"));
      });
    }

    $("tab-simulator")?.addEventListener("input", syncTableLabels);
    $("tab-simulator")?.addEventListener("change", syncTableLabels);

    // Auto-refresco cada 24s solo con pestaña visible y sin tx en curso
    state.autoRefreshTimer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (state.txPending || state.isRefreshing || !state.contractRead) return;
      refresh();
    }, AUTO_REFRESH_MS);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      if (state.txPending || state.isRefreshing || !state.contractRead) return;
      if (Date.now() - state.lastRefreshAt >= 15000) refresh();
    });

    // Al volver con el boton Atras desde BFCache, recargar para restaurar el canal EIP-1193
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) {
        window.location.reload();
      }
    });

    // Re-render instantáneo al cambiar idioma
    window.addEventListener("basaltum:langchange", () => {
      renderAll();
      updateSyncBadge();
    });

    try {
      await initReadProvider();
    } catch (err) {
      showBanner(decodeError(err));
      updateHeaderBadges();
    }
  });
})();