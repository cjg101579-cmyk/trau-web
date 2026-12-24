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

export function shortSidoName(sido: string): string {
  if (SHORT_SIDO[sido]) return SHORT_SIDO[sido];
  return sido.replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, '') || sido;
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
