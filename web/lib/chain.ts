/**
 * Browser-safe chain access: only public addresses and a read-only client.
 * NEXT_PUBLIC_* values are inlined at build time.
 */
import { createPublicClient, fallback, http, type Address } from "viem";
import { monadTestnet } from "viem/chains";

export const MONITOR_ADDRESS = process.env.NEXT_PUBLIC_MONITOR_ADDRESS as Address;
export const TOKEN_ADDRESS = process.env.NEXT_PUBLIC_TOKEN_ADDRESS as Address;
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL ?? "https://testnet-rpc.monad.xyz";
export const EXPLORER_URL = "https://testnet.monadvision.com";
export const BLOCK_TIME_SECONDS = 0.3;

/** Public RPCs share a per-IP rate limit (a venue Wi-Fi is one IP), so fall back on 429s. */
export const RPC_URLS = [...new Set([RPC_URL, "https://rpc.ankr.com/monad_testnet", "https://rpc-testnet.monadinfra.com"])];
export const rpcTransport = () => fallback(RPC_URLS.map((url) => http(url, { retryCount: 0, timeout: 8_000 })));

export const publicClient = createPublicClient({ chain: monadTestnet, transport: rpcTransport() });

export const STATUS = { HEALTHY: 0, UNDER_RESERVED: 1, STALE: 2 } as const;

/** 1000000000000n (6 decimals) -> "1.000.000" */
export function formatToken(units: bigint): string {
  return Number(units / 1_000_000n).toLocaleString("tr-TR");
}

/** 10526n -> "105,26" */
export function formatRatio(bps: bigint): string {
  return (Number(bps) / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
