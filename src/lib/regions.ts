import type { Vendor } from './types';

const SHORT_SIDO: Record<string, string> = {
  서울특별시: '서울',
  부산광역시: '부산',
  대구광역시: '대구',
  인천광역시: '인천',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  경기도: '경기',
  강원특별자치도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
};

/**
 * 시·도 약칭·옛 명칭·통합 명칭을 공식 명칭 하나로 묶습니다.
 * (예: '부산'·'부산시' → '부산광역시', '전남광주통합특별시' → '광주광역시', '전라북도' → '전북특별자치도')
 */
const SIDO_ALIASES: Record<string, string> = {
  서울: '서울특별시',
  서울시: '서울특별시',
  서울특별시: '서울특별시',
  부산: '부산광역시',
  부산시: '부산광역시',
  부산광역시: '부산광역시',
  대구: '대구광역시',
  대구시: '대구광역시',
  대구광역시: '대구광역시',
  인천: '인천광역시',
  인천시: '인천광역시',
  인천광역시: '인천광역시',
  광주: '광주광역시',
  광주광역시: '광주광역시',
  전남광주: '광주광역시',
  전남광주통합특별시: '광주광역시',
  대전: '대전광역시',
  대전시: '대전광역시',
  대전광역시: '대전광역시',
  울산: '울산광역시',
  울산시: '울산광역시',
  울산광역시: '울산광역시',
  세종: '세종특별자치시',
  세종시: '세종특별자치시',
  세종특별자치시: '세종특별자치시',
  경기: '경기도',
  경기도: '경기도',
  강원: '강원특별자치도',
  강원도: '강원특별자치도',
  강원특별자치도: '강원특별자치도',
  충북: '충청북도',
  충청북도: '충청북도',
  충남: '충청남도',
  충청남도: '충청남도',
  전북: '전북특별자치도',
  전라북도: '전북특별자치도',
  전북특별자치도: '전북특별자치도',
  전남: '전라남도',
  전라남도: '전라남도',
  경북: '경상북도',
  경상북도: '경상북도',
  경남: '경상남도',
  경상남도: '경상남도',
  제주: '제주특별자치도',
  제주도: '제주특별자치도',
  제주특별자치도: '제주특별자치도',
};

/** 시·도 이름을 공식 명칭으로 정규화합니다. (모르는 값은 공백만 지운 원문 그대로) */
export function canonicalSido(name: string): string {
  const compact = name.replace(/\s+/g, '');
  return SIDO_ALIASES[compact] ?? compact;
}

/** 두 시·도 이름이 같은 지역을 가리키는지 (약칭·공식명·옛 명칭 모두 허용) */
export function sameSido(a: string, b: string): boolean {
  const canonical = canonicalSido(a);
  return canonical !== '' && canonical === canonicalSido(b);
}

export function shortSidoName(sido: string): string {
  const canonical = canonicalSido(sido);
  if (SHORT_SIDO[canonical]) return SHORT_SIDO[canonical];
  return canonical.replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, '') || canonical;
}

/** 시·군·구 이름에서 행정 접미사(시·군·구)를 뗀 짧은 이름 ("강남구" → "강남") */
export function shortSigunguName(sigungu: string): string {
  const stripped = sigungu.replace(/(특별시|광역시|특별자치시|특별자치도|도|시|군|구)$/, '').trim();
  return stripped.length >= 2 ? stripped : sigungu;
}

/**
 * 지역 검색어가 시·도(약칭·공식명·'OO 전체')인지 판별해 공식 시·도 명칭을 돌려줍니다.
 * 예: '부산' → '부산광역시', '부산 전체' → '부산광역시', '경기도' → '경기도', '강원도' → '강원특별자치도'
 */
export function sidoFromQuery(query: string): string | null {
  const compact = query.replace(/\s+/g, '').replace(/전체$/, '');
  if (!compact) return null;
  return SIDO_ALIASES[compact] ?? null;
}

/** 검색어를 토큰으로 나누고 '전체' 같은 지역 한정어를 정리합니다. ('부산 전체' → ['부산']) */
export function normalizeRegionTokens(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/전체$/, ''))
    .filter((token) => token.length > 0);
}

/** 시·도 약칭 토큰이면 공식 명칭·짧은 이름까지 함께 검색하도록 후보를 넓힙니다. ('부산' → ['부산', '부산광역시']) */
export function expandRegionToken(token: string): string[] {
  const trimmed = token.trim().toLowerCase();
  if (!trimmed) return [];
  const variants = new Set<string>([trimmed]);
  const alias = SIDO_ALIASES[trimmed.replace(/\s+/g, '')];
  if (alias) {
    variants.add(alias);
    variants.add(shortSidoName(alias));
  }
  return [...variants];
}

/** 검색 토큰 하나가 미리 소문자로 만든 haystack(공백 포함)·compactHaystack(공백 제거)에 맞는지 */
export function regionTokenMatches(token: string, haystack: string, compactHaystack: string): boolean {
  return expandRegionToken(token).some((variant) => haystack.includes(variant) || compactHaystack.includes(variant.replace(/\s+/g, '')));
}

/**
 * 검색 토큰 하나가 매장의 시·도 또는 시·군·구 이름에 '직접' 일치하는지 봅니다.
 * 공식명·약칭('부산'↔'부산광역시')·접미사를 뗀 이름('강남'↔'강남구')까지 허용하되,
 * 주소(도로명·동·면)는 보지 않습니다. (예: '이천' → 경기도 이천시만, '대구 남구 이천로'는 불일치)
 */
export function regionNameTokenMatches(token: string, sido: string, sigungu: string): boolean {
  const fields = new Set(
    [sido, canonicalSido(sido), shortSidoName(sido), sigungu, shortSigunguName(sigungu)]
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean),
  );
  return expandRegionToken(token).some((variant) => fields.has(variant.replace(/\s+/g, '')));
}

export interface RegionTree {
  sidoList: string[];
  /** key: 시도 → 시·군·구 목록 (원본 순서 유지) */
  sigunguBySido: Record<string, string[]>;
  countBySido: Record<string, number>;
  /** key: `${sido}::${sigungu}` */
  countBySigungu: Record<string, number>;
}

export function sigunguKey(sido: string, sigungu: string): string {
  return `${sido}::${sigungu}`;
}

export function buildRegionTree(vendors: Vendor[]): RegionTree {
  const sidoList: string[] = [];
  const sigunguBySido: Record<string, string[]> = {};
  const countBySido: Record<string, number> = {};
  const countBySigungu: Record<string, number> = {};

  for (const vendor of vendors) {
    if (!vendor.sido) continue;
    if (!countBySido[vendor.sido]) {
      countBySido[vendor.sido] = 0;
      sidoList.push(vendor.sido);
    }
    countBySido[vendor.sido] += 1;

    if (vendor.sigungu) {
      const list = sigunguBySido[vendor.sido] ?? [];
      if (!list.includes(vendor.sigungu)) list.push(vendor.sigungu);
      sigunguBySido[vendor.sido] = list;
      const key = sigunguKey(vendor.sido, vendor.sigungu);
      countBySigungu[key] = (countBySigungu[key] ?? 0) + 1;
    }
  }

  return { sidoList, sigunguBySido, countBySido, countBySigungu };
}

export interface RegionSummaryItem {
  sido: string;
  sigungu: string;
  label: string;
  count: number;
}

/** 지역 요약 칩: 매장이 많은 시·군·구 상위 N곳 */
export function topSigungu(vendors: Vendor[], limit = 10): RegionSummaryItem[] {
  const tree = buildRegionTree(vendors);

  // 시·군·구 이름이 여러 시·도에 중복되는 경우(예: 중구) 시·도 약칭을 붙입니다.
  const sigunguFrequency = new Map<string, number>();
  for (const key of Object.keys(tree.countBySigungu)) {
    const [, sigungu] = key.split('::');
    sigunguFrequency.set(sigungu, (sigunguFrequency.get(sigungu) ?? 0) + 1);
  }

  const items: RegionSummaryItem[] = [];
  for (const [key, count] of Object.entries(tree.countBySigungu)) {
    const [sido, sigungu] = key.split('::');
    const needsPrefix = (sigunguFrequency.get(sigungu) ?? 0) > 1;
    items.push({
      sido,
      sigungu,
      label: needsPrefix ? `${shortSidoName(sido)} ${sigungu}` : sigungu,
      count,
    });
  }
  items.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));
  return items.slice(0, limit);
}
