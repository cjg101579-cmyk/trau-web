'use client';

import { useEffect, useState } from 'react';
import { loadFavorites, writeFavorite } from '@/lib/favorites';
import { telHref } from '@/lib/format';
import { shareVendor } from '@/lib/share';
import type { Vendor } from '@/lib/types';
import { IconExternalLink, IconHeart, IconHeartFilled, IconPhone, IconShare } from './icons';

interface VendorActionsProps {
  vendor: Vendor;
  /** controlled 모드: 부모(Explorer)가 찜 상태를 관리할 때 전달 */
  isFavorite?: boolean;
  onToggleFavorite?: (vendorId: string) => void;
  /** 알림 메시지 처리. 없으면 버튼 아래 작은 피드백 문구로 표시 */
  onNotify?: (message: string) => void;
}

const primaryBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-brass-ink px-4 text-[13.5px] font-semibold text-ivory transition hover:bg-ink active:scale-[0.98]';
const ghostBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98]';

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
      <div className="grid grid-cols-2 gap-2">
        {vendor.naverMapUrl ? (
          <a href={vendor.naverMapUrl} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
            <IconExternalLink className="h-4 w-4" />
            네이버지도로 열기
          </a>
        ) : (
          <button type="button" disabled className={`${primaryBtn} cursor-not-allowed opacity-40`}>
            <IconExternalLink className="h-4 w-4" />
            지도 링크 없음
          </button>
        )}

        {tel ? (
          <a href={tel} className={ghostBtn}>
            <IconPhone className="h-4 w-4" />
            전화 걸기
          </a>
        ) : (
          <button type="button" disabled className={`${ghostBtn} cursor-not-allowed opacity-40`}>
            <IconPhone className="h-4 w-4" />
            전화번호 없음
          </button>
        )}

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
      {feedback && (
        <p role="status" className="mt-2 text-center text-[12px] font-medium text-brass-ink">
          {feedback}
        </p>
      )}
    </div>
  );
}
