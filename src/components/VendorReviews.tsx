'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth, currentLoginPath } from './AuthProvider';
import { useCoupons } from './CouponsProvider';
import ReviewPhotoStrip from './ReviewPhotoStrip';
import { IconCheck, IconInfo, IconPlus, IconRefresh, IconStar } from './icons';
import { COUPONS_CHANGED_EVENT, getClaimedCoupons } from '@/lib/coupons';
import {
  MAX_REVIEW_PHOTOS,
  REVIEW_PHOTO_ACCEPT,
  REVIEW_PHOTO_COMPRESS_ERROR,
  REVIEW_PHOTO_MAX_INPUT_BYTES,
  REVIEW_PHOTO_UPLOAD_ERROR,
  compressReviewImage,
  isAcceptedReviewImageFile,
  removeReviewPhotos,
  uploadReviewPhotos,
  type CompressedReviewPhoto,
} from '@/lib/reviewImages';
import {
  computeReviewStats,
  createReview,
  deleteReview,
  fetchReviewStats,
  fetchVendorRedemption,
  fetchVendorReviews,
  formatAverageRating,
  formatReviewDate,
  maskNickname,
  updateReview,
  type ReviewStats,
  type VendorReview,
} from '@/lib/reviews';
import type { Vendor } from '@/lib/types';

interface VendorReviewsProps {
  vendor: Vendor;
  className?: string;
  /** 지도 패널의 매장 안내(VendorDetail)처럼 이미 카드 안에 들어갈 때 — 바깥 테두리 없이 구분선만 */
  embedded?: boolean;
}

const STAR_VALUES = [1, 2, 3, 4, 5] as const;
const MAX_CONTENT_LENGTH = 1000;
const MIN_CONTENT_LENGTH = 5;

/** 작성 칸에서 편집 중인 사진 1장 — blob 이 있으면 아직 업로드 전(새 사진), null 이면 이미 올라간 사진 */
interface ComposerPhoto {
  id: string;
  previewUrl: string;
  blob: Blob | null;
  contentType: string | null;
  extension: string | null;
  /** 압축 후 용량 (bytes) — 이미 올라간 사진은 0 */
  size: number;
  originalSize: number;
  name: string;
  /** 새 사진을 올린 뒤 저장이 취소·실패했을 때 정리할 경로 */
  uploadedPath: string | null;
}

function newComposerPhotoId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function existingComposerPhoto(url: string, index: number): ComposerPhoto {
  return {
    id: `existing-${index}-${url}`,
    previewUrl: url,
    blob: null,
    contentType: null,
    extension: null,
    size: 0,
    originalSize: 0,
    name: `리뷰 사진 ${index + 1}`,
    uploadedPath: null,
  };
}

function releaseComposerPhoto(photo: ComposerPhoto) {
  if (photo.blob && photo.previewUrl.startsWith('blob:')) {
    URL.revokeObjectURL(photo.previewUrl);
  }
}

const primaryBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';
const ghostBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[13px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98] disabled:opacity-50';
const smallGhostBtn =
  'inline-flex h-9 items-center justify-center gap-1 rounded-full border border-line-strong bg-white px-3.5 text-[12.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98] disabled:opacity-50';

function StarRow({ value, label }: { value: number; label: string }) {
  return (
    <span aria-label={label} className="inline-flex items-center gap-[1px] text-[13px] leading-none">
      {STAR_VALUES.map((star) => (
        <span key={star} aria-hidden="true" className={star <= value ? 'text-[#D4A017]' : 'text-ink/15'}>
          ★
        </span>
      ))}
    </span>
  );
}

/**
 * 매장 상세의 `방문 인증 리뷰` 섹션.
 * - 이 매장의 제휴 쿠폰을 사용 완료한 고객만 리뷰를 남길 수 있어요 (실제 차단은 Supabase RLS 가 서버에서 강제).
 * - 작성 자격이 없으면 조용한 안내 한 줄만 보여 주고, 공개 리뷰 목록은 누구나 읽을 수 있어요.
 * - public.vendor_reviews 테이블이 아직 없어도(SQL 실행 전) 빈 상태로 조용히 동작합니다 — 콘솔 에러 없음.
 */
export default function VendorReviews({ vendor, className = '', embedded = false }: VendorReviewsProps) {
  const { user, loading: authLoading, signInWithKakao } = useAuth();
  const { getCouponsForVendor } = useCoupons();
  const vendorCoupons = getCouponsForVendor(vendor.id);
  const hasActiveCoupon = vendorCoupons.length > 0;

  const [reviews, setReviews] = useState<VendorReview[]>([]);
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tableMissing, setTableMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  /** 이 매장의 쿠폰을 사용 완료했는지 (서버 coupon_claims 기준) */
  const [eligible, setEligible] = useState(false);
  const [claimId, setClaimId] = useState<string | null>(null);
  const [checkingEligibility, setCheckingEligibility] = useState(false);

  const [rating, setRating] = useState(0);
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  /** 작성 칸 사진 — 새 사진(blob)과 이미 올라간 사진(url)을 함께 보관 */
  const [photos, setPhotos] = useState<ComposerPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compressingPhotos, setCompressingPhotos] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const photosRef = useRef<ComposerPhoto[]>([]);
  photosRef.current = photos;

  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoadState('loading');
    setLoadError(null);
    const [reviewsResult, statsResult] = await Promise.all([fetchVendorReviews(vendor.id), fetchReviewStats(vendor.id)]);
    if (seq !== loadSeq.current) return;
    setTableMissing(reviewsResult.tableMissing || statsResult.functionMissing);
    if (reviewsResult.error) {
      setLoadError(reviewsResult.error);
      setLoadState('error');
      setReviews([]);
      setStats(null);
      return;
    }
    setReviews(reviewsResult.reviews);
    setStats(statsResult.stats ?? computeReviewStats(reviewsResult.reviews));
    setLoadState('ready');
  }, [vendor.id]);

  useEffect(() => {
    void load();
  }, [load]);

  /* 작성 자격 — 로그인 사용자가 이 매장의 제휴 쿠폰을 사용 완료했는지 서버(coupon_claims)에서 확인 */
  const checkEligibility = useCallback(async () => {
    const userId = user?.id;
    if (!userId) {
      setEligible(false);
      setClaimId(null);
      setCheckingEligibility(false);
      return;
    }
    setCheckingEligibility(true);
    const result = await fetchVendorRedemption(userId, vendor.id);
    let isEligible = result.eligible;
    let foundClaimId = result.claimId;
    // coupon_claims 테이블이 아직 없을 때만: 이 기기의 받은 쿠폰 기록(localStorage)으로 대신 확인
    if (!isEligible && result.tableMissing) {
      const local = getClaimedCoupons(userId).find((claim) => claim.vendorId === vendor.id && claim.usedAt);
      if (local) {
        isEligible = true;
        foundClaimId = null;
      }
    }
    setEligible(isEligible);
    setClaimId(foundClaimId);
    setCheckingEligibility(false);
  }, [user?.id, vendor.id]);

  useEffect(() => {
    if (authLoading) return;
    void checkEligibility();
    const refresh = () => void checkEligibility();
    window.addEventListener(COUPONS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(COUPONS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [authLoading, checkEligibility]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2800);
    return () => clearTimeout(timer);
  }, [notice]);

  /* 화면을 떠날 때 미리보기용 blob URL 정리 */
  useEffect(
    () => () => {
      for (const photo of photosRef.current) releaseComposerPhoto(photo);
    },
    [],
  );

  const ownReview = useMemo(
    () => (user ? reviews.find((review) => review.user_id === user.id) ?? null : null),
    [reviews, user],
  );

  /* 내 리뷰가 있으면 작성 칸을 그 내용으로 채워 '수정' 모드로, 없으면 비웁니다 */
  const ownReviewId = ownReview?.id ?? null;
  useEffect(() => {
    if (ownReview) {
      setRating(ownReview.rating);
      setContent(ownReview.content);
    } else {
      setRating(0);
      setContent('');
    }
    setPhotos((prev) => {
      for (const photo of prev) releaseComposerPhoto(photo);
      return ownReview ? ownReview.photo_urls.map(existingComposerPhoto) : [];
    });
    setPhotoError(null);
    setConfirmingDelete(false);
    setFormError(null);
    // ownReview 내용이 아니라 '어떤 리뷰인지'가 바뀔 때만 칸을 다시 채웁니다(입력 중 덮어쓰기 방지)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownReviewId, user?.id]);

  const canWrite = Boolean(user) && (eligible || Boolean(ownReview));
  const trimmedContent = content.trim();
  const averageText = formatAverageRating(stats);
  const reviewCount = stats?.count ?? reviews.length;

  /** 사진 목록을 서버에 저장된 공개 URL 목록으로 맞춥니다 (미리보기 blob URL 정리 포함) */
  const syncPhotosToUrls = (urls: string[]) => {
    setPhotos((prev) => {
      for (const photo of prev) releaseComposerPhoto(photo);
      return urls.slice(0, MAX_REVIEW_PHOTOS).map(existingComposerPhoto);
    });
    setPhotoError(null);
  };

  /** 고른 사진을 브라우저에서 자동 압축해 미리보기로 추가 (최대 3장) */
  const handlePhotoSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const selected = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (selected.length === 0) return;
    setPhotoError(null);
    const maxMessage = `사진은 최대 ${MAX_REVIEW_PHOTOS}장까지 첨부할 수 있어요.`;
    const remaining = MAX_REVIEW_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(maxMessage);
      return;
    }
    const problems: string[] = [];
    const accepted: File[] = [];
    for (const file of selected) {
      if (accepted.length >= remaining) {
        if (!problems.includes(maxMessage)) problems.push(maxMessage);
        break;
      }
      if (!isAcceptedReviewImageFile(file)) {
        problems.push(`사진 파일(JPG·PNG·WebP·HEIC)만 첨부할 수 있어요. (${file.name})`);
        continue;
      }
      if (file.size > REVIEW_PHOTO_MAX_INPUT_BYTES) {
        problems.push('사진 한 장은 30MB 이하만 첨부할 수 있어요.');
        continue;
      }
      accepted.push(file);
    }
    if (accepted.length === 0) {
      setPhotoError(problems.length ? problems.join(' ') : null);
      return;
    }
    setCompressingPhotos(true);
    try {
      const compressed: { file: File; result: CompressedReviewPhoto }[] = [];
      for (const file of accepted) {
        try {
          compressed.push({ file, result: await compressReviewImage(file) });
        } catch {
          problems.push(`${REVIEW_PHOTO_COMPRESS_ERROR} (${file.name})`);
        }
      }
      if (compressed.length > 0) {
        setPhotos((prev) => {
          const room = Math.max(0, MAX_REVIEW_PHOTOS - prev.length);
          const added: ComposerPhoto[] = compressed.slice(0, room).map(({ file, result }) => ({
            id: newComposerPhotoId(),
            previewUrl: URL.createObjectURL(result.blob),
            blob: result.blob,
            contentType: result.contentType,
            extension: result.extension,
            size: result.size,
            originalSize: result.originalSize || file.size,
            name: file.name,
            uploadedPath: null,
          }));
          return [...prev, ...added];
        });
      }
      setPhotoError(problems.length ? problems.join(' ') : null);
    } finally {
      setCompressingPhotos(false);
    }
  };

  const handlePhotoRemove = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((photo) => photo.id === id);
      if (!target) return prev;
      releaseComposerPhoto(target);
      if (target.uploadedPath) void removeReviewPhotos([target.uploadedPath]);
      return prev.filter((photo) => photo.id !== id);
    });
    setPhotoError(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (!user) {
      void signInWithKakao(currentLoginPath());
      return;
    }
    if (rating < 1 || rating > 5) {
      setFormError('별점을 먼저 선택해 주세요.');
      return;
    }
    if (trimmedContent.length < MIN_CONTENT_LENGTH) {
      setFormError(`리뷰 내용은 ${MIN_CONTENT_LENGTH}자 이상 적어 주세요.`);
      return;
    }
    if (trimmedContent.length > MAX_CONTENT_LENGTH) {
      setFormError(`리뷰 내용은 ${MAX_CONTENT_LENGTH}자 이하로 적어 주세요.`);
      return;
    }
    if (compressingPhotos) {
      setFormError('사진을 압축하는 중이에요. 잠시만 기다려 주세요.');
      return;
    }
    if (photos.length > MAX_REVIEW_PHOTOS) {
      setFormError(`사진은 최대 ${MAX_REVIEW_PHOTOS}장까지 첨부할 수 있어요.`);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      // 1) 새 사진(압축된 blob)을 Storage review-images 에 올립니다 — 진행 상황을 버튼에 표시
      const pendingPhotos = photos.filter((photo) => photo.blob);
      let preparedPhotos = photos;
      if (pendingPhotos.length > 0) {
        setUploadProgress({ done: 0, total: pendingPhotos.length });
        const upload = await uploadReviewPhotos(
          user.id,
          vendor.id,
          pendingPhotos.map((photo) => ({
            blob: photo.blob as Blob,
            contentType: photo.contentType || 'image/webp',
            extension: photo.extension || 'webp',
          })),
          (done, total) => setUploadProgress({ done, total }),
        );
        if (upload.error || upload.urls.length !== pendingPhotos.length) {
          setFormError(upload.error ?? REVIEW_PHOTO_UPLOAD_ERROR);
          return; // 입력한 내용·사진 미리보기는 그대로 남아 있어요
        }
        // 올라간 사진은 공개 URL 로 바꿔 둡니다 — 저장이 실패해도 다시 올리지 않아요
        let uploadedIndex = 0;
        preparedPhotos = photos.map((photo) => {
          if (!photo.blob) return photo;
          const index = uploadedIndex;
          uploadedIndex += 1;
          const previewUrl = upload.urls[index];
          if (photo.previewUrl.startsWith('blob:')) URL.revokeObjectURL(photo.previewUrl);
          return { ...photo, previewUrl, blob: null, uploadedPath: upload.paths[index] ?? null };
        });
        setPhotos(preparedPhotos);
        setUploadProgress(null);
      }
      const photoUrls = preparedPhotos.map((photo) => photo.previewUrl).slice(0, MAX_REVIEW_PHOTOS);

      // 2) 리뷰 저장 (사진은 photo_urls 배열로)
      if (ownReview) {
        const result = await updateReview(ownReview.id, user.id, { rating, content: trimmedContent, photoUrls });
        if (!result.review) {
          setFormError(result.error ?? '리뷰를 수정하지 못했어요. 잠시 후 다시 시도해 주세요.');
          if (result.tableMissing) setTableMissing(true);
          return;
        }
        const updated = result.review;
        const next = reviews.map((review) => (review.id === updated.id ? updated : review));
        setReviews(next);
        setStats(computeReviewStats(next));
        if (result.photoSkipped) {
          const leftoverPaths = preparedPhotos
            .map((photo) => photo.uploadedPath)
            .filter((path): path is string => Boolean(path));
          if (leftoverPaths.length > 0) void removeReviewPhotos(leftoverPaths);
          syncPhotosToUrls(updated.photo_urls);
          setNotice('리뷰는 저장했어요. 사진은 Supabase SQL 실행 후 첨부할 수 있어요.');
        } else {
          syncPhotosToUrls(updated.photo_urls);
          setNotice('리뷰를 수정했어요.');
        }
      } else {
        const result = await createReview({
          vendorId: vendor.id,
          userId: user.id,
          userName: user.nickname || null,
          couponClaimId: claimId,
          rating,
          content: trimmedContent,
          photoUrls,
        });
        if (!result.review) {
          setFormError(result.error ?? '리뷰를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
          if (result.tableMissing) setTableMissing(true);
          if (result.code === '23505') void load();
          return;
        }
        const created = result.review;
        const next = [created, ...reviews.filter((review) => review.id !== created.id)].sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        );
        setReviews(next);
        setStats(computeReviewStats(next));
        if (result.photoSkipped) {
          const leftoverPaths = preparedPhotos
            .map((photo) => photo.uploadedPath)
            .filter((path): path is string => Boolean(path));
          if (leftoverPaths.length > 0) void removeReviewPhotos(leftoverPaths);
          syncPhotosToUrls(created.photo_urls);
          setNotice('리뷰는 저장했어요. 사진은 Supabase SQL 실행 후 첨부할 수 있어요.');
        } else {
          syncPhotosToUrls(created.photo_urls);
          setNotice('방문 인증 리뷰를 등록했어요. 소중한 후기 감사합니다!');
        }
      }
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  const handleDelete = async () => {
    if (!user || !ownReview || deleting) return;
    setDeleting(true);
    setFormError(null);
    try {
      const result = await deleteReview(ownReview.id, user.id);
      if (result.error) {
        setFormError(result.error);
        return;
      }
      const next = reviews.filter((review) => review.id !== ownReview.id);
      setReviews(next);
      setStats(computeReviewStats(next));
      setConfirmingDelete(false);
      setNotice('리뷰를 삭제했어요.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section
      data-testid="review-section"
      aria-label="방문 인증 리뷰"
      className={
        embedded
          ? `border-t border-line pt-5 ${className}`
          : `rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6 ${className}`
      }
    >
      {/* 헤더: 제목 + 평균 별점·개수 + '쿠폰 사용 고객 전용' 배지 */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold tracking-wide text-brass-ink">진짜 다녀온 고객의 후기</p>
          <h2 className="mt-1 font-serif text-[21px] font-bold leading-snug tracking-tight text-[#3D1C02] sm:text-[23px]">
            방문 인증 리뷰
          </h2>
        </div>
        <div
          data-testid="review-summary"
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#D4A017]/40 bg-[#FFF8E6] px-3 py-1.5"
        >
          <IconStar className="h-4 w-4 text-[#D4A017]" />
          <span data-testid="review-average" className="text-[14px] font-bold tabular-nums leading-none text-[#7A4E00]">
            {averageText ?? '–'}
          </span>
          <span aria-hidden="true" className="h-3 w-px bg-[#D4A017]/35" />
          <span data-testid="review-count" className="text-[12px] font-semibold tabular-nums leading-none text-ink/60">
            {reviewCount}건
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          data-testid="review-exclusive-badge"
          className="inline-flex h-6 items-center gap-1 rounded-full bg-brass-wash px-2.5 text-[11.5px] font-bold text-brass-ink"
        >
          <IconCheck className="h-3.5 w-3.5" aria-hidden="true" />
          쿠폰 사용 고객 전용
        </span>
        <p className="text-[12px] leading-relaxed text-ink/50">
          이 매장의 제휴 쿠폰을 사용 완료한 고객만 리뷰를 남길 수 있어요.
        </p>
      </div>

      {/* 리뷰 테이블이 아직 없을 때 (SQL 실행 전) — 조용한 빈 상태 */}
      {tableMissing && loadState !== 'loading' ? (
        <div
          data-testid="review-empty"
          className="mt-5 rounded-[22px] border border-dashed border-line-strong bg-ivory/60 px-4 py-6 text-center"
        >
          <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-brass-wash text-brass">
            <IconStar className="h-5 w-5" />
          </span>
          <p className="mt-2.5 text-[14px] font-semibold text-[#3D1C02]">아직 방문 인증 리뷰가 없어요.</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink/50">방문 인증 리뷰를 준비하고 있어요.</p>
        </div>
      ) : loadState === 'error' ? (
        <div
          role="alert"
          data-testid="review-load-error"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <span>리뷰를 불러오지 못했어요.</span>
          <button type="button" data-testid="review-retry" onClick={() => void load()} className={smallGhostBtn}>
            <IconRefresh className="h-3.5 w-3.5" />
            다시 시도
          </button>
        </div>
      ) : (
        <>
          {/* 작성 칸 — 쿠폰 사용 완료 고객(또는 이미 리뷰를 남긴 본인)에게만 */}
          {canWrite ? (
            <form
              data-testid="review-composer"
              onSubmit={handleSubmit}
              className="mt-4 rounded-[22px] border border-[#D4A017]/40 bg-[#FFF8E6]/70 p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[#7A4E00]">
                  <IconCheck className="h-4 w-4" aria-hidden="true" />
                  {ownReview ? '내가 남긴 방문 인증 리뷰' : '방문 인증 완료 — 리뷰를 남겨 주세요'}
                </p>
                <div
                  role="radiogroup"
                  aria-label="별점 선택"
                  data-testid="review-star-group"
                  className="inline-flex items-center gap-0.5"
                >
                  {STAR_VALUES.map((star) => {
                    const active = star <= rating;
                    return (
                      <button
                        key={star}
                        type="button"
                        role="radio"
                        aria-checked={rating === star}
                        aria-label={`별점 ${star}점`}
                        data-testid={`review-star-${star}`}
                        onClick={() => {
                          setRating(star);
                          setFormError(null);
                        }}
                        className="grid h-9 w-9 place-items-center rounded-full transition hover:bg-white active:scale-95"
                      >
                        <span aria-hidden="true" className={`text-[22px] leading-none ${active ? 'text-[#D4A017]' : 'text-ink/20'}`}>
                          ★
                        </span>
                      </button>
                    );
                  })}
                  <span className="ml-1 w-6 text-center text-[12.5px] font-bold tabular-nums text-[#7A4E00]" aria-live="polite">
                    {rating > 0 ? rating : ''}
                  </span>
                </div>
              </div>

              <label htmlFor={`review-content-${vendor.id}`} className="sr-only">
                리뷰 내용
              </label>
              <textarea
                id={`review-content-${vendor.id}`}
                data-testid="review-textarea"
                value={content}
                onChange={(event) => {
                  setContent(event.target.value);
                  if (formError) setFormError(null);
                }}
                rows={4}
                maxLength={MAX_CONTENT_LENGTH}
                placeholder="매장 방문 경험을 5자 이상 적어 주세요. (예: 상담이 친절하고 수선도 꼼꼼했어요)"
                className="mt-3 w-full resize-y rounded-2xl border border-line-strong bg-white px-4 py-3 text-[16px] leading-relaxed text-ink placeholder:text-ink/35 transition focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25 sm:text-[14px]"
              />
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-[11.5px] tabular-nums text-ink/45">
                  {trimmedContent.length}/{MAX_CONTENT_LENGTH}자 · 최소 {MIN_CONTENT_LENGTH}자
                </span>
                <span className="text-[11.5px] text-ink/45">닉네임은 첫 글자만 보여요</span>
              </div>

              {/* 사진 첨부 — 브라우저 자동 압축(긴 변 1200px WebP) 후 최대 3장 */}
              <div className="mt-3 rounded-2xl border border-[#D4A017]/30 bg-white/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12.5px] font-bold text-[#7A4E00]">
                    사진 첨부 <span className="font-medium text-ink/50">(선택 · 최대 {MAX_REVIEW_PHOTOS}장)</span>
                  </p>
                  <span
                    data-testid="review-photo-count"
                    className="text-[11.5px] font-semibold tabular-nums text-ink/45"
                  >
                    {photos.length}/{MAX_REVIEW_PHOTOS}
                  </span>
                </div>
                <input
                  ref={photoInputRef}
                  id={`review-photo-input-${vendor.id}`}
                  type="file"
                  accept={REVIEW_PHOTO_ACCEPT}
                  multiple
                  data-testid="review-photo-input"
                  onChange={(event) => void handlePhotoSelect(event)}
                  className="sr-only"
                  tabIndex={-1}
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="review-photo-add"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={photos.length >= MAX_REVIEW_PHOTOS || compressingPhotos || submitting}
                    className={smallGhostBtn}
                  >
                    <IconPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    {compressingPhotos
                      ? '사진 압축 중…'
                      : photos.length >= MAX_REVIEW_PHOTOS
                        ? '사진 3장 첨부됨'
                        : '사진 추가'}
                  </button>
                  <span className="text-[11.5px] leading-relaxed text-ink/45">
                    고르면 긴 변 1200px WebP 로 자동 압축돼요
                  </span>
                </div>
                {photos.length > 0 ? (
                  <ul
                    data-testid="review-photo-previews"
                    aria-label="첨부한 리뷰 사진 미리보기"
                    className="mt-2.5 grid grid-cols-3 gap-2"
                  >
                    {photos.map((photo, index) => (
                      <li
                        key={photo.id}
                        data-testid="review-photo-preview"
                        className="relative aspect-square overflow-hidden rounded-xl border border-line-strong bg-white"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.previewUrl}
                          alt={`첨부한 리뷰 사진 ${index + 1}`}
                          className="h-full w-full object-cover"
                        />
                        {photo.blob ? (
                          <span className="pointer-events-none absolute bottom-1 left-1 rounded-full bg-ink/75 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ivory">
                            {Math.max(1, Math.round(photo.size / 1024))}KB
                          </span>
                        ) : null}
                        <button
                          type="button"
                          data-testid="review-photo-remove"
                          aria-label={`첨부한 리뷰 사진 ${index + 1} 삭제`}
                          onClick={() => handlePhotoRemove(photo.id)}
                          disabled={submitting}
                          className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-ink/85 text-[14px] leading-none text-ivory shadow-card transition hover:bg-ink active:scale-95 disabled:opacity-50"
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {photoError ? (
                  <p
                    role="alert"
                    data-testid="review-photo-error"
                    className="mt-2 text-[12px] font-medium leading-relaxed text-red-700"
                  >
                    {photoError}
                  </p>
                ) : null}
              </div>

              {formError ? (
                <p role="alert" data-testid="review-form-error" className="mt-2.5 text-[12.5px] font-medium text-red-700">
                  {formError}
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  data-testid="review-submit"
                  disabled={submitting || deleting}
                  className={`${primaryBtn} min-w-[118px] flex-1 sm:flex-none`}
                >
                  {submitting
                    ? uploadProgress
                      ? `사진 올리는 중… (${uploadProgress.done}/${uploadProgress.total})`
                      : '저장 중…'
                    : ownReview
                      ? '리뷰 수정'
                      : '리뷰 등록'}
                </button>
                {ownReview ? (
                  confirmingDelete ? (
                    <span className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="review-delete-confirm"
                        onClick={() => void handleDelete()}
                        disabled={deleting}
                        className="inline-flex h-11 items-center justify-center rounded-full bg-red-700 px-4 text-[13px] font-semibold text-white transition hover:bg-red-800 active:scale-[0.98] disabled:opacity-50"
                      >
                        {deleting ? '삭제 중…' : '정말 삭제'}
                      </button>
                      <button
                        type="button"
                        data-testid="review-delete-cancel"
                        onClick={() => setConfirmingDelete(false)}
                        disabled={deleting}
                        className={ghostBtn}
                      >
                        취소
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid="review-delete"
                      onClick={() => setConfirmingDelete(true)}
                      disabled={submitting}
                      className="inline-flex h-11 items-center justify-center rounded-full border border-red-200 bg-white px-4 text-[13px] font-semibold text-red-700 transition hover:bg-red-50 active:scale-[0.98] disabled:opacity-50"
                    >
                      리뷰 삭제
                    </button>
                  )
                ) : null}
              </div>
              {notice ? (
                <p role="status" data-testid="review-notice" className="mt-2.5 text-[12.5px] font-medium text-brass-ink">
                  {notice}
                </p>
              ) : null}
            </form>
          ) : (
            <div
              data-testid="review-restricted-note"
              className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-[22px] border border-line bg-ivory/60 px-4 py-3 text-[12.5px] leading-relaxed text-ink/60"
            >
              <IconInfo className="h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
              <span>이 매장의 제휴 쿠폰을 사용 완료한 고객만 리뷰를 남길 수 있어요.</span>
              {!user && !authLoading ? (
                <button
                  type="button"
                  data-testid="review-login-link"
                  onClick={() => void signInWithKakao(currentLoginPath())}
                  className="font-semibold text-brass-ink underline underline-offset-2 transition hover:text-[#5C3B00]"
                >
                  로그인
                </button>
              ) : null}
              {user && hasActiveCoupon ? (
                <span data-testid="review-coupon-hint" className="font-semibold text-brass-ink">
                  위의 쿠폰을 받아 매장에서 사용 완료하면 리뷰를 남길 수 있어요.
                </span>
              ) : null}
              {checkingEligibility ? <span className="text-ink/35">확인 중…</span> : null}
            </div>
          )}

          {/* 공개 리뷰 목록 */}
          {loadState === 'loading' && reviews.length === 0 ? (
            <div className="mt-5 space-y-2.5" aria-hidden="true">
              {[0, 1].map((index) => (
                <div key={index} className="rounded-[22px] border border-line bg-white/70 p-4">
                  <span className="block h-3 w-24 animate-pulse rounded-full bg-brass-wash" />
                  <span className="mt-3 block h-4 w-full animate-pulse rounded-full bg-brass-wash/70" />
                  <span className="mt-2 block h-4 w-2/3 animate-pulse rounded-full bg-brass-wash/70" />
                </div>
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <div
              data-testid="review-empty"
              className="mt-5 rounded-[22px] border border-dashed border-line-strong bg-ivory/60 px-4 py-6 text-center"
            >
              <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-brass-wash text-brass">
                <IconStar className="h-5 w-5" />
              </span>
              <p className="mt-2.5 text-[14px] font-semibold text-[#3D1C02]">아직 방문 인증 리뷰가 없어요.</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink/50">
                이 매장의 제휴 쿠폰을 사용한 첫 고객이 되어 보세요.
              </p>
            </div>
          ) : (
            <ul data-testid="review-list" className="mt-5 space-y-2.5" aria-label="방문 인증 리뷰 목록">
              {reviews.map((review) => {
                const isMine = Boolean(user) && review.user_id === user?.id;
                return (
                  <li
                    key={review.id}
                    data-testid="review-card"
                    className={`rounded-[22px] border p-4 sm:p-5 ${
                      isMine ? 'border-brass/45 bg-[#FFFDF6]' : 'border-line bg-white/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StarRow value={review.rating} label={`별점 ${review.rating}점 (5점 만점)`} />
                        <span
                          data-testid="review-verified-badge"
                          className="inline-flex h-5 items-center gap-0.5 rounded-full bg-[#EAF7EF] px-2 text-[10.5px] font-bold text-[#1F7A45]"
                        >
                          <IconCheck className="h-3 w-3" aria-hidden="true" />
                          방문 인증
                        </span>
                        {isMine ? (
                          <span className="inline-flex h-5 items-center rounded-full bg-brass-wash px-2 text-[10.5px] font-bold text-brass-ink">
                            내 리뷰
                          </span>
                        ) : null}
                      </div>
                      <span className="text-[11.5px] tabular-nums text-ink/45">{formatReviewDate(review.created_at)}</span>
                    </div>
                    <p className="mt-2.5 whitespace-pre-line break-words text-[14px] leading-relaxed text-ink/85">
                      {review.content}
                    </p>
                    {review.photo_urls.length > 0 ? (
                      <ReviewPhotoStrip urls={review.photo_urls} variant="card" className="mt-3" />
                    ) : null}
                    <p className="mt-2 text-[12px] font-medium text-ink/45">{maskNickname(review.user_name)}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
