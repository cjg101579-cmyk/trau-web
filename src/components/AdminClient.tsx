'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import BackButton from '@/components/BackButton';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import { useAuth } from '@/components/AuthProvider';
import { KakaoBubbleIcon } from '@/components/AuthButton';
import AdminCouponsPanel from '@/components/AdminCouponsClient';
import AdminMembersPanel from '@/components/AdminMembersClient';
import AdminReviewsPanel from '@/components/AdminReviewsClient';
import AdminUsagePanel from '@/components/AdminUsageClient';
import AdminVendorsPanel from '@/components/AdminVendorsPanel';
import type { AdminVendorOption } from '@/components/AdminVendorSearchInput';
import { IconArrowLeft, IconList, IconShield, IconStar, IconTicket, IconUsers } from '@/components/icons';
import { isAdminEmail } from '@/lib/admin';
import { replaceUrlSilently } from '@/lib/nav';

interface AdminClientProps {
  vendors: AdminVendorOption[];
}

type AdminTab = 'coupons' | 'vendors' | 'usage' | 'members' | 'reviews';

const TABS: { id: AdminTab; label: string }[] = [
  { id: 'coupons', label: '쿠폰 관리' },
  { id: 'vendors', label: '업체 관리' },
  { id: 'usage', label: '사용 현황' },
  { id: 'members', label: '회원' },
  { id: 'reviews', label: '리뷰' },
];

function tabIcon(id: AdminTab) {
  if (id === 'coupons') return <IconTicket className="hidden h-4 w-4 shrink-0 sm:block" />;
  if (id === 'vendors') return <IconShield className="hidden h-4 w-4 shrink-0 sm:block" />;
  if (id === 'usage') return <IconList className="hidden h-4 w-4 shrink-0 sm:block" />;
  if (id === 'reviews') return <IconStar className="hidden h-4 w-4 shrink-0 sm:block" />;
  return <IconUsers className="hidden h-4 w-4 shrink-0 sm:block" />;
}

/**
 * /admin 관리자 페이지 — 상단 `쿠폰 관리` | `업체 관리` | `사용 현황` | `회원` | `리뷰` 5탭.
 * - 비로그인: 카카오 로그인 안내 카드
 * - 관리자 이메일(cjg1015@nate.com)이 아닌 계정: 접근 권한 없음 안내
 * - 관리자: 탭별 관리 화면 (실제 쓰기 권한은 Supabase RLS 가 같은 이메일로만 허용)
 * - `사용 현황`: 고객이 받은 쿠폰·사용 완료 기록(public.coupon_claims) → 매장별 정산·CSV
 * - `회원`: 가입 회원 목록(public.get_admin_users() RPC, 서버에서도 관리자 이메일 재확인) → 검색·CSV
 * - `리뷰`: 방문 인증 리뷰(public.vendor_reviews) 숨김/공개·삭제
 */
export default function AdminClient({ vendors }: AdminClientProps) {
  const { user, loading: authLoading, error: authError, signInWithKakao, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<AdminTab>('coupons');

  /* ?tab=vendors · ?tab=usage · ?tab=members · ?tab=reviews 로 바로 열 수 있게 (탭을 바꾸면 주소창도 조용히 맞춰 둡니다) */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('tab');
    if (requested === 'vendors' || requested === 'usage' || requested === 'members' || requested === 'reviews') setTab(requested);
  }, []);

  const changeTab = (next: AdminTab) => {
    setTab(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (next === 'coupons') url.searchParams.delete('tab');
      else url.searchParams.set('tab', next);
      replaceUrlSilently(`${url.pathname}${url.search ? url.search : ''}${url.hash}`);
    }
  };

  const handleKakao = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await signInWithKakao('/admin');
    } finally {
      setBusy(false);
    }
  };

  const isAdmin = Boolean(user) && isAdminEmail(user?.email);

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 scroll-mt-20 px-4 pb-16 pt-5 sm:px-6 sm:pt-6">
        <BackButton fallbackHref="/" className="mb-4" />

        <header>
          <p className="text-[12px] font-semibold tracking-wide text-brass-ink">All That Planner · 올 댓 플래너</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-[28px] font-bold leading-[1.2] tracking-tight text-[#3D1C02] sm:text-[34px]">
              관리자 페이지
            </h1>
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-brass-wash px-2.5 text-[11.5px] font-bold text-brass-ink">
              <IconShield className="h-3.5 w-3.5" aria-hidden="true" />
              관리자
            </span>
          </div>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink/60">
            쿠폰 등록·수정, 업체 정보 수정·숨김·신규 등록, 고객의 쿠폰 발급·사용 현황 확인과 정산용 CSV 내려받기, 방문 인증
            리뷰 숨김·삭제를 이곳에서 바로 할 수 있어요. 바꾸면 지도·목록·검색·상세에 즉시 반영돼요.
          </p>
        </header>

        {authLoading ? (
          <div className="mt-8 flex flex-col items-center gap-3 py-16" aria-hidden="true">
            <span className="h-14 w-14 animate-pulse rounded-full bg-brass-wash" />
            <span className="h-4 w-40 animate-pulse rounded-full bg-brass-wash" />
          </div>
        ) : !user ? (
          <SignInCard busy={busy} error={authError} onKakao={handleKakao} />
        ) : !isAdmin ? (
          <DeniedCard
            email={user.email}
            nickname={user.nickname}
            onSignOut={async () => {
              await signOut();
            }}
          />
        ) : (
          <>
            {/* 탭: 쿠폰 관리 | 업체 관리 | 사용 현황 | 회원 | 리뷰 (모바일 390px 에서도 5칸 한 줄) */}
            <div
              role="tablist"
              aria-label="관리자 메뉴"
              className="mt-6 grid grid-cols-5 gap-1 rounded-full border border-line bg-white/80 p-1 sm:max-w-[760px]"
            >
              {TABS.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`admin-tab-${item.id}`}
                    aria-selected={active}
                    aria-controls={`admin-panel-${item.id}`}
                    data-testid={`admin-tab-${item.id}`}
                    onClick={() => changeTab(item.id)}
                    className={`inline-flex h-11 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-0.5 text-[11.5px] font-semibold transition sm:px-3 sm:text-[14px] ${
                      active ? 'bg-ink text-ivory shadow-card' : 'text-ink/60 hover:text-ink'
                    }`}
                  >
                    {tabIcon(item.id)}
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              id={`admin-panel-${tab}`}
              aria-labelledby={`admin-tab-${tab}`}
              className="mt-5"
            >
              {tab === 'coupons' ? (
                <AdminCouponsPanel vendors={vendors} email={user.email ?? ''} />
              ) : tab === 'vendors' ? (
                <AdminVendorsPanel vendors={vendors} email={user.email ?? ''} />
              ) : tab === 'usage' ? (
                <AdminUsagePanel email={user.email ?? ''} />
              ) : tab === 'members' ? (
                <AdminMembersPanel email={user.email ?? ''} />
              ) : (
                <AdminReviewsPanel email={user.email ?? ''} vendors={vendors} />
              )}
            </div>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}

/* ───────────────────────── 비로그인: 카카오 로그인 카드 ───────────────────────── */

function SignInCard({ busy, error, onKakao }: { busy: boolean; error: string | null; onKakao: () => void }) {
  return (
    <section
      data-testid="admin-login-card"
      className="mx-auto mt-8 w-full max-w-[420px] rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
      aria-label="관리자 로그인"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-mark.png" alt="" width={64} height={64} className="mx-auto h-14 w-14" />
      <p className="mt-2 font-serif text-[18px] font-bold leading-tight tracking-tight text-ink">All That Planner</p>
      <p className="mt-0.5 text-[12px] font-medium text-ink/50">올 댓 플래너</p>
      <h2 className="mt-5 text-[19px] font-bold leading-snug text-[#3D1C02]">관리자 계정으로 로그인해 주세요</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink/60">
        쿠폰 관리·업체 관리는 관리자로 허용된 카카오 계정만
        <br className="hidden sm:block" /> 사용할 수 있어요.
      </p>
      <button
        type="button"
        data-testid="admin-login-button"
        onClick={onKakao}
        disabled={busy}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FEE500] px-4 text-[15px] font-semibold text-[#191919] transition hover:brightness-95 active:brightness-90 disabled:opacity-70"
      >
        <KakaoBubbleIcon className="h-[19px] w-[19px]" />
        <span>카카오로 로그인하기</span>
      </button>
      {error ? (
        <p role="alert" className="mt-3 text-[12.5px] font-medium text-red-700">
          {error}
        </p>
      ) : null}
      <Link
        href="/"
        className="mt-4 inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-5 text-[13.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink"
      >
        <IconArrowLeft className="h-4 w-4" />
        지도로 돌아가기
      </Link>
    </section>
  );
}

/* ───────────────────────── 다른 계정: 접근 권한 없음 ───────────────────────── */

function DeniedCard({
  email,
  nickname,
  onSignOut,
}: {
  email: string | null;
  nickname: string;
  onSignOut: () => Promise<void>;
}) {
  const [signingOut, setSigningOut] = useState(false);
  return (
    <section
      data-testid="admin-denied-card"
      className="mx-auto mt-8 w-full max-w-[420px] rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
      aria-label="접근 권한 없음"
    >
      <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
        <IconShield className="h-7 w-7" />
      </span>
      <h2 className="mt-4 text-[19px] font-bold leading-snug text-[#3D1C02]">접근 권한이 없습니다</h2>
      <p className="mt-2 text-[13px] leading-relaxed text-ink/60">
        지금 로그인한 계정은 관리자로 허용되지 않았어요.
        <br />
        허용된 관리자 계정으로 다시 로그인해 주세요.
      </p>
      <p className="mt-3 break-all rounded-2xl border border-line bg-ivory/50 px-3 py-2.5 text-[12.5px] text-ink/70">
        현재 계정: <span className="font-semibold text-ink">{email || `${nickname} (이메일 없음)`}</span>
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Link
          href="/"
          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink"
        >
          <IconArrowLeft className="h-4 w-4" />
          처음으로
        </Link>
        <button
          type="button"
          data-testid="admin-denied-signout"
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true);
            try {
              await onSignOut();
            } finally {
              setSigningOut(false);
            }
          }}
          className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-4 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98] disabled:opacity-60"
        >
          로그아웃
        </button>
      </div>
    </section>
  );
}
