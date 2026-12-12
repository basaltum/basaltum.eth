// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

library ProtocolMath {
    uint256 internal constant PRECISION = 1e18;
    uint256 internal constant REWARD_PRECISION = 1e36;
    uint256 internal constant BPS_DENOMINATOR = 10_000;

    // Swap fees
    uint256 internal constant MINT_FEE_BPS = 300; // 3.00%
    uint256 internal constant BURN_FEE_BPS = 200; // 2.00%

    // Revenue split (30% Staking / 70% Backing Reserve)
    uint256 internal constant STAKING_SHARE_BPS = 3_000;

    // Loan terms (90% Principal + 9% Max Interest + 1% Keeper Tip = 100%)
    uint256 internal constant MAX_LTV_BPS = 9_000;
    uint256 internal constant DAILY_INTEREST_BPS = 5; // 0.05% / day
    uint256 internal constant MAX_INTEREST_BPS = 900; // 9.00% max (180 days)
    uint256 internal constant KEEPER_TIP_BPS = 100; // 1.00%

    // Time windows
    uint256 internal constant MIN_LOAN_DURATION = 1 days;
    uint256 internal constant MAX_LOAN_DURATION = 180 days;
    uint256 internal constant REWARDS_DURATION = 7 days;

    // Staking anti-griefing floor (raises cost of opportunistic MEV when totalStaked == 0)
    uint256 internal constant MIN_STAKE_FLOOR_VALUE = 0.05 ether;

    // Technical lower bound for constructor minCollateralFloorValue_ (guarantees keeperTip > 0)
    uint256 internal constant MIN_COLLATERAL_LOWER_BOUND = 0.01 ether;

    // Genesis anti-inflation anchor
    uint256 internal constant MIN_GENESIS_SEED = 0.01 ether;
    uint256 internal constant INITIAL_FLOOR_PRICE = 0.001 ether;
    address internal constant DEAD_ADDRESS = 0x000000000000000000000000000000000000dEaD;

    /// @notice Calculates the guaranteed floor ETH value of a token amount.
    function calcFloorValue(uint256 tokenAmount, uint256 totalBacking, uint256 supply)
        internal
        pure
        returns (uint256)
    {
        return Math.mulDiv(tokenAmount, totalBacking, supply, Math.Rounding.Floor);
    }

    /// @notice Calculates mint output rounding strictly in favor of the vault.
    function calcMint(uint256 ethIn, uint256 totalBacking, uint256 supply)
        internal
        pure
        returns (uint256 tokensOut, uint256 fee)
    {
        fee = Math.mulDiv(ethIn, MINT_FEE_BPS, BPS_DENOMINATOR, Math.Rounding.Ceil);
        uint256 netEth = ethIn - fee;
        tokensOut = Math.mulDiv(netEth, supply, totalBacking, Math.Rounding.Floor);
    }

    /// @notice Calculates burn output rounding strictly in favor of the vault.
    function calcBurn(uint256 tokensIn, uint256 totalBacking, uint256 supply)
        internal
        pure
        returns (uint256 ethOut, uint256 fee)
    {
        uint256 grossEth = Math.mulDiv(tokensIn, totalBacking, supply, Math.Rounding.Floor);
        fee = Math.mulDiv(grossEth, BURN_FEE_BPS, BPS_DENOMINATOR, Math.Rounding.Ceil);
        ethOut = grossEth - fee;
    }

    /// @notice Deterministic loan amounts derived in memory from packed uint128 initialFloorValue.
    function calcLoanPrincipal(uint128 initialFloorValue) internal pure returns (uint256) {
        return (uint256(initialFloorValue) * MAX_LTV_BPS) / BPS_DENOMINATOR;
    }

    function calcLoanMaxInterest(uint128 initialFloorValue) internal pure returns (uint256) {
        return (uint256(initialFloorValue) * MAX_INTEREST_BPS) / BPS_DENOMINATOR;
    }

    function calcLoanKeeperTip(uint128 initialFloorValue) internal pure returns (uint256) {
        return (uint256(initialFloorValue) * KEEPER_TIP_BPS) / BPS_DENOMINATOR;
    }

    /// @notice Calculates accrued loan interest (linear per second, minimum 1 day).
    function calcLoanInterest(
        uint256 initialFloorValue,
        uint256 maxInterest,
        uint256 startTime,
        uint256 currentTime
    ) internal pure returns (uint256) {
        uint256 elapsed = currentTime - startTime;
        if (elapsed >= MAX_LOAN_DURATION) {
            return maxInterest;
        }
        uint256 effectiveSeconds = elapsed < MIN_LOAN_DURATION ? MIN_LOAN_DURATION : elapsed;
        uint256 interest = Math.mulDiv(
            initialFloorValue,
            effectiveSeconds * DAILY_INTEREST_BPS,
            BPS_DENOMINATOR * 1 days,
            Math.Rounding.Ceil
        );
        return interest > maxInterest ? maxInterest : interest;
    }

    /// @notice Calculates the 30% staking share (0 if nobody is staking).
    function calcStakingCut(uint256 revenue, uint256 totalStaked) internal pure returns (uint256) {
        if (totalStaked == 0 || revenue == 0) {
            return 0;
        }
        return Math.mulDiv(revenue, STAKING_SHARE_BPS, BPS_DENOMINATOR, Math.Rounding.Floor);
    }
}