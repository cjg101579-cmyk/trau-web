'use client';

import { useEffect } from 'react';

/** 프로덕션에서만 서비스 워커를 등록해 PWA(홈 화면 추가·오프라인 껍데기)를 켭니다. */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // 등록 실패해도 앱 동작에는 영향 없음
      });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });

    return () => window.removeEventListener('load', register);
  }, []);

  return null;
}
