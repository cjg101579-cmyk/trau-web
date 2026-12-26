'use client';

import { useRef } from 'react';
import type { CategoryChipMeta, CategoryFilter } from '@/lib/types';
import CategorySelect from './CategorySelect';
import { IconClose, IconNavigation } from './icons';

export type GeoStatus = 'idle' | 'locating' | 'ready' | 'error';

interface FilterBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  nearbyOn: boolean;
  geoStatus: GeoStatus;
  geoMessage: string;
  onNearbyClick: () => void;
  /** 검색창 앞쪽 업종 드롭다운 옵션 (전체 · 맞춤 정장/예복, 대여 · 한복 맞춤, 대여 · 촬영 스튜디오 · 헤어, 메이크업 · 예식장) */
  categories: CategoryChipMeta[];
  category: CategoryFilter;
  onCategoryChange: (id: CategoryFilter) => void;
  /** 검색창 안내 문구 */
  placeholder?: string;
  /** 'hero' = 첫 화면 정중앙용으로 살짝 크게 */
  size?: 'default' | 'hero';
  /** 첫 화면처럼 `내 위치 기준` 버튼을 바깥(추천받기와 나란한 한 줄)에서 직접 그릴 때 숨김 */
  hideNearbyButton?: boolean;
}

/**
 * 첫 화면 검색 영역 — [업종 선택 ▾ | 매장·지역 검색] 알약 하나와 '내 위치 기준' 버튼.
 * 왼쪽 연골드 '업종' 칸(CategorySelect)이 세로 구분선으로 검색 입력칸과 나뉩니다.
 * 모바일에서는 검색 알약이 한 줄 100% 폭을 쓰고 '내 위치 기준' 버튼이 그 아래 가운데에 작은 보조 알약으로 놓입니다.
 * 첫 화면(hero)에서는 검색 알약을 한 단계 키우고(58/62px) '내 위치 기준'은 가벼운 보조 버튼(w-fit)으로 좀혀 위계를 줍니다.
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
  hideNearbyButton = false,
}: FilterBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const locating = geoStatus === 'locating';
  const hero = size === 'hero';

  // 첫 화면(hero) 검색창: 모바일 58px · 데스크톱 62px 로 한 단계 키워 메인 컨트롤다운 존재감을 줍니다.
  const pillClass = hero ? 'h-[58px] shadow-[0_2px_10px_rgba(61,28,2,0.07)] sm:h-[62px]' : 'h-12 shadow-card';
  // iOS Safari 는 입력창 글자가 16px 미만이면 포커스 시 화면을 자동 확대하므로,
  // 모바일에서는 16px 로 두고, 첫 화면(hero)은 데스크톱에서도 16px 로 시원하게 보여 줍니다.
  const inputClass = hero ? 'text-[16px]' : 'text-[16px] sm:text-[14px]';
  const clearBtnClass = hero ? 'right-2 h-9 w-9' : 'right-1.5 h-8 w-8';
  const clearIconClass = hero ? 'h-[18px] w-[18px]' : 'h-4 w-4';
  // hero: 검색창이 주인공, '내 위치 기준'은 가벼운 보조 버튼 — 아담한 w-fit 크기(모바일 36px · 데스크톱 40px 높이).
  const nearbyBtnClass = hero
    ? 'h-9 w-fit gap-1.5 self-center px-4 text-[13px] shadow-[0_1px_4px_rgba(61,28,2,0.06)] sm:h-10 sm:self-auto sm:px-[18px] sm:text-[13.5px]'
    : 'h-11 gap-1.5 px-3.5 text-[13px] sm:h-12 sm:px-4 sm:text-[13.5px]';
  const nearbyIconClass = hero ? 'h-[15px] w-[15px] sm:h-4 sm:w-4' : 'h-4 w-4';
  const rowGapClass = hero ? 'gap-2.5 sm:gap-3' : 'gap-2';
  const nearbyToneClass = hero
    ? nearbyOn
      ? 'border-brass-ink bg-brass-ink text-ivory'
      : 'border-[rgba(61,28,2,0.2)] bg-white/80 text-ink/70 hover:border-brass/50 hover:bg-white hover:text-ink'
    : nearbyOn
      ? 'border-brass-ink bg-brass-ink text-ivory'
      : 'border-line-strong bg-white text-ink/75 hover:border-brass/50 hover:text-ink';

  return (
    <section aria-label="매장·지역 검색">
      <div className={`flex flex-col sm:flex-row sm:items-center ${rowGapClass}`}>
        <div
          className={`flex w-full min-w-0 items-center rounded-full border border-line bg-white transition focus-within:border-brass/60 focus-within:ring-2 focus-within:ring-brass/15 sm:w-auto sm:flex-1 ${pillClass}`}
        >
          <CategorySelect
            options={categories}
            value={category}
            onChange={(next) => {
              // 업종을 바꾸면 검색창 포커스를 풀어 iOS 키보드가 지금 지도 화면을 덮지 않게 합니다.
              inputRef.current?.blur();
              onCategoryChange(next);
            }}
            size={size}
          />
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
              className={`h-full w-full rounded-r-full bg-transparent pl-3 text-ink outline-none transition placeholder:text-ink/35 sm:pl-4 [&::-webkit-search-cancel-button]:hidden ${
                query ? 'pr-10 sm:pr-11' : 'pr-3 sm:pr-4'
              } ${inputClass}`}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  onQueryChange('');
                  // 검색어를 지우면 iOS 키보드도 내려 지도를 가리지 않게 합니다.
                  inputRef.current?.blur();
                }}
                aria-label="검색어 지우기"
                className={`absolute top-1/2 grid -translate-y-1/2 place-items-center rounded-full text-ink/40 transition hover:bg-ink/5 hover:text-ink ${clearBtnClass}`}
              >
                <IconClose className={clearIconClass} />
              </button>
            )}
          </div>
        </div>

        {!hideNearbyButton && (
          <button
            type="button"
            onClick={onNearbyClick}
            aria-pressed={nearbyOn}
            className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border font-medium transition active:scale-[0.98] ${hero ? '' : 'w-full shadow-card sm:w-auto'} ${nearbyBtnClass} ${nearbyToneClass}`}
          >
            <IconNavigation className={`${nearbyIconClass} ${locating ? 'animate-pulse' : ''}`} />
            {locating ? '위치 확인 중…' : '내 위치 기준'}
          </button>
        )}
      </div>

      {geoStatus === 'error' && geoMessage && (
        <p role="status" className="mt-2.5 rounded-2xl bg-brass-wash/70 px-3.5 py-2 text-[12.5px] leading-relaxed text-brass-ink">
          {geoMessage}
        </p>
      )}
    </section>
  );
}
