'use client';

import { getVendorCoupon } from '@/config/coupons';
import { buildVendorSummary } from '@/lib/summary';
import type { Vendor } from '@/lib/types';
import { useCoupons } from './CouponsProvider';
import { IconInfo } from './icons';

interface VendorSummaryBoxProps {
  vendor: Vendor;
  className?: string;
}

/**
 * 매장 상세의 '매장 안내' 요약 박스.
 * 검증된 매장 필드만으로 만든 1~2줄 소개 문장 + 핵심 팩트 칩을 은은한 크림 박스에 담습니다.
 * 업체가 직접 보내 준 소개글(customDescription)이 있으면 그 글이 우선 노출되고,
 * 공개 웹·공식 채널 기반 AI 분석 요약이 있으면 'AI가 분석한 매장' 제목과 하단 면책 문구를 함께 보여 줍니다.
 * 제휴 쿠폰 칩은 Supabase 활성 쿠폰(관리자 등록) 또는 코드 고정 쿠폰이 있을 때만 보입니다.
 */
export default function VendorSummaryBox({ vendor, className = '' }: VendorSummaryBoxProps) {
  const { couponVendorIds } = useCoupons();
  const hasCoupon = couponVendorIds.has(vendor.id) || Boolean(getVendorCoupon(vendor.id));
  const summary = buildVendorSummary(vendor, hasCoupon);

  return (
    <section
      className={`rounded-2xl border border-line bg-ivory/45 px-4 py-3.5 ${className}`}
      aria-label={summary.title}
      data-testid="vendor-summary"
      data-summary-source={summary.source}
    >
      <p
        className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-brass-ink"
        data-testid="vendor-summary-title"
      >
        <IconInfo className="h-3.5 w-3.5 shrink-0" />
        {summary.title}
      </p>
      <p className="mt-1.5 text-[13px] leading-[1.65] text-ink/80" data-testid="vendor-summary-text">
        {summary.description}
      </p>
      {summary.chips.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="매장 핵심 정보">
          {summary.chips.map((chip) => (
            <li
              key={chip.key}
              data-testid="vendor-summary-chip"
              className="inline-flex items-center rounded-full border border-line bg-white/80 px-2.5 py-1 text-[11.5px] font-medium leading-none text-ink/70"
            >
              {chip.label}
            </li>
          ))}
        </ul>
      )}
      {summary.disclaimer && (
        <p
          className="mt-2.5 text-[11px] leading-[1.55] text-ink/40"
          data-testid="vendor-summary-disclaimer"
        >
          {summary.disclaimer}
        </p>
      )}
    </section>
  );
}
