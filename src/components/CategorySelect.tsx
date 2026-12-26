'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { blurActiveTextInput } from '@/lib/format';
import type { CategoryChipMeta, CategoryFilter } from '@/lib/types';
import { IconCheck, IconChevronDown } from './icons';

interface CategorySelectProps {
  /** 전체 · 맞춤 정장/예복, 대여 · 한복 맞춤, 대여 · 촬영 스튜디오 · 헤어, 메이크업 · 예식장 */
  options: CategoryChipMeta[];
  value: CategoryFilter;
  onChange: (id: CategoryFilter) => void;
  size?: 'default' | 'hero';
}

const FALLBACK_DOT = '#3D1C02';
/** 드롭다운 메뉴가 화면 끝에 닿지 않게 남기는 여유 (px) — iPhone 하단 브라우저 바까지 고려 */
const MENU_VIEWPORT_MARGIN = 16;
const MENU_TRIGGER_GAP = 8;
const MENU_MIN_HEIGHT = 120;

/**
 * 검색창 알약 왼쪽 앞쪽의 업종 선택 드롭다운.
 * 왼쪽 칸 전체에 은은한 연골드 배경을 깔아 '누를 수 있는 선택 버튼'임을 한눈에 알 수 있게 하고,
 * 오른쪽 경계의 세로 구분선(FilterBar)으로 검색 입력칸과 나눕니다.
 * 윗줄에 작은 '업종' 라벨, 아랫줄에 선택된 업종 색 점 + 현재 선택명 + 진한 아래 화살표를 둡니다.
 */
export default function CategorySelect({ options, value, onChange, size = 'default' }: CategorySelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  /** 화면 아래 공간이 좁으면 위로 펼치거나(maxHeight 로 스크롤) — 하단 항목이 잘리지 않게 */
  const [placement, setPlacement] = useState<{ up: boolean; maxHeight: number | null }>({ up: false, maxHeight: null });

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

  /* 열리면 현재 선택된 옵션으로 포커스 이동 — 검색창에 남은 포커스·iOS 키보드는 먼저 내립니다 */
  useEffect(() => {
    if (!open) return;
    blurActiveTextInput();
    const menu = menuRef.current;
    if (!menu) return;
    const target =
      menu.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? menu.querySelector<HTMLButtonElement>('button');
    target?.focus({ preventScroll: true });
  }, [open]);

  /**
   * 트리거 아래(또는 위) 실제 보이는 공간을 재어 메뉴 위치를 정합니다.
   * - iPhone Safari 는 하단 브라우저 바 영역까지 window.innerHeight 에 포함하므로 visualViewport.height 를 우선 사용
   * - 아래 공간이 부족하면: 위 공간이 더 넓으면 위로 펼치고, 아니면 maxHeight + overflow-y-auto 로 제한
   */
  const measurePlacement = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const viewportTop = vv ? vv.offsetTop : 0;
    const viewportBottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const spaceBelow = viewportBottom - rect.bottom - MENU_TRIGGER_GAP - MENU_VIEWPORT_MARGIN;
    const spaceAbove = rect.top - viewportTop - MENU_TRIGGER_GAP - MENU_VIEWPORT_MARGIN;
    const menu = menuRef.current;
    const needed = menu ? menu.scrollHeight : options.length * 32 + 12;
    if (needed <= spaceBelow) {
      setPlacement({ up: false, maxHeight: null });
    } else if (needed <= spaceAbove && spaceAbove > spaceBelow) {
      setPlacement({ up: true, maxHeight: null });
    } else if (spaceBelow >= spaceAbove) {
      setPlacement({ up: false, maxHeight: Math.max(MENU_MIN_HEIGHT, Math.floor(spaceBelow)) });
    } else {
      setPlacement({ up: true, maxHeight: Math.max(MENU_MIN_HEIGHT, Math.floor(spaceAbove)) });
    }
  }, [options.length]);

  /* 메뉴가 그려진 직후(페인트 전) 위치를 재고, 열려 있는 동안 화면 크기·회전·주소창 변화에도 다시 맞춥니다 */
  useLayoutEffect(() => {
    if (!open) return;
    measurePlacement();
    const raf = requestAnimationFrame(measurePlacement);
    const onResize = () => measurePlacement();
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('scroll', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('scroll', onResize);
    };
  }, [open, measurePlacement]);

  if (!current) return null;

  const handleSelect = (id: CategoryFilter) => {
    // 업종을 바꾸면 검색창 포커스를 풀어 iOS 키보드가 지도를 덮지 않게 합니다.
    blurActiveTextInput();
    setOpen(false);
    onChange(id);
  };

  return (
    <div ref={rootRef} className="relative h-full shrink-0">
      <button
        ref={triggerRef}
        type="button"
        data-testid="category-select-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`업종 선택: ${current.label}`}
        onClick={() => {
          if (open) {
            setOpen(false);
          } else {
            // iOS 에서 검색창에 커서가 남은 채 열면 키보드가 계속 떠 있으므로 먼저 포커스를 풉니다.
            blurActiveTextInput();
            setOpen(true);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            blurActiveTextInput();
            setOpen(true);
          }
        }}
        className={`flex h-full touch-manipulation items-center rounded-l-full border-r border-ink/15 text-left transition active:bg-[#EBD9A8] ${hero ? 'max-w-[160px] gap-1.5 pl-4 pr-3 sm:max-w-[260px] sm:gap-2 sm:pl-5 sm:pr-4' : 'max-w-[156px] gap-1.5 pl-3.5 pr-2.5 sm:max-w-[240px] sm:gap-2 sm:pl-5 sm:pr-3.5'} ${
          open ? 'bg-[#EEDFB4]' : 'bg-[#F6EBD0] hover:bg-[#EFE0B8]'
        }`}
      >
        <span className={`flex min-w-0 flex-col items-start ${hero ? 'gap-[4px]' : 'gap-[3px]'}`}>
          <span
            className={`font-medium leading-none tracking-[0.02em] text-ink/55 ${
              hero ? 'text-[10.5px] sm:text-[11px]' : 'text-[10px]'
            }`}
          >
            업종
          </span>
          <span className={`flex min-w-0 items-center ${hero ? 'gap-1.5 sm:gap-[7px]' : 'gap-1.5'}`}>
            <span
              aria-hidden="true"
              className={`shrink-0 rounded-full ring-1 ring-black/10 ${hero ? 'h-2 w-2 sm:h-[9px] sm:w-[9px]' : 'h-2 w-2'}`}
              style={{ backgroundColor: current.dotColor ?? FALLBACK_DOT }}
            />
            {/* 모바일에서는 긴 업종 이름이 검색 입력칸을 잡아먹지 않게 말줄임, 메뉴에서는 풀네임 표시 */}
            <span
              className={`min-w-0 truncate font-semibold leading-none text-ink ${hero ? 'text-[14px] sm:text-[14.5px]' : 'text-[12.5px] sm:text-[13px]'}`}
            >
              {current.label}
            </span>
          </span>
        </span>
        <IconChevronDown
          strokeWidth={2.4}
          className={`shrink-0 text-ink/75 transition-transform ${hero ? 'h-4 w-4 sm:h-[18px] sm:w-[18px]' : 'h-3.5 w-3.5 sm:h-4 sm:w-4'} ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="업종"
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
          data-testid="category-select-menu"
          data-placement={placement.up ? 'up' : 'down'}
          className={`animate-fade-in absolute left-0 z-50 min-w-[240px] rounded-2xl border border-line bg-white p-1.5 shadow-lift ${
            placement.up ? 'bottom-[calc(100%+8px)]' : 'top-[calc(100%+8px)]'
          } ${placement.maxHeight ? 'overscroll-contain overflow-y-auto' : ''}`}
          style={placement.maxHeight ? { maxHeight: placement.maxHeight } : undefined}
        >
          {options.map((option) => {
            const selected = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                data-category-id={option.id}
                onClick={() => handleSelect(option.id)}
                className={`flex w-full touch-manipulation items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] leading-tight transition ${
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
