'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminVendorOption } from '@/components/AdminVendorSearchInput';
import ReviewPhotoStrip from '@/components/ReviewPhotoStrip';
import { IconCheck, IconInfo, IconRefresh, IconStar } from '@/components/icons';
import {
  deleteReviewAsAdmin,
  fetchAllReviewsAdmin,
  formatReviewDate,
  maskNickname,
  setReviewHidden,
  type VendorReview,
} from '@/lib/reviews';

interface AdminReviewsPanelProps {
  email: string;
  vendors: AdminVendorOption[];
}

type ReviewFilter = 'all' | 'visible' | 'hidden';

const FILTERS: { id: ReviewFilter; label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'visible', label: '공개' },
  { id: 'hidden', label: '숨김' },
];

const smallGhostBtn =
  'inline-flex h-9 items-center justify-center gap-1 rounded-full border border-line-strong bg-white px-3.5 text-[12.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98] disabled:opacity-50';
const smallDangerBtn =
  'inline-flex h-9 items-center justify-center rounded-full border border-red-200 bg-white px-3.5 text-[12.5px] font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98] disabled:opacity-50';
const primaryBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';

function Stars({ rating }: { rating: number }) {
  return (
    <span aria-label={`별점 ${rating}점 (5점 만점)`} className="inline-flex items-center gap-[1px] text-[12.5px] leading-none">
      {[1, 2, 3, 4, 5].map((star) => (
        <span key={star} aria-hidden="true" className={star <= rating ? 'text-[#D4A017]' : 'text-ink/15'}>
          ★
        </span>
      ))}
    </span>
  );
}

/**
 * /admin → '리뷰' 탭.
 * - 숨김 포함 전체 방문 인증 리뷰를 최신순으로 보여 줍니다 (RLS: 관리자 cjg1015@nate.com 만 전체 읽기).
 * - 숨김/공개 전환(is_hidden), 삭제(되돌릴 수 없음)를 이곳에서 바로 할 수 있어요.
 * - public.vendor_reviews 테이블이 아직 없으면(SQL 실행 전) 안내 카드 + 다시 확인 버튼만 보여 줍니다.
 */
export default function AdminReviewsPanel({ email, vendors }: AdminReviewsPanelProps) {
  const [reviews, setReviews] = useState<VendorReview[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tableMissing, setTableMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const vendorNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const vendor of vendors) map.set(vendor.id, vendor.name);
    return map;
  }, [vendors]);

  const load = useCallback(async () => {
    setLoadState('loading');
    setActionError(null);
    const result = await fetchAllReviewsAdmin();
    setTableMissing(result.tableMissing);
    setLoadError(result.error);
    if (result.error) {
      setLoadState('error');
      return;
    }
    setReviews(result.reviews);
    setLoadState('ready');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hiddenCount = useMemo(() => reviews.filter((review) => review.is_hidden).length, [reviews]);
  const visibleCount = reviews.length - hiddenCount;

  const filtered = useMemo(() => {
    if (filter === 'hidden') return reviews.filter((review) => review.is_hidden);
    if (filter === 'visible') return reviews.filter((review) => !review.is_hidden);
    return reviews;
  }, [reviews, filter]);

  const vendorNameOf = (vendorId: string) => vendorNames.get(vendorId) ?? `매장 ${vendorId}`;

  const handleToggle = async (review: VendorReview) => {
    if (busyId) return;
    setBusyId(review.id);
    setActionError(null);
    const nextHidden = !review.is_hidden;
    const result = await setReviewHidden(review.id, nextHidden);
    setBusyId(null);
    if (!result.review) {
      setActionError(result.error ?? '리뷰를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.');
      if (result.tableMissing) setTableMissing(true);
      return;
    }
    const updated = result.review;
    setReviews((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setToast(
      nextHidden
        ? '리뷰를 숨겼어요. 고객 화면과 평균 별점에서 바로 빠져요.'
        : '리뷰를 다시 공개했어요. 고객 화면에 다시 보여요.',
    );
  };

  const handleDelete = async (review: VendorReview) => {
    if (busyId) return;
    setBusyId(review.id);
    setActionError(null);
    const result = await deleteReviewAsAdmin(review.id);
    setBusyId(null);
    if (result.error) {
      setActionError(result.error);
      if (result.tableMissing) setTableMissing(true);
      return;
    }
    setReviews((prev) => prev.filter((item) => item.id !== review.id));
    setConfirmDeleteId(null);
    setToast('리뷰를 삭제했어요.');
  };

  /* ── 테이블이 아직 없을 때 (SQL 실행 전) ── */
  if (loadState !== 'loading' && tableMissing) {
    return (
      <section
        data-testid="admin-reviews-table-missing"
        className="rounded-[28px] border border-line bg-paper p-6 shadow-card sm:p-8"
        aria-label="리뷰 테이블 안내"
      >
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
          <IconInfo className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-[19px] font-bold leading-snug text-[#3D1C02]">Supabase SQL 실행 전이에요</h2>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink/65">
          방문 인증 리뷰를 보관하는{' '}
          <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">public.vendor_reviews</code> 테이블이
          아직 없어요. 아래 순서로 한 번만 실행해 주세요. 리뷰 작성 자격(쿠폰 사용 완료)은 이 SQL 의 RLS 가 서버에서
          강제해요.
        </p>
        <ol className="mt-4 space-y-2 text-[13.5px] leading-relaxed text-ink/80">
          <li className="flex gap-2">
            <span className="font-bold text-brass-ink">1</span>
            <span>
              Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 <strong>SQL Editor</strong> 열기
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-brass-ink">2</span>
            <span>
              <strong>New query</strong> →{' '}
              <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">supabase_reviews.sql</code> 파일
              전체를 붙여 넣고 <strong>Run</strong> (리뷰 사진 저장소·정책까지 한 번에 만들어져요)
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-brass-ink">3</span>
            <span>&ldquo;Success. No rows returned&rdquo; 가 나오면 아래 버튼을 눌러 새로고침</span>
          </li>
        </ol>
        <button
          type="button"
          data-testid="admin-reviews-refresh-missing"
          onClick={() => void load()}
          className={`${primaryBtn} mt-5 w-full sm:w-auto`}
        >
          <IconRefresh className="h-4 w-4" />
          다시 확인
        </button>
      </section>
    );
  }

  const loadingFirst = loadState === 'loading' && reviews.length === 0;

  return (
    <div data-testid="admin-reviews-panel">
      {toast ? (
        <p
          role="status"
          className="fixed inset-x-0 bottom-6 z-[70] mx-auto w-fit max-w-[calc(100vw-32px)] rounded-full bg-ink px-4 py-2.5 text-center text-[12.5px] font-medium text-ivory shadow-lift"
        >
          {toast}
        </p>
      ) : null}

      {/* 상단 안내 + 새로고침 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] leading-relaxed text-ink/55">
          쿠폰을 사용 완료한 고객이 남긴 방문 인증 리뷰예요. 숨김 처리하면 고객 화면과 평균 별점에서 빠져요.{' '}
          <span className="font-semibold text-ink/70">{email}</span>
        </p>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loadState === 'loading'}
          data-testid="admin-reviews-refresh"
          className={smallGhostBtn}
        >
          <IconRefresh className="h-3.5 w-3.5" />
          새로고침
        </button>
      </div>

      {loadState === 'error' && loadError ? (
        <div
          role="alert"
          data-testid="admin-reviews-load-error"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <span>리뷰를 불러오지 못했어요. ({loadError})</span>
          <button type="button" onClick={() => void load()} className={smallGhostBtn}>
            <IconRefresh className="h-3.5 w-3.5" />
            다시 시도
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          data-testid="admin-reviews-action-error"
          className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          {actionError}
        </div>
      ) : null}

      {/* KPI 알약 3개 — 전체 · 공개 · 숨김 */}
      <section aria-label="리뷰 요약" className="mt-4 grid grid-cols-3 gap-2">
        <div
          data-testid="admin-reviews-kpi-total"
          className="rounded-3xl border border-line bg-paper px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-ink/50">전체 리뷰</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#3D1C02] sm:text-[22px]">
            {loadingFirst ? '–' : `${reviews.length}건`}
          </p>
        </div>
        <div
          data-testid="admin-reviews-kpi-visible"
          className="rounded-3xl border border-line bg-paper px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-ink/50">공개</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#1F7A45] sm:text-[22px]">
            {loadingFirst ? '–' : `${visibleCount}건`}
          </p>
        </div>
        <div
          data-testid="admin-reviews-kpi-hidden"
          className="rounded-3xl border border-[#D4A017]/45 bg-[#FFF8E6] px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-brass-ink">숨김</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#7A4E00] sm:text-[22px]">
            {loadingFirst ? '–' : `${hiddenCount}건`}
          </p>
        </div>
      </section>

      {/* 필터 칩: 전체 · 공개 · 숨김 */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="리뷰 상태 필터">
        {FILTERS.map((item) => {
          const active = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`admin-review-filter-${item.id}`}
              aria-pressed={active}
              onClick={() => setFilter(item.id)}
              className={`inline-flex h-9 items-center rounded-full border px-4 text-[12.5px] font-semibold transition active:scale-[0.98] ${
                active
                  ? 'border-ink bg-ink text-ivory'
                  : 'border-line-strong bg-white text-ink/60 hover:border-brass/50 hover:text-brass-ink'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {loadingFirst ? (
        <div className="mt-5 space-y-2.5" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="rounded-3xl border border-line bg-paper p-5 shadow-card">
              <span className="block h-3 w-24 animate-pulse rounded-full bg-brass-wash" />
              <span className="mt-3 block h-4 w-3/4 animate-pulse rounded-full bg-brass-wash" />
              <span className="mt-2 block h-3 w-1/2 animate-pulse rounded-full bg-brass-wash/70" />
            </div>
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div
          data-testid="admin-reviews-empty"
          className="mt-5 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
        >
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-brass-wash text-brass">
            <IconStar className="h-7 w-7" />
          </span>
          <p className="mt-3 text-[15.5px] font-semibold text-[#3D1C02]">아직 방문 인증 리뷰가 없어요.</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
            고객이 제휴 쿠폰을 사용 완료하고 리뷰를 남기면 이곳에 쌓여요.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div
          data-testid="admin-reviews-no-match"
          className="mt-5 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
        >
          <p className="text-[15px] font-semibold text-[#3D1C02]">
            {filter === 'hidden' ? '숨김 처리된 리뷰가 없어요.' : '공개된 리뷰가 없어요.'}
          </p>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="mt-3 text-[12.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
          >
            전체 리뷰 보기
          </button>
        </div>
      ) : (
        <>
          <p className="mt-4 px-1 text-[12px] text-ink/45">
            <strong className="font-semibold text-ink">{filtered.length}</strong>건
            {filter !== 'all' ? (filter === 'hidden' ? ' · 숨김 처리됨' : ' · 공개 중') : ''}
          </p>
          <ol className="mt-2 space-y-2.5" aria-label="방문 인증 리뷰 목록">
            {filtered.map((review) => {
              const busy = busyId === review.id;
              const confirming = confirmDeleteId === review.id;
              return (
                <li
                  key={review.id}
                  data-testid="review-row"
                  data-review-id={review.id}
                  data-hidden={review.is_hidden ? 'true' : 'false'}
                  className={`rounded-3xl border p-4 shadow-card sm:p-5 ${
                    review.is_hidden ? 'border-[#D4A017]/45 bg-[#FFF8E6]/70' : 'border-line bg-paper'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="min-w-0 break-words text-[15px] font-bold leading-snug text-[#3D1C02]">
                          {vendorNameOf(review.vendor_id)}
                        </p>
                        {review.is_hidden ? (
                          <span
                            data-testid="review-hidden-badge"
                            className="inline-flex h-5 shrink-0 items-center rounded-full bg-[#D4A017] px-2 text-[10.5px] font-bold text-white"
                          >
                            숨김
                          </span>
                        ) : (
                          <span className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-full bg-[#EAF7EF] px-2 text-[10.5px] font-bold text-[#1F7A45]">
                            <IconCheck className="h-3 w-3" aria-hidden="true" />
                            공개
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink/55">
                        <Stars rating={review.rating} />
                        <span className="tabular-nums font-semibold text-ink/60">{review.rating}.0</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-ink/70">{review.user_name?.trim() || maskNickname(review.user_name)}</span>
                        <span className="whitespace-nowrap tabular-nums">
                          <span aria-hidden="true">· </span>
                          {formatReviewDate(review.created_at) || '-'}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="admin-review-toggle"
                        onClick={() => void handleToggle(review)}
                        disabled={busy}
                        className={smallGhostBtn}
                      >
                        {busy && !confirming ? '처리 중…' : review.is_hidden ? '공개' : '숨김'}
                      </button>
                      {confirming ? (
                        <>
                          <button
                            type="button"
                            data-testid="admin-review-delete-confirm"
                            onClick={() => void handleDelete(review)}
                            disabled={busy}
                            className="inline-flex h-9 items-center justify-center rounded-full bg-red-700 px-3.5 text-[12.5px] font-semibold text-white transition hover:bg-red-800 active:scale-[0.98] disabled:opacity-50"
                          >
                            {busy ? '삭제 중…' : '삭제'}
                          </button>
                          <button
                            type="button"
                            data-testid="admin-review-delete-cancel"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={busy}
                            className={smallGhostBtn}
                          >
                            취소
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          data-testid="admin-review-delete"
                          onClick={() => setConfirmDeleteId(review.id)}
                          disabled={busy}
                          className={smallDangerBtn}
                        >
                          삭제
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-2.5 whitespace-pre-line break-words border-t border-line/70 pt-2.5 text-[13.5px] leading-relaxed text-ink/80">
                    {review.content}
                  </p>
                  {review.photo_urls.length > 0 ? (
                    <ReviewPhotoStrip
                      urls={review.photo_urls}
                      variant="admin"
                      testIdPrefix="admin-review-photo"
                      className="mt-2.5"
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
