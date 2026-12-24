'use client';

import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function EmptyState({ icon, title, message, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[26px] border border-dashed border-line-strong bg-paper/60 px-6 py-14 text-center">
      {icon && <div className="mb-3 text-ink/30">{icon}</div>}
      <p className="font-serif text-[17px] font-semibold text-ink">{title}</p>
      <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-ink/55">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex h-10 items-center rounded-full border border-line-strong bg-white px-4 text-[13px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
