'use client';

import { useEffect } from 'react';
import { installNavStackTracker } from '@/lib/nav';

/**
 * 사이트 전체의 이동 기록(atp:nav-stack)을 남기는 보이지 않는 컴포넌트.
 * 루트 레이아웃에 두어 모든 페이지의 `← 이전` 버튼이 직전 화면을 알 수 있게 합니다.
 */
export default function NavTracker() {
  useEffect(() => {
    installNavStackTracker();
  }, []);
  return null;
}
