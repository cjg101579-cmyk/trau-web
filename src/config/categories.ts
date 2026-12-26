import type { CategoryId } from '@/lib/types';

export interface CategoryConfig {
  id: CategoryId;
  /** 탭·헤더에 표시되는 이름 */
  label: string;
  /** 검색 화면 카테고리 칩에 표시되는 짧은 이름 */
  chipLabel: string;
  /** 업종 선택 버튼(닫힌 알약)에 표시되는 더 짧은 이름 */
  shortLabel: string;
  /** 영문 보조 라벨 */
  labelEn: string;
  /** 한 줄 소개 (탭 보조 텍스트·메타 설명에 사용) */
  tagline: string;
  /** 데이터 파일 경로 (src/data 기준) — 실제 로딩은 lib/vendors.ts 참고 */
  dataFile: string;
  /**
   * false 이면 UI(탭·목록)에 노출되지 않습니다.
   * 드레스 데이터가 준비되면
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
    /** 칩 앞 동그란 점 색 (지도 핀 색과 동일) */
    dot: string;
    /** 선택했을 때 배경 */
    activeBg: string;
    /** 칩 앞 표시 모양: 'dot' = 작은 동그란 점 */
    mark: 'dot';
  };
  /** 이 카테고리를 고르고 검색할 때 검색창에 보여 줄 안내 문구 */
  searchPlaceholder: string;
  /** 검색 매칭에 함께 쓰는 동의어·키워드 (화면에는 표시하지 않음) */
  keywords: string[];
}

export const CATEGORIES: CategoryConfig[] = [
  {
    id: 'suit',
    label: '맞춤정장',
    chipLabel: '맞춤 정장/예복, 대여',
    shortLabel: '맞춤정장',
    labelEn: 'Bespoke Tailors',
    tagline: '네이버지도 기준 맞춤정장·예복 매장',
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
      mark: 'dot',
    },
    searchPlaceholder: '지역·매장 검색',
    keywords: ['맞춤정장', '예복', '정장', '수트', '턱시도', '맞춤예복', '대여', '맞춤 정장'],
  },
  {
    id: 'hanbok',
    label: '맞춤한복',
    chipLabel: '한복 맞춤, 대여',
    shortLabel: '한복',
    labelEn: 'Hanbok Ateliers',
    tagline: '네이버지도 기준 한복 맞춤·대여 매장',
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
    searchPlaceholder: '지역·매장 검색',
    keywords: ['한복', '맞춤한복', '혼주한복', '한복대여', '우리옷', '대여'],
  },
  {
    id: 'studio',
    label: '촬영 스튜디오',
    chipLabel: '촬영 스튜디오',
    shortLabel: '스튜디오',
    labelEn: 'Wedding Photo Studios',
    tagline: '네이버지도 기준 웨딩 촬영 스튜디오',
    dataFile: 'studio.json',
    enabled: true,
    map: {
      pin: '#2563EB',
      pinSelected: '#1E3A8A',
      pinSelectedRing: '#93C5FD',
      cluster: '#1D4ED8',
    },
    chip: {
      dot: '#2563EB',
      activeBg: '#1D4ED8',
      mark: 'dot',
    },
    searchPlaceholder: '지역·매장 검색',
    keywords: ['웨딩촬영스튜디오', '웨딩스튜디오', '웨딩촬영', '스튜디오', '리허설촬영', '촬영'],
  },
  {
    id: 'makeup',
    label: '헤어, 메이크업',
    chipLabel: '헤어, 메이크업',
    shortLabel: '헤어, 메이크업',
    labelEn: 'Hair & Makeup',
    tagline: '네이버지도 기준 헤어·메이크업 매장',
    dataFile: 'makeup.json',
    enabled: true,
    map: {
      pin: '#9333EA',
      pinSelected: '#581C87',
      pinSelectedRing: '#D8B4FE',
      cluster: '#7E22CE',
    },
    chip: {
      dot: '#9333EA',
      activeBg: '#7E22CE',
      mark: 'dot',
    },
    searchPlaceholder: '지역·매장 검색',
    keywords: ['헤어', '메이크업', '웨딩헤어', '웨딩메이크업', '혼주메이크업', '혼주헤어', '웨딩 헤어 메이크업', '헤어, 메이크업', '헤어메이크업', '웨딩 헤어', '웨딩 메이크업'],
  },
  {
    id: 'hall',
    label: '예식장 / 웨딩홀',
    chipLabel: '예식장',
    shortLabel: '예식장',
    labelEn: 'Wedding Halls',
    tagline: '네이버지도 기준 예식장·웨딩홀',
    dataFile: 'halls.json',
    enabled: true,
    map: {
      pin: '#B8860B',
      pinSelected: '#7A5700',
      pinSelectedRing: '#FDE68A',
      cluster: '#8A6400',
    },
    chip: {
      dot: '#B8860B',
      activeBg: '#8A6400',
      mark: 'dot',
    },
    searchPlaceholder: '지역·매장 검색',
    keywords: [
      '예식장',
      '웨딩홀',
      '호텔웨딩',
      '호텔 웨딩',
      '호텔예식장',
      '컨벤션',
      '컨벤션웨딩',
      '하우스웨딩',
      '채플',
      '웨딩시티',
      '웨딩파크',
      '결혼식장',
      '예식홀',
      '일반 예식장',
      '호텔 예식장',
    ],
  },
  {
    id: 'dress',
    label: '웨딩드레스',
    chipLabel: '웨딩드레스 대여, 맞춤',
    shortLabel: '웨딩드레스',
    labelEn: 'Bridal Dresses',
    tagline: '네이버지도 기준 웨딩드레스 대여·맞춤 매장',
    dataFile: 'dress.json',
    enabled: true,
    /* 실버 그레이 — 웨딩드레스 느낌의 차분한 슬레이트 톤 (사용자 선택) */
    map: {
      pin: '#64748B',
      pinSelected: '#334155',
      pinSelectedRing: '#CBD5E1',
      cluster: '#475569',
    },
    chip: {
      dot: '#64748B',
      activeBg: '#475569',
      mark: 'dot',
    },
    searchPlaceholder: '지역·매장 검색',
    keywords: [
      '웨딩드레스',
      '드레스',
      '드레스대여',
      '웨딩드레스대여',
      '맞춤드레스',
      '맞춤웨딩드레스',
      '수입드레스',
      '브라이덜',
      '본식드레스',
      '촬영드레스',
      '대여',
      '맞춤',
    ],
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

/** '전체' 옵션(모든 활성 카테고리를 함께 보기)의 표시 설정 */
export const ALL_CHIP_CONFIG = {
  id: 'all',
  label: '전체',
  /** 업종 드롭다운('전체') 앞 동그란 점 색 (다크 에스프레소) */
  dot: '#3D1C02',
  activeBg: '#3D1C02',
  cluster: '#3D1C02',
  searchPlaceholder: '지역·매장 검색',
} as const;
