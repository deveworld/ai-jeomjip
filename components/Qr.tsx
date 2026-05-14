"use client";

import { useEffect, useRef } from "react";
import QRCode from "qrcode";

export default function Qr({ url, size = 180 }: { url: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    QRCode.toCanvas(c, url, {
      width: size,
      margin: 1,
      color: { dark: "#1a130a", light: "#efe4c8" },
      errorCorrectionLevel: "M",
    }).catch(() => {});
  }, [url, size]);
  return (
    <div className="rounded-lg bg-[#efe4c8] p-2 shadow-lg">
      <canvas ref={ref} width={size} height={size} />
    </div>
  );
}
