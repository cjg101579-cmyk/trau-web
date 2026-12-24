import type { NaverMapRuntimeConfig } from './types';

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

  const siteUrl = (firstEnv('NEXT_PUBLIC_SITE_URL') || 'http://localhost:3000').replace(/\/+$/, '');
  return { keyId, keyParam, siteUrl };
}

export function getContactEmail(): string | null {
  const email = firstEnv('NEXT_PUBLIC_CONTACT_EMAIL');
  return email || null;
}

export function getSiteUrl(): string {
  return (firstEnv('NEXT_PUBLIC_SITE_URL') || 'http://localhost:3000').replace(/\/+$/, '');
}
