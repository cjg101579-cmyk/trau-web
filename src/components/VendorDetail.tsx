'use client';

import { formatDistance } from '@/lib/geo';
import { telHref } from '@/lib/format';
import type { Vendor } from '@/lib/types';
import VendorActions from './VendorActions';
import VendorReviews from './VendorReviews';
import VendorSummaryBox from './VendorSummaryBox';
import DressTypeBadge from './DressTypeBadge';
import HallTypeBadge from './HallTypeBadge';
import SuitTypeBadge from './SuitTypeBadge';
import { IconClock, IconClose, IconMapPin, IconNavigation, IconPhone } from './icons';

interface VendorDetailProps {
  vendor: Vendor;
  isFavorite: boolean;
  onToggleFavorite: (vendorId: string) => void;
  onClose?: () => void;
  onNotify?: (message: string) => void;
  distanceKm?: number | null;
  className?: string;
}

export default function VendorDetail({ vendor, isFavorite, onToggleFavorite, onClose, onNotify, distanceKm, className = '' }: VendorDetailProps) {
  const tel = telHref(vendor.phone);

  return (
    <div className={className}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {(vendor.hallType || vendor.dressType || vendor.suitType) && (
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              {vendor.hallType && <HallTypeBadge hallType={vendor.hallType} />}
              {vendor.dressType && <DressTypeBadge dressType={vendor.dressType} />}
              {vendor.suitType && <SuitTypeBadge suitType={vendor.suitType} />}
            </div>
          )}
          <h2 className="font-serif text-[22px] font-semibold leading-snug text-ink">{vendor.name}</h2>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="상세 닫기"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line bg-white/80 text-ink/55 transition hover:border-brass/50 hover:text-ink"
          >
            <IconClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mt-4 space-y-2.5 border-t border-line pt-4 text-[13.5px] leading-relaxed">
        <div className="flex items-start gap-2.5">
          <IconMapPin className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
          <p className="text-ink/85">{vendor.address}</p>
        </div>
        {tel && (
          <a href={tel} className="flex items-center gap-2.5 text-ink/85 transition hover:text-brass-ink">
            <IconPhone className="h-4 w-4 shrink-0 text-brass" />
            <span className="tabular-nums">{vendor.phone}</span>
          </a>
        )}
        {vendor.hoursNote ? (
          <div className="flex items-start gap-2.5">
            <IconClock className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
            <p className="whitespace-pre-line text-ink/70">{vendor.hoursNote}</p>
          </div>
        ) : null}
        {typeof distanceKm === 'number' && (
          <div className="flex items-center gap-2.5">
            <IconNavigation className="h-4 w-4 shrink-0 text-brass" />
            <p className="text-ink/70">현재 위치에서 약 {formatDistance(distanceKm)}</p>
          </div>
        )}
      </div>

      {/* 매장 상세 페이지(/vendor/[id])와 같은 'AI가 분석한 매장' 요약 박스 */}
      <VendorSummaryBox vendor={vendor} className="mt-4" />

      <div className="mt-5">
        <VendorActions vendor={vendor} isFavorite={isFavorite} onToggleFavorite={onToggleFavorite} onNotify={onNotify} />
      </div>

      {/* 방문 인증 리뷰 — 매장 상세 페이지(/vendor/[id])와 같은 섹션 */}
      <VendorReviews vendor={vendor} embedded className="mt-5" />
    </div>
  );
}
