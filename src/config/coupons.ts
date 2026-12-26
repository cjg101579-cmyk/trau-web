/**
 * 매장별 제휴 쿠폰 정의.
 *
 * - 실제 제휴 쿠폰은 Supabase `public.coupons` 테이블에 있고, 관리자 페이지(`/admin`)에서
 *   등록·수정·중지합니다. 활성 쿠폰은 src/lib/coupons.ts(loadActiveCoupons) →
 *   src/components/CouponsProvider.tsx 가 읽어서 이 파일의 VendorCoupon 형태로 바꿔 줍니다.
 * - 이 파일의 VENDOR_COUPONS 는 "코드로 고정해 둔 쿠폰"(비상용·예시) 목록입니다. 지금은 비어 있습니다.
 * - 사용자별 발급·사용 완료 상태는 src/lib/coupons.ts(localStorage)에서 관리합니다.
 * - 쿠폰 유효기간은 고정 날짜가 아니라 발급일(claimedAt)로부터 3개월로 계산합니다.
 */
export interface VendorCoupon {
  id: string;
  vendorId: string;
  vendorName: string;
  title: string;
  /** 짧은 혜택 라벨 — 예: `10% 할인`, `10,000원 할인`, `증정품` */
  badge: string;
  /** 혜택 한 줄 요약 — 예: `10% 할인 (최대 50,000원)` (없으면 badge + maxDiscount 로 표시) */
  summary?: string;
  /** /coupons 티켓의 첫 행 값 — 예: `최대 50,000원`, `10,000원`, `수제 보타이` */
  maxDiscount: string;
  /** /coupons 티켓 첫 행 제목 (기본 '최대 할인') */
  benefitLabel?: string;
  minPurchase: string;
  condition: string;
  /** 다른 쿠폰과 중복 사용 가능 여부 — 없으면 false(중복 사용 불가) */
  allowStacking?: boolean;
}

export const VENDOR_COUPONS: readonly VendorCoupon[] = [];

/** 매장에 지금 발급 가능한 코드 고정 쿠폰 1건 — 없으면 null */
export function getVendorCoupon(vendorId: string): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.vendorId === vendorId) ?? null;
}

/** 쿠폰 id 로 코드 고정 쿠폰 정의 찾기 */
export function getCouponById(couponId: string): VendorCoupon | null {
  return VENDOR_COUPONS.find((coupon) => coupon.id === couponId) ?? null;
}
