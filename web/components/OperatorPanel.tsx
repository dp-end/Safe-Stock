"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { EXPLORER_URL } from "@/lib/chain";

export type EscapeResult = { transferBlock: bigint; alarmTx: string };

const noSubscribe = () => () => {};
const readSecret = () => new URLSearchParams(window.location.search).get("op");

/** Operator buttons, shown only when the page is opened with ?op=<secret>. */
export default function OperatorPanel({ onEscape, onReset }: { onEscape: (r: EscapeResult) => void; onReset: () => void }) {
  const secret = useSyncExternalStore(noSubscribe, readSecret, () => null);
  const [busy, setBusy] = useState<null | "kacis" | "sifirla">(null);
  const [message, setMessage] = useState<ReactNode>(null);

  if (!secret) return null;

  async function call(action: "kacis" | "sifirla") {
    setBusy(action);
    setMessage(null);
    try {
      const res = await fetch(`/api/${action}`, { method: "POST", headers: { "x-operator-secret": secret! } });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "Bir hata oluştu");
        return;
      }
      if (action === "kacis") {
        onEscape({ transferBlock: BigInt(data.transferBlock), alarmTx: data.alarmTx });
        setMessage(
          <>
            200.000 tUSDC kaçış cüzdanına gitti (blok #{data.transferBlock}).{" "}
            <a className="underline" href={`${EXPLORER_URL}/tx/${data.alarmTx}`} target="_blank">
              Alarm zincirde ↗
            </a>
          </>,
        );
      } else {
        onReset();
        setMessage(`Para kasaya geri döndü (blok #${data.transferBlock}).`);
      }
    } catch {
      setMessage("Bağlantı hatası");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed bottom-16 right-6 w-80 rounded-xl border border-white/20 bg-black/70 p-4 text-sm backdrop-blur">
      <div className="mb-3 text-xs uppercase tracking-wider text-white/50">Operatör</div>
      <div className="flex gap-2">
        <button
          className="flex-1 rounded-lg bg-red-600 px-3 py-2 font-semibold hover:bg-red-500 disabled:opacity-50"
          disabled={busy !== null}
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
