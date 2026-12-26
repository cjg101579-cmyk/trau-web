'use client';

import { formatFavoriteCount } from '@/lib/favorites';
import { IconHeart, IconHeartFilled } from './icons';

interface FavoriteButtonProps {
  active: boolean;
  onToggle: () => void;
  /** 이 매장을 찜한 사람 수 — 0 보다 클 때만 하트 아래에 작게 표시 */
  count?: number;
  className?: string;
}

export default function FavoriteButton({ active, onToggle, count = 0, className = '' }: FavoriteButtonProps) {
  const countText = formatFavoriteCount(count);
  const showCount = countText !== '';
  const label = active ? '찜 해제' : '찜하기';
  const ariaLabel = showCount ? `${label} (찜 ${countText}명)` : label;
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className={`flex flex-col items-center gap-0.5 ${className}`}
    >
      <span
        className={`grid h-9 w-9 place-items-center rounded-full border transition active:scale-95 ${
          active
            ? 'border-brass/50 bg-brass-wash text-brass'
            : 'border-line bg-white/85 text-ink/40 hover:border-brass/50 hover:text-brass'
        }`}
      >
        {active ? <IconHeartFilled className="h-[17px] w-[17px]" /> : <IconHeart className="h-[17px] w-[17px]" />}
      </span>
      {showCount && (
        <span
          data-testid="favorite-count"
          className={`text-[10.5px] font-semibold leading-none tabular-nums ${
            active ? 'text-brass-ink' : 'text-ink/45'
          }`}
        >
          {countText}
        </span>
      )}
    </button>
  );
}
