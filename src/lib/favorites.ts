/**
 * 찜한 매장 저장소 + Supabase 동기화 (public.favorites)
 *
 * 1) 브라우저 localStorage — 화면은 항상 localStorage 로 즉시 반응합니다(빠름).
 *    매장별 개별 키(`trau:fav:<id>`)로 저장해 한 키를 통째로 덮어쓰지 않습니다.
 * 2) Supabase public.favorites — 로그인한 사용자의 찜을 서버에 동기화합니다 (폰 ↔ PC).
 *    - 원본 행은 RLS 로 본인만 읽고, 공개 집계 숫자는 get_favorite_counts() RPC 로만 받습니다.
 *    - 테이블·함수가 아직 없거나(SQL 실행 전) 네트워크가 실패해도 절대 throw 하지 않고
 *      조용히 localStorage 만으로 동작합니다 (사이트는 에러 없이 그대로).
 * 3) 매장별 찜 합계 — get_favorite_counts() 결과를 sessionStorage 에 잠깐 캐시해
 *    페이지를 옮길 때 숫자가 깜빡이지 않게 합니다.
 */
import { getSupabase } from './supabase';

export const FAVORITE_KEY_PREFIX = 'trau:fav:';
/** 찜 목록이 바뀔 때 window 에 발생하는 이벤트 이름 */
export const FAVORITES_CHANGED_EVENT = 'trau:favorites-changed';
/** 매장별 찜 합계를 잠깐 기억해 두는 sessionStorage 키 (페이지 이동 때 숫자 깜빡임 방지) */
export const FAVORITE_COUNTS_CACHE_KEY = 'atp:favorite-counts-cache:v1';
const COUNTS_CACHE_MAX_AGE_MS = 5 * 60 * 1000;
/** 이 기기의 찜 목록을 서버와 한 번 맞췄는지 사용자별로 표시 */
const FAVORITE_SYNCED_PREFIX = 'atp:fav-synced:';

type SupabaseErrorLike = { code?: string | null; message?: string | null } | null | undefined;

function storageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

export function loadFavorites(): Set<string> {
  const result = new Set<string>();
  if (!storageAvailable()) return result;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(FAVORITE_KEY_PREFIX)) {
        const id = key.slice(FAVORITE_KEY_PREFIX.length);
        if (id) result.add(id);
      }
    }
  } catch {
    // 저장소 접근이 막힌 브라우저(사생활 보호 모드 등)에서는 빈 목록으로 동작
  }
  return result;
}

export function writeFavorite(vendorId: string, on: boolean): void {
  if (!storageAvailable()) return;
  try {
    const key = `${FAVORITE_KEY_PREFIX}${vendorId}`;
    if (on) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    // 무시: 저장 실패해도 화면은 계속 동작
  }
  // 헤더 프로필 메뉴의 '찜한 업체 N' 배지와 각 화면의 찜 상태를 바로 갱신하도록 알립니다.
  try {
    window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT));
  } catch {
    // 무시
  }
}

/** localStorage 의 찜 목록을 주어진 집합과 똑같이 맞춥니다. 바뀌었으면 true. */
function writeFavoritesSet(ids: Set<string>): boolean {
  if (!storageAvailable()) return false;
  let changed = false;
  try {
    const existingKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(FAVORITE_KEY_PREFIX)) existingKeys.push(key);
    }
    for (const key of existingKeys) {
      const id = key.slice(FAVORITE_KEY_PREFIX.length);
      if (!ids.has(id)) {
        window.localStorage.removeItem(key);
        changed = true;
      }
    }
    for (const id of ids) {
      const key = `${FAVORITE_KEY_PREFIX}${id}`;
      if (window.localStorage.getItem(key) !== '1') {
        window.localStorage.setItem(key, '1');
        changed = true;
      }
    }
  } catch {
    return false;
  }
  if (changed) {
    try {
      window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT));
    } catch {
      // 무시
    }
  }
  return changed;
}

/** 찜 개수 표기 — 천 단위 콤마, 0 이하면 빈 문자열 */
export function formatFavoriteCount(value: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '';
  return String(Math.floor(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * public.favorites 테이블 또는 get_favorite_counts() 함수가 아직 없는지 판별합니다.
 * - PGRST205 / 42P01: 테이블이 스키마 캐시·DB 에 없음
 * - PGRST202 / 42883: 함수(RPC)가 스키마 캐시·DB 에 없음
 */
export function isFavoritesSchemaMissing(error: SupabaseErrorLike): boolean {
  if (!error) return false;
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').toLowerCase();
  if (code === 'PGRST205' || code === '42P01' || code === 'PGRST202' || code === '42883') return true;
  if (message.includes('favorites') && (message.includes('does not exist') || message.includes('could not find'))) {
    return true;
  }
  if (message.includes('get_favorite_counts') && (message.includes('schema cache') || message.includes('does not exist'))) {
    return true;
  }
  return false;
}

/* ───────────────────────── 매장별 찜 합계 (공개 집계 RPC) ───────────────────────── */

export interface FavoriteCountsResult {
  /** 매장 id → 찜한 사람 수 (0 은 항목에 없음) */
  counts: Record<string, number>;
  /** public.favorites / get_favorite_counts() 가 아직 없을 때 true */
  schemaMissing: boolean;
  error: string | null;
}

function normalizeCountValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value));
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Math.max(0, Math.trunc(Number(value)));
  return 0;
}

function normalizeFavoriteCountRows(data: unknown): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!Array.isArray(data)) return counts;
  for (const row of data) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const vendorId = typeof record.vendor_id === 'string' ? record.vendor_id.trim() : '';
    if (!vendorId) continue;
    const count = normalizeCountValue(record.count ?? record.favorite_count ?? record.cnt);
    if (count > 0) counts[vendorId] = count;
  }
  return counts;
}

/**
 * 매장별 찜 합계 (vendor_id, count) 를 읽습니다.
 * 절대 throw 하지 않습니다 — 실패하면 빈 객체를 돌려줍니다.
 */
export async function fetchFavoriteCounts(): Promise<FavoriteCountsResult> {
  try {
    const { data, error } = await getSupabase().rpc('get_favorite_counts');
    if (error) {
      const schemaMissing = isFavoritesSchemaMissing(error);
      return {
        counts: {},
        schemaMissing,
        error: schemaMissing ? null : error.message || '찜 개수를 불러오지 못했어요.',
      };
    }
    return { counts: normalizeFavoriteCountRows(data), schemaMissing: false, error: null };
  } catch (cause) {
    return {
      counts: {},
      schemaMissing: false,
      error: cause instanceof Error ? cause.message : '찜 개수를 불러오지 못했어요.',
    };
  }
}

export function readFavoriteCountsCache(): Record<string, number> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(FAVORITE_COUNTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: unknown; counts?: unknown };
    if (!parsed || typeof parsed.at !== 'number' || !parsed.counts || typeof parsed.counts !== 'object') return null;
    if (Date.now() - parsed.at > COUNTS_CACHE_MAX_AGE_MS) return null;
    const counts: Record<string, number> = {};
    for (const [vendorId, value] of Object.entries(parsed.counts as Record<string, unknown>)) {
      const count = normalizeCountValue(value);
      if (vendorId && count > 0) counts[vendorId] = count;
    }
    return counts;
  } catch {
    return null;
  }
}

export function writeFavoriteCountsCache(counts: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(FAVORITE_COUNTS_CACHE_KEY, JSON.stringify({ at: Date.now(), counts }));
  } catch {
    // 저장소를 쓸 수 없으면 캐시 없이 동작
  }
}

/* ───────────────────────── 내 찜 서버 동기화 (public.favorites) ───────────────────────── */

export interface FavoritePushResult {
  ok: boolean;
  schemaMissing: boolean;
}

/**
 * 내 찜 1건을 public.favorites 에 추가(on) 또는 해제(off)합니다.
 * - 추가: (user_id, vendor_id) 기본키 충돌은 무시(이미 있으면 그대로)
 * - 실패·테이블 없음: 조용히 결과만 돌려줍니다 (localStorage 로 계속 동작)
 */
export async function pushFavoriteToServer(userId: string, vendorId: string, on: boolean): Promise<FavoritePushResult> {
  if (!userId || !vendorId) return { ok: false, schemaMissing: false };
  try {
    const supabase = getSupabase();
    if (on) {
      const { error } = await supabase
        .from('favorites')
        .upsert({ user_id: userId, vendor_id: vendorId }, { onConflict: 'user_id,vendor_id', ignoreDuplicates: true });
      if (error) return { ok: false, schemaMissing: isFavoritesSchemaMissing(error) };
      return { ok: true, schemaMissing: false };
    }
    const { error } = await supabase.from('favorites').delete().eq('user_id', userId).eq('vendor_id', vendorId);
    if (error) return { ok: false, schemaMissing: isFavoritesSchemaMissing(error) };
    return { ok: true, schemaMissing: false };
  } catch {
    return { ok: false, schemaMissing: false };
  }
}

export interface MyFavoritesFetchResult {
  ids: string[];
  schemaMissing: boolean;
  error: string | null;
}

/** 로그인한 나의 찜 목록 (RLS: 본인 행만) — 폰 ↔ PC 동기화용 */
export async function fetchMyFavoriteIds(userId: string): Promise<MyFavoritesFetchResult> {
  if (!userId) return { ids: [], schemaMissing: false, error: null };
  try {
    const { data, error } = await getSupabase().from('favorites').select('vendor_id').eq('user_id', userId);
    if (error) {
      const schemaMissing = isFavoritesSchemaMissing(error);
      return {
        ids: [],
        schemaMissing,
        error: schemaMissing ? null : error.message || '찜 목록을 불러오지 못했어요.',
      };
    }
    const ids: string[] = [];
    if (Array.isArray(data)) {
      for (const row of data) {
        const record = row as Record<string, unknown>;
        if (typeof record.vendor_id === 'string' && record.vendor_id) ids.push(record.vendor_id);
      }
    }
    return { ids, schemaMissing: false, error: null };
  } catch (cause) {
    return {
      ids: [],
      schemaMissing: false,
      error: cause instanceof Error ? cause.message : '찜 목록을 불러오지 못했어요.',
    };
  }
}

export interface FavoritesHydrateResult {
  synced: boolean;
  schemaMissing: boolean;
  /** 이 기기의 localStorage 목록이 바뀌었는지 (바뀌면 FAVORITES_CHANGED_EVENT 발생) */
  changed: boolean;
  /** 이 기기에만 있던 찜을 서버로 올린 개수 (첫 동기화) */
  pushed: number;
}

/**
 * 로그인 사용자의 찜 목록을 서버(public.favorites)와 맞춥니다 (폰 ↔ PC).
 * - 그 사용자의 첫 동기화: 이 기기에만 있던 찜을 서버로 올리고 합집합을 유지합니다
 *   (SQL 실행 전에 이 기기에 저장해 둔 찜도 그대로 살립니다).
 * - 이후 동기화: 서버가 기준 — 다른 기기에서 해제한 찜도 이 기기에 그대로 반영합니다.
 * - 테이블이 없거나 실패하면 절대 throw 하지 않고 아무것도 바꾸지 않습니다.
 */
export async function hydrateFavoritesFromServer(userId: string): Promise<FavoritesHydrateResult> {
  if (!userId) return { synced: false, schemaMissing: false, changed: false, pushed: 0 };
  const remote = await fetchMyFavoriteIds(userId);
  if (remote.error || remote.schemaMissing) {
    return { synced: false, schemaMissing: remote.schemaMissing, changed: false, pushed: 0 };
  }
  const remoteSet = new Set(remote.ids);
  const local = loadFavorites();
  let firstSync = false;
  try {
    firstSync = window.localStorage.getItem(`${FAVORITE_SYNCED_PREFIX}${userId}`) !== '1';
  } catch {
    firstSync = false;
  }
  const next = new Set<string>();
  const toPush: string[] = [];
  if (firstSync) {
    for (const id of local) next.add(id);
    for (const id of remoteSet) next.add(id);
    for (const id of next) if (!remoteSet.has(id)) toPush.push(id);
  } else {
    for (const id of remoteSet) next.add(id);
  }
  const changed = writeFavoritesSet(next);
  try {
    window.localStorage.setItem(`${FAVORITE_SYNCED_PREFIX}${userId}`, '1');
  } catch {
    // 무시
  }
  let pushed = 0;
  for (const id of toPush) {
    const result = await pushFavoriteToServer(userId, id, true);
    if (result.ok) pushed += 1;
  }
  return { synced: true, schemaMissing: false, changed, pushed };
}
