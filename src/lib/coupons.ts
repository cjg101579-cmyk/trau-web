/**
 * 쿠폰 저장소 — 두 가지를 다룹니다.
 *
 * 1) 제휴 쿠폰 정의 (Supabase `public.coupons`)
 *    - 활성 쿠폰: 누구나 읽기 (is_active = true)
 *    - 관리자(/admin): 로그인한 cjg1015@nate.com 만 비활성 포함 전체 읽기·등록·수정·삭제
 *      → 실제 쓰기 권한은 Supabase RLS 정책이 막습니다. (supabase/coupons.sql)
 *    - 테이블이 아직 없거나(relation "public.coupons" does not exist) 네트워크가 실패해도
 *      사이트가 절대 에러 없이 동작하도록 항상 안전한 빈 배열로 폴백합니다.
 *
 * 2) 사용자별 받은 쿠폰(발급·사용 완료) — 브라우저 localStorage + Supabase `public.coupon_claims` 동기화.
 *    - 키: `atp:coupons:${userId}` (사용자마다 분리) — 화면은 항상 localStorage 로 즉시 반응(빠름)
 *    - 발급·사용 완료 때마다 `public.coupon_claims` 에도 기록해 폰 ↔ PC 가 같고,
 *      /admin '사용 현황' 에서 매장별 정산(발급·사용 건수·쿠폰 코드)을 확인할 수 있습니다.
 *    - `public.coupon_claims` 테이블이 아직 없거나 네트워크가 실패해도 localStorage 만으로 조용히 동작합니다.
 *    - 쿠폰 상태가 바뀌면 window 에 `trau:coupons-changed` 이벤트를 보내
 *      헤더 프로필의 '받은 쿠폰' 배지와 /coupons 화면이 바로 갱신됩니다.
 *    - 받은 쿠폰에는 발급 당시 매장명·쿠폰명 스냅샷이 있어, 관리자가 쿠폰을 중지·삭제해도
 *      이미 받은 티켓은 /coupons 에서 그대로 보입니다(제휴 쿠폰 배지).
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
  /** 다른 쿠폰과 중복 사용 가능 여부 (컬럼이 없으면 false 로 읽습니다) */
  allow_stacking: boolean;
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
  /** 다른 쿠폰과 중복 사용 가능 여부 — allow_stacking 컬럼이 생기기 전에는 자동으로 빼고 저장합니다 */
  allow_stacking?: boolean;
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
  /** allow_stacking 컬럼이 아직 없어서 중복 사용 설정만 빼고 저장했을 때 true */
  allowStackingUnsupported?: boolean;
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
    allowStacking: coupon.allow_stacking === true,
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
    allow_stacking: record.allow_stacking === true,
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

/* ───────────────────────── 관리자 전용 (RLS: cjg1015@nate.com) ───────────────────────── */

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

/** allow_stacking 컬럼이 아직 없을 때 나는 오류인지 (PGRST204 / schema cache) */
function isMissingStackingColumnError(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (!message.includes('allow_stacking')) return false;
  return code === 'PGRST204' || message.includes('schema cache') || message.includes('does not exist');
}

/** allow_stacking 컬럼이 아직 없으면 그 필드만 빼고 다시 보냅니다 */
function withoutStacking(input: Partial<CouponInput>): Partial<CouponInput> {
  const next: Partial<CouponInput> = { ...input };
  delete next.allow_stacking;
  return next;
}

export async function createCoupon(input: CouponInput): Promise<CouponMutationResult> {
  try {
    const supabase = getSupabase();
    let payload: CouponInput = input;
    let { data, error } = await supabase.from('coupons').insert(payload).select().single();
    let allowStackingUnsupported = false;
    if (error && payload.allow_stacking !== undefined && isMissingStackingColumnError(error)) {
      // Supabase SQL(coupon_enhancements.sql) 실행 전 — 중복 사용 설정만 빼고 저장
      payload = withoutStacking(payload) as CouponInput;
      allowStackingUnsupported = true;
      ({ data, error } = await supabase.from('coupons').insert(payload).select().single());
    }
    if (error) {
      const described = describeMutationError(error);
      return { coupon: null, ...described };
    }
    return { coupon: normalizeCouponRow(data), tableMissing: false, error: null, allowStackingUnsupported };
  } catch {
    return { coupon: null, tableMissing: false, error: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

export async function updateCoupon(id: string, input: Partial<CouponInput>): Promise<CouponMutationResult> {
  try {
    const supabase = getSupabase();
    let payload = input;
    let { data, error } = await supabase.from('coupons').update(payload).eq('id', id).select().single();
    let allowStackingUnsupported = false;
    if (error && payload.allow_stacking !== undefined && isMissingStackingColumnError(error)) {
      payload = withoutStacking(payload);
      allowStackingUnsupported = true;
      ({ data, error } = await supabase.from('coupons').update(payload).eq('id', id).select().single());
    }
    if (error) {
      const described = describeMutationError(error);
      return { coupon: null, ...described };
    }
    return { coupon: normalizeCouponRow(data), tableMissing: false, error: null, allowStackingUnsupported };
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

/** localStorage 에 저장되는 받은 쿠폰 1건 (쿠폰 정의가 사라져도 보이도록 스냅샷 포함) */
export interface ClaimedCoupon {
  couponId: string;
  /** 받은 시각 (ISO) */
  claimedAt: string;
  /** 사용 완료 시각 (ISO) — null 이면 아직 사용 전 (1회용) */
  usedAt: string | null;
  /** 매장에서 보여 주는 고유 코드 (예: ATP-8K4M9Q) */
  couponCode?: string;
  /** 만료 시각 (ISO, 발급일로부터 3개월 마지막 날 23:59:59) */
  expiresAt?: string;
  /** 발급 당시 매장 id 스냅샷 */
  vendorId?: string;
  /** 발급 당시 매장명 스냅샷 */
  vendorName?: string;
  /** 발급 당시 쿠폰 제목 스냅샷 */
  couponTitle?: string;
  /** 발급 당시 카카오 닉네임 스냅샷 (정산 확인용) */
  userName?: string;
  /** 발급 당시 이메일 스냅샷 (없으면 null) */
  userEmail?: string | null;
  /** 고객이 받은 쿠폰함에서 '목록에서 숨기기'를 누른 시각 (ISO) — null/없음이면 표시 중 */
  hiddenAt?: string | null;
}

/** 받은 쿠폰 + 쿠폰 정의(config)를 합친 화면용 모델 */
export interface ClaimedCouponView extends ClaimedCoupon {
  coupon: VendorCoupon;
  /** 발급일(claimedAt) + 3개월 — ISO 문자열 */
  expiresAt: string;
  /** 현재 시각이 유효기간(마지막 날)을 지났는지 */
  expired: boolean;
  /** 쿠폰 정의가 중지·삭제되어 발급 당시 스냅샷으로 보여 주는 중인지 */
  snapshotOnly?: boolean;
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
      const claimed: ClaimedCoupon = { couponId: record.couponId, claimedAt, usedAt };
      if (typeof record.couponCode === 'string' && record.couponCode) claimed.couponCode = record.couponCode;
      if (typeof record.expiresAt === 'string' && record.expiresAt) claimed.expiresAt = record.expiresAt;
      if (typeof record.vendorId === 'string' && record.vendorId) claimed.vendorId = record.vendorId;
      if (typeof record.vendorName === 'string' && record.vendorName) claimed.vendorName = record.vendorName;
      if (typeof record.couponTitle === 'string' && record.couponTitle) claimed.couponTitle = record.couponTitle;
      if (typeof record.userName === 'string' && record.userName) claimed.userName = record.userName;
      if (typeof record.userEmail === 'string' && record.userEmail) claimed.userEmail = record.userEmail;
      if (typeof record.hiddenAt === 'string' && record.hiddenAt) claimed.hiddenAt = record.hiddenAt;
      result.push(claimed);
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
 * 받은 쿠폰을 쿠폰 정의·발급일 기준 만료일과 함께.
 * lookup 을 넘기면 Supabase 활성 쿠폰까지 함께 찾습니다 (기본: 코드 고정 쿠폰).
 *
 * 쿠폰 정의가 사라졌을 때(관리자가 중지·삭제)에도 이미 받은 쿠폰은 사라지면 안 되므로
 * 발급 당시 스냅샷(매장명·쿠폰명·코드·발급일)으로 티켓을 그대로 보여 줍니다 (badge '제휴 쿠폰').
 */
export function getClaimedCouponViews(
  userId: string,
  now = new Date(),
  lookup: CouponLookup = getCouponById,
): ClaimedCouponView[] {
  const views: ClaimedCouponView[] = [];
  for (const claimed of getClaimedCoupons(userId)) {
    // 목록에서 숨긴 쿠폰은 /coupons·배지에서 빠집니다 (기록·정산·리뷰 자격·중복 발급 방지는 그대로)
    if (claimed.hiddenAt) continue;
    const coupon = lookup(claimed.couponId);
    const expiry = getCouponExpiryDate(claimed.claimedAt);
    const expiresAt = claimed.expiresAt ?? (expiry ?? new Date(claimed.claimedAt)).toISOString();
    const expired = isCouponExpired(claimed.claimedAt, now);
    if (coupon) {
      views.push({ ...claimed, coupon, expiresAt, expired });
      continue;
    }
    const vendorName = (claimed.vendorName ?? '').trim() || '제휴 매장';
    const title = (claimed.couponTitle ?? '').trim() || '제휴 쿠폰';
    views.push({
      ...claimed,
      coupon: {
        id: claimed.couponId,
        vendorId: claimed.vendorId ?? '',
        vendorName,
        title,
        badge: '제휴 쿠폰',
        maxDiscount: '',
        minPurchase: '',
        condition: '',
      },
      expiresAt,
      expired,
      snapshotOnly: true,
    });
  }
  return views;
}

/** 특정 쿠폰을 이 사용자가 받았는지 */
export function getClaimedCoupon(userId: string, couponId: string): ClaimedCoupon | null {
  if (!userId || !couponId) return null;
  return readRaw(userId).find((item) => item.couponId === couponId) ?? null;
}

/** 쿠폰 발급 때 함께 저장하는 스냅샷 (정산·삭제된 쿠폰 표시용) */
export interface ClaimCouponContext {
  vendorId?: string;
  vendorName?: string;
  couponTitle?: string;
  userName?: string | null;
  userEmail?: string | null;
}

function contextFields(context?: ClaimCouponContext): Partial<ClaimedCoupon> {
  const fields: Partial<ClaimedCoupon> = {};
  if (context?.vendorId) fields.vendorId = context.vendorId;
  if (context?.vendorName) fields.vendorName = context.vendorName;
  if (context?.couponTitle) fields.couponTitle = context.couponTitle;
  if (context?.userName) fields.userName = context.userName;
  if (context?.userEmail) fields.userEmail = context.userEmail;
  return fields;
}

/**
 * 쿠폰 받기 — 이미 받은 쿠폰이면 새로 만들지 않고 그대로 돌려줍니다.
 * localStorage 에 즉시 저장(화면 빠름)하고, public.coupon_claims 에도 조용히 올립니다.
 */
export function claimCoupon(userId: string, couponId: string, context?: ClaimCouponContext): ClaimedCoupon | null {
  if (!userId || !couponId) return null;
  const list = readRaw(userId);
  const existing = list.find((item) => item.couponId === couponId);
  if (existing) {
    const enriched: ClaimedCoupon = {
      ...existing,
      ...contextFields(context),
      couponCode: existing.couponCode ?? generateCouponCode(),
      expiresAt: existing.expiresAt ?? getCouponExpiryIso(existing.claimedAt),
    };
    const changed = JSON.stringify(enriched) !== JSON.stringify(existing);
    if (changed) {
      upsertLocalClaim(userId, enriched);
      // 예전에 로컬에만 있던 발급 건이면 이 기회에 서버에도 올려 둡니다
      if (enriched.vendorId && enriched.vendorName && enriched.couponTitle) {
        void pushClaimToServer(userId, enriched);
      }
    }
    return enriched;
  }
  const claimedAt = new Date().toISOString();
  const claimed: ClaimedCoupon = {
    couponId,
    claimedAt,
    usedAt: null,
    couponCode: generateCouponCode(),
    expiresAt: getCouponExpiryIso(claimedAt),
    ...contextFields(context),
  };
  writeRaw(userId, [...list, claimed]);
  notifyChanged();
  // 서버 기록은 화면을 막지 않도록 뒤에서 조용히 (실패해도 localStorage 로 계속 동작)
  void pushClaimToServer(userId, claimed);
  return claimed;
}

/**
 * 사용 완료 처리 — 1회용.
 * 이미 사용 완료된 쿠폰은 usedAt 을 바꾸지 않고 그대로 돌려줍니다 (되돌릴 수 없음).
 * 유효기간(발급일 + 3개월)이 지난 쿠폰도 사용 완료로 바꿀 수 없습니다.
 * public.coupon_claims 에도 used_at 을 기록해 /admin 사용 현황에 바로 잡힙니다.
 */
export function redeemCoupon(userId: string, couponId: string): ClaimedCoupon | null {
  if (!userId || !couponId) return null;
  const list = readRaw(userId);
  const index = list.findIndex((item) => item.couponId === couponId);
  if (index < 0) return null;
  const current = list[index];
  if (current.usedAt) return current;
  if (isCouponExpired(current.claimedAt)) return current;
  const usedAt = new Date().toISOString();
  const redeemed: ClaimedCoupon = { ...current, usedAt };
  const next = [...list];
  next[index] = redeemed;
  writeRaw(userId, next);
  notifyChanged();
  void redeemClaimOnServer(userId, couponId, usedAt);
  return redeemed;
}

/**
 * 받은 쿠폰을 목록에서 숨깁니다(소프트 숨김).
 * - localStorage 에 hiddenAt 을 남겨 /coupons 와 헤더 배지에서 즉시 빠지고,
 * - public.coupon_claims.hidden_by_user_at 에도 기록해 폰 ↔ PC 가 같습니다.
 * - 행 자체는 지우지 않아(삭제 요청 없음) 정산·리뷰 자격·중복 발급 방지는 그대로 유지됩니다.
 * - 아직 SQL(coupon_enhancements.sql) 실행 전이거나 네트워크가 실패해도 localStorage 숨김으로 계속 동작합니다.
 */
export function hideCoupon(userId: string, couponId: string): ClaimedCoupon | null {
  if (!userId || !couponId) return null;
  const list = readRaw(userId);
  const index = list.findIndex((item) => item.couponId === couponId);
  if (index < 0) return null;
  const current = list[index];
  if (current.hiddenAt) return current;
  const hiddenAt = new Date().toISOString();
  const hidden: ClaimedCoupon = { ...current, hiddenAt };
  const next = [...list];
  next[index] = hidden;
  writeRaw(userId, next);
  notifyChanged();
  void hideClaimOnServer(userId, couponId, hiddenAt);
  return hidden;
}

/** 받은 쿠폰 수 (프로필 배지 · /coupons 제목 옆 숫자) — 목록에서 숨긴 쿠폰은 세지 않습니다 */
export function countClaimedCoupons(userId: string, _lookup: CouponLookup = getCouponById): number {
  return readRaw(userId).filter((item) => !item.hiddenAt).length;
}

/** 아직 사용하지 않은 쿠폰 수 — 목록에서 숨긴 쿠폰은 세지 않습니다 */
export function countUnusedCoupons(userId: string, _lookup: CouponLookup = getCouponById): number {
  return readRaw(userId).filter((item) => !item.usedAt && !item.hiddenAt).length;
}

/* ───────────────────────── 발급·사용 추적 (Supabase public.coupon_claims) ───────────────────────── */

/** 매장에서 보여 주는 쿠폰 코드 접두어 */
export const COUPON_CODE_PREFIX = 'ATP-';
/** 쿠폰 코드 글자 — 헷갈리는 O·0·I·1 은 뺍니다 */
export const COUPON_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** 쿠폰 코드 본문 길이 (ATP- 뒤 6자) */
export const COUPON_CODE_LENGTH = 6;

/** `ATP-8K4M9Q` 같은 짧은 고유 코드를 만듭니다 (O/0/I/1 제외). */
export function generateCouponCode(): string {
  const alphabet = COUPON_CODE_ALPHABET;
  const bytes = new Uint8Array(COUPON_CODE_LENGTH);
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let body = '';
  for (let i = 0; i < COUPON_CODE_LENGTH; i += 1) body += alphabet[bytes[i] % alphabet.length];
  return `${COUPON_CODE_PREFIX}${body}`;
}

/** 발급일 + 3개월, 마지막 날 23:59:59.999 (기기 로컬) → ISO — public.coupon_claims.expires_at */
export function getCouponExpiryIso(claimedAt: string): string {
  const expiry = getCouponExpiryDate(claimedAt);
  if (!expiry) return new Date(claimedAt).toISOString();
  const endOfDay = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate(), 23, 59, 59, 999);
  return endOfDay.toISOString();
}

/** public.coupon_claims 테이블 1행 */
export interface CouponClaimRow {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  coupon_id: string;
  vendor_id: string;
  vendor_name: string;
  coupon_title: string;
  coupon_code: string;
  claimed_at: string;
  expires_at: string;
  used_at: string | null;
  /** 고객이 받은 쿠폰함에서 숨긴 시각 (컬럼이 없으면 null) */
  hidden_by_user_at?: string | null;
}

export interface CouponClaimsFetchResult {
  claims: CouponClaimRow[];
  /** public.coupon_claims 테이블이 아직 없을 때 true */
  tableMissing: boolean;
  error: string | null;
}

/** public.coupon_claims 테이블이 아직 없는지 판별합니다 (public.coupons 용 isCouponsTableMissing 과 같은 규칙). */
export function isCouponClaimsTableMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST205' || code === '42P01') {
    if (!message || message.includes('coupon_claims')) return true;
  }
  if (message.includes('coupon_claims') && (message.includes('does not exist') || message.includes('could not find'))) {
    return true;
  }
  return false;
}

function normalizeClaimRow(row: unknown): CouponClaimRow | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  if (!text(record.coupon_id) || !text(record.user_id)) return null;
  return {
    id: text(record.id),
    user_id: text(record.user_id),
    user_name: typeof record.user_name === 'string' ? record.user_name : null,
    user_email: typeof record.user_email === 'string' ? record.user_email : null,
    coupon_id: text(record.coupon_id),
    vendor_id: text(record.vendor_id),
    vendor_name: text(record.vendor_name),
    coupon_title: text(record.coupon_title),
    coupon_code: text(record.coupon_code),
    claimed_at: text(record.claimed_at),
    expires_at: text(record.expires_at),
    used_at: typeof record.used_at === 'string' && record.used_at ? record.used_at : null,
    hidden_by_user_at:
      typeof record.hidden_by_user_at === 'string' && record.hidden_by_user_at ? record.hidden_by_user_at : null,
  };
}

function normalizeClaimRows(data: unknown): CouponClaimRow[] {
  if (!Array.isArray(data)) return [];
  const list: CouponClaimRow[] = [];
  for (const row of data) {
    const normalized = normalizeClaimRow(row);
    if (normalized) list.push(normalized);
  }
  return list;
}

/** 내가 받은 쿠폰 기록 (로그인 사용자 본인 것만) — 폰 ↔ PC 동기화용 */
export async function fetchMyCouponClaims(userId: string): Promise<CouponClaimsFetchResult> {
  if (!userId) return { claims: [], tableMissing: false, error: null };
  try {
    const { data, error } = await getSupabase()
      .from('coupon_claims')
      .select('*')
      .eq('user_id', userId)
      .order('claimed_at', { ascending: false });
    if (error) {
      return { claims: [], tableMissing: isCouponClaimsTableMissing(error), error: error.message || '쿠폰 기록을 불러오지 못했어요.' };
    }
    return { claims: normalizeClaimRows(data), tableMissing: false, error: null };
  } catch (cause) {
    return {
      claims: [],
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '쿠폰 기록을 불러오지 못했어요.',
    };
  }
}

/** 관리자: 전체 발급·사용 기록 (RLS: cjg1015@nate.com 만 전체 읽기 허용) */
export async function fetchAllCouponClaims(): Promise<CouponClaimsFetchResult> {
  try {
    const { data, error } = await getSupabase()
      .from('coupon_claims')
      .select('*')
      .order('claimed_at', { ascending: false });
    if (error) {
      return { claims: [], tableMissing: isCouponClaimsTableMissing(error), error: error.message || '쿠폰 기록을 불러오지 못했어요.' };
    }
    return { claims: normalizeClaimRows(data), tableMissing: false, error: null };
  } catch (cause) {
    return {
      claims: [],
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '쿠폰 기록을 불러오지 못했어요.',
    };
  }
}

function claimRowToLocal(row: CouponClaimRow): ClaimedCoupon {
  const claim: ClaimedCoupon = {
    couponId: row.coupon_id,
    claimedAt: row.claimed_at,
    usedAt: row.used_at,
    couponCode: row.coupon_code,
    expiresAt: row.expires_at,
    vendorId: row.vendor_id,
    vendorName: row.vendor_name,
    couponTitle: row.coupon_title,
  };
  if (row.user_name) claim.userName = row.user_name;
  if (row.user_email) claim.userEmail = row.user_email;
  if (row.hidden_by_user_at) claim.hiddenAt = row.hidden_by_user_at;
  return claim;
}

/** 기존 기록에 서버 기록을 겹칩니다 — 비어 있는 서버 값이 로컬 값을 지우지 않게 */
function mergeClaim(existing: ClaimedCoupon | undefined, incoming: ClaimedCoupon): ClaimedCoupon {
  if (!existing) return incoming;
  const merged: ClaimedCoupon = { ...existing };
  if (incoming.couponCode) merged.couponCode = incoming.couponCode;
  if (incoming.claimedAt) merged.claimedAt = incoming.claimedAt;
  if (incoming.usedAt) merged.usedAt = incoming.usedAt;
  if (incoming.expiresAt) merged.expiresAt = incoming.expiresAt;
  if (incoming.vendorId) merged.vendorId = incoming.vendorId;
  if (incoming.vendorName) merged.vendorName = incoming.vendorName;
  if (incoming.couponTitle) merged.couponTitle = incoming.couponTitle;
  if (incoming.userName) merged.userName = incoming.userName;
  if (incoming.userEmail) merged.userEmail = incoming.userEmail;
  if (incoming.hiddenAt) merged.hiddenAt = incoming.hiddenAt;
  return merged;
}

function upsertLocalClaim(userId: string, claim: ClaimedCoupon): void {
  const list = readRaw(userId);
  const index = list.findIndex((item) => item.couponId === claim.couponId);
  const next = [...list];
  if (index >= 0) next[index] = mergeClaim(next[index], claim);
  else next.push(claim);
  writeRaw(userId, next);
  notifyChanged();
}

async function fetchSingleClaim(userId: string, couponId: string): Promise<CouponClaimRow | null> {
  try {
    const { data, error } = await getSupabase()
      .from('coupon_claims')
      .select('*')
      .eq('user_id', userId)
      .eq('coupon_id', couponId)
      .maybeSingle();
    if (error) return null;
    return normalizeClaimRow(data);
  } catch {
    return null;
  }
}

const inFlightClaims = new Set<string>();

/**
 * 발급 기록 1건을 public.coupon_claims 에 올립니다.
 * - 이미 있으면(다른 기기에서 받음, 23505) 서버 행을 가져와 로컬에 맞춰 폰 ↔ PC 코드를 같게 합니다.
 * - 테이블이 없거나 실패하면 조용히 null — localStorage 로 계속 동작합니다.
 */
async function pushClaimToServer(
  userId: string,
  claim: ClaimedCoupon,
): Promise<{ tableMissing: boolean; error: string | null }> {
  if (!userId || !claim.couponId) return { tableMissing: false, error: null };
  if (!claim.vendorId || !claim.vendorName || !claim.couponTitle) return { tableMissing: false, error: null };
  const key = `${userId}:${claim.couponId}`;
  if (inFlightClaims.has(key)) return { tableMissing: false, error: null };
  inFlightClaims.add(key);
  try {
    let code = claim.couponCode || generateCouponCode();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const payload = {
        user_id: userId,
        user_name: claim.userName ?? null,
        user_email: claim.userEmail ?? null,
        coupon_id: claim.couponId,
        vendor_id: claim.vendorId,
        vendor_name: claim.vendorName,
        coupon_title: claim.couponTitle,
        coupon_code: code,
        claimed_at: claim.claimedAt,
        expires_at: claim.expiresAt ?? getCouponExpiryIso(claim.claimedAt),
        // RLS: insert 는 used_at is null 만 허용 — 사용 완료 건은 아래에서 update 로 기록
        used_at: null,
      };
      const { data, error } = await getSupabase().from('coupon_claims').insert(payload).select();
      if (!error) {
        const row = Array.isArray(data) ? normalizeClaimRow(data[0]) : null;
        if (row) upsertLocalClaim(userId, { ...claimRowToLocal(row), usedAt: claim.usedAt, hiddenAt: claim.hiddenAt ?? null });
        if (claim.usedAt) await redeemClaimOnServer(userId, claim.couponId, claim.usedAt);
        if (claim.hiddenAt) await hideClaimOnServer(userId, claim.couponId, claim.hiddenAt);
        return { tableMissing: false, error: null };
      }
      const errorRecord = error as { code?: string | null; message?: string | null; details?: string | null };
      const detail = `${errorRecord.message ?? ''} ${errorRecord.details ?? ''}`.toLowerCase();
      if (errorRecord.code === '23505' && detail.includes('coupon_code')) {
        // 코드가 우연히 겹침 — 새 코드로 한 번 더 시도
        code = generateCouponCode();
        const local = readRaw(userId).find((item) => item.couponId === claim.couponId);
        if (local) upsertLocalClaim(userId, { ...local, couponCode: code });
        continue;
      }
      if (errorRecord.code === '23505') {
        // 한 사용자당 쿠폰 1장 — 이미 받은 기록이니 서버 행을 그대로 가져와 맞춥니다
        const existing = await fetchSingleClaim(userId, claim.couponId);
        if (existing) {
          upsertLocalClaim(userId, claimRowToLocal(existing));
          if (claim.hiddenAt && !existing.hidden_by_user_at) {
            await hideClaimOnServer(userId, claim.couponId, claim.hiddenAt);
          }
        }
        return { tableMissing: false, error: null };
      }
      if (isCouponClaimsTableMissing(error)) return { tableMissing: true, error: null };
      return { tableMissing: false, error: error.message ?? '발급 기록을 저장하지 못했어요.' };
    }
    return { tableMissing: false, error: null };
  } catch (cause) {
    return { tableMissing: false, error: cause instanceof Error ? cause.message : null };
  } finally {
    inFlightClaims.delete(key);
  }
}

/** 사용 완료 시각을 public.coupon_claims 에 기록 (used_at is null 인 내 행만, 1회용) */
async function redeemClaimOnServer(
  userId: string,
  couponId: string,
  usedAt: string,
): Promise<{ tableMissing: boolean; error: string | null }> {
  if (!userId || !couponId) return { tableMissing: false, error: null };
  try {
    const { data, error } = await getSupabase()
      .from('coupon_claims')
      .update({ used_at: usedAt })
      .eq('user_id', userId)
      .eq('coupon_id', couponId)
      .is('used_at', null)
      .select();
    if (error) {
      if (isCouponClaimsTableMissing(error)) return { tableMissing: true, error: null };
      return { tableMissing: false, error: error.message ?? null };
    }
    if (Array.isArray(data) && data.length > 0) {
      const row = normalizeClaimRow(data[0]);
      if (row) upsertLocalClaim(userId, claimRowToLocal(row));
      return { tableMissing: false, error: null };
    }
    // 바뀐 행 0개 — 다른 기기에서 이미 사용했거나, 아직 서버에 발급 행이 없는 경우
    const existing = await fetchSingleClaim(userId, couponId);
    if (existing) {
      upsertLocalClaim(userId, claimRowToLocal(existing));
      return { tableMissing: false, error: null };
    }
    const local = readRaw(userId).find((item) => item.couponId === couponId);
    if (local && local.vendorId && local.vendorName && local.couponTitle) {
      await pushClaimToServer(userId, { ...local, usedAt });
    }
    return { tableMissing: false, error: null };
  } catch (cause) {
    return { tableMissing: false, error: cause instanceof Error ? cause.message : null };
  }
}

/** hidden_by_user_at 컬럼이 아직 없을 때 나는 오류인지 (PGRST204 / schema cache) */
function isMissingHiddenColumnError(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST204' && message.includes('hidden_by_user_at')) return true;
  return message.includes('hidden_by_user_at') && (message.includes('schema cache') || message.includes('does not exist'));
}

/**
 * 숨김 시각을 public.coupon_claims 에 기록 (hidden_by_user_at is null 인 내 행만, 한 방향).
 * - SQL(coupon_enhancements.sql) 실행 전이면 컬럼이 없어 조용히 건너뜁니다 (localStorage 숨김으로 동작).
 * - DELETE 는 하지 않습니다.
 */
async function hideClaimOnServer(
  userId: string,
  couponId: string,
  hiddenAt: string,
): Promise<{ tableMissing: boolean; columnMissing: boolean; error: string | null }> {
  if (!userId || !couponId) return { tableMissing: false, columnMissing: false, error: null };
  try {
    const { data, error } = await getSupabase()
      .from('coupon_claims')
      .update({ hidden_by_user_at: hiddenAt })
      .eq('user_id', userId)
      .eq('coupon_id', couponId)
      .is('hidden_by_user_at', null)
      .select();
    if (error) {
      if (isCouponClaimsTableMissing(error)) return { tableMissing: true, columnMissing: false, error: null };
      if (isMissingHiddenColumnError(error)) return { tableMissing: false, columnMissing: true, error: null };
      return { tableMissing: false, columnMissing: false, error: error.message ?? null };
    }
    if (Array.isArray(data) && data.length > 0) {
      const row = normalizeClaimRow(data[0]);
      if (row) upsertLocalClaim(userId, claimRowToLocal(row));
    }
    return { tableMissing: false, columnMissing: false, error: null };
  } catch (cause) {
    return { tableMissing: false, columnMissing: false, error: cause instanceof Error ? cause.message : null };
  }
}

export interface CouponClaimsHydrateResult {
  tableMissing: boolean;
  error: string | null;
  /** 서버에서 새로/업데이트해 합친 건수 */
  merged: number;
  /** 로컬에만 있어 서버로 올린 건수 */
  pushed: number;
}

/**
 * 로그인 사용자의 받은 쿠폰을 서버(public.coupon_claims)에서 내려받아 localStorage 와 합칩니다.
 * - 폰 ↔ PC 어느 기기에서 봐도 같은 쿠폰·같은 쿠폰 코드가 보입니다.
 * - 로컬에만 있던 과거 발급 건(스냅샷이 있는 것)은 서버로 올려 현황에 잡히게 합니다.
 * - 테이블이 없어도 절대 throw 하지 않습니다.
 */
export async function hydrateCouponClaims(userId: string): Promise<CouponClaimsHydrateResult> {
  if (!userId) return { tableMissing: false, error: null, merged: 0, pushed: 0 };
  const result = await fetchMyCouponClaims(userId);
  if (result.error) {
    return { tableMissing: result.tableMissing, error: result.tableMissing ? null : result.error, merged: 0, pushed: 0 };
  }
  const next = new Map<string, ClaimedCoupon>();
  for (const item of readRaw(userId)) next.set(item.couponId, item);
  const remoteIds = new Set<string>();
  const toHideOnServer: { couponId: string; hiddenAt: string }[] = [];
  let changed = false;
  let merged = 0;
  for (const row of result.claims) {
    remoteIds.add(row.coupon_id);
    const existing = next.get(row.coupon_id);
    const combined = mergeClaim(existing, claimRowToLocal(row));
    if (combined.hiddenAt && !row.hidden_by_user_at) {
      // 다른 기기에서 로컬로만 숨긴 상태 — 서버에도 숨김 시각을 남깁니다
      toHideOnServer.push({ couponId: row.coupon_id, hiddenAt: combined.hiddenAt });
    }
    if (!existing || JSON.stringify(existing) !== JSON.stringify(combined)) {
      next.set(row.coupon_id, combined);
      changed = true;
      merged += 1;
    }
  }
  const toPush: ClaimedCoupon[] = [];
  for (const claim of next.values()) {
    if (remoteIds.has(claim.couponId)) continue;
    if (!claim.vendorId || !claim.vendorName || !claim.couponTitle) continue;
    let ready = claim;
    if (!claim.couponCode) {
      ready = { ...claim, couponCode: generateCouponCode(), expiresAt: claim.expiresAt ?? getCouponExpiryIso(claim.claimedAt) };
      next.set(claim.couponId, ready);
      changed = true;
    }
    toPush.push(ready);
  }
  if (changed) {
    writeRaw(userId, [...next.values()]);
    notifyChanged();
  }
  for (const target of toHideOnServer) {
    await hideClaimOnServer(userId, target.couponId, target.hiddenAt);
  }
  let pushed = 0;
  for (const claim of toPush) {
    const pushResult = await pushClaimToServer(userId, claim);
    if (pushResult.error === null && !pushResult.tableMissing) pushed += 1;
  }
  return { tableMissing: false, error: null, merged, pushed };
}

/** 쿠폰 코드가 없는 예전 발급 건에 코드를 채워 넣습니다 (화면에 코드를 항상 보여 주기 위해). */
export function ensureCouponCodes(userId: string): void {
  if (!userId) return;
  const list = readRaw(userId);
  let changed = false;
  const next = list.map((item) => {
    if (item.couponCode) return item;
    changed = true;
    return { ...item, couponCode: generateCouponCode(), expiresAt: item.expiresAt ?? getCouponExpiryIso(item.claimedAt) };
  });
  if (changed) {
    writeRaw(userId, next);
    notifyChanged();
  }
}
