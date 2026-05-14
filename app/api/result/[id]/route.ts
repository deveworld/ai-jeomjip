import { NextRequest, NextResponse } from "next/server";
import { getResult } from "@/app/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stored = getResult(id);
  if (!stored) return NextResponse.json({ error: "결과를 찾을 수 없습니다 (만료되었을 수 있어요)." }, { status: 404 });
  return NextResponse.json({ result: stored.result, imageDataUrl: stored.imageDataUrl ?? null });
}
