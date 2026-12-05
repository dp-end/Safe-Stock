/**
 * Server-only helpers for the operator API routes. Private keys are read from
 * server environment variables and never reach the browser.
 */
import { createPublicClient, createWalletClient, erc20Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { monadTestnet } from "viem/chains";
import { reserveMonitorAbi } from "./abi";
import { MONITOR_ADDRESS, TOKEN_ADDRESS, rpcTransport } from "./chain";

export const TOKEN_UNITS = 1_000_000n; // tUSDC has 6 decimals

/** "30000" or "30.000" (whole tUSDC) -> units; null if not a positive whole number. */
export function parseWholeTokens(input: unknown): bigint | null {
  const digits = String(input ?? "").replace(/[.\s]/g, "");
  if (!/^\d{1,9}$/.test(digits)) return null;
  const amount = BigInt(digits) * TOKEN_UNITS;
  return amount > 0n ? amount : null;
}

/** Current status code and ratio, read on the server. */
export async function readStatus() {
  const [code, ratioBps] = await serverClient.readContract({ address: MONITOR_ADDRESS, abi: reserveMonitorAbi, functionName: "status" });
  return { code, ratioBps };
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

export function isOperator(request: Request): boolean {
  const secret = process.env.OPERATOR_SECRET;
  return !!secret && request.headers.get("x-operator-secret") === secret;
}

const transport = rpcTransport();
export const serverClient = createPublicClient({ chain: monadTestnet, transport });

function walletFor(keyEnv: string) {
  return createWalletClient({ chain: monadTestnet, transport, account: privateKeyToAccount(env(keyEnv) as Hex) });
}

export const coldAddress = () => privateKeyToAccount(env("COLD_PRIVATE_KEY") as Hex).address;
export const escapeAddress = () => privateKeyToAccount(env("ESCAPE_PRIVATE_KEY") as Hex).address;

export async function tokenBalance(owner: Address): Promise<bigint> {
  return serverClient.readContract({ address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "balanceOf", args: [owner] });
}

/** Sends tUSDC from the wallet behind `fromKeyEnv` and waits for the receipt. */
export async function transferToken(fromKeyEnv: string, to: Address, amount: bigint) {
  const wallet = walletFor(fromKeyEnv);
  const hash = await wallet.writeContract({ address: TOKEN_ADDRESS, abi: erc20Abi, functionName: "transfer", args: [to, amount] });
  return serverClient.waitForTransactionReceipt({ hash, pollingInterval: 250 });
}

/** The watcher records the current status on-chain (emits Alarm if not healthy). */
export async function poke() {
  const wallet = walletFor("WATCHER_PRIVATE_KEY");
  const hash = await wallet.writeContract({ address: MONITOR_ADDRESS, abi: reserveMonitorAbi, functionName: "poke" });
  return serverClient.waitForTransactionReceipt({ hash, pollingInterval: 250 });
}
