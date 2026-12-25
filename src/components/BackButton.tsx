'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { getPreviousUrl } from '@/lib/nav';
import { IconArrowLeft } from './icons';

interface BackButtonProps {
  /** 뒤로 갈 기록이 없을 때 안전하게 이동할 경로 (기본: 지도 첫 화면) */
  fallbackHref?: string;
  className?: string;
}

/**
 * 하위 페이지 상단 왼쪽의 공용 `← 이전` 버튼.
 *
 * - 세션 탐색 기록(atp:nav-stack)에 직전에 보던 같은 사이트 화면이 있으면
 *   브라우저 네이티브 뒤로가기(window.history.back())로 그 화면을 그대로 복원합니다.
 *   (Safari/Chrome의 BFCache·스크롤·sessionStorage 복원이 가장 안정적)
 * - 0.7초 안에 예상한 직전 화면으로 이동하지 못하면 router.push(prevUrl)로 확실히 이동합니다.
 * - 같은 사이트에서 넘어왔다는 referrer 가 있고 방문 기록이 있으면 router.back().
 * - 외부 직접 진입·새 탭이라 직전 화면이 없을 때만 fallbackHref(기본 '/')로 이동합니다.
 * - 터치 영역은 최소 40px 높이를 확보하고, 스티키 헤더 아래 콘텐츠 맨 위에 놓습니다.
 * - 진입 시 이전 화면의 스크롤 위치가 남아 상단이 헤더에 가려지는 일이 없도록
 *   해시 이동이 없으면 맨 위로 맞춥니다.
 */
export default function BackButton({ fallbackHref = '/', className = '' }: BackButtonProps) {
  const router = useRouter();
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash) return;
    if (window.scrollY > 0) window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    return () => {
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
    };
  }, []);

  const handleBack = useCallback(() => {
    if (typeof window === 'undefined') {
      router.push(fallbackHref);
      return;
    }

    const prevUrl = getPreviousUrl();
    if (prevUrl) {
      const before = `${window.location.pathname}${window.location.search}`;
      window.history.back();
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current);
      fallbackTimer.current = setTimeout(() => {
        const now = `${window.location.pathname}${window.location.search}`;
        // 브라우저 히스토리가 예상과 달랐을 때: 직전 화면이 아니면 그 화면으로 확실히 보냅니다.
        if (now === before || now !== prevUrl) {
          router.push(prevUrl);
        }
      }, 700);
      return;
    }

    let sameOriginReferrer = false;
    try {
      if (document.referrer) {
        sameOriginReferrer = new URL(document.referrer).origin === window.location.origin;
      }
    } catch {
      sameOriginReferrer = false;
    }

    if (sameOriginReferrer && window.history.length > 1) {
      window.history.back();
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
      이전
    </button>
  );
}
