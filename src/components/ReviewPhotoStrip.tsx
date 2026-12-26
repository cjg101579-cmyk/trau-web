'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconClose } from './icons';

interface ReviewPhotoStripProps {
  /** 리뷰 사진 공개 URL (최대 3장) */
  urls: string[];
  /** card = 고객 리뷰 카드(큰 썸네일), admin = 관리자 목록(작은 썸네일) */
  variant?: 'card' | 'admin';
  className?: string;
  /** data-testid 접두어 — ${prefix}-strip · ${prefix}-thumb */
  testIdPrefix?: string;
}

const MAX_THUMBS = 3;

function validPhotoUrls(urls: string[]): string[] {
  if (!Array.isArray(urls)) return [];
  const result: string[] = [];
  for (const item of urls) {
    if (typeof item !== 'string') continue;
    const url = item.trim();
    if (!/^https?:\/\//i.test(url)) continue;
    if (!result.includes(url)) result.push(url);
    if (result.length >= MAX_THUMBS) break;
  }
  return result;
}

/**
 * 리뷰 사진 썸네일 줄 + 전체 화면 라이트박스.
 * - 썸네일을 누르면 전체 화면 라이트박스가 열립니다.
 * - 닫기: × 버튼 · 바깥(어두운 배경) 클릭 · Escape
 * - 사진이 2장 이상이면 이전/다음 화살표(← → 키 포함)와 `1 / 3` 순번 표시
 */
export default function ReviewPhotoStrip({
  urls,
  variant = 'card',
  className = '',
  testIdPrefix = 'review-photo',
}: ReviewPhotoStripProps) {
  const photos = validPhotoUrls(urls);
  const photoCount = photos.length;
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const isOpen = openIndex !== null && openIndex >= 0 && openIndex < photoCount;

  const close = useCallback(() => setOpenIndex(null), []);
  const step = useCallback(
    (delta: number) => {
      setOpenIndex((current) => {
        if (current === null || photoCount <= 1) return current;
        return (current + delta + photoCount) % photoCount;
      });
    },
    [photoCount],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        step(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        step(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen, close, step]);

  if (photoCount === 0) return null;

  const thumbClass =
    variant === 'admin'
      ? 'h-14 w-14 rounded-xl sm:h-16 sm:w-16'
      : 'h-20 w-20 rounded-xl sm:h-[88px] sm:w-[88px]';

  const activeIndex = isOpen && openIndex !== null ? openIndex : 0;

  return (
    <>
      <div data-testid={`${testIdPrefix}-strip`} className={`flex flex-wrap items-center gap-1.5 ${className}`}>
        {photos.map((url, index) => (
          <button
            key={`${url}-${index}`}
            type="button"
            data-testid={`${testIdPrefix}-thumb`}
            aria-label={`리뷰 사진 ${index + 1} 크게 보기`}
            onClick={() => setOpenIndex(index)}
            className={`${thumbClass} relative shrink-0 overflow-hidden border border-line bg-ivory shadow-sm transition hover:border-brass/60 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/50 active:scale-[0.97]`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={`방문 인증 리뷰 사진 ${index + 1}`}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </button>
        ))}
      </div>

      {isOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="리뷰 사진 크게 보기"
          data-testid="review-lightbox"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <button
            type="button"
            data-testid="review-lightbox-close"
            aria-label="사진 닫기"
            onClick={close}
            className="absolute right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-95"
          >
            <IconClose className="h-5 w-5" />
          </button>

          {photoCount > 1 ? (
            <button
              type="button"
              data-testid="review-lightbox-prev"
              aria-label="이전 사진"
              onClick={(event) => {
                event.stopPropagation();
                step(-1);
              }}
              className="absolute left-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-95 sm:left-5"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-5 w-5">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
          ) : null}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            data-testid="review-lightbox-image"
            src={photos[activeIndex]}
            alt={`방문 인증 리뷰 사진 ${activeIndex + 1} 크게 보기`}
            draggable={false}
            className="max-h-[86vh] max-w-[92vw] select-none rounded-2xl object-contain shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          />

          {photoCount > 1 ? (
            <>
              <button
                type="button"
                data-testid="review-lightbox-next"
                aria-label="다음 사진"
                onClick={(event) => {
                  event.stopPropagation();
                  step(1);
                }}
                className="absolute right-2 top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-95 sm:right-5"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-5 w-5">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
              <span
                data-testid="review-lightbox-counter"
                className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-[12px] font-semibold tabular-nums text-white"
              >
                {activeIndex + 1} / {photoCount}
              </span>
            </>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
