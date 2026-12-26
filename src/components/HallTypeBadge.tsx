import type { HallType } from '@/lib/types';

interface HallTypeBadgeProps {
  hallType: HallType;
  className?: string;
}

/**
 * 예식장 / 웨딩홀 세부 구분 배지 — `일반 예식장` 은 차분한 중립 톤, `호텔 예식장` 은 따뜻한 골드 톤.
 * 매장 카드·매장 안내(지도 패널)·매장 상세(/vendor/[id])에서 같은 모양으로 씁니다.
 */
export default function HallTypeBadge({ hallType, className = '' }: HallTypeBadgeProps) {
  const isHotel = hallType === '호텔 예식장';
  return (
    <span
      data-testid="hall-type-badge"
      data-hall-type={hallType}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none ${
        isHotel
          ? 'border-[#D4A017]/55 bg-[#FFF3D6] text-[#7A4E00]'
          : 'border-line-strong bg-white/85 text-ink/60'
      } ${className}`}
    >
      {isHotel && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#C9971F]" />}
      {hallType}
    </span>
  );
}
