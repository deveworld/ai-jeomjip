"use client";

import Scroll from "@/components/Scroll";
import type { FortuneResult } from "@/app/lib/modes";

export default function ShareView({
  result,
  imageDataUrl,
}: {
  result: FortuneResult;
  imageDataUrl: string | null;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center gap-6 bg-gradient-to-b from-[#1a1208] via-[#0e0a06] to-black px-4 py-8">
      {imageDataUrl && (
        // 데이터 URL 이라 next/image 대신 일반 img
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageDataUrl}
          alt="AI 점집 스캔"
          className="w-full max-w-sm rounded-2xl border border-amber-200/20 shadow-2xl"
        />
      )}
      <Scroll result={result} speed={20} />
      <div className="flex flex-col items-center gap-2 pb-8 text-center text-amber-100/60">
        <p className="font-[family-name:var(--font-brush)] text-3xl text-amber-200">AI 점집</p>
        <p className="text-sm">SW·AI 체험전 · 디지털 도사 · Gemini Vision</p>
        <button
          onClick={() => {
            if (!imageDataUrl) return;
            const a = document.createElement("a");
            a.href = imageDataUrl;
            a.download = "ai-jeomjip.jpg";
            a.click();
          }}
          className="mt-2 rounded-full border border-amber-300/40 px-6 py-3 text-amber-100"
        >
          📥 사진 저장
        </button>
      </div>
    </div>
  );
}
