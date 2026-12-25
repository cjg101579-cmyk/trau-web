/**
 * 관리자(쿠폰 관리) 허용 계정.
 * - 카카오 로그인 → Supabase Auth 의 user.email 과 비교합니다.
 * - 이메일만 바꾸면 관리자가 바뀝니다. 실제 쓰기 보안은 Supabase RLS 정책
 *   (`auth.jwt() ->> 'email' = 'cjg101579@gmail.com'`)이 맡습니다. (supabase/coupons.sql)
 */
export const ADMIN_EMAILS: readonly string[] = ['cjg101579@gmail.com'];

function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase();
}

/** 이 이메일이 관리자 허용 목록에 있는지 */
export function isAdminEmail(email: string | null | undefined): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized) return false;
  return ADMIN_EMAILS.some((admin) => normalizeEmail(admin) === normalized);
}

/** 대표 관리자 계정 (안내 문구·SQL 정책과 같은 값) */
export const PRIMARY_ADMIN_EMAIL = ADMIN_EMAILS[0];
