"use client";

import { useEffect, useMemo, useState } from "react";
import type { BirthInput, ModeDef } from "@/app/lib/modes";

interface Props {
  mode: ModeDef;
  onConfirm: (b: BirthInput) => void;
  onCancel: () => void;
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

const MIN_YEAR = 1990;
const MAX_YEAR = 2026;

export default function BirthPicker({ mode, onConfirm, onCancel }: Props) {
  // 기본값: 2008년 1월 1일 (현재 고3 평균 또래). 손님이 ⬆⬇로 금방 바꿈
  const [year, setYear] = useState(2008);
  const [month, setMonth] = useState(1);
  const [day, setDay] = useState(1);
  const [hour, setHour] = useState<number | null>(null);

  const maxDay = useMemo(() => daysInMonth(year, month), [year, month]);
  useEffect(() => {
    if (day > maxDay) setDay(maxDay);
  }, [maxDay, day]);

  const clamp = (v: number, lo: number, hi: number) => (v < lo ? hi : v > hi ? lo : v);

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 bg-black/55 px-6">
      <h2 className="font-[family-name:var(--font-brush)] text-5xl text-amber-100 md:text-6xl">
        {mode.emoji} 생년월일을 알려주오
      </h2>
      <p className="text-base text-amber-100/70 md:text-lg">
        도사가 {mode.label.replace(/^.+\s/, "")}을 위해 별과 사주를 살펴봅니다
      </p>

      <div className="flex flex-wrap items-end justify-center gap-4 md:gap-6">
        <Spinner
          label="년"
          value={year}
          onUp={() => setYear((y) => clamp(y + 1, MIN_YEAR, MAX_YEAR))}
          onDown={() => setYear((y) => clamp(y - 1, MIN_YEAR, MAX_YEAR))}
          width="w-32 md:w-36"
        />
        <Spinner
          label="월"
          value={month}
          onUp={() => setMonth((m) => clamp(m + 1, 1, 12))}
          onDown={() => setMonth((m) => clamp(m - 1, 1, 12))}
        />
        <Spinner
          label="일"
          value={day}
          onUp={() => setDay((d) => clamp(d + 1, 1, maxDay))}
          onDown={() => setDay((d) => clamp(d - 1, 1, maxDay))}
        />
        {mode.needsBirthHour && (
          <Spinner
            label="시"
            value={hour == null ? "모름" : `${String(hour).padStart(2, "0")}`}
            onUp={() => setHour((h) => (h == null ? 0 : h >= 23 ? null : h + 1))}
            onDown={() => setHour((h) => (h == null ? 23 : h <= 0 ? null : h - 1))}
            hint={hour == null ? "(생시 모르면 그대로)" : undefined}
            width="w-28 md:w-32"
          />
        )}
      </div>

      <div className="flex items-center gap-4">
        <button
          onClick={onCancel}
          className="rounded-full border border-amber-200/30 px-6 py-3 text-lg text-amber-100/80 hover:bg-white/5 active:scale-95"
        >
          ← 뒤로
        </button>
        <button
          onClick={() => onConfirm({ year, month, day, hour: mode.needsBirthHour ? hour : undefined })}
          className="rounded-full border border-amber-300/60 bg-amber-200/15 px-10 py-4 text-2xl text-amber-50 shadow-lg shadow-amber-500/20 hover:bg-amber-200/25 active:scale-95"
        >
          확인 ✨
        </button>
      </div>
    </div>
  );
}

function Spinner({
  label,
  value,
  onUp,
  onDown,
  hint,
  width = "w-24 md:w-28",
}: {
  label: string;
  value: number | string;
  onUp: () => void;
  onDown: () => void;
  hint?: string;
  width?: string;
}) {
  return (
    <div className={`flex flex-col items-center ${width}`}>
      <span className="mb-1 text-sm tracking-widest text-amber-200/80">{label}</span>
      <button
        onClick={onUp}
        className="w-full rounded-t-xl border border-amber-200/30 bg-white/5 px-4 py-3 text-2xl text-amber-100 hover:bg-white/15 active:scale-95"
        aria-label={`${label} 증가`}
      >
        ▲
      </button>
      <div className="w-full border-x border-amber-200/30 bg-black/40 py-4 text-center font-[family-name:var(--font-serif)] text-4xl text-cyan-100 md:text-5xl">
        {value}
      </div>
      <button
        onClick={onDown}
        className="w-full rounded-b-xl border border-amber-200/30 bg-white/5 px-4 py-3 text-2xl text-amber-100 hover:bg-white/15 active:scale-95"
        aria-label={`${label} 감소`}
      >
        ▼
      </button>
      {hint && <span className="mt-1 text-xs text-amber-100/50">{hint}</span>}
    </div>
  );
}
