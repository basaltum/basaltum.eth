// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Basaltum} from "../src/Basaltum.sol";
import {IBasaltum} from "../src/interfaces/IBasaltum.sol";
import {ProtocolMath} from "../src/libraries/ProtocolMath.sol";

contract BasaltumTest is Test {
    Basaltum internal token;

    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal charlie = makeAddr("charlie");
    address internal keeper = makeAddr("keeper");

    uint256 internal constant GENESIS_SEED = 0.1 ether;
    uint256 internal constant MIN_COLLATERAL = 0.5 ether;

    function setUp() public {
        token = new Basaltum{value: GENESIS_SEED}("Basaltum", "BALT", MIN_COLLATERAL);

        vm.deal(alice, 1_000 ether);
        vm.deal(bob, 20_000 ether);
        vm.deal(charlie, 1_000 ether);
        vm.deal(keeper, 10 ether);
    }

    function test_GenesisState() public view {
        assertEq(token.name(), "Basaltum");
        assertEq(token.symbol(), "BALT");
        assertEq(token.floorPrice(), 0.001 ether);
        assertEq(token.backingReserve(), GENESIS_SEED);
        assertEq(token.totalBorrowed(), 0);
        assertEq(token.totalSupply(), 100 ether);
        assertEq(token.balanceOf(ProtocolMath.DEAD_ADDRESS), 100 ether);
        assertEq(token.MIN_COLLATERAL_FLOOR_VALUE(), MIN_COLLATERAL);
    }

    function test_InputValidationAndConstructorBounds() public {
        // Constructor guards
        vm.expectRevert(IBasaltum.InvalidConfig.selector);
        new Basaltum{value: 0.1 ether}("", "BALT", 0.5 ether);

        vm.expectRevert(IBasaltum.InvalidConfig.selector);
        new Basaltum{value: 0.1 ether}("Basaltum", "", 0.5 ether);

        vm.expectRevert(IBasaltum.InsufficientSeed.selector);
        new Basaltum{value: 0.005 ether}("Basaltum", "BALT", 0.5 ether);

        vm.expectRevert(IBasaltum.InvalidConfig.selector);
        new Basaltum{value: 0.1 ether}("Basaltum", "BALT", 0.005 ether);

        vm.expectRevert(IBasaltum.InvalidConfig.selector);
        new Basaltum{value: 0.1 ether}("Basaltum", "BALT", uint256(type(uint128).max) + 1);

        // Fallback with calldata + ETH reverts
        vm.prank(alice);
        (bool ok,) = address(token).call{value: 1 ether}(abi.encodeWithSignature("doesNotExist()"));
        assertFalse(ok);

        // ZeroAmount & Slippage guards
        vm.startPrank(alice);
        vm.expectRevert(IBasaltum.ZeroAmount.selector);
        token.mint{value: 0}(0);

        (uint256 expectedTokens,) = token.previewMint(1 ether);
        vm.expectRevert(IBasaltum.InsufficientOutput.selector);
        token.mint{value: 1 ether}(expectedTokens + 1);

        uint256 minted = token.mint{value: 1 ether}(expectedTokens);

        vm.expectRevert(IBasaltum.ZeroAmount.selector);
        token.burn(0, 0);

        (uint256 expectedEth,) = token.previewBurn(minted);
        vm.expectRevert(IBasaltum.InsufficientOutput.selector);
        token.burn(minted, expectedEth + 1);

        vm.expectRevert(IBasaltum.LoanNotActive.selector);
        token.getLoanTerms(999);

        vm.expectRevert(IBasaltum.LoanNotActive.selector);
        token.getLoanDebt(999);

        vm.expectRevert(IBasaltum.LoanNotActive.selector);
        token.repay{value: 1 ether}(999);

        vm.expectRevert(IBasaltum.LoanNotActive.selector);
        token.extendLoan{value: 1 ether}(999);

        vm.expectRevert(IBasaltum.LoanNotActive.selector);
        token.liquidateExpiredLoan(999);

        vm.expectRevert(IBasaltum.ZeroAmount.selector);
        token.liquidateExpiredLoans(new uint256[](0));

        // InsufficientPayment guard
        uint256 loanId = token.borrow(minted);
        (, uint256 extInterest, uint256 totalDue) = token.getLoanDebt(loanId);

        vm.expectRevert(IBasaltum.InsufficientPayment.selector);
        token.extendLoan{value: extInterest - 1}(loanId);

        vm.expectRevert(IBasaltum.InsufficientPayment.selector);
        token.repay{value: totalDue - 1}(loanId);
        vm.stopPrank();
    }

    function test_RevertDirectEthTransfer() public {
        vm.prank(alice);
        (bool ok,) = address(token).call{value: 1 ether}("");
        assertFalse(ok);
    }

    function test_ClaimRewardsToAndExitToForNonPayableContract() public {
        NonPayableStaker staker = new NonPayableStaker(token);

        vm.startPrank(alice);
        uint256 minted = token.mint{value: 2 ether}(0);
        assertTrue(token.transfer(address(staker), minted));
        vm.stopPrank();

        staker.stakeAll();
        assertEq(token.stakedBalance(address(staker)), minted);

        vm.deal(bob, 10 ether);
        vm.prank(bob);
        token.mint{value: 5 ether}(0);

        vm.warp(block.timestamp + 1 days);

        // Non-payable contract cannot receive ETH via claimRewards() / exit()
        vm.expectRevert(IBasaltum.EthTransferFailed.selector);
        staker.claimSelf();

        vm.expectRevert(IBasaltum.EthTransferFailed.selector);
        staker.exitSelf();

        // Invalid recipient guards
        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        staker.claimTo(address(0));

        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        staker.claimTo(address(token));

        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        staker.exitTo(address(0));

        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        staker.exitTo(address(token));

        // Claim rewards to an EOA succeeds
        uint256 aliceBeforeClaim = alice.balance;
        staker.claimTo(alice);
        assertGt(alice.balance, aliceBeforeClaim);
        assertEq(token.stakedBalance(address(staker)), minted);

        // Exit after another day sends both unstaked BALT and ETH rewards to alice
        vm.warp(block.timestamp + 1 days);
        uint256 aliceEthBeforeExit = alice.balance;
        uint256 aliceBaltBeforeExit = token.balanceOf(alice);
        staker.exitTo(alice);

        assertGt(alice.balance, aliceEthBeforeExit);
        assertEq(token.balanceOf(alice), aliceBaltBeforeExit + minted);
        assertEq(token.stakedBalance(address(staker)), 0);
        assertEq(token.balanceOf(address(staker)), 0);
        assertEq(token.totalStaked(), 0);
        assertEq(token.totalAccruedRewards(), 0);
        assertEq(token.stakingEthReserved(), 0);

        // Unstake first, then claimRewardsTo later with 0 staked balance
        vm.prank(alice);
        assertTrue(token.transfer(address(staker), minted));
        staker.stakeAll();

        vm.prank(bob);
        token.mint{value: 5 ether}(0);

        vm.warp(block.timestamp + 1 days);
        staker.unstakeAll();
        assertEq(token.stakedBalance(address(staker)), 0);
        assertEq(token.balanceOf(address(staker)), minted);

        vm.warp(block.timestamp + 3 days);
        uint256 aliceEthBeforeDelayedClaim = alice.balance;
        staker.claimTo(alice);
        assertGt(alice.balance, aliceEthBeforeDelayedClaim);
        assertEq(token.totalAccruedRewards(), 0);
        assertEq(token.stakingEthReserved(), 0);
    }

    function test_MintAndBurnRaiseFloorPrice() public {
        uint256 initialFloor = token.floorPrice();

        (uint256 expectedTokens, uint256 expectedFee) = token.previewMint(10 ether);
        assertEq(expectedFee, 0.3 ether);
        assertEq(expectedTokens, 9_700 ether);

        vm.prank(alice);
        uint256 minted = token.mint{value: 10 ether}(expectedTokens);
        assertEq(minted, expectedTokens);

        uint256 floorAfterMint = token.floorPrice();
        assertGt(floorAfterMint, initialFloor);

        uint256 burnAmt = minted / 2;
        (uint256 expectedEthOut,) = token.previewBurn(burnAmt);

        uint256 aliceEthBefore = alice.balance;
        vm.prank(alice);
        uint256 ethOut = token.burn(burnAmt, expectedEthOut);

        assertEq(ethOut, expectedEthOut);
        assertEq(alice.balance, aliceEthBefore + ethOut);
        assertGt(token.floorPrice(), floorAfterMint);
    }

    function test_RevertDustLoan() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 0.2 ether}(0);
        vm.expectRevert(IBasaltum.BelowMinCollateral.selector);
        token.borrow(tokens);
        vm.stopPrank();
    }

    function test_MinStakePreventsOneWeiGriefingAndAllowsFullExit() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 1 ether}(0);

        vm.expectRevert(IBasaltum.BelowMinStake.selector);
        token.stake(1);

        token.stake(tokens);
        assertEq(token.stakedBalance(alice), tokens);

        vm.expectRevert(IBasaltum.BelowMinStake.selector);
        token.unstake(tokens - 1);

        token.exit();
        assertEq(token.stakedBalance(alice), 0);
        assertEq(token.totalStaked(), 0);
        vm.stopPrank();
    }

    function test_LoanMinOneDayInterestAndRefundExcess() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);
        uint256 floorBeforeBorrow = token.floorPrice();

        uint256 ethBeforeBorrow = alice.balance;
        uint256 loanId = token.borrow(tokens);

        assertEq(token.floorPrice(), floorBeforeBorrow);

        uint128 initialFloorValue;
        uint256 principal;
        {
            (address borrower, , , bool active, uint128 collateral, uint128 floorVal) =
                token.loans(loanId);
            initialFloorValue = floorVal;
            principal = ProtocolMath.calcLoanPrincipal(floorVal);
            assertEq(borrower, alice);
            assertTrue(active);
            assertEq(collateral, tokens);
            assertEq(alice.balance, ethBeforeBorrow + principal);
        }

        vm.warp(block.timestamp + 10);
        uint256 totalDue;
        {
            (uint256 debtPrincipal, uint256 interest, uint256 due) = token.getLoanDebt(loanId);
            assertEq(debtPrincipal, principal);
            assertGe(interest, (uint256(initialFloorValue) * 5) / 10_000);
            totalDue = due;
        }

        uint256 ethBeforeRepay = alice.balance;
        token.repay{value: totalDue + 1 ether}(loanId);
        vm.stopPrank();

        // Storage slot deleted on repay (OPT-02)
        {
            (
                address clearedBorrower,
                ,
                ,
                bool stillActive,
                uint128 clearedCol,
                uint128 clearedFloor
            ) = token.loans(loanId);
            assertEq(clearedBorrower, address(0));
            assertFalse(stillActive);
            assertEq(clearedCol, 0);
            assertEq(clearedFloor, 0);
        }

        assertEq(alice.balance, ethBeforeRepay - totalDue);
        assertEq(token.balanceOf(alice), tokens);
        assertEq(token.totalBorrowed(), 0);
        assertGt(token.floorPrice(), floorBeforeBorrow);
    }

    function test_ExtendLoanByThirdPartyResetsDueDateAndRefundsExcess() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);
        uint256 loanId = token.borrow(tokens);
        vm.stopPrank();

        vm.warp(block.timestamp + 179 days);
        uint256 floorBeforeExtend = token.floorPrice();
        (, uint256 interest,) = token.getLoanDebt(loanId);

        uint256 bobEthBefore = bob.balance;
        vm.prank(bob);
        token.extendLoan{value: interest + 0.5 ether}(loanId);

        assertEq(bob.balance, bobEthBefore - interest);
        assertGt(token.floorPrice(), floorBeforeExtend);

        (, uint40 newStart, uint40 newDue, bool active, ,) = token.loans(loanId);
        assertTrue(active);
        assertEq(newStart, block.timestamp);
        assertEq(newDue, block.timestamp + 180 days);
        assertFalse(token.isLiquidatable(loanId));

        vm.warp(block.timestamp + 100 days);
        assertFalse(token.isLiquidatable(loanId));

        (, , uint256 totalDue) = token.getLoanDebt(loanId);
        vm.prank(alice);
        token.repay{value: totalDue}(loanId);
        assertEq(token.balanceOf(alice), tokens);
    }

    function test_MultiRenewalOverTwoYearsThenRepay() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);
        uint256 loanId = token.borrow(tokens);

        // Chain 5 renewals (~2.4 years)
        for (uint256 i = 0; i < 5; ++i) {
            vm.warp(block.timestamp + 175 days);
            (, uint256 interest,) = token.getLoanDebt(loanId);
            token.extendLoan{value: interest}(loanId);
            assertFalse(token.isLiquidatable(loanId));
        }

        vm.warp(block.timestamp + 30 days);
        (, , uint256 totalDue) = token.getLoanDebt(loanId);
        token.repay{value: totalDue}(loanId);
        vm.stopPrank();

        assertEq(token.balanceOf(alice), tokens);
        assertEq(token.totalBorrowed(), 0);
    }

    function test_LoanRepayAtExactDueDateAndRevertAfter() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);
        uint256 loan1 = token.borrow(tokens / 2);
        uint256 loan2 = token.borrow(tokens / 2);

        vm.warp(block.timestamp + 180 days);
        (, uint256 interest1, uint256 totalDue1) = token.getLoanDebt(loan1);
        (, , , , , uint128 initialFloor1) = token.loans(loan1);
        assertEq(interest1, ProtocolMath.calcLoanMaxInterest(initialFloor1));
        token.repay{value: totalDue1}(loan1);

        vm.warp(block.timestamp + 1);
        vm.expectRevert(IBasaltum.LoanExpired.selector);
        token.repay{value: 10 ether}(loan2);

        vm.expectRevert(IBasaltum.LoanExpired.selector);
        token.extendLoan{value: 1 ether}(loan2);
        vm.stopPrank();
    }

    function test_KeeperLiquidationBurnsCollateralAndRaisesFloor() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);
        uint256 loanId = token.borrow(tokens);
        vm.stopPrank();

        (, , , , , uint128 initialFloor) = token.loans(loanId);
        uint256 expectedTip = ProtocolMath.calcLoanKeeperTip(initialFloor);
        uint256 floorBefore = token.floorPrice();
        uint256 supplyBefore = token.totalSupply();

        vm.prank(keeper);
        vm.expectRevert(IBasaltum.LoanNotExpired.selector);
        token.liquidateExpiredLoan(loanId);

        vm.warp(block.timestamp + 180 days + 1);
        assertTrue(token.isLiquidatable(loanId));

        uint256 keeperEthBefore = keeper.balance;
        vm.prank(keeper);
        uint256 paidTip = token.liquidateExpiredLoan(loanId);

        assertEq(paidTip, expectedTip);
        assertEq(keeper.balance, keeperEthBefore + expectedTip);
        assertEq(token.totalSupply(), supplyBefore - tokens);
        assertEq(token.totalBorrowed(), 0);
        assertEq(token.totalCollateralLocked(), 0);
        assertGt(token.floorPrice(), floorBefore);
    }

    function test_BatchLiquidationSkipsAlreadyClosedAndDuplicates() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);
        uint256 loan0 = token.borrow(tokens / 2);
        uint256 loan1 = token.borrow(tokens / 2);
        vm.stopPrank();

        vm.warp(block.timestamp + 180 days + 1);

        vm.prank(bob);
        token.liquidateExpiredLoan(loan0);

        (, , , , , uint128 initialFloor1) = token.loans(loan1);
        uint256 tip1 = ProtocolMath.calcLoanKeeperTip(initialFloor1);
        uint256 keeperEthBefore = keeper.balance;

        uint256[] memory batch = new uint256[](4);
        batch[0] = loan0;
        batch[1] = loan1;
        batch[2] = loan1;
        batch[3] = 999; // nonexistent ID safely skipped

        vm.prank(keeper);
        (uint256 count, uint256 paidTip) = token.liquidateExpiredLoans(batch);

        assertEq(count, 1);
        assertEq(paidTip, tip1);
        assertEq(keeper.balance, keeperEthBefore + tip1);
        assertEq(token.totalCollateralLocked(), 0);
    }

    function test_StakingRealYieldAndAntiJitFlashLoan() public {
        vm.startPrank(alice);
        uint256 aliceTokens = token.mint{value: 10 ether}(0);
        token.stake(aliceTokens);
        vm.stopPrank();

        vm.prank(bob);
        token.mint{value: 100 ether}(0);

        vm.startPrank(charlie);
        uint256 charlieStartEth = charlie.balance;
        uint256 charlieTokens = token.mint{value: 100 ether}(0);
        token.stake(charlieTokens);

        vm.warp(block.timestamp + 12);
        uint256 jitReward = token.earned(charlie);
        token.exit();
        token.burn(charlieTokens, 0);
        vm.stopPrank();

        assertLt(jitReward, 0.001 ether);
        assertLt(charlie.balance, charlieStartEth - 3.9 ether);

        vm.warp(block.timestamp + 7 days);
        uint256 aliceEthBefore = alice.balance;
        vm.prank(alice);
        token.claimRewards();

        assertGt(alice.balance - aliceEthBefore, 1.5 ether);
    }

    function test_HighTvlSmallStreamPrecisionAndNoClaimGriefing() public {
        // Bob creates high TVL (~10,000 ETH -> ~1e25 BALT staked)
        vm.startPrank(bob);
        uint256 bobTokens = token.mint{value: 10_000 ether}(0);
        token.stake(bobTokens);
        vm.stopPrank();

        // Tiny revenue stream: 0.01 ETH mint -> 0.0003 ETH fee -> 0.00009 ETH (9e13 wei) to staking
        vm.prank(alice);
        token.mint{value: 0.01 ether}(0);
        uint256 expectedStream = 90_000_000_000_000; // 0.00009 ETH

        uint256 bobEthBefore = bob.balance;

        // Simulate 200 blocks (12s each): 0-stake charlie spams claimRewards(), bob claims periodically
        for (uint256 i = 1; i <= 200; ++i) {
            vm.warp(block.timestamp + 12);
            vm.prank(charlie);
            token.claimRewards();

            if (i % 20 == 0) {
                vm.prank(bob);
                token.claimRewards();
            }
        }

        // Complete the 7-day stream and exit
        vm.warp(block.timestamp + 7 days);
        vm.prank(bob);
        token.exit();

        uint256 totalReceived = bob.balance - bobEthBefore;
        // With REWARD_PRECISION = 1e36, precision loss is virtually zero (>99.9999%)
        assertGe(totalReceived, expectedStream - 1_000_000);
        // Zero trapped ETH after full exit
        assertEq(token.stakingEthReserved(), 0);
        assertEq(token.totalAccruedRewards(), 0);
    }

    function test_UnstakeAllThenSweepThenClaimDaysLater() public {
        vm.startPrank(alice);
        uint256 aliceTokens = token.mint{value: 10 ether}(0);
        token.stake(aliceTokens);
        vm.stopPrank();

        vm.prank(bob);
        token.mint{value: 100 ether}(0);

        // Day 2: Alice unstakes 100% WITHOUT claiming -> future stream + rounding swept immediately
        vm.warp(block.timestamp + 2 days);
        uint256 expectedReward = token.earned(alice);
        assertGt(expectedReward, 0);

        vm.prank(alice);
        token.unstake(aliceTokens);

        assertEq(token.totalStaked(), 0);
        assertEq(token.totalAccruedRewards(), expectedReward);
        assertEq(token.stakingEthReserved(), expectedReward);

        // 10 days later Alice claims -> receives exact amount and stakingEthReserved drops to 0
        vm.warp(block.timestamp + 10 days);
        uint256 aliceEthBefore = alice.balance;
        vm.prank(alice);
        token.claimRewards();

        assertEq(alice.balance - aliceEthBefore, expectedReward);
        assertEq(token.totalAccruedRewards(), 0);
        assertEq(token.stakingEthReserved(), 0);
    }

    function test_LastStakerExitCancelsStreamAndBlocksNewStakerSniping() public {
        vm.startPrank(alice);
        uint256 aliceTokens = token.mint{value: 10 ether}(0);
        token.stake(aliceTokens);
        vm.stopPrank();

        vm.prank(bob);
        token.mint{value: 100 ether}(0);

        vm.prank(charlie);
        uint256 charlieTokens = token.mint{value: 10 ether}(0);

        vm.warp(block.timestamp + 2 days);
        uint256 reserveBefore = token.backingReserve();
        uint256 floorBefore = token.floorPrice();
        uint256 aliceEthBefore = alice.balance;

        vm.prank(alice);
        token.exit();

        assertGt(alice.balance, aliceEthBefore);
        assertEq(token.totalStaked(), 0);
        assertEq(token.rewardRate(), 0);
        assertEq(token.rewardDust(), 0);
        assertEq(token.stakingEthReserved(), 0);
        assertGt(token.backingReserve(), reserveBefore);
        assertGt(token.floorPrice(), floorBefore);

        vm.prank(charlie);
        token.stake(charlieTokens);

        vm.warp(block.timestamp + 5 days);
        assertEq(token.earned(charlie), 0);
        assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());
    }

    function test_BorrowForAndStakeForStatelessPeriphery() public {
        MockPeriphery periphery = new MockPeriphery(token);

        // Invalid address guards
        vm.startPrank(alice);
        uint256 aliceTokens = token.mint{value: 2 ether}(0);

        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        token.borrowFor(aliceTokens, address(0));

        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        token.borrowFor(aliceTokens, address(token));

        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        token.stakeFor(aliceTokens, address(0));

        vm.expectRevert(IBasaltum.InvalidAddress.selector);
        token.stakeFor(aliceTokens, address(token));
        vm.stopPrank();

        // Stateless 2-iteration loop: Alice sends 2 ETH -> Periphery opens 2 loans owned by Alice
        vm.prank(alice);
        (uint256 loan0, uint256 loan1, uint256 leftoverBALT) =
            periphery.loopTwice{value: 2 ether}();

        // Periphery holds zero ETH and zero BALT (completely stateless/non-custodial)
        assertEq(address(periphery).balance, 0);
        assertEq(token.balanceOf(address(periphery)), 0);
        assertGt(leftoverBALT, 0);

        (address owner0, , , bool active0, ,) = token.loans(loan0);
        (address owner1, , , bool active1, ,) = token.loans(loan1);
        assertEq(owner0, alice);
        assertEq(owner1, alice);
        assertTrue(active0);
        assertTrue(active1);

        // Stateless zap mint -> stakeFor(alice)
        vm.prank(alice);
        periphery.zapMintAndStake{value: 1 ether}();
        assertGt(token.stakedBalance(alice), 0);
        assertEq(token.stakedBalance(address(periphery)), 0);
    }

    function test_StakeForBlocksOneWeiUnstakeGriefingAndGetLoanTerms() public {
        vm.startPrank(alice);
        uint256 aliceTokens = token.mint{value: 1 ether}(0);
        token.stake(aliceTokens);
        uint256 aliceLoan = token.borrow(token.mint{value: 1 ether}(0));
        vm.stopPrank();

        // Verify getLoanTerms() matches derived terms
        (, , , , , uint128 initialFloor) = token.loans(aliceLoan);
        (uint256 principal, uint256 maxInterest, uint256 keeperTip) =
            token.getLoanTerms(aliceLoan);
        assertEq(principal, ProtocolMath.calcLoanPrincipal(initialFloor));
        assertEq(maxInterest, ProtocolMath.calcLoanMaxInterest(initialFloor));
        assertEq(keeperTip, ProtocolMath.calcLoanKeeperTip(initialFloor));

        // Third-party stakeFor() blocks 0-amount and 1-wei front-run griefing
        vm.startPrank(bob);
        uint256 bobTokens = token.mint{value: 0.2 ether}(0);

        vm.expectRevert(IBasaltum.ZeroAmount.selector);
        token.stakeFor(0, alice);

        vm.expectRevert(IBasaltum.BelowMinStake.selector);
        token.stakeFor(1, alice);

        // Valid third-party stakeFor (>= 0.05 ETH) succeeds
        token.stakeFor(bobTokens, alice);
        vm.stopPrank();

        // Alice unstaking her original balance succeeds (remaining bobTokens >= 0.05 ETH)
        vm.prank(alice);
        token.unstake(aliceTokens);
        assertEq(token.stakedBalance(alice), bobTokens);

        // Self-top-up via stakeFor(1, alice) still works for existing staker
        vm.prank(alice);
        token.stakeFor(1, alice);
        assertEq(token.stakedBalance(alice), bobTokens + 1);
    }

    function test_BankRunSolvencyWithActiveLoans() public {
        vm.prank(alice);
        uint256 aliceTokens = token.mint{value: 100 ether}(0);
        vm.prank(bob);
        uint256 bobTokens = token.mint{value: 100 ether}(0);
        vm.prank(charlie);
        uint256 charlieTokens = token.mint{value: 100 ether}(0);

        vm.prank(bob);
        uint256 bobLoanId = token.borrow(bobTokens);

        vm.prank(alice);
        token.burn(aliceTokens, 0);
        vm.prank(charlie);
        token.burn(charlieTokens, 0);

        vm.warp(block.timestamp + 180 days + 1);
        vm.prank(keeper);
        token.liquidateExpiredLoan(bobLoanId);

        assertEq(token.totalBorrowed(), 0);
        assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());
    }

    function test_PaginatedGetLiquidatableLoansWithTipAndWatermark() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);
        uint256 slice = tokens / 4;

        uint256 loan0 = token.borrow(slice);
        vm.warp(block.timestamp + 10 days);
        uint256 loan1 = token.borrow(slice);
        uint256 loan2 = token.borrow(slice);
        vm.warp(block.timestamp + 10 days);
        uint256 loan3 = token.borrow(slice);

        (, , uint256 due0) = token.getLoanDebt(loan0);
        token.repay{value: due0}(loan0);
        (, , uint256 due1) = token.getLoanDebt(loan1);
        token.repay{value: due1}(loan1);
        vm.stopPrank();

        vm.warp(block.timestamp + 170 days + 1);

        uint256 next1;
        {
            (uint256[] memory p1, uint256 tip1, uint256 n1, uint256 firstActive1) =
                token.getLiquidatableLoans(0, 2);
            assertEq(p1.length, 0);
            assertEq(tip1, 0);
            assertEq(n1, 2);
            assertEq(firstActive1, 2);
            next1 = n1;
        }

        {
            (, , , , , uint128 initialFloor2) = token.loans(loan2);
            uint256 expectedTip2 = ProtocolMath.calcLoanKeeperTip(initialFloor2);
            (uint256[] memory p2, uint256 tip2, uint256 next2, uint256 firstActive2) =
                token.getLiquidatableLoans(next1, 50);
            assertEq(p2.length, 1);
            assertEq(p2[0], loan2);
            assertEq(tip2, expectedTip2);
            assertEq(next2, 4);
            assertEq(firstActive2, 2);
        }
        assertFalse(token.isLiquidatable(loan3));
    }

    function test_RevertDirectTokenTransferToContract() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 1 ether}(0);

        vm.expectRevert(IBasaltum.DirectTokenTransferNotAllowed.selector);
        token.transfer(address(token), 1 ether);

        token.approve(bob, tokens);
        vm.stopPrank();

        vm.prank(bob);
        vm.expectRevert(IBasaltum.DirectTokenTransferNotAllowed.selector);
        token.transferFrom(alice, address(token), 1 ether);

        assertEq(token.balanceOf(address(token)), 0);
    }

    function test_ReentrancyBlockedAcrossAllEthPayouts() public {
        bytes4 reentrancySelector = bytes4(keccak256("ReentrancyGuardReentrantCall()"));
        ReentrantAttacker attacker = new ReentrantAttacker(token);
        vm.deal(address(attacker), 100 ether);

        uint256 minted = attacker.mintTokens{value: 10 ether}();

        // 1. Reentrancy on burn()
        attacker.setAttack(ReentrantAttacker.AttackMode.Burn, 0);
        attacker.triggerBurn(minted / 10);
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        // 2. Reentrancy on borrow() and borrowFor()
        attacker.setAttack(ReentrantAttacker.AttackMode.Borrow, 0);
        uint256 attLoan = attacker.triggerBorrow(minted / 4);
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        attacker.setAttack(ReentrantAttacker.AttackMode.BorrowFor, 0);
        attacker.triggerBorrowFor(minted / 4, alice);
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        // 3. Reentrancy on extendLoan() refund path
        vm.warp(block.timestamp + 5 days);
        attacker.setAttack(ReentrantAttacker.AttackMode.ExtendLoan, attLoan);
        attacker.triggerExtend{value: 1 ether}(attLoan);
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        // 4. Reentrancy on repay() refund path
        vm.warp(block.timestamp + 5 days);
        attacker.setAttack(ReentrantAttacker.AttackMode.Repay, attLoan);
        attacker.triggerRepay{value: 5 ether}(attLoan);
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        // 5. Reentrancy on claimRewards(), claimRewardsTo(), and exitTo()
        attacker.triggerStake(minted / 4);
        vm.prank(alice);
        token.mint{value: 20 ether}(0);
        vm.warp(block.timestamp + 2 days);
        attacker.setAttack(ReentrantAttacker.AttackMode.Claim, 0);
        attacker.triggerClaim();
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        vm.warp(block.timestamp + 1 days);
        attacker.setAttack(ReentrantAttacker.AttackMode.ClaimTo, 0);
        attacker.triggerClaimTo(address(attacker));
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        vm.warp(block.timestamp + 1 days);
        attacker.setAttack(ReentrantAttacker.AttackMode.ExitTo, 0);
        attacker.triggerExitTo(address(attacker));
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        // 6 & 7. Reentrancy on liquidateExpiredLoan() and liquidateExpiredLoans()
        vm.startPrank(alice);
        uint256 aliceTokens = token.balanceOf(alice);
        uint256 loanA = token.borrow(aliceTokens / 2);
        uint256 loanB = token.borrow(aliceTokens / 2);
        vm.stopPrank();

        vm.warp(block.timestamp + 180 days + 1);

        attacker.setAttack(ReentrantAttacker.AttackMode.LiquidateSingle, loanA);
        attacker.triggerLiquidateSingle(loanA);
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);

        attacker.setAttack(ReentrantAttacker.AttackMode.LiquidateBatch, loanB);
        attacker.triggerLiquidateBatch(loanB);
        assertTrue(attacker.attackAttempted());
        assertTrue(attacker.reentrancyBlocked());
        assertEq(attacker.lastRevertSelector(), reentrancySelector);
    }

    function test_ExtremeBankRunEightStepScenario() public {
        address[5] memory users = [
            makeAddr("br0"),
            makeAddr("br1"),
            makeAddr("br2"),
            makeAddr("br3"),
            makeAddr("br4")
        ];
        uint256[5] memory bals;

        for (uint256 i = 0; i < 5; ++i) {
            vm.deal(users[i], 100 ether);
            vm.prank(users[i]);
            bals[i] = token.mint{value: 20 ether}(0);
        }
        vm.prank(users[0]);
        token.stake(bals[0]);
        vm.prank(users[1]);
        token.stake(bals[1]);

        vm.prank(users[2]);
        uint256 loan0 = token.borrow(bals[2]);
        vm.startPrank(users[3]);
        uint256 loan1 = token.borrow(bals[3] / 2);
        uint256 loan2 = token.borrow(bals[3] - bals[3] / 2);
        vm.stopPrank();
        vm.prank(users[4]);
        uint256 loan3 = token.borrow(bals[4] / 2);

        uint256 floorBeforeRun = token.floorPrice();
        vm.startPrank(users[4]);
        token.burn(token.balanceOf(users[4]), 0);
        vm.stopPrank();
        vm.startPrank(users[0]);
        token.exit();
        token.burn(token.balanceOf(users[0]), 0);
        vm.stopPrank();
        assertGt(token.floorPrice(), floorBeforeRun);

        vm.warp(block.timestamp + 100 days);
        (, uint256 extInt,) = token.getLoanDebt(loan3);
        vm.prank(users[4]);
        token.extendLoan{value: extInt}(loan3);

        (, , uint256 due1) = token.getLoanDebt(loan1);
        vm.startPrank(users[3]);
        token.repay{value: due1}(loan1);
        token.burn(token.balanceOf(users[3]), 0);
        vm.stopPrank();

        vm.warp(block.timestamp + 80 days + 1);
        assertTrue(token.isLiquidatable(loan0));
        assertTrue(token.isLiquidatable(loan2));
        assertFalse(token.isLiquidatable(loan3));

        vm.startPrank(keeper);
        token.liquidateExpiredLoan(loan0);
        uint256[] memory batch = new uint256[](1);
        batch[0] = loan2;
        token.liquidateExpiredLoans(batch);
        vm.stopPrank();

        vm.warp(block.timestamp + 7 days);
        uint256 br1EthBefore = users[1].balance;
        vm.startPrank(users[1]);
        token.exit();
        assertGt(users[1].balance, br1EthBefore);
        token.burn(token.balanceOf(users[1]), 0);
        vm.stopPrank();

        (, , uint256 due3) = token.getLoanDebt(loan3);
        vm.startPrank(users[4]);
        token.repay{value: due3}(loan3);
        token.burn(token.balanceOf(users[4]), 0);
        vm.stopPrank();

        assertEq(token.totalBorrowed(), 0);
        assertEq(token.totalCollateralLocked(), 0);
        assertEq(token.totalStaked(), 0);
        assertEq(token.stakingEthReserved(), 0);
        assertEq(token.totalSupply(), 100 ether);
        assertGt(token.floorPrice(), floorBeforeRun);
        assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());
    }

    function test_TenStakersLifecycleAndRounding() public {
        address[10] memory stakers;
        uint256[10] memory amounts;

        for (uint256 i = 0; i < 10; ++i) {
            stakers[i] = makeAddr(string.concat("staker", vm.toString(i)));
            vm.deal(stakers[i], 100 ether);
            vm.prank(stakers[i]);
            amounts[i] = token.mint{value: (i + 1) * 0.5 ether}(0);
        }

        for (uint256 i = 0; i < 5; ++i) {
            vm.prank(stakers[i]);
            token.stake(amounts[i]);
        }

        vm.prank(alice);
        token.mint{value: 50 ether}(0);

        vm.warp(block.timestamp + 2 days);
        for (uint256 i = 5; i < 10; ++i) {
            vm.prank(stakers[i]);
            token.stake(amounts[i]);
        }
        vm.prank(bob);
        uint256 bobTokens = token.mint{value: 50 ether}(0);

        vm.warp(block.timestamp + 3 days);
        for (uint256 i = 0; i < 5; ++i) {
            uint256 ethBefore = stakers[i].balance;
            vm.prank(stakers[i]);
            token.exit();
            assertGt(stakers[i].balance, ethBefore);
        }

        vm.prank(bob);
        token.burn(bobTokens / 2, 0);

        vm.warp(block.timestamp + 8 days);
        for (uint256 i = 5; i < 10; ++i) {
            uint256 ethBefore = stakers[i].balance;
            vm.prank(stakers[i]);
            token.exit();
            assertGt(stakers[i].balance, ethBefore);
        }

        // Exact zero trapped ETH after all stakers exit (H-01 fix verified)
        assertEq(token.totalStaked(), 0);
        assertEq(token.totalAccruedRewards(), 0);
        assertEq(token.stakingEthReserved(), 0);
        assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());

        vm.prank(stakers[0]);
        token.stake(amounts[0]);
        vm.prank(alice);
        token.mint{value: 10 ether}(0);

        uint256 reserveBefore = token.backingReserve();
        vm.prank(stakers[0]);
        token.exit();

        assertGt(token.backingReserve(), reserveBefore);
        assertEq(token.rewardRate(), 0);
        assertEq(token.rewardDust(), 0);
        assertEq(token.stakingEthReserved(), 0);
        assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());
    }

    function test_RejectEthBorrowerDoesNotDoSProtocol() public {
        ToggleEthReceiver receiver = new ToggleEthReceiver(token);
        vm.deal(address(receiver), 50 ether);

        uint256 minted = receiver.mintTokens{value: 10 ether}();

        receiver.setRejectEth(true);
        vm.expectRevert(IBasaltum.EthTransferFailed.selector);
        receiver.openLoan(minted / 2);
        assertEq(token.totalBorrowed(), 0);

        receiver.setRejectEth(false);
        uint256 loan0 = receiver.openLoan(minted / 2);
        uint256 loan1 = receiver.openLoan(minted - minted / 2);
        receiver.setRejectEth(true);

        vm.warp(block.timestamp + 10 days);
        (, uint256 extInt,) = token.getLoanDebt(loan0);
        uint256 bobEthBefore = bob.balance;
        vm.prank(bob);
        token.extendLoan{value: extInt + 0.2 ether}(loan0);
        assertEq(bob.balance, bobEthBefore - extInt);

        vm.warp(block.timestamp + 10 days);
        (, , uint256 due0) = token.getLoanDebt(loan0);
        bobEthBefore = bob.balance;
        vm.prank(bob);
        token.repay{value: due0 + 0.2 ether}(loan0);
        assertEq(bob.balance, bobEthBefore - due0);
        assertEq(token.balanceOf(address(receiver)), minted / 2);

        vm.warp(block.timestamp + 160 days + 1);
        assertTrue(token.isLiquidatable(loan1));
        uint256 keeperEthBefore = keeper.balance;
        vm.prank(keeper);
        token.liquidateExpiredLoan(loan1);
        assertGt(keeper.balance, keeperEthBefore);
        assertEq(token.totalBorrowed(), 0);
    }

    function test_ExactMinCollateralBoundaryAndMixedBatchLiquidation() public {
        vm.startPrank(alice);
        uint256 tokens = token.mint{value: 10 ether}(0);

        uint256 totalBacking = token.backingReserve() + token.totalBorrowed();
        uint256 supply = token.totalSupply();
        uint256 exactMinTokens = ((MIN_COLLATERAL * supply) + totalBacking - 1) / totalBacking;

        vm.expectRevert(IBasaltum.BelowMinCollateral.selector);
        token.borrow(exactMinTokens - 1);

        uint256[] memory ids = new uint256[](6);
        ids[0] = token.borrow(exactMinTokens);
        ids[1] = token.borrow(exactMinTokens);
        ids[2] = token.borrow(exactMinTokens);
        ids[3] = token.borrow(exactMinTokens);

        (, , uint256 due3) = token.getLoanDebt(ids[3]);
        token.repay{value: due3}(ids[3]);

        vm.warp(block.timestamp + 20 days);
        ids[4] = token.borrow(tokens / 10);
        ids[5] = token.borrow(tokens / 10);
        vm.stopPrank();

        vm.warp(block.timestamp + 160 days + 1);

        uint256 keeperEthBefore = keeper.balance;
        vm.prank(keeper);
        (uint256 liqCount,) = token.liquidateExpiredLoans(ids);

        assertEq(liqCount, 3);
        assertGt(keeper.balance, keeperEthBefore);
        assertFalse(token.isLiquidatable(ids[0]));
        assertFalse(token.isLiquidatable(ids[1]));
        assertFalse(token.isLiquidatable(ids[2]));

        (, , , bool active4, ,) = token.loans(ids[4]);
        (, , , bool active5, ,) = token.loans(ids[5]);
        assertTrue(active4);
        assertTrue(active5);
    }

    function test_SequentialFullBurnsNeverExceedBackingReserve() public {
        address[5] memory users = [
            makeAddr("seq0"),
            makeAddr("seq1"),
            makeAddr("seq2"),
            makeAddr("seq3"),
            makeAddr("seq4")
        ];

        for (uint256 i = 0; i < 5; ++i) {
            vm.deal(users[i], 50 ether);
            vm.prank(users[i]);
            token.mint{value: 10 ether}(0);
        }

        vm.startPrank(users[0]);
        token.stake(token.balanceOf(users[0]));
        vm.stopPrank();

        vm.startPrank(users[1]);
        uint256 loan1 = token.borrow(token.balanceOf(users[1]));
        vm.stopPrank();

        vm.startPrank(users[2]);
        uint256 loan2 = token.borrow(token.balanceOf(users[2]));
        vm.stopPrank();

        vm.warp(block.timestamp + 50 days);
        (, uint256 extInt,) = token.getLoanDebt(loan1);
        vm.prank(users[1]);
        token.extendLoan{value: extInt}(loan1);

        vm.warp(block.timestamp + 131 days);
        vm.prank(keeper);
        token.liquidateExpiredLoan(loan2);

        vm.warp(block.timestamp + 7 days);
        vm.prank(users[0]);
        token.exit();

        uint256[3] memory freeIdx = [uint256(0), uint256(3), uint256(4)];
        for (uint256 k = 0; k < 3; ++k) {
            address u = users[freeIdx[k]];
            vm.startPrank(u);
            token.burn(token.balanceOf(u), 0);
            vm.stopPrank();
            assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());
        }

        (, , uint256 due1) = token.getLoanDebt(loan1);
        vm.startPrank(users[1]);
        token.repay{value: due1}(loan1);
        token.burn(token.balanceOf(users[1]), 0);
        vm.stopPrank();

        assertEq(token.totalSupply(), 100 ether);
        assertEq(token.totalBorrowed(), 0);
        assertEq(token.totalStaked(), 0);
        assertEq(token.stakingEthReserved(), 0);
        assertEq(token.rewardRate(), 0);
        assertGe(address(token).balance, token.backingReserve() + token.stakingEthReserved());
    }
}

contract MockPeriphery {
    Basaltum public immutable token;

    constructor(Basaltum token_) {
        token = token_;
    }

    receive() external payable {}

    function loopTwice()
        external
        payable
        returns (uint256 loan0, uint256 loan1, uint256 leftoverTokens)
    {
        uint256 t0 = token.mint{value: msg.value}(0);
        loan0 = token.borrowFor(t0, msg.sender);

        uint256 t1 = token.mint{value: address(this).balance}(0);
        loan1 = token.borrowFor(t1, msg.sender);

        leftoverTokens = token.mint{value: address(this).balance}(0);
        bool ok = token.transfer(msg.sender, leftoverTokens);
        require(ok, "TRANSFER_FAILED");
    }

    function zapMintAndStake() external payable {
        uint256 minted = token.mint{value: msg.value}(0);
        token.stakeFor(minted, msg.sender);
    }
}

contract ToggleEthReceiver {
    Basaltum public immutable token;
    bool public rejectEth;

    constructor(Basaltum token_) {
        token = token_;
    }

    function setRejectEth(bool reject_) external {
        rejectEth = reject_;
    }

    function mintTokens() external payable returns (uint256) {
        return token.mint{value: msg.value}(0);
    }

    function openLoan(uint256 collateral) external returns (uint256) {
        return token.borrow(collateral);
    }

    receive() external payable {
        if (rejectEth) revert("ETH_REJECTED");
    }
}

contract ReentrantAttacker {
    enum AttackMode {
        None,
        Burn,
        Borrow,
        BorrowFor,
        ExtendLoan,
        Repay,
        Claim,
        ClaimTo,
        ExitTo,
        LiquidateSingle,
        LiquidateBatch
    }

    Basaltum public immutable token;
    AttackMode public attackMode;
    uint256 public targetLoanId;

    bool public attackAttempted;
    bool public reentrancyBlocked;
    bytes4 public lastRevertSelector;

    constructor(Basaltum token_) {
        token = token_;
    }

    function setAttack(AttackMode mode, uint256 loanId) external {
        attackMode = mode;
        targetLoanId = loanId;
        attackAttempted = false;
        reentrancyBlocked = false;
        lastRevertSelector = bytes4(0);
    }

    function mintTokens() external payable returns (uint256) {
        return token.mint{value: msg.value}(0);
    }

    function triggerBurn(uint256 amount) external {
        token.burn(amount, 0);
    }

    function triggerBorrow(uint256 collateral) external returns (uint256) {
        return token.borrow(collateral);
    }

    function triggerBorrowFor(uint256 collateral, address borrower) external returns (uint256) {
        return token.borrowFor(collateral, borrower);
    }

    function triggerExtend(uint256 loanId) external payable {
        token.extendLoan{value: msg.value}(loanId);
    }

    function triggerRepay(uint256 loanId) external payable {
        token.repay{value: msg.value}(loanId);
    }

    function triggerStake(uint256 amount) external {
        token.stake(amount);
    }

    function triggerClaim() external {
        token.claimRewards();
    }

    function triggerClaimTo(address recipient) external {
        token.claimRewardsTo(recipient);
    }

    function triggerExitTo(address recipient) external {
        token.exitTo(recipient);
    }

    function triggerLiquidateSingle(uint256 loanId) external {
        token.liquidateExpiredLoan(loanId);
    }

    function triggerLiquidateBatch(uint256 loanId) external {
        uint256[] memory ids = new uint256[](1);
        ids[0] = loanId;
        token.liquidateExpiredLoans(ids);
    }

    receive() external payable {
        AttackMode mode = attackMode;
        if (mode == AttackMode.None) return;

        attackMode = AttackMode.None;
        attackAttempted = true;

        if (mode == AttackMode.Burn) {
            try token.burn(1, 0) returns (uint256) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.Borrow) {
            try token.borrow(1) returns (uint256) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.BorrowFor) {
            try token.borrowFor(1, address(this)) returns (uint256) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.ExtendLoan) {
            try token.extendLoan{value: 0}(targetLoanId) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.Repay) {
            try token.repay{value: 0}(targetLoanId) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.Claim) {
            try token.claimRewards() {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.ClaimTo) {
            try token.claimRewardsTo(address(this)) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.ExitTo) {
            try token.exitTo(address(this)) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.LiquidateSingle) {
            try token.liquidateExpiredLoan(targetLoanId) returns (uint256) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        } else if (mode == AttackMode.LiquidateBatch) {
            uint256[] memory ids = new uint256[](1);
            ids[0] = targetLoanId;
            try token.liquidateExpiredLoans(ids) returns (uint256, uint256) {}
            catch (bytes memory reason) {
                _recordRevert(reason);
            }
        }
    }

    function _recordRevert(bytes memory reason) internal {
        reentrancyBlocked = true;
        if (reason.length >= 4) {
            bytes4 sel;
            assembly {
                sel := mload(add(reason, 32))
            }
            lastRevertSelector = sel;
        }
    }
}

contract NonPayableStaker {
    Basaltum public immutable token;

    constructor(Basaltum token_) {
        token = token_;
    }

    function stakeAll() external {
        token.stake(token.balanceOf(address(this)));
    }

    function unstakeAll() external {
        token.unstake(token.stakedBalance(address(this)));
    }

    function claimSelf() external {
        token.claimRewards();
    }

    function exitSelf() external {
        token.exit();
    }

    function claimTo(address recipient) external {
        token.claimRewardsTo(recipient);
    }

    function exitTo(address recipient) external {
        token.exitTo(recipient);
    }
}