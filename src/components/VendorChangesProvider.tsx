'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  VENDOR_CHANGES_UPDATED_EVENT,
  applyVendorChange,
  fetchVendorChanges,
  vendorChangeToVendor,
  type VendorChangeRow,
  type VendorOverlayData,
} from '@/lib/vendorChanges';
import type { Vendor } from '@/lib/types';

/** 업체 변경표를 잠깐 기억해 두는 sessionStorage 키 (페이지 이동 때 깜빡임 방지) */
const CACHE_KEY = 'atp:vendor-changes-cache:v1';
const CACHE_MAX_AGE_MS = 5 * 60 * 1000;

interface VendorChangesContextValue extends VendorOverlayData {
  changes: VendorChangeRow[];
  /** 업체 변경표를 불러오는 중인지 (캐시로 먼저 채워지면 false) */
  loading: boolean;
  /** public.vendor_changes 테이블이 아직 없을 때 true */
  tableMissing: boolean;
  error: string | null;
  reload: () => Promise<void>;
  /** 기존 매장 1곳에 오버레이 적용 — 숨김이면 null */
  applyToVendor: (vendor: Vendor) => Vendor | null;
  /** 홈 지도·목록의 카테고리별 매장 목록에 오버레이 적용 (숨김 제외 · 수정 덮어쓰기 · 신규 추가) */
  applyToCategoryMap: (map: Record<string, Vendor[]>) => Record<string, Vendor[]>;
}

const VendorChangesContext = createContext<VendorChangesContextValue | null>(null);

function readCache(): VendorChangeRow[] | null {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; changes?: unknown };
    if (!parsed || typeof parsed.at !== 'number' || !Array.isArray(parsed.changes)) return null;
    if (Date.now() - parsed.at > CACHE_MAX_AGE_MS) return null;
    return parsed.changes as VendorChangeRow[];
  } catch {
    return null;
  }
}

function writeCache(changes: VendorChangeRow[]): void {
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), changes }));
  } catch {
    // 저장소를 쓸 수 없으면 캐시 없이 동작
  }
}

/**
 * 업체 정보 오버레이(public.vendor_changes)를 사이트 전체에서 공유하는 프로바이더.
 * - 지도·목록·검색·추천·상세가 정적 JSON 위에 이 오버레이를 얇게 덮어씁니다.
 * - 테이블이 아직 없거나 네트워크가 실패해도 빈 오버레이로 조용히 동작합니다 (기존 사이트 100% 그대로).
 * - 관리자 페이지에서 업체를 추가·수정·숨김하면 VENDOR_CHANGES_UPDATED_EVENT 로 바로 다시 읽습니다.
 */
export default function VendorChangesProvider({ children }: { children: ReactNode }) {
  const [changes, setChanges] = useState<VendorChangeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const mountedRef = useRef(true);

  const reload = useCallback(async () => {
    const seq = ++requestSeq.current;
    const result = await fetchVendorChanges();
    if (!mountedRef.current || seq !== requestSeq.current) return;
    setTableMissing(result.tableMissing);
    setError(result.error);
    if (!result.error) {
      setChanges(result.changes);
      writeCache(result.changes);
    } else if (result.tableMissing) {
      setChanges([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const cached = readCache();
    if (cached) {
      setChanges(cached);
      setLoading(false);
    }
    void reload();
    const onUpdated = () => {
      void reload();
    };
    window.addEventListener(VENDOR_CHANGES_UPDATED_EVENT, onUpdated);
    return () => {
      mountedRef.current = false;
      window.removeEventListener(VENDOR_CHANGES_UPDATED_EVENT, onUpdated);
    };
  }, [reload]);

  const { hiddenIds, changeByVendorId, additions, applyToVendor, applyToCategoryMap } = useMemo(() => {
    const hidden = new Set<string>();
    const byVendorId = new Map<string, VendorChangeRow>();
    const added: Vendor[] = [];
    // fetchVendorChanges 는 created_at 오름차순 — 나중에 추가한 매장이 목록 끝에 오도록 그 순서를 유지합니다.
    changes.forEach((change, index) => {
      byVendorId.set(change.vendor_id, change);
      if (change.action === 'hide') hidden.add(change.vendor_id);
      if (change.action === 'add') {
        const vendor = vendorChangeToVendor(change, 100000 + index);
        if (vendor) added.push(vendor);
      }
    });

    const apply = (vendor: Vendor): Vendor | null => {
      if (hidden.has(vendor.id)) return null;
      const change = byVendorId.get(vendor.id);
      return change && change.action === 'update' ? applyVendorChange(vendor, change) : vendor;
    };

    const applyMap = (map: Record<string, Vendor[]>): Record<string, Vendor[]> => {
      if (changes.length === 0) return map;
      const out: Record<string, Vendor[]> = {};
      for (const [categoryId, list] of Object.entries(map)) {
        const merged: Vendor[] = [];
        for (const vendor of list) {
          if (hidden.has(vendor.id)) continue;
          const change = byVendorId.get(vendor.id);
          merged.push(change && change.action === 'update' ? applyVendorChange(vendor, change) : vendor);
        }
        for (const item of added) {
          if (item.category === categoryId) merged.push(item);
        }
        out[categoryId] = merged;
      }
      return out;
    };

    return {
      hiddenIds: hidden,
      changeByVendorId: byVendorId,
      additions: added,
      applyToVendor: apply,
      applyToCategoryMap: applyMap,
    };
  }, [changes]);

  const value = useMemo<VendorChangesContextValue>(
    () => ({
      changes,
      loading,
      tableMissing,
      error,
      reload,
      hiddenIds,
      changeByVendorId,
      additions,
      applyToVendor,
      applyToCategoryMap,
    }),
    [changes, loading, tableMissing, error, reload, hiddenIds, changeByVendorId, additions, applyToVendor, applyToCategoryMap],
  );

  return <VendorChangesContext.Provider value={value}>{children}</VendorChangesContext.Provider>;
}

export function useVendorChanges(): VendorChangesContextValue {
  const context = useContext(VendorChangesContext);
  if (!context) throw new Error('useVendorChanges 는 VendorChangesProvider 안에서만 사용할 수 있습니다.');
  return context;
}
