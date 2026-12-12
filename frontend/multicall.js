(function () {
  const DEFAULT_MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11";
  const MULTICALL3_ABI = [
    "function aggregate3(tuple(address target, bool allowFailure, bytes callData)[] calls) payable returns (tuple(bool success, bytes returnData)[] returnData)",
    "function getEthBalance(address addr) view returns (uint256 balance)",
    "function getBlockNumber() view returns (uint256 blockNumber)",
    "function getCurrentBlockTimestamp() view returns (uint256 timestamp)"
  ];
  const mcIface = new ethers.Interface(MULTICALL3_ABI);

  async function detect(provider, mcAddress = DEFAULT_MULTICALL3) {
    if (!provider || !ethers.isAddress(mcAddress)) return false;
    try {
      const code = await provider.getCode(mcAddress);
      return Boolean(code && code !== "0x");
    } catch {
      return false;
    }
  }

  async function fetchCoreViaMulticall({ provider, contractAddr, userAddr, iface, mcAddress }) {
    const mc = new ethers.Contract(mcAddress, MULTICALL3_ABI, provider);
    const calls = [
      { target: mcAddress, allowFailure: false, callData: mcIface.encodeFunctionData("getBlockNumber") },
      { target: mcAddress, allowFailure: false, callData: mcIface.encodeFunctionData("getCurrentBlockTimestamp") },
      { target: mcAddress, allowFailure: false, callData: mcIface.encodeFunctionData("getEthBalance", [contractAddr]) },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("floorPrice") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("backingReserve") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("totalBorrowed") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("totalSupply") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("totalCollateralLocked") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("totalStaked") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("stakingEthReserved") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("totalAccruedRewards") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("rewardRate") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("periodFinish") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("MIN_COLLATERAL_FLOOR_VALUE") },
      { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("nextLoanId") }
    ];

    if (userAddr) {
      calls.push(
        { target: mcAddress, allowFailure: false, callData: mcIface.encodeFunctionData("getEthBalance", [userAddr]) },
        { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("balanceOf", [userAddr]) },
        { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("stakedBalance", [userAddr]) },
        { target: contractAddr, allowFailure: false, callData: iface.encodeFunctionData("earned", [userAddr]) }
      );
    }

    // aggregate3 es payable en Multicall3; staticCall fuerza ejecucion via eth_call
    const results = await mc.aggregate3.staticCall(calls);
    const decMc = (idx, fn) => mcIface.decodeFunctionResult(fn, results[idx].returnData)[0];
    const decC = (idx, fn) => iface.decodeFunctionResult(fn, results[idx].returnData)[0];

    return {
      blockNumber: Number(decMc(0, "getBlockNumber")),
      nowTs: BigInt(decMc(1, "getCurrentBlockTimestamp")),
      physBal: decMc(2, "getEthBalance"),
      floorPrice: decC(3, "floorPrice"),
      backingReserve: decC(4, "backingReserve"),
      totalBorrowed: decC(5, "totalBorrowed"),
      totalSupply: decC(6, "totalSupply"),
      totalCollateralLocked: decC(7, "totalCollateralLocked"),
      totalStaked: decC(8, "totalStaked"),
      stakingEthReserved: decC(9, "stakingEthReserved"),
      totalAccruedRewards: decC(10, "totalAccruedRewards"),
      rewardRate: decC(11, "rewardRate"),
      periodFinish: decC(12, "periodFinish"),
      minCollateral: decC(13, "MIN_COLLATERAL_FLOOR_VALUE"),
      nextLoanId: decC(14, "nextLoanId"),
      userEth: userAddr ? decMc(15, "getEthBalance") : 0n,
      userBalt: userAddr ? decC(16, "balanceOf") : 0n,
      userStaked: userAddr ? decC(17, "stakedBalance") : 0n,
      userEarned: userAddr ? decC(18, "earned") : 0n
    };
  }

  async function fetchCoreFallback({ provider, contract, contractAddr, userAddr, pinned }) {
    const block = await provider.getBlock("latest");
    const tag = pinned ? { blockTag: block.number } : null;
    const balBlock = pinned ? block.number : undefined;
    const opt = tag ? [tag] : [];

    const basePromises = [
      provider.getBalance(contractAddr, balBlock),
      contract.floorPrice(...opt),
      contract.backingReserve(...opt),
      contract.totalBorrowed(...opt),
      contract.totalSupply(...opt),
      contract.totalCollateralLocked(...opt),
      contract.totalStaked(...opt),
      contract.stakingEthReserved(...opt),
      contract.totalAccruedRewards(...opt),
      contract.rewardRate(...opt),
      contract.periodFinish(...opt),
      contract.MIN_COLLATERAL_FLOOR_VALUE(...opt),
      contract.nextLoanId(...opt)
    ];

    const userPromises = userAddr
      ? [
          provider.getBalance(userAddr, balBlock),
          contract.balanceOf(userAddr, ...opt),
          contract.stakedBalance(userAddr, ...opt),
          contract.earned(userAddr, ...opt)
        ]
      : [Promise.resolve(0n), Promise.resolve(0n), Promise.resolve(0n), Promise.resolve(0n)];

    const [baseRes, userRes] = await Promise.all([
      Promise.all(basePromises),
      Promise.all(userPromises)
    ]);

    return {
      blockNumber: block.number,
      nowTs: BigInt(block.timestamp),
      physBal: baseRes[0],
      floorPrice: baseRes[1],
      backingReserve: baseRes[2],
      totalBorrowed: baseRes[3],
      totalSupply: baseRes[4],
      totalCollateralLocked: baseRes[5],
      totalStaked: baseRes[6],
      stakingEthReserved: baseRes[7],
      totalAccruedRewards: baseRes[8],
      rewardRate: baseRes[9],
      periodFinish: baseRes[10],
      minCollateral: baseRes[11],
      nextLoanId: baseRes[12],
      userEth: userRes[0],
      userBalt: userRes[1],
      userStaked: userRes[2],
      userEarned: userRes[3],
      pinnedTag: tag
    };
  }

  async function fetchCoreSnapshot(opts) {
    const mcAddress = opts.mcAddress || DEFAULT_MULTICALL3;
    if (opts.useMulticall) {
      try {
        const snap = await fetchCoreViaMulticall({ ...opts, mcAddress });
        return { ...snap, pinnedTag: { blockTag: snap.blockNumber } };
      } catch {
        // Fallback limpio si el RPC o Multicall falla puntualmente
      }
    }
    try {
      return await fetchCoreFallback({ ...opts, pinned: true });
    } catch {
      return await fetchCoreFallback({ ...opts, pinned: false });
    }
  }

  async function fetchLoansWindow({
    provider,
    contract,
    contractAddr,
    iface,
    startId,
    endId,
    useMulticall,
    mcAddress = DEFAULT_MULTICALL3,
    batchSize = 100,
    fallbackChunk = 25,
    blockTag = null
  }) {
    if (endId <= startId) return [];

    async function runMulticall(mc, calls, tagRef) {
      if (tagRef.current) {
        try {
          return await mc.aggregate3.staticCall(calls, tagRef.current);
        } catch {
          // Replica atrasada en RPC balanceado: degradar a latest
          tagRef.current = null;
        }
      }
      return mc.aggregate3.staticCall(calls);
    }

    if (useMulticall) {
      try {
        const mc = new ethers.Contract(mcAddress, MULTICALL3_ABI, provider);
        const tagRef = { current: blockTag };
        const activeLoans = [];

        for (let base = startId; base < endId; base += batchSize) {
          const sliceEnd = Math.min(base + batchSize, endId);
          const ids = [];
          const calls = [];
          for (let id = base; id < sliceEnd; id++) {
            ids.push(id);
            calls.push({
              target: contractAddr,
              allowFailure: true,
              callData: iface.encodeFunctionData("loans", [id])
            });
          }
          const res = await runMulticall(mc, calls, tagRef);
          res.forEach((item, idx) => {
            if (!item.success || !item.returnData || item.returnData === "0x") return;
            const loan = iface.decodeFunctionResult("loans", item.returnData);
            if (loan.active) activeLoans.push({ id: ids[idx], loan });
          });
        }

        if (!activeLoans.length) return [];

        const out = [];
        for (let base = 0; base < activeLoans.length; base += batchSize) {
          const slice = activeLoans.slice(base, base + batchSize);
          const calls = slice.map((entry) => ({
            target: contractAddr,
            allowFailure: true,
            callData: iface.encodeFunctionData("getLoanDebt", [entry.id])
          }));
          const res = await runMulticall(mc, calls, tagRef);
          res.forEach((item, idx) => {
            if (!item.success || !item.returnData || item.returnData === "0x") return;
            const debt = iface.decodeFunctionResult("getLoanDebt", item.returnData);
            out.push({ id: slice[idx].id, loan: slice[idx].loan, debt });
          });
        }
        return out;
      } catch {
        // Fallback a Promise.all sin blockTag para tolerar replicas atrasadas
      }
    }

    const opt = [];
    const activeLoans = [];
    for (let base = startId; base < endId; base += fallbackChunk) {
      const sliceEnd = Math.min(base + fallbackChunk, endId);
      const ids = [];
      for (let id = base; id < sliceEnd; id++) ids.push(id);
      const res = await Promise.all(ids.map((id) => contract.loans(id, ...opt)));
      res.forEach((loan, idx) => {
        if (loan.active) activeLoans.push({ id: ids[idx], loan });
      });
    }

    const debts = [];
    for (let base = 0; base < activeLoans.length; base += fallbackChunk) {
      const slice = activeLoans.slice(base, base + fallbackChunk);
      const chunkDebts = await Promise.all(
        slice.map((entry) => contract.getLoanDebt(entry.id, ...opt).catch(() => null))
      );
      debts.push(...chunkDebts);
    }

    return activeLoans
      .map((entry, idx) => (debts[idx] ? { id: entry.id, loan: entry.loan, debt: debts[idx] } : null))
      .filter(Boolean);
  }

  window.BasaltumMulticall = {
    DEFAULT_MULTICALL3,
    detect,
    fetchCoreSnapshot,
    fetchLoansWindow
  };
})();