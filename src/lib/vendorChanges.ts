/**
 * 업체 정보 오버레이 — Supabase `public.vendor_changes`.
 *
 * 기존 2,038곳 정적 JSON(src/data/*.json)은 건드리지 않고, 그 위에 덮어쓰는 얇은 변경표입니다.
 *  - action 'update': 기존 매장의 이름·전화·주소·영업시간·인스타·홈페이지·소개를 덮어씀
 *  - action 'hide'  : 기존 매장을 목록·지도·검색·상세에서 숨김 (행을 지우면 원래대로)
 *  - action 'add'   : 새 매장 추가 (vendor_id = custom-xxxxxxxx)
 *
 * · 읽기: 누구나 (공개 매장 정보 오버레이)
 * · 쓰기: 관리자 이메일(cjg1015@nate.com)로 로그인한 세션만 — Supabase RLS 가 막습니다. (supabase/admin.sql)
 * · 테이블이 아직 없거나 실패해도 사이트는 빈 오버레이(원본 그대로)로 조용히 동작합니다.
 */
import type { CategoryId, Vendor } from './types';
import { getSupabase } from './supabase';

/** 업체 변경이 반영됐을 때 window 에 발생하는 이벤트 */
export const VENDOR_CHANGES_UPDATED_EVENT = 'trau:vendor-changes-updated';

export type VendorChangeAction = 'add' | 'update' | 'hide';

/** public.vendor_changes 테이블 1행 */
export interface VendorChangeRow {
  id: string;
  vendor_id: string;
  action: VendorChangeAction;
  category: string | null;
  name: string | null;
  phone: string | null;
  address: string | null;
  hours: string | null;
  instagram_url: string | null;
  homepage_url: string | null;
  ai_summary: string | null;
  lat: number | null;
  lng: number | null;
  sido: string | null;
  sigungu: string | null;
  created_at: string;
  updated_at: string;
}

/** 관리자 페이지가 등록·수정할 때 보내는 값 */
export interface VendorChangeInput {
  vendor_id: string;
  action: VendorChangeAction;
  category: string | null;
  name: string | null;
  phone: string | null;
  address: string | null;
  hours: string | null;
  instagram_url: string | null;
  homepage_url: string | null;
  ai_summary: string | null;
  lat: number | null;
  lng: number | null;
  sido: string | null;
  sigungu: string | null;
}

export interface VendorChangesFetchResult {
  changes: VendorChangeRow[];
  tableMissing: boolean;
  error: string | null;
}

export interface VendorChangeMutationResult {
  change: VendorChangeRow | null;
  tableMissing: boolean;
  error: string | null;
}

type SupabaseErrorLike = { code?: string | null; message?: string | null } | null | undefined;

/** public.vendor_changes 테이블이 아직 없는지 판별 */
export function isVendorChangesTableMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST205' || code === '42P01') return true;
  if (message.includes('vendor_changes') && (message.includes('does not exist') || message.includes('could not find'))) {
    return true;
  }
  if (message.includes('relation') && message.includes('vendor_changes')) return true;
  return false;
}

/** 앱의 카테고리 id 로 정규화 ('suits' 같은 옛 표기도 받아 줍니다) */
export function toCategoryId(value: string | null | undefined): CategoryId | null {
  const raw = (value ?? '').trim().toLowerCase();
  if (raw === 'suit' || raw === 'suits') return 'suit';
  if (raw === 'hanbok') return 'hanbok';
  if (raw === 'studio') return 'studio';
  if (raw === 'makeup') return 'makeup';
  if (raw === 'hall' || raw === 'halls') return 'hall';
  if (raw === 'dress') return 'dress';
  return null;
}

function textOrNull(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return null;
  return String(value);
}

function numOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function normalizeVendorChangeRow(row: unknown): VendorChangeRow | null {
  if (!row || typeof row !== 'object') return null;
  const record = row as Record<string, unknown>;
  if (typeof record.id !== 'string' || !record.id) return null;
  if (typeof record.vendor_id !== 'string' || !record.vendor_id) return null;
  const action: VendorChangeAction =
    record.action === 'add' || record.action === 'hide' ? record.action : 'update';
  return {
    id: record.id,
    vendor_id: record.vendor_id,
    action,
    category: textOrNull(record.category),
    name: textOrNull(record.name),
    phone: textOrNull(record.phone),
    address: textOrNull(record.address),
    hours: textOrNull(record.hours),
    instagram_url: textOrNull(record.instagram_url),
    homepage_url: textOrNull(record.homepage_url),
    ai_summary: textOrNull(record.ai_summary),
    lat: numOrNull(record.lat),
    lng: numOrNull(record.lng),
    sido: textOrNull(record.sido),
    sigungu: textOrNull(record.sigungu),
    created_at: typeof record.created_at === 'string' ? record.created_at : '',
    updated_at: typeof record.updated_at === 'string' ? record.updated_at : '',
  };
}

/** 전체 변경표 읽기 (누구나 읽을 수 있음 — 사이트 병합용). 절대 throw 하지 않습니다. */
export async function fetchVendorChanges(): Promise<VendorChangesFetchResult> {
  try {
    const { data, error } = await getSupabase()
      .from('vendor_changes')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      return {
        changes: [],
        tableMissing: isVendorChangesTableMissing(error),
        error: error.message || '업체 변경 내역을 불러오지 못했어요.',
      };
    }
    const changes: VendorChangeRow[] = [];
    if (Array.isArray(data)) {
      for (const row of data) {
        const normalized = normalizeVendorChangeRow(row);
        if (normalized) changes.push(normalized);
      }
    }
    return { changes, tableMissing: false, error: null };
  } catch (cause) {
    return {
      changes: [],
      tableMissing: false,
      error: cause instanceof Error ? cause.message : '업체 변경 내역을 불러오지 못했어요.',
    };
  }
}

function describeMutationError(error: SupabaseErrorLike): { tableMissing: boolean; error: string } {
  if (isVendorChangesTableMissing(error)) {
    return { tableMissing: true, error: 'Supabase SQL 실행 전이에요.' };
  }
  const code = (error?.code ?? '').trim();
  const message = (error?.message ?? '').toLowerCase();
  if (code === '42501' || message.includes('row-level security')) {
    return { tableMissing: false, error: '관리자 권한이 없어 저장하지 못했어요. 관리자 계정으로 다시 로그인해 주세요.' };
  }
  if (code === '23505') {
    return { tableMissing: false, error: '이미 이 매장의 변경 내역이 있어요. 목록에서 수정해 주세요.' };
  }
  if (code === 'PGRST116') {
    return { tableMissing: false, error: '변경 내역을 찾을 수 없거나 변경 권한이 없어요.' };
  }
  return { tableMissing: false, error: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.' };
}

export async function createVendorChange(input: VendorChangeInput): Promise<VendorChangeMutationResult> {
  try {
    const { data, error } = await getSupabase().from('vendor_changes').insert(input).select().single();
    if (error) return { change: null, ...describeMutationError(error) };
    return { change: normalizeVendorChangeRow(data), tableMissing: false, error: null };
  } catch {
    return { change: null, tableMissing: false, error: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

export async function updateVendorChange(
  id: string,
  input: Partial<VendorChangeInput>,
): Promise<VendorChangeMutationResult> {
  try {
    const { data, error } = await getSupabase().from('vendor_changes').update(input).eq('id', id).select().single();
    if (error) return { change: null, ...describeMutationError(error) };
    return { change: normalizeVendorChangeRow(data), tableMissing: false, error: null };
  } catch {
    return { change: null, tableMissing: false, error: '수정하지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

export async function deleteVendorChange(id: string): Promise<{ tableMissing: boolean; error: string | null }> {
  try {
    const { error } = await getSupabase().from('vendor_changes').delete().eq('id', id);
    if (error) {
      const described = describeMutationError(error);
      return { tableMissing: described.tableMissing, error: described.error };
    }
    return { tableMissing: false, error: null };
  } catch {
    return { tableMissing: false, error: '되돌리지 못했어요. 잠시 후 다시 시도해 주세요.' };
  }
}

/** 업체 변경이 반영됐음을 사이트 전체(오버레이 로더)에 알립니다 */
export function notifyVendorChangesUpdated(): void {
  try {
    window.dispatchEvent(new Event(VENDOR_CHANGES_UPDATED_EVENT));
  } catch {
    // 무시
  }
}

/* ───────────────────────── 정적 매장 + 오버레이 병합 ───────────────────────── */

/** 'add' 행 → 새 Vendor (신규 매장). 'add' 가 아니거나 카테고리를 알 수 없으면 null */
export function vendorChangeToVendor(change: VendorChangeRow, orderBase = 100000): Vendor | null {
  if (change.action !== 'add') return null;
  const category = toCategoryId(change.category);
  const name = (change.name ?? '').trim();
  if (!category || !name) return null;
  const summary = (change.ai_summary ?? '').trim();
  return {
    id: change.vendor_id,
    category,
    name,
    sido: (change.sido ?? '').trim(),
    sigungu: (change.sigungu ?? '').trim(),
    address: (change.address ?? '').trim(),
    phone: (change.phone ?? '').trim(),
    hoursNote: (change.hours ?? '').trim() || null,
    naverMapUrl: '',
    instagramUrl: (change.instagram_url ?? '').trim() || null,
    homepageUrl: (change.homepage_url ?? '').trim() || null,
    naverPlaceId: '',
    lat: change.lat,
    lng: change.lng,
    subCategory: '',
    group: '',
    order: orderBase,
    aiSummary: summary ? { summary, sources: [] } : undefined,
  };
}

/** 기존 매장에 'update' 행을 덮어씁니다. 행에 null 인 칸은 원래 값을 유지합니다. */
export function applyVendorChange(vendor: Vendor, change: VendorChangeRow): Vendor {
  if (change.action === 'hide') return vendor;
  const pick = (patched: string | null, fallback: string): string =>
    patched === null ? fallback : patched.trim();
  const pickNullable = (patched: string | null, fallback: string | null | undefined): string | null =>
    patched === null ? (fallback ?? null) : patched.trim() || null;
  const summaryText = change.ai_summary === null ? null : change.ai_summary.trim();
  return {
    ...vendor,
    name: pick(change.name, vendor.name) || vendor.name,
    phone: pick(change.phone, vendor.phone),
    address: pick(change.address, vendor.address),
    hoursNote: pickNullable(change.hours, vendor.hoursNote),
    instagramUrl: pickNullable(change.instagram_url, vendor.instagramUrl),
    homepageUrl: pickNullable(change.homepage_url, vendor.homepageUrl),
    sido: change.sido === null ? vendor.sido : change.sido.trim() || vendor.sido,
    sigungu: change.sigungu === null ? vendor.sigungu : change.sigungu.trim(),
    lat: change.lat ?? vendor.lat,
    lng: change.lng ?? vendor.lng,
    aiSummary:
      summaryText === null
        ? vendor.aiSummary
        : summaryText
          ? { summary: summaryText, sources: vendor.aiSummary?.sources ?? [] }
          : undefined,
  };
}

/** 병합에 필요한 최소 자료 묶음 (VendorChangesProvider 가 만들어 넘깁니다) */
export interface VendorOverlayData {
  hiddenIds: Set<string>;
  changeByVendorId: Map<string, VendorChangeRow>;
  additions: Vendor[];
}
