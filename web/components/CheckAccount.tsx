"use client";

import Link from "next/link";
import { useState } from "react";
import type { Hex } from "viem";
import { reserveMonitorAbi } from "@/lib/abi";
import { MONITOR_ADDRESS, publicClient } from "@/lib/chain";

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
  const [error, setError] = useState<string | null>(null);

  async function getAccount() {
    setBusy("account");
    setVerified(null);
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
      const ok = await publicClient.readContract({
        address: MONITOR_ADDRESS,
        abi: reserveMonitorAbi,
        functionName: "verifyInclusion",
        args: [
          account.userHash,
          BigInt(account.balance),
          account.proof.map((s) => ({ siblingHash: s.siblingHash, siblingSum: BigInt(s.siblingSum), siblingOnLeft: s.siblingOnLeft })),
        ],
      });
      setVerified(ok);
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
            <div className="text-xl font-semibold text-emerald-300">✓ Bakiyen zincirde doğrulandı</div>
            <p className="mt-1 text-sm text-white/70">
              Kanıt {account?.proof.length} adımdan oluşuyor ve zincirdeki kökle birebir eşleşti. Diğer 999 kullanıcının
              kimliğini ve bakiyesini görmedin.
            </p>
          </div>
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
