'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { shortSidoName } from '@/lib/regions';
import { distanceToVendor } from '@/lib/geo';
import { loadFavorites, writeFavorite } from '@/lib/favorites';
import type { CategoryId, CategoryTabMeta, NaverMapRuntimeConfig, UserPosition, Vendor } from '@/lib/types';
import CategoryTabs from './CategoryTabs';
import EmptyState from './EmptyState';
import FilterBar, { type GeoStatus } from './FilterBar';
import Footer from './Footer';
import NaverMap from './NaverMap';
import SiteHeader from './SiteHeader';
import VendorCard from './VendorCard';
import VendorDetail from './VendorDetail';
import { IconList, IconMap, IconSearch } from './icons';

interface ExplorerProps {
  categories: CategoryTabMeta[];
  vendorsByCategory: Record<string, Vendor[]>;
  naver: NaverMapRuntimeConfig;
  initialCategory: CategoryId;
}

const EMPTY_VENDORS: Vendor[] = [];

export default function Explorer({ categories, vendorsByCategory, naver, initialCategory }: ExplorerProps) {
  const [category, setCategory] = useState<CategoryId>(initialCategory);
  const [query, setQuery] = useState('');
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [favOnly, setFavOnly] = useState(false);
  const [nearby, setNearby] = useState(false);
  const [userPos, setUserPos] = useState<UserPosition | null>(null);
  const [geoStatus, setGeoStatus] = useState<GeoStatus>('idle');
  const [geoMessage, setGeoMessage] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const [toast, setToast] = useState<{ message: string; at: number } | null>(null);

  /* 브라우저 저장소의 찜 목록 불러오기 + 공유 링크(?v=) 초기 선택 */
  useEffect(() => {
    setFavorites(loadFavorites());

    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('v');
    if (!sharedId) return;
    const pool: Vendor[] = Object.values(vendorsByCategory).flat();
    const found = pool.find((vendor) => vendor.id === sharedId);
    if (!found) return;
    setCategory(found.category);
    setSelectedId(found.id);
    // 공유 파라미터는 주소창에서 정리
    params.delete('v');
    const rest = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    // 최초 1회만 실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* 토스트 자동 닫힘 */
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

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

  const categoryVendors = vendorsByCategory[category] ?? EMPTY_VENDORS;

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of categories) counts[item.id] = (vendorsByCategory[item.id] ?? EMPTY_VENDORS).length;
    return counts;
  }, [categories, vendorsByCategory]);

  const normalizedQuery = query.trim().toLowerCase();
  const queryTokens = useMemo(
    () => normalizedQuery.split(/\s+/).filter(Boolean),
    [normalizedQuery],
  );

  const filtered = useMemo(() => {
    let list = categoryVendors.filter((vendor) => {
      if (favOnly && !favorites.has(vendor.id)) return false;
      if (queryTokens.length > 0) {
        // 매장명·시도(약칭 포함)·시군구·주소·업종·전화번호에서 모든 검색어 토큰을 찾습니다.
        const haystack = `${vendor.name} ${vendor.sido} ${shortSidoName(vendor.sido)} ${vendor.sigungu} ${vendor.address} ${vendor.subCategory} ${vendor.phone}`.toLowerCase();
        if (!queryTokens.every((token) => haystack.includes(token))) return false;
      }
      return true;
    });

    if (nearby && userPos) {
      const position = userPos;
      const withDistance = list.map((vendor) => ({ vendor, distance: distanceToVendor(position, vendor) }));
      withDistance.sort((a, b) => {
        if (a.distance === null && b.distance === null) return a.vendor.order - b.vendor.order;
        if (a.distance === null) return 1;
        if (b.distance === null) return -1;
        return a.distance - b.distance;
      });
      list = withDistance.map((entry) => entry.vendor);
    }
    return list;
  }, [categoryVendors, favOnly, favorites, queryTokens, nearby, userPos]);

  const selectedVendor = useMemo(
    () => (selectedId ? filtered.find((vendor) => vendor.id === selectedId) ?? null : null),
    [filtered, selectedId],
  );

  const nearbyPos = nearby && userPos ? userPos : null;

  const hasActiveFilters = normalizedQuery !== '' || favOnly;

  /**
   * 첫 화면(랜딩) = 검색어 없음 AND 내 위치 기준 미활성 AND 찜만 보기 미활성 AND 선택된 매장 없음.
   * 검색어 입력·내 위치 기준·찜한 매장·공유 링크(?v=) 중 하나라도 걸리면 결과 화면(목록 + 지도)으로 전환합니다.
   */
  const isLanding = normalizedQuery === '' && !favOnly && !nearby && selectedId === null;

  const resetFilters = useCallback(() => {
    setQuery('');
    setFavOnly(false);
    setNearby(false);
    setSelectedId(null);
  }, []);

  /** 로고 클릭 → 깔끔한 첫 화면으로 */
  const goHome = useCallback(() => {
    setQuery('');
    setFavOnly(false);
    setNearby(false);
    setSelectedId(null);
    setMobileView('list');
    setGeoStatus('idle');
    setGeoMessage('');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  /** 검색창을 직접 비워 첫 화면으로 돌아가는 경우를 처리 */
  const handleQueryChange = useCallback(
    (value: string) => {
      setQuery(value);
      if (value.trim() === '' && !favOnly && !nearby) setSelectedId(null);
    },
    [favOnly, nearby],
  );

  const toggleFav = useCallback(
    (vendorId: string) => {
      const willAdd = !favorites.has(vendorId);
      const next = new Set(favorites);
      if (willAdd) next.add(vendorId);
      else next.delete(vendorId);
      setFavorites(next);
      writeFavorite(vendorId, willAdd);
      if (!willAdd && next.size === 0) setFavOnly(false);
      notify(willAdd ? '찜한 매장에 담았어요' : '찜한 매장에서 뺐어요');
    },
    [favorites, notify],
  );

  const toggleFavOnly = useCallback(() => {
    const next = !favOnly;
    setFavOnly(next);
    if (!next && normalizedQuery === '' && !nearby) setSelectedId(null);
  }, [favOnly, normalizedQuery, nearby]);

  const handleNearbyClick = useCallback(() => {
    if (nearby) {
      setNearby(false);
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
        setGeoStatus('ready');
        setGeoMessage('');
        setMobileView('map');
      },
      (error) => {
        setGeoStatus('error');
        if (error.code === error.PERMISSION_DENIED) {
          setGeoMessage('위치 권한이 꺼져 있어요. 브라우저 주소창의 위치 권한을 허용한 뒤 다시 눌러 주세요.');
        } else if (error.code === error.TIMEOUT) {
          setGeoMessage('현재 위치를 찾는 데 시간이 오래 걸려요. 잠시 후 다시 시도해 주세요.');
        } else {
          setGeoMessage('현재 위치를 찾지 못했어요. 잠시 후 다시 시도해 주세요.');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }, [nearby, normalizedQuery, favOnly]);

  const handleCategoryChange = useCallback((nextCategory: string) => {
    setCategory(nextCategory as CategoryId);
    setQuery('');
    setFavOnly(false);
    setSelectedId(null);
    setMobileView('list');
  }, []);

  const handleSelect = useCallback((vendorId: string) => {
    setSelectedId(vendorId);
  }, []);

  const closeDetail = useCallback(() => setSelectedId(null), []);

  const activeCategoryMeta = categories.find((item) => item.id === category);

  const detailFavorite = selectedVendor ? favorites.has(selectedVendor.id) : false;
  const detailDistance = selectedVendor && nearbyPos ? distanceToVendor(nearbyPos, selectedVendor) : null;

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader
        activeLabel={activeCategoryMeta ? `${activeCategoryMeta.label} 지도` : '맞춤정장 지도'}
        favCount={favorites.size}
        favActive={favOnly}
        onFavClick={toggleFavOnly}
        onHome={goHome}
      />

      {isLanding ? (
        /* 첫 화면(랜딩): 정중앙에 매장·지역 검색창 + 내 위치 기준 버튼 한 줄만 (지도·목록·푸터 숨김) */
        <main className="animate-fade-in flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
          <div className="w-full max-w-2xl">
            <FilterBar
              query={query}
              onQueryChange={handleQueryChange}
              nearbyOn={nearby}
              geoStatus={geoStatus}
              geoMessage={geoMessage}
              onNearbyClick={handleNearbyClick}
              size="hero"
            />
          </div>
        </main>
      ) : (
        <>
      <main className="mx-auto w-full max-w-[1520px] flex-1 px-4 pb-8 pt-5 sm:px-6 sm:pt-6 lg:px-8">
        {/* 결과 화면 상단 검색 영역: 매장·지역 검색창 + 내 위치 기준 버튼 */}
        <div className="mb-4 max-w-3xl">
          <FilterBar
            query={query}
            onQueryChange={handleQueryChange}
            nearbyOn={nearby}
            geoStatus={geoStatus}
            geoMessage={geoMessage}
            onNearbyClick={handleNearbyClick}
          />
        </div>

        {/* 카테고리 탭 (활성 카테고리가 2개 이상일 때만 표시) */}
        {categories.length > 1 && (
          <div className="mb-4">
            <CategoryTabs categories={categories} active={category} counts={categoryCounts} onChange={handleCategoryChange} />
          </div>
        )}

        {/* 모바일 목록/지도 토글 */}
        <div className="mt-4 lg:hidden">
          <div role="tablist" aria-label="보기 방식" className="grid grid-cols-2 gap-1 rounded-full border border-line bg-white p-1">
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'list'}
              onClick={() => setMobileView('list')}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-medium transition ${
                mobileView === 'list' ? 'bg-ink text-ivory' : 'text-ink/60'
              }`}
            >
              <IconList className="h-4 w-4" />
              목록 <span className="tabular-nums opacity-70">{filtered.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'map'}
              onClick={() => setMobileView('map')}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full text-[13.5px] font-medium transition ${
                mobileView === 'map' ? 'bg-ink text-ivory' : 'text-ink/60'
              }`}
            >
              <IconMap className="h-4 w-4" />
              지도
            </button>
          </div>
        </div>

        {/* 본문: 좌측 목록 / 우측 지도 */}
        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,450px)_minmax(0,1fr)] lg:items-start">
          {/* 목록 */}
          <section
            aria-label="매장 목록"
            className={`${mobileView === 'list' ? 'block' : 'hidden'} lg:sticky lg:top-[84px] lg:block lg:max-h-[calc(100dvh_-_100px)] lg:overflow-y-auto lg:pr-1.5`}
          >
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-[12.5px] text-ink/55">
                <strong className="font-semibold text-ink">{filtered.length}</strong>곳
                {nearby && userPos && <span> · 현재 위치에서 가까운 순</span>}
                {favOnly && <span> · 찜한 매장만</span>}
              </p>
              <div className="flex items-center gap-2.5">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="shrink-0 text-[11.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
                  >
                    검색 초기화
                  </button>
                )}
                <span className="hidden text-[11.5px] text-ink/35 lg:inline">카드를 누르면 지도에 표시돼요</span>
              </div>
            </div>

            {filtered.length === 0 ? (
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
                      isFavorite={favorites.has(vendor.id)}
                      distanceKm={nearbyPos ? distanceToVendor(nearbyPos, vendor) : null}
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
          </section>

          {/* 지도 */}
          <section
            aria-label="매장 지도"
            className={`${mobileView === 'map' ? 'block' : 'hidden'} lg:sticky lg:top-[84px] lg:block`}
          >
            <div className="relative h-[62dvh] min-h-[420px] overflow-hidden rounded-[28px] border border-line bg-sand shadow-card lg:h-[calc(100dvh_-_100px)] lg:min-h-[540px]">
              <NaverMap
                vendors={filtered}
                selectedId={selectedId}
                onSelect={handleSelect}
                userPos={userPos}
                nearbyActive={nearby}
                naverKeyId={naver.keyId}
                naverKeyParam={naver.keyParam}
              />

              {/* 데스크톱: 지도 위 플로팅 상세 패널 */}
              {selectedVendor && (
                <div className="absolute bottom-4 left-4 z-30 hidden max-h-[calc(100%_-_2rem)] w-[390px] animate-sheet-up overflow-y-auto rounded-3xl border border-line bg-paper/95 p-5 shadow-lift backdrop-blur lg:block">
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
            </div>
            <p className="mt-2 hidden px-1 text-[11px] text-ink/35 lg:block">
              지도 핀을 눌러 매장을 선택하세요. 확대하면 개별 매장 핀이 보입니다.
            </p>
          </section>
        </div>
      </main>

      <Footer />
        </>
      )}

      {/* 모바일: 바텀시트 상세 */}
      {selectedVendor && (
        <>
          <button
            type="button"
            aria-label="배경을 눌러 상세 닫기"
            onClick={closeDetail}
            className="animate-fade-in fixed inset-0 z-40 bg-ink/35 backdrop-blur-[2px] lg:hidden"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedVendor.name} 상세 정보`}
            className="animate-sheet-up fixed inset-x-0 bottom-0 z-50 max-h-[86dvh] overflow-y-auto rounded-t-[28px] border-t border-line bg-paper px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-lift lg:hidden"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink/15" aria-hidden="true" />
            <VendorDetail
              vendor={selectedVendor}
              isFavorite={detailFavorite}
              onToggleFavorite={toggleFav}
              onNotify={notify}
              onClose={closeDetail}
              distanceKm={detailDistance}
            />
          </div>
        </>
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
