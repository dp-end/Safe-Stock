// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MockUSDC} from "../src/MockUSDC.sol";
import {ReserveMonitor} from "../src/ReserveMonitor.sol";

contract ReserveMonitorTest is Test {
    uint256 constant STALE_BLOCKS = 50;
    uint256 constant COLD_AMOUNT = 800_000e6;
    uint256 constant HOT_AMOUNT = 200_000e6;

    MockUSDC token;
    ReserveMonitor monitor;
    address exchange = makeAddr("exchange");
    address cold = makeAddr("cold");
    address hot = makeAddr("hot");

    function setUp() public {
        token = new MockUSDC();
        token.mint(cold, COLD_AMOUNT);
        token.mint(hot, HOT_AMOUNT);

        address[] memory wallets = new address[](2);
        wallets[0] = cold;
        wallets[1] = hot;
        monitor = new ReserveMonitor(IERC20(address(token)), exchange, wallets, STALE_BLOCKS);
    }

    // ------------------------------------------------------------------
    // Reserves and status
    // ------------------------------------------------------------------

    function test_ReservesSumAllWallets() public view {
        assertEq(monitor.reserves(), 1_000_000e6);
    }
}
