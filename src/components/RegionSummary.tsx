'use client';

import { useMemo } from 'react';
import { topSigungu } from '@/lib/regions';
import type { Vendor } from '@/lib/types';

interface RegionSummaryProps {
  /** 카테고리 전체 매장 (필터 전) */
  vendors: Vendor[];
  activeSido: string;
  activeSigungu: string;
  onPick: (sido: string, sigungu: string) => void;
}

/** 지역 요약 — 매장이 많은 시·군·구를 칩으로 보여 주고 탭하면 바로 그 지역으로 필터링 */
export default function RegionSummary({ vendors, activeSido, activeSigungu, onPick }: RegionSummaryProps) {
  const items = useMemo(() => topSigungu(vendors, 12), [vendors]);
  if (items.length === 0) return null;

  return (
    <div className="flex items-center gap-2 overflow-x-auto py-0.5 no-scrollbar" aria-label="지역별 빠른 찾기">
      <span className="shrink-0 pl-1 text-[12px] text-ink/45">지역별</span>
      {items.map((item) => {
        const active = item.sido === activeSido && item.sigungu === activeSigungu;
        return (
          <button
            key={`${item.sido}-${item.sigungu}`}
            type="button"
            aria-pressed={active}
            onClick={() => onPick(item.sido, item.sigungu)}
            className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[12px] transition ${
              active
                ? 'border-brass bg-brass-wash font-medium text-brass-ink'
                : 'border-line bg-white/70 text-ink/65 hover:border-brass/40 hover:text-ink'
            }`}
          >
            {item.label}
            <span className="ml-1 tabular-nums opacity-55">{item.count}</span>
          </button>
        );
      })}
    </div>
  );
}
