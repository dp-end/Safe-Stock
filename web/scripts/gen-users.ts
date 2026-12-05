/**
 * Generates the demo exchange's user database: 1,000 users whose balances add
 * up to exactly 950,000 tUSDC. A fixed seed makes every run produce the same file.
 *
 * Run: pnpm gen-users
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const USER_COUNT = 1000;
const TOTAL_CENTS = 95_000_000; // 950,000.00 tUSDC
const UNITS_PER_CENT = 10_000n; // tUSDC has 6 decimals: 0.01 tUSDC = 10,000 units
const SEED = 20261205;

// mulberry32: small deterministic PRNG
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = rng(SEED);
const randomHex32 = () =>
  "0x" + Array.from({ length: 32 }, () => Math.floor(rand() * 256).toString(16).padStart(2, "0")).join("");

// Skewed weights: many small accounts, a few large ones
const weights = Array.from({ length: USER_COUNT }, () => 0.05 + rand() ** 3 * 4);
const weightSum = weights.reduce((a, b) => a + b, 0);
const cents = weights.map((w) => Math.floor((w / weightSum) * TOTAL_CENTS));
cents[USER_COUNT - 1] += TOTAL_CENTS - cents.reduce((a, b) => a + b, 0); // rounding remainder

const users = cents.map((c, i) => ({
  id: `user-${String(i + 1).padStart(4, "0")}`,
  salt: randomHex32(),
  balance: (BigInt(c) * UNITS_PER_CENT).toString(),
}));

const total = users.reduce((s, u) => s + BigInt(u.balance), 0n);
if (total !== BigInt(TOTAL_CENTS) * UNITS_PER_CENT) throw new Error(`total mismatch: ${total}`);
if (users.some((u) => BigInt(u.balance) <= 0n)) throw new Error("non-positive balance");

const dir = join(import.meta.dirname, "..", "data");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "users.json"), JSON.stringify(users, null, 1) + "\n");

const balances = users.map((u) => Number(BigInt(u.balance) / 1_000_000n));
console.log(`users: ${users.length}`);
console.log(`total: ${total} (${Number(total / 1_000_000n).toLocaleString("en-US")} tUSDC)`);
console.log(`min/max: ${Math.min(...balances)} / ${Math.max(...balances)} tUSDC`);
