import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import PwaRegister from '@/components/PwaRegister';
import './globals.css';

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const siteName = 'Trau · 트라우';
const defaultTitle = 'Trau · 트라우 — 전국 맞춤정장 지도';
const defaultDescription =
  '네이버지도 기준 전국 맞춤정장 497곳을 지역·이름·현재 위치로 찾아보는 웨딩 지도. 매장 주소, 전화번호, 영업 안내와 네이버지도 링크를 한눈에.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: defaultTitle,
    template: '%s · Trau',
  },
  description: defaultDescription,
  applicationName: 'Trau',
  authors: [{ name: 'Trau' }],
  creator: 'Trau',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: '트라우',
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
        alt: 'Trau · 트라우 — 전국 맞춤정장 지도',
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
  themeColor: '#F7F4EE',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        {/* 한글 본문: Pretendard / 영문·제목 디스플레이: Cormorant Garamond + Noto Serif KR */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Noto+Serif+KR:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-dvh bg-ivory font-sans text-ink antialiased">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
