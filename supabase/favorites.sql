-- ════════════════════════════════════════════════════════════════════════════
-- All That Planner · 올 댓 플래너 — 찜(즐겨찾기) 테이블 public.favorites + 공개 집계 함수
--
-- 실행 방법
--   1) Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 SQL Editor
--   2) New query → 이 파일 전체를 복사해서 붙여 넣기 → Run
--   3) "Success. No rows returned" 가 나오면 끝.
--
-- · 여러 번 실행해도 안전합니다 (if not exists / create or replace / drop policy if exists).
-- · 개인정보 보호
--   - anon: public.favorites 원본 행에 대한 권한이 전혀 없습니다 (누가 어느 매장을 찜했는지 절대 노출 안 함).
--   - authenticated: 내 행(user_id = auth.uid())만 select / insert / delete 가능.
--   - 공개 집계는 get_favorite_counts() 함수가 (vendor_id, count)만 돌려줍니다
--     (security definer, 집계 숫자만 노출 — PII 없음).
-- · 화면에 보이는 숫자는 '이 매장을 찜한 사람 수' 합계입니다.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1) 찜 테이블 ────────────────────────────────────────────────────────────
create table if not exists public.favorites (
  user_id    uuid not null,                       -- Supabase Auth 사용자 id (auth.uid())
  vendor_id  text not null,                       -- 매장 id (정적 JSON·관리자 신규 매장 모두 text)
  created_at timestamptz not null default now(),  -- 찜한 시각
  primary key (user_id, vendor_id)                -- 한 사용자가 같은 매장을 두 번 찜할 수 없음
);

comment on table  public.favorites            is '올 댓 플래너 찜(즐겨찾기) — 사용자별 찜한 매장. 원본 행은 본인만, 집계 숫자만 공개';
comment on column public.favorites.user_id    is 'Supabase Auth 사용자 id (auth.uid())';
comment on column public.favorites.vendor_id  is '매장 id';
comment on column public.favorites.created_at is '찜한 시각';

-- ── 2) 인덱스 ───────────────────────────────────────────────────────────────
create index if not exists favorites_vendor_idx on public.favorites (vendor_id);
create index if not exists favorites_user_idx   on public.favorites (user_id);

-- ── 3) RLS ──────────────────────────────────────────────────────────────────
alter table public.favorites enable row level security;

-- 3-1) 고객(authenticated): 내가 찜한 행만 읽기 (폰 ↔ PC 동기화)
drop policy if exists "favorites_select_own" on public.favorites;
create policy "favorites_select_own"
  on public.favorites
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 3-2) 고객(authenticated): 내 이름으로만 찜 추가
drop policy if exists "favorites_insert_own" on public.favorites;
create policy "favorites_insert_own"
  on public.favorites
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- 3-3) 고객(authenticated): 내 찜만 해제
drop policy if exists "favorites_delete_own" on public.favorites;
create policy "favorites_delete_own"
  on public.favorites
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- (anon 은 select·insert·delete 정책이 하나도 없어 원본 행에 접근할 수 없습니다)

-- ── 4) 테이블 권한 ──────────────────────────────────────────────────────────
revoke all on public.favorites from anon;
revoke all on public.favorites from authenticated;
grant select, insert, delete on public.favorites to authenticated;

-- ── 5) 공개 집계 함수 — (vendor_id, count)만 반환, 누가 찜했는지는 절대 노출 안 함 ──
create or replace function public.get_favorite_counts()
returns table (vendor_id text, count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select a.vendor_id, a.cnt
  from (
    select f.vendor_id, count(*)::bigint as cnt
    from public.favorites f
    group by f.vendor_id
  ) a;
$$;

comment on function public.get_favorite_counts() is '매장별 찜 개수 집계 (vendor_id, count) — 공개 RPC, 개인 정보 없음';

revoke all on function public.get_favorite_counts() from public;
grant execute on function public.get_favorite_counts() to anon, authenticated;

-- ── 확인용 (선택) ───────────────────────────────────────────────────────────
-- select * from public.get_favorite_counts() order by count desc limit 20;
