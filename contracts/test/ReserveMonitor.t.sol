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
    uint256 constant LIABILITIES = 950_000e6;
    bytes32 constant SOME_ROOT = keccak256("some root");

    MockUSDC token;
    ReserveMonitor monitor;
    address exchange = makeAddr("exchange");
    address cold = makeAddr("cold");
    address hot = makeAddr("hot");
    address escape = makeAddr("escape");

    function setUp() public {
        token = new MockUSDC();
        token.mint(cold, COLD_AMOUNT);
        token.mint(hot, HOT_AMOUNT);

        address[] memory wallets = new address[](2);
        wallets[0] = cold;
        wallets[1] = hot;
        monitor = new ReserveMonitor(IERC20(address(token)), exchange, wallets, STALE_BLOCKS);
    }

    function _commit(bytes32 root, uint256 total) internal {
        vm.prank(exchange);
        monitor.commitLiabilities(root, total);
    }

    // ------------------------------------------------------------------
    // Reserves and status
    // ------------------------------------------------------------------

    function test_ReservesSumAllWallets() public view {
        assertEq(monitor.reserves(), 1_000_000e6);
    }

    function test_StaleBeforeFirstCommit() public view {
        (uint8 code, uint256 ratio) = monitor.status();
        assertEq(code, monitor.STATUS_STALE());
        assertEq(ratio, 0);
    }

    /// Test 1: reserves >= liabilities -> healthy, 105.26%
    function test_HealthyWhenReservesCoverLiabilities() public {
        _commit(SOME_ROOT, LIABILITIES);
        (uint8 code, uint256 ratio) = monitor.status();
        assertEq(code, monitor.STATUS_HEALTHY());
        assertEq(ratio, 10526);
    }

    /// Test 2: founder moves 200k out -> under-reserved, 84.21%, poke() records the alarm
    function test_UnderReservedAfterEscape_PokeEmitsAlarm() public {
        _commit(SOME_ROOT, LIABILITIES);

        vm.prank(cold);
        token.transfer(escape, 200_000e6);

        (uint8 code, uint256 ratio) = monitor.status();
        assertEq(code, monitor.STATUS_UNDER_RESERVED());
        assertEq(ratio, 8421);

        vm.expectEmit(true, false, false, true, address(monitor));
        emit ReserveMonitor.Alarm(1, 800_000e6, LIABILITIES, block.number);
        monitor.poke();
    }

    function test_CommitEmitsAlarmWhenUnderReserved() public {
        vm.prank(cold);
        token.transfer(escape, 200_000e6);

        vm.expectEmit(true, false, false, true, address(monitor));
        emit ReserveMonitor.Alarm(1, 800_000e6, LIABILITIES, block.number);
        _commit(SOME_ROOT, LIABILITIES);
    }

    function test_PokeDoesNothingWhenHealthy() public {
        _commit(SOME_ROOT, LIABILITIES);
        vm.recordLogs();
        monitor.poke();
        assertEq(vm.getRecordedLogs().length, 0);
    }

    /// Test 3: exactly STALE_BLOCKS later still healthy, one more block -> stale
    function test_StaleAfterThreshold() public {
        _commit(SOME_ROOT, LIABILITIES);

        vm.roll(block.number + STALE_BLOCKS);
        (uint8 code,) = monitor.status();
        assertEq(code, monitor.STATUS_HEALTHY());

        vm.roll(block.number + 1);
        (code,) = monitor.status();
        assertEq(code, monitor.STATUS_STALE());
    }

    function test_SnapshotReturnsEverything() public {
        _commit(SOME_ROOT, LIABILITIES);
        vm.roll(block.number + 5);
        (uint256 r, uint256 l, uint8 code, uint256 ratio, uint256 lastCommit, uint256 current) = monitor.snapshot();
        assertEq(r, 1_000_000e6);
        assertEq(l, LIABILITIES);
        assertEq(code, 0);
        assertEq(ratio, 10526);
        assertEq(current - lastCommit, 5);
    }

    /// Test 6: only the exchange can commit
    function test_RevertWhen_NotExchangeCommits() public {
        vm.expectRevert(ReserveMonitor.NotExchange.selector);
        monitor.commitLiabilities(SOME_ROOT, LIABILITIES);
    }

    function test_RevertWhen_ZeroLiabilities() public {
        vm.prank(exchange);
        vm.expectRevert(ReserveMonitor.ZeroLiabilities.selector);
        monitor.commitLiabilities(SOME_ROOT, 0);
    }
}
