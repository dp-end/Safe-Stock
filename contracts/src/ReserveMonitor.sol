// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title ReserveMonitor
/// @notice Live proof-of-reserves. Reserves are read on-chain from the
///         exchange's reserve wallets; liabilities are committed by the exchange
///         as the root of a Merkle sum tree. Every block anyone can see whether
///         reserves still cover liabilities.
contract ReserveMonitor {
    /// @notice One step of an inclusion proof: the sibling node on the path to the root.
    struct ProofStep {
        bytes32 siblingHash;
        uint256 siblingSum;
        bool siblingOnLeft;
    }

    uint8 public constant STATUS_HEALTHY = 0; // reserves >= liabilities
    uint8 public constant STATUS_UNDER_RESERVED = 1; // reserves < liabilities
    uint8 public constant STATUS_STALE = 2; // no commit yet, or none for staleBlocks blocks

    IERC20 public immutable token;
    address public immutable exchange;
    uint256 public immutable staleBlocks;
    address[] private reserveWallets;

    bytes32 public liabilitiesRoot;
    uint256 public totalLiabilities;
    uint256 public lastCommitBlock;

    event LiabilitiesCommitted(bytes32 indexed root, uint256 total, uint256 reserves, uint256 blockNumber);
    event Alarm(uint8 indexed statusCode, uint256 reserves, uint256 liabilities, uint256 blockNumber);
    event Dispute(address indexed sender, bytes32 indexed userHash, uint256 claimedBalance, uint256 blockNumber);

    error NotExchange();
    error ZeroLiabilities();
    error NoReserveWallets();

    constructor(IERC20 token_, address exchange_, address[] memory wallets_, uint256 staleBlocks_) {
        if (wallets_.length == 0) revert NoReserveWallets();
        token = token_;
        exchange = exchange_;
        reserveWallets = wallets_;
        staleBlocks = staleBlocks_;
    }

    // ---------------------------------------------------------------------
    // Exchange
    // ---------------------------------------------------------------------

    /// @notice The exchange publishes the Merkle sum tree root of all user balances.
    function commitLiabilities(bytes32 root, uint256 total) external {
        if (msg.sender != exchange) revert NotExchange();
        if (total == 0) revert ZeroLiabilities();

        liabilitiesRoot = root;
        totalLiabilities = total;
        lastCommitBlock = block.number;

        uint256 r = reserves();
        emit LiabilitiesCommitted(root, total, r, block.number);
        if (r < total) emit Alarm(STATUS_UNDER_RESERVED, r, total, block.number);
    }

    // ---------------------------------------------------------------------
    // Anyone
    // ---------------------------------------------------------------------

    /// @notice Sum of the token balances of all reserve wallets, read from the token itself.
    function reserves() public view returns (uint256 sum) {
        uint256 n = reserveWallets.length;
        for (uint256 i; i < n; ++i) {
            sum += token.balanceOf(reserveWallets[i]);
        }
    }

    /// @notice Current status and reserve ratio in basis points (10526 = 105.26%).
    function status() external view returns (uint8 code, uint256 ratioBps) {
        return _status(reserves());
    }

    /// @notice Everything the dashboard needs in one call.
    function snapshot()
        external
        view
        returns (
            uint256 reserves_,
            uint256 liabilities,
            uint8 code,
            uint256 ratioBps,
            uint256 lastCommit,
            uint256 currentBlock
        )
    {
        reserves_ = reserves();
        (code, ratioBps) = _status(reserves_);
        return (reserves_, totalLiabilities, code, ratioBps, lastCommitBlock, block.number);
    }

    /// @notice Writes the current alarm to the chain. The contract cannot see token
    ///         transfers, so someone (dashboard, bot, anyone) calls this to record it.
    function poke() external returns (uint8 code) {
        uint256 r = reserves();
        (code,) = _status(r);
        if (code != STATUS_HEALTHY) emit Alarm(code, r, totalLiabilities, block.number);
    }

    /// @notice Public signal from a user who is missing from the tree or has a wrong balance.
    function dispute(bytes32 userHash, uint256 claimedBalance) external {
        emit Dispute(msg.sender, userHash, claimedBalance, block.number);
    }

    function getReserveWallets() external view returns (address[] memory) {
        return reserveWallets;
    }

    // ---------------------------------------------------------------------
    // Merkle sum tree
    // ---------------------------------------------------------------------

    /// @dev 0x00 prefix: a leaf can never be read as an inner node.
    function leafHash(bytes32 userHash, uint256 balance) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(bytes1(0x00), userHash, balance));
    }

    /// @dev 0x01 prefix; both child sums are hashed separately.
    function nodeHash(bytes32 leftHash, uint256 leftSum, bytes32 rightHash, uint256 rightSum)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encodePacked(bytes1(0x01), leftHash, leftSum, rightHash, rightSum));
    }

    /// @notice True if (userHash, balance) is a leaf of the committed tree and the
    ///         path sums up to the committed total liabilities.
    function verifyInclusion(bytes32 userHash, uint256 balance, ProofStep[] calldata proof)
        external
        view
        returns (bool)
    {
        if (lastCommitBlock == 0) return false;

        bytes32 hash = leafHash(userHash, balance);
        uint256 sum = balance;
        for (uint256 i; i < proof.length; ++i) {
            ProofStep calldata step = proof[i];
            hash = step.siblingOnLeft
                ? nodeHash(step.siblingHash, step.siblingSum, hash, sum)
                : nodeHash(hash, sum, step.siblingHash, step.siblingSum);
            sum += step.siblingSum;
        }
        return hash == liabilitiesRoot && sum == totalLiabilities;
    }

    // ---------------------------------------------------------------------
    // Internal
    // ---------------------------------------------------------------------

    function _status(uint256 r) internal view returns (uint8 code, uint256 ratioBps) {
        if (lastCommitBlock == 0) return (STATUS_STALE, 0);
        ratioBps = r * 10_000 / totalLiabilities;
        if (r < totalLiabilities) return (STATUS_UNDER_RESERVED, ratioBps);
        if (block.number - lastCommitBlock > staleBlocks) return (STATUS_STALE, ratioBps);
        return (STATUS_HEALTHY, ratioBps);
    }
}
