"use client";

import { useSyncExternalStore } from "react";
import { QRCodeSVG } from "qrcode.react";

const noSubscribe = () => () => {};

/** QR code to /kontrol for the audience, in the corner of the dashboard. */
export default function CheckQr() {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  if (!origin) return null;
  const url = `${origin}/kontrol`;

  return (
    <a href={url} className="fixed bottom-16 left-6 flex items-center gap-4 rounded-xl bg-white p-3 text-black">
      <QRCodeSVG value={url} size={112} />
      <div className="pr-2 text-sm leading-snug">
        <div className="font-semibold">Param içeride mi?</div>
        <div className="text-black/60">Telefonunla tara,</div>
        <div className="text-black/60">kendin doğrula</div>
      </div>
    </a>
  );
}
