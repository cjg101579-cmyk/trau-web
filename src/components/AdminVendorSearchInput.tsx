'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconCheck, IconSearch } from '@/components/icons';
import { compactSearchText, vendorSearchHaystack } from '@/lib/phonetics';

/** 매장 검색 자동완성 1건 (서버에서 전체 2,038곳 중 최소 정보만 넘겨줌) */
export interface AdminVendorOption {
  id: string;
  name: string;
  /** 짧은 지역 라벨 — 예: `서울 강남구` */
  region: string;
  address: string;
  category: string;
}

interface AdminVendorSearchInputProps {
  vendors: AdminVendorOption[];
  query: string;
  onQueryChange: (value: string) => void;
  onSelect: (vendor: AdminVendorOption) => void;
  /** 선택된 매장이 있으면 아래에 '선택됨 · 매장명' 표시 */
  selectedId?: string;
  selectedName?: string;
  label?: string;
  placeholder?: string;
  hint?: string;
  inputId?: string;
  testIdPrefix?: string;
  /** 검색 결과가 없을 때 안내 문구 아래에 함께 보여 줄 내용 (예: '신규 입점으로 신청해 주세요' 버튼) */
  noResultsExtra?: ReactNode;
}

/**
 * 관리자 페이지 공용 매장 검색 자동완성 (2,038곳 전체에서 매장명·지역·주소·발음으로 검색).
 * - 키보드: ↑/↓ 이동, Enter 선택, Esc 닫기
 * - 바깥 클릭 시 닫힘
 */
export default function AdminVendorSearchInput({
  vendors,
  query,
  onQueryChange,
  onSelect,
  selectedId,
  selectedName,
  label = '매장',
  placeholder = '매장명·지역 검색 (예: 강남, 아르코)',
  hint,
  inputId = 'admin-vendor-search',
  testIdPrefix = 'vendor',
  noResultsExtra,
}: AdminVendorSearchInputProps) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const results = useMemo(() => {
    const normalized = compactSearchText(query.trim());
    if (!normalized) return [];
    const found: AdminVendorOption[] = [];
    for (const vendor of vendors) {
      // 매장명의 한글 발음 ↔ 영문 이니셜 표기도 함께 비교합니다. (예: "jk" → 제이케이 옴므, "에이치" → HK테일러)
      const haystack = compactSearchText(vendorSearchHaystack([vendor.region, vendor.address], vendor.name));
      if (haystack.includes(normalized)) {
        found.push(vendor);
        if (found.length >= 8) break;
      }
    }
    return found;
  }, [query, vendors]);

  useEffect(() => {
    setHighlight(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (boxRef.current && target instanceof Node && boxRef.current.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const select = (vendor: AdminVendorOption) => {
    onSelect(vendor);
    setOpen(false);
    setHighlight(0);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setHighlight((index) => Math.min(index + 1, Math.max(results.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      if (open && results[highlight]) {
        event.preventDefault();
        select(results[highlight]);
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  const showList = open && query.trim().length > 0;

  return (
    <div ref={boxRef} className="relative">
      <label htmlFor={inputId} className="block text-[13px] font-semibold text-ink/80">
        {label}
      </label>
      <div className="relative mt-1.5">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink/40">
          <IconSearch className="h-[18px] w-[18px]" />
        </span>
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${inputId}-options`}
          aria-autocomplete="list"
          autoComplete="off"
          data-testid={`${testIdPrefix}-search-input`}
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (query.trim()) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full rounded-2xl border border-line-strong bg-white py-3 pl-11 pr-4 text-[16px] leading-relaxed text-ink placeholder:text-ink/35 transition focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25 sm:text-[14.5px]"
        />
      </div>

      {selectedId ? (
        <p
          data-testid={`${testIdPrefix}-selected`}
          className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-brass-ink"
        >
          <IconCheck className="h-3.5 w-3.5" />
          선택됨 · {selectedName}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink/45">{hint}</p>
      ) : null}

      {showList ? (
        <ul
          id={`${inputId}-options`}
          role="listbox"
          aria-label="매장 검색 결과"
          data-testid={`${testIdPrefix}-options`}
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-[300px] overflow-y-auto rounded-2xl border border-line bg-paper p-1.5 shadow-lift"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-[12.5px] text-ink/55">
              <p>검색 결과가 없어요. 매장명이나 지역을 다르게 입력해 보세요.</p>
              {noResultsExtra ? <div className="mt-2">{noResultsExtra}</div> : null}
            </li>
          ) : (
            results.map((vendor, index) => (
              <li key={vendor.id} role="option" aria-selected={index === highlight}>
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-option`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => select(vendor)}
                  className={`flex w-full flex-col items-start gap-0.5 rounded-xl px-3 py-2.5 text-left transition ${
                    index === highlight ? 'bg-brass-wash/70' : 'hover:bg-ink/5'
                  }`}
                >
                  <span className="w-full truncate text-[14px] font-semibold text-ink">{vendor.name}</span>
                  <span className="w-full truncate text-[11.5px] text-ink/55">
                    {[vendor.region, vendor.category].filter(Boolean).join(' · ')}
                  </span>
                  {vendor.address ? (
                    <span className="w-full truncate text-[11px] text-ink/40">{vendor.address}</span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
