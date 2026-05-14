import { getResult } from "@/app/lib/store";
import ShareView from "./ShareView";

export const dynamic = "force-dynamic";

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const stored = getResult(id);

  if (!stored) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0e0a06] px-6 text-center text-amber-100">
        <div className="text-5xl">🌫️</div>
        <p className="font-[family-name:var(--font-serif)] text-xl">
          이 두루마리는 바람에 날아갔어요.
        </p>
        <p className="text-sm text-amber-100/50">
          (체험전 부스에서 만든 결과는 잠시 후 사라집니다)
        </p>
      </div>
    );
  }

  return <ShareView result={stored.result} imageDataUrl={stored.imageDataUrl ?? null} />;
}
