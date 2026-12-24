import type { NaverMapRuntimeConfig } from './types';

/** 환경변수가 없을 때 사용하는 기본 배포 주소 */
const DEFAULT_SITE_URL = 'https://trau-web-nine.vercel.app';

/** 입점·수정 문의 기본 수신 이메일 — NEXT_PUBLIC_CONTACT_EMAIL 로 언제든 바꿀 수 있습니다 */
const DEFAULT_CONTACT_EMAIL = 'cjg101579@gmail.com';

/**
 * Web3Forms 접수 키 (클라이언트용 폼 식별 키 — HTML hidden input 과 같은 공개 값).
 * NEXT_PUBLIC_WEB3FORMS_KEY 로 언제든 덮어쓸 수 있고, 비어 있으면 /contact 는 이메일·복사 폴백으로 동작합니다.
 */
export const WEB3FORMS_KEY = process.env.NEXT_PUBLIC_WEB3FORMS_KEY?.trim() || 'd0d84ffa-3cf5-47fc-bdda-d4418d6e480c';

/**
 * Supabase 프로젝트 주소 (클라이언트 공개 안전값).
 * NEXT_PUBLIC_SUPABASE_URL 이 있으면 우선 사용하고, 없으면 기본 프로젝트 주소를 씁니다.
 */
const DEFAULT_SUPABASE_URL = 'https://pymbgmaybznenkqyhuvv.supabase.co';

/**
 * Supabase Publishable Key (구 anon key — 클라이언트 공개 안전값).
 * NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY → NEXT_PUBLIC_SUPABASE_ANON_KEY → 기본값 순으로 사용합니다.
 * (Next.js 는 NEXT_PUBLIC_* 를 빌드 시 직접 치환하므로 각각 정적으로 읽습니다)
 */
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_pv9HwqhvXhELq31uvN9bsA_N3oBSEr3';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL;

export const SUPABASE_PUBLISHABLE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  DEFAULT_SUPABASE_PUBLISHABLE_KEY;

function firstEnv(...names: string[]): string {
  for (const name of names) {
    const value = process.env[name];
    if (value && value.trim()) return value.trim();
  }
  return '';
}

/**
 * 네이버 지도 JS API v3 설정.
 * - 새 콘솔 키: NAVER_MAP_KEY_ID (또는 NEXT_PUBLIC_NAVER_MAP_KEY_ID) → ncpKeyId
 * - 구 콘솔 키: NAVER_MAP_CLIENT_ID (또는 NEXT_PUBLIC_NAVER_MAP_CLIENT_ID) → ncpClientId
 * - NAVER_MAP_KEY_PARAM 으로 파라미터를 직접 강제할 수도 있습니다.
 */
export function getNaverMapConfig(): NaverMapRuntimeConfig {
  const keyIdValue = firstEnv('NAVER_MAP_KEY_ID', 'NEXT_PUBLIC_NAVER_MAP_KEY_ID');
  const clientIdValue = firstEnv('NAVER_MAP_CLIENT_ID', 'NEXT_PUBLIC_NAVER_MAP_CLIENT_ID');
  const keyId = keyIdValue || clientIdValue || null;

  const explicitParam = firstEnv('NAVER_MAP_KEY_PARAM');
  let keyParam: 'ncpKeyId' | 'ncpClientId';
  if (explicitParam === 'ncpClientId') keyParam = 'ncpClientId';
  else if (explicitParam === 'ncpKeyId') keyParam = 'ncpKeyId';
  else if (keyIdValue) keyParam = 'ncpKeyId';
  else if (clientIdValue) keyParam = 'ncpClientId';
  else keyParam = 'ncpKeyId';

  return { keyId, keyParam, siteUrl: getSiteUrl() };
}

export function getContactEmail(): string {
  return firstEnv('NEXT_PUBLIC_CONTACT_EMAIL') || DEFAULT_CONTACT_EMAIL;
}

function withProtocol(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

/**
 * 사이트 기본 URL.
 * NEXT_PUBLIC_SITE_URL → VERCEL_PROJECT_PRODUCTION_URL → 기본 배포 주소 순으로 사용합니다.
 * (Vercel 시스템 환경변수는 프로토콜 없이 오기 때문에 https:// 를 붙입니다)
 */
export function getSiteUrl(): string {
  const configured = firstEnv('NEXT_PUBLIC_SITE_URL', 'VERCEL_PROJECT_PRODUCTION_URL');
  return withProtocol(configured || DEFAULT_SITE_URL).replace(/\/+$/, '');
}
