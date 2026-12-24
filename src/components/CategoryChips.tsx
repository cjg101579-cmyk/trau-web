'use client';

import type { CategoryChipMeta, CategoryFilter } from '@/lib/types';

interface CategoryChipsProps {
  chips: CategoryChipMeta[];
  active: CategoryFilter;
  onChange: (id: CategoryFilter) => void;
}

/** 칩 앞 지도 핀 아이콘 (선택 시 currentColor 로 흰색) */
function ChipPinMark({ color, className }: { color: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className} style={{ color }}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.2a7.4 7.4 0 0 0-7.4 7.4c0 5.4 6.5 11.7 6.8 12a.9.9 0 0 0 1.2 0c.3-.3 6.8-6.6 6.8-12A7.4 7.4 0 0 0 12 2.2Zm0 9.9a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2Z"
      />
    </svg>
  );
}

/**
 * 검색창 바로 아래 중앙에 놓는 카테고리 알약 칩 (전체 · 맞춤정장 · 한복).
 * 첫 화면과 결과 화면 모두에서 같은 칩을 유지해 검색 전후로 자유롭게 전환할 수 있습니다.
 */
export default function CategoryChips({ chips, active, onChange }: CategoryChipsProps) {
  if (chips.length < 2) return null;

  return (
    <div role="tablist" aria-label="카테고리" className="mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
      {chips.map((chip) => {
        const selected = chip.id === active;
        return (
          <button
            key={chip.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(chip.id)}
            className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[12.5px] font-medium leading-none transition active:scale-[0.98] sm:h-[34px] sm:px-4 sm:text-[13px] ${
              selected
                ? 'border-transparent text-white shadow-card'
                : 'border-line-strong bg-white text-ink/70 shadow-card hover:border-brass/50 hover:text-ink'
            }`}
            style={selected ? { backgroundColor: chip.activeBg } : undefined}
          >
            {chip.mark === 'pin' && (
              <ChipPinMark color={selected ? '#FFFFFF' : (chip.dotColor ?? '#16A34A')} className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            )}
            {chip.mark === 'dot' && (
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: selected ? '#FFFFFF' : (chip.dotColor ?? '#9F1239') }}
              />
            )}
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
