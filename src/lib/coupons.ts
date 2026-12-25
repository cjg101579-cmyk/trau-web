/**
 * 사용자별 받은 쿠폰(발급·사용 완료) 저장소 — 브라우저 localStorage 전용, 서버 전송 없음.
 * - 키: `atp:coupons:${userId}` (사용자마다 분리)
 * - 쿠폰 상태가 바뀌면 window 에 `trau:coupons-changed` 이벤트를 보내
 *   헤더 프로필의 '받은 쿠폰' 배지와 /coupons 화면이 바로 갱신됩니다.
 */
import { getCouponById, type VendorCoupon } from '@/config/coupons';

export const COUPONS_STORAGE_PREFIX = 'atp:coupons:';
/** 받은 쿠폰 상태가 바뀔 때 window 에 발생하는 이벤트 이름 */
export const COUPONS_CHANGED_EVENT = 'trau:coupons-changed';
/** 쿠폰 유효기간 — 발급일로부터 3개월 (마지막 날 당일까지 유효) */
export const COUPON_VALID_MONTHS = 3;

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

/** 받은 쿠폰을 쿠폰 정의·발급일 기준 만료일과 함께 — 정의가 사라진 쿠폰은 제외 */
export function getClaimedCouponViews(userId: string, now = new Date()): ClaimedCouponView[] {
  const views: ClaimedCouponView[] = [];
  for (const claimed of getClaimedCoupons(userId)) {
    const coupon = getCouponById(claimed.couponId);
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
export function countClaimedCoupons(userId: string): number {
  return readRaw(userId).filter((item) => getCouponById(item.couponId)).length;
}

/** 아직 사용하지 않은 쿠폰 수 — 정의가 사라진 쿠폰은 제외 */
export function countUnusedCoupons(userId: string): number {
  return readRaw(userId).filter((item) => !item.usedAt && getCouponById(item.couponId)).length;
}
