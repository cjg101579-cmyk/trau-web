import type { DressType } from '@/lib/types';

interface DressTypeBadgeProps {
  dressType: DressType;
  className?: string;
}

const DRESS_TYPE_LABEL: Record<DressType, string> = {
  rental: '대여',
  custom: '맞춤',
  both: '대여·맞춤',
};

/**
 * 웨딩드레스 세부 구분 배지 — `대여` 는 밝은 실버, `맞춤`·`대여·맞춤` 은 한 단계 진한 슬레이트 톤.
 * 예식장 `HallTypeBadge` 와 같은 알약 모양으로 매장 카드·매장 안내(지도 패널)·매장 상세(/vendor/[id])에서 씁니다.
 * 대여·맞춤 여부를 공개 정보로 확인한 매장에만 표시합니다.
 */
export default function DressTypeBadge({ dressType, className = '' }: DressTypeBadgeProps) {
  const isCustom = dressType === 'custom' || dressType === 'both';
  return (
    <span
      data-testid="dress-type-badge"
      data-dress-type={dressType}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none ${
        isCustom
          ? 'border-[#94A3B8]/60 bg-[#E2E8F0] text-[#334155]'
          : 'border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${isCustom ? 'bg-[#64748B]' : 'bg-[#94A3B8]'}`}
      />
      {DRESS_TYPE_LABEL[dressType]}
    </span>
  );
}
