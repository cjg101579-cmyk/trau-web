'use client';

import { IconHeart, IconHeartFilled } from './icons';

interface FavoriteButtonProps {
  active: boolean;
  onToggle: () => void;
  className?: string;
}

export default function FavoriteButton({ active, onToggle, className = '' }: FavoriteButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={active ? '찜 해제' : '찜하기'}
      title={active ? '찜 해제' : '찜하기'}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className={`grid h-9 w-9 place-items-center rounded-full border transition active:scale-95 ${
        active
          ? 'border-brass/50 bg-brass-wash text-brass'
          : 'border-line bg-white/85 text-ink/40 hover:border-brass/50 hover:text-brass'
      } ${className}`}
    >
      {active ? <IconHeartFilled className="h-[17px] w-[17px]" /> : <IconHeart className="h-[17px] w-[17px]" />}
    </button>
  );
}
