// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {ReserveMonitor} from "../src/ReserveMonitor.sol";

/// @notice Deploys MockUSDC and ReserveMonitor, then fills the reserve wallets:
///         cold 800,000 tUSDC + hot 200,000 tUSDC = 1,000,000 tUSDC.
///         Reads PRIVATE_KEY_EXCHANGE, COLD_ADDRESS, HOT_ADDRESS, STALE_BLOCKS from .env.
contract Deploy is Script {
    uint256 constant COLD_AMOUNT = 800_000e6;
    uint256 constant HOT_AMOUNT = 200_000e6;

    function run() external {
        uint256 exchangeKey = vm.envUint("PRIVATE_KEY_EXCHANGE");
        address exchange = vm.addr(exchangeKey);
        address cold = vm.envAddress("COLD_ADDRESS");
        address hot = vm.envAddress("HOT_ADDRESS");
        uint256 staleBlocks = vm.envUint("STALE_BLOCKS");

        address[] memory wallets = new address[](2);
        wallets[0] = cold;
        wallets[1] = hot;

        vm.startBroadcast(exchangeKey);
        MockUSDC token = new MockUSDC();
        ReserveMonitor monitor = new ReserveMonitor(IERC20(address(token)), exchange, wallets, staleBlocks);
        token.mint(cold, COLD_AMOUNT);
        token.mint(hot, HOT_AMOUNT);
        vm.stopBroadcast();

        console.log("MockUSDC:      ", address(token));
        console.log("ReserveMonitor:", address(monitor));
        console.log("Exchange:      ", exchange);
        console.log("Stale blocks:  ", staleBlocks);
    }
}
