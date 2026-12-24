import type { CategoryId } from '@/lib/types';

export interface CategoryConfig {
  id: CategoryId;
  /** 탭·헤더에 표시되는 이름 */
  label: string;
  /** 영문 보조 라벨 */
  labelEn: string;
  /** 한 줄 소개 (탭 보조 텍스트·메타 설명에 사용) */
  tagline: string;
  /** 데이터 파일 경로 (src/data 기준) — 실제 로딩은 lib/vendors.ts 참고 */
  dataFile: string;
  /**
   * false 이면 UI(탭·목록)에 노출되지 않습니다.
   * 한복·스튜디오·드레스 데이터가 준비되면
   *   1) src/data/<파일>.json 에 매장 목록을 넣고
   *   2) 이 값을 true 로 바꾸기만 하면
   * 탭·검색·지도·필터·상세 페이지가 자동으로 켜집니다.
   */
  enabled: boolean;
}

export const CATEGORIES: CategoryConfig[] = [
  {
    id: 'suit',
    label: '맞춤정장',
    labelEn: 'Bespoke Tailors',
    tagline: '네이버지도 기준 전국 맞춤정장 매장',
    dataFile: 'suits.json',
    enabled: true,
  },
  {
    id: 'hanbok',
    label: '맞춤한복',
    labelEn: 'Hanbok Ateliers',
    tagline: '전국 맞춤한복 매장 — 준비 중',
    dataFile: 'hanbok.json',
    enabled: false,
  },
  {
    id: 'studio',
    label: '웨딩스튜디오',
    labelEn: 'Wedding Studios',
    tagline: '웨딩 촬영 스튜디오 — 준비 중',
    dataFile: 'studio.json',
    enabled: false,
  },
  {
    id: 'dress',
    label: '드레스',
    labelEn: 'Bridal Dresses',
    tagline: '드레스 대여·맞춤 — 준비 중',
    dataFile: 'dress.json',
    enabled: false,
  },
];

export const CATEGORY_BY_ID: Record<CategoryId, CategoryConfig> = CATEGORIES.reduce(
  (acc, category) => {
    acc[category.id] = category;
    return acc;
  },
  {} as Record<CategoryId, CategoryConfig>,
);

/** UI에 노출할 카테고리 (enabled === true) */
export const ENABLED_CATEGORIES: CategoryConfig[] = CATEGORIES.filter((c) => c.enabled);

export const DEFAULT_CATEGORY_ID: CategoryId = (ENABLED_CATEGORIES[0]?.id ?? 'suit') as CategoryId;
