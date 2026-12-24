'use client';

import Link from 'next/link';
import { formatDistance } from '@/lib/geo';
import { regionLabel, telHref, vendorPath } from '@/lib/format';
import type { Vendor } from '@/lib/types';
import VendorActions from './VendorActions';
import { IconArrowUpRight, IconClock, IconClose, IconMapPin, IconNavigation, IconPhone } from './icons';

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
          <p className="text-[11.5px] font-semibold tracking-wide text-brass-ink">{regionLabel(vendor)}</p>
          <h2 className="mt-1 font-serif text-[22px] font-semibold leading-snug text-ink">{vendor.name}</h2>
          <p className="mt-1 text-[12px] text-ink/50">
            {vendor.subCategory || '맞춤정장'}
            {vendor.naverRank ? ` · 네이버지도 검색 노출 ${vendor.naverRank}위` : ''}
          </p>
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
        {vendor.hoursNote && (
          <div className="flex items-start gap-2.5">
            <IconClock className="mt-0.5 h-4 w-4 shrink-0 text-brass" />
            <p className="text-ink/70">{vendor.hoursNote}</p>
          </div>
        )}
        {typeof distanceKm === 'number' && (
          <div className="flex items-center gap-2.5">
            <IconNavigation className="h-4 w-4 shrink-0 text-brass" />
            <p className="text-ink/70">현재 위치에서 약 {formatDistance(distanceKm)}</p>
          </div>
        )}
      </div>

      {vendor.selectionReason && (
        <div className="mt-4 rounded-2xl bg-brass-wash/60 px-3.5 py-3 text-[12px] leading-relaxed text-ink/70">
          <p className="mb-1 text-[11px] font-semibold tracking-wide text-brass-ink">선정 근거</p>
          <p>{vendor.selectionReason}</p>
        </div>
      )}
      {vendor.note && <p className="mt-2 text-[11.5px] leading-relaxed text-ink/45">참고 · {vendor.note}</p>}

      <div className="mt-5">
        <VendorActions vendor={vendor} isFavorite={isFavorite} onToggleFavorite={onToggleFavorite} onNotify={onNotify} />
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <Link
          href={vendorPath(vendor.id)}
          className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
        >
          매장 상세 페이지 보기
          <IconArrowUpRight className="h-3.5 w-3.5" />
        </Link>
        {vendor.naverPlaceId && <span className="shrink-0 text-[10.5px] text-ink/30">네이버 플레이스 {vendor.naverPlaceId}</span>}
      </div>

      <p className="mt-3 text-[10.5px] leading-relaxed text-ink/40">
        매장 정보는 네이버지도 공개 정보 기준이며, 실제 영업시간·가격은 방문 전 매장에 확인해 주세요.
      </p>
    </div>
  );
}
