'use client';

import { useEffect, useState } from 'react';
import { loadFavorites, writeFavorite } from '@/lib/favorites';
import { telHref } from '@/lib/format';
import { shareVendor } from '@/lib/share';
import type { Vendor } from '@/lib/types';
import { IconHeart, IconHeartFilled, IconNavigation, IconPhone, IconShare } from './icons';

interface VendorActionsProps {
  vendor: Vendor;
  /** controlled 모드: 부모(Explorer)가 찜 상태를 관리할 때 전달 */
  isFavorite?: boolean;
  onToggleFavorite?: (vendorId: string) => void;
  /** 알림 메시지 처리. 없으면 버튼 아래 작은 피드백 문구로 표시 */
  onNotify?: (message: string) => void;
}

const primaryBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98]';
const ghostBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98]';
/* 카카오맵 — 카카오 옐로(#FEE500) / 티맵 — TMAP 블루(#0064FF) */
const kakaoBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#F2D900] bg-[#FEE500] px-3 text-[13px] font-semibold text-[#3D1C02] transition hover:brightness-95 active:scale-[0.98]';
const tmapBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-transparent bg-[#0064FF] px-3 text-[13px] font-semibold text-white transition hover:bg-[#0052D6] active:scale-[0.98]';

/** 카카오맵 길찾기 링크 — 좌표가 있으면 목적지 길찾기, 없으면 주소·매장명 검색 */
function kakaoMapHref(vendor: Vendor): string {
  if (typeof vendor.lat === 'number' && typeof vendor.lng === 'number') {
    return `https://map.kakao.com/link/to/${encodeURIComponent(vendor.name)},${vendor.lat},${vendor.lng}`;
  }
  return `https://map.kakao.com/link/search/${encodeURIComponent(vendor.address || vendor.name)}`;
}

/** 티맵 길찾기 링크 — 좌표가 있으면 route, 없으면 검색. 모바일에서 누르면 T맵 앱이 바로 열립니다. */
function tmapHref(vendor: Vendor): string {
  if (typeof vendor.lat === 'number' && typeof vendor.lng === 'number') {
    return `tmap://route?goalname=${encodeURIComponent(vendor.name)}&goalx=${vendor.lng}&goaly=${vendor.lat}`;
  }
  return `tmap://search?name=${encodeURIComponent(vendor.address || vendor.name)}`;
}

export default function VendorActions({ vendor, isFavorite, onToggleFavorite, onNotify }: VendorActionsProps) {
  const controlled = typeof onToggleFavorite === 'function';
  const [internalFav, setInternalFav] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    if (controlled) return;
    setInternalFav(loadFavorites().has(vendor.id));
  }, [controlled, vendor.id]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 2400);
    return () => clearTimeout(timer);
  }, [feedback]);

  const notify = (message: string) => {
    if (onNotify) onNotify(message);
    else setFeedback(message);
  };

  const active = controlled ? Boolean(isFavorite) : internalFav;
  const tel = telHref(vendor.phone);
  const kakaoHref = kakaoMapHref(vendor);
  const tmapRouteHref = tmapHref(vendor);

  const handleFavorite = () => {
    if (onToggleFavorite) {
      onToggleFavorite(vendor.id);
      return;
    }
    const next = !internalFav;
    setInternalFav(next);
    writeFavorite(vendor.id, next);
    notify(next ? '찜한 매장에 담았어요' : '찜한 매장에서 뺐어요');
  };

  const handleShare = async () => {
    const result = await shareVendor(vendor);
    if (result === 'copied') notify('매장 링크를 복사했어요');
    else if (result === 'failed') notify('공유에 실패했어요. 주소를 길게 눌러 복사해 주세요.');
  };

  return (
    <div>
      <div className="space-y-2">
        {tel ? (
          <a href={tel} className={`${primaryBtn} w-full`}>
            <IconPhone className="h-4 w-4" />
            전화 걸기
          </a>
        ) : (
          <button type="button" disabled className={`${primaryBtn} w-full cursor-not-allowed opacity-40`}>
            <IconPhone className="h-4 w-4" />
            전화번호 없음
          </button>
        )}

        {/* 2행: 카카오맵 · 티맵 길찾기 */}
        <div className="grid grid-cols-2 gap-2">
          <a href={kakaoHref} target="_blank" rel="noopener noreferrer" className={kakaoBtn} aria-label={`${vendor.name} 카카오맵 길찾기`}>
            <IconNavigation className="h-4 w-4" />
            카카오맵 길찾기
          </a>
          <a href={tmapRouteHref} className={tmapBtn} aria-label={`${vendor.name} 티맵 길찾기`}>
            <IconNavigation className="h-4 w-4" />
            티맵 길찾기
          </a>
        </div>

        {/* 3행: 찜하기 · 공유하기 */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={active}
            onClick={handleFavorite}
            className={`${ghostBtn} ${active ? 'border-brass/50 bg-brass-wash text-brass-ink' : ''}`}
          >
            {active ? <IconHeartFilled className="h-4 w-4 text-brass" /> : <IconHeart className="h-4 w-4" />}
            {active ? '찜한 매장' : '찜하기'}
          </button>

          <button type="button" onClick={handleShare} className={ghostBtn}>
            <IconShare className="h-4 w-4" />
            공유하기
          </button>
        </div>
      </div>
      {feedback && (
        <p role="status" className="mt-2 text-center text-[12px] font-medium text-brass-ink">
          {feedback}
        </p>
      )}
    </div>
  );
}
