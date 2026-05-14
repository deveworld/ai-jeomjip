import { NextRequest, NextResponse } from "next/server";
import { getMode, zodiacOf, type BirthInput } from "@/app/lib/modes";
import {
  readFortune,
  type FortuneContext,
  type FaceFeatures,
} from "@/app/lib/gemini";
import { makeId, putResult } from "@/app/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function todayKST(): string {
  // Asia/Seoul 기준 YYYY-MM-DD
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date());
}

function parseBirth(raw: unknown): BirthInput | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const year = Number(b.year);
  const month = Number(b.month);
  const day = Number(b.day);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  let hour: number | null | undefined = undefined;
  if (b.hour === null) hour = null;
  else if (typeof b.hour === "number" && Number.isInteger(b.hour) && b.hour >= 0 && b.hour <= 23) {
    hour = b.hour;
  }
  return { year, month, day, hour };
}

function parseFaceFeatures(raw: unknown): FaceFeatures | null {
  if (!raw || typeof raw !== "object") return null;
  const f = raw as Record<string, unknown>;
  const keys: (keyof FaceFeatures)[] = [
    "faceRatio",
    "foreheadRatio",
    "mouthRatio",
    "noseRatio",
    "eyeRatio",
    "symmetry",
  ];
  const out = {} as FaceFeatures;
  for (const k of keys) {
    const v = Number(f[k]);
    if (!Number.isFinite(v) || v <= 0 || v > 5) return null;
    out[k] = v;
  }
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      image?: string;
      mode?: string;
      effectImage?: string;
      birth?: unknown;
      face?: unknown;
    };
    const mode = getMode(body.mode ?? "");
    if (!mode) return NextResponse.json({ error: "알 수 없는 모드입니다." }, { status: 400 });
    if (!body.image || !body.image.startsWith("data:image/")) {
      return NextResponse.json({ error: "사진이 없습니다." }, { status: 400 });
    }

    // 생년월일 필수 모드 검증
    const ctx: FortuneContext = { today: todayKST() };
    if (mode.needsBirthDate) {
      const birth = parseBirth(body.birth);
      if (!birth) {
        return NextResponse.json({ error: "생년월일이 필요합니다." }, { status: 400 });
      }
      if (!mode.needsBirthHour) birth.hour = undefined;
      ctx.birth = birth;
      ctx.zodiac = zodiacOf(birth.month, birth.day);
    }
    const face = parseFaceFeatures(body.face);
    if (face) ctx.face = face;

    const result = await readFortune(body.image, mode, ctx);
    const id = makeId();
    putResult(id, result, body.effectImage || body.image);

    return NextResponse.json({ id, result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "알 수 없는 오류";
    console.error("[/api/fortune]", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
