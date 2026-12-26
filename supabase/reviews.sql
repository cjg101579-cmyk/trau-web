-- ════════════════════════════════════════════════════════════════════════════
-- All That Planner · 올 댓 플래너 — 방문 인증 리뷰 public.vendor_reviews
-- (쿠폰을 실제로 사용 완료한 고객만 남길 수 있는 매장 리뷰)
--
-- 실행 방법
--   1) Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 SQL Editor
--   2) New query → 이 파일 전체를 복사해서 붙여 넣기 → Run
--   3) "Success. No rows returned" 가 나오면 끝. 매장 상세(/vendor/[id])에 리뷰 칸이 열립니다.
--
-- · 여러 번 실행해도 안전합니다 (if not exists / create or replace / drop policy if exists).
-- · 리뷰 자격은 서버(데이터베이스)가 강제합니다:
--     insert 정책이 public.coupon_claims 에서 "내가 이 매장의 쿠폰을 사용 완료(used_at is not null)" 했는지 확인합니다.
--     → 화면을 우회한 원시 API 호출로도 쿠폰 미사용 고객·위조 리뷰는 절대 저장되지 않습니다.
-- · 개인정보 보호
--     - 공개(anon·authenticated) 읽기는 숨김 처리되지 않은 리뷰(is_hidden = false)만. 이메일은 저장·노출하지 않습니다.
--     - 고객은 자기 리뷰 1건만 읽기·수정·삭제(user_id = auth.uid()), 매장당 1건(unique user_id, vendor_id).
--     - 관리자(cjg1015@nate.com)는 숨김 포함 전체 읽기, 숨김/공개(is_hidden) 변경, 삭제.
--     - 공개 집계는 get_review_stats() 함수가 (vendor_id, count, avg_rating)만 돌려줍니다 (PII 없음).
-- · public.coupon_claims 와 FK 로 묶지 않습니다 — 쿠폰 기록이 정리돼도 리뷰는 남습니다(coupon_claim_id 는 스냅샷 참조).
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1) 방문 인증 리뷰 테이블 ────────────────────────────────────────────────
create table if not exists public.vendor_reviews (
  id              uuid primary key default gen_random_uuid(),
  vendor_id       text not null,                    -- 매장 id (정적 JSON·관리자 신규 매장 모두 text)
  user_id         uuid not null,                    -- Supabase Auth 사용자 id (auth.uid())
  user_name       text,                             -- 작성 당시 카카오 닉네임 스냅샷 (화면에는 마스킹해서 표시)
  coupon_claim_id uuid,                             -- 방문 인증에 쓴 public.coupon_claims.id (참조 스냅샷, FK·cascade 없음)
  rating          integer not null check (rating >= 1 and rating <= 5),
  content         text not null check (char_length(content) between 5 and 1000),
  is_hidden       boolean not null default false,   -- 관리자 숨김(스팸·욕설) — 삭제 대신 보관
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint vendor_reviews_user_vendor_key unique (user_id, vendor_id)  -- 고객당 매장 1리뷰 (수정 가능)
);

comment on table  public.vendor_reviews                 is '올 댓 플래너 방문 인증 리뷰 — 제휴 쿠폰을 사용 완료한 고객만 작성 가능 (서버 RLS 강제)';
comment on column public.vendor_reviews.vendor_id       is '매장 id';
comment on column public.vendor_reviews.user_id         is 'Supabase Auth 사용자 id (auth.uid())';
comment on column public.vendor_reviews.user_name       is '작성 당시 카카오 닉네임 스냅샷 (공개 화면은 마스킹 표시, 이메일은 저장하지 않음)';
comment on column public.vendor_reviews.coupon_claim_id is '방문 인증에 사용한 public.coupon_claims.id (FK 없음 — 기록이 정리돼도 리뷰 유지)';
comment on column public.vendor_reviews.rating          is '별점 1~5';
comment on column public.vendor_reviews.content         is '리뷰 내용 5~1000자';
comment on column public.vendor_reviews.is_hidden       is '관리자 숨김 여부 (true = 고객 화면·집계에서 제외)';
comment on column public.vendor_reviews.created_at      is '작성 시각';
comment on column public.vendor_reviews.updated_at      is '마지막 수정 시각';

-- ── 2) 인덱스 ───────────────────────────────────────────────────────────────
create index if not exists vendor_reviews_vendor_created_idx
  on public.vendor_reviews (vendor_id, created_at desc);

create index if not exists vendor_reviews_user_idx
  on public.vendor_reviews (user_id);

-- ── 3) updated_at 자동 갱신 + 고객 수정 가드 ───────────────────────────────
-- 고객은 자기 리뷰의 별점·내용만 바꿀 수 있고, 작성자·매장·인증 쿠폰·숨김 여부·작성 시각은 바꿀 수 없습니다.
-- (관리자 이메일 JWT 또는 SQL Editor 처럼 인증 컨텍스트가 없는 실행은 그대로 허용)
create or replace function public.vendor_reviews_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_privileged boolean := (auth.uid() is null) or coalesce((auth.jwt() ->> 'email') = 'cjg1015@nate.com', false);
begin
  new.updated_at := now();
  if not is_privileged then
    new.id              := old.id;
    new.vendor_id       := old.vendor_id;
    new.user_id         := old.user_id;
    new.coupon_claim_id := old.coupon_claim_id;
    new.is_hidden       := old.is_hidden;
    new.created_at      := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists vendor_reviews_before_update_trg on public.vendor_reviews;
create trigger vendor_reviews_before_update_trg
  before update on public.vendor_reviews
  for each row execute function public.vendor_reviews_before_update();

-- ── 4) RLS ──────────────────────────────────────────────────────────────────
alter table public.vendor_reviews enable row level security;

-- 4-1) 공개 읽기 (anon·authenticated): 숨김 처리되지 않은 리뷰만
drop policy if exists "vendor_reviews_select_visible" on public.vendor_reviews;
create policy "vendor_reviews_select_visible"
  on public.vendor_reviews
  for select
  to anon, authenticated
  using (is_hidden = false);

-- 4-2) 고객 작성: 로그인 본인 + 이 매장의 제휴 쿠폰을 실제로 사용 완료(used_at is not null)한 고객만
drop policy if exists "vendor_reviews_insert_redeemer" on public.vendor_reviews;
create policy "vendor_reviews_insert_redeemer"
  on public.vendor_reviews
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and is_hidden = false
    and exists (
      select 1
      from public.coupon_claims c
      where c.user_id = auth.uid()
        and c.vendor_id = vendor_reviews.vendor_id
        and c.used_at is not null
    )
  );

-- 4-3) 고객 수정: 자기 리뷰만 (매장·작성자는 위 트리거가 고정)
drop policy if exists "vendor_reviews_update_own" on public.vendor_reviews;
create policy "vendor_reviews_update_own"
  on public.vendor_reviews
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4-4) 고객 삭제: 자기 리뷰만
drop policy if exists "vendor_reviews_delete_own" on public.vendor_reviews;
create policy "vendor_reviews_delete_own"
  on public.vendor_reviews
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4-5) 관리자(cjg1015@nate.com): 숨김 포함 전체 읽기
drop policy if exists "vendor_reviews_admin_select_all" on public.vendor_reviews;
create policy "vendor_reviews_admin_select_all"
  on public.vendor_reviews
  for select
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg1015@nate.com');

-- 4-6) 관리자(cjg1015@nate.com): 숨김/공개 변경 등 수정
drop policy if exists "vendor_reviews_admin_update" on public.vendor_reviews;
create policy "vendor_reviews_admin_update"
  on public.vendor_reviews
  for update
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg1015@nate.com')
  with check ((auth.jwt() ->> 'email') = 'cjg1015@nate.com');

-- 4-7) 관리자(cjg1015@nate.com): 삭제
drop policy if exists "vendor_reviews_admin_delete" on public.vendor_reviews;
create policy "vendor_reviews_admin_delete"
  on public.vendor_reviews
  for delete
  to authenticated
  using ((auth.jwt() ->> 'email') = 'cjg1015@nate.com');

-- ── 5) 테이블 권한 ──────────────────────────────────────────────────────────
revoke all on public.vendor_reviews from anon;
revoke all on public.vendor_reviews from authenticated;
grant select on public.vendor_reviews to anon, authenticated;
grant insert, update, delete on public.vendor_reviews to authenticated;

-- ── 6) 공개 집계 함수 — (vendor_id, count, avg_rating)만 반환, 개인 정보 없음 ──
create or replace function public.get_review_stats()
returns table (vendor_id text, count bigint, avg_rating numeric)
language sql
stable
security definer
set search_path = public
as $$
  select r.vendor_id,
         count(*)::bigint as count,
         round(avg(r.rating)::numeric, 1) as avg_rating
  from public.vendor_reviews r
  where r.is_hidden = false
  group by r.vendor_id;
$$;

comment on function public.get_review_stats() is '매장별 방문 인증 리뷰 개수·평균 별점 (공개 RPC, 숨김 제외, 개인 정보 없음)';

revoke all on function public.get_review_stats() from public;
grant execute on function public.get_review_stats() to anon, authenticated;

-- ── 확인용 (선택) ───────────────────────────────────────────────────────────
-- select * from public.get_review_stats() order by count desc limit 20;
-- select vendor_id, rating, left(content, 40) as content, user_name, is_hidden, created_at from public.vendor_reviews order by created_at desc limit 20;
