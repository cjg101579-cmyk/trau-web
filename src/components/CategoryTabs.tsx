'use client';

import type { CategoryTabMeta } from '@/lib/types';

interface CategoryTabsProps {
  categories: CategoryTabMeta[];
  active: string;
  counts: Record<string, number>;
  onChange: (categoryId: string) => void;
}

/**
 * 활성 카테고리가 2개 이상일 때만 탭을 보여 줍니다.
 * v1(맞춤정장 전용)에서는 enabled 카테고리가 1개라 탭이 노출되지 않습니다.
 * src/config/categories.ts 에서 enabled: true 로 켜면 자동으로 나타납니다.
 */
export default function CategoryTabs({ categories, active, counts, onChange }: CategoryTabsProps) {
  if (categories.length < 2) return null;

  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="tablist" aria-label="카테고리">
      {categories.map((category) => {
        const selected = category.id === active;
        const count = counts[category.id] ?? 0;
        return (
          <button
            key={category.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(category.id)}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13.5px] font-medium transition ${
              selected
                ? 'border-ink bg-ink text-ivory'
                : 'border-line-strong bg-white/70 text-ink/65 hover:border-brass/50 hover:text-ink'
            }`}
          >
            {category.label}
            {count > 0 && (
              <span className={`tabular-nums text-[12px] ${selected ? 'text-ivory/70' : 'text-ink/40'}`}>{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
