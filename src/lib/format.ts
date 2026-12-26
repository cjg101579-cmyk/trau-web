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

/**
 * 지금 포커스가 들어가 있는 텍스트 입력(검색창 등)의 포커스를 풉니다.
 * iOS Safari 는 버튼을 눌러도 검색창 포커스가 남아 키보드가 지도를 덮는 경우가 있어,
 * 업종 선택·지도 탭 전환·검색어 지우기처럼 입력을 마치는 동작에서 명시적으로 호출합니다.
 */
export function blurActiveTextInput(): void {
  if (typeof document === 'undefined') return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return;
  if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) {
    active.blur();
  }
}
