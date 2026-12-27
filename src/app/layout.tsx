import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "정정 공시 비교",
  description: "원공시와 정정본의 기준을 먼저 대조하고, 같을 때만 차액을 계산합니다.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
