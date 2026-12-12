// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";


interface IBasaltum is IERC20, IERC20Metadata {
    /// @notice Packed into 2 storage slots (31 bytes + 32 bytes).
    ///         Principal (90%), maxInterest (9%), and keeperTip (1%) are derived from initialFloorValue.
    struct Loan {
        address borrower;
        uint40 startTime;
        uint40 dueDate;
        bool active;
        uint128 collateral;
        uint128 initialFloorValue;
    }

    // --- Custom Errors ---
    error ZeroAmount();
    error InvalidAddress();
    error InvalidConfig();
    error InsufficientOutput();
    error InsufficientSeed();
    error BelowMinCollateral();
    error BelowMinStake();
    error LoanNotActive();
    error LoanExpired();
    error LoanNotExpired();
    error InsufficientPayment();
    error InsufficientStake();
    error EthTransferFailed();
    error DirectEthNotAllowed();
    error DirectTokenTransferNotAllowed();

    // --- Events ---
    event Minted(
        address indexed user,
        uint256 ethIn,
        uint256 tokensOut,
        uint256 fee,
        uint256 newFloorPrice
    );
    event Burned(
        address indexed user,
        uint256 tokensIn,
        uint256 ethOut,
        uint256 fee,
        uint256 newFloorPrice
    );
    event LoanOpened(
        uint256 indexed loanId,
        address indexed borrower,
        uint256 collateral,
        uint256 principal,
        uint40 dueDate
    );
    event LoanExtended(
        uint256 indexed loanId,
        address indexed payer,
        uint256 interestPaid,
        uint40 newDueDate
    );
    event LoanRepaid(
        uint256 indexed loanId,
        address indexed payer,
        uint256 principal,
        uint256 interest
    );
    event LoanLiquidated(
        uint256 indexed loanId,
        address indexed keeper,
        uint256 collateralBurned,
        uint256 keeperTip
    );
    event Staked(address indexed user, uint256 amount);
    event Unstaked(address indexed user, uint256 amount);
    event RewardClaimed(address indexed user, uint256 ethAmount);
    event RewardNotified(uint256 ethAmount, uint256 newRewardRate, uint64 periodFinish);
    event UnallocatedRewardsSwept(uint256 ethAmount);

    // --- State Getters ---
    function MIN_COLLATERAL_FLOOR_VALUE() external view returns (uint256);
    function backingReserve() external view returns (uint256);
    function totalBorrowed() external view returns (uint256);
    function totalCollateralLocked() external view returns (uint256);
    function totalStaked() external view returns (uint256);
    function stakingEthReserved() external view returns (uint256);
    function totalAccruedRewards() external view returns (uint256);
    function periodFinish() external view returns (uint64);
    function lastUpdateTime() external view returns (uint64);
    function rewardDust() external view returns (uint64);
    function rewardRate() external view returns (uint256);
    function rewardPerTokenStored() external view returns (uint256);
    function stakedBalance(address account) external view returns (uint256);
    function userRewardPerTokenPaid(address account) external view returns (uint256);
    function accruedRewards(address account) external view returns (uint256);
    function nextLoanId() external view returns (uint256);
    function loans(uint256 loanId)
        external
        view
        returns (
            address borrower,
            uint40 startTime,
            uint40 dueDate,
            bool active,
            uint128 collateral,
            uint128 initialFloorValue
        );

    // --- Views ---
    function floorPrice() external view returns (uint256);
    function previewMint(uint256 ethIn) external view returns (uint256 tokensOut, uint256 fee);
    function previewBurn(uint256 tokensIn) external view returns (uint256 ethOut, uint256 fee);
    function getLoanTerms(uint256 loanId)
        external
        view
        returns (uint256 principal, uint256 maxInterest, uint256 keeperTip);
    function getLoanDebt(uint256 loanId)
        external
        view
        returns (uint256 principal, uint256 interest, uint256 totalDue);
    function isLiquidatable(uint256 loanId) external view returns (bool);
    function getLiquidatableLoans(uint256 fromId, uint256 limit)
        external
        view
        returns (
            uint256[] memory loanIds,
            uint256 totalTip,
            uint256 nextScanId,
            uint256 firstActiveId
        );
    function lastTimeRewardApplicable() external view returns (uint256);
    function rewardPerToken() external view returns (uint256);
    function earned(address account) external view returns (uint256);

    // --- Swap ---
    function mint(uint256 minTokensOut) external payable returns (uint256 tokensOut);
    function burn(uint256 tokenAmount, uint256 minEthOut) external returns (uint256 ethOut);

    // --- Loans & Keeper Mining ---
    function borrow(uint256 collateralAmount) external returns (uint256 loanId);
    function borrowFor(uint256 collateralAmount, address borrower)
        external
        returns (uint256 loanId);
    function extendLoan(uint256 loanId) external payable;
    function repay(uint256 loanId) external payable;
    function liquidateExpiredLoan(uint256 loanId) external returns (uint256 keeperTip);
    function liquidateExpiredLoans(uint256[] calldata loanIds)
        external
        returns (uint256 liquidatedCount, uint256 totalTip);

    // --- Staking ---
    function stake(uint256 amount) external;
    function stakeFor(uint256 amount, address beneficiary) external;
    function unstake(uint256 amount) external;
    function claimRewards() external;
    function claimRewardsTo(address recipient) external;
    function exit() external;
    function exitTo(address recipient) external;
}