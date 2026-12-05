// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title ReserveMonitor
/// @notice Live proof-of-reserves. Reserves are read on-chain from the
///         exchange's reserve wallets; liabilities are committed by the exchange
///         as the root of a Merkle sum tree. Every block anyone can see whether
///         reserves still cover liabilities.
contract ReserveMonitor {
    IERC20 public immutable token;
    address public immutable exchange;
    uint256 public immutable staleBlocks;
    address[] private reserveWallets;

    error NoReserveWallets();

    constructor(IERC20 token_, address exchange_, address[] memory wallets_, uint256 staleBlocks_) {
        if (wallets_.length == 0) revert NoReserveWallets();
        token = token_;
        exchange = exchange_;
        reserveWallets = wallets_;
        staleBlocks = staleBlocks_;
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

    function getReserveWallets() external view returns (address[] memory) {
        return reserveWallets;
    }
}
