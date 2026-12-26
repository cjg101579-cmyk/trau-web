'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getCouponById as getStaticCouponById, VENDOR_COUPONS, type VendorCoupon } from '@/config/coupons';
import {
  COUPONS_UPDATED_EVENT,
  couponToVendorCoupon,
  fetchActiveCoupons,
  hydrateCouponClaims,
  type SupabaseCoupon,
} from '@/lib/coupons';
import { useAuth } from './AuthProvider';

/** 활성 쿠폰을 잠깐 기억해 두는 sessionStorage 키 (페이지 이동 때 깜빡임 방지) */
const CACHE_KEY = 'atp:active-coupons-cache:v1';
/** 캐시를 먼저 보여 주는 최대 나이 — 그보다 오래되면 네트워크 응답을 기다립니다 */
const CACHE_MAX_AGE_MS = 5 * 60 * 1000;

interface CouponsContextValue {
  /** Supabase 에서 읽은 활성 쿠폰 (테이블이 없거나 실패하면 빈 배열) */
  coupons: SupabaseCoupon[];
  /** 활성 쿠폰을 불러오는 중인지 (캐시로 먼저 채워지면 false) */
  loading: boolean;
  /** public.coupons 테이블이 아직 없을 때 true */
  tableMissing: boolean;
  error: string | null;
  /** 이 매장에 지금 발급 가능한 쿠폰 전체 (Supabase 활성 쿠폰 → 코드 고정 쿠폰 순, id 중복 제거) */
  getCouponsForVendor: (vendorId: string) => VendorCoupon[];
  /** 이 매장의 대표 쿠폰 1장 (목록의 첫 번째) — 예전 호출부 호환용. 없으면 null */
  getCouponForVendor: (vendorId: string) => VendorCoupon | null;
  /** 쿠폰 id 로 정의 찾기 (받은 쿠폰 목록을 그릴 때) */
  getCouponDefinition: (couponId: string) => VendorCoupon | null;
  /** 활성 쿠폰이 있는 매장 id 집합 */
  couponVendorIds: Set<string>;
  /** 다시 읽기 */
  reload: () => Promise<void>;
}

const CouponsContext = createContext<CouponsContextValue | null>(null);

/** 쿠폰이 없는 매장에 돌려주는 고정 빈 배열 (참조 안정성을 위해 상수로 둡니다) */
const EMPTY_VENDOR_COUPONS: VendorCoupon[] = [];

function readCache(): SupabaseCoupon[] | null {
  try {
    const raw = window.sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; coupons?: unknown };
    if (!parsed || typeof parsed.at !== 'number' || !Array.isArray(parsed.coupons)) return null;
    if (Date.now() - parsed.at > CACHE_MAX_AGE_MS) return null;
    return parsed.coupons as SupabaseCoupon[];
  } catch {
    return null;
  }
}

function writeCache(coupons: SupabaseCoupon[]): void {
  try {
    window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), coupons }));
  } catch {
    // 저장소를 쓸 수 없으면 캐시 없이 동작
  }
}

/**
 * 매장 제휴 쿠폰(활성)을 사이트 전체에서 공유하는 프로바이더.
 * - 앱을 열 때 Supabase public.coupons 의 활성 쿠폰을 한 번 읽어 모두에게 나눠 줍니다.
 * - 로그인한 사용자는 public.coupon_claims 에서 본인이 받은 쿠폰·쿠폰 코드를 내려받아
 *   localStorage 와 합칩니다 (폰 ↔ PC 동기화, /coupons · /vendor/[id] 어디서든).
 * - 테이블이 아직 없거나 네트워크가 실패해도 빈 목록으로 조용히 동작합니다 (사이트는 절대 에러 없음).
 * - 관리자 페이지에서 쿠폰을 바꾸면 COUPONS_UPDATED_EVENT 로 바로 다시 읽습니다.
 */
export default function CouponsProvider({ children }: { children: ReactNode }) {
  const [coupons, setCoupons] = useState<SupabaseCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const mountedRef = useRef(true);
  const { user } = useAuth();
  /** 서버(public.coupon_claims)에서 내 받은 쿠폰을 내려받아 둔 사용자 id — 로그인·기기 이동 때 폰 ↔ PC 동기화 */
  const hydratedUserIdRef = useRef<string | null>(null);
  const lastHydrateAtRef = useRef(0);

  const reload = useCallback(async () => {
    const seq = ++requestSeq.current;
    const result = await fetchActiveCoupons();
    if (!mountedRef.current || seq !== requestSeq.current) return;
    setTableMissing(result.tableMissing);
    setError(result.error);
    if (!result.error) {
      setCoupons(result.coupons);
      writeCache(result.coupons);
    } else if (result.tableMissing) {
      // 테이블이 없다면 확실히 활성 쿠폰은 0개
      setCoupons([]);
    }
    setLoading(false);
  }, []);

  // 로그인한 사용자가 바뀌면(로그인 직후 포함) 서버의 내 쿠폰 기록을 localStorage 로 합칩니다.
  // 테이블이 아직 없거나 실패해도 조용히 지나갑니다 — localStorage 만으로 그대로 동작.
  useEffect(() => {
    const userId = user?.id ?? null;
    if (!userId) {
      hydratedUserIdRef.current = null;
      return;
    }
    if (hydratedUserIdRef.current === userId) return;
    hydratedUserIdRef.current = userId;
    lastHydrateAtRef.current = Date.now();
    void hydrateCouponClaims(userId);
  }, [user?.id]);

  // 다른 기기(폰 ↔ PC)에서 받거나 사용 완료한 쿠폰을, 이 화면으로 돌아왔을 때 다시 맞춥니다.
  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;
    const onFocus = () => {
      const now = Date.now();
      if (now - lastHydrateAtRef.current < 15000) return;
      lastHydrateAtRef.current = now;
      void hydrateCouponClaims(userId);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [user?.id]);

  useEffect(() => {
    mountedRef.current = true;
    // 1) 최근 캐시가 있으면 먼저 보여 줍니다
    const cached = readCache();
    if (cached) {
      setCoupons(cached);
      setLoading(false);
    }
    // 2) 네트워크로 최신 활성 쿠폰을 다시 확인합니다
    void reload();
    const onUpdated = () => {
      void reload();
    };
    window.addEventListener(COUPONS_UPDATED_EVENT, onUpdated);
    return () => {
      mountedRef.current = false;
      window.removeEventListener(COUPONS_UPDATED_EVENT, onUpdated);
    };
  }, [reload]);

  const { getCouponsForVendor, getCouponForVendor, getCouponDefinition, couponVendorIds } = useMemo(() => {
    const byVendor = new Map<string, VendorCoupon[]>();
    const byId = new Map<string, VendorCoupon>();
    /** 같은 쿠폰 id 는 한 번만 — 매장마다 여러 장의 쿠폰을 가질 수 있습니다 */
    const add = (def: VendorCoupon) => {
      if (byId.has(def.id)) return;
      byId.set(def.id, def);
      const list = byVendor.get(def.vendorId);
      if (list) list.push(def);
      else byVendor.set(def.vendorId, [def]);
    };
    // Supabase 활성 쿠폰이 우선 (최근 등록 순이라 매장에 여러 장이면 최신 쿠폰부터)
    for (const coupon of coupons) add(couponToVendorCoupon(coupon));
    // 코드 고정 쿠폰은 같은 id 가 아직 없을 때만 보충
    for (const def of VENDOR_COUPONS) add(def);
    return {
      getCouponsForVendor: (vendorId: string) => byVendor.get(vendorId) ?? EMPTY_VENDOR_COUPONS,
      getCouponForVendor: (vendorId: string) => byVendor.get(vendorId)?.[0] ?? null,
      getCouponDefinition: (couponId: string) => byId.get(couponId) ?? getStaticCouponById(couponId),
      couponVendorIds: new Set<string>(byVendor.keys()),
    };
  }, [coupons]);

  const value = useMemo<CouponsContextValue>(
    () => ({
      coupons,
      loading,
      tableMissing,
      error,
      getCouponsForVendor,
      getCouponForVendor,
      getCouponDefinition,
      couponVendorIds,
      reload,
    }),
    [
      coupons,
      loading,
      tableMissing,
      error,
      getCouponsForVendor,
      getCouponForVendor,
      getCouponDefinition,
      couponVendorIds,
      reload,
    ],
  );

  return <CouponsContext.Provider value={value}>{children}</CouponsContext.Provider>;
}

export function useCoupons(): CouponsContextValue {
  const context = useContext(CouponsContext);
  if (!context) throw new Error('useCoupons 는 CouponsProvider 안에서만 사용할 수 있습니다.');
  return context;
}
