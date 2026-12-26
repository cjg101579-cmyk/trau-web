export type CategoryId = 'suit' | 'hanbok' | 'studio' | 'makeup' | 'hall' | 'dress';

/** 예식장 / 웨딩홀 세부 구분 */
export type HallType = '일반 예식장' | '호텔 예식장';

/** 웨딩드레스 세부 구분 — 대여(rental) · 맞춤(custom) · 둘 다(both) */
export type DressType = 'rental' | 'custom' | 'both';

/** 맞춤정장/예복 세부 구분 — 대여(rental) · 맞춤(custom) · 둘 다(both) */
export type SuitType = 'rental' | 'custom' | 'both';

/**
 * 네이버지도 원본 수집 JSON(한글 키, "지역별 상위 목록" 형식) 레코드.
 * 일부 키는 다른 수집본(영문 키: name, sido, sigungu, address, phone,
 * hours_note, naver_map_url, naver_place_id, latitude, longitude, number)을
 * 허용하기 위해 전부 선택 값으로 둡니다.
 */
export interface RawNaverRecord {
  번호?: number;
  구분?: string;
  시도?: string;
  시군구?: string;
  지역내순위?: number;
  상호명?: string;
  주소?: string;
  전화번호?: string;
  '영업시간/상태'?: string;
  '네이버지도 링크'?: string;
  플레이스ID?: string | number | null;
  latitude?: number | null;
  longitude?: number | null;
  category?: string;
  naver_rank?: number | null;
  tier?: number | null;

  // 영문 키 수집본 호환
  id?: string;
  number?: number;
  name?: string;
  sido?: string;
  sigungu?: string;
  address?: string;
  phone?: string;
  hours_note?: string;
  naver_map_url?: string;
  naver_place_id?: string | number | null;
  lat?: number | null;
  lng?: number | null;
  region_rank?: number | null;
  sub_category?: string;
  is_active?: boolean;
  order?: number;
  group?: string;
  /** 예식장 / 웨딩홀 세부 구분 (일반 예식장 · 호텔 예식장) */
  hallType?: string;
  /** 웨딩드레스·맞춤정장 세부 구분 (rental · custom · both) */
  subType?: string | null;
  /** 공개 웹·공식 채널에서 확인한 공식 인스타그램·홈페이지·블로그 주소 */
  instagramUrl?: string | null;
  instagram_url?: string | null;
  homepageUrl?: string | null;
  homepage_url?: string | null;
  blogUrl?: string | null;
  blog_url?: string | null;
  /** 업체가 직접 보내 준 소개글 (입점·제휴 문의 등) */
  custom_description?: string;
  customDescription?: string;
}

/** 공개 웹·공식 채널에서 확인한 정보만으로 AI가 요약한 매장 안내 (src/data/ai_summaries.json) */
export interface AiSummary {
  /** 2~3줄 자연스러운 요약 */
  summary: string;
  /** 확인에 사용한 공개 출처(공식 홈페이지·공개 기사 등) */
  sources: string[];
}

/** 앱 내부에서 공통으로 쓰는 정규화된 매장 모델 */
export interface Vendor {
  /** URL 에 들어가는 고유 ID (네이버 플레이스 ID, 없으면 v-번호) */
  id: string;
  category: CategoryId;
  name: string;
  sido: string;
  sigungu: string;
  address: string;
  phone: string;
  naverMapUrl: string;
  /** 인스타그램 프로필 링크 — 수집된 매장만 값이 있으며, 있으면 '네이버 플레이스' 옆에 2열로 표시 */
  instagramUrl?: string | null;
  /** 홈페이지 링크 — 공개 웹에서 확인한 공식 홈페이지(웨딩홀 등) 또는 관리자 페이지에서 입력한 값 */
  homepageUrl?: string | null;
  /** 블로그 링크 — 네이버 플레이스에 업체가 직접 등록한 공식 블로그 */
  blogUrl?: string | null;
  /** 예식장 / 웨딩홀 세부 구분 — hall 카테고리 매장만 값이 있음 */
  hallType?: HallType;
  /** 웨딩드레스 세부 구분 — dress 카테고리에서 대여·맞춤 여부를 확인한 매장만 값이 있음 */
  dressType?: DressType;
  /** 맞춤정장/예복 세부 구분 — suit 카테고리에서 대여·맞춤 여부를 확인한 매장만 값이 있음 */
  suitType?: SuitType;
  /** 영업시간 안내 — 관리자 페이지에서 입력한 매장만 값이 있음 */
  hoursNote?: string | null;
  naverPlaceId: string;
  lat: number | null;
  lng: number | null;
  // 순위(지역내순위·검색 노출 순위)는 내부 선별 지표라 고객 모델·RSC·JSON-LD 에 담지 않습니다.
  /** 원본의 업종 분류 (예: 남성정장, 정장제작) */
  subCategory: string;
  /** 원본의 지역 구분 (서울 / 광역시 / 중소도시) */
  group: string;
  /** 기본 정렬 순서 (원본 번호 순) */
  order: number;
  /** 업체가 직접 보내 준 소개글 — 있으면 자동 요약 대신 우선 노출 */
  customDescription?: string;
  /** 공개 웹 기반 AI 분석 요약 — 있으면 'AI가 분석한 매장' 박스로 노출 */
  aiSummary?: AiSummary;
}

export interface UserPosition {
  lat: number;
  lng: number;
  accuracy?: number;
}

/** 지도 현재 영역 (위경도 경계) — '현 지도에서 검색'에 사용 */
export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface NaverMapRuntimeConfig {
  keyId: string | null;
  keyParam: 'ncpKeyId' | 'ncpClientId';
  siteUrl: string;
}

/** 검색 화면 카테고리 필터 — 'all' 은 활성 카테고리 전체 */
export type CategoryFilter = 'all' | CategoryId;

/** 검색창 앞쪽 업종 선택 드롭다운(전체 · 맞춤 정장/예복, 대여 · 한복 …) 메타 */
export interface CategoryChipMeta {
  id: CategoryFilter;
  /** 드롭다운 메뉴에 보이는 전체 이름 (예: 웨딩드레스 대여, 맞춤) */
  label: string;
  /** 닫힌 선택 버튼(알약)에 보이는 짧은 이름 (예: 웨딩드레스) — 없으면 label 사용 */
  shortLabel?: string;
  /** 드롭다운 앞 동그란 점 색 (전체 = #3D1C02) */
  dotColor: string | null;
  /** 'dot' = 작은 동그란 점 */
  mark: 'dot' | null;
  /** 선택됐을 때 배경색 */
  activeBg: string;
  /** 이 카테고리를 고르고 검색할 때 검색창 placeholder */
  placeholder: string;
}
