import type { SuitType } from '@/lib/types';

interface SuitTypeBadgeProps {
  suitType: SuitType;
  className?: string;
}

const SUIT_TYPE_LABEL: Record<SuitType, string> = {
  rental: '대여',
  custom: '맞춤',
  both: '맞춤·대여',
};

/**
 * 맞춤정장/예복 세부 구분 배지 — `대여` 는 밝은 민트, `맞춤`·`맞춤·대여` 는 한 단계 진한 세이지 톤.
 * 웨딩드레스 `DressTypeBadge`·예식장 `HallTypeBadge` 와 같은 알약 모양으로 매장 카드·매장 안내(지도 패널)·매장 상세(/vendor/[id])에서 씁니다.
 * 대여·맞춤 여부를 공개 정보로 확인한 매장에만 표시합니다.
 */
export default function SuitTypeBadge({ suitType, className = '' }: SuitTypeBadgeProps) {
  const isCustom = suitType === 'custom' || suitType === 'both';
  return (
    <span
      data-testid="suit-type-badge"
      data-suit-type={suitType}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none ${
        isCustom
          ? 'border-[#86EFAC]/70 bg-[#DCFCE7] text-[#14532D]'
          : 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${isCustom ? 'bg-[#16A34A]' : 'bg-[#4ADE80]'}`}
      />
      {SUIT_TYPE_LABEL[suitType]}
    </span>
  );
}
