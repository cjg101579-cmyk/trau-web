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
}

/** 첫 화면 검색 영역 — 매장·지역 검색창과 '내 위치 기준' 버튼만 둡니다. */
export default function FilterBar({
  query,
  onQueryChange,
  nearbyOn,
  geoStatus,
  geoMessage,
  onNearbyClick,
}: FilterBarProps) {
  const locating = geoStatus === 'locating';

  return (
    <section aria-label="매장·지역 검색">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">매장·지역 검색</span>
          <IconSearch className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink/40" />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="매장·지역 검색"
            className="h-12 w-full rounded-full border border-line bg-white pl-11 pr-10 text-[14px] text-ink shadow-card outline-none transition placeholder:text-ink/35 focus:border-brass/60 focus:ring-2 focus:ring-brass/15 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="검색어 지우기"
              className="absolute right-2.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-ink/40 transition hover:bg-ink/5 hover:text-ink"
            >
              <IconClose className="h-4 w-4" />
            </button>
          )}
        </label>

        <button
          type="button"
          onClick={onNearbyClick}
          aria-pressed={nearbyOn}
          className={`inline-flex h-12 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium shadow-card transition active:scale-[0.98] sm:px-4 sm:text-[13.5px] ${
            nearbyOn
              ? 'border-brass-ink bg-brass-ink text-ivory'
              : 'border-line-strong bg-white text-ink/75 hover:border-brass/50 hover:text-ink'
          }`}
        >
          <IconNavigation className={`h-4 w-4 ${locating ? 'animate-pulse' : ''}`} />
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
