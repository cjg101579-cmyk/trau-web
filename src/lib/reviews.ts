/**
 * 방문 인증 리뷰 — Supabase `public.vendor_reviews` + 공개 집계 RPC `public.get_review_stats()`.
 *
 * - 리뷰 작성 자격(이 매장의 제휴 쿠폰을 실제로 사용 완료한 고객)은 **서버 RLS** 가 강제합니다.
 *   화면은 자격 여부를 미리 확인해 안내·작성 칸을 보여 줄 뿐이고, 최종 검증은 데이터베이스가 합니다.
 *   (supabase/reviews.sql — insert 정책이 public.coupon_claims.used_at is not null 을 확인)
 * - 공개 읽기는 숨김 처리되지 않은 리뷰(is_hidden = false)만 돌아옵니다. 이메일은 저장·노출하지 않습니다.
 * - 리뷰 사진(최대 3장)은 public.vendor_reviews.photo_urls(공개 URL 배열)에 저장합니다.
 *   사진 칸(photo_urls)이 아직 없는 예전 SQL 상태여도 조용히 사진 없이 읽고·저장하도록 폴백합니다.
 * - 테이블·함수가 아직 없거나(SQL 실행 전) 네트워크가 실패해도 절대 throw 하지 않고
 *   빈 목록 + 원인(tableMissing …)을 돌려줘 사이트가 에러 없이 동작하도록 합니다.
 */
import { getSupabase } from './supabase';

/* ───────────────────────── 타입 ───────────────────────── */

/** public.vendor_reviews 1행 */
export interface VendorReview {
  id: string;
  vendor_id: string;
  user_id: string;
  user_name: string | null;
  coupon_claim_id: string | null;
  rating: number;
  content: string;
  /** 리뷰 사진 공개 URL (최대 3장 · Supabase Storage review-images) */
  photo_urls: string[];
  is_hidden: boolean;
  created_at: string;
  updated_at: string;
}

export interface VendorReviewsFetchResult {
  reviews: VendorReview[];
  /** public.vendor_reviews 테이블이 아직 없을 때 (SQL 실행 전) */
  tableMissing: boolean;
  error: string | null;
}

export interface ReviewStats {
  count: number;
  avgRating: number | null;
}

export interface ReviewStatsFetchResult {
  stats: ReviewStats | null;
  /** public.get_review_stats() 함수가 아직 없을 때 (SQL 실행 전) */
  functionMissing: boolean;
  error: string | null;
}

export interface ReviewMutationResult {
  review: VendorReview | null;
  tableMissing: boolean;
  error: string | null;
  code?: string | null;
  /** 사진 칸(photo_urls)이 아직 없는 SQL 상태라 사진 없이 저장했을 때 true */
  photoSkipped?: boolean;
}

export interface VendorRedemptionResult {
  /** 이 매장의 제휴 쿠폰을 사용 완료한 기록이 있는지 */
  eligible: boolean;
  /** 방문 인증에 쓴 public.coupon_claims.id */
  claimId: string | null;
  tableMissing: boolean;
  error: string | null;
}

export interface ReviewInput {
  vendorId: string;
  userId: string;
  userName: string | null;
  couponClaimId: string | null;
  rating: number;
  content: string;
  /** 리뷰 사진 공개 URL (최대 3장, 선택) */
  photoUrls?: string[];
}

type SupabaseErrorLike = { code?: string | null; message?: string | null } | null | undefined;

/** 공개 화면에 보내는 컬럼 — 이메일·숨김 필드는 아예 요청하지 않습니다 */
const LEGACY_PUBLIC_COLUMNS = 'id, vendor_id, user_id, user_name, rating, content, created_at, updated_at';
const PUBLIC_COLUMNS = `${LEGACY_PUBLIC_COLUMNS}, photo_urls`;
/** 관리자 화면 컬럼 (is_hidden·coupon_claim_id 포함) */
const LEGACY_ADMIN_COLUMNS =
  'id, vendor_id, user_id, user_name, coupon_claim_id, rating, content, is_hidden, created_at, updated_at';
const ADMIN_COLUMNS = `${LEGACY_ADMIN_COLUMNS}, photo_urls`;
/** 리뷰 사진 최대 장수 (SQL check 제약과 동일) */
export const MAX_REVIEW_PHOTO_URLS = 3;

/* ───────────────────────── 에러 판별 ───────────────────────── */

/** public.vendor_reviews 테이블이 아직 없는지 판별합니다 (PGRST205 · 42P01). */
export function isReviewsTableMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST205' || code === '42P01' || code === 'PGRST202') {
    if (!message || message.includes('vendor_reviews') || message.includes('schema cache')) return true;
  }
  if (message.includes('vendor_reviews') && (message.includes('does not exist') || message.includes('could not find'))) {
    return true;
  }
  return false;
}

/**
 * public.vendor_reviews.photo_urls 컬럼이 아직 없는지 판별합니다 (PGRST204 · 42703).
 * 사진 첨부 SQL(supabase/reviews.sql)을 다시 실행하기 전에도 사이트가 에러 없이 동작하도록 폴백에 씁니다.
 */
export function isPhotoUrlsColumnMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (!message.includes('photo_urls')) return false;
  if (code === 'PGRST204' || code === '42703') return true;
  return (
    message.includes('does not exist') ||
    message.includes('could not find') ||
    message.includes('schema cache')
  );
}

/** public.get_review_stats() RPC 가 아직 없는지 판별합니다. */
export function isReviewStatsFunctionMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST202' || code === '42883' || code === 'PGRST205') return true;
  if (
    message.includes('get_review_stats') &&
    (message.includes('could not find') || message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return true;
  }
  return false;
}

/* ───────────────────────── 표시 도우미 ───────────────────────── */

/**
 * 공개 화면용 닉네임 마스킹 — 첫 글자만 남기고 가립니다. (예: 김지수 → 김**, 지수 → 지*, a → a)
 * 닉네임이 없으면 '방문 고객'.
 */
export function maskNickname(name: string | null | undefined): string {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return '방문 고객';
  const chars = Array.from(trimmed);
  if (chars.length === 1) return chars[0];
  const hidden = Math.min(chars.length - 1, 3);
  return `${chars[0]}${'*'.repeat(hidden)}`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO → 2026.12.26 (기기 로컬). 값이 없으면 빈 문자열 */
export function formatReviewDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

/** 별점 문자열 — 4.8 (소수 1자리). 리뷰가 없으면 null */
export function formatAverageRating(stats: Pick<ReviewStats, 'avgRating'> | null | undefined): string | null {
  if (!stats || typeof stats.avgRating !== 'number' || !Number.isFinite(stats.avgRating)) return null;
  return stats.avgRating.toFixed(1);
}

/** 리뷰 목록으로 헤더 통계 계산 (작성·수정·삭제 직후 화면 즉시 반영용) */
export function computeReviewStats(reviews: Pick<VendorReview, 'rating'>[]): ReviewStats {
  if (reviews.length === 0) return { count: 0, avgRating: null };
  const total = reviews.reduce((sum, review) => sum + (Number.isFinite(review.rating) ? review.rating : 0), 0);
  return { count: reviews.length, avgRating: total / reviews.length };
}

/* ───────────────────────── 정규화 ───────────────────────── */

/** photo_urls 정규화 — http(s) URL 문자열만, 중복 제거, 최대 3장 */
function normalizePhotoUrls(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const urls: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const url = item.trim();
    if (!/^https?:\/\//i.test(url)) continue;
    if (!urls.includes(url)) urls.push(url);
    if (urls.length >= MAX_REVIEW_PHOTO_URLS) break;
  }
  return urls;
}

function normalizeReviewRow(row: unknown): VendorReview | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id : '';
  const vendorId = typeof record.vendor_id === 'string' ? record.vendor_id : '';
  if (!id || !vendorId) return null;
  const ratingRaw = typeof record.rating === 'number' ? record.rating : Number(record.rating);
  const rating = Number.isFinite(ratingRaw) ? Math.min(5, Math.max(1, Math.round(ratingRaw))) : 0;
  if (!rating) return null;
  return {
    id,
    vendor_id: vendorId,
    user_id: typeof record.user_id === 'string' ? record.user_id : '',
    user_name: typeof record.user_name === 'string' ? record.user_name : null,
    coupon_claim_id: typeof record.coupon_claim_id === 'string' && record.coupon_claim_id ? record.coupon_claim_id : null,
    rating,
    content: typeof record.content === 'string' ? record.content : '',
    photo_urls: normalizePhotoUrls(record.photo_urls),
    is_hidden: record.is_hidden === true,
    created_at: typeof record.created_at === 'string' ? record.created_at : '',
    updated_at: typeof record.updated_at === 'string' ? record.updated_at : '',
  };
}

function normalizeReviewRows(data: unknown): VendorReview[] {
  if (!Array.isArray(data)) return [];
  const list: VendorReview[] = [];
  for (const row of data) {
    const normalized = normalizeReviewRow(row);
    if (normalized) list.push(normalized);
  }
  return list;
}

function normalizeStatsNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

/* ───────────────────────── 공개 읽기 ───────────────────────── */

/**
 * 매장 1곳의 공개 리뷰(숨김 아님, 최신순)를 읽습니다.
 * 절대 throw 하지 않습니다 — 실패하면 빈 목록 + 원인을 돌려줍니다.
 */
export async function fetchVendorReviews(vendorId: string): Promise<VendorReviewsFetchResult> {
  if (!vendorId) return { reviews: [], tableMissing: false, error: null };
  try {
    const supabase = getSupabase();
    const primary = await supabase
      .from('vendor_reviews')
      .select(PUBLIC_COLUMNS)
      .eq('vendor_id', vendorId)
      .order('created_at', { ascending: false });
    let data: unknown = primary.data;
    let error: SupabaseErrorLike = primary.error;
    if (error && isPhotoUrlsColumnMissing(error)) {
      // 사진 칸(photo_urls)이 아직 없는 SQL 상태 — 기존 컬럼만 읽어 사진 없이 보여 줍니다
      const fallback = await supabase
        .from('vendor_reviews')
        .select(LEGACY_PUBLIC_COLUMNS)
        .eq('vendor_id', vendorId)
        .order('created_at', { ascending: false });
      data = fallback.data;
      error = fallback.error;
    }
    if (error) {
      const tableMissing = isReviewsTableMissing(error);
      return {
        reviews: [],
        tableMissing,
        error: tableMissing ? null : error.message || '리뷰를 불러오지 못했어요.',
      };
    }
    return { reviews: normalizeReviewRows(data), tableMissing: false, error: null };
  } catch (cause) {
    return {
      reviews: [],
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '리뷰를 불러오지 못했어요.',
    };
  }
}

/**
 * 공개 집계 RPC public.get_review_stats() 에서 이 매장의 리뷰 개수·평균 별점을 가져옵니다.
 * (반환은 vendor_id 별 전체 행 — 이 매장 행만 골라 씁니다. 개인 정보 없음)
 */
export async function fetchReviewStats(vendorId: string): Promise<ReviewStatsFetchResult> {
  try {
    const { data, error } = await getSupabase().rpc('get_review_stats');
    if (error) {
      const functionMissing = isReviewStatsFunctionMissing(error);
      return {
        stats: null,
        functionMissing,
        error: functionMissing ? null : error.message || '리뷰 요약을 불러오지 못했어요.',
      };
    }
    if (!Array.isArray(data)) return { stats: { count: 0, avgRating: null }, functionMissing: false, error: null };
    const row = data.find(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object' && (item as Record<string, unknown>).vendor_id === vendorId,
    );
    if (!row) return { stats: { count: 0, avgRating: null }, functionMissing: false, error: null };
    const count = normalizeStatsNumber(row.count) ?? 0;
    const avgRating = normalizeStatsNumber(row.avg_rating);
    return {
      stats: { count: Math.max(0, Math.trunc(count)), avgRating },
      functionMissing: false,
      error: null,
    };
  } catch (cause) {
    return {
      stats: null,
      functionMissing: false,
      error: cause instanceof Error ? cause.message : '리뷰 요약을 불러오지 못했어요.',
    };
  }
}

/**
 * 리뷰 작성 자격 확인 — 로그인 사용자가 이 매장의 제휴 쿠폰을 사용 완료(used_at is not null)했는지
 * public.coupon_claims 에서 직접 확인합니다 (RLS: 내 행만 읽힘).
 * 절대 throw 하지 않습니다.
 */
export async function fetchVendorRedemption(userId: string, vendorId: string): Promise<VendorRedemptionResult> {
  if (!userId || !vendorId) return { eligible: false, claimId: null, tableMissing: false, error: null };
  try {
    const { data, error } = await getSupabase()
      .from('coupon_claims')
      .select('id, vendor_id, used_at')
      .eq('user_id', userId)
      .eq('vendor_id', vendorId);
    if (error) {
      const code = (error.code ?? '').trim();
      const message = (error.message ?? '').toLowerCase();
      const tableMissing =
        code === 'PGRST205' || code === '42P01' || (message.includes('coupon_claims') && message.includes('could not find'));
      return { eligible: false, claimId: null, tableMissing, error: tableMissing ? null : error.message || null };
    }
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    const redeemed = rows
      .filter((row) => typeof row.used_at === 'string' && row.used_at)
      .sort((a, b) => String(b.used_at).localeCompare(String(a.used_at)))[0];
    if (!redeemed) return { eligible: false, claimId: null, tableMissing: false, error: null };
    return {
      eligible: true,
      claimId: typeof redeemed.id === 'string' ? redeemed.id : null,
      tableMissing: false,
      error: null,
    };
  } catch (cause) {
    return {
      eligible: false,
      claimId: null,
      tableMissing: false,
      error: cause instanceof Error ? cause.message : null,
    };
  }
}

/* ───────────────────────── 고객 쓰기 ───────────────────────── */

function describeReviewWriteError(error: SupabaseErrorLike, fallback: string): ReviewMutationResult {
  const code = (error?.code ?? '').trim() || null;
  if (isReviewsTableMissing(error)) {
    return { review: null, tableMissing: true, error: 'Supabase SQL 실행 전이에요. 잠시 후 다시 시도해 주세요.', code };
  }
  if (isPhotoUrlsColumnMissing(error)) {
    return {
      review: null,
      tableMissing: false,
      error: '리뷰 사진 기능을 준비하고 있어요. 사진 없이 다시 저장해 주세요.',
      code,
    };
  }
  const message = (error?.message ?? '').toLowerCase();
  if (code === '42501' || message.includes('row-level security')) {
    return {
      review: null,
      tableMissing: false,
      error: '이 매장의 제휴 쿠폰을 사용 완료한 고객만 리뷰를 남길 수 있어요.',
      code,
    };
  }
  if (code === '23505') {
    return { review: null, tableMissing: false, error: '이미 이 매장에 리뷰를 남겼어요. 리뷰를 수정해 주세요.', code };
  }
  if (code === '23514' || code === '23502') {
    return { review: null, tableMissing: false, error: '별점(1~5)·내용(5~1000자)·사진(최대 3장)을 확인해 주세요.', code };
  }
  if (code === 'PGRST116') {
    return { review: null, tableMissing: false, error: '리뷰를 찾을 수 없어요. 새로고침 후 다시 시도해 주세요.', code };
  }
  return { review: null, tableMissing: false, error: fallback, code };
}

/** 방문 인증 리뷰 등록 (매장당 1건 — 서버 RLS 가 쿠폰 사용 완료를 다시 확인합니다) */
export async function createReview(input: ReviewInput): Promise<ReviewMutationResult> {
  const photoUrls = normalizePhotoUrls(input.photoUrls ?? []);
  const wantsPhotos = photoUrls.length > 0;
  try {
    const basePayload = {
      vendor_id: input.vendorId,
      user_id: input.userId,
      user_name: input.userName,
      coupon_claim_id: input.couponClaimId,
      rating: input.rating,
      content: input.content,
    };
    const payload = wantsPhotos ? { ...basePayload, photo_urls: photoUrls } : basePayload;
    const supabase = getSupabase();
    const primary = await supabase.from('vendor_reviews').insert(payload).select(PUBLIC_COLUMNS).single();
    let data: unknown = primary.data;
    let error: SupabaseErrorLike = primary.error;
    let photoSkipped = false;
    if (error && isPhotoUrlsColumnMissing(error)) {
      // 사진 칸(photo_urls)이 아직 없는 SQL 상태 — 사진 없이 저장하고 안내합니다
      const fallback = await supabase.from('vendor_reviews').insert(basePayload).select(LEGACY_PUBLIC_COLUMNS).single();
      data = fallback.data;
      error = fallback.error;
      photoSkipped = wantsPhotos;
    }
    if (error) return describeReviewWriteError(error, '리뷰를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
    const review = normalizeReviewRow(data);
    if (!review) return { review: null, tableMissing: false, error: '리뷰를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.' };
    return { review, tableMissing: false, error: null, photoSkipped };
  } catch (cause) {
    return {
      review: null,
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '리뷰를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.',
    };
  }
}

/** 내 리뷰 수정 — 별점·내용·사진만 바꿉니다 (작성자·매장·숨김은 서버 트리거가 고정) */
export async function updateReview(
  reviewId: string,
  userId: string,
  patch: { rating: number; content: string; photoUrls?: string[] },
): Promise<ReviewMutationResult> {
  if (!reviewId || !userId) return { review: null, tableMissing: false, error: '리뷰를 찾을 수 없어요.' };
  const wantsPhotos = patch.photoUrls !== undefined;
  const photoUrls = wantsPhotos ? normalizePhotoUrls(patch.photoUrls ?? []) : [];
  try {
    const basePatch = { rating: patch.rating, content: patch.content };
    const fullPatch = wantsPhotos ? { ...basePatch, photo_urls: photoUrls } : basePatch;
    const supabase = getSupabase();
    const primary = await supabase
      .from('vendor_reviews')
      .update(fullPatch)
      .eq('id', reviewId)
      .eq('user_id', userId)
      .select(PUBLIC_COLUMNS)
      .single();
    let data: unknown = primary.data;
    let error: SupabaseErrorLike = primary.error;
    let photoSkipped = false;
    if (error && isPhotoUrlsColumnMissing(error)) {
      // 사진 칸(photo_urls)이 아직 없는 SQL 상태 — 별점·내용만 저장하고 안내합니다
      const fallback = await supabase
        .from('vendor_reviews')
        .update(basePatch)
        .eq('id', reviewId)
        .eq('user_id', userId)
        .select(LEGACY_PUBLIC_COLUMNS)
        .single();
      data = fallback.data;
      error = fallback.error;
      photoSkipped = photoUrls.length > 0;
    }
    if (error) return describeReviewWriteError(error, '리뷰를 수정하지 못했어요. 잠시 후 다시 시도해 주세요.');
    const review = normalizeReviewRow(data);
    if (!review) return { review: null, tableMissing: false, error: '리뷰를 수정하지 못했어요. 잠시 후 다시 시도해 주세요.' };
    return { review, tableMissing: false, error: null, photoSkipped };
  } catch (cause) {
    return {
      review: null,
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '리뷰를 수정하지 못했어요. 잠시 후 다시 시도해 주세요.',
    };
  }
}

/** 내 리뷰 삭제 */
export async function deleteReview(reviewId: string, userId: string): Promise<{ tableMissing: boolean; error: string | null }> {
  if (!reviewId || !userId) return { tableMissing: false, error: '리뷰를 찾을 수 없어요.' };
  try {
    const { error } = await getSupabase().from('vendor_reviews').delete().eq('id', reviewId).eq('user_id', userId);
    if (error) {
      const described = describeReviewWriteError(error, '리뷰를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return { tableMissing: described.tableMissing, error: described.error };
    }
    return { tableMissing: false, error: null };
  } catch (cause) {
    return { tableMissing: false, error: cause instanceof Error ? cause.message : '리뷰를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

/* ───────────────────────── 관리자 (/admin '리뷰' 탭, RLS: cjg1015@nate.com) ───────────────────────── */

/** 관리자: 숨김 포함 전체 리뷰 (최신순) */
export async function fetchAllReviewsAdmin(): Promise<VendorReviewsFetchResult> {
  try {
    const supabase = getSupabase();
    const primary = await supabase
      .from('vendor_reviews')
      .select(ADMIN_COLUMNS)
      .order('created_at', { ascending: false });
    let data: unknown = primary.data;
    let error: SupabaseErrorLike = primary.error;
    if (error && isPhotoUrlsColumnMissing(error)) {
      const fallback = await supabase
        .from('vendor_reviews')
        .select(LEGACY_ADMIN_COLUMNS)
        .order('created_at', { ascending: false });
      data = fallback.data;
      error = fallback.error;
    }
    if (error) {
      const tableMissing = isReviewsTableMissing(error);
      return {
        reviews: [],
        tableMissing,
        error: tableMissing ? null : error.message || '리뷰를 불러오지 못했어요.',
      };
    }
    return { reviews: normalizeReviewRows(data), tableMissing: false, error: null };
  } catch (cause) {
    return {
      reviews: [],
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '리뷰를 불러오지 못했어요.',
    };
  }
}

/** 관리자: 리뷰 숨김(true) / 공개(false) 전환 */
export async function setReviewHidden(reviewId: string, isHidden: boolean): Promise<ReviewMutationResult> {
  if (!reviewId) return { review: null, tableMissing: false, error: '리뷰를 찾을 수 없어요.' };
  try {
    const supabase = getSupabase();
    const primary = await supabase
      .from('vendor_reviews')
      .update({ is_hidden: isHidden })
      .eq('id', reviewId)
      .select(ADMIN_COLUMNS)
      .single();
    let data: unknown = primary.data;
    let error: SupabaseErrorLike = primary.error;
    if (error && isPhotoUrlsColumnMissing(error)) {
      const fallback = await supabase
        .from('vendor_reviews')
        .update({ is_hidden: isHidden })
        .eq('id', reviewId)
        .select(LEGACY_ADMIN_COLUMNS)
        .single();
      data = fallback.data;
      error = fallback.error;
    }
    if (error) {
      const described = describeReviewWriteError(error, '리뷰를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.');
      return described;
    }
    const review = normalizeReviewRow(data);
    if (!review) return { review: null, tableMissing: false, error: '리뷰를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.' };
    return { review, tableMissing: false, error: null };
  } catch (cause) {
    return {
      review: null,
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '리뷰를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.',
    };
  }
}

/** 관리자: 리뷰 삭제 (되돌릴 수 없음) */
export async function deleteReviewAsAdmin(reviewId: string): Promise<{ tableMissing: boolean; error: string | null }> {
  if (!reviewId) return { tableMissing: false, error: '리뷰를 찾을 수 없어요.' };
  try {
    const { error } = await getSupabase().from('vendor_reviews').delete().eq('id', reviewId);
    if (error) {
      const described = describeReviewWriteError(error, '리뷰를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return { tableMissing: described.tableMissing, error: described.error };
    }
    return { tableMissing: false, error: null };
  } catch (cause) {
    return { tableMissing: false, error: cause instanceof Error ? cause.message : '리뷰를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}
