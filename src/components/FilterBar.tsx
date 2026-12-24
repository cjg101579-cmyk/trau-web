'use client';

import { IconClose, IconNavigation, IconSearch } from './icons';

export type GeoStatus = 'idle' | 'locating' | 'ready' | 'error';

interface FilterBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  nearbyOn: boolean;
  geoStatus: GeoStatus;
  geoMessage: string;
  onNearbyClick: () => void;
  /** 선택한 카테고리 칩에 맞춰 바뀌는 검색창 안내 문구 */
  placeholder?: string;
  /** 'hero' = 첫 화면 정중앙용으로 살짝 크게 */
  size?: 'default' | 'hero';
}

/** 첫 화면 검색 영역 — 매장·지역 검색창과 '내 위치 기준' 버튼만 둡니다. */
export default function FilterBar({
  query,
  onQueryChange,
  nearbyOn,
  geoStatus,
  geoMessage,
  onNearbyClick,
  placeholder = '지역·매장명 검색 (예: 강남, 종로)',
  size = 'default',
}: FilterBarProps) {
  const locating = geoStatus === 'locating';
  const hero = size === 'hero';

  const searchIconClass = hero ? 'left-5 h-5 w-5' : 'left-4 h-[18px] w-[18px]';
  const inputClass = hero ? 'h-14 pl-12 pr-12 text-[15px]' : 'h-12 pl-11 pr-10 text-[14px]';
  const clearBtnClass = hero ? 'right-3 h-9 w-9' : 'right-2.5 h-8 w-8';
  const clearIconClass = hero ? 'h-[18px] w-[18px]' : 'h-4 w-4';
  const nearbyBtnClass = hero ? 'h-14 gap-2 px-4 text-[14px] sm:px-5' : 'h-12 gap-1.5 px-3.5 text-[13px] sm:px-4 sm:text-[13.5px]';
  const nearbyIconClass = hero ? 'h-[18px] w-[18px]' : 'h-4 w-4';

  return (
    <section aria-label="매장·지역 검색">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">매장·지역 검색</span>
          <IconSearch className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-ink/40 ${searchIconClass}`} />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder={placeholder}
            className={`${inputClass} w-full rounded-full border border-line bg-white text-ink shadow-card outline-none transition placeholder:text-ink/35 focus:border-brass/60 focus:ring-2 focus:ring-brass/15 [&::-webkit-search-cancel-button]:hidden`}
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
        </label>

        <button
          type="button"
          onClick={onNearbyClick}
          aria-pressed={nearbyOn}
          className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border font-medium shadow-card transition active:scale-[0.98] ${nearbyBtnClass} ${
            nearbyOn
              ? 'border-brass-ink bg-brass-ink text-ivory'
              : 'border-line-strong bg-white text-ink/75 hover:border-brass/50 hover:text-ink'
          }`}
        >
          <IconNavigation className={`${nearbyIconClass} ${locating ? 'animate-pulse' : ''}`} />
          {locating ? '위치 확인 중…' : '내 위치 기준'}
        </button>
      </div>

      {geoStatus === 'error' && geoMessage && (
        <p role="status" className="mt-2.5 rounded-2xl bg-brass-wash/70 px-3.5 py-2 text-[12.5px] leading-relaxed text-brass-ink">
          {geoMessage}
        </p>
      )}
    </section>
  );
}
