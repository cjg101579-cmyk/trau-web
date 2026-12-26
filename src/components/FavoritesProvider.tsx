'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  fetchFavoriteCounts,
  hydrateFavoritesFromServer,
  pushFavoriteToServer,
  readFavoriteCountsCache,
  writeFavoriteCountsCache,
} from '@/lib/favorites';
import { useAuth } from './AuthProvider';

/** 다른 탭·다른 기기에서 바뀐 내용을 화면으로 돌아왔을 때 다시 맞추는 최소 간격 */
const FOCUS_REFRESH_INTERVAL_MS = 30000;

interface FavoritesContextValue {
  /** 매장 id → 찜한 사람 수 (0 이면 항목 없음) */
  counts: Record<string, number>;
  /** 이 매장의 찜한 사람 수 (없으면 0) */
  getCount: (vendorId: string) => number;
  /**
   * 찜 토글 직후 호출 — 화면 숫자를 바로 +1 / -1 하고(낙관적 반영)
   * 로그인 사용자면 public.favorites 에도 추가·해제를 조용히 동기화합니다.
   */
  applyToggle: (vendorId: string, on: boolean) => void;
  /** 공개 집계(get_favorite_counts)를 다시 읽습니다 */
  reloadCounts: () => Promise<void>;
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

/**
 * 매장별 찜 개수 + 내 찜 서버 동기화를 사이트 전체에서 공유하는 프로바이더.
 * - 앱을 열 때 공개 집계 RPC get_favorite_counts() 를 한 번 읽어 매장별 숫자를 모두에게 나눠 줍니다.
 * - 로그인한 사용자는 public.favorites 에서 내 찜 목록을 내려받아 localStorage 와 맞춥니다 (폰 ↔ PC).
 * - 테이블·함수가 아직 없거나 네트워크가 실패해도 조용히 빈 숫자로 동작합니다 (사이트는 절대 에러 없음).
 * - 찜을 누르면 숫자는 즉시 +1 / -1 되고, 서버 기록은 뒤에서 조용히 올라갑니다.
 */
export default function FavoritesProvider({ children }: { children: ReactNode }) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const countsRef = useRef<Record<string, number>>({});
  const mountedRef = useRef(true);
  const requestSeq = useRef(0);
  const lastReloadAtRef = useRef(0);
  const { user } = useAuth();
  const hydratedUserIdRef = useRef<string | null>(null);

  const updateCounts = useCallback((next: Record<string, number>) => {
    countsRef.current = next;
    setCounts(next);
    writeFavoriteCountsCache(next);
  }, []);

  const reloadCounts = useCallback(async () => {
    const seq = ++requestSeq.current;
    lastReloadAtRef.current = Date.now();
    const result = await fetchFavoriteCounts();
    if (!mountedRef.current || seq !== requestSeq.current) return;
    if (result.error) return; // 일시적 실패 — 지금 보이는 숫자를 그대로 둡니다
    // RPC 가 아직 없으면(schemaMissing) 빈 집계로 조용히 동작
    updateCounts(result.counts);
  }, [updateCounts]);

  useEffect(() => {
    mountedRef.current = true;
    const cached = readFavoriteCountsCache();
    if (cached) {
      countsRef.current = cached;
      setCounts(cached);
    }
    void reloadCounts();
    return () => {
      mountedRef.current = false;
    };
  }, [reloadCounts]);

  // 로그인한 사용자가 바뀌면(로그인 직후 포함) 서버의 내 찜 목록을 localStorage 와 맞춥니다 (폰 ↔ PC)
  useEffect(() => {
    const userId = user?.id ?? null;
    if (!userId) {
      hydratedUserIdRef.current = null;
      return;
    }
    if (hydratedUserIdRef.current === userId) return;
    hydratedUserIdRef.current = userId;
    let cancelled = false;
    void hydrateFavoritesFromServer(userId).then((result) => {
      if (cancelled) return;
      if (result.schemaMissing) {
        // SQL 실행 전 — 다음 방문·포커스 때 다시 시도합니다
        hydratedUserIdRef.current = null;
        return;
      }
      if (result.changed || result.pushed > 0) void reloadCounts();
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id, reloadCounts]);

  // 다른 기기(폰 ↔ PC)에서 바뀐 찜을, 이 화면으로 돌아왔을 때 다시 맞춥니다
  useEffect(() => {
    const userId = user?.id ?? null;
    const onFocus = () => {
      const now = Date.now();
      if (now - lastReloadAtRef.current < FOCUS_REFRESH_INTERVAL_MS) return;
      lastReloadAtRef.current = now;
      void reloadCounts();
      if (userId) void hydrateFavoritesFromServer(userId);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user?.id, reloadCounts]);

  const applyToggle = useCallback(
    (vendorId: string, on: boolean) => {
      if (!vendorId) return;
      const prev = countsRef.current[vendorId] ?? 0;
      const next = Math.max(0, prev + (on ? 1 : -1));
      const updated = { ...countsRef.current };
      if (next > 0) updated[vendorId] = next;
      else delete updated[vendorId];
      updateCounts(updated);
      const userId = user?.id;
      if (userId) void pushFavoriteToServer(userId, vendorId, on);
    },
    [updateCounts, user?.id],
  );

  const getCount = useCallback((vendorId: string) => counts[vendorId] ?? 0, [counts]);

  const value = useMemo<FavoritesContextValue>(
    () => ({ counts, getCount, applyToggle, reloadCounts }),
    [counts, getCount, applyToggle, reloadCounts],
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavoritesStore(): FavoritesContextValue {
  const context = useContext(FavoritesContext);
  if (!context) throw new Error('useFavoritesStore 는 FavoritesProvider 안에서만 사용할 수 있습니다.');
  return context;
}
