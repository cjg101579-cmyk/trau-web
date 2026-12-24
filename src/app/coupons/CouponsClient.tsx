'use client';

import Link from 'next/link';
import { useState } from 'react';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import { useAuth } from '@/components/AuthProvider';
import { IconArrowLeft, IconTicket } from '@/components/icons';

/** 카카오 공식 말풍선 로고 */
function KakaoBubbleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className ?? 'h-5 w-5'}>
      <path
        fill="#191919"
        d="M12 3.2c-5.1 0-9.2 3.05-9.2 6.8 0 2.38 1.58 4.48 3.97 5.74l-.99 3.45c-.09.32.27.59.55.41l4.13-2.7c.5.08 1.01.12 1.54.12 5.1 0 9.2-3.05 9.2-6.82S17.1 3.2 12 3.2Z"
      />
    </svg>
  );
}

export default function CouponsClient() {
  const { user, loading, error, signInWithKakao } = useAuth();
  const [busy, setBusy] = useState(false);

  const handleKakao = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // 로그인 후 이 쿠폰 페이지로 돌아옵니다.
      await signInWithKakao('/coupons');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#FCEFC5] text-[#3D1C02]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-7 sm:px-6 sm:pt-9">
        <p className="text-[12px] font-semibold tracking-wide text-brass-ink">All That Planner · 올댓플래너</p>
        <div className="mt-1.5 flex items-baseline gap-2">
          <h1 className="font-sans text-[28px] font-bold leading-[1.2] tracking-tight text-[#3D1C02] sm:text-[34px]">
            받은 쿠폰
          </h1>
          {user && !loading ? (
            <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-brass-wash px-2 text-[12px] font-semibold tabular-nums text-brass-ink">
              0
            </span>
          ) : null}
        </div>
        <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-ink/60">
          제휴 매장에서 받은 쿠폰을 이곳에서 한눈에 확인할 수 있어요.
        </p>

        <section className="mt-6 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8" aria-label="받은 쿠폰 목록">
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-8" aria-hidden="true">
              <span className="h-14 w-14 animate-pulse rounded-full bg-brass-wash" />
              <span className="h-4 w-40 animate-pulse rounded-full bg-brass-wash" />
              <span className="h-3 w-56 animate-pulse rounded-full bg-brass-wash/70" />
            </div>
          ) : !user ? (
            <div className="flex flex-col items-center">
              <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#FCEFC5] text-[#7A4E00]">
                <IconTicket className="h-8 w-8" />
              </span>
              <p className="mt-4 text-[16px] font-semibold text-[#3D1C02]">로그인하면 받은 쿠폰을 볼 수 있어요.</p>
              <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-ink/55">
                카카오 계정으로 간편하게 시작하고, 제휴 매장이 준비되면 이곳에서 받은 쿠폰을 확인해 보세요.
              </p>
              <button
                type="button"
                onClick={handleKakao}
                disabled={busy}
                className="mt-5 inline-flex h-12 w-full max-w-[280px] items-center justify-center gap-2 rounded-xl bg-[#FEE500] px-4 text-[15px] font-semibold text-[#191919] transition hover:brightness-95 active:brightness-90 disabled:opacity-70"
              >
                <KakaoBubbleIcon className="h-[19px] w-[19px]" />
                <span>카카오로 시작하기</span>
              </button>
              {error ? (
                <p role="alert" className="mt-3 text-[12.5px] font-medium text-red-700">
                  {error}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#FCEFC5] text-[#7A4E00]">
                <IconTicket className="h-8 w-8" />
              </span>
              <p className="mt-4 text-[16px] font-semibold text-[#3D1C02]">아직 받은 쿠폰이 없어요.</p>
              <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-ink/55">
                제휴 매장이 준비되면 이곳에서 받은 쿠폰을 한눈에 볼 수 있어요.
              </p>
              <Link
                href="/"
                className="mt-5 inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-[#3D1C02] px-5 text-[13.5px] font-semibold text-[#FFFCF0] transition hover:bg-ink-soft active:scale-[0.98]"
              >
                <IconArrowLeft className="h-4 w-4" />
                지도로 돌아가기
              </Link>
            </div>
          )}
        </section>

        {!loading && !user ? (
          <div className="mt-5">
            <Link
              href="/"
              className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line-strong bg-white px-5 text-[13.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink"
            >
              <IconArrowLeft className="h-4 w-4" />
              지도로 돌아가기
            </Link>
          </div>
        ) : null}
      </main>
      <Footer />
    </div>
  );
}
