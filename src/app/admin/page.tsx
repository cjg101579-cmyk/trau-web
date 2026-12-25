import type { Metadata } from 'next';
import AdminClient from '@/components/AdminClient';
import type { AdminVendorOption } from '@/components/AdminVendorSearchInput';
import { CATEGORY_BY_ID, CATEGORIES } from '@/config/categories';
import { shortRegion } from '@/lib/summary';
import { getVendorsByCategory } from '@/lib/vendors';

export const metadata: Metadata = {
  description: '결혼 준비, 어디가 좋을지 어디가 좋은지',
  // 관리자 페이지는 검색엔진에 노출하지 않습니다
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

/**
 * /admin — 관리자 페이지 (쿠폰 관리 | 업체 관리 2탭).
 * 매장 검색 자동완성용으로 전체 매장(1,596곳)의 최소 정보(id·매장명·지역·주소·카테고리)를 넘깁니다.
 * (쿠폰·업체 변경의 실제 쓰기 권한은 Supabase RLS 가 cjg101579@gmail.com 계정만 허용합니다)
 */
export default function AdminPage() {
  const vendors: AdminVendorOption[] = CATEGORIES.flatMap((category) =>
    getVendorsByCategory(category.id).map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      region: shortRegion(vendor),
      address: vendor.address,
      category: CATEGORY_BY_ID[vendor.category]?.label ?? '',
    })),
  );

  return <AdminClient vendors={vendors} />;
}
