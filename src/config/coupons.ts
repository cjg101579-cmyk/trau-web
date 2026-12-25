/**
 * 매장별 제휴 쿠폰 정의.
 * - 지금은 등록된 제휴 쿠폰이 없습니다(샘플 쿠폰 제거 후 빈 목록).
 *   실제 제휴 업체 쿠폰이 들어오면 이 배열에 추가하면 됩니다.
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

export const VENDOR_COUPONS: readonly VendorCoupon[] = [];

/** 매장에 지금 발급 가능한 제휴 쿠폰 1건 — 없으면 null */
export function getVendorCoupon(vendorId: string): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.vendorId === vendorId) ?? null;
}

/** 쿠폰 id 로 정의 찾기 (받은 쿠폰 목록을 /coupons 에 그릴 때) */
export function getCouponById(couponId: string): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.id === couponId) ?? null;
}
