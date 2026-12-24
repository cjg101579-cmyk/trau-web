'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { buildRegionTree } from '@/lib/regions';
import { distanceToVendor } from '@/lib/geo';
import { loadFavorites, writeFavorite } from '@/lib/favorites';
import type { CategoryId, CategoryTabMeta, NaverMapRuntimeConfig, UserPosition, Vendor } from '@/lib/types';
import CategoryTabs from './CategoryTabs';
import EmptyState from './EmptyState';
import FilterBar, { type GeoStatus } from './FilterBar';
import Footer from './Footer';
import NaverMap from './NaverMap';
import RegionSummary from './RegionSummary';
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
  const [sido, setSido] = useState('all');
  const [sigungu, setSigungu] = useState('all');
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

  const regionTree = useMemo(() => buildRegionTree(categoryVendors), [categoryVendors]);

  const sigunguList = useMemo(() => {
    if (sido === 'all') return [];
    return regionTree.sigunguBySido[sido] ?? [];
  }, [regionTree, sido]);

  const normalizedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    let list = categoryVendors.filter((vendor) => {
      if (sido !== 'all' && vendor.sido !== sido) return false;
      if (sigungu !== 'all' && vendor.sigungu !== sigungu) return false;
      if (favOnly && !favorites.has(vendor.id)) return false;
      if (normalizedQuery) {
        const haystack = `${vendor.name} ${vendor.sido} ${vendor.sigungu} ${vendor.address} ${vendor.phone} ${vendor.subCategory}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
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
  }, [categoryVendors, sido, sigungu, favOnly, favorites, normalizedQuery, nearby, userPos]);

  const selectedVendor = useMemo(
    () => (selectedId ? filtered.find((vendor) => vendor.id === selectedId) ?? null : null),
    [filtered, selectedId],
  );

  const nearbyPos = nearby && userPos ? userPos : null;

  const hasActiveFilters = normalizedQuery !== '' || sido !== 'all' || sigungu !== 'all' || favOnly;

  const resetFilters = useCallback(() => {
    setQuery('');
    setSido('all');
    setSigungu('all');
    setFavOnly(false);
  }, []);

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
    if (favorites.size === 0) {
      notify('아직 찜한 매장이 없어요. 매장의 하트를 눌러 담아 보세요.');
      return;
    }
    setFavOnly((value) => !value);
  }, [favorites.size, notify]);

  const handleSidoChange = useCallback((value: string) => {
    setSido(value);
    setSigungu('all');
  }, []);

  const handlePickRegion = useCallback(
    (pickedSido: string, pickedSigungu: string) => {
      if (sido === pickedSido && sigungu === pickedSigungu) {
        setSido('all');
        setSigungu('all');
      } else {
        setSido(pickedSido);
        setSigungu(pickedSigungu);
      }
    },
    [sido, sigungu],
  );

  const handleNearbyClick = useCallback(() => {
    if (nearby) {
      setNearby(false);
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
  }, [nearby]);

  const handleCategoryChange = useCallback((nextCategory: string) => {
    setCategory(nextCategory as CategoryId);
    setQuery('');
    setSido('all');
    setSigungu('all');
    setFavOnly(false);
    setSelectedId(null);
    setMobileView('list');
  }, []);

  const handleSelect = useCallback((vendorId: string) => {
    setSelectedId(vendorId);
  }, []);

  const closeDetail = useCallback(() => setSelectedId(null), []);

  const activeCategoryMeta = categories.find((item) => item.id === category);
  const totalCount = categoryVendors.length;

  const detailFavorite = selectedVendor ? favorites.has(selectedVendor.id) : false;
  const detailDistance = selectedVendor && nearbyPos ? distanceToVendor(nearbyPos, selectedVendor) : null;

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader
        activeLabel={activeCategoryMeta ? `${activeCategoryMeta.label} 지도` : '맞춤정장 지도'}
        favCount={favorites.size}
        favActive={favOnly}
        onFavClick={toggleFavOnly}
      />

      <main className="mx-auto w-full max-w-[1520px] flex-1 px-4 pb-8 pt-6 sm:px-6 lg:px-8">
        {/* 히어로 */}
        <section className="mb-5 sm:mb-6">
          <h1 className="font-display text-[30px] font-semibold leading-[1.18] tracking-tight text-ink sm:text-[38px]">
            좋은 맞춤정장을, <span className="text-brass-ink">지도에서 한눈에.</span>
          </h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink/55 sm:text-[14px]">
            네이버지도 기준 전국 맞춤정장 {totalCount}곳을 지역·이름·현재 위치로 찾아보세요. 마음에 드는 매장은 찜해 두고 네이버지도로 바로 연결됩니다.
          </p>
        </section>

        {/* 카테고리 탭 (활성 카테고리가 2개 이상일 때만 표시) */}
        <div className="mb-4">
          <CategoryTabs categories={categories} active={category} counts={categoryCounts} onChange={handleCategoryChange} />
        </div>

        {/* 검색·필터 */}
        <FilterBar
          query={query}
          onQueryChange={setQuery}
          sidoList={regionTree.sidoList}
          sigunguList={sigunguList}
          sido={sido}
          sigungu={sigungu}
          onSidoChange={handleSidoChange}
          onSigunguChange={setSigungu}
          nearbyOn={nearby}
          geoStatus={geoStatus}
          geoMessage={geoMessage}
          onNearbyClick={handleNearbyClick}
          favCount={favorites.size}
          favOnly={favOnly}
          onFavOnlyChange={setFavOnly}
          resultCount={filtered.length}
          totalCount={totalCount}
          hasActiveFilters={hasActiveFilters}
          onReset={resetFilters}
        />

        {/* 지역 요약 칩 */}
        <div className="mt-3">
          <RegionSummary vendors={categoryVendors} activeSido={sido} activeSigungu={sigungu} onPick={handlePickRegion} />
        </div>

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
                {sido !== 'all' && (
                  <span>
                    {' '}
                    · {sido}
                    {sigungu !== 'all' ? ` ${sigungu}` : ''}
                  </span>
                )}
                {nearby && userPos && <span> · 현재 위치에서 가까운 순</span>}
                {favOnly && <span> · 찜한 매장만</span>}
              </p>
              <span className="hidden text-[11.5px] text-ink/35 lg:inline">카드를 누르면 지도에 표시돼요</span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                icon={<IconSearch className="h-7 w-7" />}
                title={favOnly ? '찜한 매장이 없어요' : '조건에 맞는 매장이 없어요'}
                message={
                  favOnly
                    ? '매장 카드의 하트를 눌러 마음에 드는 곳을 담아 보세요.'
                    : '검색어를 줄이거나 지역 필터를 초기화해 보세요.'
                }
                actionLabel="필터 초기화"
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
