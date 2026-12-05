// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

contract MockUSDCTest is Test {
    MockUSDC token;

    function setUp() public {
        token = new MockUSDC();
    }

    function test_HasSixDecimals() public view {
        assertEq(token.decimals(), 6);
    }

    function test_OwnerCanMint() public {
        address alice = makeAddr("alice");
        token.mint(alice, 1_000_000e6);
        assertEq(token.balanceOf(alice), 1_000_000_000_000);
    }

    function test_RevertWhen_NonOwnerMints() public {
        address stranger = makeAddr("stranger");
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        token.mint(stranger, 1);
    }
}
