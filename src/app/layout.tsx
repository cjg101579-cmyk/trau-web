import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import AuthProvider from '@/components/AuthProvider';
import CouponsProvider from '@/components/CouponsProvider';
import FavoritesProvider from '@/components/FavoritesProvider';
import NavTracker from '@/components/NavTracker';
import PwaRegister from '@/components/PwaRegister';
import VendorChangesProvider from '@/components/VendorChangesProvider';
import { getSiteUrl } from '@/lib/env';
import './globals.css';

const siteUrl = getSiteUrl();
/** 모든 페이지 제목·링크 미리보기 제목 — 어떤 링크를 공유해도 이 이름 하나로만 표시합니다. */
const siteName = 'All That Planner · 올 댓 플래너';
const siteTitle = siteName;
/** 모든 페이지 링크 미리보기 설명 — 브랜드 문구 하나로 고정합니다. */
const defaultDescription = '결혼 준비, 어디가 좋을지 어디가 좋은지';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteTitle,
  description: defaultDescription,
  applicationName: siteName,
  authors: [{ name: 'All That Planner' }],
  creator: 'All That Planner',
  icons: {
    // 브라우저 탭 파비콘은 글자 없는 커플 마크 그대로 유지합니다.
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/logo-mark.png', type: 'image/png' },
    ],
    // 홈 화면에 추가(iOS·iPadOS) 아이콘 — 사용자 제공 정사각 아이콘(2026-12-26), 캐시 무효화용 ?v=2
    apple: [{ url: '/icons/apple-touch-icon.png?v=2', sizes: '180x180', type: 'image/png' }],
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
    title: siteTitle,
    description: defaultDescription,
    images: [
      {
        url: '/og/og-cover.png',
        width: 1200,
        height: 630,
        alt: siteName,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteTitle,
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
        {/* 매니페스트는 동적 홈 화면에서도 head 안에 확실히 들어가도록 직접 연결합니다 (메타데이터 스트리밍 시 body 로 밀리는 문제 방지) */}
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        {/* 네이버 지도 SDK·스타일·타일 호스트를 미리 연결해 첫 지도 표시를 빠르게 합니다 */}
        <link rel="preconnect" href="https://oapi.map.naver.com" crossOrigin="anonymous" />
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
          <FavoritesProvider>
            <CouponsProvider>
              <VendorChangesProvider>
                <NavTracker />
                {children}
              </VendorChangesProvider>
            </CouponsProvider>
          </FavoritesProvider>
        </AuthProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
