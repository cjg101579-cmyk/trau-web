'use client';

import { formatDistance } from '@/lib/geo';
import { rankBadgeLabel } from '@/lib/format';
import type { Vendor } from '@/lib/types';
import FavoriteButton from './FavoriteButton';
import { IconClock, IconMapPin, IconPhone } from './icons';

interface VendorCardProps {
  vendor: Vendor;
  selected: boolean;
  isFavorite: boolean;
  /** 현재 위치 기준 거리(km). 내 근처 모드가 아니면 null */
  distanceKm: number | null;
  onSelect: () => void;
  onToggleFavorite: () => void;
}

export default function VendorCard({ vendor, selected, isFavorite, distanceKm, onSelect, onToggleFavorite }: VendorCardProps) {
  const rank = rankBadgeLabel(vendor);

  return (
    <article
      className={`relative overflow-hidden rounded-[22px] border transition ${
        selected
          ? 'border-brass bg-white shadow-card ring-1 ring-brass/25'
          : 'border-line bg-white/70 hover:border-brass/45 hover:bg-white hover:shadow-card'
      }`}
    >
      <button type="button" onClick={onSelect} className="block w-full px-4 py-4 pr-14 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brass/50">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]">
          {rank && <span className="font-semibold tracking-wide text-brass-ink">{rank}</span>}
          <span className="text-ink/35" aria-hidden="true">
            ·
          </span>
          <span className="text-ink/50">{vendor.sido} {vendor.sigungu}</span>
          {vendor.subCategory && (
            <span className="rounded-full border border-line bg-sand/60 px-2 py-0.5 text-[10.5px] text-ink/55">{vendor.subCategory}</span>
          )}
          {distanceKm !== null && (
            <span className="rounded-full bg-brass-wash px-2 py-0.5 text-[10.5px] font-semibold text-brass-ink">
              {formatDistance(distanceKm)}
            </span>
          )}
        </div>

        <h3 className="mt-1.5 font-serif text-[17px] font-semibold leading-snug text-ink">{vendor.name}</h3>

        <p className="mt-1.5 flex items-start gap-1.5 text-[12.5px] leading-relaxed text-ink/60">
          <IconMapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass/80" />
          <span className="line-clamp-1">{vendor.address}</span>
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12px] text-ink/55">
          {vendor.phone && (
            <span className="inline-flex items-center gap-1.5">
              <IconPhone className="h-3.5 w-3.5 text-ink/35" />
              <span className="tabular-nums">{vendor.phone}</span>
            </span>
          )}
          {vendor.hoursNote && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <IconClock className="h-3.5 w-3.5 shrink-0 text-ink/35" />
              <span className="line-clamp-1">{vendor.hoursNote}</span>
            </span>
          )}
        </div>
      </button>

      <FavoriteButton active={isFavorite} onToggle={onToggleFavorite} className="absolute right-3 top-3" />
    </article>
  );
}
