import {
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
} from "@google/genai";
import {
  SYSTEM_PROMPT,
  type FortuneResult,
  type ModeDef,
  type BirthInput,
  type ZodiacInfo,
} from "./modes";

let _ai: GoogleGenAI | null = null;

function client(): GoogleGenAI {
  if (_ai) return _ai;
  // 우선순위:
  // 1) Vertex Express (API key): GOOGLE_CLOUD_API_KEY
  // 2) Gemini Dev API: GEMINI_API_KEY / GOOGLE_API_KEY
  // 3) Vertex with ADC: GCP_PROJECT(+GCP_LOCATION) + ADC
  const vertexKey = process.env.GOOGLE_CLOUD_API_KEY;
  if (vertexKey) {
    _ai = new GoogleGenAI({ vertexai: true, apiKey: vertexKey });
    return _ai;
  }
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (apiKey) {
    _ai = new GoogleGenAI({ apiKey });
    return _ai;
  }
  const project = process.env.GCP_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
  const location = process.env.GCP_LOCATION || process.env.GOOGLE_CLOUD_LOCATION || "us-central1";
  if (!project) {
    throw new Error(
      "Gemini 설정 없음: .env.local 에 GOOGLE_CLOUD_API_KEY(Vertex 권장) 또는 GEMINI_API_KEY 를 넣거나, Vertex ADC 사용 시 GCP_PROJECT 와 `gcloud auth application-default login` 을 설정하세요.",
    );
  }
  _ai = new GoogleGenAI({ vertexai: true, project, location });
  return _ai;
}

const MODEL = process.env.GEMINI_MODEL || "gemini-3-flash-preview";
// 부스 응답속도 우선: LOW (지연 ~수 초). 품질 더 원하면 HIGH.
const THINKING_LEVEL: ThinkingLevel =
  (process.env.GEMINI_THINKING_LEVEL || "").toUpperCase() === "HIGH"
    ? ThinkingLevel.HIGH
    : ThinkingLevel.LOW;

// 학생 부스용 — SYSTEM_PROMPT 가 이미 톤·외모평가 금지·차별 금지를 강하게 잡고 있으므로
// safety 는 OFF (Vertex 예시와 동일). 출력 문제 생기면 BLOCK_ONLY_HIGH 로 올리세요.
const SAFETY = [
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.OFF }));

function dataUrlToInline(dataUrl: string): { mimeType: string; data: string } {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/i.exec(dataUrl.trim());
  if (!m) throw new Error("이미지 형식이 올바르지 않습니다.");
  return { mimeType: m[1], data: m[2] };
}

const OUTPUT_SPEC = `반드시 아래 JSON 형식 하나만 출력 (코드블록·다른 말 없이):
{"title": string, "subtitle": string, "lines": string[], "badge": string}`;

function coerce(raw: unknown): Omit<FortuneResult, "mode"> {
  const o = (raw ?? {}) as Record<string, unknown>;
  const title =
    typeof o.title === "string" && o.title.trim() ? o.title.trim() : "신비로운 기운이 감도는 상";
  const subtitle = typeof o.subtitle === "string" ? o.subtitle.trim() : undefined;
  let lines: string[] = Array.isArray(o.lines)
    ? o.lines
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim())
    : [];
  if (lines.length === 0)
    lines = ["도사가 잠시 졸았던 모양이오. 그래도 당신의 기운은 아주 좋소!"];
  const badge = typeof o.badge === "string" ? o.badge.trim() : undefined;
  return { title, subtitle, lines, badge };
}

export interface FaceFeatures {
  /** 얼굴 높이 / 폭 (1.0 ~ 1.5; <1.1 둥근, >1.3 긴 얼굴) */
  faceRatio: number;
  /** 이마 높이 / 얼굴 높이 (0.20 ~ 0.45) */
  foreheadRatio: number;
  /** 입너비 / 얼굴폭 (0.30 ~ 0.50) */
  mouthRatio: number;
  /** 코길이 / 얼굴 높이 (0.18 ~ 0.35) */
  noseRatio: number;
  /** 눈 사이 거리 / 얼굴폭 (0.25 ~ 0.40) */
  eyeRatio: number;
  /** 좌우 대칭 0~1 (높을수록 대칭) */
  symmetry: number;
}

export interface FortuneContext {
  birth?: BirthInput;
  zodiac?: ZodiacInfo;
  /** YYYY-MM-DD (Asia/Seoul) */
  today?: string;
  /** MediaPipe 측정값(관상 참고용) */
  face?: FaceFeatures;
}

function band(
  v: number,
  thresholds: [number, number],
  labels: [string, string, string],
): string {
  if (v < thresholds[0]) return labels[0];
  if (v > thresholds[1]) return labels[2];
  return labels[1];
}

function describeFace(f: FaceFeatures): string {
  const lines: string[] = [];
  lines.push(
    `- 얼굴 형태(높이/폭 ${f.faceRatio.toFixed(2)}): ${band(
      f.faceRatio,
      [1.12, 1.3],
      ["둥근 편(달덩이상)", "균형 잡힌 타원형", "긴 편(말상)"],
    )}`,
  );
  lines.push(
    `- 이마 비율(${f.foreheadRatio.toFixed(2)}): ${band(
      f.foreheadRatio,
      [0.28, 0.38],
      ["다소 좁은 이마", "보통 이마", "넓고 시원한 이마"],
    )}`,
  );
  lines.push(
    `- 입 크기(${f.mouthRatio.toFixed(2)}): ${band(
      f.mouthRatio,
      [0.34, 0.44],
      ["야무진 작은 입", "보통", "시원하게 큰 입"],
    )}`,
  );
  lines.push(
    `- 코 길이(${f.noseRatio.toFixed(2)}): ${band(
      f.noseRatio,
      [0.22, 0.3],
      ["짧고 귀여운 코", "균형 잡힌 코", "콧대 시원한 긴 코"],
    )}`,
  );
  lines.push(
    `- 눈 간격(${f.eyeRatio.toFixed(2)}): ${band(
      f.eyeRatio,
      [0.3, 0.36],
      ["눈이 모인 편", "보통 간격", "눈이 시원하게 멀리"],
    )}`,
  );
  lines.push(
    `- 좌우 대칭(${(f.symmetry * 100).toFixed(0)}%): ${band(
      f.symmetry,
      [0.93, 0.97],
      ["살짝 비대칭(개성적)", "균형감 있음", "매우 대칭적"],
    )}`,
  );
  return lines.join("\n");
}

function buildContextBlock(ctx?: FortuneContext): string {
  if (!ctx) return "";
  const parts: string[] = [];
  if (ctx.today) parts.push(`오늘 날짜: ${ctx.today}`);
  if (ctx.birth) {
    const { year, month, day, hour } = ctx.birth;
    const hourStr = hour == null ? "모름" : `${String(hour).padStart(2, "0")}시경`;
    parts.push(`생년월일: ${year}년 ${month}월 ${day}일 (태어난 시각: ${hourStr})`);
  }
  if (ctx.zodiac) parts.push(`별자리: ${ctx.zodiac.symbol} ${ctx.zodiac.ko} (${ctx.zodiac.en})`);

  let block = "";
  if (parts.length > 0) block += `\n\n[참고 정보]\n${parts.join("\n")}\n`;
  if (ctx.face) {
    block += `\n[관상 측정값 — 사진과 함께 자연스레 반영]\n${describeFace(
      ctx.face,
    )}\n`;
  }
  return block;
}

export async function readFortune(
  imageDataUrl: string,
  mode: ModeDef,
  ctx?: FortuneContext,
): Promise<FortuneResult> {
  const img = dataUrlToInline(imageDataUrl);
  const prompt = `${mode.task}${buildContextBlock(ctx)}\n\n${OUTPUT_SPEC}`;

  const resp = await client().models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [{ inlineData: img }, { text: prompt }],
      },
    ],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 1.0,
      topP: 0.95,
      maxOutputTokens: 4096,
      responseMimeType: "application/json",
      safetySettings: SAFETY,
      thinkingConfig: { thinkingLevel: THINKING_LEVEL },
    },
  });

  const text = resp.text ?? "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    parsed = m ? JSON.parse(m[0]) : {};
  }
  return { mode: mode.id, ...coerce(parsed) };
}
