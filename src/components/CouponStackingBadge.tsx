interface CouponStackingBadgeProps {
  /** 다른 쿠폰과 중복 사용 가능 여부 — 없으면 false(중복 사용 불가) */
  allowStacking?: boolean;
  className?: string;
  testId?: string;
}

/**
 * 쿠폰의 '중복 사용 가능 / 불가' 배지.
 * - 중복 사용 가능: 은은한 그린
 * - 중복 사용 불가(기본): 중립적인 샌드/라인
 */
export default function CouponStackingBadge({
  allowStacking = false,
  className = '',
  testId = 'coupon-stacking-badge',
}: CouponStackingBadgeProps) {
  if (allowStacking) {
    return (
      <span
        data-testid={testId}
        data-stacking="allowed"
        className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full border border-emerald-600/30 bg-emerald-50 px-2 text-[10.5px] font-semibold leading-none text-emerald-800 ${className}`}
      >
        중복 사용 가능
      </span>
    );
  }
  return (
    <span
      data-testid={testId}
      data-stacking="blocked"
      className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-full border border-line bg-sand/60 px-2 text-[10.5px] font-semibold leading-none text-ink/55 ${className}`}
    >
      중복 사용 불가
    </span>
  );
}
