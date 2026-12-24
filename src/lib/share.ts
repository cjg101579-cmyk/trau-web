import { copyToClipboard } from './clipboard';
import type { Vendor } from './types';

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

export function vendorPermalink(vendorId: string): string {
  if (typeof window === 'undefined') return `/vendor/${encodeURIComponent(vendorId)}`;
  return `${window.location.origin}/vendor/${encodeURIComponent(vendorId)}`;
}

/**
 * 모바일에서는 OS 공유 시트(navigator.share)를,
 * 지원하지 않는 브라우저에서는 상세 페이지 링크 복사로 대체합니다.
 */
export async function shareVendor(vendor: Vendor): Promise<ShareResult> {
  const url = vendorPermalink(vendor.id);
  const title = `${vendor.name} · All That Planner`;
  const text = `${vendor.name} — ${vendor.address}`;

  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ title, text, url });
        return 'shared';
      } catch (error) {
        if ((error as { name?: string } | null)?.name === 'AbortError') return 'cancelled';
      }
    }
  }

  const ok = await copyToClipboard(url);
  return ok ? 'copied' : 'failed';
}
