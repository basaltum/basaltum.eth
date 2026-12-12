// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {Basaltum} from "../../src/Basaltum.sol";
import {ProtocolMath} from "../../src/libraries/ProtocolMath.sol";

contract ForceEthSender {
    constructor(address payable target) payable {
        selfdestruct(target);
    }
}

contract BasaltumHandler is Test {
    Basaltum public immutable token;

    address[] public actors;
    uint256[] public loanIds;

    uint256 public ghostLastFloorPrice;
    bool public ghostFloorDropped;

    constructor(Basaltum token_) {
        token = token_;
        for (uint256 i = 1; i <= 10; ++i) {
            actors.push(makeAddr(string.concat("actor", vm.toString(i))));
        }

        for (uint256 i = 0; i < actors.length; ++i) {
            vm.deal(actors[i], 100_000 ether);
        }

        ghostLastFloorPrice = token.floorPrice();
    }

    function _checkFloorMonotonicity() internal {
        uint256 current = token.floorPrice();
        if (current < ghostLastFloorPrice) {
            ghostFloorDropped = true;
        } else {
            ghostLastFloorPrice = current;
        }
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _floorValue(uint256 tokenAmount) internal view returns (uint256) {
        return Math.mulDiv(
            tokenAmount,
            token.backingReserve() + token.totalBorrowed(),
            token.totalSupply(),
            Math.Rounding.Floor
        );
    }

    function mint(uint256 actorSeed, uint256 ethAmount, uint8 tier) external {
        address actor = _actor(actorSeed);
        if (tier % 5 == 0) {
            // Dust mints
            ethAmount = bound(ethAmount, 100 wei, 0.005 ether);
        } else if (tier % 7 == 0) {
            // Whale mints
            ethAmount = bound(ethAmount, 100 ether, 5_000 ether);
        } else {
            ethAmount = bound(ethAmount, 0.01 ether, 50 ether);
        }
        if (actor.balance < ethAmount) return;

        (uint256 previewOut,) = token.previewMint(ethAmount);
        if (previewOut == 0) return;

        vm.prank(actor);
        token.mint{value: ethAmount}(0);
        _checkFloorMonotonicity();
    }

    function burn(uint256 actorSeed, uint256 fractionBps, bool dustMode) external {
        address actor = _actor(actorSeed);
        uint256 bal = token.balanceOf(actor);
        if (bal == 0) return;

        uint256 amt;
        if (dustMode) {
            amt = bound(fractionBps, 1 wei, Math.min(bal, 1e12));
        } else {
            fractionBps = bound(fractionBps, 100, 10_000);
            amt = (bal * fractionBps) / 10_000;
        }
        if (amt == 0) return;

        (uint256 ethOut,) = token.previewBurn(amt);
        if (ethOut == 0) return;

        vm.prank(actor);
        token.burn(amt, 0);
        _checkFloorMonotonicity();
    }

    function transferTokens(uint256 fromSeed, uint256 toSeed, uint256 fractionBps) external {
        address from = _actor(fromSeed);
        address to = _actor(toSeed);
        uint256 bal = token.balanceOf(from);
        if (bal == 0) return;

        fractionBps = bound(fractionBps, 100, 10_000);
        uint256 amt = (bal * fractionBps) / 10_000;
        if (amt == 0) return;

        vm.prank(from);
        bool ok = token.transfer(to, amt);
        assertTrue(ok);
        _checkFloorMonotonicity();
    }

    function borrow(uint256 actorSeed, uint256 beneficiarySeed, uint256 fractionBps, bool useFor)
        external
    {
        address actor = _actor(actorSeed);
        uint256 bal = token.balanceOf(actor);
        if (bal == 0) return;

        fractionBps = bound(fractionBps, 1_000, 10_000);
        uint256 collateral = (bal * fractionBps) / 10_000;
        if (collateral == 0 || collateral > type(uint128).max) return;

        uint256 fVal = _floorValue(collateral);
        if (fVal < token.MIN_COLLATERAL_FLOOR_VALUE() || fVal > type(uint128).max) return;

        vm.prank(actor);
        uint256 loanId = useFor
            ? token.borrowFor(collateral, _actor(beneficiarySeed))
            : token.borrow(collateral);
        loanIds.push(loanId);
        _checkFloorMonotonicity();
    }

    function extendLoan(uint256 loanSeed, uint256 payerSeed, uint256 excessWei) external {
        if (loanIds.length == 0) return;
        uint256 loanId = loanIds[loanSeed % loanIds.length];

        (, , uint40 dueDate, bool active, ,) = token.loans(loanId);
        if (!active || block.timestamp > dueDate) return;

        (, uint256 interest,) = token.getLoanDebt(loanId);
        excessWei = bound(excessWei, 0, 0.5 ether);
        uint256 sendVal = interest + excessWei;

        address payer = _actor(payerSeed);
        if (payer.balance < sendVal) return;

        vm.prank(payer);
        token.extendLoan{value: sendVal}(loanId);
        _checkFloorMonotonicity();
    }

    function repay(uint256 loanSeed, uint256 payerSeed, uint256 excessWei) external {
        if (loanIds.length == 0) return;
        uint256 loanId = loanIds[loanSeed % loanIds.length];

        (, , uint40 dueDate, bool active, ,) = token.loans(loanId);
        if (!active || block.timestamp > dueDate) return;

        (, , uint256 totalDue) = token.getLoanDebt(loanId);
        excessWei = bound(excessWei, 0, 0.5 ether);
        uint256 sendVal = totalDue + excessWei;

        address payer = _actor(payerSeed);
        if (payer.balance < sendVal) return;

        vm.prank(payer);
        token.repay{value: sendVal}(loanId);
        _checkFloorMonotonicity();
    }

    function liquidate(uint256 loanSeed, uint256 keeperSeed) external {
        if (loanIds.length == 0) return;
        uint256 loanId = loanIds[loanSeed % loanIds.length];
        if (!token.isLiquidatable(loanId)) return;

        address keeper = _actor(keeperSeed);
        vm.prank(keeper);
        token.liquidateExpiredLoan(loanId);
        _checkFloorMonotonicity();
    }

    function liquidateBatchAdversarial(uint256 keeperSeed) external {
        (uint256[] memory ids,,,) = token.getLiquidatableLoans(0, 30);
        if (ids.length == 0) return;

        // Mix expired IDs + duplicate + nonexistent ID (>= nextLoanId) + potentially active ID 0
        uint256[] memory noisy = new uint256[](ids.length + 3);
        for (uint256 i = 0; i < ids.length; ++i) {
            noisy[i] = ids[i];
        }
        noisy[ids.length] = ids[0]; // duplicate
        noisy[ids.length + 1] = token.nextLoanId() + 77; // nonexistent
        noisy[ids.length + 2] = 0; // active or already closed

        address keeper = _actor(keeperSeed);
        vm.prank(keeper);
        token.liquidateExpiredLoans(noisy);
        _checkFloorMonotonicity();
    }

    function stake(uint256 actorSeed, uint256 beneficiarySeed, uint256 fractionBps, bool useFor)
        external
    {
        address actor = _actor(actorSeed);
        address beneficiary = useFor ? _actor(beneficiarySeed) : actor;
        uint256 bal = token.balanceOf(actor);
        if (bal == 0) return;

        fractionBps = bound(fractionBps, 100, 10_000);
        uint256 amt = (bal * fractionBps) / 10_000;
        if (amt == 0) return;

        if (useFor && beneficiary != actor) {
            if (_floorValue(amt) < ProtocolMath.MIN_STAKE_FLOOR_VALUE) {
                if (_floorValue(bal) < ProtocolMath.MIN_STAKE_FLOOR_VALUE) return;
                amt = bal;
            }
        } else {
            uint256 currentStaked = token.stakedBalance(beneficiary);
            if (_floorValue(currentStaked + amt) < ProtocolMath.MIN_STAKE_FLOOR_VALUE) {
                if (_floorValue(currentStaked + bal) < ProtocolMath.MIN_STAKE_FLOOR_VALUE) return;
                amt = bal;
            }
        }

        vm.prank(actor);
        if (useFor) {
            token.stakeFor(amt, beneficiary);
        } else {
            token.stake(amt);
        }
        _checkFloorMonotonicity();
    }

    function unstake(uint256 actorSeed, uint256 fractionBps) external {
        address actor = _actor(actorSeed);
        uint256 staked = token.stakedBalance(actor);
        if (staked == 0) return;

        fractionBps = bound(fractionBps, 100, 10_000);
        uint256 amt = (staked * fractionBps) / 10_000;
        if (amt == 0) return;

        uint256 remaining = staked - amt;
        if (remaining > 0 && _floorValue(remaining) < ProtocolMath.MIN_STAKE_FLOOR_VALUE) {
            amt = staked;
        }

        vm.prank(actor);
        token.unstake(amt);
        _checkFloorMonotonicity();
    }

    function claim(uint256 actorSeed) external {
        address actor = _actor(actorSeed);
        vm.prank(actor);
        token.claimRewards();
        _checkFloorMonotonicity();
    }

    function exitStaking(uint256 actorSeed) external {
        address actor = _actor(actorSeed);
        vm.prank(actor);
        token.exit();
        _checkFloorMonotonicity();
    }

    function warpTime(uint256 delta, bool longJump) external {
        delta = longJump ? bound(delta, 180 days + 1, 220 days) : bound(delta, 1, 30 days);
        vm.warp(block.timestamp + delta);
        _checkFloorMonotonicity();
    }

    function forceSendEth(uint256 amount) external {
        amount = bound(amount, 1 wei, 1 ether);
        vm.deal(address(this), amount);
        new ForceEthSender{value: amount}(payable(address(token)));
        _checkFloorMonotonicity();
    }

    function getActors() external view returns (address[] memory) {
        return actors;
    }
}