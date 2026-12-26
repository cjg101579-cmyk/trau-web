'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconInfo, IconRefresh, IconSearch, IconUsers } from '@/components/icons';
import { fetchAdminUsers, type AdminUserRow } from '@/lib/admin';
import { compactSearchText } from '@/lib/phonetics';

/* ───────────────────────── 표시 도우미 ───────────────────────── */

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO → 2026.12.26 (기기 로컬) */
function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`;
}

/** ISO → 2026.12.26 14:31 (기기 로컬) */
function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(
    date.getMinutes(),
  )}`;
}

/** ISO → 2026-12-26 14:31 (CSV 용) */
function csvDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(
    date.getMinutes(),
  )}`;
}

/** CSV 셀 이스케이프 — 쉼표·줄바꿈·따옴표가 있어도 Excel 에서 깨지지 않게 */
function csvCell(value: string | null | undefined): string {
  const text = value ?? '';
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** 가입 경로 코드 → 화면 표시 이름 */
function providerLabel(provider: string | null | undefined): string {
  const key = (provider ?? '').trim().toLowerCase();
  if (!key || key === 'kakao') return '카카오';
  if (key === 'google') return 'Google';
  if (key === 'apple') return 'Apple';
  if (key === 'email') return '이메일';
  return provider ?? '카카오';
}

/** 표시 이름 — 닉네임이 없으면 이메일 앞부분, 그것도 없으면 '회원' */
function memberName(user: AdminUserRow): string {
  const name = (user.display_name ?? '').trim();
  if (name) return name;
  const email = (user.email ?? '').trim();
  if (email) return email.split('@')[0];
  return '회원';
}

const inputBaseCls =
  'h-11 w-full rounded-full border border-line-strong bg-white text-ink placeholder:text-ink/35 transition focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25';
const smallGhostBtn =
  'inline-flex h-9 items-center justify-center gap-1 rounded-full border border-line-strong bg-white px-3.5 text-[12.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98] disabled:opacity-50';
const primaryBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';

/** 최근 7일 신규 기준 */
const RECENT_DAYS = 7;

interface AdminMembersPanelProps {
  email: string;
}

/**
 * /admin → '회원' 탭.
 * - Supabase RPC public.get_admin_users() 로 가입 회원의 최소 정보만 받습니다.
 *   (서버 함수가 JWT 이메일을 다시 확인해 관리자 계정이 아니면 'forbidden' 으로 막습니다)
 * - 비밀번호·토큰·전화번호 같은 민감 정보는 전혀 받지 않습니다.
 * - 함수가 아직 없으면(SQL 실행 전) 안내 카드 + 다시 확인 버튼만 보여 줍니다.
 * - 검색(닉네임·이메일)으로 거르고, 지금 보이는 목록을 CSV(UTF-8 BOM)로 내려받습니다.
 */
export default function AdminMembersPanel({ email }: AdminMembersPanelProps) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [functionMissing, setFunctionMissing] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const load = useCallback(async () => {
    setLoadState('loading');
    const result = await fetchAdminUsers();
    setFunctionMissing(result.functionMissing);
    setForbidden(result.forbidden);
    setLoadError(result.error);
    if (result.error) {
      if (result.functionMissing || result.forbidden) setUsers([]);
      setLoadState('error');
      return;
    }
    setUsers(result.users);
    setLoadedAt(Date.now());
    setLoadState('ready');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 최근 7일 신규 — 지금 화면에 불러온 시각 기준 */
  const recentThreshold = useMemo(() => {
    const base = loadedAt ?? Date.now();
    return base - RECENT_DAYS * 24 * 60 * 60 * 1000;
  }, [loadedAt]);

  const recentCount = useMemo(
    () => users.filter((user) => new Date(user.created_at).getTime() >= recentThreshold).length,
    [users, recentThreshold],
  );

  /** 찜 또는 쿠폰 활동이 있는 회원 */
  const activeCount = useMemo(
    () => users.filter((user) => user.favorites_count > 0 || user.coupon_claims_count > 0).length,
    [users],
  );

  /** 닉네임·이메일 검색 (한글 발음 ↔ 영문 이니셜 포함, 예: 'jk' → 제이케이) */
  const filtered = useMemo(() => {
    const q = compactSearchText(query.trim());
    if (!q) return users;
    return users.filter((user) => {
      const haystack = compactSearchText(`${memberName(user)} ${user.email ?? ''}`);
      return haystack.includes(q);
    });
  }, [users, query]);

  /* CSV 다운로드 — UTF-8 BOM 을 붙여 Excel 에서 한글이 깨지지 않게 */
  const handleDownloadCsv = () => {
    if (filtered.length === 0) return;
    const header = ['가입일', '닉네임', '이메일', '가입 경로', '최근 로그인', '찜 건수', '쿠폰 건수'];
    const rows = filtered.map((user) => [
      csvDateTime(user.created_at),
      memberName(user),
      user.email ?? '',
      providerLabel(user.provider),
      csvDateTime(user.last_sign_in_at),
      String(user.favorites_count),
      String(user.coupon_claims_count),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `올댓플래너-회원목록-${stamp}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast(`CSV 파일을 내려받았어요 (${filtered.length}명)`);
  };

  /* ── get_admin_users() 함수가 아직 없을 때 (SQL 실행 전) ── */
  if (loadState !== 'loading' && functionMissing) {
    return (
      <section
        data-testid="members-table-missing"
        className="rounded-[28px] border border-line bg-paper p-6 shadow-card sm:p-8"
        aria-label="회원 목록 함수 안내"
      >
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
          <IconInfo className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-[19px] font-bold leading-snug text-[#3D1C02]">Supabase SQL 실행 전이에요</h2>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink/65">
          가입 회원 목록을 불러오는{' '}
          <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">public.get_admin_users()</code> 함수가
          아직 없어요. 아래 순서로 한 번만 실행해 주세요. 찜 개수·회원 목록이 이 파일 하나로 함께 준비돼요.
        </p>
        <ol className="mt-4 space-y-2 text-[13.5px] leading-relaxed text-ink/80">
          <li className="flex gap-2">
            <span className="font-bold text-brass-ink">1</span>
            <span>
              Supabase Dashboard (프로젝트 pymbgmaybznenkqyhuvv) → 왼쪽 <strong>SQL Editor</strong> 열기
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-brass-ink">2</span>
            <span>
              <strong>New query</strong> →{' '}
              <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">
                supabase_favorites_and_members.sql
              </code>{' '}
              파일 전체를 붙여 넣고 <strong>Run</strong>
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-brass-ink">3</span>
            <span>&ldquo;Success. No rows returned&rdquo; 가 나오면 아래 버튼을 눌러 새로고침</span>
          </li>
        </ol>
        <button
          type="button"
          data-testid="members-refresh-missing"
          onClick={() => void load()}
          className={`${primaryBtn} mt-5 w-full sm:w-auto`}
        >
          <IconRefresh className="h-4 w-4" />
          다시 확인
        </button>
      </section>
    );
  }

  /* ── 서버가 'forbidden' 으로 막았을 때 (화면 권한 확인을 우회한 호출 등) ── */
  if (loadState !== 'loading' && forbidden) {
    return (
      <section
        data-testid="members-forbidden"
        className="rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
        aria-label="회원 목록 접근 권한 없음"
      >
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
          <IconUsers className="h-7 w-7" />
        </span>
        <h2 className="mt-3 text-[18px] font-bold leading-snug text-[#3D1C02]">회원 목록은 관리자만 볼 수 있어요</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
          서버가 이 계정을 관리자로 확인하지 못했어요. 관리자 계정으로 다시 로그인해 주세요.
        </p>
      </section>
    );
  }

  const loadingFirst = loadState === 'loading' && users.length === 0;

  return (
    <div data-testid="admin-members-panel">
      {toast ? (
        <p
          role="status"
          className="fixed inset-x-0 bottom-6 z-[70] mx-auto w-fit max-w-[calc(100vw-32px)] rounded-full bg-ink px-4 py-2.5 text-center text-[12.5px] font-medium text-ivory shadow-lift"
        >
          {toast}
        </p>
      ) : null}

      {/* 상단 안내 + 새로고침 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] leading-relaxed text-ink/55">
          올 댓 플래너에 가입한 회원 목록이에요. 닉네임·이메일·가입일과 찜·쿠폰 활동만 보여 줘요.{' '}
          <span className="font-semibold text-ink/70">{email}</span>
        </p>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loadState === 'loading'}
          data-testid="members-refresh"
          className={smallGhostBtn}
        >
          <IconRefresh className="h-3.5 w-3.5" />
          새로고침
        </button>
      </div>

      {loadState === 'error' && loadError ? (
        <div
          role="alert"
          data-testid="members-load-error"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <span>회원 목록을 불러오지 못했어요. ({loadError})</span>
          <button type="button" onClick={() => void load()} className={smallGhostBtn}>
            <IconRefresh className="h-3.5 w-3.5" />
            다시 시도
          </button>
        </div>
      ) : null}

      {/* KPI 알약 3개 — 총 가입자 · 최근 7일 신규 · 찜/쿠폰 활동 회원 */}
      <section aria-label="회원 요약" className="mt-4 grid grid-cols-3 gap-2">
        <div
          data-testid="members-kpi-total"
          className="rounded-3xl border border-line bg-paper px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-ink/50">총 가입자</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#3D1C02] sm:text-[22px]">
            {loadingFirst ? '–' : `${users.length}명`}
          </p>
        </div>
        <div
          data-testid="members-kpi-new"
          className="rounded-3xl border border-[#D4A017]/45 bg-[#FFF8E6] px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-brass-ink">최근 7일 신규</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#7A4E00] sm:text-[22px]">
            {loadingFirst ? '–' : `${recentCount}명`}
          </p>
        </div>
        <div
          data-testid="members-kpi-active"
          className="rounded-3xl border border-line bg-paper px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-ink/50">찜·쿠폰 활동</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#3D1C02] sm:text-[22px]">
            {loadingFirst ? '–' : `${activeCount}명`}
          </p>
        </div>
      </section>

      {/* 검색 + CSV 다운로드 */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
          <IconSearch className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <input
            type="search"
            data-testid="members-search-input"
            aria-label="회원 검색"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="닉네임·이메일 검색 (예: 정규, gmail)"
            className={`${inputBaseCls} pl-10 pr-4 text-[16px] sm:text-[13.5px]`}
          />
        </div>

        <button
          type="button"
          data-testid="members-csv-download"
          onClick={handleDownloadCsv}
          disabled={filtered.length === 0}
          className={`${primaryBtn} shrink-0`}
        >
          <IconUsers className="h-4 w-4" />
          CSV 다운로드
        </button>
      </div>

      {loadingFirst ? (
        <div className="mt-5 space-y-2.5" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="rounded-3xl border border-line bg-paper p-5 shadow-card">
              <span className="block h-3 w-24 animate-pulse rounded-full bg-brass-wash" />
              <span className="mt-3 block h-4 w-3/4 animate-pulse rounded-full bg-brass-wash" />
              <span className="mt-2 block h-3 w-1/2 animate-pulse rounded-full bg-brass-wash/70" />
            </div>
          ))}
        </div>
      ) : users.length === 0 ? (
        <div
          data-testid="members-empty"
          className="mt-5 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
        >
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-brass-wash text-brass">
            <IconUsers className="h-7 w-7" />
          </span>
          <p className="mt-3 text-[15.5px] font-semibold text-[#3D1C02]">아직 가입한 회원이 없어요.</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
            고객이 카카오로 로그인하면 이곳에 회원이 쌓여요.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div
          data-testid="members-no-match"
          className="mt-5 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
        >
          <p className="text-[15px] font-semibold text-[#3D1C02]">&lsquo;{query.trim()}&rsquo; 검색 결과가 없어요.</p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="mt-3 text-[12.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
          >
            검색어 지우기
          </button>
        </div>
      ) : (
        <>
          <p className="mt-4 px-1 text-[12px] text-ink/45">
            <strong className="font-semibold text-ink">{filtered.length}</strong>명
            {query.trim() ? ` · '${query.trim()}' 검색 결과` : ''}
          </p>
          <ol className="mt-2 space-y-2.5" aria-label="회원 목록">
            {filtered.map((user) => (
              <li
                key={user.id}
                data-testid="members-row"
                className="rounded-3xl border border-line bg-paper p-4 shadow-card sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="min-w-0 break-words text-[15px] font-bold leading-snug text-[#3D1C02]">
                        {memberName(user)}
                      </p>
                      <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-brass-wash px-2 text-[10.5px] font-bold text-brass-ink">
                        {providerLabel(user.provider)}
                      </span>
                    </div>
                    <p className="mt-1 break-all text-[12.5px] leading-relaxed text-ink/55">
                      {user.email || '이메일 없음'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-brass/35 bg-white px-2.5 text-[11.5px] font-semibold tabular-nums text-brass-ink">
                      찜 {user.favorites_count}건
                    </span>
                    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-[#D4A017]/45 bg-[#FFF8E6] px-2.5 text-[11.5px] font-semibold tabular-nums text-[#7A4E00]">
                      쿠폰 {user.coupon_claims_count}건
                    </span>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 border-t border-line/70 pt-2.5 text-[12px] tabular-nums text-ink/55">
                  <span>가입 {formatDate(user.created_at) || '-'}</span>
                  <span>최근 로그인 {formatDateTime(user.last_sign_in_at) || '-'}</span>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
