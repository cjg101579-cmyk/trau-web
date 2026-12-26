'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  canonicalSido,
  normalizeRegionTokens,
  regionNameTokenMatches,
  regionTokenMatches,
  shortSidoName,
  shortSigunguName,
} from '@/lib/regions';
import { distanceToVendor } from '@/lib/geo';
import { compactSearchText, vendorSearchHaystack } from '@/lib/phonetics';
import { blurActiveTextInput, vendorPath } from '@/lib/format';
import { FAVORITES_CHANGED_EVENT, loadFavorites, writeFavorite } from '@/lib/favorites';
import { preloadNaverMaps } from '@/lib/naverMaps';
import {
  clearExplorerState,
  consumeBackNavigationFlag,
  getPreviousUrl,
  readExplorerState,
  replaceUrlSilently,
  writeExplorerState,
  type ExplorerStoredState,
} from '@/lib/nav';
import { CATEGORY_BY_ID } from '@/config/categories';
import type {
  CategoryChipMeta,
  CategoryFilter,
  CategoryId,
  HallType,
  MapBounds,
  NaverMapRuntimeConfig,
  UserPosition,
  Vendor,
} from '@/lib/types';
import BackButton from './BackButton';
import EmptyState from './EmptyState';
import { currentLoginPath, useAuth } from './AuthProvider';
import { KakaoBubbleIcon } from './AuthButton';
import FilterBar, { type GeoStatus } from './FilterBar';
import { useFavoritesStore } from './FavoritesProvider';
import Footer, { LandingFooter } from './Footer';
import NaverMap from './NaverMap';
import SiteHeader from './SiteHeader';
import VendorCard from './VendorCard';
import VendorDetail from './VendorDetail';
import { useVendorChanges } from './VendorChangesProvider';
import { IconArrowLeft, IconChevronDown, IconClose, IconHeart, IconList, IconMap, IconNavigation, IconSearch, IconSparkle } from './icons';

interface ExplorerProps {
  categories: CategoryChipMeta[];
  vendorsByCategory: Record<string, Vendor[]>;
  naver: NaverMapRuntimeConfig;
  initialCategory: CategoryFilter;
}

const EMPTY_VENDORS: Vendor[] = [];

/** 결과 화면(목록+지도)을 주소창에 유지해 주는 파라미터가 하나라도 있는지 (q · cat · cats · view · saved · fav) */
function hasResultsUrlAnchor(params: URLSearchParams): boolean {
  return ['q', 'cat', 'cats', 'view', 'saved', 'fav'].some((key) => params.has(key));
}

/** 홈 검색 목록의 스크롤 위치를 기억하는 sessionStorage 키 (매장 상세 → 이전 복원용) */
const EXPLORER_SCROLL_KEY = 'atp:explorer-scroll';

/** 예식장 카테고리 보조 필터 — 전체 · 일반 예식장 · 호텔 예식장 */
type HallTypeFilter = 'all' | HallType;
const HALL_TYPE_FILTERS: { value: HallTypeFilter; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: '일반 예식장', label: '일반 예식장' },
  { value: '호텔 예식장', label: '호텔 예식장' },
];

/** 목록 정렬 — 추천순(기본, 기존 순서 그대로) · 가까운순 · 이름순 */
type VendorSort = 'recommended' | 'distance' | 'name';
const SORT_OPTIONS: { value: VendorSort; label: string }[] = [
  { value: 'recommended', label: '추천순' },
  { value: 'distance', label: '가까운순' },
  { value: 'name', label: '이름순' },
];

/** 위치 확인 실패 사유를 사용자 안내 문구로 바꿉니다. (검색줄 '내 위치 기준'과 지도 내 위치 버튼이 같은 문구 사용) */
function geoErrorMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return '위치 권한이 꺼져 있어요. 브라우저 주소창의 위치 권한을 허용한 뒤 다시 눌러 주세요.';
  }
  if (error.code === error.TIMEOUT) {
    return '현재 위치를 찾는 데 시간이 오래 걸려요. 잠시 후 다시 시도해 주세요.';
  }
  return '현재 위치를 찾지 못했어요. 잠시 후 다시 시도해 주세요.';
}

/** 매장 좌표가 지도 영역(남서~북동) 안에 있는지 */
function isWithinBounds(vendor: Vendor, bounds: MapBounds): boolean {
  if (vendor.lat === null || vendor.lng === null) return false;
  return (
    vendor.lat >= bounds.south &&
    vendor.lat <= bounds.north &&
    vendor.lng >= bounds.west &&
    vendor.lng <= bounds.east
  );
}

export default function Explorer({ categories, vendorsByCategory: staticVendorsByCategory, naver, initialCategory }: ExplorerProps) {
  const router = useRouter();
  const { user, loading: authLoading, signInWithKakao } = useAuth();
  /** 관리자 페이지에서 추가·수정·숨김한 업체 오버레이(public.vendor_changes)를 정적 목록에 덮어씁니다 */
  const { applyToCategoryMap } = useVendorChanges();
  /** 매장별 찜 개수 + 찜 토글 시 공개 집계 낙관적 반영·서버 동기화 */
  const { getCount, applyToggle } = useFavoritesStore();
  const vendorsByCategory = useMemo(
    () => applyToCategoryMap(staticVendorsByCategory),
    [applyToCategoryMap, staticVendorsByCategory],
  );
  const [category, setCategory] = useState<CategoryFilter>(initialCategory);
  /** 예식장 카테고리 안에서 `일반 예식장` · `호텔 예식장` 만 골라 보는 보조 필터 */
  const [hallTypeFilter, setHallTypeFilter] = useState<HallTypeFilter>('all');
  /** 지도 화면을 보는 중에 업종만 바꿀 때 지도 중심·줌을 그대로 유지하기 위한 신호 (NaverMap 에 전달) */
  const [preserveMapView, setPreserveMapView] = useState(false);
  /** 추천 마법사에서 넘어온 복수 카테고리(/?cats=suit,makeup) — 설정되면 업종 드롭다운 대신 이 카테고리들만 보여 줍니다 */
  const [multiCats, setMultiCats] = useState<CategoryId[] | null>(null);
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [favOnly, setFavOnly] = useState(false);
  const [nearby, setNearby] = useState(false);
  /** 목록 정렬 — 기본은 추천순(기존 순서 그대로) */
  const [sort, setSort] = useState<VendorSort>('recommended');
  const [userPos, setUserPos] = useState<UserPosition | null>(null);
  const [geoStatus, setGeoStatus] = useState<GeoStatus>('idle');
  const [geoMessage, setGeoMessage] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** '현 지도에서 검색'·지도→목록 전환으로 적용한 지도 영역 — 카테고리·찜 필터와 함께 이 영역 안의 매장만 보여 줍니다 */
  const [boundsFilter, setBoundsFilter] = useState<MapBounds | null>(null);
  /** 지금 화면에 보이는 지도 영역 (확대·축소·이동할 때마다 NaverMap 이 알려 줍니다) */
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(null);
  /** 목록 전환 시 최신 지도 영역·기본 목록을 즉시 읽기 위한 참조 */
  const mapBoundsRef = useRef<MapBounds | null>(null);
  const mapBoundsKeyRef = useRef('');
  const baseFilteredRef = useRef<Vendor[]>([]);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  /**
   * 결과 화면(목록+지도)에 들어와 머무는 중인지.
   * - 검색어·업종·내 위치·찜·공유 링크(?v=)·지도 보기(?view=)·현 지도 검색 등으로 결과 화면에 들어오면 true,
   *   로고·첫 화면으로 명시적으로 돌아갈 때(goHome)만 false로 돌립니다.
   * - 업종을 바꾸거나 선택 매장을 닫아도(=selectedId만 null이 되어도) 결과 화면에서 랜딩으로 튕기지 않도록,
   *   isLanding이 이 값 하나를 기준으로 합니다.
   */
  const [entered, setEntered] = useState(false);
  const [resultsShownOnce, setResultsShownOnce] = useState(false);
  const [toast, setToast] = useState<{ message: string; at: number } | null>(null);
  /** 공유 링크(?v=)로 진입한 첫 선택 — 상세 카드 대신 지도가 첫 화면에 보이도록 스크롤을 한 번 건너뜁니다 */
  const deepLinkFocusRef = useRef(false);
  /** 뒤로가기로 돌아왔을 때 복원할 목록 스크롤 위치 */
  const pendingScrollRef = useRef<number | null>(null);
  /** 최초 1회 마운트 복원(URL·sessionStorage)을 마쳤는지 — 복원 전 빈 상태로 저장되지 않게 합니다 */
  const [hydrated, setHydrated] = useState(false);

  /* 브라우저 저장소의 찜 목록 불러오기 + 공유 링크(?v=) 초기 선택 + 지도 보기(?view=map) 진입 */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const backNav = consumeBackNavigationFlag();
    /* 결과 화면(목록+지도)으로 들어오는 진입인지 — 아래에서 하나라도 걸리면 entered=true */
    let shouldEnter = false;
    /* 매장 상세로 떠나기 전 목록 스크롤 위치가 남아 있으면 같은 주소(검색·보기 상태)일 때만 복원합니다. */
    try {
      const savedRaw = window.sessionStorage.getItem(EXPLORER_SCROLL_KEY);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw) as { search?: string; scrollY?: number } | null;
        if (saved && saved.search === window.location.search && typeof saved.scrollY === 'number' && saved.scrollY > 0) {
          pendingScrollRef.current = saved.scrollY;
        }
        window.sessionStorage.removeItem(EXPLORER_SCROLL_KEY);
      }
    } catch {
      // 저장소를 쓸 수 없는 환경에서는 스크롤 복원 없이 계속 동작합니다.
    }

    /* ① 주소창에 검색·필터 상태(q/cat/cats/view/saved/v)가 있으면 언제나 그것을 최우선으로 반영합니다.
          ② 매장 상세 등에서 '← 이전'으로 돌아온 것이라면 sessionStorage에 저장해 둔 마지막 상태 중
             주소창에 없는 항목만 보완해 그 화면을 그대로 복원합니다. (예: ?v= 공유 링크가 ?cat=... 로 정리된 뒤 복귀) */
    const urlHasState = ['q', 'cat', 'cats', 'view', 'saved', 'fav', 'v'].some((key) => params.has(key));
    const stored = backNav ? readExplorerState() : null;
    if (stored) {
      let changed = false;
      if (!params.has('q') && stored.q && stored.q.trim()) {
        params.set('q', stored.q.trim());
        changed = true;
      }
      if (!params.has('cat') && !params.has('cats')) {
        if (stored.cats && stored.cats.length > 1) {
          params.set('cats', stored.cats.join(','));
          changed = true;
        } else if (stored.cat && stored.cat !== 'all') {
          params.set('cat', stored.cat);
          changed = true;
        }
      }
      if (!params.has('view') && stored.view === 'map') {
        params.set('view', 'map');
        changed = true;
      }
      if (!params.has('saved') && !params.has('fav') && stored.saved) {
        params.set('saved', '1');
        changed = true;
      }
      if (stored.v) {
        params.set('v', stored.v);
        changed = true;
      }
      if (changed) {
        const restoredQuery = params.toString();
        replaceUrlSilently(`${window.location.pathname}?${restoredQuery}${window.location.hash}`);
      }
    } else if (!urlHasState && !backNav) {
      // 로고·첫 화면으로 새로 들어온 경우 이전 검색 상태는 초기화합니다.
      clearExplorerState();
    }

    const sharedId = params.get('v');
    const viewParam = params.get('view');
    const wantMap = viewParam === 'map';
    /** ?view=list — 목록 탭으로 결과 화면 진입/유지 */
    const wantList = viewParam === 'list';
    const wantFav = params.get('saved') === '1' || params.get('fav') === '1';
    // 추천 마법사 CTA(/?q=강남&cat=suit ...)에서 넘어온 검색어
    const qParam = params.get('q');
    if (qParam && qParam.trim()) {
      setQuery(qParam.trim());
      shouldEnter = true;
    }

    const catParam = params.get('cat');
    let nextCategory: CategoryFilter | null = null;
    let dirty = false;
    let openedSharedVendor = false;

    // 추천 마법사 CTA 의 복수 카테고리(/?cats=suit,makeup) — 2개 이상일 때만 복수 모드
    const catsParam = params.get('cats');
    if (catsParam) {
      const validCats = catsParam
        .split(',')
        .map((item) => item.trim())
        .filter((item): item is CategoryId =>
          categories.some((option) => option.id === item && option.id !== 'all'),
        );
      if (validCats.length > 1) {
        setMultiCats(validCats);
        setCategory('all');
        dirty = true;
        shouldEnter = true;
      } else if (validCats.length === 1) {
        nextCategory = validCats[0];
        setCategory(nextCategory);
        dirty = true;
        shouldEnter = true;
      } else {
        params.delete('cats');
        dirty = true;
      }
    }

    if (catParam && categories.some((item) => item.id === catParam)) {
      nextCategory = catParam as CategoryFilter;
      setCategory(nextCategory);
      shouldEnter = true;
    }
    // '?cat=all' 은 기본값이라 주소창에서 정리합니다.
    if (catParam === 'all') {
      params.delete('cat');
      dirty = true;
    }

    if (wantMap || wantList) {
      // ?view=map — 결과 화면의 지도 탭으로 진입(지도 보기·추천 CTA). ?view=list — 목록 탭으로 결과 화면 유지.
      // view 는 주소창에 남겨 두어 새로고침·뒤로가기로 돌아와도 같은 화면이 유지되게 합니다.
      shouldEnter = true;
      if (wantMap) setMobileView('map');
    }

    if (wantFav) {
      // 프로필 메뉴 '찜한 업체' 진입: 찜한 매장만 보기를 바로 켭니다.
      // 주소창에는 ?saved=1 을 남겨 두어 로그인 후에도 이 화면으로 돌아오게 합니다.
      setFavOnly(true);
      params.delete('fav');
      params.set('saved', '1');
      dirty = true;
      shouldEnter = true;
    }

    if (sharedId) {
      const pool: Vendor[] = Object.values(vendorsByCategory).flat();
      const found = pool.find((vendor) => vendor.id === sharedId);
      if (found) {
        nextCategory = found.category;
        setCategory(found.category);
        setSelectedId(found.id);
        // 모바일에서는 목록이 아니라 지도 탭을 열어 해당 매장 핀으로 포커스합니다.
        setMobileView('map');
        deepLinkFocusRef.current = true;
        shouldEnter = true;
        openedSharedVendor = true;
      }
      dirty = true;
      params.delete('v');
    }

    if (dirty) {
      // 공유 파라미터는 주소창에서 정리 (?cat=suit|hanbok 은 공유 링크용으로 유지)
      if (nextCategory && nextCategory !== 'all') params.set('cat', nextCategory);
      else params.delete('cat');
      // 공유 매장 링크(?v=)는 지도 탭으로 열었으므로 주소에도 view=map 을 남겨 새로고침·뒤로가기와 일치시킵니다
      if (openedSharedVendor) params.set('view', 'map');
      const rest = params.toString();
      replaceUrlSilently(`${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    }
    if (shouldEnter) setEntered(true);
    setHydrated(true);
    // 최초 1회만 실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 검색·필터·보기 상태를 sessionStorage에도 저장합니다. (매장 상세에서 '← 이전'으로 돌아올 때 URL이 비어도 복원) */
  useEffect(() => {
    if (!hydrated) return;
    const q = query.trim();
    const saved: ExplorerStoredState = {};
    if (q) saved.q = q;
    if (multiCats && multiCats.length > 1) saved.cats = multiCats;
    else if (category !== 'all') saved.cat = category;
    if (mobileView === 'map') saved.view = 'map';
    if (favOnly) saved.saved = true;
    if (selectedId) saved.v = selectedId;
    if (saved.q || saved.cats || saved.cat || saved.view || saved.saved || saved.v) writeExplorerState(saved);
    else clearExplorerState();
  }, [hydrated, query, category, multiCats, mobileView, favOnly, selectedId]);

  /* 프로필 메뉴의 '찜한 업체' — 홈에서 이미 보고 있을 때는 새로고침 없이 찜 필터만 켭니다 */
  useEffect(() => {
    const onOpenFavorites = () => {
      setFavOnly(true);
      setEntered(true);
    };
    window.addEventListener('trau:open-favorites', onOpenFavorites);
    return () => window.removeEventListener('trau:open-favorites', onOpenFavorites);
  }, []);

  /* 찜 목록은 로그인한 사용자에게만 보여 줍니다(비로그인 상태에서는 노출·저장하지 않음) */
  useEffect(() => {
    if (authLoading) return;
    setFavorites(user ? loadFavorites() : new Set());
  }, [user, authLoading]);

  /* 다른 기기 동기화(hydrate)·다른 화면에서 찜 상태가 바뀌면 함께 갱신 */
  useEffect(() => {
    const refresh = () => setFavorites(user && !authLoading ? loadFavorites() : new Set());
    window.addEventListener(FAVORITES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(FAVORITES_CHANGED_EVENT, refresh);
  }, [user, authLoading]);

  /* 토스트 자동 닫힘 */
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  /* 첫 화면에서도 네이버 지도 SDK를 백그라운드로 미리 받아 둡니다 (첫 검색 시 지도 로딩 단축) */
  useEffect(() => {
    const keyId = naver.keyId;
    if (!keyId) return;
    let cancelled = false;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    const run = () => {
      if (!cancelled) preloadNaverMaps(keyId, naver.keyParam);
    };
    let idleId: number | undefined;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(run, { timeout: 1500 });
    } else {
      timerId = setTimeout(run, 600);
    }
    return () => {
      cancelled = true;
      if (idleId !== undefined && typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(idleId);
      if (timerId !== undefined) clearTimeout(timerId);
    };
  }, [naver.keyId, naver.keyParam]);

  /* ESC 로 상세 닫기 */
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId]);

  const notify = useCallback((message: string) => {
    setToast({ message, at: Date.now() });
  }, []);

  /** 주소창의 검색·보기 상태(q·cat·view)를 히스토리 추가 없이 조용히 갱신합니다. 뒤로가기로 돌아와도 같은 화면이 복원되게 합니다. */
  const syncUrlParams = useCallback((mutate: (params: URLSearchParams) => void) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    mutate(url.searchParams);
    const search = url.searchParams.toString();
    replaceUrlSilently(`${url.pathname}${search ? `?${search}` : ''}${url.hash}`);
  }, []);

  const categoryVendors = useMemo(() => {
    if (multiCats) {
      return multiCats.flatMap((id) => vendorsByCategory[id] ?? EMPTY_VENDORS);
    }
    if (category === 'all') {
      return categories
        .filter((item) => item.id !== 'all')
        .flatMap((item) => vendorsByCategory[item.id] ?? EMPTY_VENDORS);
    }
    return vendorsByCategory[category] ?? EMPTY_VENDORS;
  }, [category, categories, multiCats, vendorsByCategory]);

  const activeChip = categories.find((item) => item.id === category) ?? categories[0];
  const searchPlaceholder = activeChip?.placeholder ?? '지역·매장 검색';

  const normalizedQuery = query.trim().toLowerCase();
  // '부산 전체'처럼 뒤에 '전체'가 붙은 검색어도 '부산'으로 찾습니다.
  const queryTokens = useMemo(() => normalizeRegionTokens(normalizedQuery), [normalizedQuery]);

  // 검색어가 시·도 또는 시·군·구 이름에 직접 맞는 매장이 1곳 이상 있으면,
  // 그 지역 매장만 보여 주고 다른 지역의 도로명·동·면 주소에서만 우연히 걸린 매장은 뺍니다.
  // (예: '이천' → 경기도 이천시만, 대구 남구 '이천로' 제외 / '강남' → 서울 강남구만, 진주 '강남로' 제외)
  // 이런 지역 이름 매칭이 0곳이면('성수', '청담', '제이케이' 등) 기존처럼 상호명·전체 주소로 찾습니다.
  const directRegionMatchIds = useMemo(() => {
    if (queryTokens.length === 0) return null;
    const matched = categoryVendors.filter((vendor) =>
      queryTokens.every((token) => regionNameTokenMatches(token, vendor.sido, vendor.sigungu)),
    );
    return matched.length > 0 ? new Set(matched.map((vendor) => vendor.id)) : null;
  }, [categoryVendors, queryTokens]);

  /**
   * 지도 영역(boundsFilter)을 빼고 검색어·업종·찜 등으로 거른 목록.
   * 지도 핀은 언제나 이 목록 전체를 그려서 지도를 옮겨도 새 동네 핀이 보이게 하고,
   * 목록 카드만 boundsFilter 로 한 번 더 거릅니다.
   */
  const baseFiltered = useMemo(() => {
    let list = categoryVendors.filter((vendor) => {
      if (favOnly && (!user || !favorites.has(vendor.id))) return false;
      if (category === 'hall' && !multiCats && hallTypeFilter !== 'all' && vendor.hallType !== hallTypeFilter) {
        return false;
      }
      if (queryTokens.length > 0 && directRegionMatchIds) {
        // 지역 이름에 직접 맞는 검색어면 그 지역 매장만 남깁니다.
        if (!directRegionMatchIds.has(vendor.id)) return false;
      } else if (queryTokens.length > 0) {
        // 매장명·시도(약칭 포함)·시군구(접미사 제외 포함)·업종·주소·전화번호를
        // ① 띄어쓴 그대로와 ② 공백을 모두 지운 문자열 두 가지로 비교합니다.
        // 예: "제이케이옴므" ↔ "제이케이 옴므", "리젠트 옴므" ↔ "리젠트옴므 은평점", "강남맞춤" ↔ "강남구 … 맞춤정장"
        // 매장명 속 영문 이니셜과 한글 글자 이름도 서로 찾을 수 있게 발음 표기를 덧붙입니다.
        // (예: "에이치" → HK테일러, "jk" → 제이케이 옴므)
        const category = CATEGORY_BY_ID[vendor.category];
        const haystack = vendorSearchHaystack(
          [
            vendor.sido,
            canonicalSido(vendor.sido),
            shortSidoName(vendor.sido),
            vendor.sigungu,
            shortSigunguName(vendor.sigungu),
            category?.label ?? '',
            category?.chipLabel ?? '',
            ...(category?.keywords ?? []),
            vendor.subCategory,
            vendor.address,
            vendor.phone,
          ],
          vendor.name,
        );
        const compactHaystack = compactSearchText(haystack);
        const matches = queryTokens.every((token) => regionTokenMatches(token, haystack, compactHaystack));
        if (!matches) return false;
      }
      return true;
    });

    if (sort === 'distance' && userPos) {
      const position = userPos;
      const withDistance = list.map((vendor) => ({ vendor, distance: distanceToVendor(position, vendor) }));
      withDistance.sort((a, b) => {
        if (a.distance === null && b.distance === null) return a.vendor.order - b.vendor.order;
        if (a.distance === null) return 1;
        if (b.distance === null) return -1;
        return a.distance - b.distance;
      });
      list = withDistance.map((entry) => entry.vendor);
    } else if (sort === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    }
    return list;
  }, [categoryVendors, category, multiCats, hallTypeFilter, favOnly, favorites, user, queryTokens, directRegionMatchIds, sort, userPos]);
  baseFilteredRef.current = baseFiltered;

  /** 목록에 실제로 보여 주는 매장 — 지도 영역 필터가 켜져 있으면 그 영역 안의 매장만 */
  const filtered = useMemo(
    () => (boundsFilter ? baseFiltered.filter((vendor) => isWithinBounds(vendor, boundsFilter)) : baseFiltered),
    [baseFiltered, boundsFilter],
  );

  /** 지금 화면에 보이는 지도 영역 안의 매장 수 — 지도 탭의 `목록 N` 배지에 표시합니다 */
  const mapVisibleCount = useMemo(
    () => (mapBounds ? baseFiltered.filter((vendor) => isWithinBounds(vendor, mapBounds)).length : null),
    [baseFiltered, mapBounds],
  );
  /** 지도 탭에서는 화면에 보이는 핀 개수, 목록 탭에서는 목록 개수 */
  const tabListCount = mobileView === 'map' && mapVisibleCount !== null ? mapVisibleCount : filtered.length;

  const selectedVendor = useMemo(
    () => (selectedId ? baseFiltered.find((vendor) => vendor.id === selectedId) ?? null : null),
    [baseFiltered, selectedId],
  );

  /** 지도에서 보이는 영역이 바뀔 때마다 기록 (확대·축소·이동 모두) */
  const handleMapBoundsChange = useCallback((bounds: MapBounds | null) => {
    const key = bounds
      ? `${bounds.south.toFixed(5)},${bounds.west.toFixed(5)},${bounds.north.toFixed(5)},${bounds.east.toFixed(5)}`
      : '';
    if (mapBoundsKeyRef.current === key) return;
    mapBoundsKeyRef.current = key;
    mapBoundsRef.current = bounds;
    setMapBounds(bounds);
  }, []);

  /** `현재 지도 영역 ×` — 지도 영역 필터를 풀고 전체 목록(전국)으로 되돌립니다 */
  const clearBoundsFilter = useCallback(() => {
    setBoundsFilter(null);
  }, []);

  const nearbyPos = nearby && userPos ? userPos : null;
  /** 가까운순 정렬이 실제로 적용 중인지 (위치를 아는 경우) */
  const distanceSort = sort === 'distance' && userPos !== null;
  /** 카드·상세에 거리 배지를 보여 줄지 — 가까운순 정렬 중이거나 내 위치 기준이 켜진 경우 */
  const showDistance = distanceSort || nearbyPos !== null;

  /** /?saved=1 직접 진입한 비로그인 사용자 — 찜 목록 대신 로그인 안내를 보여 줍니다 */
  const savedLoginRequired = favOnly && !authLoading && !user;

  /**
   * 첫 화면(랜딩) = 결과 화면에 들어온 적(entered) 없음 AND 검색어 없음 AND 내 위치 기준 미활성 AND 찜만 보기 미활성
   * AND 선택된 매장 없음 AND 지도 영역 검색 미활성.
   * 검색어 입력·업종 선택·내 위치 기준·찜한 매장·공유 링크(?v=)·지도 보기(?view=map)·현 지도 검색 중
   * 하나라도 걸리면 entered 가 켜져 결과 화면(목록 + 지도)으로 전환됩니다.
   * ※ 업종(category)이나 선택 매장(selectedId)만 바뀌어도 entered 는 꺼지지 않아, 결과 화면에서 업종을
   *   바꿔도 첫 화면으로 돌아가지 않습니다.
   */
  const isLanding =
    !entered &&
    normalizedQuery === '' &&
    multiCats === null &&
    !favOnly &&
    !nearby &&
    selectedId === null &&
    boundsFilter === null;

  /* 결과 화면을 한 번이라도 연 뒤에는 랜딩으로 돌아가도 언마운트하지 않아 지도 타일·인스턴스를 재사용합니다. */
  useEffect(() => {
    if (!isLanding) setResultsShownOnce(true);
  }, [isLanding]);

  /** 현재 검색 목록의 스크롤 위치를 저장합니다. (매장 상세 이동·페이지 이탈 직전에 호출) */
  const saveExplorerScroll = useCallback(() => {
    if (typeof window === 'undefined' || window.location.search === '') return;
    try {
      window.sessionStorage.setItem(
        EXPLORER_SCROLL_KEY,
        JSON.stringify({ search: window.location.search, scrollY: Math.round(window.scrollY), at: Date.now() }),
      );
    } catch {
      // 저장소를 쓸 수 없으면 복원 없이 계속 동작합니다.
    }
  }, []);

  /* 검색 결과 화면에서 페이지를 떠날 때(다른 페이지 이동·새로고침 등) 스크롤 위치를 기억합니다. */
  useEffect(() => {
    if (isLanding) return;
    const onLeave = () => saveExplorerScroll();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onLeave();
    };
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isLanding, saveExplorerScroll]);

  /* 뒤로가기로 돌아왔을 때 저장해 둔 목록 스크롤 위치로 되돌립니다. (목록이 그려질 때까지 몇 번 재시도) */
  useEffect(() => {
    if (isLanding || !resultsShownOnce || filtered.length === 0) return;
    const target = pendingScrollRef.current;
    if (target === null) return;
    pendingScrollRef.current = null;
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
  }, [isLanding, resultsShownOnce, filtered.length]);

  /**
   * 필터 초기화(전체 카테고리 보기 · 검색 초기화) — 결과 화면은 유지합니다.
   * 결과 화면의 업종·검색어·찜·현 지도 영역 필터만 비우고, 주소에 남는 결과-화면 표시가 없으면
   * 지금 보고 있는 탭을 view 파라미터로 남겨 새로고침·뒤로가기와 일치시킵니다.
   */
  const resetFilters = useCallback(() => {
    setQuery('');
    setMultiCats(null);
    setHallTypeFilter('all');
    setPreserveMapView(false);
    setFavOnly(false);
    setNearby(false);
    setSort('recommended');
    setSelectedId(null);
    setBoundsFilter(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('q');
      url.searchParams.delete('cats');
      url.searchParams.delete('saved');
      url.searchParams.delete('fav');
      if (!hasResultsUrlAnchor(url.searchParams)) {
        url.searchParams.set('view', mobileView === 'map' ? 'map' : 'list');
      }
      replaceUrlSilently(`${url.pathname}${url.search}${url.hash}`);
      clearExplorerState();
    }
  }, [mobileView]);

  /** 로고 클릭·'지도로 돌아가기' → 깔끔한 첫 화면으로 (진행 중인 검색·업종·탭 모두 초기화) */
  const goHome = useCallback(() => {
    setQuery('');
    setMultiCats(null);
    setHallTypeFilter('all');
    setPreserveMapView(false);
    setFavOnly(false);
    setNearby(false);
    setSort('recommended');
    setSelectedId(null);
    setBoundsFilter(null);
    setEntered(false);
    setMobileView('list');
    setGeoStatus('idle');
    setGeoMessage('');
    setCategory('all');
    clearExplorerState();
    try {
      window.sessionStorage.removeItem(EXPLORER_SCROLL_KEY);
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('q');
      url.searchParams.delete('view');
      url.searchParams.delete('cat');
      url.searchParams.delete('cats');
      url.searchParams.delete('saved');
      url.searchParams.delete('fav');
      replaceUrlSilently(`${url.pathname}${url.search}${url.hash}`);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  /**
   * 결과 화면(목록·지도)의 `← 이전`.
   * - 다른 페이지(/recommend 등)에서 넘어왔으면 기본 동작대로 브라우저 히스토리로 그 화면에 돌아갑니다.
   * - 홈 첫 화면에서 검색·내 위치·찜 목록·공유 링크로 결과 화면에 들어온 경우처럼
   *   히스토리의 직전 화면이 없거나 직전 화면이 같은 홈(/)이면, 검색어·필터를 지우고 첫 화면으로 되돌립니다.
   */
  const handleResultsBack = useCallback(() => {
    const prev = getPreviousUrl();
    const prevPath = prev ? prev.split(/[?#]/)[0] : null;
    if (!prev || prevPath === '/') {
      goHome();
      return true;
    }
    return false;
  }, [goHome]);

  /** 검색창을 직접 비워 첫 화면으로 돌아가는 경우를 처리 */
  const handleQueryChange = useCallback(
    (value: string) => {
      // 검색어가 바뀌면 새 결과에 맞춰 지도 범위를 다시 맞춥니다.
      setPreserveMapView(false);
      setQuery(value);
      const trimmed = value.trim();
      // 새 검색어를 입력하면 결과 화면을 열고(랜딩이면 진입), 이전 지도 영역 필터는 해제합니다.
      if (trimmed !== '') {
        setEntered(true);
        setBoundsFilter(null);
      } else {
        // 검색어를 비웠을 때: 업종·찜·내 위치·지도 영역·지도 탭 등 다른 조건이 없으면 첫 화면으로 돌아갑니다.
        if (!favOnly && !nearby) setSelectedId(null);
        const urlHasView = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('view');
        const hasOtherAnchor =
          category !== 'all' || multiCats !== null || favOnly || nearby || boundsFilter !== null || mobileView === 'map' || urlHasView;
        if (!hasOtherAnchor) setEntered(false);
      }
      pendingScrollRef.current = null;
      // 검색어를 주소창(?q=)에 바로 반영해 매장 상세 → 이전 시 검색 목록이 그대로 복원되게 합니다.
      syncUrlParams((params) => {
        if (trimmed) {
          params.set('q', trimmed);
          // 첫 화면에서 업종을 먼저 골라 둔 경우 그 업종도 주소에 함께 남깁니다.
          if (category !== 'all' && !params.has('cats')) params.set('cat', category);
        } else params.delete('q');
      });
      try {
        window.sessionStorage.removeItem(EXPLORER_SCROLL_KEY);
      } catch {
        // ignore
      }
    },
    [category, multiCats, favOnly, nearby, boundsFilter, mobileView, syncUrlParams],
  );

  /**
   * 모바일 목록/지도 탭 전환 — 주소창에 반영해 새로고침·뒤로가기 때 같은 탭을 보여 줍니다.
   * - 지도 탭 → ?view=map
   * - 목록 탭 → 검색어·업종·찜 등 다른 결과-화면 표시가 있으면 view 를 지우고, 없으면 ?view=list 로 남깁니다.
   */
  const changeMobileView = useCallback(
    (next: 'list' | 'map') => {
      // 지도 탭으로 넘어갈 때 검색창에 커서가 남아 iOS 키보드가 지도를 가리지 않도록 포커스를 풉니다.
      blurActiveTextInput();
      if (next === 'list') {
        // 지도 탭에서 보던 화면 그대로 목록을 맞춥니다 — 화면에 보이는 핀과 같은 매장만 목록에 표시.
        // (지도를 아직 한 번도 열지 않아 보이는 영역이 없으면 기존 목록을 그대로 둡니다)
        const bounds = mapBoundsRef.current;
        if (bounds) {
          const base = baseFilteredRef.current;
          const visible = base.filter((vendor) => isWithinBounds(vendor, bounds)).length;
          // 화면 안에 매장이 모두 들어오면 굳이 영역 필터를 걸지 않습니다(전체 목록과 같음).
          setBoundsFilter(visible < base.length ? bounds : null);
        }
      }
      setMobileView(next);
      syncUrlParams((params) => {
        if (next === 'map') {
          params.set('view', 'map');
        } else if (params.has('q') || params.has('cat') || params.has('cats') || params.has('saved')) {
          params.delete('view');
        } else {
          params.set('view', 'list');
        }
      });
    },
    [syncUrlParams],
  );

  const toggleFav = useCallback(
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
      if (!willAdd && next.size === 0) setFavOnly(false);
      notify(willAdd ? '찜한 매장에 담았어요' : '찜한 매장에서 뺐어요');
    },
    [favorites, notify, user, authLoading, signInWithKakao, applyToggle],
  );

  const handleNearbyClick = useCallback(() => {
    if (nearby) {
      setNearby(false);
      setPreserveMapView(false);
      // 내 위치 기준을 끄면: 다른 조건(검색어·업종·찜·지도 영역)이 없을 때만 첫 화면으로 돌아갑니다.
      if (normalizedQuery === '' && !favOnly && category === 'all' && multiCats === null && boundsFilter === null) {
        goHome();
        return;
      }
      if (normalizedQuery === '' && !favOnly) setSelectedId(null);
      return;
    }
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
        setNearby(true);
        setBoundsFilter(null);
        setPreserveMapView(false);
        setGeoStatus('ready');
        setGeoMessage('');
        // 내 위치 기준 = 예전처럼 가까운 순 정렬 (정렬 메뉴에도 '가까운순'으로 표시)
        setSort('distance');
        setMobileView('map');
        setEntered(true);
        // 지도 탭으로 진입했으니 주소에도 업종·view=map 을 남깁니다 (첫 화면에서 고른 업종 유지).
        syncUrlParams((params) => {
          if (!params.has('cats') && category !== 'all') params.set('cat', category);
          params.set('view', 'map');
        });
      },
      (error) => {
        setGeoStatus('error');
        setGeoMessage(geoErrorMessage(error));
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }, [nearby, normalizedQuery, favOnly, category, multiCats, boundsFilter, goHome, syncUrlParams]);

  /**
   * 지도 오른쪽 하단 내 위치(과녁) 버튼 — '내 위치 기준'과 같은 위치 확인 흐름을 쓰되,
   * 이미 내 위치 기준이 켜져 있어도 꺼 버리지 않고 항상 현재 위치를 다시 확인해 지도에 표시합니다.
   */
  const handleLocate = useCallback(() => {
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
        setNearby(true);
        setBoundsFilter(null);
        setPreserveMapView(false);
        setGeoStatus('ready');
        setGeoMessage('');
        setSort('distance');
        setMobileView('map');
        setEntered(true);
        syncUrlParams((params) => {
          if (!params.has('cats') && category !== 'all') params.set('cat', category);
          params.set('view', 'map');
        });
      },
      (error) => {
        const message = geoErrorMessage(error);
        setGeoStatus('error');
        setGeoMessage(message);
        notify(message);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }, [geoStatus, notify, syncUrlParams, category]);

  /**
   * 목록 정렬 바꾸기 — 추천순(기본, 기존 순서 그대로) · 이름순은 바로 적용.
   * 가까운순은 위치를 아직 모르면 기존 위치 확인 흐름(getCurrentPosition)을 실행하고,
   * 권한이 없거나 위치를 못 찾으면 안내 문구를 띄우고 지금 정렬을 그대로 유지합니다.
   */
  const handleSortChange = useCallback(
    (next: VendorSort) => {
      if (next === sort) return;
      if (next !== 'distance') {
        setSort(next);
        return;
      }
      // 이미 위치를 알고 있으면 곧바로 가까운순으로
      if (userPos) {
        setSort('distance');
        return;
      }
      if (geoStatus === 'locating') return;
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        notify('이 브라우저에서는 현재 위치 기능을 사용할 수 없어요.');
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
          setGeoMessage('');
          setSort('distance');
        },
        (error) => {
          const message = geoErrorMessage(error);
          setGeoStatus('error');
          setGeoMessage(message);
          notify(message);
          // 위치를 못 받았으면 지금 정렬(추천순)을 그대로 유지합니다
          setSort((current) => (current === 'distance' ? 'recommended' : current));
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
      );
    },
    [sort, userPos, geoStatus, notify],
  );

  const handleCategoryChange = useCallback(
    (next: CategoryFilter) => {
      // 업종을 바꾸면 검색창 포커스를 풉니다 (iOS 키보드가 결과·지도를 가리는 문제 방지).
      blurActiveTextInput();
      // 결과·지도 화면을 보는 중에 업종만 바꾸면(검색어·내 위치 기준 변화 없음) 보고 있던 지도 중심·줌을 그대로 두고
      // 핀만 새 카테고리로 바꿉니다. 첫 화면에서 업종을 고르거나 새 검색어를 입력할 때는 새 결과에 맞춰 지도를 맞춥니다.
      const isDesktopLayout = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
      setPreserveMapView(entered && !isLanding && (isDesktopLayout || mobileView === 'map'));
      setCategory(next);
      // 업종 드롭다운에서 직접 고르면 추천 마법사의 복수 카테고리 필터는 해제합니다.
      setMultiCats(null);
      // 예식장을 벗어나면 예식장 종류 보조 필터는 초기화합니다.
      if (next !== 'hall') setHallTypeFilter('all');
      // 업종을 고르면 결과 화면(목록+지도)을 열고(이미 결과 화면이면 그대로 머묽니다) —
      // 결과 화면에서 업종을 바꿔도 선택 매장이 해제되며 첫 화면으로 튕기지 않습니다.
      if (!isLanding && next !== 'all') setEntered(true);
      // 공유 링크용 ?cat=suit|hanbok 을 주소창에 반영합니다. ('전체'는 기본값이라 파라미터를 뺍니다)
      // 첫 화면(랜딩)에서는 업종만 골라 두고 화면은 그대로 — 골라 둔 업종으로 바로 검색어를 입력하거나
      // 내 위치 기준·추천받기로 이어집니다. (그래서 첫 화면에서는 주소에 cat 을 남기지 않습니다)
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.delete('cats');
        if (isLanding) {
          url.searchParams.delete('cat');
        } else {
          if (next === 'all') url.searchParams.delete('cat');
          else url.searchParams.set('cat', next);
          // 결과 화면에서 '전체'로 바꿔 주소에 남는 결과-화면 표시가 없어지면 지금 보고 있는 탭을 view 로 남깁니다.
          if (next === 'all' && entered && !hasResultsUrlAnchor(url.searchParams)) {
            url.searchParams.set('view', mobileView === 'map' ? 'map' : 'list');
          }
        }
        replaceUrlSilently(`${url.pathname}${url.search}${url.hash}`);
      }
      // 검색어·내 위치·찜 필터는 유지한 채 카테고리만 바꿉니다. 새 카테고리에 없는 선택 매장은 해제합니다.
      setSelectedId((current) => {
        if (!current) return null;
        if (next === 'all') return current;
        const target = (vendorsByCategory[next] ?? EMPTY_VENDORS).find((vendor) => vendor.id === current);
        return target ? current : null;
      });
    },
    [vendorsByCategory, entered, isLanding, mobileView],
  );

  /**
   * 매장 선택:
   * - 모바일 목록 탭: 중간 상세 카드 없이 곧바로 매장 상세 페이지(/vendor/[id])로 이동합니다.
   * - 모바일 지도 탭의 핀 · 데스크톱의 목록 카드/지도 핀: 지도 아래(모바일) 또는 왼쪽 패널(데스크톱)에 매장 안내 카드를 엽니다.
   */
  const handleSelect = useCallback(
    (vendorId: string) => {
      const isDesktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
      if (!isDesktop && mobileView === 'list') {
        saveExplorerScroll();
        router.push(vendorPath(vendorId));
        return;
      }
      setSelectedId(vendorId);
    },
    [mobileView, router, saveExplorerScroll],
  );

  /** '현 지도에서 검색' — 텍스트 검색어를 비우고, 지금 지도 영역 안의 매장을 카테고리 필터와 함께 표시합니다. */
  const handleSearchInBounds = useCallback((bounds: MapBounds) => {
    setQuery('');
    setFavOnly(false);
    setNearby(false);
    setSelectedId(null);
    setPreserveMapView(false);
    setBoundsFilter(bounds);
    setEntered(true);
    syncUrlParams((params) => {
      params.delete('q');
      // 검색어를 비우면서 주소에 남는 결과-화면 표시가 없어지면 지금 보고 있는 탭을 view 로 남겁니다.
      if (!hasResultsUrlAnchor(params)) {
        params.set('view', mobileView === 'map' ? 'map' : 'list');
      }
    });
  }, [syncUrlParams, mobileView]);

  const closeDetail = useCallback(() => setSelectedId(null), []);

  const detailFavorite = selectedVendor && user ? favorites.has(selectedVendor.id) : false;
  const detailDistance = selectedVendor && showDistance && userPos ? distanceToVendor(userPos, selectedVendor) : null;

  const sidebarRef = useRef<HTMLElement | null>(null);
  const mobileDetailRef = useRef<HTMLDivElement | null>(null);

  /* 매장 선택 시: 데스크톱은 왼쪽 패널 맨 위로, 모바일 지도 탭은 지도 아래 상세 카드가 보이도록 스크롤 (모바일 목록 탭은 상세 페이지로 이동하므로 스크롤 처리 없음) */
  useEffect(() => {
    if (!selectedVendor) return;
    const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
    if (isDesktop) {
      if (sidebarRef.current) sidebarRef.current.scrollTop = 0;
      deepLinkFocusRef.current = false;
      return;
    }
    if (mobileView !== 'map') return;
    if (deepLinkFocusRef.current) {
      // '지도에서 이 매장 보기'로 진입한 경우: 상세 카드로 내려가지 않고
      // 지도 영역이 첫 화면에 바로 보이도록 맨 위에 둡니다.
      deepLinkFocusRef.current = false;
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    mobileDetailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedVendor, mobileView]);

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader onHome={goHome} />

      <main
        className={
          isLanding
            ? 'animate-fade-in flex flex-1 items-center justify-center px-4 pb-28 sm:px-6 sm:pb-20'
            : 'mx-auto w-full max-w-[1520px] flex-1 px-4 pb-8 pt-5 sm:px-6 sm:pt-6 lg:px-8'
        }
      >
        {/*
          검색 영역: 첫 화면(랜딩)에서는 정중앙에 hero 크기 한 줄만,
          결과 화면에서는 상단에 기본 크기로. 같은 DOM을 유지해 입력 중 포커스가 끊기지 않습니다.
        */}
        <div className={isLanding ? 'w-full max-w-2xl' : 'mb-4 max-w-3xl'}>
          {/* 결과 화면(검색·내 위치·찜·공유 링크)에서만 검색창 위에 `← 이전` — 다른 하위 페이지와 같은 모양·간격 */}
          {!isLanding && (
            <div className="mb-4">
              <BackButton fallbackHref="/" onBeforeBack={handleResultsBack} />
            </div>
          )}
          {/* 첫 화면: 검색창 위에 브랜드 로고(커플 아이콘 + All That Planner)를 크게 한 번 */}
          {isLanding && (
            <div className="mb-7 flex flex-col items-center justify-center sm:mb-9">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-full.png"
                alt="All That Planner 올 댓 플래너"
                width={873}
                height={464}
                className="h-auto w-[260px] max-w-[78vw] select-none sm:w-[330px] md:w-[360px]"
                draggable={false}
              />
              {/* 첫 화면 태그라인: 모바일·PC 모두 로고 바로 아래에 또렷하게 표시합니다. */}
              <p className="mt-3 text-center text-[13.5px] font-medium leading-snug tracking-tight text-ink/85 md:text-[16px]">
                결혼 준비, 어디가 좋을지 어디가 좋은지
              </p>
            </div>
          )}
          {/* 업종 선택(전체 · 맞춤 정장/예복, 대여 · 한복 맞춤, 대여 · 촬영 스튜디오 · 헤어, 메이크업 · 예식장)은 검색창 왼쪽 앞쪽 드롭다운에서 고릅니다 */}
          <FilterBar
            query={query}
            onQueryChange={handleQueryChange}
            nearbyOn={nearby}
            geoStatus={geoStatus}
            geoMessage={geoMessage}
            onNearbyClick={handleNearbyClick}
            categories={categories}
            category={category}
            onCategoryChange={handleCategoryChange}
            placeholder={searchPlaceholder}
            size={isLanding ? 'hero' : 'default'}
            hideNearbyButton={isLanding}
          />
          {/* 첫 화면: `내 위치 기준` + `✨ 추천받기` — 같은 높이·같은 알약 모양으로 한 줄에 나란히 */}
          {isLanding && (
            <div
              data-testid="landing-action-row"
              className="mt-4 flex items-center justify-center gap-2.5 sm:mt-5"
            >
              <button
                type="button"
                onClick={handleNearbyClick}
                aria-pressed={nearby}
                data-testid="landing-nearby-button"
                className={`inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13.5px] font-semibold transition active:scale-[0.98] sm:h-11 sm:px-5 sm:text-[14px] ${
                  nearby
                    ? 'border-brass-ink bg-brass-ink text-ivory'
                    : 'border-[rgba(61,28,2,0.16)] bg-white/85 text-ink/80 shadow-[0_1px_4px_rgba(61,28,2,0.06)] hover:border-brass/50 hover:bg-white hover:text-ink'
                }`}
              >
                <IconNavigation className={`h-4 w-4 shrink-0 ${geoStatus === 'locating' ? 'animate-pulse' : ''}`} />
                {geoStatus === 'locating' ? '위치 확인 중…' : '내 위치 기준'}
              </button>
              <Link
                href="/recommend?fresh=1"
                data-testid="landing-recommend-button"
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-4 text-[13.5px] font-semibold text-ivory shadow-card transition hover:bg-ink-soft active:scale-[0.98] sm:h-11 sm:px-5 sm:text-[14px]"
              >
                <IconSparkle className="h-4 w-4 shrink-0 text-[#F2C66D]" />
                추천받기
              </Link>
            </div>
          )}
        </div>

        {/* 결과 화면(탭·목록/상세·지도) — 첫 화면 전에는 렌더하지 않고, 한 번 열린 뒤에는 마운트를 유지해 지도 타일을 다시 받지 않습니다 */}
        {resultsShownOnce && (
        <div className={isLanding ? 'hidden' : undefined} aria-hidden={isLanding || undefined}>

        {/* 모바일 목록/지도 토글 — 찜 목록 로그인 안내 중에는 숨깁니다 */}
        {!savedLoginRequired && (
        <div className="lg:hidden">
          <div role="tablist" aria-label="보기 방식" className="grid grid-cols-2 gap-1 rounded-full border border-line bg-white p-1">
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'list'}
              onClick={() => changeMobileView('list')}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-medium transition ${
                mobileView === 'list' ? 'bg-ink text-ivory' : 'text-ink/60'
              }`}
            >
              <IconList className="h-4 w-4" />
              목록 <span className="tabular-nums opacity-70">{tabListCount}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'map'}
              onClick={() => changeMobileView('map')}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-medium transition ${
                mobileView === 'map' ? 'bg-ink text-ivory' : 'text-ink/60'
              }`}
            >
              <IconMap className="h-4 w-4" />
              지도
            </button>
          </div>
        </div>
        )}

        {/* 본문: 좌측 목록/매장 안내 · 우측 지도(핀만 표시) */}
        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,450px)_minmax(0,1fr)] lg:items-start">
          {/* 목록 — 데스크톱에서 매장을 선택하면 왼쪽 패널이 매장 안내로 바뀝니다. 모바일 목록 탭은 카드를 누르면 상세 페이지로 바로 이동합니다 */}
          <section
            ref={sidebarRef}
            aria-label={selectedVendor ? '선택한 매장 정보' : '매장 목록'}
            className={`${mobileView === 'list' ? 'block' : 'hidden'} scroll-mt-24 lg:sticky lg:top-[84px] lg:block lg:max-h-[calc(100dvh_-_100px)] lg:overflow-y-auto lg:pr-1.5 lg:scroll-mt-0`}
          >
            {/* 지도에서 보던 영역으로 목록이 걸러져 있을 때 — 한 번에 전체 목록으로 돌리는 `현재 지도 영역 ×` 칩 */}
            {boundsFilter && (
              <div className="mb-2.5 flex px-1">
                <button
                  type="button"
                  onClick={clearBoundsFilter}
                  data-testid="clear-bounds-chip"
                  aria-label="현재 지도 영역 필터 해제 — 전체 목록 보기"
                  className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-brass/40 bg-brass-wash pl-3 pr-1.5 text-[12px] font-semibold text-brass-ink shadow-[0_1px_2px_rgba(61,28,2,0.04)] transition hover:border-brass/70 active:scale-[0.98]"
                >
                  <IconMap className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">현재 지도 영역</span>
                  <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white/75 text-ink/60">
                    <IconClose className="h-3 w-3" />
                  </span>
                </button>
              </div>
            )}
            {selectedVendor && (
              <div className="hidden animate-fade-in lg:block">
                <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                  <button
                    type="button"
                    onClick={closeDetail}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-white/80 pl-2.5 pr-3.5 text-[12.5px] font-medium text-ink/75 transition hover:border-brass/50 hover:text-brass-ink"
                  >
                    <IconArrowLeft className="h-4 w-4" />
                    목록으로
                  </button>
                  <p className="text-[12px] text-ink/50">
                    <strong className="font-semibold text-ink">{filtered.length}</strong>곳 중 선택
                    {boundsFilter && <span> · 지도 영역 안</span>}
                    {favOnly && <span> · 찜한 매장만</span>}
                  </p>
                </div>

                <div className="rounded-[22px] border border-line bg-white p-5 shadow-card">
                  <VendorDetail
                    vendor={selectedVendor}
                    isFavorite={detailFavorite}
                    onToggleFavorite={toggleFav}
                    onNotify={notify}
                    onClose={closeDetail}
                    distanceKm={detailDistance}
                  />
                </div>
              </div>
            )}

            {/* 목록: 모바일 목록 탭에서는 항상 표시, 데스크톱에서는 선택한 매장이 없을 때만 표시 */}
            <div className={selectedVendor ? 'lg:hidden' : undefined}>
                {category === 'hall' && !multiCats && (
                  <div
                    data-testid="hall-type-filter"
                    role="group"
                    aria-label="예식장 종류"
                    className="mb-2.5 inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-white/85 p-1 shadow-[0_1px_2px_rgba(61,28,2,0.04)]"
                  >
                    {HALL_TYPE_FILTERS.map((option) => {
                      const active = hallTypeFilter === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            blurActiveTextInput();
                            // 데스크톱(지도가 옆에 보이는 화면)에서는 보던 지도 범위를 유지한 채 핀만 거릅니다.
                            const isDesktopLayout = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
                            setPreserveMapView(isDesktopLayout || mobileView === 'map');
                            setHallTypeFilter(option.value);
                          }}
                          aria-pressed={active}
                          data-hall-type={option.value}
                          className={`inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-[12px] font-semibold transition ${
                            active ? 'bg-[#8A6400] text-white' : 'text-ink/60 hover:text-ink'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                {multiCats && (
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-2xl border border-line bg-white/80 px-3 py-2">
                    <p className="text-[12px] leading-snug text-ink/65">
                      추천 카테고리: 
                      <strong className="font-semibold text-ink">
                        {multiCats.map((id) => CATEGORY_BY_ID[id]?.chipLabel ?? id).join(' · ')}
                      </strong>
                    </p>
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="shrink-0 text-[11.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
                    >
                      전체 카테고리 보기
                    </button>
                  </div>
                )}
                {!savedLoginRequired && (
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-1">
                  <p className="text-[12.5px] text-ink/55">
                    <strong className="font-semibold text-ink">{filtered.length}</strong>곳
                    {distanceSort && <span> · 현재 위치에서 가까운 순</span>}
                    {favOnly && <span> · 찜한 매장만</span>}
                  </p>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="hidden whitespace-nowrap text-[11.5px] text-ink/35 xl:inline">카드나 핀을 누르면 왼쪽에 매장 안내가 열려요</span>
                    {/* 정렬 메뉴 — 추천순(기본) · 가까운순 · 이름순 */}
                    <label className="relative inline-flex shrink-0 items-center">
                      <select
                        data-testid="vendor-sort-select"
                        aria-label="정렬 방식"
                        value={sort}
                        onChange={(event) => handleSortChange(event.target.value as VendorSort)}
                        className="h-9 cursor-pointer appearance-none rounded-full border border-line bg-white/80 pl-3.5 pr-7 text-[12.5px] font-semibold text-ink shadow-[0_1px_2px_rgba(61,28,2,0.04)] outline-none transition hover:border-brass/50 focus:border-brass focus:ring-2 focus:ring-brass/25"
                      >
                        {SORT_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <IconChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-brass-ink/70" />
                    </label>
                  </div>
                </div>
                )}

                {savedLoginRequired ? (
                  <section
                    data-testid="saved-login-required"
                    aria-label="찜한 매장 로그인 안내"
                    className="rounded-[22px] border border-line bg-paper p-6 text-center shadow-card"
                  >
                    <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-brass-wash text-brass">
                      <IconHeart className="h-7 w-7" />
                    </span>
                    <p className="mt-4 text-[16px] font-semibold text-ink">로그인 후 찜한 매장을 볼 수 있어요.</p>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
                      카카오 계정으로 간편하게 시작하고, 마음에 드는 매장을 저장해 보세요.
                    </p>
                    <button
                      type="button"
                      onClick={() => void signInWithKakao(currentLoginPath())}
                      className="mt-5 inline-flex h-12 w-full max-w-[280px] items-center justify-center gap-2 rounded-xl bg-[#FEE500] px-4 text-[15px] font-semibold text-[#191919] transition hover:brightness-95 active:brightness-90"
                    >
                      <KakaoBubbleIcon className="h-[19px] w-[19px]" />
                      <span>카카오로 시작하기</span>
                    </button>
                    <div className="mt-3">
                      <button
                        type="button"
                        onClick={goHome}
                        className="text-[12.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
                      >
                        지도로 돌아가기
                      </button>
                    </div>
                  </section>
                ) : filtered.length === 0 ? (
                  <EmptyState
                    icon={<IconSearch className="h-7 w-7" />}
                    title={favOnly ? '찜한 매장이 없어요' : '조건에 맞는 매장이 없어요'}
                    message={
                      favOnly
                        ? '매장 카드의 하트를 눌러 마음에 드는 곳을 담아 보세요.'
                        : '검색어를 줄이거나 다른 지역명·매장명으로 검색해 보세요.'
                    }
                    actionLabel="검색 초기화"
                    onAction={resetFilters}
                  />
                ) : (
                  <ol className="space-y-2.5">
                    {filtered.map((vendor) => (
                      <li key={vendor.id}>
                        <VendorCard
                          vendor={vendor}
                          selected={vendor.id === selectedId}
                          isFavorite={user ? favorites.has(vendor.id) : false}
                          favoriteCount={getCount(vendor.id)}
                          distanceKm={showDistance && userPos ? distanceToVendor(userPos, vendor) : null}
                          onSelect={() => handleSelect(vendor.id)}
                          onToggleFavorite={() => toggleFav(vendor.id)}
                        />
                      </li>
                    ))}
                  </ol>
                )}

                <p className="mt-4 px-1 text-[11px] leading-relaxed text-ink/35 lg:hidden">
                  매장 정보는 네이버지도 공개 정보 기준이며, 실제 영업시간·가격은 방문 전 매장에 확인해 주세요.
                </p>
            </div>
          </section>

          {/* 지도 — 지도 위에는 핀과 클러스터만 표시하고 매장 안내는 겹치지 않습니다 */}
          <section
            aria-label="매장 지도"
            className={`${mobileView === 'map' ? 'block' : 'hidden'} lg:sticky lg:top-[84px] lg:block`}
          >
            <div className="relative h-[62dvh] min-h-[420px] overflow-hidden rounded-[28px] border border-line bg-sand shadow-card lg:h-[calc(100dvh_-_100px)] lg:min-h-[540px]">
              <NaverMap
                vendors={baseFiltered}
                selectedId={selectedId}
                onSelect={handleSelect}
                userPos={userPos}
                nearbyActive={nearby}
                filter={category}
                naverKeyId={naver.keyId}
                naverKeyParam={naver.keyParam}
                onLocate={handleLocate}
                locating={geoStatus === 'locating'}
                onSearchInBounds={handleSearchInBounds}
                onBoundsChange={handleMapBoundsChange}
                keepView={boundsFilter !== null}
                preserveView={preserveMapView}
              />
            </div>

            {/* 모바일: 지도와 분리된 아래 영역에 매장 안내 표시 */}
            {selectedVendor && mobileView === 'map' && (
              <div
                ref={mobileDetailRef}
                className="animate-fade-in mt-3 scroll-mt-24 rounded-[22px] border border-line bg-paper p-5 shadow-card lg:hidden"
              >
                <VendorDetail
                  vendor={selectedVendor}
                  isFavorite={detailFavorite}
                  onToggleFavorite={toggleFav}
                  onNotify={notify}
                  onClose={closeDetail}
                  distanceKm={detailDistance}
                />
              </div>
            )}

            <p className="mt-2 hidden px-1 text-[11px] text-ink/35 lg:block">
              지도 핀을 눌러 매장을 선택하세요. 확대하면 개별 매장 핀이 보입니다.
            </p>
          </section>
        </div>
        </div>
        )}
      </main>

      {isLanding ? <LandingFooter /> : <Footer />}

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
