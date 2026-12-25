import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import AuthProvider from '@/components/AuthProvider';
import NavTracker from '@/components/NavTracker';
import PwaRegister from '@/components/PwaRegister';
import { getSiteUrl } from '@/lib/env';
import './globals.css';

const siteUrl = getSiteUrl();
const siteName = 'All That Planner · 올 댓 플래너';
/** 모든 페이지 브라우저 탭 제목 — 하위 페이지도 이 제목 하나로 고정합니다. */
const siteTitle = 'All That Planner · 올 댓 플래너';
const defaultTitle = 'All That Planner · 올 댓 플래너 — 전국 맞춤정장·한복·촬영 스튜디오·헤어, 메이크업 웨딩 지도';
const defaultDescription =
  '네이버지도 기준 전국 맞춤정장·한복·촬영 스튜디오·헤어, 메이크업 1,683곳(맞춤정장 496곳 · 한복 121곳 · 촬영 스튜디오 648곳 · 헤어, 메이크업 418곳)을 지역·이름·현재 위치로 찾아보는 웨딩 지도. 매장 주소와 전화번호를 한눈에.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: defaultDescription,
  applicationName: 'All That Planner',
  authors: [{ name: 'All That Planner' }],
  creator: 'All That Planner',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/logo-mark.png', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: '올 댓 플래너',
    statusBarStyle: 'default',
  },
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
  openGraph: {
    type: 'website',
    siteName,
    locale: 'ko_KR',
    url: siteUrl,
    title: defaultTitle,
    description: defaultDescription,
    images: [
      {
        url: '/og/og-cover.png',
        width: 1200,
        height: 630,
        alt: 'All That Planner · 올 댓 플래너 — 전국 맞춤정장·한복·촬영 스튜디오·헤어, 메이크업 웨딩 지도',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: defaultTitle,
    description: defaultDescription,
    images: ['/og/og-cover.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true },
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
  themeColor: '#FCEFC5',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        {/* 네이버 지도 SDK·스타일·타일 호스트를 미리 연결해 첫 지도 표시를 빠르게 합니다 */}
        <link rel="preconnect" href="https://oapi.map.naver.com" />
        <link rel="preconnect" href="https://nrbe.pstatic.net" />
        <link rel="preconnect" href="https://ssl.pstatic.net" />
        <link rel="dns-prefetch" href="https://oapi.map.naver.com" />
        <link rel="dns-prefetch" href="https://nrbe.pstatic.net" />
        <link rel="dns-prefetch" href="https://nrbe.map.naver.net" />
        <link rel="dns-prefetch" href="https://map.pstatic.net" />
        <link rel="dns-prefetch" href="https://ssl.pstatic.net" />
        <link rel="dns-prefetch" href="https://kr-col-ext.nelo.navercorp.com" />
        {/* 전 페이지 웹폰트: Pretendard Variable (본문·제목 모두 Pretendard 하나로 통일) */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-dvh bg-ivory font-sans text-ink antialiased">
        <AuthProvider>
          <NavTracker />
          {children}
        </AuthProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
