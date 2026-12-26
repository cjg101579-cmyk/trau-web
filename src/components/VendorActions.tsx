'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import type { VendorCoupon } from '@/config/coupons';
import { claimCoupon, COUPONS_CHANGED_EVENT, getClaimedCoupon, type ClaimedCoupon } from '@/lib/coupons';
import { FAVORITES_CHANGED_EVENT, formatFavoriteCount, loadFavorites, writeFavorite } from '@/lib/favorites';
import { telHref } from '@/lib/format';
import { shareVendor } from '@/lib/share';
import type { Vendor } from '@/lib/types';
import { currentLoginPath, useAuth } from './AuthProvider';
import CouponStackingBadge from './CouponStackingBadge';
import { useCoupons } from './CouponsProvider';
import { useFavoritesStore } from './FavoritesProvider';
import { IconBlogPost, IconCheck, IconClose, IconHeart, IconHeartFilled, IconHome, IconInstagramCamera, IconNaverN, IconNavigation, IconPhone, IconShare, IconTicket } from './icons';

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
/* 네이버 플레이스 — 흰 알약 + 네이버 그린(#03C75A) 테두리·N 아이콘, 진한 그린 글씨 */
const naverDetailBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#03C75A] bg-white px-3 text-[13.5px] font-semibold text-[#029946] transition hover:bg-[#F3FDF7] active:scale-[0.98]';
/* 홈페이지 — 흰 알약 + 따뜻한 브론즈/골드 테두리·글씨 (네이버 플레이스·블로그의 초록과 구분, homepageUrl 이 있는 매장만 노출) */
const homepageBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#C8A464] bg-white px-3 text-[13.5px] font-semibold text-[#6B4F1D] transition hover:bg-[#FAF6EC] active:scale-[0.98]';
/* 인스타그램 — 인스타그램 그라데이션을 닮은 핑크 테두리·글씨 (instagramUrl 이 있는 매장만 노출) */
const instagramBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#E1306C]/60 bg-white px-3 text-[13.5px] font-semibold text-[#C13584] transition hover:bg-[#FDECF3] active:scale-[0.98]';
/* 블로그 — 흰 알약 + 선명한 주황 테두리·글씨 (찜·공유 회색과 구분, blogUrl 이 있는 매장만 노출) */
const blogBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#EA580C]/60 bg-white px-3 text-[13.5px] font-semibold text-[#C2410C] transition hover:bg-[#FFF7ED] active:scale-[0.98]';
/* 쿠폰 받기 — 따뜻한 크림 배경 + 앰버/골드 테두리·글씨 */
const couponBtn =
  'inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-[#D4A017]/50 bg-[#FFF3D6] px-4 text-[13.5px] font-semibold text-[#7A4E00] transition hover:border-[#D4A017] hover:bg-[#FFE9B8] active:scale-[0.98]';
/* 쿠폰 사용 완료 — 1회용이라 다시 받을 수 없어 잠긴 느낌으로 */
const couponBtnUsed =
  'inline-flex h-11 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-line bg-white/60 px-4 text-[13.5px] font-semibold text-ink/40';
/* 쿠폰 목록 시트 안 버튼 — 매장 상세 버튼보다 한 단계 작게 */
const sheetClaimBtn =
  'inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-[#D4A017]/50 bg-[#FFF3D6] px-4 text-[13px] font-semibold text-[#7A4E00] transition hover:border-[#D4A017] hover:bg-[#FFE9B8] active:scale-[0.98]';
const sheetUsedBtn =
  'inline-flex h-10 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-line bg-white/60 px-4 text-[13px] font-semibold text-ink/40';
const sheetGhostBtn =
  'inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[13px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98]';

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
  /** Supabase 활성 쿠폰(관리자 등록)을 우선, 없으면 코드 고정 쿠폰 — 매장마다 여러 장일 수 있습니다 */
  const { getCouponsForVendor } = useCoupons();
  /** 이 매장을 찜한 사람 수 + 찜 토글 시 공개 집계 낙관적 반영·서버 동기화 */
  const { getCount, applyToggle } = useFavoritesStore();
  const favoriteCountText = formatFavoriteCount(getCount(vendor.id));
  const vendorCoupons = getCouponsForVendor(vendor.id);
  const [internalFav, setInternalFav] = useState(false);
  /** 쿠폰 id 별로 내가 받았는지 (usedAt 이 있으면 사용 완료) — 쿠폰마다 따로 관리 */
  const [claimedCoupons, setClaimedCoupons] = useState<Record<string, ClaimedCoupon | null>>({});
  /** 쿠폰이 2장 이상인 매장에서 '쿠폰 받기'를 누르면 여는 쿠폰 목록 시트 */
  const [sheetOpen, setSheetOpen] = useState(false);
  /** 시트 안에서 받기·사용 완료를 눌렀을 때의 안내 */
  const [sheetNotice, setSheetNotice] = useState('');
  const [feedback, setFeedback] = useState('');
  const [tmapNotice, setTmapNotice] = useState<MobilePlatform | null>(null);
  const tmapWatchCleanupRef = useRef<(() => void) | null>(null);
  const sheetCloseRef = useRef<HTMLButtonElement>(null);

  const clearTmapWatch = () => {
    tmapWatchCleanupRef.current?.();
    tmapWatchCleanupRef.current = null;
  };

  useEffect(() => clearTmapWatch, []);

  useEffect(() => {
    if (controlled) return;
    const refresh = () => {
      // 비로그인 상태에서는 찜 상태를 보여 주거나 저장하지 않습니다.
      setInternalFav(user && !authLoading ? loadFavorites().has(vendor.id) : false);
    };
    refresh();
    // 다른 기기 동기화(hydrate)로 내 찜 목록이 바뀌면 버튼 상태도 함께 갱신
    window.addEventListener(FAVORITES_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(FAVORITES_CHANGED_EVENT, refresh);
  }, [controlled, vendor.id, user, authLoading]);

  /* 이 매장의 제휴 쿠폰을 내가 받았는지 — 쿠폰 id 마다 따로, 로그인 사용자·쿠폰 목록이 바뀌면 갱신 */
  useEffect(() => {
    const refresh = () => {
      const next: Record<string, ClaimedCoupon | null> = {};
      if (user) {
        for (const coupon of vendorCoupons) next[coupon.id] = getClaimedCoupon(user.id, coupon.id);
      }
      setClaimedCoupons(next);
    };
    refresh();
    if (vendorCoupons.length === 0) return;
    window.addEventListener(COUPONS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(COUPONS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [user, vendorCoupons]);

  /* 쿠폰 목록 시트: Escape 닫기 · 배경 스크롤 잠금 · 열릴 때 닫기 버튼으로 포커스 */
  useEffect(() => {
    if (!sheetOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sheetCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheetOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sheetOpen]);

  /* 시트 안 안내 문구 자동 닫힘 */
  useEffect(() => {
    if (!sheetNotice) return;
    const timer = setTimeout(() => setSheetNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [sheetNotice]);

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
  const blogRaw = vendor.blogUrl?.trim() || null;
  const blogUrl = blogRaw ? (/^https?:\/\//i.test(blogRaw) ? blogRaw : `https://${blogRaw}`) : null;
  const detailLinkKeys: Array<'naver' | 'instagram' | 'homepage' | 'blog'> = [
    ...(vendor.naverMapUrl ? (['naver'] as const) : []),
    ...(instagramUrl ? (['instagram'] as const) : []),
    ...(homepageUrl ? (['homepage'] as const) : []),
    ...(blogUrl ? (['blog'] as const) : []),
  ];
  const hasDetailRow = detailLinkKeys.length > 0;
  const detailLinkCount = detailLinkKeys.length;
  /** 2열 그리드에서 링크가 홀수면 마지막 버튼을 한 줄 전체로 펼쳐 빈 칸을 남기지 않습니다 */
  const lastDetailLink = detailLinkKeys[detailLinkCount - 1];
  const detailSpan = (key: (typeof detailLinkKeys)[number]) =>
    detailLinkCount > 1 && detailLinkCount % 2 === 1 && key === lastDetailLink ? ' col-span-2' : '';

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
    applyToggle(vendor.id, next);
    notify(next ? '찜한 매장에 담았어요' : '찜한 매장에서 뺐어요');
  };

  const handleShare = async () => {
    const result = await shareVendor(vendor);
    if (result === 'copied') notify('매장 링크를 복사했어요');
    else if (result === 'failed') notify('공유에 실패했어요. 주소를 길게 눌러 복사해 주세요.');
  };

  /**
   * 쿠폰 1장 받기 — 쿠폰 id 기준으로 따로 발급됩니다.
   * - 비로그인: 곧바로 카카오 로그인(회원가입)으로 이동합니다.
   * - 로그인: 즉시 발급(쿠폰당 1장), 이미 쓴 쿠폰은 다시 받을 수 없음
   */
  const claimVendorCoupon = (coupon: VendorCoupon): 'claimed' | 'already' | 'used' | 'busy' | 'redirect' => {
    if (authLoading) return 'busy';
    if (!user) {
      void signInWithKakao(currentLoginPath());
      return 'redirect';
    }
    const existing = getClaimedCoupon(user.id, coupon.id);
    if (existing?.usedAt) return 'used';
    if (existing) {
      setClaimedCoupons((prev) => ({ ...prev, [coupon.id]: existing }));
      return 'already';
    }
    // 발급 당시 매장명·쿠폰명 스냅샷을 함께 저장 — 나중에 쿠폰이 중지·삭제돼도 티켓이 남고,
    // public.coupon_claims 에 올려 /admin 사용 현황(정산)에 잡히게 합니다.
    const claimed = claimCoupon(user.id, coupon.id, {
      vendorId: vendor.id,
      vendorName: vendor.name,
      couponTitle: coupon.title,
      userName: user.nickname,
      userEmail: user.email,
    });
    setClaimedCoupons((prev) => ({ ...prev, [coupon.id]: claimed }));
    return 'claimed';
  };

  /**
   * 상세 화면의 '쿠폰 받기' 버튼.
   * - 쿠폰 1장: 예전처럼 바로 받기(1탭)
   * - 쿠폰 2장 이상: 그 자리에서 받지 않고 쿠폰 목록 시트를 엽니다
   */
  const handleCouponButton = () => {
    if (vendorCoupons.length > 1) {
      setSheetNotice('');
      setSheetOpen(true);
      return;
    }
    const coupon = vendorCoupons[0];
    if (!coupon) return;
    const outcome = claimVendorCoupon(coupon);
    if (outcome === 'claimed') notify('쿠폰을 받았어요! 프로필 → 받은 쿠폰에서 확인하세요.');
    else if (outcome === 'used') notify('이미 사용 완료한 쿠폰이에요.');
  };

  /** 시트 안 쿠폰 1장의 '받기' — 결과를 시트 안 안내 문구로 보여 줍니다 */
  const handleSheetClaim = (coupon: VendorCoupon) => {
    const outcome = claimVendorCoupon(coupon);
    if (outcome === 'claimed') setSheetNotice('쿠폰을 받았어요! 받은 쿠폰은 쿠폰함에서 확인할 수 있어요.');
    else if (outcome === 'used') setSheetNotice('이미 사용 완료한 쿠폰이에요.');
    else if (outcome === 'already') setSheetNotice('이미 받은 쿠폰이에요. 받은 쿠폰은 쿠폰함에서 확인할 수 있어요.');
  };

  /* 쿠폰이 1장일 때: 예전과 똑같이 혜택 한 줄 + 버튼 1개 */
  const singleCoupon = vendorCoupons.length === 1 ? vendorCoupons[0] : null;
  const singleClaimed = singleCoupon ? claimedCoupons[singleCoupon.id] ?? null : null;
  const singleUsed = Boolean(singleClaimed?.usedAt);
  /* 쿠폰이 2장 이상일 때: 목록 시트를 열 버튼 1개 — 받은 수에 따라 문구가 바뀝니다 */
  const multiCoupon = vendorCoupons.length > 1;
  const claimedCount = vendorCoupons.filter((coupon) => Boolean(claimedCoupons[coupon.id])).length;
  const allClaimed = multiCoupon && claimedCount === vendorCoupons.length;
  const allUsed = multiCoupon && vendorCoupons.every((coupon) => Boolean(claimedCoupons[coupon.id]?.usedAt));
  const multiCouponLabel = allUsed
    ? `쿠폰 사용 완료 (${vendorCoupons.length}장)`
    : allClaimed
      ? `쿠폰함 보기 (${vendorCoupons.length}장)`
      : claimedCount > 0
        ? `쿠폰 ${vendorCoupons.length}장 중 ${claimedCount}장 받음`
        : `쿠폰 ${vendorCoupons.length}장 받기`;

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

        {/* 2행: 네이버 플레이스 · 인스타그램 · 홈페이지 · 블로그 — 링크가 2개 이상이면 2열, 홀수면 마지막 버튼은 한 줄 전체 */}
        {hasDetailRow && (
          <div className={detailLinkCount > 1 ? 'grid grid-cols-2 gap-2' : undefined}>
            {vendor.naverMapUrl && (
              <a
                href={vendor.naverMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${naverDetailBtn}${detailSpan('naver')}`}
                aria-label={`${vendor.name} 네이버 플레이스 (새 창)`}
              >
                <IconNaverN className="h-[13px] w-[13px] shrink-0 text-[#03C75A]" />
                네이버 플레이스
              </a>
            )}
            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${instagramBtn}${detailSpan('instagram')}`}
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
                className={`${homepageBtn}${detailSpan('homepage')}`}
                aria-label={`${vendor.name} 홈페이지 (새 창)`}
              >
                <IconHome className="h-4 w-4" />
                홈페이지
              </a>
            )}
            {blogUrl && (
              <a
                href={blogUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`${blogBtn}${detailSpan('blog')}`}
                aria-label={`${vendor.name} 블로그 (새 창)`}
                data-testid="vendor-blog-link"
              >
                <IconBlogPost className="h-4 w-4" />
                블로그
              </a>
            )}
          </div>
        )}

        {/* 3행: 쿠폰 받기 — 1장이면 혜택 한 줄 + 바로 받기, 2장 이상이면 버튼 하나로 쿠폰 목록을 열어 받습니다 */}
        {singleCoupon && (
          <p className="px-1 text-center text-[12px] leading-relaxed text-[#7A4E00]" data-testid="coupon-offer">
            <strong className="font-semibold">{singleCoupon.title}</strong>
            <br />
            <span className="text-[11.5px] text-ink/55">
              {singleCoupon.summary ?? `${singleCoupon.badge} · ${singleCoupon.maxDiscount}`} · 발급일로부터 3개월
            </span>
            <span className="mt-1 flex justify-center">
              <CouponStackingBadge allowStacking={singleCoupon.allowStacking} testId="coupon-offer-stacking-badge" />
            </span>
          </p>
        )}
        {singleCoupon && singleClaimed && !singleUsed ? (
          <Link
            href="/coupons"
            className={couponBtn}
            data-testid="coupon-button"
            data-coupon-count="1"
            aria-label={`${vendor.name} 받은 쿠폰 보기`}
          >
            <IconTicket className="h-4 w-4" />
            받은 쿠폰 보기
          </Link>
        ) : singleCoupon ? (
          <button
            type="button"
            onClick={handleCouponButton}
            className={singleUsed ? couponBtnUsed : couponBtn}
            data-testid="coupon-button"
            data-coupon-count="1"
            aria-disabled={singleUsed || undefined}
          >
            <IconTicket className="h-4 w-4" />
            {singleUsed ? '쿠폰 사용 완료' : '쿠폰 받기'}
          </button>
        ) : null}
        {multiCoupon &&
          (allClaimed ? (
            <Link
              href="/coupons"
              className={allUsed ? couponBtnUsed : couponBtn}
              data-testid="coupon-button"
              data-coupon-count={vendorCoupons.length}
              aria-label={`${vendor.name} 쿠폰함 보기 (${vendorCoupons.length}장)`}
            >
              <IconTicket className="h-4 w-4" />
              {multiCouponLabel}
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleCouponButton}
              className={couponBtn}
              data-testid="coupon-button"
              data-coupon-count={vendorCoupons.length}
              aria-haspopup="dialog"
              aria-expanded={sheetOpen}
            >
              <IconTicket className="h-4 w-4" />
              {multiCouponLabel}
            </button>
          ))}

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
            data-testid="favorite-button"
            aria-pressed={active}
            aria-label={favoriteCountText ? `${active ? '찜 해제' : '찜하기'} (찜 ${favoriteCountText}명)` : active ? '찜 해제' : '찜하기'}
            onClick={handleFavorite}
            className={`${ghostBtn} min-w-0 whitespace-nowrap ${active ? 'border-brass/50 bg-brass-wash text-brass-ink' : ''}`}
          >
            {active ? <IconHeartFilled className="h-4 w-4 shrink-0 text-brass" /> : <IconHeart className="h-4 w-4 shrink-0" />}
            {active ? '찜한 매장' : '찜하기'}
            {favoriteCountText && (
              <span data-testid="favorite-count" className="tabular-nums opacity-80">
                · {favoriteCountText}
              </span>
            )}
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

      {/* 쿠폰이 2장 이상인 매장의 쿠폰 목록 시트 — 모바일은 아래에서 올라오는 시트, 데스크톱은 가운데 대화상자 */}
      {sheetOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/25 backdrop-blur-[2px] sm:items-center sm:px-5"
              data-testid="coupon-sheet-backdrop"
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) setSheetOpen(false);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="coupon-sheet-title"
                aria-describedby="coupon-sheet-desc"
                data-testid="coupon-sheet"
                className="animate-fade-in flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-[28px] border border-line bg-paper shadow-lift sm:max-w-[460px] sm:rounded-[28px]"
              >
                {/* 헤더: 매장명·쿠폰 장수·받은 수 */}
                <div className="flex items-start justify-between gap-3 border-b border-line bg-[#FFF3D6] px-5 py-4">
                  <div className="min-w-0">
                    <p className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-[#7A4E00]">
                      <IconTicket className="h-3.5 w-3.5" />
                      제휴 쿠폰
                    </p>
                    <h2
                      id="coupon-sheet-title"
                      data-testid="coupon-sheet-title"
                      className="mt-1 break-words font-serif text-[19px] font-bold leading-snug text-[#3D1C02]"
                    >
                      {vendor.name} 쿠폰 {vendorCoupons.length}장
                    </h2>
                    <p id="coupon-sheet-desc" className="mt-1 text-[12px] leading-relaxed text-ink/60">
                      원하는 쿠폰을 골라 받아 보세요.{' '}
                      <span
                        data-testid="coupon-sheet-progress"
                        className="font-semibold tabular-nums text-brass-ink"
                      >
                        {claimedCount}/{vendorCoupons.length}장 받음
                      </span>
                    </p>
                  </div>
                  <button
                    ref={sheetCloseRef}
                    type="button"
                    onClick={() => setSheetOpen(false)}
                    data-testid="coupon-sheet-close"
                    aria-label="닫기"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink/60 transition hover:bg-ink/5 hover:text-ink"
                  >
                    <IconClose className="h-[18px] w-[18px]" />
                  </button>
                </div>

                {/* 쿠폰 목록 — 3장 이상이면 이 영역만 스크롤됩니다 */}
                <ul
                  className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-4"
                  aria-label={`${vendor.name} 제휴 쿠폰 목록`}
                >
                  {vendorCoupons.map((coupon) => {
                    const claimedCoupon = claimedCoupons[coupon.id] ?? null;
                    const used = Boolean(claimedCoupon?.usedAt);
                    return (
                      <li key={coupon.id} data-testid="coupon-sheet-item" data-coupon-id={coupon.id}>
                        <div
                          className={`rounded-2xl border p-4 ${
                            used ? 'border-line bg-white/50' : 'border-[#D4A017]/45 bg-white/85'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11.5px] font-bold ${
                                used ? 'bg-ink/10 text-ink/45' : 'bg-[#D4A017] text-white'
                              }`}
                            >
                              {coupon.badge}
                            </span>
                            <CouponStackingBadge allowStacking={coupon.allowStacking} testId="coupon-sheet-stacking-badge" />
                          </div>
                          <p
                            className={`mt-2 break-words text-[14.5px] font-bold leading-snug ${
                              used ? 'text-ink/55' : 'text-ink'
                            }`}
                          >
                            {coupon.title}
                          </p>
                          <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-relaxed">
                            <dt className="text-ink/45">혜택</dt>
                            <dd className={`font-semibold ${used ? 'text-ink/50' : 'text-[#7A4E00]'}`}>
                              {coupon.summary ?? coupon.maxDiscount}
                            </dd>
                            <dt className="text-ink/45">최소 이용 금액</dt>
                            <dd className="text-ink/75">{coupon.minPurchase}</dd>
                            <dt className="text-ink/45">조건</dt>
                            <dd className="min-w-0 break-words text-ink/75">{coupon.condition}</dd>
                            <dt className="text-ink/45">유효기간</dt>
                            <dd className="text-ink/75">발급일로부터 3개월</dd>
                          </dl>
                          <div className="mt-3">
                            {claimedCoupon && !used ? (
                              <Link
                                href="/coupons"
                                onClick={() => setSheetOpen(false)}
                                className={sheetClaimBtn}
                                data-testid="coupon-sheet-claim"
                                data-coupon-id={coupon.id}
                                data-state="claimed"
                                aria-label={`${vendor.name} ${coupon.title} 받은 쿠폰함에서 보기`}
                              >
                                <IconCheck className="h-4 w-4" />
                                받음 · 쿠폰함
                              </Link>
                            ) : used ? (
                              <button
                                type="button"
                                disabled
                                className={sheetUsedBtn}
                                data-testid="coupon-sheet-claim"
                                data-coupon-id={coupon.id}
                                data-state="used"
                              >
                                <IconCheck className="h-4 w-4" />
                                사용 완료
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSheetClaim(coupon)}
                                className={sheetClaimBtn}
                                data-testid="coupon-sheet-claim"
                                data-coupon-id={coupon.id}
                                data-state="claimable"
                              >
                                <IconTicket className="h-4 w-4" />
                                받기
                              </button>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* 시트 안 안내 + 닫기 */}
                <div className="border-t border-line px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  {sheetNotice ? (
                    <p
                      role="status"
                      aria-live="polite"
                      data-testid="coupon-sheet-notice"
                      className="mb-2.5 rounded-xl bg-brass-wash/70 px-3 py-2 text-center text-[12px] font-medium leading-relaxed text-brass-ink"
                    >
                      {sheetNotice}
                    </p>
                  ) : null}
                  <button type="button" onClick={() => setSheetOpen(false)} className={sheetGhostBtn}>
                    닫기
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
