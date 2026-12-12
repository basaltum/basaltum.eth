// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {Basaltum} from "../../src/Basaltum.sol";
import {ProtocolMath} from "../../src/libraries/ProtocolMath.sol";
import {BasaltumHandler} from "./BasaltumHandler.sol";

contract BasaltumInvariantTest is StdInvariant, Test {
    Basaltum internal token;
    BasaltumHandler internal handler;

    function setUp() public {
        token = new Basaltum{value: 0.1 ether}("Basaltum", "BALT", 0.5 ether);
        handler = new BasaltumHandler(token);

        targetContract(address(handler));
    }

    /// @notice INVARIANT 1: Floor price never decreases by even 1 wei.
    function invariant_FloorPriceNeverDecreases() public view {
        assertFalse(handler.ghostFloorDropped());
        assertGe(token.floorPrice(), handler.ghostLastFloorPrice());
    }

    /// @notice INVARIANT 2: Physical ETH balance covers backing + staking reserves.
    function invariant_PhysicalSolvency() public view {
        assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());
    }

    /// @notice INVARIANT 3: Liquid reserve covers all unlocked tokens (bank-run proof).
    function invariant_BankRunSolvency() public view {
        uint256 unlockedSupply = token.totalSupply() - token.totalCollateralLocked();
        uint256 totalBacking = token.backingReserve() + token.totalBorrowed();
        uint256 unlockedLiability =
            Math.mulDiv(unlockedSupply, totalBacking, token.totalSupply(), Math.Rounding.Floor);

        assertGe(token.backingReserve(), unlockedLiability);
    }

    /// @notice INVARIANT 4: Contract token balance matches staked + locked collateral exactly.
    function invariant_TokenAccountingConsistency() public view {
        assertEq(
            token.balanceOf(address(token)), token.totalStaked() + token.totalCollateralLocked()
        );
    }

    /// @notice INVARIANT 5: Staking ETH reserve covers all earned rewards across all actors.
    function invariant_StakingReserveCoversEarnedRewards() public view {
        address[] memory actors = handler.getActors();
        uint256 totalEarned = 0;
        for (uint256 i = 0; i < actors.length; ++i) {
            totalEarned += token.earned(actors[i]);
        }
        assertGe(token.stakingEthReserved(), totalEarned);
    }

    /// @notice INVARIANT 6: Reconstructed sum of active loans matches totalBorrowed & totalCollateralLocked.
    function invariant_LoansAccountingReconstruction() public view {
        uint256 count = token.nextLoanId();
        uint256 sumPrincipal = 0;
        uint256 sumCollateral = 0;

        for (uint256 i = 0; i < count; ++i) {
            (, , , bool active, uint128 collateral, uint128 initialFloor) = token.loans(i);
            if (active) {
                sumPrincipal += ProtocolMath.calcLoanPrincipal(initialFloor);
                sumCollateral += collateral;
            }
        }

        assertEq(sumPrincipal, token.totalBorrowed());
        assertEq(sumCollateral, token.totalCollateralLocked());
    }

    /// @notice INVARIANT 7: Reconstructed sum of staked balances matches totalStaked.
    function invariant_StakingBalanceReconstruction() public view {
        address[] memory actors = handler.getActors();
        uint256 sumStaked = 0;
        for (uint256 i = 0; i < actors.length; ++i) {
            sumStaked += token.stakedBalance(actors[i]);
        }
        assertEq(sumStaked, token.totalStaked());
    }

    /// @notice INVARIANT 8: Reconstructed sum of all holder balances matches totalSupply exactly.
    function invariant_SupplyAccountingReconstruction() public view {
        address[] memory actors = handler.getActors();
        uint256 sumBalances =
            token.balanceOf(ProtocolMath.DEAD_ADDRESS) + token.balanceOf(address(token));
        for (uint256 i = 0; i < actors.length; ++i) {
            sumBalances += token.balanceOf(actors[i]);
        }
        assertEq(sumBalances, token.totalSupply());
    }

    /// @notice INVARIANT 9: Zero totalStaked strictly implies zero active reward stream and dust.
    function invariant_ZeroStakeMeansZeroRewardStream() public view {
        if (token.totalStaked() == 0) {
            assertEq(token.rewardRate(), 0);
            assertEq(token.rewardDust(), 0);
        }
    }

    /// @notice INVARIANT 10: totalAccruedRewards matches actors sum and zero trapped ETH remains when totalStaked == 0.
    function invariant_NoTrappedStakingEth() public view {
        address[] memory actors = handler.getActors();
        uint256 sumAccrued = 0;
        for (uint256 i = 0; i < actors.length; ++i) {
            sumAccrued += token.accruedRewards(actors[i]);
        }
        assertEq(sumAccrued, token.totalAccruedRewards());
        assertGe(token.stakingEthReserved(), token.totalAccruedRewards());
        if (token.totalStaked() == 0) {
            assertEq(token.stakingEthReserved(), token.totalAccruedRewards());
        }
    }

    /// @notice INVARIANT 11: Backing reserve always covers keeper tips + staking cuts of all active loans.
    function invariant_LiquidationLiquidityBuffer() public view {
        uint256 count = token.nextLoanId();
        uint256 staked = token.totalStaked();
        uint256 requiredBuffer = 0;

        for (uint256 i = 0; i < count; ++i) {
            (, , , bool active, , uint128 initialFloor) = token.loans(i);
            if (active) {
                uint256 tip = ProtocolMath.calcLoanKeeperTip(initialFloor);
                uint256 sCut = ProtocolMath.calcStakingCut(
                    ProtocolMath.calcLoanMaxInterest(initialFloor), staked
                );
                requiredBuffer += (tip + sCut);
            }
        }

        assertGe(token.backingReserve(), requiredBuffer);
    }
}