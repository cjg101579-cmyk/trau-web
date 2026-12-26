'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FAVORITES_CHANGED_EVENT, formatFavoriteCount, loadFavorites, writeFavorite } from '@/lib/favorites';
import { replaceUrlSilently } from '@/lib/nav';
import { formatDistance, haversineKm } from '@/lib/geo';
import {
  canonicalSido,
  normalizeRegionTokens,
  regionTokenMatches,
  sameSido,
  shortSidoName,
  shortSigunguName,
} from '@/lib/regions';
import type { CategoryId, UserPosition } from '@/lib/types';
import { VENDOR_COUPONS } from '@/config/coupons';
import { FEATURED_SECOND_SLOT_IDS, FEATURED_VENDOR_IDS } from '@/config/featured';
import { currentLoginPath, useAuth } from './AuthProvider';
import { useCoupons } from './CouponsProvider';
import { useFavoritesStore } from './FavoritesProvider';
import { useVendorChanges } from './VendorChangesProvider';
import {
  IconArrowLeft,
  IconCheck,
  IconClose,
  IconHeart,
  IconHeartFilled,
  IconLocate,
  IconMap,
  IconMapPin,
  IconPhone,
  IconSparkle,
} from './icons';

export interface RecCategory {
  id: CategoryId;
  /** 화면에 표시하는 카테고리 이름 (예: 맞춤 정장/예복, 대여) */
  label: string;
  /** 카테고리 색 점 */
  dot: string;
}

export interface RecVendor {
  id: string;
  category: CategoryId;
  name: string;
  address: string;
  phone: string;
  sido: string;
  sigungu: string;
  lat: number | null;
  lng: number | null;
  hasInstagram: boolean;
  /** AI가 분석한 매장 요약(ai_summaries.json)이 있는지 */
  hasAiSummary: boolean;
  hasCoupon: boolean;
}

interface RecommendWizardProps {
  categories: RecCategory[];
  vendors: RecVendor[];
}

/* ───────────────────────── 지역 ───────────────────────── */

type Region =
  | { kind: 'all'; label: string; searchQuery: string }
  | { kind: 'sido'; label: string; sido: string; searchQuery: string }
  | { kind: 'sigungu'; label: string; sido: string; sigungu: string; districts?: string[]; searchQuery: string }
  | { kind: 'keyword'; label: string; query: string; searchQuery: string }
  | { kind: 'near'; label: string; searchQuery: string };

interface RegionSuggestion {
  key: string;
  kind: 'sido' | 'sigungu';
  sido: string;
  sigungu?: string;
  count: number;
  /** 드롭다운에 보여 줄 이름 (예: '부산 전체', '부산 부산진구') */
  label: string;
}

/** 인기 지역 칩이 지금 선택된 지역과 같은 곳을 가리키는지 (부산 ↔ 부산 전체처럼 이름이 달라도 같은 시·도면 활성) */
function isChipActive(region: Region | null, chipRegion: Region): boolean {
  if (!region || region.kind !== chipRegion.kind) return false;
  if (region.kind === 'sido' && chipRegion.kind === 'sido') return sameSido(region.sido, chipRegion.sido);
  return region.label === chipRegion.label;
}

const REGION_CHIPS: { id: string; label: string; region: Region }[] = [
  { id: 'seoul', label: '서울 전체', region: { kind: 'sido', label: '서울 전체', sido: '서울특별시', searchQuery: '서울' } },
  {
    id: 'gangnam',
    label: '강남',
    region: { kind: 'sigungu', label: '강남', sido: '서울특별시', sigungu: '강남구', searchQuery: '강남' },
  },
  {
    id: 'cheongdam',
    label: '청담·신사',
    region: {
      kind: 'sigungu',
      label: '청담·신사',
      sido: '서울특별시',
      sigungu: '강남구',
      districts: ['청담', '신사', '압구정'],
      searchQuery: '강남',
    },
  },
  {
    id: 'jongno',
    label: '종로',
    region: { kind: 'sigungu', label: '종로', sido: '서울특별시', sigungu: '종로구', searchQuery: '종로' },
  },
  {
    id: 'hongdae',
    label: '홍대·마포',
    region: { kind: 'sigungu', label: '홍대·마포', sido: '서울특별시', sigungu: '마포구', searchQuery: '마포' },
  },
  { id: 'busan', label: '부산', region: { kind: 'sido', label: '부산', sido: '부산광역시', searchQuery: '부산' } },
  { id: 'daegu', label: '대구', region: { kind: 'sido', label: '대구', sido: '대구광역시', searchQuery: '대구' } },
  { id: 'incheon', label: '인천', region: { kind: 'sido', label: '인천', sido: '인천광역시', searchQuery: '인천' } },
  // 주요 지역 4곳 — 인기 지역 칩 12개가 모바일·데스크톱 모두 4열 × 3줄로 꽉 차게 놓입니다.
  // 매장 수(2,827곳 기준): 대전 116 · 광주 111 · 수원 90 · 제주 77.
  { id: 'suwon', label: '수원', region: { kind: 'sigungu', label: '수원', sido: '경기도', sigungu: '수원시', searchQuery: '수원' } },
  { id: 'daejeon', label: '대전', region: { kind: 'sido', label: '대전', sido: '대전광역시', searchQuery: '대전' } },
  { id: 'gwangju', label: '광주', region: { kind: 'sido', label: '광주', sido: '광주광역시', searchQuery: '광주' } },
  { id: 'jeju', label: '제주', region: { kind: 'sido', label: '제주', sido: '제주특별자치도', searchQuery: '제주' } },
];

function compactText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

function matchesRegion(vendor: RecVendor, region: Region): boolean {
  switch (region.kind) {
    case 'all':
    case 'near':
      return true;
    case 'sido':
      // '부산' 같은 약칭과 데이터의 공식 명칭('부산광역시')을 같은 지역으로 봅니다.
      return sameSido(vendor.sido, region.sido);
    case 'sigungu': {
      if (!sameSido(vendor.sido, region.sido) || vendor.sigungu.trim() !== region.sigungu.trim()) return false;
      if (region.districts && region.districts.length > 0) {
        return region.districts.some((district) => vendor.address.includes(district));
      }
      return true;
    }
    case 'keyword': {
      const tokens = normalizeRegionTokens(region.query);
      if (tokens.length === 0) return true;
      const haystack = [
        vendor.name,
        vendor.sido,
        canonicalSido(vendor.sido),
        shortSidoName(vendor.sido),
        vendor.sigungu,
        shortSigunguName(vendor.sigungu),
        vendor.address,
      ]
        .join(' ')
        .toLowerCase();
      const compact = compactText(haystack);
      return tokens.every((token) => regionTokenMatches(token, haystack, compact));
    }
  }
}

/* ───────────────────────── 추천 로직 ───────────────────────── */

type Basis = 'featured' | 'instagram' | 'coupon' | 'balanced';
/**
 * 3단계에서 고를 수 있는 추천 기준.
 * 1단계에서 '내 위치 기준'(GPS)을 골라도 일반 지역과 똑같이 이 기준들 중에서 고르고,
 * 고른 기준을 그대로 따라 주변 반경 안의 매장을 추천합니다.
 */
type SelectableBasis = Basis;

/** 코드로 고정한 제휴 쿠폰이 1개 이상일 때도 '쿠폰 있는 곳 우선' 기준을 켭니다. */
const STATIC_COUPON_OPTION_ENABLED = VENDOR_COUPONS.length > 0;

type BasisOption = { id: SelectableBasis; label: string; hint: string };

/**
 * 3단계 추천 기준 목록.
 * '쿠폰 있는 곳 우선'은 활성 제휴 쿠폰(Supabase public.coupons 또는 코드 고정 쿠폰)이 1개 이상 있을 때만 보입니다.
 */
function basisOptionsFor(couponEnabled: boolean): BasisOption[] {
  return [
    { id: 'featured', label: '올 댓 플래너 추천 매장', hint: '카테고리별 추천 매장을 보여드려요' },
    ...(couponEnabled
      ? [{ id: 'coupon' as const, label: '쿠폰 있는 곳 우선', hint: '제휴 쿠폰이 있는 매장만 보여드려요' }]
      : []),
    { id: 'instagram', label: '인스타그램 있는 곳 우선', hint: '포트폴리오를 바로 확인할 수 있어요' },
    { id: 'balanced', label: '골고루 추천해 줘', hint: '선택한 카테고리·동네를 고루 섞어서' },
  ];
}

/** 3단계 기준의 기본 선택값 */
const DEFAULT_BASIS: SelectableBasis = 'balanced';

/** 예전 버전이 저장하던 거리 기준 값 — 지금은 3단계 선택지가 아니라 기본값으로 되돌립니다. */
const LEGACY_DISTANCE_BASIS_VALUES = ['distance', 'nearest'];

/**
 * 저장돼 있던 기준값이 지금은 고를 수 없는 값이면
 * 예전 'distance'·'nearest'는 기본값('골고루 추천해 줘')으로, 그 밖의 값(쿠폰 옵션이 꺼졌을 때의 'coupon' 등)은
 * 첫 번째 선택지('올 댓 플래너 추천 매장')로 안전하게 되돌립니다.
 */
function resolveBasis(value: unknown, options: BasisOption[]): SelectableBasis {
  if (options.some((option) => option.id === value)) return value as SelectableBasis;
  if (typeof value === 'string' && LEGACY_DISTANCE_BASIS_VALUES.includes(value)) return DEFAULT_BASIS;
  return options[0].id;
}

const BASIS_LABEL: Record<SelectableBasis, string> = {
  featured: '올 댓 플래너 추천',
  instagram: '인스타그램 있는 곳 우선',
  coupon: '쿠폰 있는 곳 우선',
  balanced: '골고루 추천',
};

const NEAR_RADIUS_KM = 100;
const MAX_TOTAL = 8;
const MIN_PER_CATEGORY = 2;
const MAX_PER_CATEGORY = 3;

/**
 * '올 댓 플래너 추천 매장' 카테고리별 노출 개수 — 선택한 지역 + 카테고리의 전체 매장 수 기준.
 * · 200곳 이상 → 10곳
 * · 100곳 이상 → 5곳
 * · 100곳 미만 → 기존처럼 3곳
 * (개수 판단은 검증 여부와 무관한 전체 매장 수로 하되, 실제 노출은 검증된 티어1/티어2 풀 안에서만 최대 이 개수까지 채웁니다.)
 */
function limitForCount(count: number): number {
  if (count >= 200) return 10;
  if (count >= 100) return 5;
  return MAX_PER_CATEGORY;
}

function distanceToUser(userPos: UserPosition | null, vendor: RecVendor): number | null {
  if (!userPos || vendor.lat === null || vendor.lng === null) return null;
  return haversineKm(userPos.lat, userPos.lng, vendor.lat, vendor.lng);
}

function shuffled<T>(list: T[]): T[] {
  const next = [...list];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** 같은 시·군·구 매장이 몰리지 않게 동네별로 번갈아 뽑습니다. (shuffleWithinGroup=false면 들어온 순서 그대로) */
function roundRobinByRegion(list: RecVendor[], shuffleWithinGroup = true): RecVendor[] {
  const groups = new Map<string, RecVendor[]>();
  for (const vendor of list) {
    const key = `${vendor.sido}|${vendor.sigungu}`;
    const group = groups.get(key) ?? [];
    group.push(vendor);
    groups.set(key, group);
  }
  const queues = [...groups.values()].map((group) => (shuffleWithinGroup ? shuffled(group) : group));
  const out: RecVendor[] = [];
  let index = 0;
  let added = true;
  while (added) {
    added = false;
    for (const queue of queues) {
      if (index < queue.length) {
        out.push(queue[index]);
        added = true;
      }
    }
    index += 1;
  }
  return out;
}

/** 사용자 위치에서 가까운 순으로 정렬합니다. 좌표가 없는 매장은 뒤로 보냅니다. */
function sortByDistance(list: RecVendor[], userPos: UserPosition | null): RecVendor[] {
  if (!userPos) return [...list];
  return [...list].sort((a, b) => {
    const da = distanceToUser(userPos, a);
    const db = distanceToUser(userPos, b);
    if (da === null && db === null) return a.name.localeCompare(b.name, 'ko');
    if (da === null) return 1;
    if (db === null) return -1;
    return da - db;
  });
}

/**
 * 선택한 추천 기준에 맞는 후보 순서를 만듭니다.
 * - '내 위치 기준'(near)일 때도 고른 기준을 그대로 따르고, 같은 티어·동네 안에서는 가까운 매장을 먼저 보여 줍니다.
 */
function rankVendors(
  list: RecVendor[],
  basis: SelectableBasis,
  userPos: UserPosition | null,
  near = false,
): RecVendor[] {
  if (list.length <= 1) return [...list];
  /** 일반 지역은 기준별로 섞고, '내 위치 기준'은 같은 조건 안에서 가까운 순으로 정렬합니다. */
  const order = (items: RecVendor[]) => (near ? sortByDistance(items, userPos) : shuffled(items));
  if (basis === 'featured') {
    // '올 댓 플래너 추천 매장' — 두 티어로 나눠 랭킹합니다(일반 지역은 각 티어 안에서 랜덤 셔플, '내 위치 기준'은 가까운 순).
    // · 티어 1: 인스타그램 + AI 분석 요약이 모두 확인된 매장
    // · 티어 2: 인스타그램 또는 AI 분석 요약 중 하나로 정상 영업이 확인된 매장
    // · 제외: 둘 다 없는 미검증 매장 (후보 단계에서 먼저 걸러집니다)
    // (수동 우선 노출 ID의 1번째·2번째 자리 배치는 generate → arrangeFeatured 에서 처리)
    const tierOne = order(list.filter((vendor) => vendor.hasInstagram && vendor.hasAiSummary));
    const tierOneIds = new Set(tierOne.map((vendor) => vendor.id));
    const tierTwo = order(
      list.filter((vendor) => !tierOneIds.has(vendor.id) && (vendor.hasInstagram || vendor.hasAiSummary)),
    );
    return [...tierOne, ...tierTwo];
  }
  if (basis === 'instagram') {
    const ordered = order(list);
    return [...ordered.filter((vendor) => vendor.hasInstagram), ...ordered.filter((vendor) => !vendor.hasInstagram)];
  }
  if (basis === 'coupon') {
    // 쿠폰 기준은 후보 자체를 쿠폰 있는 매장만으로 거릅니다(generate 참고).
    return order(list);
  }
  // 골고루: 동네를 번갈아 섞어서 — '내 위치 기준'이면 가까운 동네부터 순서대로 번갈아 뽑습니다.
  return near ? roundRobinByRegion(sortByDistance(list, userPos), false) : roundRobinByRegion(list);
}

/**
 * '올 댓 플래너 추천 매장'의 최종 후보 순서를 만듭니다.
 * - FEATURED_VENDOR_IDS(첫 자리 매장) → FEATURED_SECOND_SLOT_IDS(2위 정책 매장) → 일반 랭킹 순.
 * - 2위 정책 매장은 결과가 2곳 이상이면 반드시 index 1(2위), 이 매장 하나뿐이면 index 0(1위)에 놓입니다.
 * - 반환값은 화면에 보여 줄 list 에 이어 '다른 곳 보기'용 나머지 후보까지 붙인 전체 후보 순서입니다.
 */
function arrangeFeatured(featured: RecVendor[], ranked: RecVendor[], needed: number): RecVendor[] {
  const lead = featured.filter((vendor) => !FEATURED_SECOND_SLOT_IDS.includes(vendor.id));
  const secondSlot = featured.filter((vendor) => FEATURED_SECOND_SLOT_IDS.includes(vendor.id));
  const rest = [...ranked];
  const out: RecVendor[] = lead.slice(0, needed);
  for (const vendor of secondSlot) {
    if (out.length >= needed) break;
    // 다른 매장이 하나도 없으면 index 0(1위), 하나라도 있으면 1위 자리를 채운 뒤 index 1(2위)로 들어갑니다.
    if (out.length === 0 && rest.length > 0) out.push(rest.shift() as RecVendor);
    out.splice(Math.min(1, out.length), 0, vendor);
    if (out.length > needed) out.length = needed;
  }
  while (out.length < needed && rest.length > 0) out.push(rest.shift() as RecVendor);
  return [...out, ...rest];
}

/** 카테고리 수에 맞춰 카테고리별 추천 개수(2~3곳, 총 최대 8곳)를 정합니다. */
function allocationFor(count: number): number[] {
  const counts = Array<number>(count).fill(MIN_PER_CATEGORY);
  let remaining = MAX_TOTAL - counts.reduce((sum, value) => sum + value, 0);
  let guard = 0;
  while (remaining > 0 && guard < 50) {
    let changed = false;
    for (let i = 0; i < count && remaining > 0; i += 1) {
      if (counts[i] < MAX_PER_CATEGORY) {
        counts[i] += 1;
        remaining -= 1;
        changed = true;
      }
    }
    if (!changed) break;
    guard += 1;
  }
  return counts;
}

interface PoolResult {
  /** 선택한 지역 조건에 속한 매장만 뽑습니다. (상위 지역으로 넓혀 채우지 않음) */
  strict: RecVendor[];
  /** 상위 지역 확장 없음 — 항상 비어 있습니다 */
  extra: RecVendor[];
  /** 상위 지역 확장 없음 — 항상 null */
  widened: string | null;
}

/** 1단계에서 고른 지역에 속하는 매장인지 — '내 위치 기준'이면 현재 위치 반경(NEAR_RADIUS_KM) 안의 매장만 봅니다. */
function isInRegion(vendor: RecVendor, region: Region, userPos: UserPosition | null): boolean {
  if (region.kind === 'near') {
    const distance = distanceToUser(userPos, vendor);
    return distance !== null && distance <= NEAR_RADIUS_KM;
  }
  return matchesRegion(vendor, region);
}

/** 선택한 지역 밖의 매장은 절대 섞지 않습니다. 그 지역에 매장이 적거나 없으면 있는 만큼만 보여 줍니다. */
function buildPool(catVendors: RecVendor[], region: Region, userPos: UserPosition | null): PoolResult {
  return { strict: catVendors.filter((vendor) => isInRegion(vendor, region, userPos)), extra: [], widened: null };
}

interface SectionResult {
  categoryId: CategoryId;
  /** 지금 화면에 보여 주는 카테고리 추천 매장 (기준별 2~3곳, '올 댓 플래너 추천'은 매장 수에 따라 최대 10곳) */
  list: RecVendor[];
  /** 같은 조건의 전체 후보 순서 — '다른 곳 보기' 때 다음 후보에서 꺼내 씁니다 */
  candidates: RecVendor[];
  cursor: number;
  /** 상위 지역으로 넓혀 채웠다면 그 지역 이름 */
  widened: string | null;
}

type Step = 1 | 2 | 3 | 'result';
type GeoStatus = 'idle' | 'locating' | 'ready' | 'error';

/* ───────────────────────── 결과 상태 저장 (뒤로가기 복원용) ───────────────────────── */

/** 추천 결과 화면 상태를 sessionStorage에 저장하는 키 */
export const RECOMMEND_STATE_KEY = 'atp:recommend-state';
const RECOMMEND_STATE_VERSION = 3;
const VALID_REGION_KINDS: Region['kind'][] = ['all', 'sido', 'sigungu', 'keyword', 'near'];

interface StoredSection {
  categoryId: CategoryId;
  /** 현재 화면에 보여 주는 추천 매장 ID (순서 유지) */
  listIds: string[];
  /** '다른 곳 보기'용 전체 후보 매장 ID (순서 유지) */
  candidateIds: string[];
  cursor: number;
  widened: string | null;
}

interface StoredRecommendState {
  v: number;
  step: 'result';
  region: Region;
  selectedCats: CategoryId[];
  basis: Basis;
  nearEmpty: boolean;
  userPos: UserPosition | null;
  sections: StoredSection[];
  scrollY: number;
  savedAt: number;
}

function clearStoredRecommendState() {
  try {
    window.sessionStorage.removeItem(RECOMMEND_STATE_KEY);
  } catch {
    // 저장소를 쓸 수 없는 환경(시크릿 모드 등)에서는 조용히 건너뜁니다.
  }
}

function geoErrorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return '위치 권한이 꺼져 있어요. 브라우저 주소창의 위치 권한을 허용한 뒤 다시 눌러 주세요.';
  }
  if (error.code === error.TIMEOUT) {
    return '현재 위치를 찾는 데 시간이 오래 걸려요. 잠시 후 다시 시도해 주세요.';
  }
  return '현재 위치를 찾지 못했어요. 잠시 후 다시 시도해 주세요.';
}

/* ───────────────────────── 컴포넌트 ───────────────────────── */

export default function RecommendWizard({ categories, vendors }: RecommendWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [region, setRegion] = useState<Region | null>(null);
  const [selectedCats, setSelectedCats] = useState<CategoryId[]>([]);
  const [basis, setBasis] = useState<SelectableBasis>(DEFAULT_BASIS);
  const [userPos, setUserPos] = useState<UserPosition | null>(null);
  const [geoStatus, setGeoStatus] = useState<GeoStatus>('idle');
  const [geoMessage, setGeoMessage] = useState('');
  const [regionQuery, setRegionQuery] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [sections, setSections] = useState<SectionResult[]>([]);
  const [nearEmpty, setNearEmpty] = useState(false);
  const [toast, setToast] = useState<{ message: string; at: number } | null>(null);
  const { user, loading: authLoading, signInWithKakao } = useAuth();
  /** 매장별 찜 개수 + 찜 토글 시 공개 집계 낙관적 반영·서버 동기화 */
  const { applyToggle } = useFavoritesStore();
  /** 활성 제휴 쿠폰(Supabase public.coupons → 관리자 등록) — '쿠폰 있는 곳 우선' 기준과 '쿠폰 있음' 배지에 반영 */
  const { couponVendorIds, loading: couponsLoading } = useCoupons();
  /** 관리자 페이지에서 추가·수정·숨김한 업체 오버레이(public.vendor_changes) */
  const {
    changes: vendorChanges,
    hiddenIds: hiddenVendorIds,
    changeByVendorId: vendorChangeById,
    additions: addedVendors,
    loading: vendorOverlayLoading,
  } = useVendorChanges();
  const couponOptionEnabled = STATIC_COUPON_OPTION_ENABLED || couponVendorIds.size > 0;
  const basisOptions = useMemo<BasisOption[]>(() => basisOptionsFor(couponOptionEnabled), [couponOptionEnabled]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  /** 최초 1회 복원(또는 ?fresh=1 초기화)을 마쳤는지 */
  const hydratedRef = useRef(false);
  /** 복원 직후 단계 변경으로 판단해 맨 위로 스크롤하는 것을 건너뛰기 위한 플래그 */
  const restoringScrollRef = useRef(false);
  /** 복원할 스크롤 위치 — 결과 화면이 그려진 뒤 적용하고 null로 비웁니다 */
  const pendingScrollRef = useRef<number | null>(null);
  const prevStepRef = useRef<Step | null>(null);
  const scrollSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* 찜 목록은 로그인한 사용자에게만 보여 줍니다(비로그인 상태에서는 노출·저장하지 않음) */
  useEffect(() => {
    if (authLoading) return;
    setFavorites(user ? loadFavorites() : new Set());
  }, [user, authLoading]);

  /* 다른 화면에서 찜 상태가 바뀌면 함께 갱신 */
  useEffect(() => {
    const refresh = () => setFavorites(user && !authLoading ? loadFavorites() : new Set());
    window.addEventListener(FAVORITES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(FAVORITES_CHANGED_EVENT, refresh);
  }, [user, authLoading]);

  /** 추천 기준·'쿠폰 있음' 배지가 활성 쿠폰을 반영하도록 hasCoupon 을 합친 목록 (업체 오버레이도 함께 적용) */
  const vendorsWithCoupons = useMemo<RecVendor[]>(() => {
    let base: RecVendor[] = vendors;
    if (vendorChanges.length > 0) {
      const merged: RecVendor[] = [];
      for (const vendor of vendors) {
        if (hiddenVendorIds.has(vendor.id)) continue;
        const change = vendorChangeById.get(vendor.id);
        if (change && change.action === 'update') {
          merged.push({
            ...vendor,
            name: change.name === null ? vendor.name : change.name.trim() || vendor.name,
            phone: change.phone === null ? vendor.phone : change.phone.trim(),
            address: change.address === null ? vendor.address : change.address.trim(),
            sido: change.sido === null ? vendor.sido : change.sido.trim() || vendor.sido,
            sigungu: change.sigungu === null ? vendor.sigungu : change.sigungu.trim(),
            lat: change.lat ?? vendor.lat,
            lng: change.lng ?? vendor.lng,
            hasInstagram: change.instagram_url === null ? vendor.hasInstagram : !!change.instagram_url.trim(),
            hasAiSummary: change.ai_summary === null ? vendor.hasAiSummary : !!change.ai_summary.trim(),
          });
        } else {
          merged.push(vendor);
        }
      }
      for (const add of addedVendors) {
        merged.push({
          id: add.id,
          category: add.category,
          name: add.name,
          address: add.address,
          phone: add.phone,
          sido: add.sido,
          sigungu: add.sigungu,
          lat: add.lat,
          lng: add.lng,
          hasInstagram: !!add.instagramUrl,
          hasAiSummary: !!add.aiSummary,
          hasCoupon: false,
        });
      }
      base = merged;
    }
    if (couponVendorIds.size === 0) return base;
    return base.map((vendor) =>
      vendor.hasCoupon || !couponVendorIds.has(vendor.id) ? vendor : { ...vendor, hasCoupon: true },
    );
  }, [vendors, vendorChanges, hiddenVendorIds, vendorChangeById, addedVendors, couponVendorIds]);

  const vendorsByCategory = useMemo(() => {
    const map = new Map<CategoryId, RecVendor[]>();
    for (const vendor of vendorsWithCoupons) {
      const list = map.get(vendor.category) ?? [];
      list.push(vendor);
      map.set(vendor.category, list);
    }
    return map;
  }, [vendorsWithCoupons]);

  /** 직접 지역명 검색용 시·도 전체 목록 (매장 수 내림차순) */
  const sidoOptions = useMemo(() => {
    const map = new Map<string, { sido: string; count: number }>();
    for (const vendor of vendors) {
      if (!vendor.sido) continue;
      const sido = canonicalSido(vendor.sido);
      const entry = map.get(sido);
      if (entry) entry.count += 1;
      else map.set(sido, { sido, count: 1 });
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.sido.localeCompare(b.sido, 'ko'));
  }, [vendors]);

  /** 직접 지역명 검색용 시·군·구 목록 (동 이름으로 찾을 때를 대비해 주소 문자열도 함께 가집니다) */
  const sigunguOptions = useMemo(() => {
    const map = new Map<string, { key: string; sido: string; sigungu: string; count: number; addresses: string[] }>();
    for (const vendor of vendors) {
      if (!vendor.sido || !vendor.sigungu) continue;
      const sido = canonicalSido(vendor.sido);
      const key = `${sido}::${vendor.sigungu}`;
      const entry = map.get(key);
      if (entry) {
        entry.count += 1;
        if (vendor.address) entry.addresses.push(vendor.address);
      } else {
        map.set(key, {
          key,
          sido,
          sigungu: vendor.sigungu,
          count: 1,
          addresses: vendor.address ? [vendor.address] : [],
        });
      }
    }
    return [...map.values()]
      .map((option) => ({ ...option, addressHaystack: compactText(option.addresses.join(' ')) }))
      .sort((a, b) => b.count - a.count || a.sigungu.localeCompare(b.sigungu, 'ko'));
  }, [vendors]);

  /** 드롭다운 항목: 시·도 전체('부산 전체')가 항상 시·군·구 목록보다 맨 위에 옵니다. */
  const suggestions = useMemo<RegionSuggestion[]>(() => {
    const compactQuery = compactText(regionQuery.trim()).replace(/전체$/, '');
    if (!compactQuery) return [];

    const sidoMatches: RegionSuggestion[] = sidoOptions
      .filter((option) => {
        const names = [compactText(option.sido), compactText(shortSidoName(option.sido))];
        return names.some((name) => name.startsWith(compactQuery) || compactQuery.startsWith(name));
      })
      .map((option) => ({
        key: `sido::${option.sido}`,
        kind: 'sido',
        sido: option.sido,
        count: option.count,
        label: `${shortSidoName(option.sido)} 전체`,
      }));

    const sigunguCandidates = sigunguOptions
      .map((option) => {
        const shortSido = shortSidoName(option.sido);
        const nameHaystack = compactText(
          `${shortSido} ${option.sido} ${shortSido}${option.sigungu} ${option.sigungu} ${shortSigunguName(option.sigungu)}`,
        );
        const nameMatch = nameHaystack.includes(compactQuery);
        // 이름이 맞으면 먼저, 아니면 주소(동 이름 등) 안에 검색어가 있을 때 그 시·군·구를 보여 줍니다. ('성수' → 서울 성동구)
        const addressMatch = !nameMatch && option.addressHaystack.includes(compactQuery);
        return { option, nameMatch, addressMatch };
      })
      .filter((entry) => entry.nameMatch || entry.addressMatch)
      // 세종특별자치시처럼 시·도와 시·군·구 이름이 같은 항목은 '세종 전체' 하나로 합칩니다.
      .filter((entry) => shortSigunguName(entry.option.sigungu) !== shortSidoName(entry.option.sido));

    // 시·도 / 시·군·구 이름에 직접 맞는 항목이 하나라도 있으면, 하위 주소(동·면·도로명)에서만
    // 우연히 걸린 항목은 제외합니다. ('강동' → 서울 강동구만, 강릉시 강동면 제외)
    // '성수'·'청담'처럼 이름 매칭이 0건일 때만 주소 매칭 항목을 보여 줍니다.
    const hasNameMatch = sidoMatches.length > 0 || sigunguCandidates.some((entry) => entry.nameMatch);

    const sigunguMatches: RegionSuggestion[] = sigunguCandidates
      .filter((entry) => !hasNameMatch || entry.nameMatch)
      .sort((a, b) => Number(b.nameMatch) - Number(a.nameMatch) || b.option.count - a.option.count)
      .map(({ option }) => ({
        key: `sigungu::${option.key}`,
        kind: 'sigungu',
        sido: option.sido,
        sigungu: option.sigungu,
        count: option.count,
        label: `${shortSidoName(option.sido)} ${option.sigungu}`,
      }));

    return [...sidoMatches, ...sigunguMatches].slice(0, 8);
  }, [regionQuery, sidoOptions, sigunguOptions]);

  const orderedCats = useMemo(
    () => categories.map((category) => category.id).filter((id) => selectedCats.includes(id)),
    [categories, selectedCats],
  );

  /* 토스트 자동 닫힘 */
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  /* 단계가 바뀌면 맨 위로 (처음 마운트·뒤로가기 복원 때는 건너뜁니다) */
  useEffect(() => {
    const prev = prevStepRef.current;
    prevStepRef.current = step;
    if (prev === null || prev === step) return;
    if (restoringScrollRef.current) {
      restoringScrollRef.current = false;
      return;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [step]);

  /** 결과 화면 상태(단계·조건·추천 매장 목록·스크롤 위치)를 sessionStorage에 저장합니다. */
  const persistResult = useCallback(
    (opts: {
      region: Region | null;
      cats: CategoryId[];
      basis: Basis;
      userPos: UserPosition | null;
      nearEmpty: boolean;
      sections: SectionResult[];
      scrollY: number;
    }) => {
      if (!opts.region || opts.sections.length === 0) return;
      const payload: StoredRecommendState = {
        v: RECOMMEND_STATE_VERSION,
        step: 'result',
        region: opts.region,
        selectedCats: opts.cats,
        basis: opts.basis,
        nearEmpty: opts.nearEmpty,
        userPos: opts.userPos,
        sections: opts.sections.map((section) => ({
          categoryId: section.categoryId,
          listIds: section.list.map((vendor) => vendor.id),
          candidateIds: section.candidates.map((vendor) => vendor.id),
          cursor: section.cursor,
          widened: section.widened,
        })),
        scrollY: Math.max(0, Math.round(opts.scrollY)),
        savedAt: Date.now(),
      };
      try {
        window.sessionStorage.setItem(RECOMMEND_STATE_KEY, JSON.stringify(payload));
      } catch {
        // 저장 공간이 없거나 막혀 있으면 복원 없이 계속 동작합니다.
      }
    },
    [],
  );

  /** 지금 보이는 결과 화면과 스크롤 위치를 그대로 저장합니다. (상세 보기 클릭·페이지 이탈 직전에 호출) */
  const saveResultNow = useCallback(() => {
    if (step !== 'result') return;
    persistResult({
      region,
      cats: orderedCats,
      basis,
      userPos,
      nearEmpty,
      sections,
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
    });
  }, [basis, nearEmpty, orderedCats, persistResult, region, sections, step, userPos]);

  /* 결과 화면에서 스크롤을 멈추면 잠시 뒤 스크롤 위치를 저장하고, 페이지를 떠날 때도 저장합니다. */
  useEffect(() => {
    if (step !== 'result') return;
    const onScroll = () => {
      if (scrollSaveTimerRef.current) clearTimeout(scrollSaveTimerRef.current);
      scrollSaveTimerRef.current = setTimeout(() => {
        scrollSaveTimerRef.current = null;
        saveResultNow();
      }, 180);
    };
    const onLeave = () => {
      if (scrollSaveTimerRef.current) {
        clearTimeout(scrollSaveTimerRef.current);
        scrollSaveTimerRef.current = null;
      }
      saveResultNow();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onLeave();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (scrollSaveTimerRef.current) {
        clearTimeout(scrollSaveTimerRef.current);
        scrollSaveTimerRef.current = null;
      }
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [step, saveResultNow]);

  /* 진입 시: ?fresh=1 이면 저장 상태를 비우고 1/3부터, 아니면 저장된 추천 결과 화면과 스크롤 위치를 복원합니다. */
  useEffect(() => {
    if (hydratedRef.current) return;
    // 활성 쿠폰·업체 오버레이가 아직 안 왔으면 추천 기준·매장 목록을 정확히 복원할 수 없으므로 먼저 기다립니다.
    if (couponsLoading || vendorOverlayLoading) return;
    hydratedRef.current = true;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('fresh') === '1') {
        clearStoredRecommendState();
        params.delete('fresh');
        const rest = params.toString();
        replaceUrlSilently(`${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
        return;
      }
      const raw = window.sessionStorage.getItem(RECOMMEND_STATE_KEY);
      if (!raw) return;
      const stored = JSON.parse(raw) as Partial<StoredRecommendState> | null;
      const storedRegion = stored?.region as Region | undefined;
      if (
        !stored ||
        stored.v !== RECOMMEND_STATE_VERSION ||
        stored.step !== 'result' ||
        !storedRegion ||
        !VALID_REGION_KINDS.includes(storedRegion.kind) ||
        typeof storedRegion.label !== 'string'
      ) {
        clearStoredRecommendState();
        return;
      }

      const validCategoryIds = new Set(categories.map((category) => category.id));
      const cats = (Array.isArray(stored.selectedCats) ? stored.selectedCats : []).filter((id): id is CategoryId =>
        validCategoryIds.has(id as CategoryId),
      );
      if (cats.length === 0) {
        clearStoredRecommendState();
        return;
      }

      const vendorById = new Map(vendorsWithCoupons.map((vendor) => [vendor.id, vendor]));
      const restoredSections: SectionResult[] = [];
      for (const section of Array.isArray(stored.sections) ? stored.sections : []) {
        if (!section || !validCategoryIds.has(section.categoryId)) continue;
        const candidates = (Array.isArray(section.candidateIds) ? section.candidateIds : [])
          .map((id) => vendorById.get(id))
          .filter((vendor): vendor is RecVendor => !!vendor);
        const list = (Array.isArray(section.listIds) ? section.listIds : [])
          .map((id) => vendorById.get(id))
          .filter((vendor): vendor is RecVendor => !!vendor);
        if (candidates.length === 0 || list.length === 0) continue;
        restoredSections.push({
          categoryId: section.categoryId,
          list,
          candidates,
          cursor: typeof section.cursor === 'number' && section.cursor >= 0 ? section.cursor : list.length,
          widened: typeof section.widened === 'string' ? section.widened : null,
        });
      }
      if (restoredSections.length === 0) {
        clearStoredRecommendState();
        return;
      }

      // 예전에 저장된 'distance'·'nearest'나 지금 숨김 처리된 기준은 안전한 기본값으로 폴백합니다.
      const savedBasis: SelectableBasis = resolveBasis(stored.basis, basisOptions);
      const savedPos =
        stored.userPos && typeof stored.userPos.lat === 'number' && typeof stored.userPos.lng === 'number'
          ? stored.userPos
          : null;
      const savedScroll = typeof stored.scrollY === 'number' && stored.scrollY > 0 ? stored.scrollY : 0;

      restoringScrollRef.current = true;
      pendingScrollRef.current = savedScroll;
      setRegion(storedRegion);
      setSelectedCats(cats);
      setBasis(savedBasis);
      setUserPos(savedPos);
      setNearEmpty(!!stored.nearEmpty);
      setSections(restoredSections);
      setStep('result');
    } catch {
      clearStoredRecommendState();
    }
  }, [categories, vendorsWithCoupons, couponsLoading, vendorOverlayLoading, basisOptions]);

  /* 복원한 결과 화면이 그려진 뒤 저장해 둔 스크롤 위치로 되돌립니다. (레이아웃이 잡힐 때까지 몇 번 재시도) */
  useEffect(() => {
    if (step !== 'result') return;
    const target = pendingScrollRef.current;
    if (target === null) return;
    pendingScrollRef.current = null;
    if (target <= 0) return;
    let cancelled = false;
    let raf1 = requestAnimationFrame(() => {
      raf1 = requestAnimationFrame(() => {
        if (!cancelled) window.scrollTo({ top: target, left: 0, behavior: 'auto' });
      });
    });
    const timers = [120, 320, 600].map((delay) =>
      window.setTimeout(() => {
        if (!cancelled && Math.abs(window.scrollY - target) > 2) {
          window.scrollTo({ top: target, left: 0, behavior: 'auto' });
        }
      }, delay),
    );
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [step]);

  const showToast = useCallback((message: string) => {
    setToast({ message, at: Date.now() });
  }, []);

  const toggleFavorite = useCallback(
    (vendorId: string) => {
      if (authLoading) return;
      // 비로그인: 찜 상태를 토글·저장하지 않고 곧바로 카카오 로그인(회원가입)으로 이동합니다.
      if (!user) {
        void signInWithKakao(currentLoginPath());
        return;
      }
      const willAdd = !favorites.has(vendorId);
      const next = new Set(favorites);
      if (willAdd) next.add(vendorId);
      else next.delete(vendorId);
      setFavorites(next);
      writeFavorite(vendorId, willAdd);
      applyToggle(vendorId, willAdd);
      showToast(willAdd ? '찜한 매장에 담았어요' : '찜한 매장에서 뺐어요');
    },
    [favorites, user, authLoading, signInWithKakao, showToast, applyToggle],
  );

  /* ── 1단계 ── */
  const pickRegion = useCallback((next: Region) => {
    setRegion(next);
    setRegionQuery('');
    setSuggestOpen(false);
    setGeoMessage('');
  }, []);

  const handleNearClick = useCallback(() => {
    if (geoStatus === 'locating') return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoStatus('error');
      setGeoMessage('이 브라우저에서는 현재 위치 기능을 사용할 수 없어요.');
      return;
    }
    setGeoStatus('locating');
    setGeoMessage('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserPos({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        setGeoStatus('ready');
        setRegion({ kind: 'near', label: '내 위치 기준', searchQuery: '' });
        setRegionQuery('');
        setSuggestOpen(false);
      },
      (error) => {
        setGeoStatus('error');
        setGeoMessage(geoErrorMessage(error));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }, [geoStatus]);

  const pickSigungu = useCallback(
    (option: { sido: string; sigungu: string }) => {
      const sido = canonicalSido(option.sido);
      pickRegion({
        kind: 'sigungu',
        label: `${shortSidoName(sido)} ${option.sigungu}`,
        sido,
        sigungu: option.sigungu,
        searchQuery: shortSigunguName(option.sigungu),
      });
    },
    [pickRegion],
  );

  const pickSido = useCallback(
    (sido: string) => {
      const official = canonicalSido(sido);
      pickRegion({
        kind: 'sido',
        label: `${shortSidoName(official)} 전체`,
        sido: official,
        searchQuery: shortSidoName(official),
      });
    },
    [pickRegion],
  );

  /** 드롭다운에서 고른 항목('부산 전체' 또는 '부산 부산진구')을 적용합니다. */
  const pickSuggestion = useCallback(
    (option: RegionSuggestion) => {
      if (option.kind === 'sido') pickSido(option.sido);
      else if (option.sigungu) pickSigungu({ sido: option.sido, sigungu: option.sigungu });
    },
    [pickSido, pickSigungu],
  );

  /* ── 2단계 ── */
  const toggleCat = useCallback((id: CategoryId) => {
    setSelectedCats((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);
  const allCatsSelected = orderedCats.length === categories.length && categories.length > 0;
  const selectAllCats = useCallback(() => {
    setSelectedCats(categories.map((category) => category.id));
  }, [categories]);

  /* ── 3단계 → 결과 ── */
  const generate = useCallback(() => {
    if (!region || selectedCats.length === 0) return;
    const cats = categories.map((category) => category.id).filter((id) => selectedCats.includes(id));
    // '올 댓 플래너 추천 매장'은 선택한 지역+카테고리의 전체 매장 수에 따라 3·5·10곳,
    // 그 밖의 기준은 카테고리 수에 맞춰 2~3곳(총 최대 8곳)을 보여 줍니다.
    // 1단계에서 '내 위치 기준'을 골랐어도 3단계에서 고른 기준(basis)을 그대로 따릅니다.
    const near = region.kind === 'near';
    const counts = basis === 'featured' ? null : allocationFor(cats.length);
    const nearAllEmpty = false;

    const nextSections: SectionResult[] = cats.map((categoryId, index) => {
      const allVendors = vendorsByCategory.get(categoryId) ?? [];
      // '쿠폰 있는 곳 우선'은 쿠폰 있는 매장만 후보로 씁니다.
      const catVendors = basis === 'coupon' ? allVendors.filter((vendor) => vendor.hasCoupon) : allVendors;
      if (catVendors.length === 0) {
        return { categoryId, list: [], candidates: [], cursor: 0, widened: null };
      }
      // '올 댓 플래너 추천 매장' 노출 개수는 선택한 지역에 있는 이 카테고리 전체 매장 수(검증 여부 무관)로 정합니다.
      const rawCount = basis === 'featured' ? buildPool(catVendors, region, userPos).strict.length : 0;
      const needed = basis === 'featured' ? limitForCount(rawCount) : (counts as number[])[index];

      // 광고·제휴 슬롯(FEATURED_VENDOR_IDS)도 선택한 지역 안의 매장만 우선 노출합니다.
      // ('내 위치 기준'이면 현재 위치 반경 안에 있는 매장만)
      const featuredInCat =
        basis === 'featured'
          ? FEATURED_VENDOR_IDS.map((id) => catVendors.find((vendor) => vendor.id === id)).filter(
              (vendor): vendor is RecVendor => !!vendor && isInRegion(vendor, region, userPos),
            )
          : [];
      const featuredIds = new Set(featuredInCat.map((vendor) => vendor.id));
      const basePoolSource = featuredIds.size > 0 ? catVendors.filter((vendor) => !featuredIds.has(vendor.id)) : catVendors;
      // '올 댓 플래너 추천 매장'은 인스타그램 또는 AI 분석으로 정상 영업이 확인된 매장만 추천합니다.
      // (둘 다 없는 미검증 매장은 추천 결과에서 제외 — 일반 지도/검색에는 그대로 노출됩니다.)
      const poolSource =
        basis === 'featured'
          ? basePoolSource.filter((vendor) => vendor.hasInstagram || vendor.hasAiSummary)
          : basePoolSource;
      const pool: PoolResult = buildPool(poolSource, region, userPos);
      const ranked = [...rankVendors(pool.strict, basis, userPos, near), ...rankVendors(pool.extra, basis, userPos, near)];
      const candidates = basis === 'featured' ? arrangeFeatured(featuredInCat, ranked, needed) : ranked;
      const list = candidates.slice(0, needed);
      return { categoryId, list, candidates, cursor: list.length, widened: pool.widened };
    });

    setNearEmpty(nearAllEmpty);
    setSections(nextSections);
    setStep('result');
    // 결과 화면으로 들어가면 조건·추천 목록을 sessionStorage에 저장해 뒤로가기 때 그대로 복원합니다.
    persistResult({
      region,
      cats,
      basis,
      userPos,
      nearEmpty: nearAllEmpty,
      sections: nextSections,
      scrollY: 0,
    });
  }, [basis, categories, persistResult, region, selectedCats, userPos, vendorsByCategory]);

  /** 카드 한 칸만 같은 조건의 다음 후보로 바꿔 끼웁니다. */
  const replaceCard = useCallback(
    (categoryId: CategoryId, index: number) => {
      const section = sections.find((item) => item.categoryId === categoryId);
      if (!section) return;
      const total = section.candidates.length;
      const shown = new Set(section.list.map((vendor) => vendor.id));
      let cursor = section.cursor;
      let next: RecVendor | null = null;
      for (let tries = 0; tries < total; tries += 1) {
        const candidate = section.candidates[cursor % total];
        cursor += 1;
        if (!shown.has(candidate.id)) {
          next = candidate;
          break;
        }
      }
      if (!next) {
        showToast('같은 조건에서 더 보여드릴 매장이 없어요');
        return;
      }
      const chosen = next;
      const updatedSections = sections.map((item) => {
        if (item.categoryId !== categoryId) return item;
        const list = [...item.list];
        list[index] = chosen;
        return { ...item, list, cursor };
      });
      setSections(updatedSections);
      // 바꿔 끼운 결과도 저장해 두어 뒤로가기 때 같은 카드가 보이게 합니다.
      persistResult({
        region,
        cats: orderedCats,
        basis,
        userPos,
        nearEmpty,
        sections: updatedSections,
        scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
      });
    },
    [basis, nearEmpty, orderedCats, persistResult, region, sections, showToast, userPos],
  );

  const resetAll = useCallback(() => {
    clearStoredRecommendState();
    pendingScrollRef.current = null;
    setStep(1);
    setRegion(null);
    setSelectedCats([]);
    setBasis(DEFAULT_BASIS);
    setRegionQuery('');
    setSuggestOpen(false);
    setSections([]);
    setGeoMessage('');
  }, []);

  /** 결과 화면을 떠나 조건을 다시 고르는 경우 저장해 둔 결과 상태를 비웁니다. */
  const editConditions = useCallback(() => {
    clearStoredRecommendState();
    pendingScrollRef.current = null;
    setStep(1);
  }, []);

  /** 마법사 안의 `← 이전` — 1단계에서는 홈으로, 2·3·결과 단계에서는 직전 단계로 돌아갑니다. */
  const goBack = useCallback(() => {
    if (step === 1) {
      router.push('/');
      return;
    }
    if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
    else if (step === 'result') {
      clearStoredRecommendState();
      pendingScrollRef.current = null;
      setStep(3);
    }
  }, [step, router]);

  /* 지도에서 전체 보기 링크 */
  const mapHref = useMemo(() => {
    if (!region) return '/';
    const params = new URLSearchParams();
    if (region.searchQuery) params.set('q', region.searchQuery);
    if (orderedCats.length === 1) params.set('cat', orderedCats[0]);
    else if (orderedCats.length > 1) params.set('cats', orderedCats.join(','));
    params.set('view', 'map');
    const query = params.toString();
    return query ? `/?${query}` : '/';
  }, [orderedCats, region]);

  const stepNumber = step === 'result' ? 3 : step;
  const progressLabel = `${stepNumber}/3`;

  const basisLabel = BASIS_LABEL[basis];

  return (
    <div className="animate-fade-in">
      {/* 진행 바 + 이전 / 처음으로 */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={goBack}
          data-testid="recommend-prev-button"
          className="inline-flex h-9 items-center gap-1 rounded-full border border-line bg-white/80 px-3 text-[12.5px] font-medium text-ink/75 transition hover:border-brass/50 hover:text-brass-ink"
        >
          <IconArrowLeft className="h-4 w-4" />
          이전
        </button>
        <p className="text-[12.5px] font-semibold tabular-nums text-ink/70" aria-label={`${stepNumber}단계 중 ${stepNumber}단계`}>
          {progressLabel}
        </p>
        <button
          type="button"
          onClick={resetAll}
          className="inline-flex h-9 items-center rounded-full border border-line bg-white/80 px-3 text-[12.5px] font-medium text-ink/75 transition hover:border-brass/50 hover:text-brass-ink"
        >
          처음으로
        </button>
      </div>
      <div className="mt-2.5 flex gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={`h-1.5 flex-1 rounded-full transition-colors ${n <= stepNumber ? 'bg-ink' : 'bg-ink/10'}`}
          />
        ))}
      </div>

      {/* ───────── 1단계: 지역 ───────── */}
      {step === 1 && (
        <section className="mt-5 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-7" aria-label="1단계 지역 고르기">
          <p className="text-[12px] font-semibold tracking-wide text-brass-ink">1단계 · 지역</p>
          <h1 className="mt-1.5 text-[22px] font-semibold leading-snug tracking-tight text-ink sm:text-[26px]">
            어디서 찾아볼까요?
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
            지역을 고르면 선택한 동네에 있는 매장만 골라 드려요.
          </p>

          <p className="mt-6 text-[12px] font-semibold text-ink/60">인기 지역</p>
          <div className="mt-2.5 grid grid-cols-4 gap-2">
            {REGION_CHIPS.map((chip) => {
              const active = isChipActive(region, chip.region);
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => pickRegion(chip.region)}
                  aria-pressed={active}
                  className={`inline-flex h-10 w-full items-center justify-center whitespace-nowrap rounded-full border px-2 text-[13px] font-medium transition active:scale-[0.98] sm:px-3 ${
                    active
                      ? 'border-ink bg-ink text-ivory'
                      : 'border-line-strong bg-white text-ink/80 hover:border-brass/50 hover:text-ink'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleNearClick}
            aria-pressed={region?.kind === 'near'}
            className={`mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border px-4 text-[13.5px] font-semibold shadow-card transition active:scale-[0.98] sm:w-auto ${
              region?.kind === 'near'
                ? 'border-brass-ink bg-brass-ink text-ivory'
                : 'border-line-strong bg-white text-ink/80 hover:border-brass/50 hover:text-ink'
            }`}
          >
            <IconLocate className={`h-4 w-4 ${geoStatus === 'locating' ? 'animate-pulse' : ''}`} />
            {geoStatus === 'locating'
              ? '위치 확인 중…'
              : region?.kind === 'near'
                ? '내 위치 기준으로 설정됨'
                : '내 위치 기준'}
          </button>

          {geoStatus === 'error' && geoMessage && (
            <p role="status" className="mt-2.5 rounded-2xl bg-brass-wash/70 px-3.5 py-2 text-[12.5px] leading-relaxed text-brass-ink">
              {geoMessage}
            </p>
          )}

          <div className="mt-5">
            <label htmlFor="rec-region-query" className="text-[12px] font-semibold text-ink/60">
              지역명으로 직접 찾기
            </label>
            <div className="relative mt-2">
              <input
                id="rec-region-query"
                value={regionQuery}
                onChange={(event) => {
                  setRegionQuery(event.target.value);
                  setSuggestOpen(true);
                }}
                onFocus={() => setSuggestOpen(true)}
                onBlur={() => setTimeout(() => setSuggestOpen(false), 140)}
                onKeyDown={(event) => {
                  // Enter로는 아무것도 자동 선택하지 않습니다. 드롭다운 항목을 직접 눌러 골라야 지역이 정해집니다.
                  if (event.key === 'Enter') event.preventDefault();
                }}
                type="search"
                enterKeyHint="search"
                autoComplete="off"
                placeholder="예: 수원, 대전, 성수"
                className={`h-12 w-full rounded-full border border-line bg-white pl-4 text-[16px] text-ink outline-none transition placeholder:text-ink/35 focus:border-brass/60 focus:ring-2 focus:ring-brass/15 sm:text-[14px] ${
                  regionQuery ? 'pr-11' : 'pr-4'
                } [&::-webkit-search-cancel-button]:hidden`}
              />
              {regionQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setRegionQuery('');
                    setSuggestOpen(true);
                  }}
                  aria-label="지역 검색어 지우기"
                  className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-ink/40 transition hover:bg-ink/5 hover:text-ink"
                >
                  <IconClose className="h-[18px] w-[18px]" />
                </button>
              )}
            </div>

            {suggestOpen && regionQuery.trim() && suggestions.length === 0 && (
              <p className="mt-2 rounded-2xl border border-line bg-white px-3.5 py-3 text-[12.5px] leading-relaxed text-ink/55">
                ‘{regionQuery.trim()}’에 해당하는 지역이 없어요. 시·도나 시·군·구 이름으로 다시 찾아 주세요. (예: 부산, 강동구, 수원시)
              </p>
            )}

            {suggestOpen && regionQuery.trim() && suggestions.length > 0 && (
              <ul className="mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-lift" role="listbox" aria-label="지역 검색 결과">
                {suggestions.map((option) => (
                  <li key={option.key}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(event) => event.preventDefault()}
                      data-region-kind={option.kind}
                      onClick={() => pickSuggestion(option)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13.5px] font-medium text-ink/80 transition hover:bg-ivory/60"
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <IconMapPin className="h-3.5 w-3.5 shrink-0 text-brass/80" />
                        <span className="truncate">{option.label}</span>
                      </span>
                      <span className="shrink-0 text-[11.5px] text-ink/40">{option.count}곳</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-h-[18px] text-[12px] text-ink/45">
              {region ? `선택한 지역 · ${region.label}` : '지역을 하나 골라 주세요.'}
            </p>
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={!region}
              className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-7 text-[14px] font-semibold text-ivory transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-ink/15 disabled:text-ink/40"
            >
              다음
            </button>
          </div>
        </section>
      )}

      {/* ───────── 2단계: 카테고리 ───────── */}
      {step === 2 && (
        <section className="mt-5 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-7" aria-label="2단계 카테고리 고르기">
          <p className="text-[12px] font-semibold tracking-wide text-brass-ink">2단계 · 카테고리</p>
          <h1 className="mt-1.5 text-[22px] font-semibold leading-snug tracking-tight text-ink sm:text-[26px]">
            어떤 매장이 보고 싶어요?
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
            여러 개 골라도 좋아요. 고른 카테고리마다 추천 매장을 보여 드려요. 매장이 많은 동네는 더 많이 골라 드려요.
          </p>

          <div className="mt-5 space-y-2">
            {categories.map((category) => {
              const active = selectedCats.includes(category.id);
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => toggleCat(category.id)}
                  aria-pressed={active}
                  className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition ${
                    active
                      ? 'border-ink bg-white shadow-card'
                      : 'border-line bg-white/60 hover:border-brass/45 hover:bg-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: category.dot }}
                  />
                  <span className="min-w-0 flex-1 text-[14.5px] font-semibold leading-snug text-ink">
                    {category.label}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition ${
                      active ? 'border-ink bg-ink text-ivory' : 'border-line-strong bg-white text-transparent'
                    }`}
                  >
                    <IconCheck className="h-3 w-3" />
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={selectAllCats}
            aria-pressed={allCatsSelected}
            className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[12.5px] font-semibold text-ink/80 transition hover:border-brass/50 hover:text-brass-ink"
          >
            <IconCheck className="h-3.5 w-3.5" />
            전부 다 볼래요
          </button>

          <div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-h-[18px] text-[12px] text-ink/45">
              {orderedCats.length > 0
                ? `${orderedCats.length}개 선택됨`
                : '카테고리를 하나 이상 골라 주세요.'}
            </p>
            <button
              type="button"
              onClick={() => setStep(3)}
              disabled={orderedCats.length === 0}
              className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-7 text-[14px] font-semibold text-ivory transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-ink/15 disabled:text-ink/40"
            >
              다음
            </button>
          </div>
        </section>
      )}

      {/* ───────── 3단계: 기준 ───────── */}
      {step === 3 && (
        <section className="mt-5 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-7" aria-label="3단계 추천 기준 고르기">
          <p className="text-[12px] font-semibold tracking-wide text-brass-ink">3단계 · 추천 기준</p>
          <h1 className="mt-1.5 text-[22px] font-semibold leading-snug tracking-tight text-ink sm:text-[26px]">
            어떤 기준으로 추천할까요?
          </h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
            하나만 골라 주세요. 언제든 이전 버튼으로 돌아가 바꿀 수 있어요.
          </p>

          <div className="mt-5 space-y-2">
            {basisOptions.map((option) => {
              const active = basis === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setBasis(option.id)}
                  aria-pressed={active}
                  className={`flex w-full items-start gap-3 rounded-2xl border px-4 py-3.5 text-left transition ${
                    active
                      ? 'border-ink bg-white shadow-card'
                      : 'border-line bg-white/60 hover:border-brass/45 hover:bg-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border transition ${
                      active ? 'border-ink bg-ink' : 'border-line-strong bg-white'
                    }`}
                  >
                    {active && <span className="h-2 w-2 rounded-full bg-ivory" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold leading-snug text-ink">{option.label}</span>
                    <span className="mt-0.5 block text-[12px] leading-relaxed text-ink/50">{option.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-7 flex items-center justify-end">
            <button
              type="button"
              onClick={generate}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-7 text-[14px] font-semibold text-ivory shadow-card transition hover:bg-ink-soft sm:w-auto"
            >
              <IconSparkle className="h-4 w-4" />
              결과 보기
            </button>
          </div>
        </section>
      )}

      {/* ───────── 결과 ───────── */}
      {step === 'result' && region && (
        <div className="mt-5">
          <div className="rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-7">
            <p className="text-[12px] font-semibold tracking-wide text-brass-ink">추천 결과</p>
            <h1 className="mt-1.5 text-[21px] font-semibold leading-snug tracking-tight text-ink sm:text-[25px]">
              {region.kind === 'near' ? '내 주변에서 골라 드리는 매장' : `${region.label}에서 골라 드리는 매장`}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11.5px] font-medium text-ink/65">
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1">
                <IconMapPin className="h-3 w-3 text-brass/80" />
                {region.label}
              </span>
              {orderedCats.map((id) => {
                const category = categories.find((item) => item.id === id);
                if (!category) return null;
                return (
                  <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: category.dot }} />
                    {category.label}
                  </span>
                );
              })}
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1">
                <IconSparkle className="h-3 w-3 text-brass" />
                {basisLabel}
              </span>
            </div>

            {sections.map((section) => {
              const category = categories.find((item) => item.id === section.categoryId);
              if (!category) return null;
              // 선택한 지역에 이 카테고리 매장이 하나도 없는지 (빈 결과 안내 문구 구분용)
              const regionCategoryVendors = (vendorsByCategory.get(section.categoryId) ?? []).filter((vendor) =>
                isInRegion(vendor, region, userPos),
              );
              const regionHasCategoryVendors = regionCategoryVendors.length > 0;
              const regionHasVerifiedVendors = regionCategoryVendors.some(
                (vendor) => vendor.hasInstagram || vendor.hasAiSummary,
              );
              return (
                <section key={section.categoryId} className="mt-6" aria-label={`${category.label} 추천 매장`}>
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <h2 className="inline-flex min-w-0 items-center gap-2 text-[14.5px] font-semibold text-ink">
                      <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: category.dot }} />
                      <span className="truncate">{category.label}</span>
                      <span className="shrink-0 text-[11.5px] font-medium text-ink/40">{section.list.length}곳</span>
                    </h2>
                  </div>
                  <ul className="mt-2.5 space-y-2.5">
                    {section.list.map((vendor) => (
                      <li key={vendor.id}>
                        <ResultCard
                          vendor={vendor}
                          dot={category.dot}
                          distanceKm={distanceToUser(userPos, vendor)}
                          isFavorite={favorites.has(vendor.id)}
                          onToggleFavorite={() => toggleFavorite(vendor.id)}
                          onOpenDetail={saveResultNow}
                        />
                      </li>
                    ))}
                  </ul>
                  {section.list.length === 0 && (
                    <p data-testid="recommend-empty" className="mt-2 rounded-2xl bg-white px-3.5 py-3 text-[12px] leading-relaxed text-ink/55">
                      {!regionHasCategoryVendors
                        ? '이 지역에는 등록된 매장이 아직 없어요.'
                        : basis === 'coupon'
                          ? '이 카테고리에는 쿠폰 있는 매장이 아직 없어요.'
                          : basis === 'featured' && !regionHasVerifiedVendors
                            ? '이 지역에는 조건에 맞는 추천 매장이 아직 없어요.'
                            : '조건에 맞는 매장이 없어요.'}
                    </p>
                  )}
                </section>
              );
            })}

            <div className="mt-7 space-y-2.5">
              <Link
                href={mapHref}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-[14px] font-semibold text-ivory shadow-card transition hover:bg-ink-soft"
              >
                <IconMap className="h-4 w-4" />
                추천 조건으로 지도에서 전체 보기
              </Link>
              <button
                type="button"
                onClick={editConditions}
                className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line-strong bg-white px-3 text-[12.5px] font-semibold text-ink/80 transition hover:border-brass/50 hover:text-brass-ink"
              >
                조건 바꾸기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 토스트 */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4">
        {toast && (
          <p className="animate-fade-in rounded-full bg-ink px-4 py-2.5 text-[12.5px] font-medium text-ivory shadow-lift">
            {toast.message}
          </p>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── 추천 카드 ───────────────────────── */

function ResultCard({
  vendor,
  dot,
  distanceKm,
  isFavorite,
  onToggleFavorite,
  onOpenDetail,
}: {
  vendor: RecVendor;
  dot: string;
  distanceKm: number | null;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  /** '상세 보기' 클릭 직전에 스크롤 위치까지 저장 */
  onOpenDetail?: () => void;
}) {
  const hasBadges = vendor.hasCoupon || distanceKm !== null;
  const { getCount } = useFavoritesStore();
  const favoriteCountText = formatFavoriteCount(getCount(vendor.id));
  return (
    <article className="rounded-[20px] border border-line bg-white px-4 py-3.5 transition hover:border-brass/40">
      <div className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className="mt-[7px] h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: dot }}
        />
        <h3 className="min-w-0 flex-1 break-words text-[15.5px] font-semibold leading-snug text-ink">
          {vendor.name}
        </h3>
      </div>
      <p className="mt-1.5 flex items-start gap-1.5 pl-4 text-[12.5px] leading-relaxed text-ink/60">
        <IconMapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass/80" />
        <span className="min-w-0 break-words">{vendor.address}</span>
      </p>
      {vendor.phone && (
        <p className="mt-1 flex items-center gap-1.5 pl-4 text-[12px] text-ink/55">
          <IconPhone className="h-3.5 w-3.5 shrink-0 text-ink/35" />
          <span className="tabular-nums">{vendor.phone}</span>
        </p>
      )}
      {hasBadges && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 pl-4">
          {vendor.hasCoupon && (
            <span className="rounded-full bg-brass-wash px-2 py-0.5 text-[10.5px] font-semibold text-brass-ink">
              쿠폰 있음
            </span>
          )}
          {distanceKm !== null && (
            <span className="rounded-full bg-ivory px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-ink/65">
              {formatDistance(distanceKm)}
            </span>
          )}
        </div>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2 pl-4">
        <Link
          href={`/vendor/${encodeURIComponent(vendor.id)}`}
          onClick={onOpenDetail}
          className="inline-flex h-9 w-full items-center justify-center rounded-full bg-ink px-3 text-[12.5px] font-semibold text-ivory transition hover:bg-ink-soft"
        >
          상세 보기
        </Link>
        <button
          type="button"
          data-testid="favorite-button"
          aria-pressed={isFavorite}
          aria-label={favoriteCountText ? `${isFavorite ? '찜 해제' : '찜하기'} (찜 ${favoriteCountText}명)` : isFavorite ? '찜 해제' : '찜하기'}
          onClick={onToggleFavorite}
          className={`inline-flex h-9 w-full items-center justify-center gap-1 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-semibold transition active:scale-[0.98] ${
            isFavorite
              ? 'border-brass/50 bg-brass-wash text-brass-ink'
              : 'border-line-strong bg-white text-ink hover:border-brass/50 hover:text-brass-ink'
          }`}
        >
          {isFavorite ? <IconHeartFilled className="h-3.5 w-3.5 shrink-0 text-brass" /> : <IconHeart className="h-3.5 w-3.5 shrink-0" />}
          {isFavorite ? '찜됨' : '찜하기'}
          {favoriteCountText && (
            <span data-testid="favorite-count" className="tabular-nums opacity-80">
              · {favoriteCountText}
            </span>
          )}
        </button>
      </div>
    </article>
  );
}
