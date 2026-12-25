-- ════════════════════════════════════════════════════════════════════════════
-- All That Planner · 올 댓 플래너 — 제휴 쿠폰 테이블 public.coupons
--
-- 실행 방법
--   1) Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 SQL Editor
--   2) New query → 이 파일 전체를 복사해서 붙여 넣기 → Run
--   3) "Success. No rows returned" 가 나오면 끝. 이후 사이트의 /admin 에서 쿠폰을 등록합니다.
--
-- · 여러 번 실행해도 안전합니다 (if not exists / drop policy if exists).
-- · 쿠폰 등록·수정·중지·삭제는 관리자 이메일(cjg101579@gmail.com)로 카카오 로그인한
--   세션만 할 수 있습니다. (RLS 정책)
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1) 쿠폰 테이블 ───────────────────────────────────────────────────────────
create table if not exists public.coupons (
  id             uuid primary key default gen_random_uuid(),
  vendor_id      text not null,                                           -- 매장 ID (src/data/*.json 의 id)
  vendor_name    text not null,                                           -- 매장명 (화면 표시용)
  benefit_type   text not null default 'amount'
                 check (benefit_type in ('amount', 'percent', 'gift')),  -- 금액 할인 / 비율 할인 / 증정품
  discount_value integer,                                                 -- 할인 금액(원) 또는 할인율(%) — gift 이면 null
  gift_label     text,                                                    -- 증정품명 — gift 일 때 사용
  title          text not null,                                           -- 쿠폰 제목 (예: [예약 고객] 맞춤정장 계약 시 10% 할인)
  min_spend      integer,                                                 -- 최소 이용 금액(원), 선택
  max_discount   integer,                                                 -- 비율 할인 시 최대 할인 금액(원), 선택
  conditions     text,                                                    -- 상세 조건, 선택 (예: 중복 할인 불가)
  is_active      boolean not null default true,                           -- false 면 사이트에서 숨김(중지)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

comment on table  public.coupons                is '올 댓 플래너 제휴 쿠폰 — /admin 관리자 페이지에서 등록·수정·중지·삭제';
comment on column public.coupons.vendor_id      is '매장 ID (src/data/*.json 의 id)';
comment on column public.coupons.benefit_type   is 'amount(금액 할인) | percent(비율 할인) | gift(증정품)';
comment on column public.coupons.discount_value is 'amount 면 할인 금액(원), percent 면 할인율(%). gift 면 null';
comment on column public.coupons.is_active      is 'false 면 공개 읽기에서 제외 (관리자만 보임)';

-- ── 2) 인덱스 ───────────────────────────────────────────────────────────────
create index if not exists coupons_vendor_idx
  on public.coupons (vendor_id);

create index if not exists coupons_active_idx
  on public.coupons (is_active) where is_active;

-- ── 3) updated_at 자동 갱신 트리거 ─────────────────────────────────────────
create or replace function public.set_coupons_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists coupons_set_updated_at on public.coupons;
create trigger coupons_set_updated_at
  before update on public.coupons
  for each row execute function public.set_coupons_updated_at();

-- ── 4) RLS — 활성 쿠폰은 누구나 읽기, 쓰기는 관리자 이메일만 ────────────────
alter table public.coupons enable row level security;

-- 4-1) anon·authenticated: 활성 쿠폰(is_active = true)만 읽기 — 사이트 표시용
drop policy if exists "coupons_public_read_active" on public.coupons;
create policy "coupons_public_read_active"
  on public.coupons
  for select
  to anon, authenticated
  using (is_active = true);

-- 4-2) authenticated(관리자): 비활성 포함 전체 읽기 — /admin 목록용
drop policy if exists "coupons_admin_read_all" on public.coupons;
create policy "coupons_admin_read_all"
  on public.coupons
  for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 4-3) authenticated(관리자): 등록
drop policy if exists "coupons_admin_insert" on public.coupons;
create policy "coupons_admin_insert"
  on public.coupons
  for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 4-4) authenticated(관리자): 수정 (활성/중지 토글 포함)
drop policy if exists "coupons_admin_update" on public.coupons;
create policy "coupons_admin_update"
  on public.coupons
  for update
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 4-5) authenticated(관리자): 삭제
drop policy if exists "coupons_admin_delete" on public.coupons;
create policy "coupons_admin_delete"
  on public.coupons
  for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- ── 5) 테이블 권한 ──────────────────────────────────────────────────────────
-- (RLS 가 실제 접근을 제한하고, 아래 grant 는 역할별 SQL 권한만 맞춰 둡니다)
grant select on public.coupons to anon;
grant select, insert, update, delete on public.coupons to authenticated;

-- ── 확인용 (선택) ───────────────────────────────────────────────────────────
-- select id, vendor_name, title, benefit_type, discount_value, is_active from public.coupons order by created_at desc;
