import { getSupabase } from './supabase';

/**
 * 관리자(쿠폰 관리) 허용 계정.
 * - 카카오 로그인 → Supabase Auth 의 user.email 과 비교합니다.
 * - 이메일만 바꾸면 관리자가 바뀝니다. 실제 쓰기 보안은 Supabase RLS 정책
 *   (`auth.jwt() ->> 'email' = 'cjg1015@nate.com'`)이 맡습니다. (supabase/coupons.sql)
 */
export const ADMIN_EMAILS: readonly string[] = ['cjg1015@nate.com'];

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

/* ───────────────────────── /admin '회원' 탭 (public.get_admin_users) ───────────────────────── */

/** public.get_admin_users() 가 돌려주는 최소 읽기 전용 회원 정보 1행 */
export interface AdminUserRow {
  id: string;
  email: string | null;
  display_name: string | null;
  provider: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  favorites_count: number;
  coupon_claims_count: number;
}

export interface AdminUsersFetchResult {
  users: AdminUserRow[];
  /** get_admin_users() 함수가 아직 없을 때 (SQL 실행 전) */
  functionMissing: boolean;
  /** 관리자 계정이 아니어서 서버가 'forbidden' 으로 막았을 때 */
  forbidden: boolean;
  error: string | null;
}

type SupabaseErrorLike = { code?: string | null; message?: string | null } | null | undefined;

/** get_admin_users() RPC 가 아직 없는지 판별합니다. */
export function isAdminUsersFunctionMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST202' || code === '42883' || code === 'PGRST205') return true;
  if (message.includes('get_admin_users') && (message.includes('could not find') || message.includes('does not exist') || message.includes('schema cache'))) {
    return true;
  }
  return false;
}

/** 함수 맨 앞의 관리자 확인에서 막혔는지 (raise exception 'forbidden') */
export function isAdminUsersForbidden(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (message.includes('forbidden')) return true;
  return code === '42501' && message.includes('permission');
}

function normalizeCount(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Math.max(0, Math.trunc(Number(value)));
  return 0;
}

function normalizeAdminUserRow(row: unknown): AdminUserRow | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id : '';
  if (!id) return null;
  const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
  return {
    id,
    email: textOrNull(record.email),
    display_name: textOrNull(record.display_name),
    provider: textOrNull(record.provider),
    created_at: typeof record.created_at === 'string' ? record.created_at : '',
    last_sign_in_at: textOrNull(record.last_sign_in_at),
    favorites_count: normalizeCount(record.favorites_count),
    coupon_claims_count: normalizeCount(record.coupon_claims_count),
  };
}

/**
 * 관리자 전용 회원 목록 — Supabase RPC public.get_admin_users().
 * 절대 throw 하지 않습니다 — 실패하면 빈 목록 + 원인을 돌려줍니다.
 * (서버 함수가 JWT 이메일을 다시 확인하므로 비관리자 계정은 forbidden 으로 막힙니다)
 */
export async function fetchAdminUsers(): Promise<AdminUsersFetchResult> {
  try {
    const { data, error } = await getSupabase().rpc('get_admin_users');
    if (error) {
      const functionMissing = isAdminUsersFunctionMissing(error);
      const forbidden = isAdminUsersForbidden(error);
      return {
        users: [],
        functionMissing,
        forbidden,
        error: functionMissing || forbidden ? null : error.message || '회원 목록을 불러오지 못했어요.',
      };
    }
    const users: AdminUserRow[] = [];
    if (Array.isArray(data)) {
      for (const row of data) {
        const normalized = normalizeAdminUserRow(row);
        if (normalized) users.push(normalized);
      }
    }
    return { users, functionMissing: false, forbidden: false, error: null };
  } catch (cause) {
    return {
      users: [],
      functionMissing: false,
      forbidden: false,
      error: cause instanceof Error ? cause.message : '회원 목록을 불러오지 못했어요.',
    };
  }
}

