/**
 * Checks the TypeScript tree against the Solidity contract:
 *  1. The 4-user golden vector must give the same root as the Foundry test.
 *  2. Every one of the 1,000 users' proofs must verify locally.
 *
 * Run: pnpm check-tree
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { keccak256, toBytes } from "viem";
import { buildTree, getProof, verifyLocal } from "../lib/tree";
import { buildUserTree, parseUsers, type UserRecord } from "../lib/users-data";

// Same tree as test_GoldenVectorRoot in contracts/test/ReserveMonitor.t.sol
const GOLDEN_ROOT = "0xb33896e87295391a84528c28ed5097fdc7e1fb4b07510b1ddda376895baf437b";

const golden = buildTree([
  { userHash: keccak256(toBytes("ali")), balance: 100n },
  { userHash: keccak256(toBytes("ayse")), balance: 200n },
  { userHash: keccak256(toBytes("can")), balance: 400n },
  { userHash: keccak256(toBytes("ece")), balance: 300n },
]);
console.log(`golden root (TS):       ${golden.root.hash}`);
console.log(`golden root (Solidity): ${GOLDEN_ROOT}`);
if (golden.root.hash !== GOLDEN_ROOT || golden.root.sum !== 1000n) throw new Error("golden vector mismatch");
console.log("golden vector: OK");

const records: UserRecord[] = JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", "users.json"), "utf8"));
const users = parseUsers(records);
const tree = buildUserTree(users);
const ok = users.filter((u, i) => verifyLocal(u.userHash, u.balance, getProof(tree, i), tree.root)).length;
console.log(`users: ${users.length}, leaves: ${tree.layers[0].length}, depth: ${tree.layers.length - 1}`);
console.log(`root: ${tree.root.hash}`);
console.log(`total: ${tree.root.sum}`);
console.log(`proofs verified: ${ok}/${users.length}`);
if (ok !== users.length) throw new Error("some proofs failed");
