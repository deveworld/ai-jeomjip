"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FortuneResult } from "@/app/lib/modes";

interface Props {
  result: FortuneResult;
  /** 타이핑 다 끝났을 때 */
  onDone?: () => void;
  /** 한 글자 당 ms */
  speed?: number;
}

/** 두루마리 + 한지 + 가로 붓글씨 타이핑 연출 */
export default function Scroll({ result, onDone, speed = 45 }: Props) {
  // 타이핑 대상: subtitle 한 줄 + lines 들 (각각 한 단락)
  const blocks = useMemo(() => {
    const b: string[] = [];
    if (result.subtitle) b.push(result.subtitle);
    for (const l of result.lines) b.push(l);
    return b;
  }, [result]);

  const full = useMemo(() => blocks.join("\n"), [blocks]);
  const [shown, setShown] = useState(0);
  const doneRef = useRef(false);

  useEffect(() => {
    setShown(0);
    doneRef.current = false;
  }, [full]);

  useEffect(() => {
    if (shown >= full.length) {
      if (!doneRef.current) {
        doneRef.current = true;
        onDone?.();
      }
      return;
    }
    const ch = full[shown];
    // 줄바꿈/마침표에서 잠깐 쉼
    const delay = ch === "\n" ? speed * 6 : /[.!?…]/.test(ch) ? speed * 4 : speed;
    const t = setTimeout(() => setShown((s) => s + 1), delay);
    return () => clearTimeout(t);
  }, [shown, full, speed, onDone]);

  const typed = full.slice(0, shown);
  const typedBlocks = typed.split("\n");
  const typing = shown < full.length;

  return (
    <div className="animate-unfurl hanji relative mx-auto w-full max-w-3xl rounded-md px-10 py-12 md:px-14 md:py-14">
      {/* 두루마리 위/아래 축(軸) */}
      <div className="pointer-events-none absolute -left-4 -right-4 -top-4 h-6 rounded-full bg-gradient-to-b from-amber-900 to-amber-700 shadow-lg" />
      <div className="pointer-events-none absolute -left-4 -right-4 -bottom-4 h-6 rounded-full bg-gradient-to-b from-amber-700 to-amber-900 shadow-lg" />

      <div className="flex flex-col items-center gap-6 text-center">
        {result.badge && (
          <span className="rounded-full border border-amber-800/40 bg-amber-900/10 px-4 py-1 text-sm tracking-widest ink">
            {result.badge}
          </span>
        )}
        <h1
          className="title-shimmer font-[family-name:var(--font-brush)] text-5xl leading-tight md:text-6xl"
          style={{ wordBreak: "keep-all" }}
        >
          {result.title}
        </h1>

        <div className="mt-2 flex w-full flex-col gap-4">
          {typedBlocks.map((block, i) => {
            const isLast = i === typedBlocks.length - 1;
            const isSubtitle = result.subtitle && i === 0;
            return (
              <p
                key={i}
                className={`font-[family-name:var(--font-serif)] ink leading-[1.85] ${
                  isSubtitle
                    ? "text-xl text-amber-900/80 md:text-2xl"
                    : "text-lg md:text-xl"
                } ${isLast && typing ? "caret" : ""}`}
                style={{ wordBreak: "keep-all" }}
              >
                {block || " "}
              </p>
            );
          })}
        </div>

        <div className="mt-3 font-[family-name:var(--font-brush)] text-3xl text-amber-900/80">
          — 디지털 도사 —
        </div>
      </div>
    </div>
  );
}
