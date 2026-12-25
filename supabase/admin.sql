-- ════════════════════════════════════════════════════════════════════════════
-- All That Planner · 올 댓 플래너 — 관리자 페이지(/admin) 통합 SQL
--   · public.coupons        : 제휴 쿠폰 (쿠폰 관리 탭)
--   · public.vendor_changes : 업체 정보 오버레이 — 신규 추가 · 정보 수정 · 숨김 (업체 관리 탭)
--
-- 실행 방법 (한 번만!)
--   1) Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 SQL Editor
--   2) New query → 이 파일 전체를 복사해서 붙여 넣기 → Run
--   3) "Success. No rows returned" 가 나오면 끝. 사이트의 /admin 에서 바로 쿠폰·업체를 관리합니다.
--
-- · 여러 번 실행해도 안전합니다 (if not exists / drop policy if exists).
-- · 읽기: 누구나 (공개 매장·쿠폰 정보)
-- · 등록·수정·삭제: 관리자 이메일(cjg101579@gmail.com)로 카카오 로그인한 세션만 (RLS 정책)
-- · 기존 1,596곳 정적 JSON(src/data/*.json)은 건드리지 않습니다 — vendor_changes 는 그 위에 덮어쓰는 얇은 변경표입니다.
-- ════════════════════════════════════════════════════════════════════════════


-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║ 1. 제휴 쿠폰 — public.coupons                                             ║
-- ╚══════════════════════════════════════════════════════════════════════════╝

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

comment on table  public.coupons                is '올 댓 플래너 제휴 쿠폰 — /admin 쿠폰 관리 탭에서 등록·수정·중지·삭제';
comment on column public.coupons.vendor_id      is '매장 ID (src/data/*.json 의 id)';
comment on column public.coupons.benefit_type   is 'amount(금액 할인) | percent(비율 할인) | gift(증정품)';
comment on column public.coupons.discount_value is 'amount 면 할인 금액(원), percent 면 할인율(%). gift 면 null';
comment on column public.coupons.is_active      is 'false 면 공개 읽기에서 제외 (관리자만 보임)';

create index if not exists coupons_vendor_idx
  on public.coupons (vendor_id);

create index if not exists coupons_active_idx
  on public.coupons (is_active) where is_active;

-- updated_at 자동 갱신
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

alter table public.coupons enable row level security;

-- 누구나: 활성 쿠폰만 읽기 (사이트 표시용)
drop policy if exists "coupons_public_read_active" on public.coupons;
create policy "coupons_public_read_active"
  on public.coupons
  for select
  to anon, authenticated
  using (is_active = true);

-- 관리자: 비활성 포함 전체 읽기 (/admin 목록용)
drop policy if exists "coupons_admin_read_all" on public.coupons;
create policy "coupons_admin_read_all"
  on public.coupons
  for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 관리자: 등록
drop policy if exists "coupons_admin_insert" on public.coupons;
create policy "coupons_admin_insert"
  on public.coupons
  for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 관리자: 수정 (활성/중지 토글 포함)
drop policy if exists "coupons_admin_update" on public.coupons;
create policy "coupons_admin_update"
  on public.coupons
  for update
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 관리자: 삭제
drop policy if exists "coupons_admin_delete" on public.coupons;
create policy "coupons_admin_delete"
  on public.coupons
  for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

grant select on public.coupons to anon;
grant select, insert, update, delete on public.coupons to authenticated;


-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║ 2. 업체 정보 오버레이 — public.vendor_changes                             ║
-- ║    기존 1,596곳 정적 JSON 위에 실시간으로 덮어쓰는 변경표 1개 테이블       ║
-- ║    · action 'add'    : 새 매장 추가 (vendor_id = custom-xxxxxxxx)         ║
-- ║    · action 'update' : 기존 매장 정보 덮어쓰기                            ║
-- ║    · action 'hide'   : 기존 매장 숨김(삭제) — 행을 지우면 원래대로         ║
-- ╚══════════════════════════════════════════════════════════════════════════╝

create table if not exists public.vendor_changes (
  id            uuid primary key default gen_random_uuid(),
  vendor_id     text not null unique,                                   -- 기존 매장은 실제 플레이스ID, 신규는 custom-xxxxxxxx
  action        text not null check (action in ('add', 'update', 'hide')),
  category      text check (category in ('suit', 'hanbok', 'studio', 'makeup')),
                                                                        -- 신규 추가 시 필수, 수정 시 변경값만 (앱 카테고리 id: suit|hanbok|studio|makeup)
  name          text,                                                   -- 매장명
  phone         text,                                                   -- 전화번호
  address       text,                                                   -- 주소
  hours         text,                                                   -- 영업시간
  instagram_url text,                                                   -- 인스타그램 링크
  homepage_url  text,                                                   -- 홈페이지 링크
  ai_summary    text,                                                   -- 'AI가 분석한 매장' 소개
  lat           double precision,                                       -- 위도 (신규 추가 시 선택)
  lng           double precision,                                       -- 경도 (신규 추가 시 선택)
  sido          text,                                                   -- 시·도
  sigungu       text,                                                   -- 시·군·구
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on table  public.vendor_changes               is '올 댓 플래너 업체 정보 오버레이 — /admin 업체 관리 탭 (신규 추가·수정·숨김). 정적 JSON 은 건드리지 않음';
comment on column public.vendor_changes.vendor_id     is '기존 매장은 실제 플레이스ID, 신규 매장은 custom-xxxxxxxx';
comment on column public.vendor_changes.action        is 'add(신규 추가) | update(정보 수정) | hide(숨김·삭제)';
comment on column public.vendor_changes.category      is '앱 카테고리 id — suit(맞춤 정장/예복, 대여) | hanbok(한복 맞춤, 대여) | studio(촬영 스튜디오) | makeup(헤어, 메이크업)';
comment on column public.vendor_changes.lat           is '위도 (선택 — 없으면 지도 핀만 빠지고 목록·상세는 표시)';
comment on column public.vendor_changes.sido          is '시·도 (신규 추가·지역 변경 시)';

create index if not exists vendor_changes_action_idx
  on public.vendor_changes (action);

create index if not exists vendor_changes_category_idx
  on public.vendor_changes (category);

-- updated_at 자동 갱신
create or replace function public.set_vendor_changes_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists vendor_changes_set_updated_at on public.vendor_changes;
create trigger vendor_changes_set_updated_at
  before update on public.vendor_changes
  for each row execute function public.set_vendor_changes_updated_at();

alter table public.vendor_changes enable row level security;

-- 누구나(anon·authenticated): 전체 읽기 — 공개 매장 정보 오버레이만 담고 있음
drop policy if exists "vendor_changes_public_read" on public.vendor_changes;
create policy "vendor_changes_public_read"
  on public.vendor_changes
  for select
  to anon, authenticated
  using (true);

-- 관리자(authenticated): 신규 추가
drop policy if exists "vendor_changes_admin_insert" on public.vendor_changes;
create policy "vendor_changes_admin_insert"
  on public.vendor_changes
  for insert
  to authenticated
  with check ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 관리자(authenticated): 수정 (숨김 전환·숨김 해제 포함)
drop policy if exists "vendor_changes_admin_update" on public.vendor_changes;
create policy "vendor_changes_admin_update"
  on public.vendor_changes
  for update
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

-- 관리자(authenticated): 삭제 (원래대로 되돌리기)
drop policy if exists "vendor_changes_admin_delete" on public.vendor_changes;
create policy "vendor_changes_admin_delete"
  on public.vendor_changes
  for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg101579@gmail.com');

grant select on public.vendor_changes to anon;
grant select, insert, update, delete on public.vendor_changes to authenticated;


-- ── 확인용 (선택) ───────────────────────────────────────────────────────────
-- select id, vendor_name, title, benefit_type, discount_value, is_active from public.coupons order by created_at desc;
-- select vendor_id, action, category, name, sido, sigungu from public.vendor_changes order by created_at desc;
