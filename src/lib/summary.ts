import { getVendorCoupon } from '@/config/coupons';
import type { CategoryId, Vendor } from './types';

/**
 * 매장 소개 요약 — 100% 팩트 기반.
 *
 * 이 함수는 외부 크롤링·AI 추론 없이, 우리가 이미 검증해 가진 필드
 * (name, category, subCategory, sido, sigungu, phone, instagramUrl, 제휴 쿠폰 보유 여부)만으로
 * 1~2줄짜리 자연스러운 한국어 소개 문장과 핵심 팩트 칩을 만듭니다.
 *
 * 없는 혜택(주차·무료·할인·리뷰 등)은 절대 만들지 않습니다.
 * 추후 입점·제휴 문의로 업체가 직접 보내 준 소개글(customDescription)이 들어오면
 * 자동 문장 대신 그 글을 우선 노출합니다.
 */

export type VendorSummaryChipKey = 'region' | 'subCategory' | 'instagram' | 'phone' | 'directions' | 'coupon';

export interface VendorSummaryChip {
  key: VendorSummaryChipKey;
  label: string;
}

export interface VendorSummary {
  /** 박스 제목 — 팩트 요약은 '매장 안내', AI 분석 요약은 'AI가 분석한 매장' */
  title: string;
  /** 소개 문장 (업체 제공 글 > AI 분석 요약 > 자동 생성 문장) */
  description: string;
  /** 해당하는 것만 담은 핵심 팩트 칩 */
  chips: VendorSummaryChip[];
  /** true = 업체가 직접 보내 준 소개글, false = AI 분석·자동 요약 */
  isCustom: boolean;
  /** 소개글 출처 */
  source: 'custom' | 'ai' | 'generated';
  /** AI 분석 요약일 때만 붙는 하단 작은 면책 문구 */
  disclaimer?: string;
}

/** 박스 제목 — 기본 팩트 요약 */
const SUMMARY_TITLE = '매장 안내';
/** 박스 제목 — 공개 웹 기반 AI 분석 요약 */
const AI_SUMMARY_TITLE = 'AI가 분석한 매장';
/** AI 분석 요약 하단 면책 문구 */
const AI_SUMMARY_DISCLAIMER =
  '공개된 웹·공식 채널 정보를 바탕으로 AI가 요약한 안내예요. 실제 내용과 다를 수 있으니 방문 전 매장에 확인해 주세요.';

/** 문장에 쓰는 카테고리 이름 (매장 명사 포함) */
const CATEGORY_NOUN: Record<CategoryId, string> = {
  suit: '맞춤 정장·예복 매장',
  hanbok: '한복 맞춤·대여 매장',
  studio: '웨딩 촬영 스튜디오',
  makeup: '웨딩 헤어·메이크업 매장',
  hall: '예식장·웨딩홀',
  dress: '웨딩 드레스 매장',
};

/** 지역 칩·문장에 쓰는 짧은 시도 이름 */
const SIDO_SHORT: Record<string, string> = {
  서울특별시: '서울',
  부산광역시: '부산',
  대구광역시: '대구',
  인천광역시: '인천',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  경기도: '경기',
  강원특별자치도: '강원',
  강원도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라북도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
  제주도: '제주',
};

type FollowUpKey = 'instagram_phone' | 'phone' | 'instagram' | 'plain';

/**
 * 카테고리·데이터(인스타그램 유무·전화번호 유무)에 따른 두 번째 문장 변주.
 * 매장 id 해시로 골라 같은 카테고리라도 문장이 똑같이 보이지 않게 합니다.
 * 사실 외의 약속(주차·무료·할인·리뷰 등)은 쓰지 않습니다.
 */
const FOLLOW_UPS: Record<CategoryId, Record<FollowUpKey, string[]>> = {
  suit: {
    instagram_phone: [
      '공식 인스타그램에서 제작 사례와 스타일을 미리 살펴보고, 전화·길찾기로 방문을 준비해 보세요.',
      '공식 인스타그램에서 스타일을 둘러본 뒤 전화나 길찾기로 문의해 보세요.',
    ],
    phone: [
      '전화로 문의하거나 카카오맵·티맵 길찾기로 방문 일정을 잡아 보세요.',
      '전화 상담이나 카카오맵·티맵 길찾기로 방문을 준비해 보세요.',
    ],
    instagram: ['공식 인스타그램에서 스타일을 살펴보고, 카카오맵·티맵 길찾기로 방문 위치를 확인해 보세요.'],
    plain: ['카카오맵·티맵 길찾기로 매장 위치를 확인해 보세요.'],
  },
  hanbok: {
    instagram_phone: [
      '공식 인스타그램에서 한복 스타일을 살펴보고, 전화나 길찾기로 상담·방문을 준비해 보세요.',
      '공식 인스타그램을 둘러본 뒤 전화로 상담하거나 길찾기로 방문 일정을 잡아 보세요.',
    ],
    phone: [
      '전화로 상담하거나 카카오맵·티맵 길찾기로 방문 일정을 잡아 보세요.',
      '전화 문의나 카카오맵·티맵 길찾기로 상담·방문을 준비해 보세요.',
    ],
    instagram: ['공식 인스타그램에서 한복 스타일을 살펴보고, 카카오맵·티맵 길찾기로 방문 위치를 확인해 보세요.'],
    plain: ['카카오맵·티맵 길찾기로 매장 위치를 확인해 보세요.'],
  },
  studio: {
    instagram_phone: [
      '공식 인스타그램에서 촬영 무드와 포트폴리오를 미리 확인하고, 매장 자세히 보기에서 추가 정보를 볼 수 있어요.',
      '공식 인스타그램에서 촬영 스타일을 먼저 살펴본 뒤 전화나 길찾기로 문의해 보세요.',
    ],
    phone: [
      '매장 자세히 보기에서 추가 정보를 확인하고, 전화나 길찾기로 문의해 보세요.',
      '전화로 문의하거나 카카오맵·티맵 길찾기로 방문 동선을 확인해 보세요.',
    ],
    instagram: ['공식 인스타그램에서 촬영 무드와 포트폴리오를 미리 확인해 보세요.'],
    plain: ['카카오맵·티맵 길찾기로 매장 위치를 확인해 보세요.'],
  },
  makeup: {
    instagram_phone: [
      '공식 인스타그램에서 스타일링을 먼저 둘러본 뒤 전화나 길찾기로 방문해 보세요.',
      '공식 인스타그램에서 헤어·메이크업 스타일을 확인하고, 전화로 상담하거나 길찾기로 방문해 보세요.',
    ],
    phone: [
      '전화로 상담하거나 카카오맵·티맵 길찾기로 방문 일정을 잡아 보세요.',
      '전화 문의나 카카오맵·티맵 길찾기로 상담·방문을 준비해 보세요.',
    ],
    instagram: ['공식 인스타그램에서 스타일링을 살펴보고, 카카오맵·티맵 길찾기로 방문 위치를 확인해 보세요.'],
    plain: ['카카오맵·티맵 길찾기로 매장 위치를 확인해 보세요.'],
  },
  hall: {
    instagram_phone: [
      '공식 인스타그램에서 예식장 분위기를 미리 살펴보고, 전화로 예식 상담을 문의하거나 길찾기로 위치를 확인해 보세요.',
      '공식 인스타그램을 둘러본 뒤 전화로 상담하거나 카카오맵·티맵 길찾기로 방문 일정을 잡아 보세요.',
    ],
    phone: [
      '전화로 예식 상담을 문의하거나 카카오맵·티맵 길찾기로 방문 일정을 잡아 보세요.',
      '전화 상담이나 카카오맵·티맵 길찾기로 방문을 준비해 보세요.',
    ],
    instagram: ['공식 인스타그램에서 예식장 분위기를 살펴보고, 카카오맵·티맵 길찾기로 방문 위치를 확인해 보세요.'],
    plain: ['카카오맵·티맵 길찾기로 매장 위치를 확인해 보세요.'],
  },
  dress: {
    instagram_phone: [
      '공식 인스타그램에서 드레스 스타일을 미리 살펴보고, 전화나 길찾기로 상담·방문을 준비해 보세요.',
      '공식 인스타그램을 둘러본 뒤 전화로 상담하거나 길찾기로 방문 일정을 잡아 보세요.',
    ],
    phone: [
      '전화로 상담하거나 카카오맵·티맵 길찾기로 방문 일정을 잡아 보세요.',
      '전화 문의나 카카오맵·티맵 길찾기로 상담·방문을 준비해 보세요.',
    ],
    instagram: ['공식 인스타그램에서 드레스 스타일을 살펴보고, 카카오맵·티맵 길찾기로 방문 위치를 확인해 보세요.'],
    plain: ['카카오맵·티맵 길찾기로 매장 위치를 확인해 보세요.'],
  },
};

function trimStr(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** '서울 강남구' 같은 짧은 지역 라벨 — 시군구가 시도와 같으면(세종) 한 번만 */
export function shortRegion(vendor: Pick<Vendor, 'sido' | 'sigungu'>): string {
  const sidoRaw = trimStr(vendor.sido);
  const sido = SIDO_SHORT[sidoRaw] ?? sidoRaw;
  const sigunguRaw = trimStr(vendor.sigungu);
  const sigungu = sigunguRaw && sigunguRaw !== sidoRaw ? sigunguRaw : '';
  return [sido, sigungu].filter(Boolean).join(' ');
}

/** 세부 업종 표시 — '사진,스튜디오' → '사진·스튜디오' */
export function formatSubCategory(subCategory: string | null | undefined): string {
  return trimStr(subCategory).replace(/\s*,\s*/g, '·');
}

/** 문자열을 0..count-1 로 고르게 매핑 (SSR·CSR 동일 결과) */
function variantIndex(seed: string, count: number): number {
  if (count <= 1) return 0;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return hash % count;
}

export function buildVendorSummary(
  vendor: Vendor,
  /** 제휴 쿠폰 보유 여부 — 화면에서 Supabase 활성 쿠폰까지 합쳐 넘깁니다. 생략하면 코드 고정 쿠폰만 확인 */
  hasCoupon: boolean = Boolean(getVendorCoupon(vendor.id)),
): VendorSummary {
  const region = shortRegion(vendor);
  const hasInstagram = Boolean(trimStr(vendor.instagramUrl));
  const hasPhone = Boolean(trimStr(vendor.phone));

  // 핵심 팩트 칩 — 해당하는 것만
  const chips: VendorSummaryChip[] = [];
  if (region) chips.push({ key: 'region', label: region });
  const subCategory = formatSubCategory(vendor.subCategory);
  if (subCategory) chips.push({ key: 'subCategory', label: subCategory });
  if (hasInstagram) chips.push({ key: 'instagram', label: '공식 인스타그램' });
  if (hasPhone) chips.push({ key: 'phone', label: '전화 문의 가능' });
  chips.push({ key: 'directions', label: '길찾기 지원' });
  if (hasCoupon) chips.push({ key: 'coupon', label: '제휴 쿠폰 운영' });

  // 업체가 직접 보내 준 소개글이 있으면 자동 요약 대신 우선 노출
  const custom = trimStr(vendor.customDescription);
  if (custom) {
    return {
      title: SUMMARY_TITLE,
      description: custom,
      chips,
      isCustom: true,
      source: 'custom',
    };
  }

  // 공개 웹·공식 채널에서 확인한 정보로 만든 AI 분석 요약이 있으면 노출
  const aiSummary = trimStr(vendor.aiSummary?.summary);
  if (aiSummary) {
    return {
      title: AI_SUMMARY_TITLE,
      description: aiSummary,
      chips,
      isCustom: false,
      source: 'ai',
      disclaimer: AI_SUMMARY_DISCLAIMER,
    };
  }

  const noun = CATEGORY_NOUN[vendor.category] ?? '웨딩 매장';
  const namePart = `(${vendor.name})`;
  const openers = region
    ? [
        `${region}에 자리한 ${noun}${namePart}이에요.`,
        `${region}의 ${noun}${namePart}이에요.`,
        `${region} 지역의 ${noun}${namePart}이에요.`,
      ]
    : [`${noun}${namePart}이에요.`];
  const opener = openers[variantIndex(`${vendor.id}:open`, openers.length)];

  const followKey: FollowUpKey = hasInstagram
    ? hasPhone
      ? 'instagram_phone'
      : 'instagram'
    : hasPhone
      ? 'phone'
      : 'plain';
  const follows = FOLLOW_UPS[vendor.category]?.[followKey] ?? FOLLOW_UPS.suit[followKey];
  const follow = follows[variantIndex(`${vendor.id}:follow`, follows.length)];

  return {
    title: SUMMARY_TITLE,
    description: `${opener} ${follow}`,
    chips,
    isCustom: false,
    source: 'generated',
  };
}
