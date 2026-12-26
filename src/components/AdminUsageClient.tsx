'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconCheck, IconInfo, IconRefresh, IconSearch, IconTicket } from '@/components/icons';
import { fetchAllCouponClaims, type CouponClaimRow } from '@/lib/coupons';
import { compactSearchText, vendorSearchHaystack } from '@/lib/phonetics';

/* ───────────────────────── 표시 도우미 ───────────────────────── */

function pad2(value: number): string {
  return String(value).padStart(2, '0');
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

/** 발급 시각의 월 키 — 예: `2026-12` (기기 로컬 기준) */
function monthKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

/** CSV 셀 이스케이프 — 쉼표·줄바꿈·따옴표가 있어도 Excel 에서 깨지지 않게 */
function csvCell(value: string | null | undefined): string {
  const text = value ?? '';
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

const inputBaseCls =
  'h-11 w-full rounded-full border border-line-strong bg-white text-ink placeholder:text-ink/35 transition focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25';
const smallGhostBtn =
  'inline-flex h-9 items-center justify-center gap-1 rounded-full border border-line-strong bg-white px-3.5 text-[12.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98] disabled:opacity-50';
const primaryBtn =
  'inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';

interface VendorSummary {
  vendorKey: string;
  vendorName: string;
  issued: number;
  used: number;
}

interface AdminUsagePanelProps {
  email: string;
}

/**
 * /admin → '사용 현황' 탭.
 * 고객이 받은 쿠폰(발급)과 사용 완료(정산) 기록 — Supabase public.coupon_claims.
 * - 전체 읽기 권한은 RLS 가 관리자 이메일(cjg1015@nate.com)로만 허용합니다. (supabase/coupon_claims.sql)
 * - 테이블이 아직 없어도 사이트는 정상 동작하며, SQL 실행 안내를 보여 줍니다.
 * - 쿠폰이 삭제·중지돼도 발급 당시 스냅샷(매장명·쿠폰명·코드)이 남아 정산 기록이 유지됩니다.
 */
export default function AdminUsagePanel({ email }: AdminUsagePanelProps) {
  const [claims, setClaims] = useState<CouponClaimRow[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tableMissing, setTableMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [month, setMonth] = useState<'all' | string>('all');
  const [query, setQuery] = useState('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const load = useCallback(async () => {
    setLoadState('loading');
    const result = await fetchAllCouponClaims();
    setTableMissing(result.tableMissing);
    setLoadError(result.error);
    if (result.error) {
      if (result.tableMissing) setClaims([]);
      setLoadState('error');
      return;
    }
    setClaims(result.claims);
    setLoadState('ready');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* 월별 선택지 — 기록에 있는 달만 최신순으로 */
  const monthOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const claim of claims) {
      const key = monthKey(claim.claimed_at);
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, count]) => ({ key, count }));
  }, [claims]);

  /* 월 + 검색(한글 발음 ↔ 영문 이니셜 포함, 예: 'jk' → 제이케이 옴므) */
  const filtered = useMemo(() => {
    const q = compactSearchText(query.trim());
    return claims.filter((claim) => {
      if (month !== 'all' && monthKey(claim.claimed_at) !== month) return false;
      if (!q) return true;
      const haystack = compactSearchText(
        vendorSearchHaystack(
          [claim.coupon_title, claim.coupon_code, claim.user_name ?? '', claim.user_email ?? '', claim.vendor_id],
          claim.vendor_name,
        ),
      );
      return haystack.includes(q);
    });
  }, [claims, month, query]);

  const totalCount = filtered.length;
  const usedCount = filtered.filter((claim) => Boolean(claim.used_at)).length;
  const usageRate = totalCount > 0 ? Math.round((usedCount / totalCount) * 100) : 0;

  /* 매장별 집계 */
  const vendorSummaries = useMemo<VendorSummary[]>(() => {
    const map = new Map<string, VendorSummary>();
    for (const claim of filtered) {
      const key = claim.vendor_id || claim.vendor_name || '(매장 정보 없음)';
      const current = map.get(key);
      if (current) {
        current.issued += 1;
        if (claim.used_at) current.used += 1;
      } else {
        map.set(key, {
          vendorKey: key,
          vendorName: claim.vendor_name || '(매장명 없음)',
          issued: 1,
          used: claim.used_at ? 1 : 0,
        });
      }
    }
    return [...map.values()].sort(
      (a, b) => b.issued - a.issued || b.used - a.used || a.vendorName.localeCompare(b.vendorName, 'ko'),
    );
  }, [filtered]);

  /* CSV 다운로드 — UTF-8 BOM 을 붙여 Excel 에서 한글이 깨지지 않게 */
  const handleDownloadCsv = () => {
    if (filtered.length === 0) return;
    const header = [
      '쿠폰코드',
      '상태',
      '매장ID',
      '매장명',
      '쿠폰ID',
      '쿠폰명',
      '고객 닉네임',
      '고객 이메일',
      '발급 시각',
      '사용 시각',
      '만료 시각',
    ];
    const rows = filtered.map((claim) => [
      claim.coupon_code,
      claim.used_at ? '사용 완료' : '보유 중',
      claim.vendor_id,
      claim.vendor_name,
      claim.coupon_id,
      claim.coupon_title,
      claim.user_name ?? '',
      claim.user_email ?? '',
      csvDateTime(claim.claimed_at),
      claim.used_at ? csvDateTime(claim.used_at) : '',
      csvDateTime(claim.expires_at),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
    const filename = month === 'all' ? `올댓플래너-쿠폰정산-전체-${stamp}.csv` : `올댓플래너-쿠폰정산-${month}.csv`;
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast(`CSV 파일을 내려받았어요 (${filtered.length}건)`);
  };

  /* ── 테이블이 아직 없을 때 ── */
  if (loadState !== 'loading' && tableMissing) {
    return (
      <section
        data-testid="claims-table-missing"
        className="rounded-[28px] border border-line bg-paper p-6 shadow-card sm:p-8"
        aria-label="쿠폰 사용 기록 테이블 안내"
      >
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
          <IconInfo className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-[19px] font-bold leading-snug text-[#3D1C02]">Supabase SQL 실행 전이에요</h2>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink/65">
          고객이 받은 쿠폰과 사용 완료 기록을 저장할{' '}
          <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">public.coupon_claims</code> 테이블이
          아직 없어요. 그동안 고객 쿠폰은 기기에만 저장되고 이 화면은 비어 있어요. 아래 순서로 한 번만 실행해 주세요.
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
              <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">supabase_coupon_claims.sql</code>{' '}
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
          data-testid="usage-refresh-missing"
          onClick={() => void load()}
          className={`${primaryBtn} mt-5 w-full sm:w-auto`}
        >
          <IconRefresh className="h-4 w-4" />
          다시 확인
        </button>
      </section>
    );
  }

  const loadingFirst = loadState === 'loading' && claims.length === 0;

  return (
    <div data-testid="admin-usage-panel">
      {/* 상단 안내 + 새로고침 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] leading-relaxed text-ink/55">
          고객이 받은 쿠폰과 매장에서 사용한 기록이에요. 매장별 정산에 그대로 써요.{' '}
          <span className="font-semibold text-ink/70">{email}</span>
        </p>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loadState === 'loading'}
          data-testid="usage-refresh"
          className={smallGhostBtn}
        >
          <IconRefresh className="h-3.5 w-3.5" />
          새로고침
        </button>
      </div>

      {loadState === 'error' && loadError ? (
        <div
          role="alert"
          data-testid="usage-load-error"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <span>사용 기록을 불러오지 못했어요. ({loadError})</span>
          <button type="button" onClick={() => void load()} className={smallGhostBtn}>
            <IconRefresh className="h-3.5 w-3.5" />
            다시 시도
          </button>
        </div>
      ) : null}

      {/* KPI 알약 3개 — 지금 선택한 월·검색 기준 */}
      <section aria-label="사용 현황 요약" className="mt-4 grid grid-cols-3 gap-2">
        <div
          data-testid="usage-kpi-total"
          className="rounded-3xl border border-line bg-paper px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-ink/50">전체 발급</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#3D1C02] sm:text-[22px]">
            {loadingFirst ? '–' : `${totalCount}건`}
          </p>
        </div>
        <div
          data-testid="usage-kpi-used"
          className="rounded-3xl border border-[#D4A017]/45 bg-[#FFF8E6] px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-brass-ink">사용 완료</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#7A4E00] sm:text-[22px]">
            {loadingFirst ? '–' : `${usedCount}건`}
          </p>
        </div>
        <div
          data-testid="usage-kpi-rate"
          className="rounded-3xl border border-line bg-paper px-2 py-3 text-center shadow-card sm:px-4"
        >
          <p className="text-[11.5px] font-semibold text-ink/50">사용률</p>
          <p className="mt-1 text-[19px] font-bold leading-none tabular-nums text-[#3D1C02] sm:text-[22px]">
            {loadingFirst ? '–' : `${usageRate}%`}
          </p>
        </div>
      </section>

      {/* 월별 필터 + 검색 + CSV */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <label className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-line-strong bg-white px-4 focus-within:border-brass focus-within:ring-2 focus-within:ring-brass/25">
          <span className="text-[12px] font-semibold text-ink/45">월별</span>
          <select
            data-testid="usage-month-select"
            aria-label="월별 필터"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className="h-9 cursor-pointer bg-transparent pr-1 text-[13.5px] font-semibold text-ink outline-none"
          >
            <option value="all">전체 ({claims.length}건)</option>
            {monthOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.key} ({option.count}건)
              </option>
            ))}
          </select>
        </label>

        <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
          <IconSearch className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/35" />
          <input
            type="search"
            data-testid="usage-search-input"
            aria-label="발급·사용 내역 검색"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="매장명·쿠폰명·닉네임·쿠폰 코드 검색 (예: jk)"
            className={`${inputBaseCls} pl-10 pr-4 text-[16px] sm:text-[13.5px]`}
          />
        </div>

        <button
          type="button"
          data-testid="usage-csv-download"
          onClick={handleDownloadCsv}
          disabled={filtered.length === 0}
          className={`${primaryBtn} shrink-0`}
        >
          <IconTicket className="h-4 w-4" />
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
      ) : claims.length === 0 ? (
        <div
          data-testid="usage-empty"
          className="mt-5 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
        >
          <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
            <IconTicket className="h-7 w-7" />
          </span>
          <p className="mt-3 text-[15.5px] font-semibold text-[#3D1C02]">아직 발급된 쿠폰이 없어요.</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
            고객이 매장 상세에서 &lsquo;쿠폰 받기&rsquo;를 누르면 이곳에 발급 기록이 쌓여요.
          </p>
        </div>
      ) : (
        <>
          {/* 매장별 집계 */}
          <section
            aria-label="매장별 집계"
            data-testid="usage-vendor-summary"
            className="mt-5 rounded-[28px] border border-line bg-paper p-4 shadow-card sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-bold tracking-tight text-[#3D1C02]">매장별 집계</h2>
              <span className="text-[12px] font-semibold text-ink/45">{vendorSummaries.length}곳</span>
            </div>
            {vendorSummaries.length === 0 ? (
              <p className="mt-3 text-[13px] text-ink/55">조건에 맞는 매장이 없어요.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line/70">
                {vendorSummaries.map((summary) => (
                  <li
                    key={summary.vendorKey}
                    data-testid="usage-vendor-row"
                    className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 py-2.5"
                  >
                    <p className="min-w-0 truncate text-[13.5px] font-semibold text-ink" title={summary.vendorName}>
                      {summary.vendorName}
                    </p>
                    <span className="text-right text-[12.5px] tabular-nums text-ink/65">
                      발급 <strong className="font-bold text-ink">{summary.issued}</strong>건
                    </span>
                    <span className="text-right text-[12.5px] tabular-nums text-brass-ink">
                      사용 <strong className="font-bold">{summary.used}</strong>건
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 발급·사용 상세 내역 */}
          <section aria-label="발급·사용 상세 내역" className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-bold tracking-tight text-[#3D1C02]">발급·사용 상세 내역</h2>
              <span className="text-[12px] font-semibold text-ink/45">최신순 · {filtered.length}건</span>
            </div>

            {filtered.length === 0 ? (
              <div
                data-testid="usage-filter-empty"
                className="mt-3 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card"
              >
                <p className="text-[14.5px] font-semibold text-[#3D1C02]">조건에 맞는 내역이 없어요.</p>
                <p className="mt-1 text-[12.5px] text-ink/55">다른 달을 고르거나 검색어를 지워 보세요.</p>
              </div>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {filtered.map((claim) => {
                  const used = Boolean(claim.used_at);
                  return (
                    <li key={claim.id || `${claim.user_id}:${claim.coupon_id}`}>
                      <article
                        data-testid="usage-claim-row"
                        data-used={used ? 'true' : 'false'}
                        className={`rounded-3xl border p-4 shadow-card ${
                          used ? 'border-[#D4A017]/45 bg-paper' : 'border-line bg-paper/70'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[12px] font-semibold text-brass-ink">
                              {claim.vendor_name || '매장명 없음'}
                            </p>
                            <p className="mt-0.5 break-words text-[14.5px] font-bold leading-snug text-ink">
                              {claim.coupon_title || '제휴 쿠폰'}
                            </p>
                          </div>
                          <span
                            data-testid="usage-claim-status"
                            className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold ${
                              used ? 'bg-[#D4A017] text-white' : 'border border-line bg-white text-ink/55'
                            }`}
                          >
                            {used ? (
                              <>
                                <IconCheck className="h-3.5 w-3.5" />
                                사용 완료
                              </>
                            ) : (
                              '보유 중'
                            )}
                          </span>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
                          <span
                            data-testid="usage-claim-code"
                            className="inline-flex items-center rounded-lg border border-dashed border-[#D4A017]/60 bg-[#FFF8E6] px-2 py-0.5 font-mono text-[13px] font-bold tracking-[0.12em] tabular-nums text-[#3D1C02]"
                          >
                            {claim.coupon_code || '—'}
                          </span>
                          <span className="text-ink/65">
                            고객 <strong className="font-semibold text-ink">{claim.user_name || '닉네임 없음'}</strong>
                          </span>
                        </div>

                        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[12px] leading-relaxed">
                          <dt className="text-ink/45">발급</dt>
                          <dd className="tabular-nums text-ink/75">{formatDateTime(claim.claimed_at)}</dd>
                          <dt className="text-ink/45">사용</dt>
                          <dd className={`tabular-nums ${used ? 'font-semibold text-[#7A4E00]' : 'text-ink/55'}`}>
                            {used ? formatDateTime(claim.used_at) : '아직 사용 전'}
                          </dd>
                          {claim.user_email ? (
                            <>
                              <dt className="text-ink/45">이메일</dt>
                              <dd className="break-all text-ink/70">{claim.user_email}</dd>
                            </>
                          ) : null}
                        </dl>
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {/* 토스트 */}
      {toast ? (
        <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4">
          <p
            data-testid="usage-toast"
            className="animate-fade-in rounded-full bg-ink px-4 py-2.5 text-[12.5px] font-medium text-ivory shadow-lift"
          >
            {toast}
          </p>
        </div>
      ) : null}
    </div>
  );
}
