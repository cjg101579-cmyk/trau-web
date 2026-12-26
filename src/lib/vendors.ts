import aiSummariesRaw from '@/data/ai_summaries.json';
import dressRaw from '@/data/dress.json';
import hallsRaw from '@/data/halls.json';
import hanbokRaw from '@/data/hanbok.json';
import makeupRaw from '@/data/makeup.json';
import studioRaw from '@/data/studio.json';
import suitsRaw from '@/data/suits.json';
import { CATEGORIES, ENABLED_CATEGORIES, type CategoryConfig } from '@/config/categories';
import type { AiSummary, CategoryId, DressType, HallType, RawNaverRecord, SuitType, Vendor } from './types';

/** 공개 웹·공식 채널 기반 AI 분석 요약 (src/data/ai_summaries.json) — id 로 조회 */
const AI_SUMMARIES: Record<string, AiSummary> = (aiSummariesRaw ?? {}) as Record<string, AiSummary>;

type RawRecord = RawNaverRecord & Record<string, unknown>;

/**
 * 카테고리별 원본 JSON.
 * 데이터가 준비되면 src/data/<파일>.json 내용을 교체하고
 * src/config/categories.ts 의 enabled 를 true 로 바꾸면 바로 반영됩니다.
 * (JSON 은 한글 키 원본 형식과 영문 키 정규 형식을 모두 지원합니다)
 */
const RAW_BY_CATEGORY: Record<CategoryId, unknown> = {
  suit: suitsRaw,
  hanbok: hanbokRaw,
  studio: studioRaw,
  makeup: makeupRaw,
  hall: hallsRaw,
  dress: dressRaw,
};

const HALL_TYPES: HallType[] = ['일반 예식장', '호텔 예식장'];

function toHallType(value: unknown): HallType | undefined {
  const text = toStr(value);
  return (HALL_TYPES as string[]).includes(text) ? (text as HallType) : undefined;
}

const SUB_TYPES = ['rental', 'custom', 'both'] as const;

/** dress·suit 공통 subType 정규화 (rental · custom · both 이외의 값은 무시) */
function toSubType<T extends DressType | SuitType>(value: unknown): T | undefined {
  const text = toStr(value);
  return (SUB_TYPES as readonly string[]).includes(text) ? (text as T) : undefined;
}

/** http(s) 주소만 홈페이지 링크로 노출합니다. */
function toHttpUrl(value: unknown): string | null {
  const text = toStr(value);
  return /^https?:\/\//i.test(text) ? text : null;
}

function toStr(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function toNum(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function normalizeRecord(
  raw: RawRecord,
  category: CategoryId,
  index: number,
  usedIds: Set<string>,
): Vendor | null {
  const name = toStr(raw.상호명 ?? raw.name);
  if (!name) return null;
  if (raw.is_active === false) return null;

  const placeId = toStr(raw.플레이스ID ?? raw.naver_place_id);
  const order = toNum(raw.번호 ?? raw.number ?? raw.order) ?? index + 1;

  let id = toStr(raw.id) || placeId || `v-${order}`;
  if (usedIds.has(id)) {
    let suffix = 2;
    while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
    id = `${id}-${suffix}`;
  }
  usedIds.add(id);

  const naverMapUrl =
    toStr(raw['네이버지도 링크'] ?? raw.naver_map_url ?? raw.naverMapUrl) ||
    (placeId ? `https://map.naver.com/p/entry/place/${placeId}` : '');

  const rawCategory = toStr(raw.category);
  const subCategory =
    toStr(raw.sub_category ?? raw.subCategory) || (rawCategory && rawCategory !== category ? rawCategory : '');

  const instagramUrl = toStr(raw.instagram_url ?? raw.instagramUrl ?? raw.instagram) || null;
  const homepageUrl = toHttpUrl(raw.homepage_url ?? raw.homepageUrl ?? raw.homepage);
  const blogUrl = toHttpUrl(raw.blog_url ?? raw.blogUrl ?? raw.blog);
  const hallType = category === 'hall' ? toHallType(raw.hallType) : undefined;
  const dressType = category === 'dress' ? toSubType<DressType>(raw.subType) : undefined;
  const suitType = category === 'suit' ? toSubType<SuitType>(raw.subType) : undefined;

  return {
    id,
    category,
    name,
    sido: toStr(raw.시도 ?? raw.sido),
    sigungu: toStr(raw.시군구 ?? raw.sigungu),
    address: toStr(raw.주소 ?? raw.address),
    phone: toStr(raw.전화번호 ?? raw.phone),
    // 영업시간 스냅샷(hoursNote)은 혼동을 줄 수 있어 매장 모델에서 제외합니다.
    naverMapUrl,
    instagramUrl,
    ...(homepageUrl ? { homepageUrl } : {}),
    ...(blogUrl ? { blogUrl } : {}),
    ...(hallType ? { hallType } : {}),
    ...(dressType ? { dressType } : {}),
    ...(suitType ? { suitType } : {}),
    naverPlaceId: placeId,
    lat: toNum(raw.latitude ?? raw.lat),
    lng: toNum(raw.longitude ?? raw.lng),
    // 순위(지역내순위·naver_rank)와 내부 선정 메모(선정근거·비고)는 고객 화면·클라이언트 데이터에 포함하지 않습니다.
    subCategory,
    group: toStr(raw.구분 ?? raw.group),
    order,
    customDescription: toStr(raw.custom_description ?? raw.customDescription) || undefined,
  };
}

const categoryCache = new Map<CategoryId, Vendor[]>();

export function getVendorsByCategory(category: CategoryId): Vendor[] {
  const cached = categoryCache.get(category);
  if (cached) return cached;

  const rawList = RAW_BY_CATEGORY[category];
  const usedIds = new Set<string>();
  const vendors: Vendor[] = [];
  if (Array.isArray(rawList)) {
    rawList.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object') return;
      const record = normalizeRecord(entry as RawRecord, category, index, usedIds);
      if (record) {
        const ai = AI_SUMMARIES[record.id];
        if (ai && typeof ai.summary === 'string' && ai.summary.trim()) {
          record.aiSummary = {
            summary: ai.summary.trim(),
            sources: Array.isArray(ai.sources) ? ai.sources.filter((s) => typeof s === 'string' && s.trim()) : [],
          };
        }
        vendors.push(record);
      }
    });
  }
  vendors.sort((a, b) => a.order - b.order);
  categoryCache.set(category, vendors);
  return vendors;
}

/** 모든 카테고리(비활성 포함) 매장 — 상세 페이지·사이트맵에서 사용 */
export const ALL_VENDORS: Vendor[] = CATEGORIES.flatMap((category) => getVendorsByCategory(category.id));

const VENDOR_BY_ID = new Map<string, Vendor>(ALL_VENDORS.map((vendor) => [vendor.id, vendor]));

export function getVendorById(rawId: string): Vendor | undefined {
  const direct = VENDOR_BY_ID.get(rawId);
  if (direct) return direct;
  try {
    return VENDOR_BY_ID.get(decodeURIComponent(rawId));
  } catch {
    return undefined;
  }
}

export function getVendorIds(): string[] {
  return ALL_VENDORS.map((vendor) => vendor.id);
}

/** 카테고리 설정 (UI 노출용 enabled 목록은 ENABLED_CATEGORIES) */
export function getEnabledCategories(): CategoryConfig[] {
  return ENABLED_CATEGORIES;
}

export function getCategoryCounts(): Record<CategoryId, number> {
  const counts: Record<CategoryId, number> = { suit: 0, hanbok: 0, studio: 0, makeup: 0, hall: 0, dress: 0 };
  for (const category of CATEGORIES) {
    counts[category.id] = getVendorsByCategory(category.id).length;
  }
  return counts;
}
