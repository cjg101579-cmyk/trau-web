-- ════════════════════════════════════════════════════════════════════════════
-- All That Planner · 올 댓 플래너 — 쿠폰 발급·사용 추적 테이블 public.coupon_claims
-- (매장 수수료 정산용 — 고객이 받은 쿠폰과 사용 완료 기록을 서버에 보관)
--
-- 실행 방법
--   1) Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 SQL Editor
--   2) New query → 이 파일 전체를 복사해서 붙여 넣기 → Run
--   3) "Success. No rows returned" 가 나오면 끝. /admin → 사용 현황 탭에서 확인합니다.
--
-- · 여러 번 실행해도 안전합니다 (if not exists / drop policy if exists).
-- · public.coupons 와 외래키(FK)로 묶지 않습니다 —
--   관리자가 쿠폰을 중지하거나 삭제해도 이미 발급된 쿠폰·사용 기록·정산 내역은 절대 지워지지 않습니다.
--   (vendor_id·vendor_name·coupon_title·coupon_code 를 발급 당시 값 그대로 스냅샷 저장)
-- · 고객(authenticated): 자기 행만 읽기 / 자기 쿠폰 발급(used_at null) / 자기 쿠폰 1회 사용 완료 처리.
--   삭제(delete) 정책은 아무에게도 없습니다.
-- · 관리자(cjg1015@nate.com): /admin 사용 현황·CSV 정산용 전체 읽기만.
-- · anon: 아무 권한 없음.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1) 발급·사용 기록 테이블 ────────────────────────────────────────────────
create table if not exists public.coupon_claims (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,                      -- Supabase Auth 사용자 id (auth.uid())
  user_name     text,                               -- 발급 당시 카카오 닉네임 스냅샷 (정산 확인용)
  user_email    text,                               -- 발급 당시 이메일 스냅샷 (없으면 null)
  coupon_id     text not null,                      -- public.coupons.id — FK 없음 (쿠폰이 삭제돼도 기록 유지)
  vendor_id     text not null,                      -- 매장 ID 스냅샷
  vendor_name   text not null,                      -- 매장명 스냅샷
  coupon_title  text not null,                      -- 쿠폰 제목 스냅샷 (쿠폰 수정·삭제 뒤에도 정산 기록 유지)
  coupon_code   text not null unique,               -- 매장에서 보여 주는 짧은 고유 코드 (예: ATP-8K4M9Q, O/0/I/1 제외)
  claimed_at    timestamptz not null default now(), -- 발급 시각
  expires_at    timestamptz not null,               -- 만료 시각 (발급일로부터 3개월, 마지막 날까지)
  used_at       timestamptz,                        -- 사용 완료 시각 (null = 아직 사용 전)
  constraint coupon_claims_user_coupon_key unique (user_id, coupon_id)  -- 한 사용자당 쿠폰 1장
);

comment on table  public.coupon_claims              is '올 댓 플래너 쿠폰 발급·사용 추적 — /admin 사용 현황·매장 정산용 (public.coupons 와 FK 없음)';
comment on column public.coupon_claims.user_id      is 'Supabase Auth 사용자 id (auth.uid())';
comment on column public.coupon_claims.user_name    is '발급 당시 카카오 닉네임 스냅샷';
comment on column public.coupon_claims.user_email   is '발급 당시 이메일 스냅샷 (없으면 null)';
comment on column public.coupon_claims.coupon_id    is 'public.coupons.id — FK 없음 (쿠폰 삭제·중지와 무관하게 기록 보존)';
comment on column public.coupon_claims.vendor_id    is '매장 ID 스냅샷';
comment on column public.coupon_claims.vendor_name  is '매장명 스냅샷';
comment on column public.coupon_claims.coupon_title is '쿠폰 제목 스냅샷';
comment on column public.coupon_claims.coupon_code  is '매장에서 보여 주는 짧은 고유 코드 (ATP-XXXXXX)';
comment on column public.coupon_claims.claimed_at   is '발급 시각';
comment on column public.coupon_claims.expires_at   is '만료 시각 (발급일로부터 3개월)';
comment on column public.coupon_claims.used_at      is '사용 완료 시각 (null = 보유 중)';

-- ── 2) 인덱스 ───────────────────────────────────────────────────────────────
create index if not exists coupon_claims_vendor_idx
  on public.coupon_claims (vendor_id);

create index if not exists coupon_claims_coupon_idx
  on public.coupon_claims (coupon_id);

create index if not exists coupon_claims_user_idx
  on public.coupon_claims (user_id);

create index if not exists coupon_claims_used_at_idx
  on public.coupon_claims (used_at desc);

-- ── 3) RLS ──────────────────────────────────────────────────────────────────
alter table public.coupon_claims enable row level security;

-- 3-1) 고객(authenticated): 내가 받은 쿠폰만 읽기 (/coupons · /vendor/[id] 동기화)
drop policy if exists "coupon_claims_select_own" on public.coupon_claims;
create policy "coupon_claims_select_own"
  on public.coupon_claims
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 3-2) 고객(authenticated): 내 쿠폰 발급 — user_id 는 반드시 내 id, 아직 사용 전(used_at is null)으로만
drop policy if exists "coupon_claims_insert_own" on public.coupon_claims;
create policy "coupon_claims_insert_own"
  on public.coupon_claims
  for insert
  to authenticated
  with check (auth.uid() = user_id and used_at is null);

-- 3-3) 고객(authenticated): 내 쿠폰 사용 완료 — null → 사용 시각 1회만 (되돌리기 불가)
drop policy if exists "coupon_claims_redeem_own" on public.coupon_claims;
create policy "coupon_claims_redeem_own"
  on public.coupon_claims
  for update
  to authenticated
  using (auth.uid() = user_id and used_at is null)
  with check (auth.uid() = user_id and used_at is not null);

-- 3-4) 관리자(cjg1015@nate.com): /admin 사용 현황 · CSV 정산용 전체 읽기
drop policy if exists "coupon_claims_admin_read_all" on public.coupon_claims;
create policy "coupon_claims_admin_read_all"
  on public.coupon_claims
  for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg1015@nate.com');

-- (삭제 정책 없음 — 발급·사용 기록은 누구도 삭제할 수 없습니다)

-- ── 4) 테이블 권한 ──────────────────────────────────────────────────────────
-- anon: 아무 권한 없음
revoke all on public.coupon_claims from anon;
-- authenticated: 읽기·발급·사용 완료만 (삭제 권한 제거)
revoke delete on public.coupon_claims from authenticated;
grant select, insert, update on public.coupon_claims to authenticated;

-- ── 확인용 (선택) ───────────────────────────────────────────────────────────
-- select coupon_code, vendor_name, coupon_title, user_name, claimed_at, used_at from public.coupon_claims order by claimed_at desc;
