-- ════════════════════════════════════════════════════════════════════════════
-- Trau · 트라우 — Supabase DB 스키마
--
-- 실행 순서
--   1) Supabase 프로젝트 생성 → SQL Editor
--   2) 이 파일(supabase/schema.sql) 전체 실행
--   3) supabase/seed_suits.sql 실행 (맞춤정장 497곳)
--
-- 카테고리 확장
--   category check 제약에 'suit', 'hanbok', 'studio', 'makeup', 'dress' 가 이미 포함되어 있어
--   한복·촬영 스튜디오·헤어, 메이크업·드레스 데이터는 행을 추가하기만 하면 됩니다.
--   (프론트 노출은 src/config/categories.ts 의 enabled 로 켭니다)
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1) 매장 테이블 ──────────────────────────────────────────────────────────
create table if not exists public.vendors (
  id               text primary key,                 -- 네이버 플레이스 ID (없으면 v-번호)
  category         text not null check (category in ('suit', 'hanbok', 'studio', 'makeup', 'dress')),
  sido             text not null,                    -- 시·도 (예: 서울특별시)
  sigungu          text not null default '',         -- 시·군·구 (예: 강동구)
  name             text not null,                    -- 매장명
  address          text not null default '',         -- 도로명 주소
  phone            text,                             -- 전화번호
  hours_note       text,                             -- 영업시간/상태 메모 (네이버지도 표기 기준)
  naver_map_url    text,                             -- 실제 네이버지도 링크
  naver_place_id   text,                             -- 네이버 플레이스 ID
  lat              double precision,                 -- 위도
  lng              double precision,                 -- 경도
  region_rank      integer,                          -- 시·군·구 안에서의 추천 순위 (1 = 지역 대표)
  selection_reason text,                             -- 지역 대표 선정 근거
  is_active        boolean not null default true,    -- false 면 공개 읽기에서 제외
  created_at       timestamptz not null default now()
);

comment on table  public.vendors                  is 'Trau · 트라우 매장 목록 — 맞춤정장(497곳)에서 시작해 한복·스튜디오·드레스로 확장';
comment on column public.vendors.id               is '고유 ID — 네이버 플레이스 ID, 없으면 v-번호';
comment on column public.vendors.category         is 'suit(맞춤정장) | hanbok(맞춤한복) | studio(촬영 스튜디오) | makeup(헤어, 메이크업) | dress(드레스)';
comment on column public.vendors.region_rank      is '시·군·구 안에서의 추천 순위 (1 = 지역 대표)';
comment on column public.vendors.selection_reason is '지역 대표로 선정한 근거 (매장 상세·지도 패널에 표시)';
comment on column public.vendors.is_active        is 'false 이면 공개 읽기에서 제외 — 관리자(service_role)만 수정';

-- ── 2) 인덱스 ───────────────────────────────────────────────────────────────
create index if not exists vendors_category_idx
  on public.vendors (category) where is_active;

create index if not exists vendors_region_idx
  on public.vendors (category, sido, sigungu) where is_active;

create index if not exists vendors_region_rank_idx
  on public.vendors (category, sido, sigungu, region_rank);

create index if not exists vendors_name_idx
  on public.vendors (name);

create index if not exists vendors_place_idx
  on public.vendors (naver_place_id);

create index if not exists vendors_geo_idx
  on public.vendors (lat, lng) where lat is not null and lng is not null;

-- ── 3) RLS — 읽기 공개, 쓰기 관리자 전용 ────────────────────────────────────
alter table public.vendors enable row level security;

-- 누구나(anon·authenticated) 활성 매장만 읽을 수 있음
drop policy if exists "vendors_public_read" on public.vendors;
create policy "vendors_public_read"
  on public.vendors
  for select
  to anon, authenticated
  using (is_active = true);

-- insert / update / delete 정책은 만들지 않습니다.
--   → anon·authenticated 키로는 쓰기가 불가능합니다.
--   → 관리자 쓰기는 RLS 를 우회하는 service_role 키로만 가능합니다.
--      (Supabase 대시보드 Table Editor / SQL Editor, 또는 서버 전용 service_role 클라이언트)
--
-- (선택) Supabase Auth 로 로그인한 특정 관리자 이메일에게만 쓰기를 허용하려면 아래 주석을 풀고
--        이메일을 바꿔 실행하세요. anon 키에는 절대 service_role 키를 넣지 마세요.
--
-- create policy "vendors_admin_write"
--   on public.vendors
--   for all
--   to authenticated
--   using ((auth.jwt() ->> 'email') = 'admin@example.com')
--   with check ((auth.jwt() ->> 'email') = 'admin@example.com');

-- ── 4) (선택) 카테고리별 활성 매장 수 뷰 ────────────────────────────────────
create or replace view public.vendor_counts as
  select category, count(*)::int as total
  from public.vendors
  where is_active = true
  group by category;

comment on view public.vendor_counts is '카테고리별 활성 매장 수 (읽기 전용)';

grant select on public.vendor_counts to anon, authenticated;
