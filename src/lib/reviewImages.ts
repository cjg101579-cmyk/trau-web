/**
 * 방문 인증 리뷰 사진 — 브라우저 자동 압축 + Supabase Storage `review-images` 업로드.
 *
 * - 고객이 고른 사진(JPG·PNG·WebP·HEIC)을 브라우저 `<canvas>` 로 긴 변 1200px · WebP 품질 0.8 로
 *   압축합니다(보통 100~250KB, 목표 300KB 이하). WebP 인코딩을 지원하지 않는 브라우저는 JPEG 로 폴백합니다.
 * - 압축한 사진은 `review-images/{user.id}/{vendorId}/{timestamp}-{i}.{webp|jpg}` 경로로 올라가고,
 *   공개 URL 을 돌려줍니다. (Supabase SQL: supabase/reviews.sql — 버킷·RLS 포함)
 * - 어디서 실패해도 절대 throw 하지 않고, 화면에 보여 줄 안내 문구(error)를 돌려줍니다.
 */
import { getSupabase } from './supabase';

export const REVIEW_PHOTO_BUCKET = 'review-images';
export const MAX_REVIEW_PHOTOS = 3;
export const REVIEW_PHOTO_MAX_EDGE = 1200;
export const REVIEW_PHOTO_QUALITY = 0.8;
/** 이 크기 이하면 품질 0.8 그대로 사용하고, 넘으면 0.72 → 0.64 → 0.56 순으로 낮춰 맞춥니다 */
export const REVIEW_PHOTO_TARGET_BYTES = 300 * 1024;
/** 원본 파일 안전 상한 (아이폰 HEIC 원본도 대부분 이 안) */
export const REVIEW_PHOTO_MAX_INPUT_BYTES = 30 * 1024 * 1024;
/** <input type="file" accept> — 아이폰 HEIC 포함 */
export const REVIEW_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';

const QUALITY_STEPS = [REVIEW_PHOTO_QUALITY, 0.72, 0.64, 0.56] as const;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);

export const REVIEW_PHOTO_UPLOAD_ERROR =
  '사진 업로드에 실패했어요. 잠시 후 다시 시도하거나 사진 없이 저장해 주세요.';
export const REVIEW_PHOTO_COMPRESS_ERROR =
  '이 사진은 불러올 수 없어요. JPG·PNG·WebP 사진으로 다시 시도해 주세요.';

export interface CompressedReviewPhoto {
  blob: Blob;
  contentType: 'image/webp' | 'image/jpeg';
  extension: 'webp' | 'jpg';
  /** 압축 후 픽셀 크기 */
  width: number;
  height: number;
  /** 압축 전 원본 용량 (bytes) */
  originalSize: number;
  /** 압축 후 용량 (bytes) */
  size: number;
  /** 실제로 사용한 품질 (0.8 이 기본, 크면 조금씩 낮춤) */
  quality: number;
}

export interface ReviewPhotoUploadInput {
  blob: Blob;
  contentType: string;
  extension: string;
}

export interface ReviewPhotoUploadResult {
  /** 업로드된 사진의 공개 URL (성공 순서대로) */
  urls: string[];
  /** 업로드된 객체 경로 (정리용) */
  paths: string[];
  error: string | null;
  code?: string | null;
}

function fileExtensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return '';
  return name.slice(dot + 1).toLowerCase();
}

/** 고른 사진 파일이 첨부를 받아 주는 형식인지 (JPG·PNG·WebP·HEIC) */
export function isAcceptedReviewImageFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  if (ALLOWED_MIME.has(type)) return true;
  // 일부 브라우저·기기는 HEIC 의 MIME 을 비우거나 octet-stream 으로 줍니다 → 확장자로도 확인
  return ALLOWED_EXTENSIONS.has(fileExtensionOf(file.name || ''));
}

type DecodedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
};

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        dispose: () => bitmap.close(),
      };
    } catch {
      /* HEIC 등 — 아래 <img> 폴백 시도 */
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.decoding = 'async';
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('decode-failed'));
      element.src = objectUrl;
    });
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error('decode-empty');
    return {
      source: image,
      width,
      height,
      dispose: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * 사진 1장을 브라우저에서 자동 압축합니다.
 * 긴 변 최대 1200px, WebP 품질 0.8(없으면 JPEG), 300KB 넘으면 품질을 조금씩 낮춥니다.
 * 실패하면 Error 를 던집니다 — 호출한 쪽에서 REVIEW_PHOTO_COMPRESS_ERROR 안내를 보여 주세요.
 */
export async function compressReviewImage(file: File): Promise<CompressedReviewPhoto> {
  const decoded = await decodeImage(file);
  try {
    const longest = Math.max(decoded.width, decoded.height);
    if (!longest) throw new Error('decode-empty');
    const scale = Math.min(1, REVIEW_PHOTO_MAX_EDGE / longest);
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas-unavailable');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // 투명 PNG 를 JPEG 로 폴백할 때를 대비해 흰 바탕 위에 그립니다
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);

    let contentType: 'image/webp' | 'image/jpeg' = 'image/webp';
    let extension: 'webp' | 'jpg' = 'webp';
    let quality: number = REVIEW_PHOTO_QUALITY;
    let blob: Blob | null = null;

    // 1) WebP 먼저 시도 — WebP 인코딩이 없으면 브라우저가 PNG 를 돌려주므로 type 을 확인하고 JPEG 로 폴백
    for (const step of QUALITY_STEPS) {
      const candidate = await canvasToBlob(canvas, 'image/webp', step);
      if (!candidate || candidate.type !== 'image/webp') {
        blob = null;
        break;
      }
      blob = candidate;
      quality = step;
      if (candidate.size <= REVIEW_PHOTO_TARGET_BYTES) break;
    }

    // 2) WebP 미지원 브라우저 → JPEG
    if (!blob) {
      contentType = 'image/jpeg';
      extension = 'jpg';
      for (const step of QUALITY_STEPS) {
        const candidate = await canvasToBlob(canvas, 'image/jpeg', step);
        if (candidate && candidate.size > 0) {
          blob = candidate;
          quality = step;
          if (candidate.size <= REVIEW_PHOTO_TARGET_BYTES) break;
        }
      }
    }

    if (!blob) throw new Error('encode-failed');
    return {
      blob,
      contentType,
      extension,
      width,
      height,
      originalSize: file.size,
      size: blob.size,
      quality,
    };
  } finally {
    decoded.dispose();
  }
}

function safeFolderSegment(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned || 'unknown';
}

function describeUploadError(error: { message?: string | null; statusCode?: string | number | null } | null): string {
  const message = (error?.message ?? '').toLowerCase();
  const status = String(error?.statusCode ?? '');
  if (message.includes('bucket not found') || status === '404' || message.includes('bucket')) {
    return '리뷰 사진 저장소가 아직 준비되지 않았어요. 사진 없이 저장하거나 잠시 후 다시 시도해 주세요.';
  }
  if (message.includes('row-level security') || message.includes('not authorized') || status === '403' || status === '401') {
    return '사진을 올릴 권한이 없어요. 방문 인증(쿠폰 사용 완료) 고객만 사진을 첨부할 수 있어요.';
  }
  if (message.includes('maximum allowed size') || message.includes('too large') || message.includes('payload too large')) {
    return '사진 용량이 너무 커요. 다른 사진으로 다시 시도해 주세요.';
  }
  if (message.includes('mime') || message.includes('content type')) {
    return '지원하지 않는 사진 형식이에요. JPG·PNG·WebP 사진을 올려 주세요.';
  }
  return REVIEW_PHOTO_UPLOAD_ERROR;
}

/**
 * 압축된 리뷰 사진을 `review-images/{userId}/{vendorId}/{Date.now()}-{i}.{ext}` 로 올리고
 * 공개 URL 목록을 돌려줍니다. 절대 throw 하지 않습니다.
 */
export async function uploadReviewPhotos(
  userId: string,
  vendorId: string,
  photos: ReviewPhotoUploadInput[],
  onProgress?: (done: number, total: number) => void,
): Promise<ReviewPhotoUploadResult> {
  const urls: string[] = [];
  const paths: string[] = [];
  if (photos.length === 0) return { urls, paths, error: null };
  if (!userId) return { urls, paths, error: '로그인 정보를 확인할 수 없어요. 다시 로그인해 주세요.' };
  try {
    const supabase = getSupabase();
    const bucket = supabase.storage.from(REVIEW_PHOTO_BUCKET);
    const stamp = Date.now();
    const userFolder = safeFolderSegment(userId);
    const vendorFolder = safeFolderSegment(vendorId);
    for (let index = 0; index < photos.length; index += 1) {
      const photo = photos[index];
      const path = `${userFolder}/${vendorFolder}/${stamp}-${index}.${photo.extension}`;
      const { error } = await bucket.upload(path, photo.blob, {
        cacheControl: '31536000',
        upsert: false,
        contentType: photo.contentType,
      });
      if (error) {
        return { urls, paths, error: describeUploadError(error), code: null };
      }
      const { data } = bucket.getPublicUrl(path);
      if (!data?.publicUrl) {
        return { urls, paths, error: REVIEW_PHOTO_UPLOAD_ERROR, code: null };
      }
      urls.push(data.publicUrl);
      paths.push(path);
      onProgress?.(index + 1, photos.length);
    }
    return { urls, paths, error: null };
  } catch {
    return { urls, paths, error: REVIEW_PHOTO_UPLOAD_ERROR, code: null };
  }
}

/** 업로드해 둔 사진 정리 (저장이 취소·실패했을 때의 최선 노력 — 실패해도 조용히 넘어감) */
export async function removeReviewPhotos(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    await getSupabase().storage.from(REVIEW_PHOTO_BUCKET).remove(paths);
  } catch {
    /* 정리 실패는 무시 — 리뷰 저장과 무관 */
  }
}
