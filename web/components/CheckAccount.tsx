"use client";

import { useEffect, useRef, useState } from "react";
import type { Hex } from "viem";
import Logo from "@/components/Logo";
import { reserveMonitorAbi } from "@/lib/abi";
import { MONITOR_ADDRESS, STATUS, publicClient } from "@/lib/chain";

type Account = {
  id: string;
  balance: string;
  userHash: Hex;
  proof: { siblingHash: Hex; siblingSum: string; siblingOnLeft: boolean }[];
};

type Vault = { code: number; ratioBps: bigint; blocksSinceCommit: bigint };

const money = (units: bigint) =>
  (Number(units) / 1_000_000).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function readVault(): Promise<Vault> {
  const [, , code, ratioBps, lastCommit, block] = await publicClient.readContract({
    address: MONITOR_ADDRESS,
    abi: reserveMonitorAbi,
    functionName: "snapshot",
  });
  return { code, ratioBps, blocksSinceCommit: block - lastCommit };
}

/** Alarm beeps: three short tones. The AudioContext is unlocked by the "Kontrol et" tap. */
function beep(ctx: AudioContext | null) {
  if (!ctx) return;
  const now = ctx.currentTime;
  [0, 0.35, 0.7].forEach((t, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.value = i % 2 ? 660 : 880;
    gain.gain.setValueAtTime(0.0001, now + t);
    gain.gain.exponentialRampToValueAtTime(0.3, now + t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + t);
    osc.stop(now + t + 0.32);
  });
}

type Refs = { lastCode: { current: number | null }; audio: { current: AudioContext | null } };

/** Sound + vibration + red flash, only when the vault turns short (not on every refresh). */
function alarmOnChange(v: Vault, refs: Refs, setFlash: (on: boolean) => void) {
  if (v.code === STATUS.UNDER_RESERVED && refs.lastCode.current !== STATUS.UNDER_RESERVED) {
    beep(refs.audio.current);
    navigator.vibrate?.([300, 120, 300, 120, 600]);
    setFlash(true);
    setTimeout(() => setFlash(false), 2500);
  }
  refs.lastCode.current = v.code;
}

/** "Param içeride mi?": get an account, then check two things on-chain from the phone. */
export default function CheckAccount() {
  const [name, setName] = useState("");
  const [account, setAccount] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);
  const [inList, setInList] = useState<boolean | null>(null);
  const [vault, setVault] = useState<Vault | null>(null);
  const [flash, setFlash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const lastCodeRef = useRef<number | null>(null);


  // After the first check, keep the vault live: re-read every ~3 s while the page is visible.
  // (Not faster: every phone in the room shares the venue's IP and the RPC's per-IP limit.)
  const watching = inList !== null;
  useEffect(() => {
    if (!watching) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      if (document.visibilityState === "visible") {
        try {
          const v = await readVault();
          if (alive) {
            setVault(v);
            alarmOnChange(v, { lastCode: lastCodeRef, audio: audioRef }, setFlash);
          }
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
    setBusy(true);
    setInList(null);
    setVault(null);
    setError(null);
    lastCodeRef.current = null;
    try {
      const res = await fetch("/api/kanit", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setAccount(await res.json());
    } catch {
      setError("Olmadı, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    if (!account) return;
    // Unlock sound inside the tap (browsers only allow audio after a user gesture)
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = "playback";
    audioRef.current ??= new AudioContext();
    void audioRef.current.resume();

    setBusy(true);
    setError(null);
    try {
      const [ok, v] = await Promise.all([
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
        readVault(),
      ]);
      setInList(ok);
      setVault(v);
      alarmOnChange(v, { lastCode: lastCodeRef, audio: audioRef }, setFlash);
    } catch {
      setError("Zincire ulaşılamadı, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  const balance = account ? BigInt(account.balance) : 0n;
  const owner = name.trim();

  return (
    <main className="flex-1 flex flex-col items-center px-5 py-10">
      {flash && <div className="pointer-events-none fixed inset-0 z-50 animate-pulse bg-red-600/60" />}
      <div className="w-full max-w-sm flex flex-col gap-4">
        <header className="text-center">
          <div className="mb-3 flex items-center justify-center gap-2 text-sm font-semibold text-white/70">
            <Logo size={22} />
            Safe Stock
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Param içeride mi?</h1>
          <p className="mt-1 text-white/60">Borsaya güvenme, zincirden kendin bak.</p>
        </header>

        {account && (
          <div className="rounded-2xl bg-white/5 border border-white/10 py-5 text-center">
            <div className="text-sm text-white/50">
              {owner ? `Hesap sahibi: ${owner}` : "Hesabın"} · {account.id}
            </div>
            <div className="mt-1 text-4xl font-semibold">
              {money(balance)} <span className="text-xl text-white/60">tUSDC</span>
            </div>
          </div>
        )}

        {!account && (
          <>
            <input
              className="rounded-2xl border border-white/15 bg-white/5 px-5 py-4 text-center text-xl placeholder:text-white/30"
              placeholder="Adın (isteğe bağlı)"
              maxLength={24}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="rounded-2xl bg-white text-black py-5 text-xl font-semibold disabled:opacity-60" disabled={busy} onClick={getAccount}>
              {busy ? "…" : "Bana bir hesap ver"}
            </button>
          </>
        )}

        {account && inList === null && (
          <button className="rounded-2xl bg-emerald-500 text-black py-5 text-xl font-semibold disabled:opacity-60" disabled={busy} onClick={check}>
            {busy ? "Zincirde bakılıyor…" : "Kontrol et"}
          </button>
        )}

        {inList !== null && vault && (
          <>
            <Row tone={inList ? "good" : "bad"} icon={inList ? "✓" : "✗"} title={inList ? "Bakiyen listede" : "Bakiyen listede yok"} />
            <VaultRow vault={vault} balance={balance} />
            <p className="text-center text-xs text-white/40">
              <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              canlı · kasa eksilirse sesle uyarır
            </p>
            <button className="text-sm text-white/50 underline" onClick={getAccount}>
              Başka hesap
            </button>
          </>
        )}

        {error && <p className="text-center text-amber-300">{error}</p>}
      </div>
    </main>
  );
}

const TONES = {
  good: "bg-emerald-500/15 border-emerald-400/50 text-emerald-300",
  bad: "bg-red-600/25 border-red-400/60 text-red-300",
  warn: "bg-amber-500/15 border-amber-400/50 text-amber-300",
} as const;

function Row({ tone, icon, title, note }: { tone: keyof typeof TONES; icon: string; title: string; note?: string }) {
  return (
    <div className={`flex items-center gap-4 rounded-2xl border px-5 py-4 ${TONES[tone]}`}>
      <span className="text-4xl leading-none font-semibold">{icon}</span>
      <div>
        <div className="text-2xl font-semibold leading-tight">{title}</div>
        {note && <div className="mt-0.5 text-sm text-white/70">{note}</div>}
      </div>
    </div>
  );
}

function VaultRow({ vault, balance }: { vault: Vault; balance: bigint }) {
  const percent = Math.floor(Number(vault.ratioBps) / 100);
  if (vault.code === STATUS.UNDER_RESERVED) {
    const covered = (balance * vault.ratioBps) / 10_000n;
    return <Row tone="bad" icon="✗" title={`Kasa eksik · %${percent}`} note={`Sana düşen: ${money(covered)} / ${money(balance)} tUSDC`} />;
  }
  if (vault.code === STATUS.STALE) {
    return <Row tone="warn" icon="!" title="Borsa sessiz" note={`Son rapor ${vault.blocksSinceCommit.toLocaleString("tr-TR")} blok önce`} />;
  }
  return <Row tone="good" icon="✓" title={`Kasa dolu · %${percent}`} note="Paranın tamamı karşılanıyor" />;
}
