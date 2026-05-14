import type { Metadata } from "next";
import { MODES } from "@/app/lib/modes";

export const metadata: Metadata = {
  title: "AI 점집 · 포스터",
};

export default function PosterPage() {
  return (
    <main className="poster-screen">
      <PrintStyle />
      <div className="poster-page">
        <Background />
        <Watermark />

        <header className="poster-header">
          <div className="poster-tag">2026 SW·AI 체험전</div>
          <div className="poster-date">
            <span className="poster-date-num">5.21</span>
            <span className="poster-date-sep">—</span>
            <span className="poster-date-num">5.22</span>
            <span className="poster-date-dow">목 · 금</span>
          </div>
        </header>

        <section className="poster-hero">
          <div className="poster-eyebrow">디지털 도사 · 얼굴 인식 운세</div>
          <h1 className="poster-title">AI 점집</h1>
          <div className="poster-subtitle">
            도사가 그대의 얼굴을 보고 운명을 읽어드립니다
          </div>
          <div className="poster-divider">
            <span className="poster-divider-dot">✦</span>
            <span className="poster-divider-dot">☯</span>
            <span className="poster-divider-dot">✦</span>
          </div>
        </section>

        <section className="poster-cards">
          {MODES.map((m) => (
            <div key={m.id} className="poster-card">
              <div className="poster-card-emoji">{m.emoji}</div>
              <div className="poster-card-title">{m.label}</div>
              <div className="poster-card-desc">{m.blurb}</div>
            </div>
          ))}
        </section>

        <section className="poster-quote">
          <span className="poster-quote-mark">「</span>
          그대의 관상에 길운이 보이는도다…
          <span className="poster-quote-mark">」</span>
        </section>

        <Stars />
      </div>
    </main>
  );
}

function Background() {
  return (
    <>
      <div className="poster-bg" />
      <div className="poster-vignette" />
    </>
  );
}

function Watermark() {
  return (
    <div className="poster-watermark" aria-hidden>
      占
    </div>
  );
}

function Stars() {
  const stars = Array.from({ length: 60 }, (_, i) => {
    const seed = (i * 9973) % 1000;
    const top = (seed * 7) % 100;
    const left = (seed * 13) % 100;
    const size = ((seed * 3) % 4) + 1;
    const op = 0.25 + ((seed % 60) / 100);
    return (
      <span
        key={i}
        className="poster-star"
        style={{
          top: `${top}%`,
          left: `${left}%`,
          width: `${size}px`,
          height: `${size}px`,
          opacity: op,
        }}
      />
    );
  });
  return <div className="poster-stars" aria-hidden>{stars}</div>;
}

function PrintStyle() {
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `
          /* ─── 전역 overflow 해제 (kiosk 모드 globals.css override) ─── */
          html, body {
            overflow: auto !important;
            height: auto !important;
          }

          /* ─── 화면 보기 ─── */
          .poster-screen {
            min-height: 100vh;
            background: #1a1620;
            background-image:
              radial-gradient(circle at 30% 20%, rgba(80, 40, 120, 0.25), transparent 50%),
              radial-gradient(circle at 70% 80%, rgba(40, 80, 120, 0.2), transparent 50%);
            padding: 40px 20px;
            display: flex;
            justify-content: center;
            overflow-y: auto;
            overflow-x: hidden;
            font-family: var(--font-body), system-ui, sans-serif;
          }

          /* A4 = 210mm × 297mm */
          .poster-page {
            position: relative;
            width: 210mm;
            height: 297mm;
            background: #050308;
            color: #f5e9c8;
            overflow: hidden;
            box-shadow: 0 30px 80px rgba(0, 0, 0, 0.7);
            border-radius: 4px;
            page-break-after: always;
          }

          .poster-bg {
            position: absolute;
            inset: 0;
            background:
              radial-gradient(ellipse at 50% 0%, rgba(120, 60, 180, 0.35), transparent 60%),
              radial-gradient(ellipse at 50% 100%, rgba(180, 120, 40, 0.25), transparent 55%),
              radial-gradient(ellipse at 0% 50%, rgba(40, 60, 120, 0.2), transparent 50%),
              linear-gradient(180deg, #0a0512 0%, #050308 50%, #0a0608 100%);
          }
          .poster-vignette {
            position: absolute;
            inset: 0;
            background:
              radial-gradient(ellipse at center, transparent 30%, rgba(0,0,0,0.4) 90%);
            pointer-events: none;
          }
          .poster-stars {
            position: absolute;
            inset: 0;
            pointer-events: none;
          }
          .poster-star {
            position: absolute;
            background: #fce8a8;
            border-radius: 50%;
            box-shadow: 0 0 4px rgba(252, 232, 168, 0.6);
          }
          .poster-watermark {
            position: absolute;
            top: 48%;
            left: 50%;
            transform: translate(-50%, -50%);
            font-family: var(--font-serif), serif;
            font-weight: 700;
            font-size: 480pt;
            color: rgba(252, 211, 77, 0.04);
            line-height: 1;
            pointer-events: none;
            user-select: none;
          }

          /* ─── Header ─── */
          .poster-header {
            position: relative;
            padding: 14mm 16mm 0 16mm;
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
          }
          .poster-tag {
            display: inline-block;
            padding: 4px 12px;
            border: 1px solid rgba(252, 211, 77, 0.5);
            border-radius: 999px;
            color: #fcd34d;
            font-size: 10pt;
            letter-spacing: 0.2em;
            font-weight: 600;
          }
          .poster-date {
            text-align: right;
            color: #fde68a;
            font-family: var(--font-serif), serif;
            line-height: 1;
          }
          .poster-date-num {
            font-size: 32pt;
            font-weight: 700;
            letter-spacing: -0.02em;
          }
          .poster-date-sep {
            font-size: 24pt;
            margin: 0 6px;
            color: rgba(252, 211, 77, 0.7);
          }
          .poster-date-dow {
            display: block;
            font-family: var(--font-body), sans-serif;
            font-size: 10pt;
            letter-spacing: 0.3em;
            color: #fde68a;
            opacity: 0.7;
            margin-top: 6px;
          }

          /* ─── Hero ─── */
          .poster-hero {
            position: relative;
            text-align: center;
            padding: 18mm 16mm 8mm 16mm;
          }
          .poster-eyebrow {
            font-size: 10pt;
            letter-spacing: 0.35em;
            color: #5ffbf1;
            text-shadow: 0 0 8px rgba(95, 251, 241, 0.5);
            margin-bottom: 6mm;
          }
          .poster-title {
            font-family: var(--font-brush), serif;
            font-size: 180pt;
            line-height: 0.95;
            margin: 0;
            background: linear-gradient(180deg, #fef3c7 0%, #fcd34d 40%, #b45309 90%);
            -webkit-background-clip: text;
            background-clip: text;
            color: transparent;
            text-shadow: 0 0 60px rgba(252, 211, 77, 0.25);
            letter-spacing: -0.02em;
          }
          .poster-subtitle {
            margin-top: 4mm;
            font-size: 14pt;
            color: #fde68a;
            letter-spacing: 0.05em;
            font-family: var(--font-serif), serif;
          }
          .poster-divider {
            margin-top: 6mm;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 14px;
            color: #fcd34d;
            font-size: 14pt;
          }
          .poster-divider-dot { opacity: 0.85; }
          .poster-divider::before,
          .poster-divider::after {
            content: "";
            width: 40mm;
            height: 1px;
            background: linear-gradient(90deg, transparent, rgba(252, 211, 77, 0.6), transparent);
          }

          /* ─── Cards ─── */
          .poster-cards {
            position: relative;
            padding: 4mm 12mm;
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 5mm;
          }
          .poster-card {
            background:
              linear-gradient(180deg, rgba(252, 211, 77, 0.08), rgba(252, 211, 77, 0.02));
            border: 1px solid rgba(252, 211, 77, 0.3);
            border-radius: 6px;
            padding: 8mm 4mm;
            text-align: center;
            backdrop-filter: blur(2px);
          }
          .poster-card-emoji {
            font-size: 36pt;
            line-height: 1;
            margin-bottom: 4mm;
            filter: drop-shadow(0 0 12px rgba(252, 211, 77, 0.4));
          }
          .poster-card-title {
            font-family: var(--font-serif), serif;
            font-size: 13pt;
            font-weight: 700;
            color: #fef3c7;
            margin-bottom: 3mm;
            letter-spacing: 0;
            word-break: keep-all;
            line-height: 1.3;
          }
          .poster-card-desc {
            font-size: 9pt;
            color: rgba(253, 230, 138, 0.75);
            line-height: 1.5;
            word-break: keep-all;
          }

          /* ─── Quote ─── */
          .poster-quote {
            position: relative;
            text-align: center;
            margin: 10mm 16mm 6mm 16mm;
            font-family: var(--font-brush), serif;
            font-size: 28pt;
            color: #fef3c7;
            line-height: 1.2;
            opacity: 0.95;
          }
          .poster-quote-mark {
            color: #fcd34d;
            opacity: 0.7;
            font-size: 22pt;
            margin: 0 4px;
          }

          /* ─── Print ─── */
          @page {
            size: A4 portrait;
            margin: 0;
          }
          @media print {
            html, body {
              margin: 0;
              padding: 0;
              background: white;
              overflow: visible !important;
            }
            .poster-screen {
              padding: 0;
              background: none;
              min-height: auto;
            }
            .poster-page {
              box-shadow: none;
              border-radius: 0;
              width: 210mm;
              height: 297mm;
            }
          }
        `,
      }}
    />
  );
}
