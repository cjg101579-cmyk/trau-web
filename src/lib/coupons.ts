/**
 * 쿠폰 저장소 — 두 가지를 다룹니다.
 *
 * 1) 제휴 쿠폰 정의 (Supabase `public.coupons`)
 *    - 활성 쿠폰: 누구나 읽기 (is_active = true)
 *    - 관리자(/admin): 로그인한 cjg101579@gmail.com 만 비활성 포함 전체 읽기·등록·수정·삭제
 *      → 실제 쓰기 권한은 Supabase RLS 정책이 막습니다. (supabase/coupons.sql)
 *    - 테이블이 아직 없거나(relation "public.coupons" does not exist) 네트워크가 실패해도
 *      사이트가 절대 에러 없이 동작하도록 항상 안전한 빈 배열로 폴백합니다.
 *
 * 2) 사용자별 받은 쿠폰(발급·사용 완료) — 브라우저 localStorage 전용, 서버 전송 없음.
 *    - 키: `atp:coupons:${userId}` (사용자마다 분리)
 *    - 쿠폰 상태가 바뀌면 window 에 `trau:coupons-changed` 이벤트를 보내
 *      헤더 프로필의 '받은 쿠폰' 배지와 /coupons 화면이 바로 갱신됩니다.
 */
import { getCouponById, type VendorCoupon } from '@/config/coupons';
import { getSupabase } from './supabase';

export const COUPONS_STORAGE_PREFIX = 'atp:coupons:';
/** 받은 쿠폰 상태가 바뀔 때 window 에 발생하는 이벤트 이름 */
export const COUPONS_CHANGED_EVENT = 'trau:coupons-changed';
/** 관리자가 쿠폰을 등록·수정·중지·삭제했을 때 사이트 전체가 활성 쿠폰을 다시 읽도록 알리는 이벤트 */
export const COUPONS_UPDATED_EVENT = 'trau:coupons-updated';
/** 쿠폰 유효기간 — 발급일로부터 3개월 (마지막 날 당일까지 유효) */
export const COUPON_VALID_MONTHS = 3;
/** 고정 안내 문구 */
export const COUPON_VALIDITY_TEXT = '발급일로부터 3개월';

/* ───────────────────────── 제휴 쿠폰 정의 (Supabase public.coupons) ───────────────────────── */

export type CouponBenefitType = 'amount' | 'percent' | 'gift';

/** public.coupons 테이블 1행 */
export interface SupabaseCoupon {
  id: string;
  vendor_id: string;
  vendor_name: string;
  benefit_type: CouponBenefitType;
  /** amount(원) / percent(%) 일 때의 할인 값. gift 이면 null */
  discount_value: number | null;
  /** gift 일 때의 증정품 이름 */
  gift_label: string | null;
  title: string;
  min_spend: number | null;
  max_discount: number | null;
  conditions: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** 관리자 페이지가 등록·수정할 때 보내는 값 */
export interface CouponInput {
  vendor_id: string;
  vendor_name: string;
  benefit_type: CouponBenefitType;
  discount_value: number | null;
  gift_label: string | null;
  title: string;
  min_spend: number | null;
  max_discount: number | null;
  conditions: string | null;
  is_active: boolean;
}

export interface CouponsFetchResult {
  coupons: SupabaseCoupon[];
  /** public.coupons 테이블이 아직 없을 때 true */
  tableMissing: boolean;
  error: string | null;
}

export interface CouponMutationResult {
  coupon: SupabaseCoupon | null;
  tableMissing: boolean;
  error: string | null;
}

type SupabaseErrorLike = { code?: string | null; message?: string | null } | null | undefined;

/**
 * public.coupons 테이블이 아직 없는지 판별합니다.
 * - PGRST205: "Could not find the table 'public.coupons' in the schema cache"
 * - 42P01: "relation \"public.coupons\" does not exist"
 */
export function isCouponsTableMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST205' || code === '42P01') return true;
  if (message.includes('public.coupons') && (message.includes('does not exist') || message.includes('could not find'))) {
    return true;
  }
  if (message.includes('relation') && message.includes('coupons') && message.includes('does not exist')) return true;
  return false;
}

/** 숫자에 천 단위 콤마 — SSR·CSR 환경 차이가 없도록 직접 계산합니다 */
export function formatNumber(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 금액 표기 — 예: 50000 → `50,000원` */
export function formatWon(value: number | null | undefined): string {
  const digits = formatNumber(value);
  return digits ? `${digits}원` : '';
}

export interface CouponBenefitText {
  /** 짧은 라벨: `10% 할인` / `10,000원 할인` / `증정품` */
  badge: string;
  /** 한 줄 요약: `10% 할인 (최대 50,000원)` / `10,000원 할인` / `수제 보타이 증정` */
  summary: string;
  /** /coupons 티켓 첫 행 제목 */
  benefitLabel: string;
  /** /coupons 티켓 첫 행 값 */
  maxDiscount: string;
}

/** Supabase 쿠폰의 혜택을 화면 문구로 바꿉니다. */
export function describeCouponBenefit(
  coupon: Pick<SupabaseCoupon, 'benefit_type' | 'discount_value' | 'gift_label' | 'max_discount'>,
): CouponBenefitText {
  const value = coupon.discount_value;
  if (coupon.benefit_type === 'gift') {
    const gift = (coupon.gift_label ?? '').trim();
    return {
      badge: '증정품',
      summary: gift ? `${gift} 증정` : '증정품 증정',
      benefitLabel: '증정품',
      maxDiscount: gift || '증정품',
    };
  }
  if (coupon.benefit_type === 'percent') {
    const percent = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    const badge = `${formatNumber(percent)}% 할인`;
    const max = coupon.max_discount;
    if (typeof max === 'number' && max > 0) {
      return {
        badge,
        summary: `${badge} (최대 ${formatWon(max)})`,
        benefitLabel: '최대 할인',
        maxDiscount: `최대 ${formatWon(max)}`,
      };
    }
    return { badge, summary: badge, benefitLabel: '할인율', maxDiscount: `${formatNumber(percent)}%` };
  }
  // amount
  const won = formatWon(value);
  const badge = won ? `${won} 할인` : '금액 할인';
  return { badge, summary: badge, benefitLabel: '할인 금액', maxDiscount: won || '-' };
}

/** Supabase 쿠폰 1행 → 사이트 공용 VendorCoupon */
export function couponToVendorCoupon(coupon: SupabaseCoupon): VendorCoupon {
  const benefit = describeCouponBenefit(coupon);
  const minSpend = coupon.min_spend;
  const conditions = (coupon.conditions ?? '').trim();
  return {
    id: coupon.id,
    vendorId: coupon.vendor_id,
    vendorName: coupon.vendor_name,
    title: coupon.title,
    badge: benefit.badge,
    summary: benefit.summary,
    maxDiscount: benefit.maxDiscount,
    benefitLabel: benefit.benefitLabel,
    minPurchase: typeof minSpend === 'number' && minSpend > 0 ? `${formatWon(minSpend)} 이상` : '제한 없음',
    condition: conditions || '별도 조건 없음',
  };
}

function normalizeCouponRow(row: unknown): SupabaseCoupon | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  if (typeof record.id !== 'string' || !record.id) return null;
  if (typeof record.vendor_id !== 'string' || !record.vendor_id) return null;
  if (typeof record.title !== 'string') return null;
  const benefitType: CouponBenefitType =
    record.benefit_type === 'percent' || record.benefit_type === 'gift' ? record.benefit_type : 'amount';
  const numOrNull = (value: unknown): number | null => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
    return null;
  };
  return {
    id: record.id,
    vendor_id: record.vendor_id,
    vendor_name: typeof record.vendor_name === 'string' ? record.vendor_name : '',
    benefit_type: benefitType,
    discount_value: numOrNull(record.discount_value),
    gift_label: typeof record.gift_label === 'string' ? record.gift_label : null,
    title: record.title,
    min_spend: numOrNull(record.min_spend),
    max_discount: numOrNull(record.max_discount),
    conditions: typeof record.conditions === 'string' ? record.conditions : null,
    is_active: record.is_active !== false,
    created_at: typeof record.created_at === 'string' ? record.created_at : '',
    updated_at: typeof record.updated_at === 'string' ? record.updated_at : '',
  };
}

function normalizeCouponRows(data: unknown): SupabaseCoupon[] {
  if (!Array.isArray(data)) return [];
  const list: SupabaseCoupon[] = [];
  for (const row of data) {
    const normalized = normalizeCouponRow(row);
    if (normalized) list.push(normalized);
  }
  return list;
}

/**
 * 활성 쿠폰(is_active = true)을 읽습니다.
 * 절대 throw 하지 않습니다 — 실패하면 빈 배열 + tableMissing/error 를 돌려줍니다.
 */
export async function fetchActiveCoupons(): Promise<CouponsFetchResult> {
  try {
    const { data, error } = await getSupabase()
      .from('coupons')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });
    if (error) {
      return { coupons: [], tableMissing: isCouponsTableMissing(error), error: error.message || '쿠폰을 불러오지 못했어요.' };
    }
    return { coupons: normalizeCouponRows(data), tableMissing: false, error: null };
  } catch (cause) {
    return {
      coupons: [],
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '쿠폰을 불러오지 못했어요.',
    };
  }
}

/* ───────────────────────── 관리자 전용 (RLS: cjg101579@gmail.com) ───────────────────────── */

/** 관리자: 비활성 포함 전체 쿠폰 (최근 등록 순) */
export async function fetchAllCoupons(): Promise<CouponsFetchResult> {
  try {
    const { data, error } = await getSupabase()
      .from('coupons')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      return { coupons: [], tableMissing: isCouponsTableMissing(error), error: error.message || '쿠폰을 불러오지 못했어요.' };
    }
    return { coupons: normalizeCouponRows(data), tableMissing: false, error: null };
  } catch (cause) {
    return {
      coupons: [],
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '쿠폰을 불러오지 못했어요.',
    };
  }
}

function describeMutationError(error: SupabaseErrorLike): { tableMissing: boolean; error: string } {
  if (isCouponsTableMissing(error)) {
    return { tableMissing: true, error: 'Supabase SQL 실행 전이에요.' };
  }
  const code = (error?.code ?? '').trim();
  const message = (error?.message ?? '').toLowerCase();
  if (code === '42501' || message.includes('row-level security')) {
    return { tableMissing: false, error: '관리자 권한이 없어 저장하지 못했어요. 관리자 계정으로 다시 로그인해 주세요.' };
  }
  if (code === 'PGRST116') {
    return { tableMissing: false, error: '쿠폰을 찾을 수 없거나 변경 권한이 없어요.' };
  }
  return { tableMissing: false, error: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.' };
}

export async function createCoupon(input: CouponInput): Promise<CouponMutationResult> {
  try {
    const { data, error } = await getSupabase().from('coupons').insert(input).select().single();
    if (error) {
      const described = describeMutationError(error);
      return { coupon: null, ...described };
    }
    return { coupon: normalizeCouponRow(data), tableMissing: false, error: null };
  } catch {
    return { coupon: null, tableMissing: false, error: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

export async function updateCoupon(id: string, input: Partial<CouponInput>): Promise<CouponMutationResult> {
  try {
    const { data, error } = await getSupabase().from('coupons').update(input).eq('id', id).select().single();
    if (error) {
      const described = describeMutationError(error);
      return { coupon: null, ...described };
    }
    return { coupon: normalizeCouponRow(data), tableMissing: false, error: null };
  } catch {
    return { coupon: null, tableMissing: false, error: '수정하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

export async function setCouponActive(id: string, isActive: boolean): Promise<CouponMutationResult> {
  return updateCoupon(id, { is_active: isActive });
}

export async function deleteCoupon(id: string): Promise<{ tableMissing: boolean; error: string | null }> {
  try {
    const { error } = await getSupabase().from('coupons').delete().eq('id', id);
    if (error) {
      const described = describeMutationError(error);
      return { tableMissing: described.tableMissing, error: described.error };
    }
    return { tableMissing: false, error: null };
  } catch {
    return { tableMissing: false, error: '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

/** 쿠폰이 바뀌었음을 사이트 전체(활성 쿠폰 로더)에 알립니다 */
export function notifyCouponsUpdated(): void {
  try {
    window.dispatchEvent(new Event(COUPONS_UPDATED_EVENT));
  } catch {
    // 무시
  }
}

/* ───────────────────────── 사용자별 받은 쿠폰 (localStorage) ───────────────────────── */

/** localStorage 에 저장되는 받은 쿠폰 1건 */
export interface ClaimedCoupon {
  couponId: string;
  /** 받은 시각 (ISO) */
  claimedAt: string;
  /** 사용 완료 시각 (ISO) — null 이면 아직 사용 전 (1회용) */
  usedAt: string | null;
}

/** 받은 쿠폰 + 쿠폰 정의(config)를 합친 화면용 모델 */
export interface ClaimedCouponView extends ClaimedCoupon {
  coupon: VendorCoupon;
  /** 발급일(claimedAt) + 3개월 — ISO 문자열 */
  expiresAt: string;
  /** 현재 시각이 유효기간(마지막 날)을 지났는지 */
  expired: boolean;
}

/** 쿠폰 id → 정의 찾기 (기본: 코드 고정 쿠폰) */
export type CouponLookup = (couponId: string) => VendorCoupon | null;

/** 월 더하기 — 말일이 짧은 달이면 그 달 마지막 날로 맞춥니다 (예: 1/31 + 1개월 → 2/28). */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

/** 발급일(claimedAt) + 3개월이 되는 날 (그날 23:59:59까지 유효) */
export function getCouponExpiryDate(claimedAt: string): Date | null {
  const claimed = new Date(claimedAt);
  if (Number.isNaN(claimed.getTime())) return null;
  return addMonths(claimed, COUPON_VALID_MONTHS);
}

/** 발급일 + 3개월 유효기간이 지났는지 (만료일 당일까지는 유효) */
export function isCouponExpired(claimedAt: string, now = new Date()): boolean {
  const expiry = getCouponExpiryDate(claimedAt);
  if (!expiry) return false;
  const endOfDay = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate(), 23, 59, 59, 999);
  return now.getTime() > endOfDay.getTime();
}

function storageKey(userId: string): string {
  return `${COUPONS_STORAGE_PREFIX}${userId}`;
}

function storageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function notifyChanged(): void {
  try {
    window.dispatchEvent(new Event(COUPONS_CHANGED_EVENT));
  } catch {
    // 무시: 이벤트 전달 실패해도 저장은 끝났습니다.
  }
}

function readRaw(userId: string): ClaimedCoupon[] {
  if (!userId || !storageAvailable()) return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: ClaimedCoupon[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      if (typeof record.couponId !== 'string' || !record.couponId) continue;
      const claimedAt = typeof record.claimedAt === 'string' && record.claimedAt ? record.claimedAt : new Date().toISOString();
      const usedAt = typeof record.usedAt === 'string' && record.usedAt ? record.usedAt : null;
      result.push({ couponId: record.couponId, claimedAt, usedAt });
    }
    return result;
  } catch {
    // 저장소 접근이 막혔거나 값이 깨진 경우 빈 목록으로 동작
    return [];
  }
}

function writeRaw(userId: string, list: ClaimedCoupon[]): void {
  if (!userId || !storageAvailable()) return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(list));
  } catch {
    // 무시: 저장 실패해도 화면은 계속 동작
  }
}

/** 이 사용자가 받은 쿠폰 전체 (최근에 받은 순) */
export function getClaimedCoupons(userId: string): ClaimedCoupon[] {
  return readRaw(userId).sort((a, b) => b.claimedAt.localeCompare(a.claimedAt));
}

/**
 * 받은 쿠폰을 쿠폰 정의·발급일 기준 만료일과 함께 — 정의가 사라진 쿠폰은 제외.
 * lookup 을 넘기면 Supabase 활성 쿠폰까지 함께 찾습니다 (기본: 코드 고정 쿠폰).
 */
export function getClaimedCouponViews(
  userId: string,
  now = new Date(),
  lookup: CouponLookup = getCouponById,
): ClaimedCouponView[] {
  const views: ClaimedCouponView[] = [];
  for (const claimed of getClaimedCoupons(userId)) {
    const coupon = lookup(claimed.couponId);
    if (!coupon) continue;
    const expiry = getCouponExpiryDate(claimed.claimedAt);
    views.push({
      ...claimed,
      coupon,
      expiresAt: (expiry ?? new Date(claimed.claimedAt)).toISOString(),
      expired: isCouponExpired(claimed.claimedAt, now),
    });
  }
  return views;
}

/** 특정 쿠폰을 이 사용자가 받았는지 */
export function getClaimedCoupon(userId: string, couponId: string): ClaimedCoupon | null {
  if (!userId || !couponId) return null;
  return readRaw(userId).find((item) => item.couponId === couponId) ?? null;
}

/** 쿠폰 받기 — 이미 받은 쿠폰이면 새로 만들지 않고 그대로 돌려줍니다. */
export function claimCoupon(userId: string, couponId: string): ClaimedCoupon | null {
  if (!userId || !couponId) return null;
  const list = readRaw(userId);
  const existing = list.find((item) => item.couponId === couponId);
  if (existing) return existing;
  const claimed: ClaimedCoupon = {
    couponId,
    claimedAt: new Date().toISOString(),
    usedAt: null,
  };
  writeRaw(userId, [...list, claimed]);
  notifyChanged();
  return claimed;
}

/**
 * 사용 완료 처리 — 1회용.
 * 이미 사용 완료된 쿠폰은 usedAt 을 바꾸지 않고 그대로 돌려줍니다 (되돌릴 수 없음).
 * 유효기간(발급일 + 3개월)이 지난 쿠폰도 사용 완료로 바꿀 수 없습니다.
 */
export function redeemCoupon(userId: string, couponId: string): ClaimedCoupon | null {
  if (!userId || !couponId) return null;
  const list = readRaw(userId);
  const index = list.findIndex((item) => item.couponId === couponId);
  if (index < 0) return null;
  const current = list[index];
  if (current.usedAt) return current;
  if (isCouponExpired(current.claimedAt)) return current;
  const redeemed: ClaimedCoupon = { ...current, usedAt: new Date().toISOString() };
  const next = [...list];
  next[index] = redeemed;
  writeRaw(userId, next);
  notifyChanged();
  return redeemed;
}

/** 받은 쿠폰 수 (프로필 배지 · /coupons 제목 옆 숫자) — 정의가 사라진 쿠폰은 제외 */
export function countClaimedCoupons(userId: string, lookup: CouponLookup = getCouponById): number {
  return readRaw(userId).filter((item) => lookup(item.couponId)).length;
}

/** 아직 사용하지 않은 쿠폰 수 — 정의가 사라진 쿠폰은 제외 */
export function countUnusedCoupons(userId: string, lookup: CouponLookup = getCouponById): number {
  return readRaw(userId).filter((item) => !item.usedAt && lookup(item.couponId)).length;
}
