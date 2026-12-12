(function () {
  function parseFloatInput(raw, fallback = 0) {
    const n = parseFloat((raw || "").trim().replace(",", "."));
    return Number.isFinite(n) ? n : fallback;
  }

  function render(ctx = {}) {
    const $ = (id) => document.getElementById(id);
    if (!$("loopEthIn")) return;

    const { t } = window.BasaltumI18n;
    const initEth = Math.max(0, parseFloatInput($("loopEthIn").value, 0));
    const targetLoops = parseInt($("loopCount").value, 10) || 1;
    const days = Math.max(1, parseFloatInput($("loopDays").value, 180));
    const growthPct = Math.max(0, parseFloatInput($("loopGrowthPct").value, 0));
    const remintLast = $("loopRemintLast").checked;

    $("loopCountVal").textContent = String(targetLoops);

    const p0 = ctx.floorPrice && ctx.floorPrice > 0n
      ? parseFloat(ethers.formatEther(ctx.floorPrice))
      : 0.001;
    const minColEth = ctx.minCollateral && ctx.minCollateral > 0n
      ? parseFloat(ethers.formatEther(ctx.minCollateral))
      : 0.5;

    let ethAvail = initEth;
    let totalCollateralFloorEth = 0;
    let totalFreeFloorEth = 0;
    let totalDebtEth = 0;
    let totalMintFees = 0;
    let ethCashKept = 0;
    let stoppedEarly = false;
    const rows = [];

    for (let step = 1; step <= targetLoops; step++) {
      if (ethAvail <= 0) break;
      const fee = ethAvail * 0.03;
      const floorVal = ethAvail - fee;

      if (floorVal < minColEth) {
        stoppedEarly = true;
        if (remintLast) {
          totalMintFees += fee;
          totalFreeFloorEth += floorVal;
          rows.push({
            step: t("simStepFree", { step }),
            ethIn: ethAvail,
            fee,
            floorVal,
            balt: floorVal / p0,
            borrowed: 0
          });
        } else {
          ethCashKept += ethAvail;
        }
        ethAvail = 0;
        break;
      }

      const borrowed = floorVal * 0.90;
      totalMintFees += fee;
      totalCollateralFloorEth += floorVal;
      totalDebtEth += borrowed;

      rows.push({
        step: `#${step}`,
        ethIn: ethAvail,
        fee,
        floorVal,
        balt: floorVal / p0,
        borrowed
      });

      ethAvail = borrowed;
    }

    if (ethAvail > 0) {
      if (remintLast) {
        const fee = ethAvail * 0.03;
        const floorVal = ethAvail - fee;
        totalMintFees += fee;
        totalFreeFloorEth += floorVal;
        rows.push({
          step: t("simStepFinalFree"),
          ethIn: ethAvail,
          fee,
          floorVal,
          balt: floorVal / p0,
          borrowed: 0
        });
      } else {
        ethCashKept += ethAvail;
      }
    }

    const warnEl = $("loopMinWarn");
    if (stoppedEarly) {
      warnEl.textContent = t("simMinWarn", { min: minColEth.toFixed(2) });
      warnEl.classList.remove("hidden");
    } else {
      warnEl.classList.add("hidden");
    }

    const totalFloorExposureEth = totalCollateralFloorEth + totalFreeFloorEth;
    const totalBalt = totalFloorExposureEth / p0;
    const mult = initEth > 0 ? totalFloorExposureEth / initEth : 0;

    const totalInterestEth = totalCollateralFloorEth * 0.0005 * days;
    const totalRepayEth = totalDebtEth + totalInterestEth;

    const factor = 1 + growthPct / 100;
    const futureBurnOutEth = totalFloorExposureEth * factor * 0.98;
    const finalEquityEth = futureBurnOutEth + ethCashKept - totalRepayEth;
    const pnlEth = finalEquityEth - initEth;
    const roiPct = initEth > 0 ? (pnlEth / initEth) * 100 : 0;

    const neededGrossEth = initEth + totalRepayEth - ethCashKept;
    const breakevenPct = totalFloorExposureEth > 0
      ? ((neededGrossEth / (totalFloorExposureEth * 0.98)) - 1) * 100
      : 0;

    $("lpExposure").textContent = `${totalFloorExposureEth.toFixed(4)} ETH`;
    $("lpMult").textContent = t("simMultFmt", { mult: mult.toFixed(2), balt: totalBalt.toFixed(1) });

    $("lpDebt").textContent = `${totalDebtEth.toFixed(4)} ETH`;
    $("lpInterest").textContent = t("simIntFmt", { days, int: totalInterestEth.toFixed(4) });

    $("lpBreakeven").textContent = `+${Math.max(0, breakevenPct).toFixed(2)}%`;
    $("lpFees").textContent = t("simFeesFmt", { fees: totalMintFees.toFixed(4) });

    $("lpPnl").textContent = `${pnlEth >= 0 ? "+" : ""}${pnlEth.toFixed(4)} ETH`;
    $("lpPnl").style.color = pnlEth >= 0 ? "var(--green)" : "var(--red)";
    $("lpRoi").textContent = t("simRoiFmt", {
      roi: `${roiPct >= 0 ? "+" : ""}${roiPct.toFixed(2)}`,
      final: finalEquityEth.toFixed(4)
    });

    // Barra exacta de la posición abierta (válida con o sin remintLast)
    const totalPos = totalFloorExposureEth + totalMintFees;
    let wEq = 0, wDebt = 0, wFee = 0;
    if (totalPos > 0) {
      const netPositionEq = Math.max(0, totalFloorExposureEth - totalDebtEth);
      wEq = Math.min(100, (netPositionEq / totalPos) * 100);
      wDebt = Math.min(100 - wEq, (totalDebtEth / totalPos) * 100);
      wFee = Math.max(0, 100 - wEq - wDebt);
    }
    $("barEq").style.width = `${wEq.toFixed(1)}%`;
    $("barDebt").style.width = `${wDebt.toFixed(1)}%`;
    $("barFee").style.width = `${wFee.toFixed(1)}%`;
    $("lpBarLegend").textContent = t("simBarLegend", {
      eq: wEq.toFixed(1),
      debt: wDebt.toFixed(1),
      fee: wFee.toFixed(1)
    });

    $("loopTableBody").innerHTML = rows.length
      ? rows.map((r) => `
          <tr>
            <td>${r.step}</td>
            <td>${r.ethIn.toFixed(4)}</td>
            <td>${r.fee.toFixed(4)}</td>
            <td>${r.floorVal.toFixed(4)}</td>
            <td>${r.balt.toFixed(2)}</td>
            <td>${r.borrowed.toFixed(4)}</td>
          </tr>
        `).join("")
      : `<tr><td colspan="6" style="color:var(--muted)">${t("simEnterEth")}</td></tr>`;
  }

  function bind(getContextFn) {
    ["loopEthIn", "loopCount", "loopDays", "loopGrowthPct", "loopRemintLast"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("input", () => render(getContextFn()));
      el.addEventListener("change", () => render(getContextFn()));
    });
  }

  window.BasaltumCalculator = { render, bind };
})();