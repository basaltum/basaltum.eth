// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";

import {ProtocolMath} from "./libraries/ProtocolMath.sol";
import {BasaltumStorage} from "./core/BasaltumStorage.sol";

/// @title Basaltum (BALT) v1.1
/// @notice Autonomous, immutable, ETH-backed currency on Ethereum with a strictly
///         rising floor price, oracle-free renewable loans, keeper mining, and real-yield staking.
contract Basaltum is ERC20, ReentrancyGuardTransient, BasaltumStorage {
    constructor(string memory name_, string memory symbol_, uint256 minCollateralFloorValue_)
        payable
        ERC20(name_, symbol_)
    {
        if (bytes(name_).length == 0 || bytes(symbol_).length == 0) revert InvalidConfig();
        if (msg.value < ProtocolMath.MIN_GENESIS_SEED) revert InsufficientSeed();
        if (
            minCollateralFloorValue_ < ProtocolMath.MIN_COLLATERAL_LOWER_BOUND
                || minCollateralFloorValue_ > type(uint128).max
        ) {
            revert InvalidConfig();
        }

        MIN_COLLATERAL_FLOOR_VALUE = minCollateralFloorValue_;

        uint256 initialTokens = Math.mulDiv(
            msg.value,
            ProtocolMath.PRECISION,
            ProtocolMath.INITIAL_FLOOR_PRICE,
            Math.Rounding.Floor
        );

        backingReserve = msg.value;
        _mint(ProtocolMath.DEAD_ADDRESS, initialTokens);
    }

    // =========================================================================
    //                    DIRECT ETH & TOKEN TRANSFER PROTECTION
    // =========================================================================

    receive() external payable {
        revert DirectEthNotAllowed();
    }

    fallback() external payable {
        revert DirectEthNotAllowed();
    }

    function transfer(address to, uint256 value)
        public
        override(ERC20, IERC20)
        returns (bool)
    {
        if (to == address(this)) revert DirectTokenTransferNotAllowed();
        return super.transfer(to, value);
    }

    function transferFrom(address from, address to, uint256 value)
        public
        override(ERC20, IERC20)
        returns (bool)
    {
        if (to == address(this)) revert DirectTokenTransferNotAllowed();
        return super.transferFrom(from, to, value);
    }

    // =========================================================================
    //                                VIEW FUNCTIONS
    // =========================================================================

    function floorPrice() public view override returns (uint256) {
        return Math.mulDiv(
            backingReserve + totalBorrowed,
            ProtocolMath.PRECISION,
            totalSupply(),
            Math.Rounding.Floor
        );
    }

    function previewMint(uint256 ethIn)
        external
        view
        override
        returns (uint256 tokensOut, uint256 fee)
    {
        if (ethIn == 0) return (0, 0);
        return ProtocolMath.calcMint(ethIn, backingReserve + totalBorrowed, totalSupply());
    }

    function previewBurn(uint256 tokensIn)
        external
        view
        override
        returns (uint256 ethOut, uint256 fee)
    {
        if (tokensIn == 0) return (0, 0);
        return ProtocolMath.calcBurn(tokensIn, backingReserve + totalBorrowed, totalSupply());
    }

    function getLoanTerms(uint256 loanId)
        external
        view
        override
        returns (uint256 principal, uint256 maxInterest, uint256 keeperTip)
    {
        Loan storage loan = loans[loanId];
        if (!loan.active) revert LoanNotActive();

        uint128 initialFloor = loan.initialFloorValue;
        principal = ProtocolMath.calcLoanPrincipal(initialFloor);
        maxInterest = ProtocolMath.calcLoanMaxInterest(initialFloor);
        keeperTip = ProtocolMath.calcLoanKeeperTip(initialFloor);
    }

    function getLoanDebt(uint256 loanId)
        external
        view
        override
        returns (uint256 principal, uint256 interest, uint256 totalDue)
    {
        Loan storage loan = loans[loanId];
        if (!loan.active) revert LoanNotActive();

        uint128 initialFloor = loan.initialFloorValue;
        principal = ProtocolMath.calcLoanPrincipal(initialFloor);
        interest = ProtocolMath.calcLoanInterest(
            initialFloor,
            ProtocolMath.calcLoanMaxInterest(initialFloor),
            loan.startTime,
            block.timestamp
        );
        totalDue = principal + interest;
    }

    function isLiquidatable(uint256 loanId) external view override returns (bool) {
        Loan storage loan = loans[loanId];
        return loan.active && block.timestamp > loan.dueDate;
    }

    function getLiquidatableLoans(uint256 fromId, uint256 limit)
        external
        view
        override
        returns (
            uint256[] memory loanIds,
            uint256 totalTip,
            uint256 nextScanId,
            uint256 firstActiveId
        )
    {
        uint256 total = nextLoanId;
        if (fromId >= total || limit == 0) {
            uint256 clamped = fromId >= total ? total : fromId;
            return (new uint256[](0), 0, clamped, clamped);
        }

        uint256 remaining = total - fromId;
        uint256 count = limit < remaining ? limit : remaining;
        uint256 end = fromId + count;

        uint256[] memory buffer = new uint256[](count);
        uint256 found = 0;
        firstActiveId = end;
        bool activeSeen = false;

        for (uint256 i = fromId; i < end; ++i) {
            Loan storage loan = loans[i];
            if (loan.active) {
                if (!activeSeen) {
                    firstActiveId = i;
                    activeSeen = true;
                }
                if (block.timestamp > loan.dueDate) {
                    buffer[found] = i;
                    totalTip += ProtocolMath.calcLoanKeeperTip(loan.initialFloorValue);
                    ++found;
                }
            }
        }

        loanIds = new uint256[](found);
        for (uint256 j = 0; j < found; ++j) {
            loanIds[j] = buffer[j];
        }
        nextScanId = end;
    }

    function lastTimeRewardApplicable() public view override returns (uint256) {
        return Math.min(block.timestamp, uint256(periodFinish));
    }

    function rewardPerToken() public view override returns (uint256) {
        if (totalStaked == 0) {
            return rewardPerTokenStored;
        }
        uint256 timeDelta = lastTimeRewardApplicable() - uint256(lastUpdateTime);
        return rewardPerTokenStored
            + Math.mulDiv(
                timeDelta * rewardRate,
                ProtocolMath.REWARD_PRECISION,
                totalStaked,
                Math.Rounding.Floor
            );
    }

    function earned(address account) public view override returns (uint256) {
        return Math.mulDiv(
            stakedBalance[account],
            rewardPerToken() - userRewardPerTokenPaid[account],
            ProtocolMath.REWARD_PRECISION,
            Math.Rounding.Floor
        ) + accruedRewards[account];
    }

    // =========================================================================
    //                           SWAP (MINT / BURN)
    // =========================================================================

    function mint(uint256 minTokensOut)
        external
        payable
        override
        nonReentrant
        returns (uint256 tokensOut)
    {
        if (msg.value == 0) revert ZeroAmount();

        uint256 fee;
        (tokensOut, fee) =
            ProtocolMath.calcMint(msg.value, backingReserve + totalBorrowed, totalSupply());

        if (tokensOut == 0) revert ZeroAmount();
        if (tokensOut < minTokensOut) revert InsufficientOutput();

        uint256 stakingCut = ProtocolMath.calcStakingCut(fee, totalStaked);

        backingReserve += (msg.value - stakingCut);
        if (stakingCut > 0) {
            _notifyReward(stakingCut);
        }

        _mint(msg.sender, tokensOut);

        emit Minted(msg.sender, msg.value, tokensOut, fee, floorPrice());
    }

    function burn(uint256 tokenAmount, uint256 minEthOut)
        external
        override
        nonReentrant
        returns (uint256 ethOut)
    {
        if (tokenAmount == 0) revert ZeroAmount();

        uint256 fee;
        (ethOut, fee) =
            ProtocolMath.calcBurn(tokenAmount, backingReserve + totalBorrowed, totalSupply());

        if (ethOut == 0) revert ZeroAmount();
        if (ethOut < minEthOut) revert InsufficientOutput();

        uint256 stakingCut = ProtocolMath.calcStakingCut(fee, totalStaked);

        // Effects before interaction (CEI)
        _burn(msg.sender, tokenAmount);
        backingReserve -= (ethOut + stakingCut);
        if (stakingCut > 0) {
            _notifyReward(stakingCut);
        }

        emit Burned(msg.sender, tokenAmount, ethOut, fee, floorPrice());

        _sendEth(msg.sender, ethOut);
    }

    // =========================================================================
    //                     ORACLE-FREE LOANS & KEEPER MINING
    // =========================================================================

    function borrow(uint256 collateralAmount)
        external
        override
        nonReentrant
        returns (uint256 loanId)
    {
        return _borrow(collateralAmount, msg.sender);
    }

    /// @notice Opens a loan on behalf of `borrower` (enables stateless periphery contracts).
    ///         Collateral is pulled from `msg.sender` and ETH principal is sent to `msg.sender`;
    ///         loan ownership and repaid collateral belong strictly to `borrower`.
    function borrowFor(uint256 collateralAmount, address borrower)
        external
        override
        nonReentrant
        returns (uint256 loanId)
    {
        if (borrower == address(0) || borrower == address(this)) revert InvalidAddress();
        return _borrow(collateralAmount, borrower);
    }

    /// @notice Renews an active loan for another 180 days by paying accrued interest only.
    function extendLoan(uint256 loanId) external payable override nonReentrant {
        Loan storage loan = loans[loanId];
        if (!loan.active) revert LoanNotActive();
        if (block.timestamp > loan.dueDate) revert LoanExpired();

        uint128 initialFloor = loan.initialFloorValue;
        uint256 interest = ProtocolMath.calcLoanInterest(
            initialFloor,
            ProtocolMath.calcLoanMaxInterest(initialFloor),
            loan.startTime,
            block.timestamp
        );
        if (msg.value < interest) revert InsufficientPayment();

        uint256 refund = msg.value - interest;
        uint40 newStartTime = SafeCast.toUint40(block.timestamp);
        uint40 newDueDate = SafeCast.toUint40(block.timestamp + ProtocolMath.MAX_LOAN_DURATION);

        uint256 stakingCut = ProtocolMath.calcStakingCut(interest, totalStaked);

        // Effects before interaction (CEI)
        loan.startTime = newStartTime;
        loan.dueDate = newDueDate;
        backingReserve += (interest - stakingCut);
        if (stakingCut > 0) {
            _notifyReward(stakingCut);
        }

        emit LoanExtended(loanId, msg.sender, interest, newDueDate);

        if (refund > 0) {
            _sendEth(msg.sender, refund);
        }
    }

    function repay(uint256 loanId) external payable override nonReentrant {
        Loan memory loan = loans[loanId];
        if (!loan.active) revert LoanNotActive();
        if (block.timestamp > loan.dueDate) revert LoanExpired();

        uint128 initialFloor = loan.initialFloorValue;
        uint256 principal = ProtocolMath.calcLoanPrincipal(initialFloor);
        uint256 interest = ProtocolMath.calcLoanInterest(
            initialFloor,
            ProtocolMath.calcLoanMaxInterest(initialFloor),
            loan.startTime,
            block.timestamp
        );
        uint256 totalDue = principal + interest;
        if (msg.value < totalDue) revert InsufficientPayment();

        uint256 refund = msg.value - totalDue;
        uint256 stakingCut = ProtocolMath.calcStakingCut(interest, totalStaked);

        // Effects before interaction (CEI) + storage refund (EIP-3529)
        delete loans[loanId];
        totalCollateralLocked -= loan.collateral;
        totalBorrowed -= principal;
        backingReserve += (totalDue - stakingCut);
        if (stakingCut > 0) {
            _notifyReward(stakingCut);
        }

        _transfer(address(this), loan.borrower, loan.collateral);

        emit LoanRepaid(loanId, msg.sender, principal, interest);

        if (refund > 0) {
            _sendEth(msg.sender, refund);
        }
    }

    function liquidateExpiredLoan(uint256 loanId)
        external
        override
        nonReentrant
        returns (uint256 keeperTip)
    {
        Loan storage loan = loans[loanId];
        if (!loan.active) revert LoanNotActive();
        if (block.timestamp <= loan.dueDate) revert LoanNotExpired();

        uint256 collateral;
        uint256 principal;
        uint256 stakingCut;
        (collateral, principal, stakingCut, keeperTip) =
            _closeExpiredLoan(loanId, loan, totalStaked);

        _finalizeLiquidation(collateral, principal, stakingCut, keeperTip);
    }

    function liquidateExpiredLoans(uint256[] calldata loanIds)
        external
        override
        nonReentrant
        returns (uint256 liquidatedCount, uint256 totalTip)
    {
        uint256 len = loanIds.length;
        if (len == 0) revert ZeroAmount();

        uint256 totalCollateral = 0;
        uint256 totalPrincipal = 0;
        uint256 totalStakingCut = 0;
        uint256 staked = totalStaked;

        for (uint256 i = 0; i < len; ++i) {
            uint256 loanId = loanIds[i];
            Loan storage loan = loans[loanId];
            if (!loan.active || block.timestamp <= loan.dueDate) continue;

            (uint256 col, uint256 prin, uint256 sCut, uint256 tip) =
                _closeExpiredLoan(loanId, loan, staked);

            totalCollateral += col;
            totalPrincipal += prin;
            totalStakingCut += sCut;
            totalTip += tip;
            ++liquidatedCount;
        }

        if (liquidatedCount == 0) revert LoanNotExpired();

        _finalizeLiquidation(totalCollateral, totalPrincipal, totalStakingCut, totalTip);
    }

    // =========================================================================
    //                        REAL-YIELD ETH STAKING
    // =========================================================================

    function stake(uint256 amount) external override nonReentrant {
        _stake(amount, msg.sender);
    }

    /// @notice Stakes tokens on behalf of `beneficiary` (enables stateless zap contracts).
    function stakeFor(uint256 amount, address beneficiary) external override nonReentrant {
        if (beneficiary == address(0) || beneficiary == address(this)) revert InvalidAddress();
        _stake(amount, beneficiary);
    }

    function unstake(uint256 amount) external override nonReentrant {
        _unstake(amount, msg.sender);
    }

    function claimRewards() external override nonReentrant {
        _claimRewards(msg.sender);
    }

    /// @notice Claims accrued ETH rewards to a custom `recipient` (supports non-payable staker contracts).
    function claimRewardsTo(address recipient) external override nonReentrant {
        if (recipient == address(0) || recipient == address(this)) revert InvalidAddress();
        _claimRewards(recipient);
    }

    function exit() external override nonReentrant {
        _exit(msg.sender);
    }

    /// @notice Unstakes full balance and sends both unstaked tokens and accrued ETH rewards to `recipient`.
    function exitTo(address recipient) external override nonReentrant {
        if (recipient == address(0) || recipient == address(this)) revert InvalidAddress();
        _exit(recipient);
    }

    // =========================================================================
    //                           INTERNAL HELPERS
    // =========================================================================

    function _borrow(uint256 collateralAmount, address borrower)
        internal
        returns (uint256 loanId)
    {
        if (collateralAmount == 0) revert ZeroAmount();

        uint256 floorValue = ProtocolMath.calcFloorValue(
            collateralAmount, backingReserve + totalBorrowed, totalSupply()
        );
        if (floorValue < MIN_COLLATERAL_FLOOR_VALUE) revert BelowMinCollateral();

        uint128 packedCollateral = SafeCast.toUint128(collateralAmount);
        uint128 packedFloorValue = SafeCast.toUint128(floorValue);
        uint256 principal = ProtocolMath.calcLoanPrincipal(packedFloorValue);

        loanId = nextLoanId++;
        uint40 startTime = SafeCast.toUint40(block.timestamp);
        uint40 dueDate = SafeCast.toUint40(block.timestamp + ProtocolMath.MAX_LOAN_DURATION);

        // Effects before interaction (CEI)
        _transfer(msg.sender, address(this), collateralAmount);
        totalCollateralLocked += collateralAmount;
        backingReserve -= principal;
        totalBorrowed += principal;

        loans[loanId] = Loan({
            borrower: borrower,
            startTime: startTime,
            dueDate: dueDate,
            active: true,
            collateral: packedCollateral,
            initialFloorValue: packedFloorValue
        });

        emit LoanOpened(loanId, borrower, collateralAmount, principal, dueDate);

        _sendEth(msg.sender, principal);
    }

    function _stake(uint256 amount, address beneficiary) internal {
        if (amount == 0) revert ZeroAmount();

        uint256 newBalance = stakedBalance[beneficiary] + amount;
        uint256 amountToCheck = beneficiary == msg.sender ? newBalance : amount;
        if (
            ProtocolMath.calcFloorValue(
                amountToCheck, backingReserve + totalBorrowed, totalSupply()
            ) < ProtocolMath.MIN_STAKE_FLOOR_VALUE
        ) {
            revert BelowMinStake();
        }

        _updateReward(beneficiary);

        totalStaked += amount;
        stakedBalance[beneficiary] = newBalance;
        _transfer(msg.sender, address(this), amount);

        emit Staked(beneficiary, amount);
    }

    function _closeExpiredLoan(uint256 loanId, Loan storage loan, uint256 staked)
        internal
        returns (uint256 collateral, uint256 principal, uint256 stakingCut, uint256 keeperTip)
    {
        collateral = loan.collateral;
        uint128 initialFloor = loan.initialFloorValue;

        principal = ProtocolMath.calcLoanPrincipal(initialFloor);
        keeperTip = ProtocolMath.calcLoanKeeperTip(initialFloor);
        stakingCut =
            ProtocolMath.calcStakingCut(ProtocolMath.calcLoanMaxInterest(initialFloor), staked);

        delete loans[loanId];

        emit LoanLiquidated(loanId, msg.sender, collateral, keeperTip);
    }

    function _finalizeLiquidation(
        uint256 totalCollateral,
        uint256 totalPrincipal,
        uint256 totalStakingCut,
        uint256 totalTip
    ) internal {
        totalCollateralLocked -= totalCollateral;
        totalBorrowed -= totalPrincipal;
        backingReserve -= (totalTip + totalStakingCut);

        _burn(address(this), totalCollateral);

        if (totalStakingCut > 0) {
            _notifyReward(totalStakingCut);
        }

        _sendEth(msg.sender, totalTip);
    }

    function _unstake(uint256 amount, address recipient) internal {
        if (amount == 0) revert ZeroAmount();
        uint256 currentStaked = stakedBalance[msg.sender];
        if (currentStaked < amount) revert InsufficientStake();

        _updateReward(msg.sender);

        uint256 newBalance = currentStaked - amount;
        if (
            newBalance > 0
                && ProtocolMath.calcFloorValue(
                    newBalance, backingReserve + totalBorrowed, totalSupply()
                ) < ProtocolMath.MIN_STAKE_FLOOR_VALUE
        ) {
            revert BelowMinStake();
        }

        totalStaked -= amount;
        stakedBalance[msg.sender] = newBalance;
        _transfer(address(this), recipient, amount);

        emit Unstaked(msg.sender, amount);

        if (totalStaked == 0) {
            _cancelIdleRewardStream();
        }
    }

    function _cancelIdleRewardStream() internal {
        // With totalStaked == 0, sum(earned(u)) == totalAccruedRewards exactly to the wei.
        // Sweeping (stakingEthReserved - totalAccruedRewards) recovers future stream + dust + rounding.
        uint256 sweepable = stakingEthReserved - totalAccruedRewards;
        if (sweepable > 0) {
            stakingEthReserved -= sweepable;
            backingReserve += sweepable;
            emit UnallocatedRewardsSwept(sweepable);
        }

        rewardRate = 0;
        rewardDust = 0;
        uint64 nowTs = SafeCast.toUint64(block.timestamp);
        periodFinish = nowTs;
        lastUpdateTime = nowTs;
    }

    function _claimRewards(address recipient) internal {
        if (stakedBalance[msg.sender] > 0) {
            _updateReward(msg.sender);
        }
        _payoutAccruedRewards(recipient);
    }

    function _exit(address recipient) internal {
        uint256 staked = stakedBalance[msg.sender];
        if (staked > 0) {
            _unstake(staked, recipient);
        }
        _payoutAccruedRewards(recipient);
    }

    function _payoutAccruedRewards(address recipient) internal {
        uint256 reward = accruedRewards[msg.sender];
        if (reward == 0) return;

        accruedRewards[msg.sender] = 0;
        totalAccruedRewards -= reward;
        stakingEthReserved -= reward;

        emit RewardClaimed(msg.sender, reward);
        _sendEth(recipient, reward);
    }

    function _updateReward(address account) internal {
        uint256 rpt = rewardPerToken();
        rewardPerTokenStored = rpt;
        lastUpdateTime = SafeCast.toUint64(lastTimeRewardApplicable());

        if (account != address(0)) {
            uint256 staked = stakedBalance[account];
            if (staked > 0) {
                uint256 delta = Math.mulDiv(
                    staked,
                    rpt - userRewardPerTokenPaid[account],
                    ProtocolMath.REWARD_PRECISION,
                    Math.Rounding.Floor
                );
                if (delta > 0) {
                    accruedRewards[account] += delta;
                    totalAccruedRewards += delta;
                }
            }
            userRewardPerTokenPaid[account] = rpt;
        }
    }

    function _notifyReward(uint256 amount) internal {
        _updateReward(address(0));

        uint256 totalToDistribute;
        uint256 finish = uint256(periodFinish);
        if (block.timestamp >= finish) {
            totalToDistribute = amount + uint256(rewardDust);
        } else {
            uint256 remaining = finish - block.timestamp;
            uint256 leftover = remaining * rewardRate;
            totalToDistribute = amount + leftover + uint256(rewardDust);
        }

        rewardRate = totalToDistribute / ProtocolMath.REWARDS_DURATION;
        rewardDust = SafeCast.toUint64(totalToDistribute % ProtocolMath.REWARDS_DURATION);
        lastUpdateTime = SafeCast.toUint64(block.timestamp);
        periodFinish = SafeCast.toUint64(block.timestamp + ProtocolMath.REWARDS_DURATION);
        stakingEthReserved += amount;

        emit RewardNotified(amount, rewardRate, periodFinish);
    }

    function _sendEth(address to, uint256 amount) internal {
        (bool ok,) = payable(to).call{value: amount}("");
        if (!ok) revert EthTransferFailed();
    }
}