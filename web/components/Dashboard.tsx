"use client";

import { useEffect, useState } from "react";
import CheckQr from "@/components/CheckQr";
import OperatorPanel, { type EscapeResult } from "@/components/OperatorPanel";
import { reserveMonitorAbi } from "@/lib/abi";
import {
  BLOCK_TIME_SECONDS,
  EXPLORER_URL,
  MONITOR_ADDRESS,
  STATUS,
  formatRatio,
  formatToken,
  publicClient,
  shortAddress,
} from "@/lib/chain";

export type Snapshot = {
  reserves: bigint;
  liabilities: bigint;
  code: number;
  ratioBps: bigint;
  lastCommit: bigint;
  block: bigint;
};

const POLL_MS = 500;

const THEME = {
  [STATUS.HEALTHY]: { label: "SAĞLAM", color: "text-emerald-400", ring: "border-emerald-500/40", page: "bg-[#0b0d10]" },
  [STATUS.UNDER_RESERVED]: { label: "ALARM", color: "text-white", ring: "border-white/60", page: "bg-red-700" },
  [STATUS.STALE]: { label: "SESSİZ", color: "text-amber-400", ring: "border-amber-500/40", page: "bg-[#0b0d10]" },
} as const;

export default function Dashboard() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [rpcError, setRpcError] = useState(false);
  const [firstRedBlock, setFirstRedBlock] = useState<bigint | null>(null);
  const [escape, setEscape] = useState<EscapeResult | null>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const [reserves, liabilities, code, ratioBps, lastCommit, block] = await publicClient.readContract({
          address: MONITOR_ADDRESS,
          abi: reserveMonitorAbi,
          functionName: "snapshot",
        });
        if (!alive) return;
        setSnap({ reserves, liabilities, code, ratioBps, lastCommit, block });
        setFirstRedBlock((prev) => (code === STATUS.UNDER_RESERVED ? (prev ?? block) : null));
        setRpcError(false);
      } catch {
        if (alive) setRpcError(true);
      }
      if (alive) timer = setTimeout(tick, POLL_MS);
    }
    timer = setTimeout(tick, 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  const theme = THEME[(snap?.code ?? STATUS.STALE) as 0 | 1 | 2];
  const blocksSinceCommit = snap && snap.lastCommit > 0n ? snap.block - snap.lastCommit : null;
  const gap = snap ? snap.reserves - snap.liabilities : 0n;
  const detectionBlocks =
    escape && firstRedBlock !== null && firstRedBlock >= escape.transferBlock ? firstRedBlock - escape.transferBlock : null;

  return (
    <main className={`flex-1 flex flex-col transition-colors duration-300 ${theme.page}`}>
      <header className="flex items-center justify-between px-8 py-5 border-b border-white/10">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Canlı Rezerv Kanıtı</h1>
          <p className="text-sm text-white/60">Borsanın kasası her blokta zincirde denetleniyor · Monad testnet</p>
        </div>
        <div className="text-right font-mono text-sm text-white/70">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 mr-2 animate-pulse" />
          blok #{snap ? snap.block.toLocaleString("tr-TR") : "…"}
        </div>
      </header>

      <section className="flex-1 flex flex-col items-center justify-center gap-6 px-8 py-10">
        {!snap ? (
          <p className="text-white/60">Zincirden okunuyor…</p>
        ) : (
          <>
            <div className={`px-5 py-1.5 rounded-full border text-sm font-semibold tracking-[0.2em] ${theme.ring} ${theme.color}`}>
              {theme.label}
            </div>

            <div className={`text-[9rem] leading-none font-semibold tracking-tight ${theme.color}`}>
              {snap.lastCommit === 0n ? "—" : `%${formatRatio(snap.ratioBps)}`}
            </div>
            <p className="text-white/70 text-lg">rezerv / borç oranı</p>

            <StatusLine snap={snap} blocksSinceCommit={blocksSinceCommit} gap={gap} />

            {snap.code === STATUS.UNDER_RESERVED && escape && detectionBlocks !== null && (
              <p className="text-lg text-white/90">
                Tespit: {detectionBlocks.toString()} blok (≈ {(Number(detectionBlocks) * BLOCK_TIME_SECONDS).toFixed(1).replace(".", ",")} sn) ·
                transfer #{escape.transferBlock.toLocaleString("tr-TR")} → panel #{firstRedBlock?.toLocaleString("tr-TR")}
              </p>
            )}

            <div className="grid grid-cols-3 gap-4 w-full max-w-3xl mt-4">
              <Stat label="Rezerv (zincirden okunan)" value={`${formatToken(snap.reserves)} tUSDC`} />
              <Stat label="Borç (borsanın bildirdiği)" value={`${formatToken(snap.liabilities)} tUSDC`} />
              <Stat
                label="Fark"
                value={`${gap >= 0n ? "+" : "−"}${formatToken(gap >= 0n ? gap : -gap)} tUSDC`}
              />
            </div>
          </>
        )}
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-2 px-8 py-4 border-t border-white/10 text-sm text-white/60">
        <span>
          Son commit:{" "}
          {blocksSinceCommit === null
            ? "yok"
            : `${blocksSinceCommit.toLocaleString("tr-TR")} blok önce (≈ ${(Number(blocksSinceCommit) * BLOCK_TIME_SECONDS).toFixed(0)} sn)`}
        </span>
        {rpcError && <span className="text-amber-300">RPC bağlantı hatası, tekrar deneniyor…</span>}
        <a className="underline hover:text-white" href={`${EXPLORER_URL}/address/${MONITOR_ADDRESS}`} target="_blank">
          ReserveMonitor {shortAddress(MONITOR_ADDRESS ?? "0x")} ↗
        </a>
      </footer>

      <CheckQr />
      <OperatorPanel onEscape={setEscape} onReset={() => setEscape(null)} />
    </main>
  );
}

function StatusLine({ snap, blocksSinceCommit, gap }: { snap: Snapshot; blocksSinceCommit: bigint | null; gap: bigint }) {
  if (snap.code === STATUS.UNDER_RESERVED) {
    return (
      <p className="text-3xl font-semibold text-white text-center">
        Kasada {formatToken(-gap)} tUSDC eksik
      </p>
    );
  }
  if (snap.code === STATUS.STALE) {
    return (
      <p className="text-2xl text-amber-300 text-center">
        {blocksSinceCommit === null
          ? "Borsa henüz rapor göndermedi"
          : `Borsa ${blocksSinceCommit.toLocaleString("tr-TR")} bloktur rapor vermiyor`}
        <span className="block text-base text-white/50 mt-1">Borç bilgisi güncel değil. Borsa simülatörü kapalı olabilir.</span>
      </p>
    );
  }
  return <p className="text-2xl text-emerald-300 text-center">Rezerv, kullanıcılara olan borcu karşılıyor</p>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 px-5 py-4">
      <div className="text-xs uppercase tracking-wider text-white/50">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
    </div>
  );
}
