'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';
import { replaceUrlSilently } from '@/lib/nav';
import { getSupabase } from '@/lib/supabase';

export interface AuthUser {
  id: string;
  nickname: string;
  avatarUrl: string | null;
  /** Supabase Auth user.email — 관리자(/admin) 판별에 사용합니다 (없으면 null) */
  email: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  error: string | null;
  /** redirectPath: 로그인 후 돌아올 경로 (기본 '/') */
  signInWithKakao: (redirectPath?: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** 카카오 user_metadata 에서 닉네임·프로필 이미지를 꺼낼 때 확인하는 키 순서 */
const NICKNAME_KEYS = ['name', 'full_name', 'nickname', 'preferred_username'] as const;
const AVATAR_KEYS = ['avatar_url', 'picture'] as const;

function pickText(meta: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const value = meta[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function toAuthUser(user: User): AuthUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const nickname = pickText(meta, NICKNAME_KEYS) || (user.email ? user.email.split('@')[0] : '') || '회원';
  const avatarUrl = pickText(meta, AVATAR_KEYS) || null;
  return { id: user.id, nickname, avatarUrl, email: user.email ?? null };
}

/** 로그인 콜백 후 주소창에 남은 인증 파라미터(?code=..., ?state=..., ?error=...)를 정리합니다 */
const AUTH_URL_PARAMS = [
  'code',
  'state',
  'error',
  'error_code',
  'error_description',
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
  'token_type',
  'provider_token',
  'provider_refresh_token',
  'type',
] as const;

/**
 * 현재 화면 경로(쿼리 포함) — 카카오 로그인 후 이 화면으로 그대로 돌아오도록 redirectTo 에 넘깁니다.
 * 인증 콜백 파라미터(?code=..., ?state=...)는 제거하고, 해시 토큰도 정리합니다.
 */
export function currentLoginPath(): string {
  if (typeof window === 'undefined') return '/';
  const url = new URL(window.location.href);
  for (const key of AUTH_URL_PARAMS) url.searchParams.delete(key);
  if (/#.*(access_token|refresh_token|error_description|provider_token)=/.test(url.hash)) url.hash = '';
  const search = url.searchParams.toString();
  const path = `${url.pathname || '/'}${search ? `?${search}` : ''}${url.hash}`;
  return path.startsWith('/') ? path : '/';
}

function cleanAuthParamsFromUrl() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  let changed = false;
  for (const key of AUTH_URL_PARAMS) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  // implicit 흐름의 해시 토큰이 남아 있는 경우도 함께 정리
  if (/#.*(access_token|refresh_token|error_description|provider_token)=/.test(url.hash)) {
    url.hash = '';
    changed = true;
  }
  if (changed) {
    const query = url.searchParams.toString();
    replaceUrlSilently(`${url.pathname}${query ? `?${query}` : ''}${url.hash}`);
  }
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabase();
    let active = true;

    // detectSessionInUrl 이 켜져 있어 ?code=... 콜백 교환은 첫 세션 조회 전에 끝납니다.
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setUser(data.session?.user ? toAuthUser(data.session.user) : null);
        setLoading(false);
        cleanAuthParamsFromUrl();
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        cleanAuthParamsFromUrl();
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ? toAuthUser(session.user) : null);
      setLoading(false);
      if (session?.user) cleanAuthParamsFromUrl();
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signInWithKakao = useCallback(async (redirectPath?: string) => {
    setError(null);
    const requested = redirectPath ?? currentLoginPath();
    const safePath = requested.startsWith('/') ? requested : '/';
    try {
      // 카카오 비즈 앱 전환 전에는 account_email 스코프를 요청하면 KOE205 오류가 나므로
      // 프로필(닉네임·프로필 이미지)만 요청합니다.
      const { error: signInError } = await getSupabase().auth.signInWithOAuth({
        provider: 'kakao',
        options: {
          redirectTo: `${window.location.origin}${safePath}`,
          scopes: 'profile_nickname profile_image',
        },
      });
      if (signInError) {
        console.error('[auth] 카카오 로그인 시작 실패', signInError);
        setError('카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
    } catch (cause) {
      console.error('[auth] 카카오 로그인 시작 실패', cause);
      setError('카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    const supabase = getSupabase();
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
    } catch (cause) {
      // 서버와 통신하지 못해도 이 기기의 로그인 상태는 반드시 풀어 줍니다.
      console.warn('[auth] 서버 로그아웃 실패 — 로컬 세션만 정리합니다', cause);
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, error, signInWithKakao, signOut }),
    [user, loading, error, signInWithKakao, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 는 AuthProvider 안에서만 사용할 수 있습니다.');
  return context;
}
