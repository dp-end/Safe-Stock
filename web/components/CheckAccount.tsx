"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Hex } from "viem";
import { reserveMonitorAbi } from "@/lib/abi";
import { MONITOR_ADDRESS, STATUS, formatRatio, formatToken, publicClient } from "@/lib/chain";

type Vault = { reserves: bigint; liabilities: bigint; code: number; ratioBps: bigint; blocksSinceCommit: bigint };

type Account = {
  id: string;
  balance: string;
  userHash: Hex;
  proof: { siblingHash: Hex; siblingSum: string; siblingOnLeft: boolean }[];
};

const formatBalance = (units: string) =>
  (Number(units) / 1_000_000).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "Param içeride mi?": get one account from the exchange, verify its proof on-chain from the phone. */
export default function CheckAccount() {
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState<"account" | "verify" | null>(null);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [vault, setVault] = useState<Vault | null>(null);
  const [error, setError] = useState<string | null>(null);

  // After the first check, keep the vault status live: re-read it every ~3 s while the page is visible.
  // (3 s, not faster: every phone in the room shares the venue's IP and the RPC's per-IP limit.)
  const watching = verified !== null;
  useEffect(() => {
    if (!watching) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      if (document.visibilityState === "visible") {
        try {
          const [reserves, liabilities, code, ratioBps, lastCommit, block] = await publicClient.readContract({
            address: MONITOR_ADDRESS,
            abi: reserveMonitorAbi,
            functionName: "snapshot",
          });
          if (alive) setVault({ reserves, liabilities, code, ratioBps, blocksSinceCommit: block - lastCommit });
        } catch {
          // keep the last value; the next tick retries
        }
      }
      if (alive) timer = setTimeout(tick, 3000 + Math.random() * 500);
    }
    timer = setTimeout(tick, 3000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [watching]);

  async function getAccount() {
    setBusy("account");
    setVerified(null);
    setVault(null);
    setError(null);
    try {
      const res = await fetch("/api/kanit", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setAccount(await res.json());
    } catch {
      setError("Hesap alınamadı, tekrar dene.");
    } finally {
      setBusy(null);
    }
  }

  async function verify() {
    if (!account) return;
    setBusy("verify");
    setError(null);
    try {
      // Two different questions: is my balance in the exchange's liabilities, and is there money in the vault for them?
      const [ok, snap] = await Promise.all([
        publicClient.readContract({
          address: MONITOR_ADDRESS,
          abi: reserveMonitorAbi,
          functionName: "verifyInclusion",
          args: [
            account.userHash,
            BigInt(account.balance),
            account.proof.map((s) => ({ siblingHash: s.siblingHash, siblingSum: BigInt(s.siblingSum), siblingOnLeft: s.siblingOnLeft })),
          ],
        }),
        publicClient.readContract({ address: MONITOR_ADDRESS, abi: reserveMonitorAbi, functionName: "snapshot" }),
      ]);
      const [reserves, liabilities, code, ratioBps, lastCommit, block] = snap;
      setVerified(ok);
      setVault({ reserves, liabilities, code, ratioBps, blocksSinceCommit: block - lastCommit });
    } catch {
      setError("Zincire ulaşılamadı, tekrar dene.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="flex-1 flex flex-col items-center px-5 py-8">
      <div className="w-full max-w-md flex flex-col gap-5">
        <header>
          <h1 className="text-3xl font-semibold tracking-tight">Param içeride mi?</h1>
          <p className="mt-2 text-white/70">
            Borsa sana sadece kendi hesabının kanıtını verir. Doğrulamayı telefonun doğrudan Monad zincirinde yapar; borsaya
            güvenmen gerekmez.
          </p>
        </header>

        <button
          className="rounded-xl bg-white text-black py-4 text-lg font-semibold disabled:opacity-60"
          disabled={busy !== null}
          onClick={getAccount}
        >
          {busy === "account" ? "Hesap alınıyor…" : account ? "Başka bir hesap ver" : "1. Rastgele bir hesap ver"}
        </button>

        {account && (
          <div className="rounded-xl border border-white/15 bg-white/5 px-5 py-4">
            <div className="text-xs uppercase tracking-wider text-white/50">Senin hesabın</div>
            <div className="mt-1 text-xl font-semibold">{account.id}</div>
            <div className="text-2xl font-semibold">{formatBalance(account.balance)} tUSDC</div>
          </div>
        )}

        {account && (
          <button
            className="rounded-xl bg-emerald-500 text-black py-4 text-lg font-semibold disabled:opacity-60"
            disabled={busy !== null}
            onClick={verify}
          >
            {busy === "verify" ? "Zincirde doğrulanıyor…" : "2. Param içeride mi?"}
          </button>
        )}

        {verified === true && (
          <div className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-5 py-4">
            <div className="text-xs uppercase tracking-wider text-white/50">1. Bakiyen listede mi?</div>
            <div className="mt-1 text-xl font-semibold text-emerald-300">✓ Bakiyen borsanın borç listesinde</div>
            <p className="mt-1 text-sm text-white/70">
              Zincirde doğrulandı: kanıt {account?.proof.length} adımdan oluşuyor ve zincirdeki kökle birebir eşleşti.
              Diğer 999 kullanıcının kimliğini ve bakiyesini görmedin.
            </p>
          </div>
        )}
        {verified !== null && vault && <VaultStatus vault={vault} />}
        {verified !== null && vault && (
          <p className="-mt-2 text-xs text-white/50">
            <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Kasa durumu canlı: 3 saniyede bir zincirden okunuyor
          </p>
        )}
        {verified === false && (
          <div className="rounded-xl border border-red-400/50 bg-red-500/15 px-5 py-4">
            <div className="text-xl font-semibold text-red-300">✗ Bu bakiye zincirdeki kökte yok</div>
            <p className="mt-1 text-sm text-white/70">Borsa seni ağaca koymamış ya da bakiyeni yanlış yazmış olabilir.</p>
          </div>
        )}
        {error && <p className="text-amber-300">{error}</p>}

        <Link className="text-sm text-white/50 underline" href="/">
          Canlı panele dön
        </Link>
      </div>
    </main>
  );
}

/** Second question: does the vault hold enough for everyone on the list? */
function VaultStatus({ vault }: { vault: Vault }) {
  const ratio = `%${formatRatio(vault.ratioBps)}`;
  if (vault.code === STATUS.UNDER_RESERVED) {
    return (
      <div className="rounded-xl border border-red-400/60 bg-red-600/25 px-5 py-4">
        <div className="text-xs uppercase tracking-wider text-white/50">2. Kasada karşılığı var mı?</div>
        <div className="mt-1 text-xl font-semibold text-red-300">
          ✗ Kasada {formatToken(vault.liabilities - vault.reserves)} tUSDC eksik ({ratio})
        </div>
        <p className="mt-1 text-sm text-white/80">
          Bakiyen listede, yani borsa sana borçlu olduğunu kabul ediyor. Ama kasada bu borçların karşılığı tam yok.
        </p>
      </div>
    );
  }
  if (vault.code === STATUS.STALE) {
    return (
      <div className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-5 py-4">
        <div className="text-xs uppercase tracking-wider text-white/50">2. Kasada karşılığı var mı?</div>
        <div className="mt-1 text-xl font-semibold text-amber-300">
          ! Borsa {vault.blocksSinceCommit.toLocaleString("tr-TR")} bloktur rapor vermiyor
        </div>
        <p className="mt-1 text-sm text-white/80">
          Son bildirilen borca göre kasa {ratio} dolu, ama borç bilgisi güncel değil.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-5 py-4">
      <div className="text-xs uppercase tracking-wider text-white/50">2. Kasada karşılığı var mı?</div>
      <div className="mt-1 text-xl font-semibold text-emerald-300">✓ Kasa sağlam ({ratio})</div>
      <p className="mt-1 text-sm text-white/80">
        Kasada {formatToken(vault.reserves)} tUSDC var; tüm müşterilere olan {formatToken(vault.liabilities)} tUSDC borcu karşılıyor.
      </p>
    </div>
  );
}
