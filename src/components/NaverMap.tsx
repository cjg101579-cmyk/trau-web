'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { ALL_CHIP_CONFIG, CATEGORY_BY_ID } from '@/config/categories';
import { loadNaverMaps, resetNaverMapsLoader, type NaverKeyParam } from '@/lib/naverMaps';
import type { CategoryFilter, CategoryId, MapBounds, UserPosition, Vendor } from '@/lib/types';
import OfflineMapPreview from './OfflineMapPreview';
import { IconLocate, IconRefresh } from './icons';

type NaverMaps = any;
type NaverMarker = any;

interface NaverMapProps {
  /** 필터가 적용된 매장 목록 */
  vendors: Vendor[];
  selectedId: string | null;
  onSelect: (vendorId: string) => void;
  userPos: UserPosition | null;
  /** '내 근처 보기' 활성 여부 — 켜지면 현재 위치를 중심으로 표시 */
  nearbyActive: boolean;
  /** 현재 선택한 카테고리 칩 ('all' | 'suit' | 'hanbok' | 'studio' | 'makeup' | 'hall' | 'dress') — 클러스터 배지 색에 사용 */
  filter: CategoryFilter;
  naverKeyId: string | null;
  naverKeyParam: NaverKeyParam;
  /** 지도 오른쪽 하단 내 위치 버튼 클릭 — GPS 권한 요청 후 내 위치 마커·가까운 매장 정렬/줌 이동 */
  onLocate: () => void;
  /** 현재 위치를 확인하는 중인지 (버튼 로딩 스핀 표시) */
  locating: boolean;
  /** '현 지도에서 검색' 버튼 클릭 — 사용자가 움직인 현재 지도 영역으로 검색합니다 */
  onSearchInBounds: (bounds: MapBounds) => void;
  /**
   * 지금 화면에 보이는 지도 영역(확대·축소·이동할 때마다 갱신) — 목록 탭으로 넘어갈 때
   * 화면에 보이는 핀 그대로 목록을 맞추고 `목록 N` 개수를 표시하는 데 씁니다.
   * 지도 인스턴스가 없을 때는 null.
   */
  onBoundsChange?: (bounds: MapBounds | null) => void;
  /** 결과가 바뀌어도 지도를 결과 전체에 자동으로 맞추지 않고 보던 영역을 유지할지 ('현 지도에서 검색' 결과) */
  keepView?: boolean;
  /** 업종만 바꾼 경우처럼 보고 있던 지도 중심·줌을 그대로 둘지 (핀·클러스터만 새로 고침) */
  preserveView?: boolean;
}

type MapStatus = 'no-key' | 'loading' | 'ready' | 'error';

/**
 * 네이버 지도 마커 아이콘(HTML/SVG content 방식)
 * — 맞춤정장: 녹색 핀(#16A34A / 선택 #14532D)
 * — 한복: 버건디 핀(#9F1239 / 선택 #6E0D28)
 * — 촬영 스튜디오: 파란 핀(#2563EB / 선택 #1E3A8A)
 * — 헤어, 메이크업: 보라 핀(#9333EA / 선택 #581C87)
 * — 예식장 / 웨딩홀: 골드 핀(#B8860B / 선택 #7A5700)
 * — 웨딩드레스: 실버 그레이 핀(#64748B / 선택 #334155)
 */
function pinIcon(naver: NaverMaps, selected: boolean, category: CategoryId | string) {
  const meta = CATEGORY_BY_ID[category as CategoryId]?.map;
  const width = selected ? 40 : 30;
  const height = selected ? 50 : 38;
  const fill = selected ? (meta?.pinSelected ?? '#14532D') : (meta?.pin ?? '#16A34A');
  const stroke = '#FFFFFF';
  const ring = meta?.pinSelectedRing ?? '#86EFAC';
  const inner = selected
    ? `<circle cx="18" cy="17" r="5.6" fill="#FFFFFF" stroke="${ring}" stroke-width="1.4"/>`
    : '<circle cx="18" cy="17" r="5.2" fill="#FFFFFF"/>';
  const shadowColor =
    category === 'hanbok'
      ? 'rgba(110,13,40,0.5)'
      : category === 'studio'
        ? 'rgba(30,58,138,0.5)'
        : category === 'makeup'
          ? 'rgba(88,28,135,0.5)'
          : category === 'hall'
            ? 'rgba(122,87,0,0.5)'
            : category === 'dress'
              ? 'rgba(51,65,85,0.5)'
              : 'rgba(20,83,45,0.5)';
  const filter = selected ? ` style="filter: drop-shadow(0 3px 5px ${shadowColor});"` : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 36 46" fill="none"${filter}>` +
    `<path d="M18 1.5C9.44 1.5 2.5 8.44 2.5 17c0 11.9 15.5 27 15.5 27s15.5-15.1 15.5-27C33.5 8.44 26.56 1.5 18 1.5Z" fill="${fill}" stroke="${stroke}" stroke-width="${selected ? 2.6 : 2}"/>` +
    `${inner}</svg>`;
  return {
    content: svg,
    size: new naver.maps.Size(width, height),
    anchor: new naver.maps.Point(width / 2, height),
  };
}

/**
 * fitBounds 에 쓸 좌표만 고릅니다.
 * 결과가 4곳 이상이고 60% 이상이 같은 시·군·구(또는 시·도)에 몰려 있으면,
 * 멀리 떨어진 1~2곳(예: '강남' 검색에 주소에 '강남로'가 있어 걸린 진주 매장)은 빼고
 * 대표 지역만으로 지도 범위를 맞춥니다. (목록·핀 데이터에서는 그대로 유지)
 */
function pickFitPoints<T extends { sido: string; sigungu: string }>(points: T[]): T[] {
  if (points.length < 4) return points;
  const threshold = Math.ceil(points.length * 0.6);

  const sigunguCounts = new Map<string, number>();
  const sidoCounts = new Map<string, number>();
  for (const point of points) {
    const sigunguKey = `${point.sido}|${point.sigungu}`;
    sigunguCounts.set(sigunguKey, (sigunguCounts.get(sigunguKey) ?? 0) + 1);
    sidoCounts.set(point.sido, (sidoCounts.get(point.sido) ?? 0) + 1);
  }

  let bestSigungu = '';
  let bestSigunguCount = 0;
  sigunguCounts.forEach((count, key) => {
    if (count > bestSigunguCount) {
      bestSigunguCount = count;
      bestSigungu = key;
    }
  });
  if (bestSigungu && bestSigunguCount >= threshold) {
    return points.filter((point) => `${point.sido}|${point.sigungu}` === bestSigungu);
  }

  let bestSido = '';
  let bestSidoCount = 0;
  sidoCounts.forEach((count, key) => {
    if (count > bestSidoCount) {
      bestSidoCount = count;
      bestSido = key;
    }
  });
  if (bestSido && bestSidoCount >= threshold) {
    return points.filter((point) => point.sido === bestSido);
  }

  return points;
}

export default function NaverMap({
  vendors,
  selectedId,
  onSelect,
  userPos,
  nearbyActive,
  filter,
  naverKeyId,
  naverKeyParam,
  onLocate,
  locating,
  onSearchInBounds,
  onBoundsChange,
  keepView = false,
  preserveView = false,
}: NaverMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<NaverMaps>(null);
  /** 지도를 한 번이라도 배치(맞춤·이동)했는지 — 첫 배치는 preserveView 와 무관하게 결과에 맞춥니다 */
  const hasPositionedRef = useRef(false);
  const markersRef = useRef<Map<string, NaverMarker>>(new Map());
  const clusterMarkersRef = useRef<NaverMarker[]>([]);
  const userOverlayRef = useRef<{ circle: NaverMaps; marker: NaverMarker } | null>(null);
  const onSelectRef = useRef(onSelect);
  const onBoundsChangeRef = useRef(onBoundsChange);
  const selectedIdRef = useRef(selectedId);
  const refreshClustersRef = useRef<(() => void) | null>(null);
  /** 숨겨진 동안 미뤄 둔 지도 맞춤 — 다시 보일 때 실제 크기로 실행합니다 */
  const pendingFitRef = useRef<(() => void) | null>(null);
  /** 지금 보이는 지도 영역 보고(ResizeObserver 에서도 호출) */
  const reportBoundsRef = useRef<(() => void) | null>(null);
  /** 프로그램에 의한 지도 이동(검색 결과 맞춤·선택 매장으로 이동 등) 중에는 사용자 이동으로 보지 않습니다 */
  const suppressMoveUntilRef = useRef(0);
  const userMovedRef = useRef(false);
  const userDraggedRef = useRef(false);

  const [status, setStatus] = useState<MapStatus>(naverKeyId ? 'loading' : 'no-key');
  const [tilesReady, setTilesReady] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  /** 사용자가 지도를 직접 움직인 뒤의 영역 — 값이 있으면 '현 지도에서 검색' 버튼을 보여 줍니다 */
  const [pendingBounds, setPendingBounds] = useState<MapBounds | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onBoundsChangeRef.current = onBoundsChange;
    selectedIdRef.current = selectedId;
  }, [onSelect, onBoundsChange, selectedId]);

  /*
   * 1) 지도 초기화
   * - 컨테이너가 실제로 보일 때(높이·너비 > 0)만 지도를 만듭니다. 첫 화면·모바일 목록처럼
   *   숨겨진 동안에는 맵을 유지해 두고, 다시 보일 때 크기 변경(resize)만 알려 타일을 다시 받지 않습니다.
   */
  useEffect(() => {
    if (!naverKeyId) {
      setStatus('no-key');
      return;
    }
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let started = false;
    let resizeRaf = 0;
    let tilesFallback: ReturnType<typeof setTimeout> | undefined;

    const clearTilesFallback = () => {
      if (tilesFallback !== undefined) {
        clearTimeout(tilesFallback);
        tilesFallback = undefined;
      }
    };

    const armTilesFallback = () => {
      clearTilesFallback();
      // tilesloaded 이벤트가 오지 않아도 로딩 표시가 계속 남지 않도록 5초 뒤 자동 해제
      tilesFallback = setTimeout(() => {
        if (!cancelled) setTilesReady(true);
      }, 5000);
    };

    const createMap = () => {
      if (cancelled || mapRef.current || !containerRef.current) return;
      const el = containerRef.current;
      if (el.clientWidth === 0 || el.clientHeight === 0) return;
      const naver = (window as unknown as { naver?: NaverMaps }).naver;
      if (!naver?.maps) return;

      const map = new naver.maps.Map(el, {
        center: new naver.maps.LatLng(36.4, 127.8),
        zoom: 7,
        // 네이버 지도 JS API v3 는 최소 줌 6 이상을 요구합니다 (5 이하 설정 시 경고·렌더 문제).
        minZoom: 6,
        maxZoom: 19,
        // 줌 컨트롤은 작은 +/- 버튼(SMALL)으로 오른쪽 위에 둡니다.
        // (기본 LARGE 세로 슬라이더는 오른쪽 하단을 크게 가려 내 위치 버튼과 겹침)
        zoomControl: true,
        zoomControlOptions: {
          position: naver.maps.Position.TOP_RIGHT,
          style: naver.maps.ZoomControlStyle.SMALL,
        },
        mapTypeControl: false,
        scaleControl: false,
        logoControl: true,
        mapDataControl: false,
        keyboardShortcuts: true,
      });
      mapRef.current = map;
      hasPositionedRef.current = false;
      setTilesReady(false);
      armTilesFallback();
      naver.maps.Event.addListener(map, 'tilesloaded', () => {
        if (cancelled) return;
        clearTilesFallback();
        setTilesReady(true);
      });
      setStatus('ready');
    };

    const start = () => {
      if (cancelled || started) return;
      started = true;
      setStatus('loading');
      setErrorMessage('');
      loadNaverMaps(naverKeyId, naverKeyParam)
        .then(() => {
          if (cancelled) return;
          const naver = (window as unknown as { naver?: NaverMaps }).naver;
          if (!naver?.maps) {
            setErrorMessage('네이버 지도 객체를 찾지 못했어요. 잠시 후 다시 시도해 주세요.');
            setStatus('error');
            return;
          }
          createMap();
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          resetNaverMapsLoader();
          setErrorMessage(error instanceof Error ? error.message : '지도를 불러오지 못했어요.');
          setStatus('error');
        });
    };

    const resizeObserver = new ResizeObserver(() => {
      if (cancelled) return;
      const el = containerRef.current;
      if (!el || el.clientWidth === 0 || el.clientHeight === 0) return;
      if (!mapRef.current) {
        // 지도가 아직 없을 때: SDK가 이미 있으면 바로 생성, 아니면 그때 로드를 시작합니다.
        const w = window as unknown as { naver?: NaverMaps };
        if (w.naver?.maps) createMap();
        else start();
        return;
      }
      const map = mapRef.current;
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (cancelled || !mapRef.current) return;
        try {
          const naver = (window as unknown as { naver?: NaverMaps }).naver;
          if (naver?.maps) naver.maps.Event.trigger(map, 'resize');
          if (typeof map.refresh === 'function') map.refresh();
        } catch {
          // noop
        }
        // 숨겨졌다 다시 보일 때: 숨겨진 동안 미뤄 둔 지도 맞춤을 이제 실제 크기로 적용하고,
        // 바뀐 화면 크기 기준으로 핀·클러스터를 다시 그립니다.
        const pendingFit = pendingFitRef.current;
        if (pendingFit) {
          pendingFitRef.current = null;
          try {
            pendingFit();
          } catch {
            // noop
          }
        }
        try {
          refreshClustersRef.current?.();
          reportBoundsRef.current?.();
        } catch {
          // noop
        }
      });
    });
    resizeObserver.observe(container);

    // 지금 보이면(첫 결과 화면) 바로 시작하고, 숨겨진 상태면 보이게 될 때 ResizeObserver가 시작합니다.
    if (container.clientWidth > 0 && container.clientHeight > 0) start();
    else setStatus('loading');

    return () => {
      cancelled = true;
      clearTilesFallback();
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeObserver.disconnect();
      const map = mapRef.current;
      if (map) {
        try {
          if (typeof map.destroy === 'function') map.destroy();
        } catch {
          // noop
        }
      }
      mapRef.current = null;
      markersRef.current.clear();
      clusterMarkersRef.current = [];
      userOverlayRef.current = null;
      // 지도가 없어지면 보이는 영역도 없는 것으로 알립니다.
      onBoundsChangeRef.current?.(null);
    };
  }, [naverKeyId, naverKeyParam, attempt]);

  /* 2) 매장 마커 + 클러스터링 + 화면 맞춤 */
  useEffect(() => {
    if (status !== 'ready') return;
    const naver = (window as unknown as { naver?: NaverMaps }).naver;
    const map = mapRef.current;
    if (!naver?.maps || !map) return;

    let active = true;

    // 결과가 바뀌면 이전에 움직여 둔 영역 버튼은 닫습니다.
    setPendingBounds(null);

    /** 프로그램에 의한 지도 이동을 표시해 사용자 이동 감지에서 제외합니다 */
    const markProgrammaticMove = () => {
      suppressMoveUntilRef.current = Date.now() + 900;
      userMovedRef.current = false;
      userDraggedRef.current = false;
    };

    // 이전 마커/클러스터 정리
    clusterMarkersRef.current.forEach((marker) => {
      try {
        marker.setMap(null);
      } catch {
        // noop
      }
    });
    clusterMarkersRef.current = [];
    markersRef.current.forEach((marker) => {
      try {
        marker.setMap(null);
      } catch {
        // noop
      }
    });
    markersRef.current.clear();

    /** 지금 화면에 보이는 지도 영역을 Explorer 에 알립니다 (드래그·확대·축소·프로그램 이동 모두 포함). */
    const reportBounds = () => {
      try {
        const b = map.getBounds();
        if (!b) return;
        onBoundsChangeRef.current?.({ south: b.south(), west: b.west(), north: b.north(), east: b.east() });
      } catch {
        // noop
      }
    };

    const points = vendors
      .filter((vendor): vendor is Vendor & { lat: number; lng: number } => vendor.lat !== null && vendor.lng !== null)
      .map((vendor) => ({
        id: vendor.id,
        name: vendor.name,
        category: vendor.category,
        lat: vendor.lat,
        lng: vendor.lng,
        sido: vendor.sido,
        sigungu: vendor.sigungu,
      }));

    // 클러스터 배지 색: 맞춤정장=#15803D, 한복=#9F1239, 촬영 스튜디오=#1D4ED8, 헤어, 메이크업=#7E22CE, 예식장/웨딩홀=#8A6400, 전체=다크 에스프레소(#3D1C02)
    const clusterColor =
      filter === 'all'
        ? ALL_CHIP_CONFIG.cluster
        : (CATEGORY_BY_ID[filter]?.map.cluster ?? ALL_CHIP_CONFIG.cluster);

    for (const point of points) {
      const marker = new naver.maps.Marker({
        position: new naver.maps.LatLng(point.lat, point.lng),
        map: null,
        clickable: true,
        title: point.name,
        icon: pinIcon(naver, false, point.category),
        zIndex: 100,
      });
      naver.maps.Event.addListener(marker, 'click', () => onSelectRef.current(point.id));
      markersRef.current.set(point.id, marker);
    }

    /**
     * 줌 레벨에 따라 마커를 격자로 묶어 클러스터 마커를 그립니다.
     * (줌 15 이상에서는 모든 매장 마커를 개별 표시)
     */
    const refreshClusters = () => {
      clusterMarkersRef.current.forEach((marker) => {
        try {
          marker.setMap(null);
        } catch {
          // noop
        }
      });
      clusterMarkersRef.current = [];

      const zoom: number = map.getZoom();
      // 검증·디버깅용: 현재 지도 중심·줌을 컨테이너 dataset 에 남깁니다 (화면에는 보이지 않음).
      const mapEl = containerRef.current;
      if (mapEl) {
        try {
          const c = map.getCenter();
          mapEl.dataset.mapZoom = String(zoom);
          if (c && typeof c.lat === 'function' && typeof c.lng === 'function') {
            mapEl.dataset.mapLat = c.lat().toFixed(6);
            mapEl.dataset.mapLng = c.lng().toFixed(6);
          }
        } catch {
          // noop
        }
      }
      if (zoom >= 15) {
        markersRef.current.forEach((marker) => marker.setMap(map));
        return;
      }

      const center = map.getCenter();
      const centerLat = center && typeof center.lat === 'function' ? center.lat() : 36.4;
      const cosLat = Math.max(0.25, Math.cos((centerLat * Math.PI) / 180));
      const cellLat = 3.2 / Math.pow(2, Math.max(zoom, 4) - 4);
      const cellLng = cellLat / cosLat;

      const groups = new Map<string, { ids: string[]; latSum: number; lngSum: number }>();
      for (const point of points) {
        const key = `${Math.floor(point.lat / cellLat)}:${Math.floor(point.lng / cellLng)}`;
        const existing = groups.get(key);
        if (existing) {
          existing.ids.push(point.id);
          existing.latSum += point.lat;
          existing.lngSum += point.lng;
        } else {
          groups.set(key, { ids: [point.id], latSum: point.lat, lngSum: point.lng });
        }
      }

      const shownIds = new Set<string>();
      const zoomIn = Math.min(zoom + 2, 15);
      for (const group of groups.values()) {
        if (group.ids.length === 1) {
          shownIds.add(group.ids[0]);
          continue;
        }
        const position = new naver.maps.LatLng(group.latSum / group.ids.length, group.lngSum / group.ids.length);
        const clusterMarker = new naver.maps.Marker({
          position,
          map,
          clickable: true,
          zIndex: 500,
          icon: {
            content: `<div class="trau-cluster" style="background:${clusterColor}">${group.ids.length}</div>`,
            size: new naver.maps.Size(44, 44),
            anchor: new naver.maps.Point(22, 22),
          },
        });
        naver.maps.Event.addListener(clusterMarker, 'click', () => {
          if (typeof map.morph === 'function') map.morph(position, zoomIn);
          else {
            map.setZoom(zoomIn);
            map.panTo(position);
          }
        });
        clusterMarkersRef.current.push(clusterMarker);
      }

      markersRef.current.forEach((marker, id) => {
        marker.setMap(shownIds.has(id) ? map : null);
      });
    };

    // 사용자가 직접 드래그하거나 줌을 바꿈 경우에만 현재 영역을 알려 '현 지도에서 검색' 버튼을 띄우게 합니다.
    const dragStartListener = naver.maps.Event.addListener(map, 'dragstart', () => {
      userDraggedRef.current = true;
      userMovedRef.current = true;
    });
    const zoomChangedListener = naver.maps.Event.addListener(map, 'zoom_changed', () => {
      if (Date.now() < suppressMoveUntilRef.current) return;
      userMovedRef.current = true;
    });
    const idleListener = naver.maps.Event.addListener(map, 'idle', () => {
      refreshClusters();
      // 이동·확대·축소가 끝날 때마다 지금 보이는 영역을 항상 알립니다.
      reportBounds();
      const dragged = userDraggedRef.current;
      const moved = userMovedRef.current;
      userDraggedRef.current = false;
      userMovedRef.current = false;
      if (!dragged) {
        // 드래그가 아니면 프로그램 이동 직후의 zoom_changed/idle 은 건너뜁니다.
        if (Date.now() < suppressMoveUntilRef.current || !moved) return;
      }
      const b = map.getBounds();
      if (!b) return;
      setPendingBounds({ south: b.south(), west: b.west(), north: b.north(), east: b.east() });
    });
    refreshClustersRef.current = refreshClusters;
    reportBoundsRef.current = reportBounds;
    refreshClusters();
    reportBounds();

    /** 결과에 맞춰 지도 중심·줌을 정합니다 (지도가 보일 때만 실행) */
    const applyPositioning = () => {
    if (nearbyActive && userPos) {
      markProgrammaticMove();
      map.setZoom(13);
      map.setCenter(new naver.maps.LatLng(userPos.lat, userPos.lng));
    } else if (keepView) {
      // '현 지도에서 검색' 결과: 사용자가 보고 있던 지도 영역을 그대로 유지합니다.
    } else if (preserveView && hasPositionedRef.current) {
      // 업종만 바꾼 경우: 보고 있던 지도 중심·줌을 그대로 두고 핀·클러스터만 새 카테고리로 바꿉니다.
      // (전국에 핀이 하나도 없는 카테고리라면 기본 전국 화면으로 돌아갑니다)
      if (points.length === 0) {
        markProgrammaticMove();
        map.setCenter(new naver.maps.LatLng(36.4, 127.8));
        map.setZoom(7);
      }
    } else if (points.length === 0) {
      markProgrammaticMove();
      map.setCenter(new naver.maps.LatLng(36.4, 127.8));
      map.setZoom(7);
    } else if (points.length === 1) {
      markProgrammaticMove();
      map.setCenter(new naver.maps.LatLng(points[0].lat, points[0].lng));
      map.setZoom(15);
    } else {
      // 공유 링크(?v=) 등으로 이미 선택된 매장이 있으면 전국 화면 대신 그 매장으로 바로 줌인합니다.
      const selectedNow = selectedIdRef.current;
      const selectedPoint = selectedNow ? points.find((point) => point.id === selectedNow) : undefined;
      markProgrammaticMove();
      if (selectedPoint) {
        map.setZoom(15);
        map.setCenter(new naver.maps.LatLng(selectedPoint.lat, selectedPoint.lng));
      } else {
        // 60% 이상이 한 지역에 몰리면 그 대표 지역 기준으로만 맞춰 멀리 튄 1~2곳 때문에 줌아웃되지 않게 합니다.
        const fitPoints = pickFitPoints(points);
        const lats = fitPoints.map((point) => point.lat);
        const lngs = fitPoints.map((point) => point.lng);
        const sw = new naver.maps.LatLng(Math.min(...lats), Math.min(...lngs));
        const ne = new naver.maps.LatLng(Math.max(...lats), Math.max(...lngs));
        // 가장자리 핀이 화면 경계에 딱 붙어 잘리지 않도록 여백을 둡니다.
        map.fitBounds(new naver.maps.LatLngBounds(sw, ne), 24);
        // 대한민국 전체처럼 넓은 범위는 최소 줌(6) 아래로 내려가지 않게 보정합니다.
        const fittedZoom = map.getZoom();
        if (typeof fittedZoom === 'number' && fittedZoom < 6) map.setZoom(6);
        // 대표 지역만으로 맞춘 경우(멀리 튄 매장 제외) 범위가 동네 단위로 좁으면 최소 줌 14까지 당겨
        // 개별 3색 핀이 더 잘 보이게 합니다.
        const latSpan = Math.max(...lats) - Math.min(...lats);
        const lngSpan = Math.max(...lngs) - Math.min(...lngs);
        if (fitPoints.length < points.length && latSpan < 0.12 && lngSpan < 0.12 && map.getZoom() < 14) {
          map.setZoom(14);
        }
      }
    }
    };

    // 숨겨진(크기 0) 상태에서 맞추면 엉뚱한 줌·위치가 되므로, 보이게 될 때 실제 크기로 맞춥니다.
    const containerEl = containerRef.current;
    const containerVisible = !!containerEl && containerEl.clientWidth > 0 && containerEl.clientHeight > 0;
    if (containerVisible) applyPositioning();
    else pendingFitRef.current = applyPositioning;

    // fitBounds/setCenter 직후 바뀐 줌·중심을 바로 반영 (idle 이벤트가 늦거나 오지 않을 때 대비)
    hasPositionedRef.current = true;
    requestAnimationFrame(() => {
      if (active) {
        refreshClusters();
        reportBounds();
      }
    });

    return () => {
      active = false;
      if (refreshClustersRef.current === refreshClusters) refreshClustersRef.current = null;
      if (reportBoundsRef.current === reportBounds) reportBoundsRef.current = null;
      if (pendingFitRef.current === applyPositioning) pendingFitRef.current = null;
      try {
        naver.maps.Event.removeListener(idleListener);
        naver.maps.Event.removeListener(dragStartListener);
        naver.maps.Event.removeListener(zoomChangedListener);
      } catch {
        // noop
      }
      clusterMarkersRef.current.forEach((marker) => {
        try {
          marker.setMap(null);
        } catch {
          // noop
        }
      });
      clusterMarkersRef.current = [];
      markersRef.current.forEach((marker) => {
        try {
          marker.setMap(null);
        } catch {
          // noop
        }
      });
      markersRef.current.clear();
    };
  }, [status, vendors, userPos, nearbyActive, filter, keepView, preserveView]);

  /* 3) 선택 변경 → 마커 강조 + 해당 위치로 이동 */
  useEffect(() => {
    if (status !== 'ready') return;
    const naver = (window as unknown as { naver?: NaverMaps }).naver;
    const map = mapRef.current;
    if (!naver?.maps || !map) return;

    const categoryById = new Map(vendors.map((vendor) => [vendor.id, vendor.category]));
    markersRef.current.forEach((marker, id) => {
      const isSelected = id === selectedId;
      try {
        marker.setIcon(pinIcon(naver, isSelected, categoryById.get(id) ?? 'suit'));
        marker.setZIndex(isSelected ? 900 : 100);
      } catch {
        // noop
      }
    });

    if (!selectedId) return;
    const target = vendors.find((vendor) => vendor.id === selectedId);
    if (!target || target.lat === null || target.lng === null) return;

    const position = new naver.maps.LatLng(target.lat, target.lng);
    const zoom: number = map.getZoom();
    suppressMoveUntilRef.current = Date.now() + 900;
    userMovedRef.current = false;
    userDraggedRef.current = false;
    if (zoom < 15) map.setZoom(15);
    // 선택한 매장이 지도 중앙에 오도록 이동합니다. (morph가 있으면 이동+줌을 한 번에 처리)
    if (typeof map.morph === 'function') {
      map.morph(position, Math.max(zoom, 15));
    } else {
      map.panTo(position);
    }

    // 이동·확대 직후에도 클러스터를 즉시 다시 계산해 선택한 매장 핀이 항상 보이게 합니다.
    const refresh = refreshClustersRef.current;
    if (!refresh) return;
    refresh();
    const timer = setTimeout(() => {
      if (refreshClustersRef.current === refresh) refresh();
    }, 350);
    return () => clearTimeout(timer);
  }, [selectedId, status, vendors]);

  /* 4) 현재 위치 표시 */
  useEffect(() => {
    if (status !== 'ready') return;
    const naver = (window as unknown as { naver?: NaverMaps }).naver;
    const map = mapRef.current;
    if (!naver?.maps || !map) return;

    const previous = userOverlayRef.current;
    if (previous) {
      try {
        previous.circle.setMap(null);
        previous.marker.setMap(null);
      } catch {
        // noop
      }
      userOverlayRef.current = null;
    }
    if (!userPos) return;

    const position = new naver.maps.LatLng(userPos.lat, userPos.lng);
    const accuracy = Math.min(Math.max(userPos.accuracy ?? 150, 80), 1200);
    const circle = new naver.maps.Circle({
      map,
      center: position,
      radius: accuracy,
      strokeColor: '#3D1C02',
      strokeOpacity: 0.45,
      strokeWeight: 1,
      fillColor: '#9C7A3C',
      fillOpacity: 0.1,
    });
    const marker = new naver.maps.Marker({
      position,
      map,
      clickable: false,
      zIndex: 800,
      title: '현재 위치',
      icon: {
        content: '<div class="trau-me"><span></span></div>',
        size: new naver.maps.Size(26, 26),
        anchor: new naver.maps.Point(13, 13),
      },
    });
    userOverlayRef.current = { circle, marker };
  }, [status, userPos]);

  /* 5) 언마운트 시 현재 위치 오버레이 정리 */
  useEffect(
    () => () => {
      const overlay = userOverlayRef.current;
      if (overlay) {
        try {
          overlay.circle.setMap(null);
          overlay.marker.setMap(null);
        } catch {
          // noop
        }
      }
      userOverlayRef.current = null;
    },
    [],
  );

  if (!naverKeyId) {
    return <OfflineMapPreview vendors={vendors} selectedId={selectedId} onSelect={onSelect} userPos={userPos} />;
  }

  // SDK 로딩 중이거나, 지도는 떴지만 타일이 아직 도착하지 않은 동안 스켈레톤을 보여 줍니다.
  const showMapSkeleton = status === 'loading' || (status === 'ready' && !tilesReady);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#F4F2EA]">
      <div ref={containerRef} data-testid="naver-map" className="h-full w-full" style={{ width: '100%', height: '100%' }} />

      {/* 지도 상단 가운데 '현 지도에서 검색' — 사용자가 지도를 직접 움직였을 때만 표시 */}
      {status === 'ready' && pendingBounds && (
        <button
          type="button"
          onClick={() => {
            const bounds = pendingBounds;
            setPendingBounds(null);
            onSearchInBounds(bounds);
          }}
          data-testid="search-in-bounds-button"
          className="absolute left-1/2 top-3 z-20 inline-flex h-10 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-[13px] font-semibold text-ink shadow-md ring-1 ring-black/5 transition hover:bg-white active:scale-[0.98]"
        >
          <IconRefresh className="h-[15px] w-[15px] text-ink/75" />
          현 지도에서 검색
        </button>
      )}

      {/* 지도 오른쪽 하단 내 위치(과녁) 버튼 — NAVER 로고 위쪽에 여백을 두어 로고를 가리지 않습니다 */}
      {status === 'ready' && (
        <button
          type="button"
          onClick={onLocate}
          disabled={locating}
          aria-label="내 위치로 이동"
          aria-busy={locating || undefined}
          data-testid="map-locate-button"
          className="absolute bottom-9 right-3 z-20 grid h-11 w-11 place-items-center rounded-full bg-white text-ink shadow-md ring-1 ring-black/5 transition hover:bg-white active:scale-95 disabled:cursor-wait"
        >
          <IconLocate className={`h-[22px] w-[22px] ${locating ? 'animate-[spin_1.4s_linear_infinite]' : ''}`} />
        </button>
      )}

      {showMapSkeleton && (
        <div className="absolute inset-0 z-30 overflow-hidden bg-[#F4F2EA]">
          {/* 은은한 크림·에스프레소 톤 지도 스켈레톤 (타일이 오기 전 빈 흰 박스 대신 표시) */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-70"
            style={{
              backgroundImage:
                'radial-gradient(circle at 1px 1px, rgba(61,28,2,0.10) 1px, transparent 0), linear-gradient(115deg, rgba(255,252,240,0.85), rgba(242,229,184,0.35) 45%, rgba(156,122,60,0.10))',
              backgroundSize: '22px 22px, 100% 100%',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 animate-pulse bg-[radial-gradient(ellipse_at_center,rgba(255,252,240,0.65),transparent_70%)]"
          />
          <div className="absolute inset-0 grid place-items-center">
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-full border border-line bg-paper/90 px-4 py-2.5 text-[12.5px] text-ink/60 shadow-card backdrop-blur"
            >
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-brass/25 border-t-brass" aria-hidden="true" />
              지도를 불러오는 중…
            </div>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 z-30 overflow-hidden bg-sand">
          <OfflineMapPreview vendors={vendors} selectedId={selectedId} onSelect={onSelect} userPos={userPos} hideBanner />
          <div className="absolute left-3 right-3 top-3 z-40 rounded-2xl border border-line bg-paper/95 p-3.5 text-[12.5px] leading-relaxed text-ink/75 shadow-card">
            <p className="font-semibold text-ink">네이버 지도를 불러오지 못해 미리보기 지도로 표시하고 있어요.</p>
            <p className="mt-1 text-ink/60">{errorMessage}</p>
            <p className="mt-1 text-ink/45">네이버 클라우드 콘솔에서 키 종류와 웹 서비스 도메인 등록을 확인한 뒤 다시 시도해 주세요.</p>
            <button
              type="button"
              onClick={() => setAttempt((value) => value + 1)}
              className="mt-2.5 inline-flex h-9 items-center rounded-full border border-line-strong bg-white px-3.5 text-[12.5px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink"
            >
              다시 시도
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
