'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { FAVORITES_CHANGED_EVENT, loadFavorites } from '@/lib/favorites';
import { COUPONS_CHANGED_EVENT, countClaimedCoupons } from '@/lib/coupons';
import { isAdminEmail } from '@/lib/admin';
import { replaceUrlSilently } from '@/lib/nav';
import { currentLoginPath, useAuth } from './AuthProvider';
import { useCoupons } from './CouponsProvider';
import { IconHeart, IconShield, IconTicket } from './icons';

/** 카카오 공식 말풍선 로고 */
export function KakaoBubbleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className ?? 'h-5 w-5'}>
      <path
        fill="#191919"
        d="M12 3.2c-5.1 0-9.2 3.05-9.2 6.8 0 2.38 1.58 4.48 3.97 5.74l-.99 3.45c-.09.32.27.59.55.41l4.13-2.7c.5.08 1.01.12 1.54.12 5.1 0 9.2-3.05 9.2-6.82S17.1 3.2 12 3.2Z"
      />
    </svg>
  );
}

function shortNickname(nickname: string): string {
  const trimmed = nickname.trim();
  if (!trimmed) return '회원';
  return trimmed.length > 8 ? `${trimmed.slice(0, 7)}…` : trimmed;
}

interface AuthButtonProps {
  /** 로그인 안내 문구에서 사이트 이름으로 사용 */
  siteName?: string;
}

/**
 * 헤더 오른쪽 로그인/프로필 버튼.
 * - 비로그인: `로그인` 버튼 → 크림색(#FFFCF0) 카카오 로그인 모달
 * - 로그인: 원형 프로필(또는 닉네임 첫 글자 배지) + 짧은 닉네임 → 클릭 시 `로그아웃` 메뉴
 */
export default function AuthButton({ siteName = 'All That Planner' }: AuthButtonProps) {
  const { user, loading, error, signInWithKakao, signOut } = useAuth();
  const { getCouponDefinition } = useCoupons();
  const router = useRouter();
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 찜한 업체 수(localStorage 기준) — 메뉴를 열 때마다 새로 읽습니다 */
  const [favCount, setFavCount] = useState(0);
  /** 받은 쿠폰 수(localStorage 기준) — 메뉴를 열 때마다 · 쿠폰이 바뀔 때 갱신합니다 */
  const [couponCount, setCouponCount] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const closeAll = useCallback(() => {
    setLoginOpen(false);
    setMenuOpen(false);
  }, []);

  // 바깥 클릭 · Escape 로 닫기
  useEffect(() => {
    if (!loginOpen && !menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (rootRef.current && target && rootRef.current.contains(target)) return;
      if (modalRef.current && target && modalRef.current.contains(target)) return;
      closeAll();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const wasMenu = menuOpen;
        closeAll();
        if (wasMenu) menuButtonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [loginOpen, menuOpen, closeAll]);

  // 모달 열림: 포커스 이동 · 배경 스크롤 잠금
  useEffect(() => {
    if (!loginOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [loginOpen]);

  useEffect(() => {
    if (user) setLoginOpen(false);
  }, [user]);

  // 찜 개수 배지: 메뉴가 열릴 때 · 찜 목록이 바뀔 때 · 다른 탭에서 바뀔 때 갱신
  useEffect(() => {
    const refresh = () => setFavCount(user ? loadFavorites().size : 0);
    refresh();
    if (!menuOpen) return;
    refresh();
    window.addEventListener(FAVORITES_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(FAVORITES_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [menuOpen, user]);

  // 받은 쿠폰 개수 배지: 메뉴가 열릴 때 · 쿠폰을 받거나 사용 완료할 때 · 다른 탭에서 바뀔 때 · 쿠폰 정의가 바뀔 때 갱신
  useEffect(() => {
    const refresh = () => setCouponCount(user ? countClaimedCoupons(user.id, getCouponDefinition) : 0);
    refresh();
    if (!menuOpen) return;
    refresh();
    window.addEventListener(COUPONS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(COUPONS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [menuOpen, user, getCouponDefinition]);

  const handleKakao = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // 로그인 후 지금 보던 화면으로 그대로 돌아옵니다.
      await signInWithKakao(currentLoginPath());
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
  };

  /** 찜한 업체 — 홈이면 바로 찜 필터를 켜고, 다른 페이지면 /?saved=1 로 이동 */
  const handleOpenFavorites = () => {
    setMenuOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname === '/') {
      replaceUrlSilently('/?saved=1');
      window.dispatchEvent(new Event('trau:open-favorites'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      router.push('/?saved=1');
    }
  };

  /** 받은 쿠폰 — /coupons 로 이동 */
  const handleOpenCoupons = () => {
    setMenuOpen(false);
    router.push('/coupons');
  };

  /** 쿠폰 관리 (관리자) — /admin 으로 이동. 관리자 이메일일 때만 메뉴에 보입니다 */
  const handleOpenAdmin = () => {
    setMenuOpen(false);
    router.push('/admin');
  };
  const isAdmin = isAdminEmail(user?.email);

  if (loading) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex h-9 w-[52px] items-center justify-center rounded-full border border-line bg-white/60 sm:h-10"
      />
    );
  }

  if (!user) {
    return (
      <div ref={rootRef} className="relative flex shrink-0 items-center">
        <button
          type="button"
          onClick={() => setLoginOpen((open) => !open)}
          aria-haspopup="dialog"
          aria-expanded={loginOpen}
          className="inline-flex h-9 items-center whitespace-nowrap rounded-full border border-line-strong bg-white/80 px-2.5 text-[12.5px] font-medium text-ink/85 transition hover:border-brass/50 hover:text-ink sm:h-10 sm:px-3.5 sm:text-[13px]"
        >
          로그인
        </button>

        {loginOpen && typeof document !== 'undefined'
          ? createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/25 px-5 backdrop-blur-[2px]"
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) setLoginOpen(false);
            }}
          >
            <div
              ref={modalRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="auth-modal-title"
              className="relative w-full max-w-[336px] rounded-3xl border border-line bg-paper p-6 pt-7 text-center shadow-lift animate-fade-in"
            >
              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => setLoginOpen(false)}
                aria-label="로그인 창 닫기"
                className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full text-ink/50 transition hover:bg-ink/5 hover:text-ink"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="h-4 w-4" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-mark.png" alt="" width={56} height={56} className="mx-auto h-12 w-12" />
              <h2 id="auth-modal-title" className="mt-2 font-serif text-[19px] font-bold leading-tight tracking-tight text-ink">
                {siteName}
              </h2>
              <p className="mt-1 text-[12px] font-medium text-ink/50">올 댓 플래너</p>
              <p className="mt-3 text-[13.5px] leading-relaxed text-ink/70">
                카카오 계정으로 간편하게
                <br />
                시작해 보세요.
              </p>

              <button
                type="button"
                onClick={handleKakao}
                disabled={busy}
                className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FEE500] px-4 text-[15px] font-semibold text-[#191919] transition hover:brightness-95 active:brightness-90 disabled:opacity-70"
              >
                <KakaoBubbleIcon className="h-[19px] w-[19px]" />
                <span>카카오로 시작하기</span>
              </button>

              {error ? (
                <p role="alert" className="mt-3 text-[12.5px] font-medium text-red-700">
                  {error}
                </p>
              ) : null}

              <p className="mt-3 text-[11.5px] leading-relaxed text-ink/45">
                닉네임과 프로필 사진만 받아요.
                <br />
                비밀번호는 올 댓 플래너에 저장되지 않습니다.
              </p>
            </div>
          </div>,
          document.body,
        )
          : null}
      </div>
    );
  }

  const initial = Array.from(user.nickname.trim())[0] ?? '회';
  const displayName = shortNickname(user.nickname);

  return (
    <div ref={rootRef} className="relative flex shrink-0 items-center">
      <button
        ref={menuButtonRef}
        type="button"
        onClick={() => setMenuOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`내 프로필 — ${user.nickname}`}
        className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-line-strong bg-white/80 py-1 pl-1 pr-1.5 text-[12.5px] font-medium text-ink/85 transition hover:border-brass/50 hover:text-ink sm:h-10 sm:gap-2 sm:pr-3 sm:text-[13px]"
      >
        {user.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.avatarUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="h-7 w-7 shrink-0 rounded-full border border-line object-cover sm:h-8 sm:w-8"
          />
        ) : (
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brass/25 text-[12.5px] font-semibold text-ink sm:h-8 sm:w-8"
          >
            {initial}
          </span>
        )}
        <span className="max-w-[76px] truncate text-ink/85 sm:max-w-[140px]">{displayName}</span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 text-ink/50 transition ${menuOpen ? 'rotate-180' : ''}`}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {menuOpen ? (
        <div
          role="menu"
          aria-label="내 프로필 메뉴"
          className="absolute right-0 top-full z-50 mt-2 w-[208px] rounded-2xl border border-line bg-paper p-1.5 shadow-lift animate-fade-in"
        >
          <div className="px-3 py-2">
            <p className="truncate text-[13.5px] font-semibold text-ink">{user.nickname}</p>
            <p className="mt-0.5 text-[11.5px] text-ink/45">카카오 계정으로 로그인됨</p>
          </div>
          <div className="my-1 h-px bg-line" aria-hidden="true" />
          <button
            type="button"
            role="menuitem"
            onClick={handleOpenFavorites}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-ink/85 transition hover:bg-ink/5 hover:text-ink"
          >
            <span className="inline-flex items-center gap-2">
              <IconHeart className="h-4 w-4 text-brass-ink" />
              찜한 업체
            </span>
            <span
              aria-label={`${favCount}곳`}
              className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brass-wash px-1.5 text-[11.5px] font-semibold tabular-nums text-brass-ink"
            >
              {favCount}
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={handleOpenCoupons}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-ink/85 transition hover:bg-ink/5 hover:text-ink"
          >
            <span className="inline-flex items-center gap-2">
              <IconTicket className="h-4 w-4 text-brass-ink" />
              받은 쿠폰
            </span>
            <span
              aria-label={`${couponCount}장`}
              className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-brass-wash px-1.5 text-[11.5px] font-semibold tabular-nums text-brass-ink"
            >
              {couponCount}
            </span>
          </button>
          {isAdmin ? (
            <button
              type="button"
              role="menuitem"
              data-testid="admin-menu-item"
              onClick={handleOpenAdmin}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium text-ink/85 transition hover:bg-ink/5 hover:text-ink"
            >
              <IconShield className="h-4 w-4 text-brass-ink" />
              관리자 페이지
            </button>
          ) : null}
          <div className="my-1 h-px bg-line" aria-hidden="true" />
          <button
            type="button"
            role="menuitem"
            onClick={handleSignOut}
            className="flex w-full items-center justify-center rounded-xl px-3 py-2.5 text-[13px] font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink"
          >
            로그아웃
          </button>
        </div>
      ) : null}
    </div>
  );
}
