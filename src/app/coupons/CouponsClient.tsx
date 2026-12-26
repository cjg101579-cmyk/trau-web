'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import BackButton from '@/components/BackButton';
import CouponStackingBadge from '@/components/CouponStackingBadge';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import { useAuth } from '@/components/AuthProvider';
import { useCoupons } from '@/components/CouponsProvider';
import { IconArrowLeft, IconCheck, IconTicket } from '@/components/icons';
import {
  COUPONS_CHANGED_EVENT,
  ensureCouponCodes,
  getClaimedCouponViews,
  hideCoupon,
  redeemCoupon,
  type ClaimedCouponView,
} from '@/lib/coupons';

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

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO 시각 → 2026.12.24 (기기 로컬 기준) */
function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

/** ISO 시각 → 2026.12.24 22:40 (기기 로컬 기준) */
function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${formatDate(iso)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** 2026-12-24 / 2027.03.24 같은 표기용 — ISO 는 formatDate 로 처리 */
function formatExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

export default function CouponsClient() {
  const { user, loading, error, signInWithKakao } = useAuth();
  /** 쿠폰 id → 정의: Supabase 활성 쿠폰(관리자 등록) → 코드 고정 쿠폰 */
  const { getCouponDefinition, loading: couponsLoading } = useCoupons();
  const [busy, setBusy] = useState(false);
  /** 로그인 사용자가 받은 쿠폰(쿠폰 정의와 합친 화면용 모델) */
  const [claimed, setClaimed] = useState<ClaimedCouponView[]>([]);
  /** 어느 사용자 기준으로 claimed 를 읽었는지 — 로그인 직후 빈 목록이 한 번 깜빡이지 않게 */
  const [syncedUserId, setSyncedUserId] = useState<string | null | undefined>(undefined);
  /** '사용 완료 처리' 확인 모달을 열어 둔 쿠폰 */
  const [pendingRedeem, setPendingRedeem] = useState<ClaimedCouponView | null>(null);
  /** '목록에서 숨기기' 1단계 인라인 확인을 열어 둔 쿠폰 id */
  const [pendingHide, setPendingHide] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  const refresh = useCallback(() => {
    // 예전에 받은 쿠폰에도 매장에서 보여 줄 쿠폰 코드(ATP-XXXXXX)를 빠짐없이 채웁니다
    if (user) ensureCouponCodes(user.id);
    setClaimed(user ? getClaimedCouponViews(user.id, new Date(), getCouponDefinition) : []);
    setSyncedUserId(user ? user.id : null);
  }, [user, getCouponDefinition]);

  // 받은 쿠폰 불러오기 + 쿠폰 상태가 바뀌면(다른 탭 포함) 바로 갱신
  useEffect(() => {
    refresh();
    if (!user) return;
    window.addEventListener(COUPONS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(COUPONS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [user, refresh]);

  // '사용 완료 처리했어요.' 안내 자동 닫힘
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  // 확인 모달: 첫 포커스(취소) · Escape 닫기 · 배경 스크롤 잠금
  useEffect(() => {
    if (!pendingRedeem) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingRedeem(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingRedeem]);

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

  /** 확인 모달의 [사용 완료] — usedAt 을 기록하고 1회용으로 잠급니다. 기간 만료 쿠폰은 잠그지 않습니다. */
  const handleConfirmRedeem = () => {
    if (!user || !pendingRedeem) return;
    if (pendingRedeem.expired) {
      setPendingRedeem(null);
      setNotice('유효기간이 지난 쿠폰이에요.');
      return;
    }
    const result = redeemCoupon(user.id, pendingRedeem.couponId);
    setPendingRedeem(null);
    refresh();
    if (result?.usedAt) setNotice('쿠폰을 사용 완료 처리했어요.');
  };

  /** 인라인 확인 후 '목록에서 숨기기' — 행은 그대로 두고 hiddenAt 만 남깁니다 (삭제 요청 없음) */
  const handleConfirmHide = (couponId: string) => {
    if (!user) return;
    const result = hideCoupon(user.id, couponId);
    setPendingHide(null);
    refresh();
    if (result?.hiddenAt) setNotice('받은 쿠폰 목록에서 숨겼어요.');
  };

  const listReady = !loading && !couponsLoading && !(user && syncedUserId !== user.id);
  const hasCoupons = Boolean(user) && claimed.length > 0;

  return (
    <div className="flex min-h-dvh flex-col bg-[#FCEFC5] text-[#3D1C02]">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 scroll-mt-20 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
        <BackButton fallbackHref="/" className="mb-4" />
        <p className="text-[12px] font-semibold tracking-wide text-brass-ink">All That Planner · 올 댓 플래너</p>
        <div className="mt-1.5 flex items-baseline gap-2">
          <h1 className="font-sans text-[28px] font-bold leading-[1.2] tracking-tight text-[#3D1C02] sm:text-[34px]">
            받은 쿠폰
          </h1>
          {user && listReady ? (
            <span
              data-testid="coupon-count-badge"
              className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-brass-wash px-2 text-[12px] font-semibold tabular-nums text-brass-ink"
            >
              {claimed.length}
            </span>
          ) : null}
        </div>
        <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-ink/60">
          제휴 매장에서 받은 쿠폰을 이곳에서 한눈에 확인할 수 있어요.
          <br className="sm:hidden" /> 매장을 방문하면 <strong className="font-semibold text-ink/75">쿠폰 코드</strong>를 보여 주세요.
        </p>

        {hasCoupons ? (
          <section className="mt-6" aria-label="받은 쿠폰 목록">
            <ul className="space-y-4">
              {claimed.map((item) => {
                const { coupon } = item;
                const used = Boolean(item.usedAt);
                const expired = item.expired && !used;
                const inactive = used || expired;
                /** 쿠폰이 중지·삭제되어 발급 당시 스냅샷으로 보여 주는 티켓 */
                const snapshotOnly = Boolean(item.snapshotOnly);
                return (
                  <li key={item.couponId}>
                    <article
                      aria-label={`${coupon.vendorName} 쿠폰`}
                      data-testid="coupon-ticket"
                      className={`overflow-hidden rounded-[26px] border shadow-card ${
                        inactive ? 'border-line bg-paper/70' : 'border-[#D4A017]/55 bg-paper'
                      }`}
                    >
                      {/* 상단 밴드: 매장명 + 혜택 배지 */}
                      <div
                        className={`flex items-center justify-between gap-2 px-5 py-3.5 ${
                          inactive ? 'bg-sand/45' : 'bg-[#FFF3D6]'
                        }`}
                      >
                        <p
                          className={`inline-flex min-w-0 items-center gap-1.5 text-[13.5px] font-semibold ${
                            inactive ? 'text-ink/55' : 'text-[#7A4E00]'
                          }`}
                        >
                          <IconTicket className="h-4 w-4 shrink-0" />
                          <span className="truncate">{coupon.vendorName}</span>
                        </p>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {expired && (
                            <span
                              data-testid="coupon-expired-badge"
                              className="inline-flex h-6 items-center rounded-full bg-ink/10 px-2.5 text-[11.5px] font-bold text-ink/55"
                            >
                              기간 만료
                            </span>
                          )}
                          <span
                            className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11.5px] font-bold ${
                              inactive ? 'bg-ink/10 text-ink/45' : 'bg-[#D4A017] text-white'
                            }`}
                          >
                            {coupon.badge}
                          </span>
                        </span>
                      </div>

                      <div className="px-5 pb-5 pt-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={`min-w-0 text-[16.5px] font-bold leading-snug ${inactive ? 'text-ink/55' : 'text-ink'}`}>
                            {coupon.title}
                          </p>
                          {!snapshotOnly ? (
                            <CouponStackingBadge allowStacking={coupon.allowStacking} testId="coupon-ticket-stacking-badge" />
                          ) : null}
                        </div>

                        {snapshotOnly ? (
                          <p
                            data-testid="coupon-snapshot-note"
                            className="mt-2.5 rounded-xl border border-line bg-sand/40 px-3 py-2 text-[11.5px] leading-relaxed text-ink/60"
                          >
                            지금은 새로 받을 수 없는 쿠폰이에요. 이미 받은 쿠폰은 유효기간까지 그대로 사용할 수 있어요.
                          </p>
                        ) : null}

                        <dl className="mt-3.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[12.5px] leading-relaxed">
                          {!snapshotOnly ? (
                            <>
                              <dt className="text-ink/45">{coupon.benefitLabel ?? '최대 할인'}</dt>
                              <dd className={`font-semibold ${inactive ? 'text-ink/50' : 'text-[#7A4E00]'}`}>
                                {coupon.maxDiscount}
                              </dd>
                              <dt className="text-ink/45">최소 이용 금액</dt>
                              <dd className="text-ink/80">{coupon.minPurchase}</dd>
                            </>
                          ) : null}
                          <dt className="text-ink/45">유효기간</dt>
                          <dd className="tabular-nums text-ink/80">
                            {formatExpiry(item.expiresAt)}까지 (발급일로부터 3개월)
                          </dd>
                          {!snapshotOnly ? (
                            <>
                              <dt className="text-ink/45">조건</dt>
                              <dd className="text-ink/80">{coupon.condition}</dd>
                            </>
                          ) : null}
                          <dt className="text-ink/45">발급일</dt>
                          <dd className="tabular-nums text-ink/80">{formatDate(item.claimedAt)}</dd>
                        </dl>

                        {/* 쿠폰 코드 — 매장에서 이 코드를 보여 주면 관리자 '사용 현황'의 정산 기록과 맞출 수 있어요 */}
                        <div
                          data-testid="coupon-code-box"
                          className={`mt-4 flex items-center justify-between gap-3 rounded-2xl border border-dashed px-3.5 py-3 ${
                            inactive ? 'border-line bg-sand/40' : 'border-[#D4A017]/60 bg-[#FFF8E6]'
                          }`}
                        >
                          <span
                            className={`text-[11.5px] font-semibold ${inactive ? 'text-ink/45' : 'text-brass-ink'}`}
                          >
                            쿠폰 코드
                          </span>
                          <span
                            data-testid="coupon-code"
                            className={`font-mono text-[17px] font-bold tracking-[0.14em] tabular-nums ${
                              inactive ? 'text-ink/45' : 'text-[#3D1C02]'
                            }`}
                          >
                            {item.couponCode ?? '—'}
                          </span>
                        </div>

                        {/* 절취선 */}
                        <div className="relative my-4 border-t border-dashed border-[#D4A017]/55">
                          <span
                            aria-hidden="true"
                            className="absolute -left-[28px] top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[#FCEFC5]"
                          />
                          <span
                            aria-hidden="true"
                            className="absolute -right-[28px] top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[#FCEFC5]"
                          />
                        </div>

                        {used ? (
                          <p
                            data-testid="coupon-used-badge"
                            className="flex items-center justify-center gap-1.5 rounded-2xl border border-line bg-sand/50 px-3 py-2.5 text-center text-[12.5px] font-semibold text-ink/60"
                          >
                            <IconCheck className="h-4 w-4 shrink-0" />
                            사용 완료 ({formatDateTime(item.usedAt as string)})
                          </p>
                        ) : expired ? (
                          <button
                            type="button"
                            data-testid="coupon-redeem-button"
                            disabled
                            aria-disabled="true"
                            className="inline-flex h-11 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-line bg-sand/50 px-4 text-[13.5px] font-semibold text-ink/40"
                          >
                            사용 완료 처리
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid="coupon-redeem-button"
                            onClick={() => setPendingRedeem(item)}
                            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-ink px-4 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98]"
                          >
                            사용 완료 처리
                          </button>
                        )}

                        {/* 목록에서 숨기기 — 1단계 인라인 확인. 기록·정산·리뷰 자격은 그대로 남습니다 */}
                        <div className="mt-2 flex justify-end">
                          {pendingHide === item.couponId ? (
                            <div
                              data-testid="coupon-hide-confirm-box"
                              className="flex w-full flex-col items-end gap-2 rounded-2xl border border-line bg-sand/40 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <span className="text-[11.5px] leading-relaxed text-ink/65">
                                이 쿠폰을 목록에서 숨길까요? 사용 기록·정산에는 그대로 남아요.
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  data-testid="coupon-hide-cancel"
                                  onClick={() => setPendingHide(null)}
                                  className="inline-flex h-8 items-center justify-center rounded-full border border-line-strong bg-white px-3 text-[11.5px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink"
                                >
                                  취소
                                </button>
                                <button
                                  type="button"
                                  data-testid="coupon-hide-confirm"
                                  onClick={() => handleConfirmHide(item.couponId)}
                                  className="inline-flex h-8 items-center justify-center rounded-full bg-ink px-3 text-[11.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98]"
                                >
                                  목록에서 숨기기
                                </button>
                              </span>
                            </div>
                          ) : (
                            <button
                              type="button"
                              data-testid="coupon-hide-button"
                              onClick={() => setPendingHide(item.couponId)}
                              aria-label={`${coupon.vendorName} 쿠폰을 목록에서 숨기기`}
                              className="inline-flex h-8 items-center rounded-full px-2 text-[11.5px] font-medium text-ink/45 transition hover:bg-ink/5 hover:text-ink/75"
                            >
                              삭제
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 text-center text-[11.5px] leading-relaxed text-ink/45">
              혜택 적용·중복 할인 여부는 해당 매장에 확인해 주세요.
            </p>
          </section>
        ) : (
          <section
            className="mt-6 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
            aria-label="받은 쿠폰 목록"
          >
            {loading || (user && !listReady) ? (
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
                  카카오 계정으로 간편하게 시작하고, 제휴 매장에서 받은 쿠폰을 이곳에서 확인해 보세요.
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
                  매장 상세 화면의 &lsquo;쿠폰 받기&rsquo;를 누르면 이곳에 담겨요.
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
        )}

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

      {/* 사용 완료 확인 모달 — 매장 직원 확인 후 누르도록 한 번 더 묻고, 확인하면 되돌릴 수 없습니다 */}
      {pendingRedeem && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/25 px-5 backdrop-blur-[2px]"
              onPointerDown={(event) => {
                if (event.target === event.currentTarget) setPendingRedeem(null);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="redeem-modal-title"
                aria-describedby="redeem-modal-desc"
                className="animate-fade-in relative w-full max-w-[330px] rounded-3xl border border-line bg-paper p-6 text-center shadow-lift"
              >
                <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
                  <IconTicket className="h-6 w-6" />
                </span>
                <h2
                  id="redeem-modal-title"
                  className="mt-3 font-serif text-[18px] font-bold leading-tight tracking-tight text-ink"
                >
                  쿠폰을 사용 완료 처리할까요?
                </h2>
                <p id="redeem-modal-desc" className="mt-2 text-[13px] leading-relaxed text-ink/65">
                  매장 직원 확인 후 눌러 주세요.
                  <br />
                  사용 완료 처리하면 되돌릴 수 없습니다.
                </p>
                <p className="mt-2 text-[12px] font-medium text-brass-ink">
                  {pendingRedeem.coupon.vendorName} · {pendingRedeem.coupon.badge}
                </p>
                {pendingRedeem.couponCode ? (
                  <p
                    data-testid="redeem-modal-code"
                    className="mt-1.5 font-mono text-[16px] font-bold tracking-[0.14em] tabular-nums text-ink"
                  >
                    {pendingRedeem.couponCode}
                  </p>
                ) : null}
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button
                    ref={cancelButtonRef}
                    type="button"
                    data-testid="coupon-redeem-cancel"
                    onClick={() => setPendingRedeem(null)}
                    className="inline-flex h-11 items-center justify-center rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    data-testid="coupon-redeem-confirm"
                    onClick={handleConfirmRedeem}
                    className="inline-flex h-11 items-center justify-center rounded-full bg-ink px-4 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98]"
                  >
                    사용 완료
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}

      {/* 토스트 */}
      {notice ? (
        <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4">
          <p className="animate-fade-in rounded-full bg-ink px-4 py-2.5 text-[12.5px] font-medium text-ivory shadow-lift">
            {notice}
          </p>
        </div>
      ) : null}
    </div>
  );
}
