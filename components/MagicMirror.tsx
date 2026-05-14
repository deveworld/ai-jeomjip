"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

export interface FaceMetrics {
  /** 영상 좌표 기준 측정값(픽셀) */
  eyeDistance: number;
  foreheadHeight: number;
  noseLength: number;
  mouthWidth: number;
  faceWidth: number;
  faceHeight: number;
  /** 좌우 대칭성 0~1 (높을수록 대칭) */
  symmetry: number;
  /** 정규화된 head pose (-1~+1 정도) */
  yaw: number; // + = 사용자 본인 좌측(화면 좌측)을 바라봄
  pitch: number; // - = 위, + = 아래
  /** 안정화된 EMA 값들 */
  smoothYaw: number;
  smoothPitch: number;
  /** 프레임 안에서 감지된 얼굴 개수 (가장 큰 얼굴 1명만 분석에 사용) */
  faceCount: number;
}

export interface MirrorHandle {
  /** LLM 분석용 — 깨끗한(이펙트 없는) 정면 프레임 */
  captureClean: () => string | null;
  /** 공유/QR용 — 이펙트가 합성된, 화면에 보이던 그대로(셀카 반전) */
  captureEffect: () => string | null;
  /** 결과 표시용 — 얼굴 영역만 패딩하여 크롭(이펙트 없음, 셀카 반전) */
  captureFace: () => string | null;
  /** 얼굴이 인식되고 있는지 */
  hasFace: () => boolean;
}

type Phase = "live" | "scanning";

interface Props {
  phase: Phase;
  /** 카메라/모델 준비 끝났을 때 */
  onReady?: () => void;
  onError?: (msg: string) => void;
  /** 매 프레임 얼굴 측정값 — 얼굴 없으면 null */
  onMetrics?: (m: FaceMetrics | null) => void;
  className?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // 1 → 0
  hue: number;
  size: number;
}

const MagicMirror = forwardRef<MirrorHandle, Props>(function MagicMirror(
  { phase, onReady, onError, onMetrics, className },
  ref,
) {
  const onMetricsRef = useRef(onMetrics);
  useEffect(() => {
    onMetricsRef.current = onMetrics;
  }, [onMetrics]);
  const smoothYawRef = useRef(0);
  const smoothPitchRef = useRef(0);
  const smoothLmsRef = useRef<{ x: number; y: number }[] | null>(null);
  const missCountRef = useRef(0);
  const faceCountRef = useRef(0);
  const lastMatrixRef = useRef<Float32Array | number[] | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<Phase>(phase);
  const landmarkerRef = useRef<unknown>(null); // FaceLandmarker | null
  const connectorsRef = useRef<{ start: number; end: number }[] | null>(null);
  const ovalRef = useRef<{ start: number; end: number }[] | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const hasFaceRef = useRef(false);
  const rafRef = useRef<number>(0);
  const [status, setStatus] = useState<"init" | "ok" | "degraded">("init");

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useImperativeHandle(ref, () => ({
    hasFace: () => hasFaceRef.current,
    captureClean: () => capture(false),
    captureEffect: () => capture(true),
    captureFace: () => captureFace(),
  }));

  // object-cover 매핑: 비디오 프레임 좌표 → 캔버스 픽셀 좌표
  function coverMap(cw: number, ch: number, vw: number, vh: number) {
    const scale = Math.max(cw / vw, ch / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    return { scale, ox: (cw - dw) / 2, oy: (ch - dh) / 2, dw, dh };
  }

  function capture(withEffect: boolean): string | null {
    const v = videoRef.current;
    const c = canvasRef.current;
    if (!v || !c || !v.videoWidth) return null;
    const cw = c.width;
    const ch = c.height;
    const tmp = document.createElement("canvas");
    tmp.width = cw;
    tmp.height = ch;
    const t = tmp.getContext("2d");
    if (!t) return null;
    const { ox, oy, dw, dh } = coverMap(cw, ch, v.videoWidth, v.videoHeight);
    if (withEffect) {
      // 화면에 보이던 그대로: 좌우 반전
      t.translate(cw, 0);
      t.scale(-1, 1);
    }
    t.drawImage(v, ox, oy, dw, dh);
    if (withEffect) t.drawImage(c, 0, 0);
    t.setTransform(1, 0, 0, 1, 0, 0);
    return tmp.toDataURL("image/jpeg", 0.86);
  }

  /** 결과 표시용 — 얼굴만 패딩하여 크롭(이펙트 없는 원본, 셀카 반전) */
  function captureFace(): string | null {
    const v = videoRef.current;
    const lms = smoothLmsRef.current;
    if (!v || !v.videoWidth) return null;
    // 얼굴 못 잡았으면 전체 프레임을 클린으로 반환
    if (!lms || lms.length === 0) return capture(false);

    // 정규화 바운딩 박스
    let minX = 1,
      minY = 1,
      maxX = 0,
      maxY = 0;
    for (const p of lms) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    // 패딩 (이마/머리카락 위 더 많이)
    const w = maxX - minX;
    const h = maxY - minY;
    minX = Math.max(0, minX - w * 0.3);
    maxX = Math.min(1, maxX + w * 0.3);
    minY = Math.max(0, minY - h * 0.55); // 이마+머리
    maxY = Math.min(1, maxY + h * 0.25); // 턱 아래 약간

    const vw = v.videoWidth;
    const vh = v.videoHeight;
    const sx = minX * vw;
    const sy = minY * vh;
    const sw = (maxX - minX) * vw;
    const sh = (maxY - minY) * vh;

    // 4:5 세로 프레임으로 맞춤 (인물 사진 비율)
    const targetW = 480;
    const targetH = 600;
    const srcAspect = sw / sh;
    const tgtAspect = targetW / targetH;
    let cropX = sx,
      cropY = sy,
      cropW = sw,
      cropH = sh;
    if (srcAspect > tgtAspect) {
      // 너무 넓음 → 좌우 자르기
      cropW = sh * tgtAspect;
      cropX = sx + (sw - cropW) / 2;
    } else {
      // 너무 좁음 → 위아래 자르기
      cropH = sw / tgtAspect;
      cropY = sy + (sh - cropH) / 2;
    }
    cropX = Math.max(0, Math.min(vw - cropW, cropX));
    cropY = Math.max(0, Math.min(vh - cropH, cropY));

    const tmp = document.createElement("canvas");
    tmp.width = targetW;
    tmp.height = targetH;
    const t = tmp.getContext("2d");
    if (!t) return null;
    // 셀카 반전
    t.translate(targetW, 0);
    t.scale(-1, 1);
    t.drawImage(v, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
    return tmp.toDataURL("image/jpeg", 0.9);
  }

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;

    async function start() {
      const v = videoRef.current;
      const c = canvasRef.current;
      if (!v || !c) return;

      // 1) 카메라 — 권한 받고, 이름에 "phone/droid/webcam" 들어간 카메라 우선 자동 선택
      try {
        // 1-a) 일단 권한 받기
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        // 1-b) 디바이스 목록 → 이름으로 선호 카메라 고르기
        // 우선순위: localStorage 저장 deviceId > "phone/droid/webcam/external/usb" 매치 > 첫 카메라
        const remembered = localStorage.getItem("swai.cameraDeviceId");
        const devices = await navigator.mediaDevices.enumerateDevices();
        const cams = devices.filter((d) => d.kind === "videoinput");
        console.log("[MagicMirror] cameras:", cams.map((c) => ({ id: c.deviceId, label: c.label })));
        const preferRe = /phone|droid|webcam|usb|external|iriun/i;
        const blockRe = /ipu|isys|raw|bayer/i;
        let chosen =
          (remembered && cams.find((c) => c.deviceId === remembered)) ||
          cams.find((c) => preferRe.test(c.label)) ||
          cams.find((c) => !blockRe.test(c.label)) ||
          cams[0];
        if (chosen && chosen.deviceId !== stream.getVideoTracks()[0]?.getSettings().deviceId) {
          stream.getTracks().forEach((t) => t.stop());
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: { exact: chosen.deviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        }
        if (chosen) localStorage.setItem("swai.cameraDeviceId", chosen.deviceId);
        if (chosen) console.log("[MagicMirror] using:", chosen.label || chosen.deviceId);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        v.srcObject = stream;
        await v.play();
      } catch (e) {
        console.error("[MagicMirror] camera error", e);
        onError?.("카메라를 열 수 없습니다. 브라우저 권한·USB 연결을 확인하세요.");
        return;
      }

      // 캔버스 해상도 = 표시 크기 (DPR 1로 고정해 부담↓)
      const resize = () => {
        const rect = c.getBoundingClientRect();
        c.width = Math.max(2, Math.round(rect.width));
        c.height = Math.max(2, Math.round(rect.height));
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(c);

      // 2) MediaPipe FaceLandmarker (실패해도 계속 — degraded 모드)
      try {
        const vision = await import("@mediapipe/tasks-vision");
        const { FilesetResolver, FaceLandmarker } = vision;
        const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
        const landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: "/mediapipe/face_landmarker.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numFaces: 5,
          outputFacialTransformationMatrixes: true,
        });
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        connectorsRef.current = FaceLandmarker.FACE_LANDMARKS_TESSELATION as {
          start: number;
          end: number;
        }[];
        ovalRef.current = FaceLandmarker.FACE_LANDMARKS_FACE_OVAL as {
          start: number;
          end: number;
        }[];
        setStatus("ok");
      } catch (e) {
        console.warn("[MagicMirror] MediaPipe 로드 실패 — degraded 모드", e);
        setStatus("degraded");
      }

      onReady?.();

      // 3) 렌더 루프
      const ctx = c.getContext("2d");
      if (!ctx) return;
      let lastVideoTime = -1;

      const tick = () => {
        if (cancelled) return;
        rafRef.current = requestAnimationFrame(tick);
        const W = c.width;
        const H = c.height;
        if (!v.videoWidth) return;

        // 잔상 페이드 — destination-out 으로 캔버스 내용만 알파 깎기 (비디오는 통과)
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(0, 0, W, H);
        ctx.restore();

        const map = coverMap(W, H, v.videoWidth, v.videoHeight);

        // 랜드마크 감지 (여러 얼굴 → 가장 큰 얼굴 1명만 락온)
        let lms: { x: number; y: number }[] | null = null;
        let faceMatrix: { data: Float32Array | number[] } | null = null;
        let detectedCount = 0;
        const lm = landmarkerRef.current as {
          detectForVideo?: (
            vid: HTMLVideoElement,
            t: number,
          ) => {
            faceLandmarks: { x: number; y: number }[][];
            facialTransformationMatrixes?: { data: Float32Array | number[] }[];
          };
        } | null;
        if (lm?.detectForVideo && v.currentTime !== lastVideoTime) {
          lastVideoTime = v.currentTime;
          try {
            const r = lm.detectForVideo(v, performance.now());
            const faces = r.faceLandmarks ?? [];
            const mats = r.facialTransformationMatrixes ?? [];
            detectedCount = faces.length;
            let bestIdx = 0;
            if (faces.length === 1) {
              lms = faces[0];
              bestIdx = 0;
            } else if (faces.length > 1) {
              // 바운딩 박스 면적 가장 큰 얼굴 = 가장 가까운 사람
              let bestArea = -1;
              for (let i = 0; i < faces.length; i++) {
                const fl = faces[i];
                let minX = 1,
                  maxX = 0,
                  minY = 1,
                  maxY = 0;
                for (const p of fl) {
                  if (p.x < minX) minX = p.x;
                  if (p.x > maxX) maxX = p.x;
                  if (p.y < minY) minY = p.y;
                  if (p.y > maxY) maxY = p.y;
                }
                const area = (maxX - minX) * (maxY - minY);
                if (area > bestArea) {
                  bestArea = area;
                  bestIdx = i;
                }
              }
              lms = faces[bestIdx];
            }
            if (lms && mats[bestIdx]?.data && mats[bestIdx].data.length >= 16) {
              faceMatrix = mats[bestIdx];
            }
          } catch {
            /* ignore frame */
          }
        }

        // ── 랜드마크 EMA 스무딩 + 일시적 미감지 히스테리시스 ─────
        // 한 프레임 놓쳐도 마지막 스무딩 값을 그대로 써서 "거울 봐주세요" 가 깜빡이지 않게
        const SMOOTH_ALPHA = 0.45; // 0=정지, 1=원본 (높을수록 반응 빠르고 더 떨림)
        const MISS_GRACE_FRAMES = 12; // ~0.4초 (30fps 기준) 동안 못 잡아도 얼굴 유지
        if (lms) {
          missCountRef.current = 0;
          faceCountRef.current = detectedCount;
          if (faceMatrix) lastMatrixRef.current = faceMatrix.data;
          const prev = smoothLmsRef.current;
          if (prev && prev.length === lms.length) {
            for (let i = 0; i < lms.length; i++) {
              prev[i].x = prev[i].x * (1 - SMOOTH_ALPHA) + lms[i].x * SMOOTH_ALPHA;
              prev[i].y = prev[i].y * (1 - SMOOTH_ALPHA) + lms[i].y * SMOOTH_ALPHA;
            }
          } else {
            smoothLmsRef.current = lms.map((p) => ({ x: p.x, y: p.y }));
          }
          lms = smoothLmsRef.current!;
        } else if (smoothLmsRef.current && missCountRef.current < MISS_GRACE_FRAMES) {
          missCountRef.current++;
          lms = smoothLmsRef.current; // 잠깐 놓친 프레임은 직전 값 재사용 (faceCount/matrix 도 유지)
        } else {
          missCountRef.current++;
          smoothLmsRef.current = null;
          faceCountRef.current = 0;
          lastMatrixRef.current = null;
        }
        hasFaceRef.current = !!lms;

        // ── 얼굴 측정값/head pose 계산 + 부모로 전달 ──────────────
        if (lms) {
          const get = (i: number) => lms![i];
          const nose = get(1);
          const eyeL = get(33); // 영상 좌측(=사용자 본인 우측) 눈 바깥
          const eyeR = get(263);
          const top = get(10);
          const chin = get(152);
          const earL = get(234);
          const earR = get(454);
          const mouthL = get(61);
          const mouthR = get(291);
          const browMid = get(168) || top;
          if (
            nose && eyeL && eyeR && top && chin && earL && earR && mouthL && mouthR
          ) {
            const vw = v.videoWidth;
            const vh = v.videoHeight;
            const dist = (
              a: { x: number; y: number },
              b: { x: number; y: number },
            ) => Math.hypot((a.x - b.x) * vw, (a.y - b.y) * vh);

            const eyeDistance = dist(eyeL, eyeR);
            const noseLength = dist(browMid, nose);
            const mouthWidth = dist(mouthL, mouthR);
            const faceWidth = dist(earL, earR);
            const faceHeight = dist(top, chin);
            const foreheadHeight = dist(top, browMid);

            const dL = dist(nose, eyeL);
            const dR = dist(nose, eyeR);
            const symmetry = 1 - Math.abs(dL - dR) / Math.max(dL + dR, 1);

            // head pose — 가능하면 3D 변환행렬에서 실제 각도(라디안), 아니면 2D 폴백
            let yaw: number;
            let pitch: number;
            const mat = lastMatrixRef.current;
            if (mat && mat.length >= 16) {
              // 컬럼-메이저 4x4: m[col*4 + row]
              // Rotation 3x3 의 (0,2),(1,2),(2,2) 로부터 YXZ 오일러 추출
              const r02 = mat[8]; // row 0, col 2
              const r12 = mat[9]; // row 1, col 2
              const r22 = mat[10]; // row 2, col 2
              const r10 = mat[1]; // row 1, col 0
              const r11 = mat[5]; // row 1, col 1
              // pitch: 위(+) / 아래(-) 로 보내기 위해 부호 조정 — 기존 코드는 위 응시 = pitch < 0
              pitch = Math.atan2(-r12, Math.sqrt(r02 * r02 + r22 * r22));
              // yaw: 사용자 본인 왼쪽 응시 = +
              yaw = Math.atan2(r02, r22);
              // roll 은 현재 안 씀: Math.atan2(r10, r11)
              void r10;
              void r11;
            } else {
              // 폴백: 2D 정규화
              const midX = (earL.x + earR.x) / 2;
              const fwN = Math.abs(earR.x - earL.x) || 1e-6;
              yaw = (nose.x - midX) / fwN;
              const midY = (top.y + chin.y) / 2;
              const fhN = Math.abs(chin.y - top.y) || 1e-6;
              pitch = (nose.y - midY) / fhN;
            }

            const a = 0.25;
            smoothYawRef.current = smoothYawRef.current * (1 - a) + yaw * a;
            smoothPitchRef.current = smoothPitchRef.current * (1 - a) + pitch * a;

            // 디버그: 머리 각도 sanity 체크용 (개발 시 ~1초당 1회 콘솔 출력)
            if (Math.random() < 0.02) {
              console.log(
                "[head] yaw=",
                ((smoothYawRef.current * 180) / Math.PI).toFixed(1) + "°",
                " pitch=",
                ((smoothPitchRef.current * 180) / Math.PI).toFixed(1) + "°",
                mat ? "(3d)" : "(2d-fallback)",
              );
            }

            onMetricsRef.current?.({
              eyeDistance,
              foreheadHeight,
              noseLength,
              mouthWidth,
              faceWidth,
              faceHeight,
              symmetry,
              yaw,
              pitch,
              smoothYaw: smoothYawRef.current,
              smoothPitch: smoothPitchRef.current,
              faceCount: faceCountRef.current,
            });
          }
        } else {
          // 얼굴 없으면 EMA 점진 감쇠
          smoothYawRef.current *= 0.9;
          smoothPitchRef.current *= 0.9;
          onMetricsRef.current?.(null);
        }

        const toPx = (p: { x: number; y: number }) => ({
          x: p.x * v.videoWidth * map.scale + map.ox,
          y: p.y * v.videoHeight * map.scale + map.oy,
        });

        const scanning = phaseRef.current === "scanning";

        // 메시 그리기
        if (lms) {
          ctx.globalCompositeOperation = "lighter";
          // 테셀레이션 — 옅은 시안 그물
          const conns = connectorsRef.current;
          if (conns) {
            ctx.strokeStyle = scanning ? "rgba(95,251,241,0.10)" : "rgba(95,251,241,0.06)";
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            for (let i = 0; i < conns.length; i++) {
              const a = lms[conns[i].start];
              const b = lms[conns[i].end];
              if (!a || !b) continue;
              const pa = toPx(a);
              const pb = toPx(b);
              ctx.moveTo(pa.x, pa.y);
              ctx.lineTo(pb.x, pb.y);
            }
            ctx.stroke();
          }
          // 얼굴 윤곽 — 밝은 시안 + 글로우
          const oval = ovalRef.current;
          if (oval) {
            ctx.save();
            ctx.shadowColor = "#2bd6ff";
            ctx.shadowBlur = scanning ? 14 : 8;
            ctx.strokeStyle = scanning ? "rgba(150,255,250,0.55)" : "rgba(120,240,255,0.4)";
            ctx.lineWidth = scanning ? 1.6 : 1.2;
            ctx.beginPath();
            for (let i = 0; i < oval.length; i++) {
              const a = lms[oval[i].start];
              const b = lms[oval[i].end];
              if (!a || !b) continue;
              const pa = toPx(a);
              const pb = toPx(b);
              ctx.moveTo(pa.x, pa.y);
              ctx.lineTo(pb.x, pb.y);
            }
            ctx.stroke();
            ctx.restore();
          }
          // 얼굴 부위 라벨 — 스캔 중에만, 가짜 분석 수치 같이
          if (scanning) {
            // MediaPipe FaceLandmarker 478 점 기준 주요 부위 인덱스
            const annotations: {
              idx: number;
              name: string;
              side: "left" | "right";
              dy: number;
              metric: string;
            }[] = [
              { idx: 10, name: "이마", side: "right", dy: -40, metric: "곡률 0.71" },
              { idx: 1, name: "코", side: "left", dy: 0, metric: "직선도 0.83" },
              { idx: 152, name: "턱", side: "right", dy: 30, metric: "각도 78°" },
            ];
            ctx.save();
            ctx.globalCompositeOperation = "source-over";
            for (const a of annotations) {
              const p = lms[a.idx];
              if (!p) continue;
              const lm = toPx(p);
              const dispLmX = W - lm.x; // CSS-mirror 보정: 디스플레이상 랜드마크 x
              const offset = a.side === "right" ? 170 : -170;
              const dispLabelX = dispLmX + offset;
              const dispLabelY = lm.y + a.dy;
              const lineEndX = W - dispLabelX; // 캔버스 좌표(라인은 그대로 그리면 CSS-mirror로 맞음)
              // 리더 라인
              ctx.strokeStyle = "rgba(95,251,241,0.7)";
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(lm.x, lm.y);
              ctx.lineTo(lineEndX, dispLabelY);
              ctx.stroke();
              // 랜드마크 점
              ctx.fillStyle = "rgba(150,255,250,0.95)";
              ctx.beginPath();
              ctx.arc(lm.x, lm.y, 3, 0, Math.PI * 2);
              ctx.fill();
              // 텍스트: 화면 mirror 를 다시 뒤집어서 정상 방향으로
              ctx.save();
              ctx.translate(W, 0);
              ctx.scale(-1, 1);
              ctx.textBaseline = "middle";
              ctx.textAlign = a.side === "right" ? "left" : "right";
              ctx.shadowColor = "rgba(95,251,241,0.9)";
              ctx.shadowBlur = 5;
              ctx.font =
                "600 14px 'Noto Serif KR', 'Apple SD Gothic Neo', sans-serif";
              ctx.fillStyle = "rgba(220,255,253,0.98)";
              ctx.fillText(a.name, dispLabelX, dispLabelY - 8);
              ctx.font =
                "400 11px 'Noto Serif KR', 'Apple SD Gothic Neo', sans-serif";
              ctx.fillStyle = "rgba(160,230,235,0.85)";
              ctx.fillText(a.metric, dispLabelX, dispLabelY + 8);
              ctx.restore();
            }
            ctx.restore();
          }
          // 파티클 방출 (스캔 중엔 많이)
          const emitCount = scanning ? 2 : 1;
          for (let k = 0; k < emitCount; k++) {
            const idx = (Math.random() * lms.length) | 0;
            const p = toPx(lms[idx]);
            particlesRef.current.push({
              x: p.x,
              y: p.y,
              vx: (Math.random() - 0.5) * (scanning ? 2.4 : 1.2),
              vy: (Math.random() - 0.5) * (scanning ? 2.4 : 1.2) - 0.4,
              life: 1,
              hue: 170 + Math.random() * 80,
              size: 1.5 + Math.random() * 2.5,
            });
          }
        }

        // 파티클 업데이트/그리기
        const ps = particlesRef.current;
        ctx.globalCompositeOperation = "lighter";
        for (let i = ps.length - 1; i >= 0; i--) {
          const p = ps[i];
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.02;
          p.life -= 0.018;
          if (p.life <= 0) {
            ps.splice(i, 1);
            continue;
          }
          ctx.fillStyle = `hsla(${p.hue}, 100%, 70%, ${p.life})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
          ctx.fill();
        }
        if (ps.length > 1200) ps.splice(0, ps.length - 1200);

        // 스캔 라인 (스캔 중 + degraded 모드에서도)
        if (scanning) {
          const t = (performance.now() % 2400) / 2400;
          const y = -20 + t * (H + 40);
          const grad = ctx.createLinearGradient(0, y - 30, 0, y + 30);
          grad.addColorStop(0, "rgba(95,251,241,0)");
          grad.addColorStop(0.5, "rgba(95,251,241,0.55)");
          grad.addColorStop(1, "rgba(95,251,241,0)");
          ctx.fillStyle = grad;
          ctx.fillRect(0, y - 30, W, 60);
          ctx.fillStyle = "rgba(180,255,250,0.95)";
          ctx.fillRect(0, y - 1.5, W, 3);
        }
        ctx.globalCompositeOperation = "source-over";
      };
      tick();

      // cleanup
      return () => {
        ro.disconnect();
      };
    }

    const cleanupP = start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      if (cleanupP instanceof Promise) cleanupP.then((fn) => typeof fn === "function" && fn());
      const lm = landmarkerRef.current as { close?: () => void } | null;
      lm?.close?.();
      landmarkerRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`overflow-hidden bg-black ${className ?? ""}`}>
      <video
        ref={videoRef}
        playsInline
        muted
        className="absolute inset-0 h-full w-full object-cover"
        style={{ transform: "scaleX(-1)" }}
      />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        style={{ transform: "scaleX(-1)" }}
      />
      {/* degraded 모드 안내(개발/디버그용, 작게) */}
      {status === "degraded" && (
        <div className="absolute bottom-2 left-2 rounded bg-black/50 px-2 py-1 text-xs text-amber-300">
          ※ 얼굴 메시 비활성 (MediaPipe 자산 미설치) — 사진 분석은 정상 동작
        </div>
      )}
    </div>
  );
});

export default MagicMirror;
