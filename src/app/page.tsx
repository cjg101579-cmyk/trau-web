import Explorer from '@/components/Explorer';
import { DEFAULT_CATEGORY_ID, ENABLED_CATEGORIES } from '@/config/categories';
import { getNaverMapConfig } from '@/lib/env';
import { getVendorsByCategory } from '@/lib/vendors';
import type { CategoryTabMeta, Vendor } from '@/lib/types';

// 네이버 지도 키 등 환경변수를 빌드 이후에도 반영할 수 있도록 요청 시 렌더링합니다.
export const dynamic = 'force-dynamic';

export default function HomePage() {
  const categories: CategoryTabMeta[] = ENABLED_CATEGORIES.map((category) => ({
    id: category.id,
    label: category.label,
    labelEn: category.labelEn,
    tagline: category.tagline,
  }));

  const vendorsByCategory: Record<string, Vendor[]> = {};
  for (const category of ENABLED_CATEGORIES) {
    vendorsByCategory[category.id] = getVendorsByCategory(category.id);
  }

  const naver = getNaverMapConfig();
  const initialCategory = categories.some((category) => category.id === DEFAULT_CATEGORY_ID)
    ? DEFAULT_CATEGORY_ID
    : (categories[0]?.id ?? 'suit');

  return (
    <Explorer
      categories={categories}
      vendorsByCategory={vendorsByCategory}
      naver={naver}
      initialCategory={initialCategory}
    />
  );
}
