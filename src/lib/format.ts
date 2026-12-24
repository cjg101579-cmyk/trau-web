import type { Vendor } from './types';

export function telHref(phone: string): string {
  const cleaned = phone.replace(/[^0-9+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

/** "서울특별시 강동구 · 지역 2위" 같은 지역 라벨 */
export function regionLabel(vendor: Vendor): string {
  const parts = [vendor.sido, vendor.sigungu].filter(Boolean).join(' ');
  if (vendor.regionRank) return `${parts} · 지역 ${vendor.regionRank}위`;
  return parts;
}

/** "강동구 2위" 짧은 순위 라벨 */
export function rankBadgeLabel(vendor: Vendor): string | null {
  if (!vendor.regionRank || !vendor.sigungu) return null;
  return `${vendor.sigungu} ${vendor.regionRank}위`;
}

export function vendorPath(vendorId: string): string {
  return `/vendor/${encodeURIComponent(vendorId)}`;
}
