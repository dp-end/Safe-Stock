/**
 * Exchange simulator (runs on the laptop, not on Vercel).
 * Builds the Merkle sum tree from data/users.json and commits its root and
 * total to ReserveMonitor every COMMIT_EVERY blocks. The commit is the
 * exchange's heartbeat: Ctrl+C stops it, and after STALE_BLOCKS the contract
 * reports the exchange as silent.
 *
 * Run: pnpm exchange          (until Ctrl+C)
 *      pnpm exchange 3        (stop after 3 commits)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPublicClient, createWalletClient, formatEther, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { monadTestnet } from "viem/chains";
import { rpcTransport } from "../lib/chain";
import { buildUserTree, parseUsers, type UserRecord } from "../lib/users-data";

const COMMIT_EVERY = 20n; // blocks, ~6 s at ~0.3 s per block
const GAS_MARGIN_PERCENT = 115n; // Monad charges the gas limit, so keep the margin small
const STATUS = ["SAGLAM", "ALARM", "SESSIZ"] as const;

const abi = parseAbi([
  "function commitLiabilities(bytes32 root, uint256 total)",
  "function snapshot() view returns (uint256 reserves, uint256 liabilities, uint8 code, uint256 ratioBps, uint256 lastCommit, uint256 currentBlock)",
]);

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing in .env.local`);
  return value;
}

const monitor = env("NEXT_PUBLIC_MONITOR_ADDRESS") as Address;
const account = privateKeyToAccount(env("EXCHANGE_PRIVATE_KEY") as Hex);
const transport = rpcTransport();
const publicClient = createPublicClient({ chain: monadTestnet, transport });
const wallet = createWalletClient({ chain: monadTestnet, transport, account });
const maxCommits = process.argv[2] ? Number(process.argv[2]) : Infinity;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const records: UserRecord[] = JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", "users.json"), "utf8"));
const users = parseUsers(records);
const tree = buildUserTree(users);
const root = tree.root.hash;
const total = tree.root.sum;

console.log(`exchange ${account.address}`);
console.log(`monitor  ${monitor}`);
console.log(`users ${users.length}, root ${root}, total ${Number(total / 1_000_000n).toLocaleString("en-US")} tUSDC`);
console.log(`committing every ${COMMIT_EVERY} blocks; Ctrl+C = the exchange goes silent\n`);

process.on("SIGINT", () => {
  console.log("\nexchange stopped: no more commits (the dashboard turns orange after the stale threshold)");
  process.exit(0);
});

async function main() {
  let lastCommitBlock = 0n;
  let commits = 0;
  while (commits < maxCommits) {
    try {
      const block = await publicClient.getBlockNumber({ cacheTime: 0 });
      if (block >= lastCommitBlock + COMMIT_EVERY) {
        const estimate = await publicClient.estimateContractGas({
          address: monitor,
          abi,
          functionName: "commitLiabilities",
          args: [root, total],
          account,
        });
        const gas = (estimate * GAS_MARGIN_PERCENT) / 100n;
        const hash = await wallet.writeContract({ address: monitor, abi, functionName: "commitLiabilities", args: [root, total], gas });
        const receipt = await publicClient.waitForTransactionReceipt({ hash, pollingInterval: 250 });
        lastCommitBlock = receipt.blockNumber;
        commits++;

        const [, , code, ratioBps] = await publicClient.readContract({ address: monitor, abi, functionName: "snapshot" });
        const mon = commits % 10 === 1 ? ` | MON left ${Number(formatEther(await publicClient.getBalance({ address: account.address }))).toFixed(3)}` : "";
        console.log(
          `#${commits} block ${receipt.blockNumber} ${receipt.status} gas ${receipt.gasUsed}/${gas} | ` +
            `ratio ${(Number(ratioBps) / 100).toFixed(2)}% ${STATUS[code]}${mon}`,
        );
      }
    } catch (e) {
      console.error(`error: ${(e as Error).message.split("\n")[0]}`);
    }
    await sleep(1000);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
