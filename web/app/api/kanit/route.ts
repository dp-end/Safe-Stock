/**
 * Gives a visitor one random user account and that user's Merkle proof.
 * The full user database (data/users.json) stays on the server: the browser
 * only ever receives one account and its 10 sibling nodes, then verifies the
 * proof against the chain itself.
 */
import records from "@/data/users.json";
import { getProof } from "@/lib/tree";
import { buildUserTree, parseUsers, type UserRecord } from "@/lib/users-data";

const users = parseUsers(records as UserRecord[]);
const tree = buildUserTree(users);

export async function GET() {
  const index = Math.floor(Math.random() * users.length);
  const user = users[index];
  const proof = getProof(tree, index).map((s) => ({
    siblingHash: s.siblingHash,
    siblingSum: s.siblingSum.toString(),
    siblingOnLeft: s.siblingOnLeft,
  }));
  return Response.json({
    id: user.id,
    balance: user.balance.toString(),
    userHash: user.userHash,
    proof,
  });
}
