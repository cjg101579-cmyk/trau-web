-- ════════════════════════════════════════════════════════════════════════════
-- All That Planner · 올 댓 플래너 — 쿠폰 보강 SQL (중복 사용 설정 + 받은 쿠폰 숨기기)
--
-- 실행 방법
--   1) Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 SQL Editor
--   2) New query → 이 파일 전체를 복사해서 붙여 넣기 → Run
--   3) "Success. No rows returned" 가 나오면 끝.
--
-- · 여러 번 실행해도 안전합니다 (if not exists / create or replace / drop trigger if exists).
-- · 먼저 supabase/coupons.sql 과 supabase/coupon_claims.sql 이 실행돼 있어야 합니다.
--
-- 이 파일이 하는 일
--   1) public.coupons.allow_stacking boolean not null default false
--      → false(기본) = 다른 쿠폰과 중복 사용 불가, true = 중복 사용 가능
--   2) public.coupon_claims.hidden_by_user_at timestamptz
--      → 고객이 /coupons 에서 '목록에서 숨기기'를 누르면 이 시각이 기록됩니다.
--        행은 그대로 남아 정산(사용 현황)·리뷰 자격(used_at)·중복 발급 방지에 계속 쓰입니다.
--   3) public.coupon_claims UPDATE 정책 + BEFORE UPDATE 트리거
--      → 고객(authenticated)은 자기 행만, 아래 두 가지만 바꿀 수 있습니다.
--        (a) used_at: null → 사용 시각 (한 번 정해지면 되돌리기 불가)
--        (b) hidden_by_user_at: null → 숨김 시각 (한 번 숨기면 되돌리기 불가)
--      → vendor_id · coupon_id · coupon_code · claimed_at · expires_at · 매장/쿠폰 스냅샷 등은
--        고객이 바꾸려 하면 트리거가 거부합니다. DELETE 정책·권한은 여전히 없습니다.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1) public.coupons — 다른 쿠폰과 중복 사용 가능 여부 ──────────────────────
alter table public.coupons
  add column if not exists allow_stacking boolean not null default false;

comment on column public.coupons.allow_stacking is
  '다른 쿠폰과 중복 사용 가능 여부 — false(기본) = 중복 사용 불가, true = 중복 사용 가능';

-- ── 2) public.coupon_claims — 고객이 목록에서 숨긴 시각 ──────────────────────
alter table public.coupon_claims
  add column if not exists hidden_by_user_at timestamptz;

comment on column public.coupon_claims.hidden_by_user_at is
  '고객이 받은 쿠폰함에서 목록 숨기기를 누른 시각 (null = 표시 중). 기록·정산은 그대로 보존';

-- ── 3) 고객 UPDATE 정책 — 자기 행이면 사용 완료·숨기기 모두 허용 ─────────────
-- (예전 "coupon_claims_redeem_own" 정책은 used_at is null 인 행만 UPDATE 할 수 있어
--  이미 사용 완료한 쿠폰을 숨길 수 없었습니다. 이 정책으로 대체합니다.)
drop policy if exists "coupon_claims_redeem_own" on public.coupon_claims;
drop policy if exists "coupon_claims_update_own" on public.coupon_claims;
create policy "coupon_claims_update_own"
  on public.coupon_claims
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ── 4) BEFORE UPDATE 트리거 — 고객은 used_at·hidden_by_user_at 만 한 방향으로 ──
-- · auth.uid() 가 없으면(SQL Editor·service_role 같은 서버 작업) 그대로 통과시켜
--   관리자가 Supabase 에서 기록을 바로잡을 수 있게 둡니다.
-- · 로그인 고객(auth.uid() = old.user_id)의 UPDATE 는 아래를 강제합니다.
--     - 불변 컬럼: id, user_id, user_name, user_email, coupon_id, vendor_id,
--                  vendor_name, coupon_title, coupon_code, claimed_at, expires_at
--     - used_at           : null → 시각 만 허용 (이미 값이 있으면 어떤 변경도 거부)
--     - hidden_by_user_at : null → 시각 만 허용 (이미 값이 있으면 어떤 변경도 거부)
create or replace function public.coupon_claims_guard_user_update()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  -- SQL Editor · service_role 등 로그인 고객이 아닌 작업은 통과
  if auth.uid() is null or auth.uid() <> old.user_id then
    return new;
  end if;

  -- 4-1) 발급 당시 고정 정보는 어떤 경우에도 바꿀 수 없음
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.user_name is distinct from old.user_name
     or new.user_email is distinct from old.user_email
     or new.coupon_id is distinct from old.coupon_id
     or new.vendor_id is distinct from old.vendor_id
     or new.vendor_name is distinct from old.vendor_name
     or new.coupon_title is distinct from old.coupon_title
     or new.coupon_code is distinct from old.coupon_code
     or new.claimed_at is distinct from old.claimed_at
     or new.expires_at is distinct from old.expires_at then
    raise exception '받은 쿠폰의 기본 정보(매장·쿠폰·코드·발급일·유효기간)는 바꿀 수 없어요.'
      using errcode = '42501';
  end if;

  -- 4-2) used_at — 아직 사용 전이면 null 또는 시각으로만 바꿀 수 있음
  if old.used_at is not null and new.used_at is distinct from old.used_at then
    raise exception '이미 사용 완료한 쿠폰은 사용 시각을 바꾸거나 되돌릴 수 없어요.'
      using errcode = '42501';
  end if;
  if old.used_at is null and new.used_at is not null and new.used_at < old.claimed_at then
    raise exception '사용 시각은 발급 시각보다 빠를 수 없어요.'
      using errcode = '42501';
  end if;

  -- 4-3) hidden_by_user_at — 아직 숨기지 않았으면 null 또는 시각으로만 바꿀 수 있음
  if old.hidden_by_user_at is not null and new.hidden_by_user_at is distinct from old.hidden_by_user_at then
    raise exception '이미 숨긴 쿠폰의 숨김 시각은 바꿀 수 없어요.'
      using errcode = '42501';
  end if;
  if old.hidden_by_user_at is null and new.hidden_by_user_at is not null and new.hidden_by_user_at < old.claimed_at then
    raise exception '숨김 시각은 발급 시각보다 빠를 수 없어요.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists coupon_claims_guard_user_update on public.coupon_claims;
create trigger coupon_claims_guard_user_update
  before update on public.coupon_claims
  for each row execute function public.coupon_claims_guard_user_update();

-- ── 5) 테이블 권한 확인 — 고객은 읽기·발급·수정만, 삭제 권한은 없음 ───────────
revoke delete on public.coupon_claims from anon, authenticated;
grant select, insert, update on public.coupon_claims to authenticated;

-- ── 확인용 (선택) ───────────────────────────────────────────────────────────
-- select column_name, data_type, column_default
--   from information_schema.columns
--  where table_schema = 'public' and table_name in ('coupons', 'coupon_claims')
--    and column_name in ('allow_stacking', 'hidden_by_user_at');
-- select tgname from pg_trigger where tgrelid = 'public.coupon_claims'::regclass and not tgisinternal;
