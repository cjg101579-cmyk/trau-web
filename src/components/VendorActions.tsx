'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getVendorCoupon } from '@/config/coupons';
import { claimCoupon, COUPONS_CHANGED_EVENT, getClaimedCoupon, type ClaimedCoupon } from '@/lib/coupons';
import { loadFavorites, writeFavorite } from '@/lib/favorites';
import { telHref } from '@/lib/format';
import { shareVendor } from '@/lib/share';
import type { Vendor } from '@/lib/types';
import { currentLoginPath, useAuth } from './AuthProvider';
import { useCoupons } from './CouponsProvider';
import { IconClose, IconExternalLink, IconHeart, IconHeartFilled, IconInstagramCamera, IconNavigation, IconPhone, IconShare, IconTicket } from './icons';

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
/* 매장 자세히 보기(네이버 플레이스) — 흰 배경 + 네이버 그린(#03C75A) 테두리, 읽기 좋은 진한 그린 글씨 */
const naverDetailBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#03C75A] bg-white px-3 text-[13.5px] font-semibold text-[#02994A] transition hover:bg-[#E8FBF0] active:scale-[0.98]';
/* 인스타그램 — 인스타그램 그라데이션을 닮은 핑크 테두리·글씨 (instagramUrl 이 있는 매장만 노출) */
const instagramBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#E1306C]/60 bg-white px-3 text-[13.5px] font-semibold text-[#C13584] transition hover:bg-[#FDECF3] active:scale-[0.98]';
/* 쿠폰 받기 — 따뜻한 크림 배경 + 앰버/골드 테두리·글씨 */
const couponBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[#D4A017]/50 bg-[#FFF3D6] px-4 text-[13.5px] font-semibold text-[#7A4E00] transition hover:border-[#D4A017] hover:bg-[#FFE9B8] active:scale-[0.98]';
/* 쿠폰 사용 완료 — 1회용이라 다시 받을 수 없어 잠긴 느낌으로 */
const couponBtnUsed =
  'inline-flex h-11 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-line bg-white/60 px-4 text-[13.5px] font-semibold text-ink/40';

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
    return `tmap://route?goalname=${encodeURIComponent(vendor.name)}&goalx=${vendor.lng}&goaly=${vendor.lat}&reqCoordType=WGS84&resCoordType=WGS84`;
  }
  return `tmap://search?name=${encodeURIComponent(vendor.address || vendor.name)}`;
}

type MobilePlatform = 'ios' | 'android';

const TMAP_STORE_URL: Record<MobilePlatform, string> = {
  ios: 'https://apps.apple.com/kr/app/id431589174',
  android: 'https://play.google.com/store/apps/details?id=com.skt.tmap.ku',
};
const TMAP_STORE_LABEL: Record<MobilePlatform, string> = {
  ios: 'App Store에서 티맵 설치',
  android: 'Google Play에서 티맵 설치',
};
const TMAP_PC_MESSAGE = '티맵은 모바일 앱에서만 열려요. PC에서는 카카오맵을 이용해 주세요.';
const TMAP_FALLBACK_MESSAGE =
  '티맵 앱이 열리지 않았어요. 앱이 설치되어 있는지 확인하거나, 카카오톡 등에서 열었다면 Safari/Chrome으로 열어 주세요.';
const TMAP_FALLBACK_DELAY_MS = 1500;

function detectMobilePlatform(ua: string): MobilePlatform | null {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return null;
}

export default function VendorActions({ vendor, isFavorite, onToggleFavorite, onNotify }: VendorActionsProps) {
  const controlled = typeof onToggleFavorite === 'function';
  const { user, loading: authLoading, signInWithKakao } = useAuth();
  /** Supabase 활성 쿠폰(관리자 페이지에서 등록)을 우선, 없으면 코드 고정 쿠폰 */
  const { getCouponForVendor, loading: couponsLoading } = useCoupons();
  /** 이 매장에 지금 발급 가능한 제휴 쿠폰 (나머지 매장은 null) */
  const vendorCoupon = getCouponForVendor(vendor.id) ?? getVendorCoupon(vendor.id);
  const [internalFav, setInternalFav] = useState(false);
  /** 로그인 사용자가 이 매장의 쿠폰을 받았는지 (usedAt 이 있으면 사용 완료) */
  const [claimedCoupon, setClaimedCoupon] = useState<ClaimedCoupon | null>(null);
  const [feedback, setFeedback] = useState('');
  const [tmapNotice, setTmapNotice] = useState<MobilePlatform | null>(null);
  const tmapWatchCleanupRef = useRef<(() => void) | null>(null);

  const clearTmapWatch = () => {
    tmapWatchCleanupRef.current?.();
    tmapWatchCleanupRef.current = null;
  };

  useEffect(() => clearTmapWatch, []);

  useEffect(() => {
    if (controlled) return;
    // 비로그인 상태에서는 찜 상태를 보여 주거나 저장하지 않습니다.
    setInternalFav(user && !authLoading ? loadFavorites().has(vendor.id) : false);
  }, [controlled, vendor.id, user, authLoading]);

  /* 이 매장의 제휴 쿠폰을 내가 받았는지 — 로그인 사용자가 바뀌거나 쿠폰 상태가 바뀌면 갱신 */
  useEffect(() => {
    const refresh = () => {
      if (!user || !vendorCoupon) {
        setClaimedCoupon(null);
        return;
      }
      setClaimedCoupon(getClaimedCoupon(user.id, vendorCoupon.id));
    };
    refresh();
    if (!vendorCoupon) return;
    window.addEventListener(COUPONS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(COUPONS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [user, vendorCoupon]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), 2400);
    return () => clearTimeout(timer);
  }, [feedback]);

  const notify = (message: string) => {
    if (onNotify) onNotify(message);
    else setFeedback(message);
  };

  const handleTmapClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    clearTmapWatch();
    setTmapNotice(null);

    const platform = detectMobilePlatform(navigator.userAgent || '');
    if (!platform) {
      notify(TMAP_PC_MESSAGE);
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      if (tmapWatchCleanupRef.current === cleanup) tmapWatchCleanupRef.current = null;
    };
    const onVisibilityChange = () => {
      // 앱이 전환되어 페이지가 숨겨지면 앱이 열린 것으로 보고 안내를 띄우지 않습니다.
      if (document.hidden) cleanup();
    };
    const onPageHide = () => cleanup();

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    timer = setTimeout(() => {
      const stillVisible = !document.hidden;
      cleanup();
      if (stillVisible) setTmapNotice(platform);
    }, TMAP_FALLBACK_DELAY_MS);
    tmapWatchCleanupRef.current = cleanup;

    // 인앱 브라우저·iOS Safari 호환성을 위해 location.href로 직접 호출합니다.
    window.location.href = tmapRouteHref;
  };

  const active = user ? (controlled ? Boolean(isFavorite) : internalFav) : false;
  const tel = telHref(vendor.phone);
  const kakaoHref = kakaoMapHref(vendor);
  const tmapRouteHref = tmapHref(vendor);
  const instagramUrl = vendor.instagramUrl?.trim() || null;
  const homepageRaw = vendor.homepageUrl?.trim() || null;
  const homepageUrl = homepageRaw ? (/^https?:\/\//i.test(homepageRaw) ? homepageRaw : `https://${homepageRaw}`) : null;
  const hasDetailRow = Boolean(vendor.naverMapUrl || instagramUrl || homepageUrl);
  const detailLinkCount = [vendor.naverMapUrl, instagramUrl, homepageUrl].filter(Boolean).length;

  const handleFavorite = () => {
    if (authLoading) return;
    // 비로그인: 찜 상태를 토글·저장하지 않고 곧바로 카카오 로그인(회원가입)으로 이동합니다.
    if (!user) {
      void signInWithKakao(currentLoginPath());
      return;
    }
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

  const couponUsed = Boolean(vendorCoupon && claimedCoupon?.usedAt);

  /**
   * 쿠폰 받기 — 제휴 쿠폰이 있는 매장에서만 동작합니다.
   * - 비로그인: 쿠폰 유무와 상관없이 먼저 로그인 여부를 체크해 곧바로 카카오 로그인(회원가입)으로 이동합니다.
   * - 쿠폰 없는 매장: 기존처럼 안내만
   * - 로그인: 즉시 발급(쿠폰당 1장) + 토스트, 이미 쓴 쿠폰은 다시 받을 수 없음
   */
  const handleCoupon = () => {
    if (authLoading) return;
    if (!user) {
      void signInWithKakao(currentLoginPath());
      return;
    }
    if (!vendorCoupon) {
      notify(
        couponsLoading ? '쿠폰 정보를 불러오는 중이에요. 잠시 후 다시 눌러 주세요.' : '현재 제휴 쿠폰이 없는 매장입니다.',
      );
      return;
    }
    const existing = getClaimedCoupon(user.id, vendorCoupon.id);
    if (existing?.usedAt) {
      notify('이미 사용 완료한 쿠폰이에요.');
      return;
    }
    if (existing) {
      setClaimedCoupon(existing);
      return;
    }
    const claimed = claimCoupon(user.id, vendorCoupon.id);
    setClaimedCoupon(claimed);
    notify('쿠폰을 받았어요! 프로필 → 받은 쿠폰에서 확인하세요.');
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

        {/* 2행: 매장 자세히 보기 · 인스타그램 · 홈페이지 — 링크가 2개 이상이면 2열로 자동 전환 */}
        {hasDetailRow && (
          <div className={detailLinkCount > 1 ? 'grid grid-cols-2 gap-2' : undefined}>
            {vendor.naverMapUrl && (
              <a
                href={vendor.naverMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={naverDetailBtn}
                aria-label={`${vendor.name} 매장 자세히 보기 (네이버 플레이스, 새 창)`}
              >
                <IconExternalLink className="h-4 w-4" />
                매장 자세히 보기
              </a>
            )}
            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={instagramBtn}
                aria-label={`${vendor.name} 인스타그램 (새 창)`}
              >
                <IconInstagramCamera className="h-4 w-4" />
                인스타그램
              </a>
            )}
            {homepageUrl && (
              <a
                href={homepageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${naverDetailBtn} ${detailLinkCount === 3 ? 'col-span-2' : ''}`}
                aria-label={`${vendor.name} 홈페이지 (새 창)`}
              >
                <IconExternalLink className="h-4 w-4" />
                홈페이지
              </a>
            )}
          </div>
        )}

        {/* 3행: 쿠폰 받기 — 제휴 쿠폰이 있는 매장은 혜택 한 줄을 함께 보여 줍니다 */}
        {vendorCoupon && (
          <p className="px-1 text-center text-[12px] leading-relaxed text-[#7A4E00]" data-testid="coupon-offer">
            <strong className="font-semibold">{vendorCoupon.title}</strong>
            <br />
            <span className="text-[11.5px] text-ink/55">
              {vendorCoupon.summary ?? `${vendorCoupon.badge} · ${vendorCoupon.maxDiscount}`} · 발급일로부터 3개월
            </span>
          </p>
        )}
        {vendorCoupon && claimedCoupon && !claimedCoupon.usedAt ? (
          <Link
            href="/coupons"
            className={couponBtn}
            data-testid="coupon-button"
            aria-label={`${vendor.name} 받은 쿠폰 보기`}
          >
            <IconTicket className="h-4 w-4" />
            받은 쿠폰 보기
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleCoupon}
            className={couponUsed ? couponBtnUsed : couponBtn}
            data-testid="coupon-button"
            aria-disabled={couponUsed || undefined}
          >
            <IconTicket className="h-4 w-4" />
            {couponUsed ? '쿠폰 사용 완료' : '쿠폰 받기'}
          </button>
        )}

        {/* 4행: 카카오맵 · 티맵 길찾기 */}
        <div className="grid grid-cols-2 gap-2">
          <a href={kakaoHref} target="_blank" rel="noopener noreferrer" className={kakaoBtn} aria-label={`${vendor.name} 카카오맵 길찾기`}>
            <IconNavigation className="h-4 w-4" />
            카카오맵 길찾기
          </a>
          <a href={tmapRouteHref} onClick={handleTmapClick} className={tmapBtn} aria-label={`${vendor.name} 티맵 길찾기`}>
            <IconNavigation className="h-4 w-4" />
            티맵 길찾기
          </a>
        </div>

        {tmapNotice && (
          <div
            role="status"
            data-testid="tmap-fallback"
            className="relative rounded-2xl border border-line-strong bg-paper px-3.5 py-3 pr-9 text-[12.5px] leading-relaxed text-ink shadow-card"
          >
            <p>{TMAP_FALLBACK_MESSAGE}</p>
            <a
              href={TMAP_STORE_URL[tmapNotice]}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex h-9 items-center justify-center rounded-full bg-[#0064FF] px-3.5 text-[12.5px] font-semibold text-white transition hover:bg-[#0052D6] active:scale-[0.98]"
            >
              {TMAP_STORE_LABEL[tmapNotice]}
            </a>
            <button
              type="button"
              onClick={() => setTmapNotice(null)}
              aria-label="티맵 안내 닫기"
              className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full text-ink/50 transition hover:bg-ink/5 hover:text-ink"
            >
              <IconClose className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 5행: 찜하기 · 공유하기 */}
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
