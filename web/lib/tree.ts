/**
 * Merkle sum tree, shared by the exchange simulator and the web app.
 * Hash rules must match ReserveMonitor.sol byte for byte:
 *   leaf = keccak256(0x00 ‖ userHash ‖ balance)
 *   node = keccak256(0x01 ‖ leftHash ‖ leftSum ‖ rightHash ‖ rightSum)
 */
import { encodePacked, keccak256, type Hex } from "viem";

export type TreeNode = { hash: Hex; sum: bigint };
export type ProofStep = { siblingHash: Hex; siblingSum: bigint; siblingOnLeft: boolean };
export type Leaf = { userHash: Hex; balance: bigint };
export type Tree = { layers: TreeNode[][]; root: TreeNode };

/** An empty padding leaf: userHash 0x00…00, balance 0. */
export const EMPTY_USER_HASH: Hex = `0x${"00".repeat(32)}`;

/** Hides the real user id on-chain; only someone who knows the salt can link them. */
export function userHash(id: string, salt: Hex): Hex {
  return keccak256(encodePacked(["string", "bytes32"], [id, salt]));
}

export function leafHash(user: Hex, balance: bigint): Hex {
  return keccak256(encodePacked(["bytes1", "bytes32", "uint256"], ["0x00", user, balance]));
}

export function nodeHash(left: TreeNode, right: TreeNode): Hex {
  return keccak256(
    encodePacked(
      ["bytes1", "bytes32", "uint256", "bytes32", "uint256"],
      ["0x01", left.hash, left.sum, right.hash, right.sum],
    ),
  );
}

/** Pads the leaves to a power of two with empty leaves and builds every layer up to the root. */
export function buildTree(leaves: Leaf[]): Tree {
  if (leaves.length === 0) throw new Error("no leaves");
  let size = 1;
  while (size < leaves.length) size *= 2;

  const bottom: TreeNode[] = leaves.map((l) => ({ hash: leafHash(l.userHash, l.balance), sum: l.balance }));
  const empty: TreeNode = { hash: leafHash(EMPTY_USER_HASH, 0n), sum: 0n };
  while (bottom.length < size) bottom.push(empty);

  const layers: TreeNode[][] = [bottom];
  while (layers[layers.length - 1].length > 1) {
    const prev = layers[layers.length - 1];
    const next: TreeNode[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      next.push({ hash: nodeHash(prev[i], prev[i + 1]), sum: prev[i].sum + prev[i + 1].sum });
    }
    layers.push(next);
  }
  return { layers, root: layers[layers.length - 1][0] };
}

/** Sibling path from leaf `index` up to the root. */
export function getProof(tree: Tree, index: number): ProofStep[] {
  const proof: ProofStep[] = [];
  let i = index;
  for (let depth = 0; depth < tree.layers.length - 1; depth++) {
    const isRight = i % 2 === 1;
    const sibling = tree.layers[depth][isRight ? i - 1 : i + 1];
    proof.push({ siblingHash: sibling.hash, siblingSum: sibling.sum, siblingOnLeft: isRight });
    i = Math.floor(i / 2);
  }
  return proof;
}

/** TypeScript copy of ReserveMonitor.verifyInclusion, for tests. */
export function verifyLocal(user: Hex, balance: bigint, proof: ProofStep[], root: TreeNode): boolean {
  let node: TreeNode = { hash: leafHash(user, balance), sum: balance };
  for (const step of proof) {
    const sibling: TreeNode = { hash: step.siblingHash, sum: step.siblingSum };
    node = step.siblingOnLeft
      ? { hash: nodeHash(sibling, node), sum: sibling.sum + node.sum }
      : { hash: nodeHash(node, sibling), sum: node.sum + sibling.sum };
  }
  return node.hash === root.hash && node.sum === root.sum;
}
