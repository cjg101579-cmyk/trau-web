export type CategoryId = 'suit' | 'hanbok' | 'studio' | 'dress';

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
  선정근거?: string;
  비고?: string;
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
  selection_reason?: string;
  sub_category?: string;
  note?: string;
  is_active?: boolean;
  order?: number;
  group?: string;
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
  hoursNote: string;
  naverMapUrl: string;
  naverPlaceId: string;
  lat: number | null;
  lng: number | null;
  /** 시·군·구 안에서의 순위 (1 = 지역 대표) */
  regionRank: number | null;
  /** 네이버지도 검색 노출 순위(원본 수집값) */
  naverRank: number | null;
  selectionReason: string;
  note: string;
  /** 원본의 업종 분류 (예: 남성정장, 정장제작) */
  subCategory: string;
  /** 원본의 지역 구분 (서울 / 광역시 / 중소도시) */
  group: string;
  /** 기본 정렬 순서 (원본 번호 순) */
  order: number;
}

export interface UserPosition {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface NaverMapRuntimeConfig {
  keyId: string | null;
  keyParam: 'ncpKeyId' | 'ncpClientId';
  siteUrl: string;
}

export interface CategoryTabMeta {
  id: CategoryId;
  label: string;
  labelEn: string;
  tagline: string;
}
