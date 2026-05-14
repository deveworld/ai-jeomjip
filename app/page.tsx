"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MODES,
  type ModeDef,
  type FortuneResult,
  type BirthInput,
} from "@/app/lib/modes";
import MagicMirror, {
  type MirrorHandle,
  type FaceMetrics,
} from "@/components/MagicMirror";
import Scroll from "@/components/Scroll";
import BirthPicker from "@/components/BirthPicker";

type Stage = "idle" | "mirror" | "birth" | "aim" | "loading" | "result" | "error";
type Zone = "left" | "top" | "right" | null;

const DWELL_MS = 1500; // 머리 1.5초 응시 시 선택 확정
// 임계값: MediaPipe facialTransformationMatrixes 에서 추출한 실제 머리 각도 (라디안)
// 0.22 rad ≈ 12.6°, 0.13 rad ≈ 7.4°
const YAW_TH = 0.22; // 좌우 응시 (≈13°) — 명확히 고개 돌렸을 때만
const PITCH_TH_UP = -0.22; // 위 응시 (≈-13°)
const AIM_YAW_TH = 0.13; // 정면 응시 허용 (≈±7.5°)
const AIM_PITCH_TH = 0.13;
const AIM_HOLD_MS = 700; // 정면 유지 시간 (ms) → 그 후 자동 촬영
const ZONE_TO_MODE: Record<Exclude<Zone, null>, number> = {
  left: 0, // 관상
  top: 1, // 별자리
  right: 2, // 사주
};

const IDLE_TIMEOUTS: Partial<Record<Stage, number>> = {
  mirror: 60_000,
  birth: 60_000,
  aim: 30_000,
  result: 60_000,
  error: 12_000,
};

export default function Kiosk() {
  const [stage, setStage] = useState<Stage>("idle");
  const [mode, setMode] = useState<ModeDef | null>(null);
  const [birth, setBirth] = useState<BirthInput | null>(null);
  const [result, setResult] = useState<FortuneResult | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string>("");
  const [typingDone, setTypingDone] = useState(false);
  const [mirrorReady, setMirrorReady] = useState(false);
  const [print, setPrint] = useState<
    | { phase: "closed" }
    | { phase: "naming"; name: string; photo: boolean }
    | { phase: "printing"; name: string; photo: boolean }
  >({ phase: "closed" });

  // 얼굴 추적 상태
  const [hasFace, setHasFace] = useState(false);
  const [metrics, setMetrics] = useState<FaceMetrics | null>(null);
  const [dwell, setDwell] = useState<{ zone: Zone; progress: number }>({
    zone: null,
    progress: 0,
  });
  const [aimProgress, setAimProgress] = useState(0);

  const mirrorRef = useRef<MirrorHandle>(null);
  const aimRef = useRef<{ startedAt: number; aligned: boolean }>({
    startedAt: 0,
    aligned: false,
  });
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dwellRef = useRef<{ zone: Zone; startedAt: number }>({
    zone: null,
    startedAt: 0,
  });
  const lastUiUpdateRef = useRef(0);
  const metricsRef = useRef<FaceMetrics | null>(null);
  const stageRef = useRef(stage);
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const birthRef = useRef(birth);
  useEffect(() => {
    birthRef.current = birth;
  }, [birth]);

  const reset = useCallback(() => {
    setStage("idle");
    setMode(null);
    setBirth(null);
    setResult(null);
    setCapturedImage(null);
    setErrMsg("");
    setTypingDone(false);
    setMirrorReady(false);
    setHasFace(false);
    setMetrics(null);
    setDwell({ zone: null, progress: 0 });
    setAimProgress(0);
    setPrint({ phase: "closed" });
    dwellRef.current = { zone: null, startedAt: 0 };
    aimRef.current = { startedAt: 0, aligned: false };
  }, []);

  // 인쇄 트리거: print.phase 가 "printing" 되면 한 프레임 뒤 window.print()
  useEffect(() => {
    if (print.phase !== "printing") return;
    const onAfter = () => setPrint({ phase: "closed" });
    window.addEventListener("afterprint", onAfter);
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        try {
          window.print();
        } catch {
          setPrint({ phase: "closed" });
        }
      });
    });
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("afterprint", onAfter);
    };
  }, [print.phase]);

  const bumpIdle = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    const ms = IDLE_TIMEOUTS[stage];
    if (ms) idleTimer.current = setTimeout(() => reset(), ms);
  }, [stage, reset]);

  useEffect(() => {
    bumpIdle();
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [stage, bumpIdle]);

  // 사용자 터치도 idle 연기
  useEffect(() => {
    const onAny = () => bumpIdle();
    window.addEventListener("pointerdown", onAny);
    window.addEventListener("keydown", onAny);
    return () => {
      window.removeEventListener("pointerdown", onAny);
      window.removeEventListener("keydown", onAny);
    };
  }, [bumpIdle]);

  async function doCapture(m: ModeDef, b: BirthInput | null) {
    const clean = mirrorRef.current?.captureClean() ?? null;
    const effect = mirrorRef.current?.captureEffect() ?? clean;
    const face = mirrorRef.current?.captureFace() ?? clean;
    if (!clean) {
      setErrMsg("사진을 찍지 못했어요. 카메라를 확인해주세요.");
      setStage("error");
      return;
    }
    // 결과 화면에 보이는 사진: 이펙트 없는 원본, 얼굴만 크롭
    setCapturedImage(face);

    // MediaPipe 측정값 → 카메라 거리 무관한 비율로 정규화 (관상 분석용)
    const fm = metricsRef.current;
    let faceFeatures: Record<string, number> | undefined;
    if (fm && fm.faceWidth > 0 && fm.faceHeight > 0) {
      faceFeatures = {
        faceRatio: fm.faceHeight / fm.faceWidth,
        foreheadRatio: fm.foreheadHeight / fm.faceHeight,
        mouthRatio: fm.mouthWidth / fm.faceWidth,
        noseRatio: fm.noseLength / fm.faceHeight,
        eyeRatio: fm.eyeDistance / fm.faceWidth,
        symmetry: fm.symmetry,
      };
    }

    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 30_000);
    try {
      const res = await fetch("/api/fortune", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Gemini 에는 락온된 얼굴 크롭만 보냄 (옆 사람과 혼동 방지)
          image: face ?? clean,
          effectImage: effect,
          mode: m.id,
          birth: m.needsBirthDate ? b : undefined,
          face: faceFeatures,
        }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "도사가 응답하지 않습니다.");
      setResult(data.result as FortuneResult);
      setTypingDone(false);
      setStage("result");
    } catch (e) {
      const msg =
        e instanceof DOMException && e.name === "AbortError"
          ? "도사가 너무 깊은 생각에 빠졌어요. 다시 시도해주세요."
          : e instanceof Error
            ? e.message
            : "알 수 없는 오류가 발생했어요.";
      setErrMsg(msg);
      setStage("error");
    } finally {
      clearTimeout(to);
    }
  }

  const chooseMode = useCallback((m: ModeDef) => {
    setMode(m);
    if (m.needsBirthDate) {
      setStage("birth");
    } else {
      // 정면 응시 단계로 → handleMetrics 가 정면 잡으면 자동 캡처
      aimRef.current = { startedAt: 0, aligned: false };
      setAimProgress(0);
      setStage("aim");
    }
  }, []);

  const confirmBirth = useCallback(
    (b: BirthInput) => {
      setBirth(b);
      aimRef.current = { startedAt: 0, aligned: false };
      setAimProgress(0);
      setStage("aim");
    },
    [],
  );

  // MagicMirror 매 프레임 콜백
  const handleMetrics = useCallback(
    (m: FaceMetrics | null) => {
      const now = performance.now();
      // 캡처 시 최신 측정값 쓰기 위해 매 프레임 ref 갱신
      metricsRef.current = m;
      // UI 정보 패널은 ~150ms 마다만 갱신 (재렌더 줄임)
      if (now - lastUiUpdateRef.current > 150) {
        lastUiUpdateRef.current = now;
        setMetrics(m);
        setHasFace(!!m);
      }

      const cur = stageRef.current;

      // AIM 단계: 정면을 일정 시간 응시하면 자동 촬영
      if (cur === "aim") {
        if (!m) {
          if (aimRef.current.aligned) {
            aimRef.current = { startedAt: 0, aligned: false };
            setAimProgress(0);
          }
          return;
        }
        const aligned =
          Math.abs(m.smoothYaw) < AIM_YAW_TH &&
          Math.abs(m.smoothPitch) < AIM_PITCH_TH;
        if (aligned) {
          if (!aimRef.current.aligned) {
            aimRef.current = { startedAt: now, aligned: true };
          }
          const progress = Math.min(
            1,
            (now - aimRef.current.startedAt) / AIM_HOLD_MS,
          );
          setAimProgress(progress);
          if (progress >= 1) {
            aimRef.current = { startedAt: 0, aligned: false };
            setAimProgress(0);
            const m2 = modeRef.current;
            const b = birthRef.current;
            if (m2) {
              setStage("loading");
              // 캡처 안정화를 위한 짧은 텀
              setTimeout(() => void doCapture(m2, b), 200);
            }
          }
        } else {
          if (aimRef.current.aligned) {
            aimRef.current = { startedAt: 0, aligned: false };
            setAimProgress(0);
          }
        }
        return;
      }

      // dwell 은 mirror 단계에서만 동작
      if (cur !== "mirror") {
        if (dwellRef.current.zone !== null) {
          dwellRef.current = { zone: null, startedAt: 0 };
          setDwell({ zone: null, progress: 0 });
        }
        return;
      }

      if (!m) {
        if (dwellRef.current.zone !== null) {
          dwellRef.current = { zone: null, startedAt: 0 };
          setDwell({ zone: null, progress: 0 });
        }
        return;
      }

      // 현재 시선 zone 판정 (위 우선)
      let zone: Zone = null;
      if (m.smoothPitch < PITCH_TH_UP) zone = "top";
      else if (m.smoothYaw > YAW_TH) zone = "left";
      else if (m.smoothYaw < -YAW_TH) zone = "right";

      if (zone !== dwellRef.current.zone) {
        dwellRef.current = { zone, startedAt: zone ? now : 0 };
        setDwell({ zone, progress: 0 });
      } else if (zone) {
        const elapsed = now - dwellRef.current.startedAt;
        const progress = Math.min(1, elapsed / DWELL_MS);
        setDwell({ zone, progress });
        if (progress >= 1) {
          dwellRef.current = { zone: null, startedAt: 0 };
          setDwell({ zone: null, progress: 0 });
          const idx = ZONE_TO_MODE[zone];
          const m2 = MODES[idx];
          if (m2) chooseMode(m2);
        }
      }
    },
    [chooseMode],
  );

  // mirror 보일지: idle 빼고 전부
  const showMirror = stage !== "idle";
  const mirrorOpacityClass =
    stage === "result"
      ? "opacity-0 pointer-events-none"
      : stage === "birth"
        ? "opacity-35 blur-sm scale-105"
        : "opacity-100";
  const mirrorPhase =
    stage === "mirror" || stage === "loading" || stage === "aim"
      ? "scanning"
      : "live";

  return (
    <>
    <main className="relative h-screen w-screen overflow-hidden bg-[#07060a] text-[#f4ecd8]">
      {showMirror && (
        <MagicMirror
          ref={mirrorRef}
          phase={mirrorPhase}
          onReady={() => setMirrorReady(true)}
          onMetrics={handleMetrics}
          onError={(msg) => {
            setErrMsg(msg);
            setStage("error");
          }}
          className={`absolute inset-0 transition-all duration-700 ${mirrorOpacityClass}`}
        />
      )}

      {/* ───── IDLE ───── */}
      {stage === "idle" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-8 bg-gradient-to-b from-[#0b0a14] via-[#120c1d] to-[#07060a]">
          <div className="text-7xl md:text-9xl">🔮</div>
          <h1 className="font-[family-name:var(--font-brush)] text-7xl text-amber-200 md:text-[9rem] neon-magenta">
            AI 점집
          </h1>
          <p className="font-[family-name:var(--font-serif)] text-2xl text-amber-100/80 md:text-3xl">
            디지털 도사가 봐드립니다 · 관상 · 별자리 · 사주
          </p>
          <button
            onClick={() => setStage("mirror")}
            className="mt-6 animate-pulse-glow rounded-full border-2 border-amber-300/60 bg-amber-200/10 px-12 py-6 text-3xl text-amber-50 transition hover:bg-amber-200/20 active:scale-95 md:text-4xl"
          >
            시작하기 ✨
          </button>
          <p className="absolute bottom-6 text-sm text-amber-100/30">
            SW·AI 체험전 · Gemini Vision + MediaPipe
          </p>
        </div>
      )}

      {/* 다인원 안내 뱃지 (mirror/aim 공용) */}
      {(stage === "mirror" || stage === "aim") && (
        <FaceCountBadge count={metrics?.faceCount ?? 0} />
      )}

      {/* ───── MIRROR ───── */}
      {stage === "mirror" && (
        <>
          <FaceInfoPanel hasFace={hasFace} metrics={metrics} />

          {/* 얼굴 못 찾을 때 가운데 안내 */}
          {mirrorReady && !hasFace && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/65 px-10 py-5 text-2xl text-amber-100 backdrop-blur">
              👀 거울을 바라봐주세요
            </div>
          )}

          <ModeCard
            mode={MODES[0]}
            arrow="◀"
            arrowLabel="왼쪽 응시"
            visible={hasFace}
            dwell={dwell.zone === "left" ? dwell.progress : 0}
            onClick={() => chooseMode(MODES[0])}
            position="left"
          />
          <ModeCard
            mode={MODES[1]}
            arrow="▲"
            arrowLabel="위 응시"
            visible={hasFace}
            dwell={dwell.zone === "top" ? dwell.progress : 0}
            onClick={() => chooseMode(MODES[1])}
            position="top"
          />
          <ModeCard
            mode={MODES[2]}
            arrow="▶"
            arrowLabel="오른쪽 응시"
            visible={hasFace}
            dwell={dwell.zone === "right" ? dwell.progress : 0}
            onClick={() => chooseMode(MODES[2])}
            position="right"
          />

          {hasFace && (
            <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-6 py-2 text-base text-amber-100/75 backdrop-blur">
              보고 싶은 점을 <span className="text-cyan-200">1.5초 응시</span>하거나 카드를 터치하세요
            </div>
          )}
        </>
      )}

      {/* ───── BIRTH ───── */}
      {stage === "birth" && mode && (
        <BirthPicker mode={mode} onConfirm={confirmBirth} onCancel={() => setStage("mirror")} />
      )}

      {/* ───── AIM (정면 응시) ───── */}
      {stage === "aim" && (
        <AimOverlay
          progress={aimProgress}
          hasFace={hasFace}
          metrics={metrics}
          modeLabel={mode?.label ?? ""}
        />
      )}

      {/* ───── LOADING ───── */}
      {stage === "loading" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/55 backdrop-blur-sm">
          <div className="text-6xl animate-pulse-glow">📜</div>
          <p className="font-[family-name:var(--font-brush)] text-5xl text-amber-100">
            잠시 기다려주세요…
          </p>
          <p className="text-lg text-amber-100/70">
            도사가 그대의 {mode?.label} 을(를) 풀어보는 중
          </p>
          <FakeReadout />
        </div>
      )}

      {/* ───── RESULT ───── */}
      {stage === "result" && result && (
        <div className="absolute inset-0 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-[#1a1208] via-[#0e0a06] to-black">
          <div className="flex min-h-full w-full items-center justify-center px-4 py-10">
            <div className="flex w-full max-w-6xl flex-col items-center gap-6 lg:flex-row lg:items-start lg:justify-center lg:gap-10">
            {capturedImage && (
              <div className="flex flex-shrink-0 flex-col items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={capturedImage}
                  alt="스캔"
                  className="w-72 rounded-2xl border-2 border-amber-200/30 shadow-2xl lg:w-80"
                />
                <span className="font-[family-name:var(--font-serif)] text-sm text-amber-100/60">
                  도사가 본 그대의 모습
                </span>
              </div>
            )}
            <div className="flex flex-1 flex-col items-center gap-6">
              <Scroll result={result} onDone={() => setTypingDone(true)} />
              <div
                className={`flex flex-wrap items-center justify-center gap-4 transition ${
                  typingDone ? "opacity-100" : "pointer-events-none opacity-0"
                }`}
              >
                <button
                  onClick={() => setPrint({ phase: "naming", name: "", photo: true })}
                  className="rounded-full border border-cyan-300/50 bg-cyan-300/10 px-8 py-4 text-xl text-cyan-100 transition hover:bg-cyan-300/20 active:scale-95"
                >
                  점괘 인쇄 🖨
                </button>
                <button
                  onClick={reset}
                  className="rounded-full border border-amber-300/40 bg-amber-200/10 px-10 py-5 text-2xl text-amber-100 transition hover:bg-amber-200/20 active:scale-95"
                >
                  처음으로 ↺
                </button>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* ───── 인쇄: 이름 입력 모달 ───── */}
      {print.phase === "naming" && (
        <PrintNameModal
          name={print.name}
          photo={print.photo}
          onChange={(name) => setPrint({ phase: "naming", name, photo: print.photo })}
          onTogglePhoto={(photo) =>
            setPrint({ phase: "naming", name: print.name, photo })
          }
          onCancel={() => setPrint({ phase: "closed" })}
          onConfirm={(name) => setPrint({ phase: "printing", name, photo: print.photo })}
        />
      )}

      {/* ───── ERROR ───── */}
      {stage === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 bg-black/85 px-8 text-center">
          <div className="text-6xl">🙇</div>
          <p className="font-[family-name:var(--font-serif)] text-2xl text-amber-100">
            도사가 잠시 자리를 비웠어요.
          </p>
          <p className="max-w-xl text-base text-amber-100/60">{errMsg}</p>
          <button
            onClick={reset}
            className="rounded-full border border-amber-300/40 px-8 py-4 text-xl text-amber-100 hover:bg-white/10"
          >
            처음으로 ↺
          </button>
        </div>
      )}
    </main>

    {/* ───── 인쇄 영역 (main 밖 sibling — 인쇄 시 main 만 가리고 이 영역 노출) ───── */}
    {result && capturedImage && (
      <PrintReceipt
        result={result}
        image={capturedImage}
        name={print.phase !== "closed" ? print.name : ""}
        withPhoto={print.phase !== "closed" ? print.photo : true}
        mode={mode}
        birth={birth}
      />
    )}
    </>
  );
}

/* ─────────────────────────── 인쇄: 이름 입력 모달 ─────────────────────────── */
function PrintNameModal({
  name,
  photo,
  onChange,
  onTogglePhoto,
  onCancel,
  onConfirm,
}: {
  name: string;
  photo: boolean;
  onChange: (n: string) => void;
  onTogglePhoto: (v: boolean) => void;
  onCancel: () => void;
  onConfirm: (n: string) => void;
}) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 px-6 backdrop-blur-sm print:hidden">
      <div className="w-full max-w-md rounded-2xl border border-amber-200/30 bg-[#120a05]/95 p-8 text-amber-50 shadow-2xl">
        <h2 className="font-[family-name:var(--font-brush)] text-4xl text-amber-200">
          점괘 인쇄
        </h2>
        <p className="mt-2 text-base text-amber-100/70">
          이름을 적어두면 점괘 위에 새겨 드립니다 (선택)
        </p>
        <input
          autoFocus
          value={name}
          onChange={(e) => onChange(e.target.value.slice(0, 16))}
          onKeyDown={(e) => {
            if (e.key === "Enter") onConfirm(name.trim());
            if (e.key === "Escape") onCancel();
          }}
          placeholder="(선택) 이름"
          className="mt-6 w-full rounded-xl border border-amber-200/30 bg-black/40 px-5 py-4 text-2xl text-amber-50 outline-none placeholder:text-amber-200/30 focus:border-cyan-300/60"
        />

        <label className="mt-5 flex cursor-pointer items-center gap-3 rounded-xl border border-amber-200/20 bg-black/30 px-5 py-3 hover:bg-black/50">
          <input
            type="checkbox"
            checked={photo}
            onChange={(e) => onTogglePhoto(e.target.checked)}
            className="h-5 w-5 accent-cyan-300"
          />
          <span className="text-lg text-amber-100">사진 함께 인쇄</span>
          <span className="ml-auto text-xs text-amber-100/50">
            {photo ? "📷 ON" : "텍스트만"}
          </span>
        </label>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="rounded-full border border-amber-200/30 px-6 py-3 text-lg text-amber-100/80 hover:bg-white/5"
          >
            취소
          </button>
          <button
            onClick={() => onConfirm(name.trim())}
            className="rounded-full border border-cyan-300/60 bg-cyan-300/15 px-8 py-3 text-lg text-cyan-100 shadow-lg shadow-cyan-300/20 hover:bg-cyan-300/25"
          >
            인쇄 🖨
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── 인쇄용 점괘지 (A4) ─────────────────────────── */
function PrintReceipt({
  result,
  image,
  name,
  withPhoto,
  mode,
  birth,
}: {
  result: FortuneResult;
  image: string;
  name: string;
  withPhoto: boolean;
  mode: ModeDef | null;
  birth: BirthInput | null;
}) {
  const today = new Date();
  const dateStr = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;
  return (
    <div className="print-only print-receipt">
      <div className={`receipt-paper ${withPhoto ? "" : "no-photo"}`}>
        <div className="receipt-corner tl" />
        <div className="receipt-corner tr" />
        <div className="receipt-corner bl" />
        <div className="receipt-corner br" />

        <div className="receipt-header">
          <div className="receipt-stamp">占</div>
          <div className="receipt-eyebrow">2026 SW·AI 체험전 · AI 점집</div>
          <div className="receipt-title">도사의 점괘</div>
          <div className="receipt-sub">
            {mode?.label ?? ""}
          </div>
        </div>

        <div className="receipt-body">
          {withPhoto && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" className="receipt-photo" />
          )}
          <div className="receipt-content">
            {name && (
              <div className="receipt-recipient">
                <span className="receipt-name-brush">{name}</span>
                <span className="receipt-honor">님께</span>
              </div>
            )}
            {result.badge && <div className="receipt-badge">{result.badge}</div>}
            <h1 className="receipt-bigtitle">{result.title}</h1>
            {result.subtitle && (
              <div className="receipt-subtitle">{result.subtitle}</div>
            )}
            <div className="receipt-lines">
              {result.lines.map((l, i) => (
                <p key={i}>{l}</p>
              ))}
            </div>
          </div>
        </div>

        <div className="receipt-footer">
          <div className="receipt-seal">
            <div className="receipt-seal-inner">디지털<br />도사</div>
          </div>
          <div className="receipt-meta">
            <div>점친 날: {dateStr}</div>
            {birth && (
              <div>
                생년: {birth.year}.{String(birth.month).padStart(2, "0")}.
                {String(birth.day).padStart(2, "0")}
                {birth.hour != null && ` · ${String(birth.hour).padStart(2, "0")}시`}
              </div>
            )}
            <div className="receipt-footer-tag">
              SW·AI 체험전 · 5/21 — 5/22
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── 다인원 안내 뱃지 ─────────────────────────── */
function FaceCountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  const isCrowd = count >= 2;
  return (
    <div
      className={`pointer-events-none absolute right-4 top-4 z-20 flex items-center gap-2 rounded-full border px-4 py-2 text-sm backdrop-blur md:right-6 md:top-6 md:text-base ${
        isCrowd
          ? "border-amber-300/40 bg-amber-500/15 text-amber-100"
          : "border-emerald-300/30 bg-emerald-500/10 text-emerald-100"
      }`}
    >
      <span className="text-base md:text-lg">{isCrowd ? "👥" : "👤"}</span>
      <span className="font-mono tabular-nums">{count}명</span>
      {isCrowd && (
        <span className="text-xs text-amber-100/80 md:text-sm">
          · 가장 앞 분을 봅니다
        </span>
      )}
    </div>
  );
}

/* ─────────────────────────── AIM (정면 응시) 오버레이 ─────────────────────────── */
function AimOverlay({
  progress,
  hasFace,
  metrics,
  modeLabel,
}: {
  progress: number;
  hasFace: boolean;
  metrics: FaceMetrics | null;
  modeLabel: string;
}) {
  // 어느 쪽으로 더 돌려야 하는지 힌트
  const yaw = metrics?.smoothYaw ?? 0;
  const pitch = metrics?.smoothPitch ?? 0;
  let hint: string | null = null;
  if (hasFace) {
    if (Math.abs(yaw) > AIM_YAW_TH || Math.abs(pitch) > AIM_PITCH_TH) {
      const parts: string[] = [];
      if (yaw > AIM_YAW_TH) parts.push("오른쪽");
      else if (yaw < -AIM_YAW_TH) parts.push("왼쪽");
      if (pitch > AIM_PITCH_TH) parts.push("위로");
      else if (pitch < -AIM_PITCH_TH) parts.push("아래로");
      hint = parts.length ? `고개를 조금 ${parts.join(" · ")}으로 돌려주세요` : null;
    }
  }

  const R = 47;
  const C = 2 * Math.PI * R;
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-8">
      {/* 상단 모드 안내 */}
      <div className="absolute top-6 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-6 py-2 text-sm text-amber-100/80 backdrop-blur">
        {modeLabel}
      </div>

      {/* 얼굴 들어갈 만큼 큰 원형 조준 가이드 (얼굴 안 가림) */}
      <div
        className="relative"
        style={{ width: "72vmin", height: "72vmin", maxWidth: "640px", maxHeight: "640px" }}
      >
        {/* 외부 호흡 링 */}
        <div className="absolute inset-0 animate-pulse-glow rounded-full border border-amber-200/20" />
        {/* 진행 링 */}
        <svg className="absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke="rgba(95,251,241,0.08)"
            strokeWidth="0.8"
          />
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke="#5ffbf1"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={(1 - progress) * C}
            style={{
              transition: "stroke-dashoffset 80ms linear",
              filter: "drop-shadow(0 0 6px rgba(95,251,241,0.6))",
            }}
          />
        </svg>
      </div>

      <div className="flex flex-col items-center gap-2">
        <div className="font-[family-name:var(--font-brush)] text-5xl text-amber-100 md:text-6xl">
          정면을 바라봐주세요
        </div>
        <div className="text-base text-amber-100/70 md:text-lg">
          {!hasFace
            ? "얼굴을 카메라 가까이 들어주세요"
            : hint
              ? hint
              : progress > 0
                ? "그대로 잠시만 유지…"
                : "정면을 응시하면 도사가 사진을 봅니다"}
        </div>
        <div className="mt-1 font-mono text-xs text-cyan-300/70">
          {Math.round(progress * 100)}%
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── 얼굴 정보 패널 ─────────────────────────── */
function FaceInfoPanel({
  hasFace,
  metrics,
}: {
  hasFace: boolean;
  metrics: FaceMetrics | null;
}) {
  return (
    <div className="absolute left-4 top-4 z-10 w-64 rounded-2xl border border-cyan-300/30 bg-black/55 p-4 font-mono text-[11px] text-cyan-100 backdrop-blur md:w-80 md:p-5 md:text-xs">
      <div className="mb-2 flex items-center justify-between border-b border-cyan-300/20 pb-2 text-cyan-200">
        <span className="font-bold tracking-widest">FACE_ANALYZER</span>
        <span
          className={
            hasFace
              ? "rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300"
              : "rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300"
          }
        >
          {hasFace ? "● DETECTED" : "● SEARCHING"}
        </span>
      </div>
      {hasFace && metrics ? (
        <div className="space-y-1">
          <Row label="눈간 거리" value={`${metrics.eyeDistance.toFixed(0)} px`} />
          <Row label="얼굴 폭" value={`${metrics.faceWidth.toFixed(0)} px`} />
          <Row label="얼굴 높이" value={`${metrics.faceHeight.toFixed(0)} px`} />
          <Row label="이마 높이" value={`${metrics.foreheadHeight.toFixed(0)} px`} />
          <Row label="콧대 길이" value={`${metrics.noseLength.toFixed(0)} px`} />
          <Row label="입 너비" value={`${metrics.mouthWidth.toFixed(0)} px`} />
          <Row
            label="좌우 대칭"
            value={`${(metrics.symmetry * 100).toFixed(1)} %`}
          />
          <div className="mt-2 border-t border-cyan-300/20 pt-2">
            <Row
              label="고개 좌우"
              value={`${((metrics.smoothYaw * 180) / Math.PI).toFixed(0)}°`}
              gauge={Math.max(-1, Math.min(1, metrics.smoothYaw / 0.5))}
            />
            <Row
              label="고개 상하"
              value={`${((metrics.smoothPitch * 180) / Math.PI).toFixed(0)}°`}
              gauge={Math.max(-1, Math.min(1, metrics.smoothPitch / 0.5))}
            />
          </div>
        </div>
      ) : (
        <div className="py-3 text-amber-200/70">얼굴을 찾는 중…</div>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  gauge,
}: {
  label: string;
  value: string;
  gauge?: number;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between">
        <span className="text-cyan-300/70">{label}</span>
        <span className="font-bold text-cyan-50">{value}</span>
      </div>
      {typeof gauge === "number" && (
        <div className="relative h-1 overflow-hidden rounded-full bg-cyan-900/40">
          <div
            className="absolute top-0 h-full bg-cyan-300"
            style={{
              left: gauge >= 0 ? "50%" : `${50 + gauge * 50}%`,
              width: `${Math.abs(gauge) * 50}%`,
            }}
          />
          <div className="absolute left-1/2 top-0 h-full w-px bg-cyan-200/50" />
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────── 메뉴 카드 ─────────────────────────── */
function ModeCard({
  mode,
  arrow,
  arrowLabel,
  visible,
  dwell,
  onClick,
  position,
}: {
  mode: ModeDef;
  arrow: string;
  arrowLabel: string;
  visible: boolean;
  dwell: number; // 0~1
  onClick: () => void;
  position: "left" | "top" | "right";
}) {
  const pos =
    position === "left"
      ? "left-6 top-1/2 -translate-y-1/2"
      : position === "right"
        ? "right-6 top-1/2 -translate-y-1/2"
        : "top-6 left-1/2 -translate-x-1/2";
  const active = dwell > 0;
  return (
    <button
      onClick={onClick}
      disabled={!visible}
      className={`absolute ${pos} group z-10 flex w-56 flex-col items-center gap-2 rounded-2xl border-2 bg-black/65 p-5 backdrop-blur transition-all duration-300 hover:bg-black/75 active:scale-95 ${
        active
          ? "border-cyan-300 shadow-2xl shadow-cyan-300/40 scale-[1.05]"
          : "border-amber-200/30"
      } ${visible ? "opacity-100" : "pointer-events-none opacity-0"} ${
        position === "left"
          ? visible
            ? "translate-x-0"
            : "-translate-x-6"
          : position === "right"
            ? visible
              ? "translate-x-0"
              : "translate-x-6"
            : visible
              ? "translate-y-0"
              : "-translate-y-6"
      }`}
    >
      <span className="text-4xl transition group-hover:scale-110">{mode.emoji}</span>
      <span className="font-[family-name:var(--font-serif)] text-lg font-bold text-amber-50">
        {mode.label}
      </span>
      <span className="text-center text-xs text-amber-100/60">{mode.blurb}</span>
      {mode.needsBirthDate && (
        <span className="rounded-full bg-amber-300/15 px-2 py-0.5 text-[10px] text-amber-200">
          생년월일 필요
        </span>
      )}
      <div
        className={`mt-1 flex items-center gap-2 text-2xl ${active ? "text-cyan-200" : "text-amber-200/70"}`}
      >
        <span>{arrow}</span>
        <span className="text-xs tracking-wider">{arrowLabel}</span>
      </div>
      {/* 응시 진행 바 */}
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-cyan-900/40">
        <div
          className="h-full bg-gradient-to-r from-cyan-300 to-emerald-300 transition-[width] duration-75 ease-linear"
          style={{ width: `${dwell * 100}%` }}
        />
      </div>
    </button>
  );
}

/* ─────────────────────────── 가짜 분석 텍스트 ─────────────────────────── */
function FakeReadout() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((x) => x + 1), 220);
    return () => clearInterval(t);
  }, []);
  const lines = [
    "이마 곡률 측정",
    "눈빛 광량 분석",
    "기운(氣) 스펙트럼 추출",
    "별자리 좌표 정렬",
    "사주 데이터셋 조회",
    "관상 임베딩 추론",
    "도사 신경망 호출",
  ];
  const conf = (60 + ((n * 7) % 39)).toFixed(0);
  const label = lines[n % lines.length];
  return (
    <div className="font-mono text-sm tracking-wider text-cyan-300/80">
      [{label}…] confidence {conf}% <span className="caret" />
    </div>
  );
}
