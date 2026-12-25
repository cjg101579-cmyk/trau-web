'use client';

import { useEffect, useRef, useState } from 'react';
import type { CategoryChipMeta, CategoryFilter } from '@/lib/types';
import { IconCheck, IconChevronDown } from './icons';

interface CategorySelectProps {
  /** 전체 · 맞춤정장,예복 · 한복 · 촬영 스튜디오 · 헤어, 메이크업 */
  options: CategoryChipMeta[];
  value: CategoryFilter;
  onChange: (id: CategoryFilter) => void;
  /** 옵션을 고른 뒤 검색 입력창으로 포커스를 돌려보냅니다 */
  onAfterSelect?: () => void;
  size?: 'default' | 'hero';
}

const FALLBACK_DOT = '#3D1C02';

/**
 * 검색창 알약 왼쪽 앞쪽의 카테고리 선택 드롭다운.
 * 구분선(FilterBar)으로 검색 입력칸과 나뉘고, 선택된 카테고리 색의 작은 점을 옆에 표시합니다.
 */
export default function CategorySelect({ options, value, onChange, onAfterSelect, size = 'default' }: CategorySelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const current = options.find((option) => option.id === value) ?? options[0];
  const hero = size === 'hero';

  /* 바깥 클릭·ESC 로 닫기 */
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  /* 열리면 현재 선택된 옵션으로 포커스 이동 */
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    if (!menu) return;
    const target =
      menu.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? menu.querySelector<HTMLButtonElement>('button');
    target?.focus({ preventScroll: true });
  }, [open]);

  if (!current) return null;

  const handleSelect = (id: CategoryFilter) => {
    setOpen(false);
    onChange(id);
    // 카테고리를 바꾼 뒤 바로 검색어를 이어서 입력할 수 있게 검색창으로 포커스를 돌려줍니다.
    onAfterSelect?.();
  };

  return (
    <div ref={rootRef} className="relative h-full shrink-0">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`카테고리 선택: ${current.label}`}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={`inline-flex h-full max-w-[150px] touch-manipulation items-center gap-1 rounded-l-full pl-3 pr-2 font-medium text-ink transition hover:bg-ink/[0.04] active:bg-ink/[0.07] sm:max-w-none sm:gap-2 sm:pl-4 sm:pr-3 ${
          hero ? 'text-[13.5px]' : 'text-[13px]'
        }`}
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: current.dotColor ?? FALLBACK_DOT }}
        />
        {/* 모바일에서는 긴 카테고리 이름이 검색 입력칸을 잡아먹지 않게 말줄임, 메뉴에서는 풀네임 표시 */}
        <span className="min-w-0 truncate">{current.label}</span>
        <IconChevronDown
          className={`h-3 w-3 shrink-0 text-ink/45 transition-transform sm:h-3.5 sm:w-3.5 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="카테고리"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            event.preventDefault();
            const items = Array.from(
              menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [],
            );
            if (items.length === 0) return;
            const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
            const nextIndex =
              event.key === 'ArrowDown'
                ? (currentIndex + 1 + items.length) % items.length
                : (currentIndex - 1 + items.length) % items.length;
            items[nextIndex]?.focus();
          }}
          className="animate-fade-in absolute left-0 top-[calc(100%+8px)] z-50 min-w-[240px] rounded-2xl border border-line bg-white p-1.5 shadow-lift"
        >
          {options.map((option) => {
            const selected = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => handleSelect(option.id)}
                className={`flex w-full touch-manipulation items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-[13px] transition ${
                  selected
                    ? 'bg-ivory font-semibold text-ink'
                    : 'font-medium text-ink/75 hover:bg-ivory/60 hover:text-ink'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: option.dotColor ?? FALLBACK_DOT }}
                />
                <span className="min-w-0 flex-1 whitespace-nowrap">{option.label}</span>
                {selected && <IconCheck className="h-3.5 w-3.5 shrink-0 text-brass-ink" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
