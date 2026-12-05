// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";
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

    // ------------------------------------------------------------------
    // Merkle sum tree: Ali 100, Ayse 200, Can 400, Ece 300
    // ------------------------------------------------------------------

    bytes32 constant ALI = keccak256("ali");
    bytes32 constant AYSE = keccak256("ayse");
    bytes32 constant CAN = keccak256("can");
    bytes32 constant ECE = keccak256("ece");

    function _step(bytes32 h, uint256 s, bool left) internal pure returns (ReserveMonitor.ProofStep memory) {
        return ReserveMonitor.ProofStep({siblingHash: h, siblingSum: s, siblingOnLeft: left});
    }

    /// Builds the 4-leaf example tree and commits it. Returns the nodes needed for proofs.
    function _commitExampleTree(uint256 committedTotal)
        internal
        returns (bytes32 l1, bytes32 l2, bytes32 l3, bytes32 l4, bytes32 h12, bytes32 h34, bytes32 root)
    {
        l1 = monitor.leafHash(ALI, 100);
        l2 = monitor.leafHash(AYSE, 200);
        l3 = monitor.leafHash(CAN, 400);
        l4 = monitor.leafHash(ECE, 300);
        h12 = monitor.nodeHash(l1, 100, l2, 200);
        h34 = monitor.nodeHash(l3, 400, l4, 300);
        root = monitor.nodeHash(h12, 300, h34, 700);
        _commit(root, committedTotal);
    }

    /// Golden vector: web/lib/tree.ts produces exactly this root (pnpm check-tree).
    function test_GoldenVectorRoot() public {
        (,,,,,, bytes32 root) = _commitExampleTree(1000);
        console.log("golden root:");
        console.logBytes32(root);
        assertEq(root, 0xb33896e87295391a84528c28ed5097fdc7e1fb4b07510b1ddda376895baf437b);
    }

    /// Test 4: a correct proof is accepted (leftmost and rightmost leaf)
    function test_ValidProofAccepted() public {
        (, bytes32 l2, bytes32 l3,, bytes32 h12, bytes32 h34,) = _commitExampleTree(1000);

        ReserveMonitor.ProofStep[] memory ali = new ReserveMonitor.ProofStep[](2);
        ali[0] = _step(l2, 200, false);
        ali[1] = _step(h34, 700, false);
        assertTrue(monitor.verifyInclusion(ALI, 100, ali));

        ReserveMonitor.ProofStep[] memory ece = new ReserveMonitor.ProofStep[](2);
        ece[0] = _step(l3, 400, true);
        ece[1] = _step(h12, 300, true);
        assertTrue(monitor.verifyInclusion(ECE, 300, ece));
    }

    /// Test 5: wrong balance or wrong sibling is rejected
    function test_WrongBalanceOrSiblingRejected() public {
        (, bytes32 l2,,,, bytes32 h34,) = _commitExampleTree(1000);

        ReserveMonitor.ProofStep[] memory proof = new ReserveMonitor.ProofStep[](2);
        proof[0] = _step(l2, 200, false);
        proof[1] = _step(h34, 700, false);
        assertFalse(monitor.verifyInclusion(ALI, 101, proof));

        proof[0] = _step(l2, 201, false);
        assertFalse(monitor.verifyInclusion(ALI, 100, proof));

        proof[0] = _step(l2, 200, true); // wrong direction
        assertFalse(monitor.verifyInclusion(ALI, 100, proof));
    }

    /// A wrong committed total makes every proof fail.
    function test_WrongTotalRejected() public {
        (, bytes32 l2,,,, bytes32 h34,) = _commitExampleTree(999);

        ReserveMonitor.ProofStep[] memory proof = new ReserveMonitor.ProofStep[](2);
        proof[0] = _step(l2, 200, false);
        proof[1] = _step(h34, 700, false);
        assertFalse(monitor.verifyInclusion(ALI, 100, proof));
    }

    /// Test 7: 3 users padded with one empty leaf (balance 0) still verify
    function test_PaddedTreeWithThreeUsers() public {
        bytes32 l1 = monitor.leafHash(ALI, 100);
        bytes32 l2 = monitor.leafHash(AYSE, 200);
        bytes32 l3 = monitor.leafHash(CAN, 400);
        bytes32 empty = monitor.leafHash(bytes32(0), 0);
        bytes32 h12 = monitor.nodeHash(l1, 100, l2, 200);
        bytes32 h34 = monitor.nodeHash(l3, 400, empty, 0);
        bytes32 root = monitor.nodeHash(h12, 300, h34, 400);
        _commit(root, 700);

        ReserveMonitor.ProofStep[] memory proof = new ReserveMonitor.ProofStep[](2);
        proof[0] = _step(empty, 0, false);
        proof[1] = _step(h12, 300, true);
        assertTrue(monitor.verifyInclusion(CAN, 400, proof));
    }

    function test_NoProofVerifiesBeforeFirstCommit() public view {
        ReserveMonitor.ProofStep[] memory proof = new ReserveMonitor.ProofStep[](0);
        assertFalse(monitor.verifyInclusion(bytes32(0), 0, proof));
    }

    // ------------------------------------------------------------------
    // Dispute
    // ------------------------------------------------------------------

    function test_DisputeEmitsEvent() public {
        address user = makeAddr("user");
        vm.expectEmit(true, true, false, true, address(monitor));
        emit ReserveMonitor.Dispute(user, ALI, 1240e6, block.number);
        vm.prank(user);
        monitor.dispute(ALI, 1240e6);
    }
}
