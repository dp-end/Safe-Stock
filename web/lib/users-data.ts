/**
 * The demo exchange's user database (data/users.json) and its tree.
 * Pure functions only: the file is read by the caller (script or API route).
 */
import type { Hex } from "viem";
import { buildTree, userHash, type Tree } from "./tree";

export type UserRecord = { id: string; salt: Hex; balance: string };
export type User = { id: string; salt: Hex; balance: bigint; userHash: Hex };

export function parseUsers(records: UserRecord[]): User[] {
  return records.map((r) => ({
    id: r.id,
    salt: r.salt,
    balance: BigInt(r.balance),
    userHash: userHash(r.id, r.salt),
  }));
}

export function buildUserTree(users: User[]): Tree {
  return buildTree(users.map((u) => ({ userHash: u.userHash, balance: u.balance })));
}
