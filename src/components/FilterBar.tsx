'use client';

import { IconChevronDown, IconClose, IconHeartFilled, IconNavigation, IconSearch } from './icons';

export type GeoStatus = 'idle' | 'locating' | 'ready' | 'error';

interface FilterBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  sidoList: string[];
  sigunguList: string[];
  sido: string;
  sigungu: string;
  onSidoChange: (value: string) => void;
  onSigunguChange: (value: string) => void;
  nearbyOn: boolean;
  geoStatus: GeoStatus;
  geoMessage: string;
  onNearbyClick: () => void;
  favCount: number;
  favOnly: boolean;
  onFavOnlyChange: (value: boolean) => void;
  resultCount: number;
  totalCount: number;
  hasActiveFilters: boolean;
  onReset: () => void;
}

const selectClass =
  'h-11 w-full appearance-none rounded-full border border-line bg-white pl-4 pr-9 text-[13.5px] text-ink outline-none transition focus:border-brass/60 focus:ring-2 focus:ring-brass/15 disabled:cursor-not-allowed disabled:bg-white/50 disabled:text-ink/35 sm:w-auto';

export default function FilterBar({
  query,
  onQueryChange,
  sidoList,
  sigunguList,
  sido,
  sigungu,
  onSidoChange,
  onSigunguChange,
  nearbyOn,
  geoStatus,
  geoMessage,
  onNearbyClick,
  favCount,
  favOnly,
  onFavOnlyChange,
  resultCount,
  totalCount,
  hasActiveFilters,
  onReset,
}: FilterBarProps) {
  const locating = geoStatus === 'locating';

  return (
    <section className="rounded-[26px] border border-line bg-paper/85 p-3 shadow-card sm:p-4" aria-label="검색과 필터">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">매장 검색</span>
          <IconSearch className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-ink/40" />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            type="search"
            inputMode="search"
            autoComplete="off"
            placeholder="매장 이름, 지역, 주소로 검색"
            className="h-12 w-full rounded-full border border-line bg-white pl-11 pr-10 text-[14px] text-ink outline-none transition placeholder:text-ink/35 focus:border-brass/60 focus:ring-2 focus:ring-brass/15 [&::-webkit-search-cancel-button]:hidden"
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

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-[calc(50%_-_0.25rem)] sm:flex-none sm:basis-auto">
            <span className="sr-only">시·도 선택</span>
            <select value={sido} onChange={(event) => onSidoChange(event.target.value)} className={selectClass}>
              <option value="all">전체 시·도</option>
              {sidoList.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <IconChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
          </div>

          <div className="relative min-w-0 flex-1 basis-[calc(50%_-_0.25rem)] sm:flex-none sm:basis-auto">
            <span className="sr-only">시·군·구 선택</span>
            <select
              value={sigungu}
              onChange={(event) => onSigunguChange(event.target.value)}
              disabled={sido === 'all' || sigunguList.length === 0}
              className={selectClass}
            >
              <option value="all">{sido === 'all' ? '시·도 먼저 선택' : '전체 시·군·구'}</option>
              {sigunguList.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <IconChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
          </div>

          <button
            type="button"
            onClick={onNearbyClick}
            aria-pressed={nearbyOn}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13.5px] font-medium transition active:scale-[0.98] ${
              nearbyOn
                ? 'border-brass-ink bg-brass-ink text-ivory'
                : 'border-line-strong bg-white text-ink/75 hover:border-brass/50 hover:text-ink'
            }`}
          >
            <IconNavigation className={`h-4 w-4 ${locating ? 'animate-pulse' : ''}`} />
            {locating ? '위치 확인 중…' : nearbyOn ? '내 근처 순위' : '내 근처 보기'}
          </button>

          {favCount > 0 && (
            <button
              type="button"
              onClick={() => onFavOnlyChange(!favOnly)}
              aria-pressed={favOnly}
              className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13.5px] font-medium transition active:scale-[0.98] ${
                favOnly
                  ? 'border-brass bg-brass-wash text-brass-ink'
                  : 'border-line-strong bg-white text-ink/75 hover:border-brass/50 hover:text-ink'
              }`}
            >
              <IconHeartFilled className={`h-4 w-4 ${favOnly ? 'text-brass' : 'text-ink/35'}`} />
              찜한 매장 <span className="tabular-nums">{favCount}</span>
            </button>
          )}
        </div>
      </div>

      {geoStatus === 'error' && geoMessage && (
        <p role="status" className="mt-2.5 rounded-2xl bg-brass-wash/70 px-3.5 py-2 text-[12.5px] leading-relaxed text-brass-ink">
          {geoMessage}
        </p>
      )}

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line px-1 pt-3 text-[12.5px] text-ink/55">
        <p aria-live="polite">
          {hasActiveFilters ? (
            <>
              조건에 맞는 매장 <strong className="font-semibold text-ink">{resultCount}</strong>곳
              <span className="text-ink/35"> / 전체 {totalCount}곳</span>
            </>
          ) : (
            <>
              전체 <strong className="font-semibold text-ink">{totalCount}</strong>곳
            </>
          )}
        </p>
        {hasActiveFilters && (
          <button type="button" onClick={onReset} className="shrink-0 font-medium text-brass-ink underline-offset-2 hover:underline">
            필터 초기화
          </button>
        )}
      </div>
    </section>
  );
}
