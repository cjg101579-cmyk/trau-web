import Explorer from '@/components/Explorer';
import { ALL_CHIP_CONFIG, ENABLED_CATEGORIES } from '@/config/categories';
import { getNaverMapConfig } from '@/lib/env';
import { getVendorsByCategory } from '@/lib/vendors';
import type { CategoryChipMeta, CategoryFilter, Vendor } from '@/lib/types';

// 네이버 지도 키 등 환경변수를 빌드 이후에도 반영할 수 있도록 요청 시 렌더링합니다.
export const dynamic = 'force-dynamic';

export default function HomePage() {
  // 검색창 앞쪽 업종 드롭다운 옵션: 전체 · 맞춤 정장/예복, 대여 · 한복 맞춤, 대여 · 촬영 스튜디오 · 헤어, 메이크업 · 예식장 (활성 카테고리를 켜면 자동으로 늘어납니다)
  const chips: CategoryChipMeta[] = [
    {
      id: 'all',
      label: ALL_CHIP_CONFIG.label,
      shortLabel: ALL_CHIP_CONFIG.label,
      dotColor: ALL_CHIP_CONFIG.dot,
      mark: 'dot',
      activeBg: ALL_CHIP_CONFIG.activeBg,
      placeholder: ALL_CHIP_CONFIG.searchPlaceholder,
    },
    ...ENABLED_CATEGORIES.map((category) => ({
      id: category.id,
      label: category.chipLabel,
      shortLabel: category.shortLabel,
      dotColor: category.chip.dot,
      mark: category.chip.mark,
      activeBg: category.chip.activeBg,
      placeholder: category.searchPlaceholder,
    })),
  ];

  const vendorsByCategory: Record<string, Vendor[]> = {};
  for (const category of ENABLED_CATEGORIES) {
    vendorsByCategory[category.id] = getVendorsByCategory(category.id);
  }

  const naver = getNaverMapConfig();
  // 첫 화면 기본값은 '전체' — 검색하면 맞춤정장(녹색)·한복(버건디)·촬영 스튜디오(파랑)·헤어, 메이크업(보라)·예식장(골드) 핀이 함께 보입니다.
  const initialCategory: CategoryFilter = 'all';

  return (
    <Explorer
      categories={chips}
      vendorsByCategory={vendorsByCategory}
      naver={naver}
      initialCategory={initialCategory}
    />
  );
}
