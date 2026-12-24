import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './env';

/**
 * 브라우저용 Supabase 싱글톤 클라이언트.
 * - 카카오 OAuth 는 PKCE 흐름으로 로그인 콜백(?code=...)을 자동 처리합니다.
 * - 세션은 localStorage 에 유지되고 토큰은 자동 갱신됩니다.
 * - 모듈 로드 시점이 아니라 처음 필요할 때 만들어 SSR 단계에서도 안전합니다.
 */
let browserClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!browserClient) {
    browserClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return browserClient;
}
