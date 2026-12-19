import type { Metadata, Viewport } from "next";
import "./globals.css";

const DESCRIPTION = "솔로인 이유를 말하면, 같은 이유를 가진 솔로들의 섬으로 보내 드려요. 북극의 섬에서 지금 접속한 솔로들과 이야기해요.";

export const metadata: Metadata = {
  metadataBase: new URL("https://solo-islands.vercel.app"),
  title: "크리스마스 솔로 제도",
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "크리스마스 솔로 제도",
    title: "크리스마스 솔로 제도 🎄",
    description: "올해도 솔로인 이유, 북극의 어느 섬일까?",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "섬지기 노엘과 크리스마스 솔로 제도" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "크리스마스 솔로 제도 🎄",
    description: "올해도 솔로인 이유, 북극의 어느 섬일까?",
    images: ["/og.jpg"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#061a3a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className="h-full antialiased">
      <head>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/galmuri/dist/galmuri.css" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="h-full">{children}</body>
    </html>
  );
}
