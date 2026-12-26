'use client';

import { useMemo } from 'react';
import { CATEGORY_BY_ID } from '@/config/categories';
import { boundingBox } from '@/lib/geo';
import type { UserPosition, Vendor } from '@/lib/types';

interface OfflineMapPreviewProps {
  vendors: Vendor[];
  selectedId: string | null;
  onSelect: (vendorId: string) => void;
  userPos: UserPosition | null;
  /** 상단 안내 문구를 숨길지 (에러 배너와 함께 쓸 때) */
  hideBanner?: boolean;
}

interface PlottedVendor {
  vendor: Vendor;
  x: number; // 0..1
  y: number; // 0..1
}

/**
 * 오프라인/폴백 지도 미리보기.
 * 네이버 지도 API 키가 없어도 실제 위·경도를 기준으로 매장 핀을 배치해
 * 인터랙티브한 지도 느낌으로 바로 탐색할 수 있습니다.
 */
export default function OfflineMapPreview({ vendors, selectedId, onSelect, userPos, hideBanner = false }: OfflineMapPreviewProps) {
  const withCoords = useMemo(() => vendors.filter((v) => v.lat !== null && v.lng !== null), [vendors]);
  const missingCount = vendors.length - withCoords.length;

  const plotted = useMemo<PlottedVendor[]>(() => {
    const points = withCoords.map((v) => ({ lat: v.lat as number, lng: v.lng as number }));
    if (userPos) points.push({ lat: userPos.lat, lng: userPos.lng });
    const box = boundingBox(points);
    if (!box) return [];

    const latSpan = Math.max(box.maxLat - box.minLat, 0.02);
    const lngSpan = Math.max(box.maxLng - box.minLng, 0.02);
    const pad = 0.07;

    return withCoords.map((vendor) => {
      const xRaw = ((vendor.lng as number) - box.minLng) / lngSpan;
      const yRaw = (box.maxLat - (vendor.lat as number)) / latSpan;
      return {
        vendor,
        x: pad + xRaw * (1 - pad * 2),
        y: pad + yRaw * (1 - pad * 2),
      };
    });
  }, [withCoords, userPos]);

  const userPoint = useMemo(() => {
    if (!userPos) return null;
    const points = withCoords.map((v) => ({ lat: v.lat as number, lng: v.lng as number }));
    points.push({ lat: userPos.lat, lng: userPos.lng });
    const box = boundingBox(points);
    if (!box) return null;
    const latSpan = Math.max(box.maxLat - box.minLat, 0.02);
    const lngSpan = Math.max(box.maxLng - box.minLng, 0.02);
    const pad = 0.07;
    const xRaw = (userPos.lng - box.minLng) / lngSpan;
    const yRaw = (box.maxLat - userPos.lat) / latSpan;
    return { x: pad + xRaw * (1 - pad * 2), y: pad + yRaw * (1 - pad * 2) };
  }, [userPos, withCoords]);

  if (withCoords.length === 0 && !userPos) {
    return (
      <div className="grid h-full w-full place-items-center bg-sand px-6 text-center">
        <div>
          <p className="font-serif text-[16px] font-semibold text-ink/70">지도에 표시할 매장이 없어요</p>
          <p className="mt-1 text-[12.5px] text-ink/50">좌표가 있는 매장이 없거나, 필터를 모두 만족하는 매장이 없습니다.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-sand">
      {/* 은은한 지도 질감 배경 */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.55]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(61,28,2,0.14) 1px, transparent 0), linear-gradient(115deg, rgba(156,122,60,0.12), transparent 42%, rgba(61,28,2,0.05))',
          backgroundSize: '22px 22px, 100% 100%',
        }}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(61,28,2,0.07)_100%)]" />

      {!hideBanner && (
        <div className="pointer-events-none absolute left-3 top-3 z-20 max-w-[calc(100%_-_1.5rem)] rounded-full border border-line bg-paper/90 px-3.5 py-1.5 text-[11.5px] text-ink/60 shadow-card backdrop-blur">
          미리보기 지도 · <span className="text-ink/45">네이버 지도 키를 연결하면 실제 지도가 표시돼요</span>
        </div>
      )}

      {/* 매장 핀 */}
      <div className="absolute inset-0">
        {plotted.map(({ vendor, x, y }) => {
          const selected = vendor.id === selectedId;
          // 오프라인 미리보기에서도 맞춤정장(녹색) / 한복(버건디) / 촬영 스튜디오(파랑) / 헤어, 메이크업(보라) / 예식장(골드) 핀을 색으로 구분합니다.
          const pin = CATEGORY_BY_ID[vendor.category]?.map;
          return (
            <button
              key={vendor.id}
              type="button"
              onClick={() => onSelect(vendor.id)}
              title={`${vendor.name} · ${vendor.sigungu}`}
              aria-label={`${vendor.name}, ${vendor.sigungu}`}
              aria-pressed={selected}
              className={`absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass ${
                selected ? 'z-30 h-4 w-4 border-ivory hover:scale-110' : 'h-2.5 w-2.5 border-ivory/80 hover:scale-150'
              }`}
              style={{
                left: `${x * 100}%`,
                top: `${y * 100}%`,
                backgroundColor: selected ? (pin?.pinSelected ?? '#14532D') : (pin?.pin ?? '#16A34A'),
                boxShadow: selected && pin ? `0 0 0 3px ${pin.pinSelectedRing}` : undefined,
              }}
            />
          );
        })}

        {userPoint && (
          <div
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${userPoint.x * 100}%`, top: `${userPoint.y * 100}%` }}
            aria-hidden="true"
          >
            <span className="block h-5 w-5 animate-ping rounded-full bg-brass/25" />
            <span className="absolute inset-0 m-auto block h-3 w-3 rounded-full border-2 border-ivory bg-brass shadow" />
          </div>
        )}
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2 text-[11px] text-ink/55">
        <span className="rounded-full border border-line bg-paper/90 px-3 py-1.5 shadow-card backdrop-blur">
          표시 중 <strong className="font-semibold text-ink">{withCoords.length}</strong>곳
          {missingCount > 0 && <span className="text-ink/40"> · 좌표 없음 {missingCount}곳</span>}
        </span>
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 z-20 hidden items-center gap-2 rounded-full border border-line bg-paper/90 px-3 py-1.5 text-[11px] text-ink/45 shadow-card backdrop-blur sm:flex">
        핀을 눌러 매장 정보를 확인하세요
      </div>
    </div>
  );
}
