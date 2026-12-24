/**
 * 매장별 제휴 쿠폰 정의.
 * - 지금은 샘플 1건(제이케이 옴므 · 플레이스ID 20579016)만 등록되어 있고,
 *   나머지 매장은 제휴 쿠폰이 없습니다.
 * - 사용자별 발급·사용 완료 상태는 src/lib/coupons.ts(localStorage)에서 관리합니다.
 * - 쿠폰 유효기간은 고정 날짜가 아니라 발급일(claimedAt)로부터 3개월로 계산합니다.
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
  },
];

/** 매장에 지금 발급 가능한 제휴 쿠폰 1건 — 없으면 null */
export function getVendorCoupon(vendorId: string): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.vendorId === vendorId) ?? null;
}

/** 쿠폰 id 로 정의 찾기 (받은 쿠폰 목록을 /coupons 에 그릴 때) */
export function getCouponById(couponId: string): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.id === couponId) ?? null;
}
