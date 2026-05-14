import type { Metadata } from "next";
import { Noto_Serif_KR, Nanum_Brush_Script, Gowun_Dodum } from "next/font/google";
import "./globals.css";

const serif = Noto_Serif_KR({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: ["400", "700"],
});

const brush = Nanum_Brush_Script({
  variable: "--font-brush",
  subsets: ["latin"],
  weight: "400",
});

const body = Gowun_Dodum({
  variable: "--font-body",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "AI 점집 · 디지털 도사",
  description: "디지털 도사가 봐주는 관상 · 전생 · 운세. SW·AI 체험전 부스.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="ko"
      className={`${serif.variable} ${brush.variable} ${body.variable} h-full`}
    >
      <body className="min-h-full bg-black">{children}</body>
    </html>
  );
}
