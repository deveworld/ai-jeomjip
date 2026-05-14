// 결과 임시 저장소 — 부스용. 서버 재시작하면 사라짐(체험전 하루 운영엔 충분).
import type { FortuneResult } from "./modes";

interface StoredResult {
  result: FortuneResult;
  imageDataUrl?: string; // 캡처 사진(이펙트 합성본). 공유 페이지에서 보여줌.
  createdAt: number;
}

// dev 모드 HMR에도 살아남도록 globalThis에 보관
const g = globalThis as unknown as { __fortuneStore?: Map<string, StoredResult> };
const store: Map<string, StoredResult> = g.__fortuneStore ?? new Map();
g.__fortuneStore = store;

const TTL_MS = 1000 * 60 * 60 * 6; // 6시간

function gc() {
  const now = Date.now();
  for (const [k, v] of store) if (now - v.createdAt > TTL_MS) store.delete(k);
  // 너무 커지면 오래된 것부터 정리
  if (store.size > 5000) {
    const sorted = [...store.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt);
    for (let i = 0; i < 1000; i++) store.delete(sorted[i][0]);
  }
}

export function makeId(): string {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}

export function putResult(id: string, result: FortuneResult, imageDataUrl?: string) {
  gc();
  store.set(id, { result, imageDataUrl, createdAt: Date.now() });
}

export function getResult(id: string): StoredResult | undefined {
  return store.get(id);
}
