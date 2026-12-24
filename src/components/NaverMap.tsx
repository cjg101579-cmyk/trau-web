'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { loadNaverMaps, resetNaverMapsLoader, type NaverKeyParam } from '@/lib/naverMaps';
import type { UserPosition, Vendor } from '@/lib/types';
import OfflineMapPreview from './OfflineMapPreview';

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
  naverKeyId: string | null;
  naverKeyParam: NaverKeyParam;
}

type MapStatus = 'no-key' | 'loading' | 'ready' | 'error';

/** 네이버 지도 마커 아이콘(HTML/SVG content 방식) */
function pinIcon(naver: NaverMaps, selected: boolean) {
  const width = selected ? 38 : 30;
  const height = selected ? 48 : 38;
  const fill = selected ? '#171614' : '#9C7A3C';
  const stroke = selected ? '#9C7A3C' : '#F7F4EE';
  const inner = selected
    ? '<circle cx="18" cy="17" r="5.2" fill="#F7F4EE" stroke="#9C7A3C" stroke-width="1.2"/>'
    : '<circle cx="18" cy="17" r="5.2" fill="#F7F4EE"/>';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 36 46" fill="none">` +
    `<path d="M18 1.5C9.44 1.5 2.5 8.44 2.5 17c0 11.9 15.5 27 15.5 27s15.5-15.1 15.5-27C33.5 8.44 26.56 1.5 18 1.5Z" fill="${fill}" stroke="${stroke}" stroke-width="2"/>` +
    `${inner}</svg>`;
  return {
    content: svg,
    size: new naver.maps.Size(width, height),
    anchor: new naver.maps.Point(width / 2, height),
  };
}

export default function NaverMap({ vendors, selectedId, onSelect, userPos, nearbyActive, naverKeyId, naverKeyParam }: NaverMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<NaverMaps>(null);
  const markersRef = useRef<Map<string, NaverMarker>>(new Map());
  const clusterMarkersRef = useRef<NaverMarker[]>([]);
  const userOverlayRef = useRef<{ circle: NaverMaps; marker: NaverMarker } | null>(null);
  const onSelectRef = useRef(onSelect);

  const [status, setStatus] = useState<MapStatus>(naverKeyId ? 'loading' : 'no-key');
  const [errorMessage, setErrorMessage] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  /* 1) 지도 초기화 */
  useEffect(() => {
    if (!naverKeyId) {
      setStatus('no-key');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    setErrorMessage('');

    loadNaverMaps(naverKeyId, naverKeyParam)
      .then(() => {
        if (cancelled || !containerRef.current) return;
        const naver = (window as unknown as { naver?: NaverMaps }).naver;
        if (!naver?.maps) {
          setErrorMessage('네이버 지도 객체를 찾지 못했어요. 잠시 후 다시 시도해 주세요.');
          setStatus('error');
          return;
        }
        const map = new naver.maps.Map(containerRef.current, {
          center: new naver.maps.LatLng(36.4, 127.8),
          zoom: 7,
          minZoom: 5,
          maxZoom: 19,
          zoomControl: true,
          zoomControlOptions: { position: naver.maps.Position.BOTTOM_RIGHT },
          mapTypeControl: false,
          scaleControl: false,
          logoControl: true,
          mapDataControl: false,
          keyboardShortcuts: true,
        });
        mapRef.current = map;
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        resetNaverMapsLoader();
        setErrorMessage(error instanceof Error ? error.message : '지도를 불러오지 못했어요.');
        setStatus('error');
      });

    return () => {
      cancelled = true;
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
    };
  }, [naverKeyId, naverKeyParam, attempt]);

  /* 2) 매장 마커 + 클러스터링 + 화면 맞춤 */
  useEffect(() => {
    if (status !== 'ready') return;
    const naver = (window as unknown as { naver?: NaverMaps }).naver;
    const map = mapRef.current;
    if (!naver?.maps || !map) return;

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

    const points = vendors
      .filter((vendor): vendor is Vendor & { lat: number; lng: number } => vendor.lat !== null && vendor.lng !== null)
      .map((vendor) => ({ id: vendor.id, name: vendor.name, lat: vendor.lat, lng: vendor.lng }));

    for (const point of points) {
      const marker = new naver.maps.Marker({
        position: new naver.maps.LatLng(point.lat, point.lng),
        map: null,
        clickable: true,
        title: point.name,
        icon: pinIcon(naver, false),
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
            content: `<div class="trau-cluster">${group.ids.length}</div>`,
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

    const idleListener = naver.maps.Event.addListener(map, 'idle', refreshClusters);
    refreshClusters();

    if (nearbyActive && userPos) {
      map.setZoom(13);
      map.setCenter(new naver.maps.LatLng(userPos.lat, userPos.lng));
    } else if (points.length === 0) {
      map.setCenter(new naver.maps.LatLng(36.4, 127.8));
      map.setZoom(7);
    } else if (points.length === 1) {
      map.setCenter(new naver.maps.LatLng(points[0].lat, points[0].lng));
      map.setZoom(15);
    } else {
      const lats = points.map((point) => point.lat);
      const lngs = points.map((point) => point.lng);
      const sw = new naver.maps.LatLng(Math.min(...lats), Math.min(...lngs));
      const ne = new naver.maps.LatLng(Math.max(...lats), Math.max(...lngs));
      map.fitBounds(new naver.maps.LatLngBounds(sw, ne));
    }

    return () => {
      try {
        naver.maps.Event.removeListener(idleListener);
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
  }, [status, vendors, userPos, nearbyActive]);

  /* 3) 선택 변경 → 마커 강조 + 해당 위치로 이동 */
  useEffect(() => {
    if (status !== 'ready') return;
    const naver = (window as unknown as { naver?: NaverMaps }).naver;
    const map = mapRef.current;
    if (!naver?.maps || !map) return;

    markersRef.current.forEach((marker, id) => {
      const isSelected = id === selectedId;
      try {
        marker.setIcon(pinIcon(naver, isSelected));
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
    if (zoom < 15) map.setZoom(15);
    map.panTo(position);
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
      strokeColor: '#9C7A3C',
      strokeOpacity: 0.55,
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

  return (
    <div className="relative h-full w-full overflow-hidden bg-sand">
      <div ref={containerRef} className="absolute inset-0" />
      <div ref={containerRef} className="h-full w-full" style={{ width: '100%', height: '100%' }} />

      {status === 'loading' && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-sand">
          <div className="flex flex-col items-center gap-2.5 text-ink/50">
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-brass/25 border-t-brass" aria-hidden="true" />
            <p className="text-[12.5px]">네이버 지도를 불러오는 중…</p>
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
