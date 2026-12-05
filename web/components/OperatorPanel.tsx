"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { EXPLORER_URL } from "@/lib/chain";

export type EscapeResult = { transferBlock: bigint; alarmTx: string | null };

const noSubscribe = () => () => {};
const readSecret = () => new URLSearchParams(window.location.search).get("op");
const tr = (whole: string) => Number(whole).toLocaleString("tr-TR");

/** Operator buttons, shown only when the page is opened with ?op=<secret>. */
export default function OperatorPanel({ onEscape, onReset }: { onEscape: (r: EscapeResult) => void; onReset: () => void }) {
  const secret = useSyncExternalStore(noSubscribe, readSecret, () => null);
  const [amount, setAmount] = useState("200000");
  const [busy, setBusy] = useState<null | "kacis" | "sifirla">(null);
  const [message, setMessage] = useState<ReactNode>(null);

  if (!secret) return null;

  async function call(action: "kacis" | "sifirla") {
    setBusy(action);
    setMessage(null);
    try {
      const res = await fetch(`/api/${action}`, {
        method: "POST",
        headers: { "x-operator-secret": secret!, "content-type": "application/json" },
        body: action === "kacis" ? JSON.stringify({ amount }) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Bir hata oluştu");
        return;
      }
      if (action === "kacis") {
        onEscape({ transferBlock: BigInt(data.transferBlock), alarmTx: data.alarmTx });
        const ratio = (Number(data.ratioBps) / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        setMessage(
          <>
            {tr(data.amount)} tUSDC kaçış cüzdanına gitti (blok #{data.transferBlock}).{" "}
            {data.status === 1 ? (
              <a className="underline" href={`${EXPLORER_URL}/tx/${data.alarmTx}`} target="_blank">
                Alarm zincirde ↗
              </a>
            ) : data.status === 0 ? (
              <>Kasa hâlâ borcu karşılıyor (%{ratio}), alarm yok.</>
            ) : (
              <>Borsa rapor vermiyor; simülatör açık mı?</>
            )}
          </>,
        );
      } else {
        onReset();
        setMessage(`${tr(data.amount)} tUSDC kasaya geri döndü (blok #${data.transferBlock}).`);
      }
    } catch {
      setMessage("Bağlantı hatası");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed top-24 right-6 w-72 rounded-xl border border-white/20 bg-black/70 p-4 text-sm backdrop-blur">
      <div className="mb-3 text-xs uppercase tracking-wider text-white/50">Operatör</div>
      <label className="mb-1 block text-white/60" htmlFor="escape-amount">
        Kaçırılacak miktar (tUSDC)
      </label>
      <input
        id="escape-amount"
        className="mb-1 w-full rounded-lg border border-white/20 bg-black/40 px-3 py-2 font-mono text-base"
        inputMode="numeric"
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
      />
      <p className="mb-3 text-xs text-white/50">50.000&apos;e kadar kasa yine yeter; fazlası alarm. En fazla 800.000.</p>
      <div className="flex gap-2">
        <button
          className="flex-1 rounded-lg bg-red-600 px-3 py-2 font-semibold hover:bg-red-500 disabled:opacity-50"
          disabled={busy !== null || amount === ""}
          onClick={() => call("kacis")}
        >
          {busy === "kacis" ? "Kaçıyor…" : "Kurucu kaçıyor"}
        </button>
        <button
          className="flex-1 rounded-lg border border-white/30 px-3 py-2 font-semibold hover:bg-white/10 disabled:opacity-50"
          disabled={busy !== null}
          onClick={() => call("sifirla")}
        >
          {busy === "sifirla" ? "Sıfırlanıyor…" : "Sıfırla"}
        </button>
      </div>
      {message && <p className="mt-3 text-white/80">{message}</p>}
    </div>
  );
}
