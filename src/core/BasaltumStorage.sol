// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IBasaltum} from "../interfaces/IBasaltum.sol";

abstract contract BasaltumStorage is IBasaltum {
    // --- Immutable deployment parameter ---
    uint256 public immutable override MIN_COLLATERAL_FLOOR_VALUE;

    // --- Vault accounting (strictly separated from address(this).balance) ---
    uint256 public override backingReserve; // R_liquido
    uint256 public override totalBorrowed; // B_prestado
    uint256 public override totalCollateralLocked; // Tokens locked as active loan collateral
    uint256 public override totalStaked; // Tokens locked in real-yield staking
    uint256 public override stakingEthReserved; // ETH strictly reserved for staking payouts
    uint256 public override totalAccruedRewards; // Sum of finalized accruedRewards across all accounts

    // --- Staking state (Synthetix 7-day linear stream, timestamps & dust packed in 1 slot) ---
    uint64 public override periodFinish;
    uint64 public override lastUpdateTime;
    uint64 public override rewardDust;

    uint256 public override rewardRate;
    uint256 public override rewardPerTokenStored;

    mapping(address => uint256) public override stakedBalance;
    mapping(address => uint256) public override userRewardPerTokenPaid;
    mapping(address => uint256) public override accruedRewards;

    // --- Loan state ---
    uint256 public override nextLoanId;
    mapping(uint256 => Loan) public override loans;
}