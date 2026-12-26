-- ════════════════════════════════════════════════════════════════════════════
-- All That Planner · 올 댓 플래너 — /admin '회원' 탭용 관리자 전용 회원 목록 함수
--   public.get_admin_users()
--
-- 실행 방법
--   1) Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 SQL Editor
--   2) New query → 이 파일 전체를 복사해서 붙여 넣기 → Run
--   3) "Success. No rows returned" 가 나오면 끝. /admin → 회원 탭에서 확인합니다.
--
-- · 여러 번 실행해도 안전합니다 (create or replace / revoke / grant).
-- · 보안
--   - 함수 맨 앞에서 JWT 이메일이 관리자(cjg1015@nate.com)가 아니면 즉시 'forbidden' 예외.
--     → /admin 화면뿐 아니라 API 를 직접 호출해도 관리자 계정이 아니면 절대 실행되지 않습니다.
--   - 반환 컬럼은 최소한의 읽기 전용 정보만:
--       id, email, display_name, provider, created_at, last_sign_in_at,
--       favorites_count, coupon_claims_count
--     (비밀번호·토큰·전화번호·원본 메타데이터·내부 auth 컬럼은 절대 반환하지 않습니다)
--   - anon 에게는 실행 권한이 없습니다 (revoke). authenticated 만 실행 가능하며,
--     함수 안에서 다시 관리자 이메일을 확인합니다.
--   - security definer + search_path 고정으로 auth.users 를 안전하게 집계만 합니다.
--   - public.favorites / public.coupon_claims 가 아직 없어도 동작합니다 (없으면 0건으로 집계).
-- · 화면에서 보이는 숫자
--   - favorites_count: 이 회원이 찜한 매장 수 (public.favorites)
--   - coupon_claims_count: 이 회원이 받은 쿠폰 수 (public.coupon_claims)
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.get_admin_users()
returns table (
  id uuid,
  email text,
  display_name text,
  provider text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  favorites_count bigint,
  coupon_claims_count bigint
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  has_favorites boolean := to_regclass('public.favorites') is not null;
  has_claims    boolean := to_regclass('public.coupon_claims') is not null;
begin
  -- 1) 관리자 확인 — 맨 앞에서 즉시 차단 (API 직접 호출도 막힘)
  if coalesce(auth.jwt() ->> 'email', '') <> 'cjg1015@nate.com' then
    raise exception 'forbidden';
  end if;

  -- 2) 회원 목록 — 최소 컬럼만, 집계는 상관 서브쿼리로 (테이블이 없으면 0)
  if has_favorites and has_claims then
    return query
    select
      u.id,
      u.email::text as email,
      coalesce(
        nullif(u.raw_user_meta_data ->> 'name', ''),
        nullif(u.raw_user_meta_data ->> 'full_name', ''),
        nullif(u.raw_user_meta_data ->> 'nickname', ''),
        nullif(u.raw_user_meta_data ->> 'preferred_username', ''),
        ''
      )::text as display_name,
      coalesce(nullif(u.raw_app_meta_data ->> 'provider', ''), 'kakao')::text as provider,
      u.created_at,
      u.last_sign_in_at,
      (select count(*) from public.favorites f where f.user_id = u.id)::bigint as favorites_count,
      (select count(*) from public.coupon_claims cc where cc.user_id = u.id)::bigint as coupon_claims_count
    from auth.users u
    order by u.created_at desc;
  elsif has_favorites then
    return query
    select
      u.id,
      u.email::text as email,
      coalesce(
        nullif(u.raw_user_meta_data ->> 'name', ''),
        nullif(u.raw_user_meta_data ->> 'full_name', ''),
        nullif(u.raw_user_meta_data ->> 'nickname', ''),
        nullif(u.raw_user_meta_data ->> 'preferred_username', ''),
        ''
      )::text as display_name,
      coalesce(nullif(u.raw_app_meta_data ->> 'provider', ''), 'kakao')::text as provider,
      u.created_at,
      u.last_sign_in_at,
      (select count(*) from public.favorites f where f.user_id = u.id)::bigint as favorites_count,
      0::bigint as coupon_claims_count
    from auth.users u
    order by u.created_at desc;
  elsif has_claims then
    return query
    select
      u.id,
      u.email::text as email,
      coalesce(
        nullif(u.raw_user_meta_data ->> 'name', ''),
        nullif(u.raw_user_meta_data ->> 'full_name', ''),
        nullif(u.raw_user_meta_data ->> 'nickname', ''),
        nullif(u.raw_user_meta_data ->> 'preferred_username', ''),
        ''
      )::text as display_name,
      coalesce(nullif(u.raw_app_meta_data ->> 'provider', ''), 'kakao')::text as provider,
      u.created_at,
      u.last_sign_in_at,
      0::bigint as favorites_count,
      (select count(*) from public.coupon_claims cc where cc.user_id = u.id)::bigint as coupon_claims_count
    from auth.users u
    order by u.created_at desc;
  else
    return query
    select
      u.id,
      u.email::text as email,
      coalesce(
        nullif(u.raw_user_meta_data ->> 'name', ''),
        nullif(u.raw_user_meta_data ->> 'full_name', ''),
        nullif(u.raw_user_meta_data ->> 'nickname', ''),
        nullif(u.raw_user_meta_data ->> 'preferred_username', ''),
        ''
      )::text as display_name,
      coalesce(nullif(u.raw_app_meta_data ->> 'provider', ''), 'kakao')::text as provider,
      u.created_at,
      u.last_sign_in_at,
      0::bigint as favorites_count,
      0::bigint as coupon_claims_count
    from auth.users u
    order by u.created_at desc;
  end if;
end;
$$;

comment on function public.get_admin_users() is '관리자 전용 회원 목록 (최소 컬럼·집계만) — JWT 이메일 cjg1015@nate.com 만 실행 가능';

-- anon·public 에게는 실행 권한 없음. authenticated 만 실행 가능(함수 안에서 다시 관리자 확인).
revoke all on function public.get_admin_users() from public;
revoke all on function public.get_admin_users() from anon;
grant execute on function public.get_admin_users() to authenticated;

-- ── 확인용 (선택 — 관리자 세션에서만) ────────────────────────────────────────
-- select * from public.get_admin_users();
