import type { Vendor } from './types';

export function telHref(phone: string): string {
  const cleaned = phone.replace(/[^0-9+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

/** "서울특별시 강동구" 같은 지역 라벨 */
export function regionLabel(vendor: Vendor): string {
  return [vendor.sido, vendor.sigungu].filter(Boolean).join(' ');
}

export function vendorPath(vendorId: string): string {
  return `/vendor/${encodeURIComponent(vendorId)}`;
}
