import type { CategoryId } from '@/lib/types';

export interface CategoryConfig {
  id: CategoryId;
  /** 탭·헤더에 표시되는 이름 */
  label: string;
  /** 검색 화면 카테고리 칩에 표시되는 짧은 이름 */
  chipLabel: string;
  /** 영문 보조 라벨 */
  labelEn: string;
  /** 한 줄 소개 (탭 보조 텍스트·메타 설명에 사용) */
  tagline: string;
  /** 데이터 파일 경로 (src/data 기준) — 실제 로딩은 lib/vendors.ts 참고 */
  dataFile: string;
  /**
   * false 이면 UI(탭·목록)에 노출되지 않습니다.
   * 스튜디오·드레스 데이터가 준비되면
   *   1) src/data/<파일>.json 에 매장 목록을 넣고
   *   2) 이 값을 true 로 바꾸기만 하면
   * 탭·검색·지도·필터·상세 페이지가 자동으로 켜집니다.
   */
  enabled: boolean;
  /** 지도 핀·클러스터 색상 구분 */
  map: {
    /** 기본 핀 */
    pin: string;
    /** 선택된 핀(40×50) */
    pinSelected: string;
    /** 선택된 핀 안쪽 링 */
    pinSelectedRing: string;
    /** 이 카테고리만 보고 있을 때의 클러스터 배지 */
    cluster: string;
  };
  /** 카테고리 칩 색상 */
  chip: {
    /** 칩 앞 점·핀 색 */
    dot: string;
    /** 선택했을 때 배경 */
    activeBg: string;
    /** 칩 앞 표시 모양: 'pin' = 지도 핀 아이콘, 'dot' = 작은 점 */
    mark: 'pin' | 'dot';
  };
  /** 이 카테고리를 고르고 검색할 때 검색창에 보여 줄 안내 문구 */
  searchPlaceholder: string;
}

export const CATEGORIES: CategoryConfig[] = [
  {
    id: 'suit',
    label: '맞춤정장',
    chipLabel: '맞춤정장',
    labelEn: 'Bespoke Tailors',
    tagline: '네이버지도 기준 전국 맞춤정장 매장',
    dataFile: 'suits.json',
    enabled: true,
    map: {
      pin: '#16A34A',
      pinSelected: '#14532D',
      pinSelectedRing: '#86EFAC',
      cluster: '#15803D',
    },
    chip: {
      dot: '#16A34A',
      activeBg: '#15803D',
      mark: 'pin',
    },
    searchPlaceholder: '강남, 종로 등 맞춤정장 지역·매장명 검색',
  },
  {
    id: 'hanbok',
    label: '맞춤한복',
    chipLabel: '한복',
    labelEn: 'Hanbok Ateliers',
    tagline: '네이버지도 기준 전국 맞춤한복 매장',
    dataFile: 'hanbok.json',
    enabled: true,
    map: {
      pin: '#9F1239',
      pinSelected: '#6E0D28',
      pinSelectedRing: '#FDA4AF',
      cluster: '#9F1239',
    },
    chip: {
      dot: '#9F1239',
      activeBg: '#9F1239',
      mark: 'dot',
    },
    searchPlaceholder: '종로, 강남 등 한복 지역·매장명 검색',
  },
  {
    id: 'studio',
    label: '웨딩스튜디오',
    chipLabel: '스튜디오',
    labelEn: 'Wedding Studios',
    tagline: '웨딩 촬영 스튜디오 — 준비 중',
    dataFile: 'studio.json',
    enabled: false,
    map: {
      pin: '#1D4ED8',
      pinSelected: '#1E3A8A',
      pinSelectedRing: '#BFDBFE',
      cluster: '#1D4ED8',
    },
    chip: {
      dot: '#1D4ED8',
      activeBg: '#1D4ED8',
      mark: 'dot',
    },
    searchPlaceholder: '지역·매장명 검색',
  },
  {
    id: 'dress',
    label: '드레스',
    chipLabel: '드레스',
    labelEn: 'Bridal Dresses',
    tagline: '드레스 대여·맞춤 — 준비 중',
    dataFile: 'dress.json',
    enabled: false,
    map: {
      pin: '#7C3AED',
      pinSelected: '#4C1D95',
      pinSelectedRing: '#DDD6FE',
      cluster: '#7C3AED',
    },
    chip: {
      dot: '#7C3AED',
      activeBg: '#7C3AED',
      mark: 'dot',
    },
    searchPlaceholder: '지역·매장명 검색',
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

/** '전체' 칩(모든 활성 카테고리를 함께 보기)의 표시 설정 */
export const ALL_CHIP_CONFIG = {
  id: 'all',
  label: '전체',
  activeBg: '#16211D',
  cluster: '#16211D',
  searchPlaceholder: '지역·매장명 검색 (예: 강남, 종로)',
} as const;
