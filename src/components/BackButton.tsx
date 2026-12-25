'use client';

import { useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { IconArrowLeft } from './icons';

interface BackButtonProps {
  /** 뒤로 갈 기록이 없을 때 안전하게 이동할 경로 (기본: 지도 첫 화면) */
  fallbackHref?: string;
  className?: string;
}

/**
 * 하위 페이지 상단 왼쪽의 공용 `← 뒤로가기` 버튼.
 *
 * - 같은 사이트에서 넘어왔거나(document.referrer 가 같은 origin) 방문 기록이 있으면 router.back()
 * - 그렇지 않으면(외부 링크·첫 진입·새 탭) fallbackHref(기본 '/')로 이동해 빈 화면을 막습니다.
 * - 터치 영역은 최소 40px 높이를 확보하고, 스티키 헤더 아래 콘텐츠 맨 위에 놓습니다.
 * - 진입 시 이전 화면의 스크롤 위치가 남아 상단이 헤더에 가려지는 일이 없도록
 *   해시 이동이 없으면 맨 위로 맞춥니다.
 */
export default function BackButton({ fallbackHref = '/', className = '' }: BackButtonProps) {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash) return;
    if (window.scrollY > 0) window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  const handleBack = useCallback(() => {
    let sameOriginReferrer = false;
    try {
      if (document.referrer) {
        sameOriginReferrer = new URL(document.referrer).origin === window.location.origin;
      }
    } catch {
      sameOriginReferrer = false;
    }

    if (sameOriginReferrer || window.history.length > 1) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  }, [router, fallbackHref]);

  return (
    <button
      type="button"
      onClick={handleBack}
      data-testid="back-button"
      aria-label="이전 화면으로 돌아가기"
      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line-strong bg-white/80 px-4 text-[13px] font-semibold text-ink transition hover:border-brass/60 hover:bg-white hover:text-brass-ink active:scale-[0.98] ${className}`}
    >
      <IconArrowLeft className="h-4 w-4 shrink-0" />
      뒤로가기
    </button>
  );
}
