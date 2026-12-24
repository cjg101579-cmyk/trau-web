/**
 * 매장별 제휴 쿠폰 정의.
 * - 지금은 샘플 1건(제이케이 옴므 · 플레이스ID 20579016)만 등록되어 있고,
 *   나머지 매장은 제휴 쿠폰이 없습니다.
 * - 사용자별 발급·사용 완료 상태는 src/lib/coupons.ts(localStorage)에서 관리합니다.
 */
export interface VendorCoupon {
  id: string;
  vendorId: string;
  vendorName: string;
  title: string;
  badge: string;
  maxDiscount: string;
  minPurchase: string;
  condition: string;
  /** 유효기간 마지막 날 (YYYY-MM-DD) */
  expiresAt: string;
}

export const VENDOR_COUPONS: readonly VendorCoupon[] = [
  {
    id: 'jk-homme-sample-10',
    vendorId: '20579016',
    vendorName: '제이케이 옴므',
    title: '[샘플] 맞춤정장 계약 시 10% 할인',
    badge: '10% 할인',
    maxDiscount: '최대 100,000원',
    minPurchase: '제한 없음',
    condition: '사전 예약 필수 · 타 할인 중복 불가',
    expiresAt: '2027-06-30',
  },
];

/** 오늘 날짜를 YYYY-MM-DD 로 (기기 로컬 기준) */
function todayDateString(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 유효기간이 지나지 않은 활성 쿠폰인지 (유효기간 당일까지 유효) */
export function isCouponActive(coupon: Pick<VendorCoupon, 'expiresAt'>, now = new Date()): boolean {
  return coupon.expiresAt >= todayDateString(now);
}

/** 매장에 지금 발급 가능한(활성) 제휴 쿠폰 1건 — 없으면 null */
export function getVendorCoupon(vendorId: string, now = new Date()): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.vendorId === vendorId && isCouponActive(coupon, now)) ?? null;
}

/** 쿠폰 id 로 정의 찾기 (받은 쿠폰 목록을 /coupons 에 그릴 때) */
export function getCouponById(couponId: string): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.id === couponId) ?? null;
}
