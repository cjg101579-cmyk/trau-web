'use client';

import { useRef } from 'react';
import type { CategoryChipMeta, CategoryFilter } from '@/lib/types';
import { IconClose, IconNavigation } from './icons';

export type GeoStatus = 'idle' | 'locating' | 'ready' | 'error';

interface FilterBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  nearbyOn: boolean;
  geoStatus: GeoStatus;
  geoMessage: string;
  onNearbyClick: () => void;
  /** 검색창 아래 1줄 알약 칩 옵션 (전체 · 맞춤정장,예복 · 한복 · 촬영 스튜디오 · 헤어, 메이크업) */
  categories: CategoryChipMeta[];
  category: CategoryFilter;
  onCategoryChange: (id: CategoryFilter) => void;
  /** 검색창 안내 문구 */
  placeholder?: string;
  /** 'hero' = 첫 화면 정중앙용으로 살짝 크게 */
  size?: 'default' | 'hero';
}

const FALLBACK_DOT = '#3D1C02';

/**
 * 첫 화면 검색 영역 — [매장·지역 검색] 알약 하나와 '내 위치 기준' 버튼,
 * 그 아래 한 줄 카테고리 알약 칩 바(● 전체 · ● 맞춤 정장/예복, 대여 · …).
 * 모바일에서는 검색 알약·'내 위치 기준' 버튼이 세로로 쌓이고, 카테고리 칩 줄은 가로로 스크롤합니다.
 */
export default function FilterBar({
  query,
  onQueryChange,
  nearbyOn,
  geoStatus,
  geoMessage,
  onNearbyClick,
  categories,
  category,
  onCategoryChange,
  placeholder = '지역·매장 검색',
  size = 'default',
}: FilterBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const locating = geoStatus === 'locating';
  const hero = size === 'hero';

  const pillClass = hero ? 'h-14' : 'h-12';
  // iOS Safari 는 입력창 글자가 16px 미만이면 포커스 시 화면을 자동 확대하므로,
  // 모바일에서는 16px 로 두고 데스크톱(sm 이상)에서만 살짝 작게 합니다.
  const inputClass = hero ? 'text-[16px] sm:text-[15px]' : 'text-[16px] sm:text-[14px]';
  const clearBtnClass = hero ? 'right-1.5 h-9 w-9' : 'right-1.5 h-8 w-8';
  const clearIconClass = hero ? 'h-[18px] w-[18px]' : 'h-4 w-4';
  const nearbyBtnClass = hero ? 'h-11 gap-2 px-4 text-[14px] sm:h-14 sm:px-5' : 'h-11 gap-1.5 px-3.5 text-[13px] sm:h-12 sm:px-4 sm:text-[13.5px]';
  const nearbyIconClass = hero ? 'h-[18px] w-[18px]' : 'h-4 w-4';

  return (
    <section aria-label="매장·지역 검색">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div
          className={`flex w-full min-w-0 items-center rounded-full border border-line bg-white shadow-card transition focus-within:border-brass/60 focus-within:ring-2 focus-within:ring-brass/15 sm:w-auto sm:flex-1 ${pillClass}`}
        >
          <div className="relative h-full min-w-0 flex-1">
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label="매장·지역 검색"
              placeholder={placeholder}
              className={`h-full w-full rounded-full bg-transparent pl-4 text-ink outline-none transition placeholder:text-ink/35 sm:pl-5 [&::-webkit-search-cancel-button]:hidden ${
                query ? 'pr-10 sm:pr-11' : 'pr-4 sm:pr-5'
              } ${inputClass}`}
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="검색어 지우기"
                className={`absolute top-1/2 grid -translate-y-1/2 place-items-center rounded-full text-ink/40 transition hover:bg-ink/5 hover:text-ink ${clearBtnClass}`}
              >
                <IconClose className={clearIconClass} />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onNearbyClick}
          aria-pressed={nearbyOn}
          className={`inline-flex w-full shrink-0 items-center justify-center whitespace-nowrap rounded-full border font-medium shadow-card transition active:scale-[0.98] sm:w-auto ${nearbyBtnClass} ${
            nearbyOn
              ? 'border-brass-ink bg-brass-ink text-ivory'
              : 'border-line-strong bg-white text-ink/75 hover:border-brass/50 hover:text-ink'
          }`}
        >
          <IconNavigation className={`${nearbyIconClass} ${locating ? 'animate-pulse' : ''}`} />
          {locating ? '위치 확인 중…' : '내 위치 기준'}
        </button>
      </div>

      {/* 카테고리 필터 — 한 줄의 슬림한 미니 알약 칩 바. 모바일은 가로 스크롤(스크롤바 숨김), 데스크톱은 한 줄 중앙 정렬 */}
      <div
        role="group"
        aria-label="카테고리 필터"
        data-testid="category-chip-bar"
        className="-mx-4 mt-2.5 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 whitespace-nowrap [-ms-overflow-style:none] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:justify-center sm:gap-2 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {categories.map((option) => {
          const selected = option.id === category;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onCategoryChange(option.id)}
              aria-pressed={selected}
              data-category-id={option.id}
              className={`inline-flex h-[30px] shrink-0 touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[12.5px] font-medium leading-none tracking-[-0.01em] transition active:scale-[0.98] sm:px-3 ${
                selected
                  ? 'border-ink bg-ink font-semibold text-ivory shadow-[0_1px_2px_rgba(61,28,2,0.18)]'
                  : 'border-black/10 bg-white/65 text-ink/70 hover:border-brass/40 hover:bg-white hover:text-ink'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${selected ? 'ring-2 ring-ivory/30' : ''}`}
                style={{ backgroundColor: option.dotColor ?? FALLBACK_DOT }}
              />
              {option.label}
            </button>
          );
        })}
      </div>

      {geoStatus === 'error' && geoMessage && (
        <p role="status" className="mt-2.5 rounded-2xl bg-brass-wash/70 px-3.5 py-2 text-[12.5px] leading-relaxed text-brass-ink">
          {geoMessage}
        </p>
      )}
    </section>
  );
}
