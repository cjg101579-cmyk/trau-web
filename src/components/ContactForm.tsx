'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import AdminVendorSearchInput, { type AdminVendorOption } from '@/components/AdminVendorSearchInput';
import { copyToClipboard } from '@/lib/clipboard';
import { replaceUrlSilently } from '@/lib/nav';
import { getSupabase } from '@/lib/supabase';
import { IconArrowUpRight, IconCheck, IconExternalLink, IconInfo } from './icons';

export type ContactRequestType = 'join' | 'edit' | 'general';

/** 입점·제휴 문의 세부 유형 — 신규 입점 / 쿠폰 등록 / 제휴 문의 */
export type JoinInquiryType = 'new' | 'partner' | 'coupon';

/** 다른 쿠폰과 중복 사용 가능 여부 — '' = 아직 선택 안 함 */
export type CouponStackingChoice = '' | 'allowed' | 'blocked';

/** 일반 문의 분류 — 제목 아래 나란히 놓이는 문의/불만 */
export type GeneralCategory = '문의' | '불만';

/** 문의 사진 — Supabase Storage `inquiry-images` 버킷에 저장 (3개 탭 공통) */
const INQUIRY_IMAGE_BUCKET = 'inquiry-images';
const MAX_PHOTOS = 3;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_UPLOAD_ERROR_MESSAGE =
  '사진 업로드에 실패했어요. 사진 없이 텍스트만 보내거나 잠시 후 다시 시도해 주세요.';

interface ContactFormProps {
  /** 문의 수신 이메일 (server: getContactEmail()) — 미설정 시 빈 문자열 */
  contactEmail: string;
  /** Web3Forms access key — 비어 있으면 이메일·복사 폴백으로 동작 */
  web3formsKey?: string;
  /** 쿠폰 등록 — 등록된 매장 검색용 목록 (server: /contact page 에서 전체 매장 전달) */
  vendors?: AdminVendorOption[];
}

const WEB3FORMS_ENDPOINT = 'https://api.web3forms.com/submit';

function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** Web3Forms 로 보낼 때의 페이로드 (수신 메일에서 읽기 좋은 항목 이름) */
function buildWeb3Payload(
  kind: ContactRequestType,
  join: JoinFields,
  edit: EditFields,
  general: GeneralFields,
  photoUrls: string[],
  photosSkipped: boolean,
  subject: string,
  accessKey: string,
): Record<string, string> {
  if (kind === 'general') {
    const contact = general.contact.trim();
    return {
      access_key: accessKey,
      subject,
      from_name: '올 댓 플래너 일반 문의',
      botcheck: '',
      ...(looksLikeEmail(contact) ? { replyto: contact } : {}),
      문의유형: '일반 문의',
      분류: general.category,
      제목: general.title.trim(),
      사항: general.topic.trim() || '해당 없음',
      '회신 연락처': contact || '미입력',
      '문의 내용': general.message.trim(),
      ...(photoUrls.length
        ? { '첨부 사진': photoUrls.join('\n') }
        : photosSkipped
          ? { '첨부 사진': '사진 없이 전송됨 (업로드 실패)' }
          : {}),
    };
  }
  if (kind === 'join') {
    const contact = join.contact.trim();
    const hasCoupon = joinHasCoupon(join);
    const couponRequired = joinCouponRequired(join);
    const displayName = joinDisplayName(join);
    const photoField = couponRequired ? '사업자등록증 사진' : '첨부 사진';
    return {
      access_key: accessKey,
      subject,
      from_name: '올 댓 플래너 입점·제휴 문의',
      botcheck: '',
      ...(looksLikeEmail(contact) ? { replyto: contact } : {}),
      문의유형: '입점·제휴 문의',
      '세부 문의유형': JOIN_INQUIRY_LABEL[join.inquiryType],
      매장명: displayName,
      ...(join.inquiryType === 'coupon' ? { '매장 ID': join.vendorId.trim() || '미선택' } : {}),
      ...(join.inquiryType !== 'coupon'
        ? {
            카테고리: join.category.trim(),
            '지역·주소': join.region.trim(),
            전화번호: join.phone.trim(),
            인스타그램: join.instagram.trim(),
            홈페이지: join.homepage.trim(),
          }
        : {}),
      '쿠폰 등록': hasCoupon ? '있음' : '없음',
      '쿠폰 등록 필수': couponRequired ? '필수' : '선택',
      '쿠폰 혜택': hasCoupon ? couponBenefitText(join) : '해당 없음',
      '최소 이용 금액': hasCoupon ? couponMinAmountText(join) || '제한 없음' : '해당 없음',
      ...(hasCoupon && join.couponDiscountType === 'percent'
        ? { '최대 할인 금액': couponMaxDiscountText(join) || '제한 없음' }
        : {}),
      '쿠폰 조건': hasCoupon ? join.couponCondition.trim() : '해당 없음',
      '쿠폰 유효기간': hasCoupon ? '발급일로부터 3개월' : '해당 없음',
      '중복 사용': hasCoupon ? stackingText(join.couponStacking) : '해당 없음',
      '담당자 연락처': contact,
      '소개·요청 내용': join.message.trim(),
      ...(photoUrls.length
        ? { [photoField]: photoUrls.join('\n') }
        : photosSkipped
          ? { [photoField]: '사진 없이 전송됨 (업로드 실패)' }
          : {}),
    };
  }
  const contact = edit.contact.trim();
  return {
    access_key: accessKey,
    subject,
    from_name: '올 댓 플래너 정보 수정·삭제 요청',
    botcheck: '',
    ...(looksLikeEmail(contact) ? { replyto: contact } : {}),
    문의유형: '정보 수정·삭제 요청',
    매장명: edit.name.trim(),
    요청유형: edit.requestType,
    '담당자 연락처': contact,
    '수정·삭제할 내용': edit.detail.trim(),
    '참고 링크': edit.refLink.trim(),
    ...(photoUrls.length
      ? { '첨부 사진': photoUrls.join('\n') }
      : photosSkipped
        ? { '첨부 사진': '사진 없이 전송됨 (업로드 실패)' }
        : {}),
  };
}

const JOIN_CATEGORIES = ['맞춤 정장/예복, 대여', '한복 맞춤, 대여', '촬영 스튜디오', '헤어, 메이크업', '예식장 / 웨딩홀', '웨딩드레스 대여, 맞춤', '기타'];
const EDIT_TYPES = ['정보 수정', '폐업·삭제 요청', '기타'];
const GENERAL_CATEGORIES: GeneralCategory[] = ['문의', '불만'];
const GENERAL_TOPICS = ['매장 정보', '추천 결과', '이용 불편', '계정/쿠폰', '기타'];

const JOIN_INQUIRY_TYPES: { value: JoinInquiryType; label: string }[] = [
  { value: 'new', label: '신규 입점' },
  { value: 'coupon', label: '쿠폰 등록' },
  { value: 'partner', label: '제휴 문의' },
];
const JOIN_INQUIRY_LABEL: Record<JoinInquiryType, string> = {
  new: '신규 입점',
  partner: '제휴 문의',
  coupon: '쿠폰 등록',
};
const COUPON_STACKING_OPTIONS: { value: Exclude<CouponStackingChoice, ''>; label: string }[] = [
  { value: 'blocked', label: '중복 사용 불가' },
  { value: 'allowed', label: '중복 사용 가능' },
];
/** 사업자등록증 사진 안내 — 신규 입점·쿠폰 등록 공통 */
const BUSINESS_LICENSE_GUIDANCE =
  '사칭 방지를 위한 확인용이며, 주민등록번호 뒷자리는 가려서 올려 주세요. 승인 확인 후 보관하지 않고 삭제해요.';

const inputBaseCls =
  'w-full rounded-2xl border border-line-strong bg-white px-4 py-3 text-[16px] leading-relaxed text-ink placeholder:text-ink/35 transition focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25 sm:text-[14.5px]';
const inputCls = `mt-1.5 ${inputBaseCls}`;
const selectCls = `${inputCls} appearance-none bg-[length:16px] bg-[right_1rem_center] bg-no-repeat pr-10`;
const primaryBtn =
  'inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.99]';
const ghostBtn =
  'inline-flex h-12 w-full items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-5 text-[14px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.99]';

/** 옵션 목록을 select 배경 화살표(▼)로 사용 */
const selectArrowBg =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%233D1C02' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

type CouponOffer = 'none' | 'yes';
type CouponDiscountType = 'amount' | 'percent' | 'gift';

interface JoinFields {
  /** 문의 유형 — 쿠폰 등록(기본) / 신규 입점(현재 일시 중지) / 제휴 문의 */
  inquiryType: JoinInquiryType;
  /** 쿠폰 등록 — 등록된 매장 검색으로 선택한 매장 id·이름 */
  vendorId: string;
  vendorName: string;
  name: string;
  category: string;
  region: string;
  phone: string;
  /** 인스타그램 주소 (선택) */
  instagram: string;
  /** 홈페이지 주소 (선택) */
  homepage: string;
  contact: string;
  message: string;
  /** 쿠폰 증정 여부 */
  coupon: CouponOffer;
  /** 쿠폰 혜택 방식 — 금액(원) / 비율(%) / 증정품 */
  couponDiscountType: CouponDiscountType;
  /** 쿠폰 할인 금액 또는 비율 (숫자만 저장) */
  couponDiscountValue: string;
  /** 비율(%) 쿠폰의 최대 할인 금액 (숫자만 저장, 선택) */
  couponMaxDiscount: string;
  /** 최소 이용/결제 금액 (숫자만 저장, 선택) */
  couponMinAmount: string;
  /** 증정품 혜택 내용 */
  couponGift: string;
  /** 쿠폰 조건 / 상세 내용 */
  couponCondition: string;
  /** 다른 쿠폰과 중복 사용 가능 여부 — 신규 입점·쿠폰 등록은 필수, 제휴 문의는 선택 */
  couponStacking: CouponStackingChoice;
}

interface EditFields {
  name: string;
  requestType: string;
  contact: string;
  detail: string;
  refLink: string;
}

interface GeneralFields {
  title: string;
  category: GeneralCategory;
  topic: string;
  message: string;
  contact: string;
}

interface PhotoAttachment {
  id: string;
  file: File;
  preview: string;
}

/** 탭별 사진 첨부 상태 — 탭을 바꿔도 서로 섞이지 않고 각자 따로 보관합니다 */
interface TabPhotoState {
  photos: PhotoAttachment[];
  inputError: string;
  uploadError: string;
}

const emptyTabPhotoState = (): TabPhotoState => ({ photos: [], inputError: '', uploadError: '' });

/** 선택한 사진 파일을 검사해 현재 첨부 목록 뒤에 붙이고, 거절된 파일이 있으면 안내 문구를 돌려줍니다 */
function appendPhotos(current: PhotoAttachment[], selected: File[]): { photos: PhotoAttachment[]; inputError: string } {
  const problems: string[] = [];
  const next = [...current];
  for (const file of selected) {
    if (!file.type.startsWith('image/')) {
      problems.push(`사진 파일(이미지)만 첨부할 수 있어요. (${file.name})`);
      continue;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      problems.push(`사진 한 장은 10MB 이하만 첨부할 수 있어요. (${file.name})`);
      continue;
    }
    if (next.length >= MAX_PHOTOS) {
      if (!problems.includes(`사진은 최대 ${MAX_PHOTOS}장까지 첨부할 수 있어요.`)) {
        problems.push(`사진은 최대 ${MAX_PHOTOS}장까지 첨부할 수 있어요.`);
      }
      break;
    }
    next.push({ id: newPhotoId(), file, preview: URL.createObjectURL(file) });
  }
  return { photos: next, inputError: problems.join(' ') };
}

/**
 * 사업자등록증처럼 1장만 받는 경우 — 새로 고른 사진 1장으로 기존 사진을 교체합니다.
 * 고른 파일이 사진이 아니거나 10MB가 넘으면 null 을 돌려주고 기존 사진은 그대로 둡니다.
 */
function replacePhoto(selected: File[]): { photo: PhotoAttachment | null; inputError: string } {
  const file = selected[0];
  if (!file) return { photo: null, inputError: '' };
  if (!file.type.startsWith('image/')) {
    return { photo: null, inputError: `사진 파일(이미지)만 첨부할 수 있어요. (${file.name})` };
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return { photo: null, inputError: `사진 한 장은 10MB 이하만 첨부할 수 있어요. (${file.name})` };
  }
  return { photo: { id: newPhotoId(), file, preview: URL.createObjectURL(file) }, inputError: '' };
}

const EMPTY_JOIN: JoinFields = {
  inquiryType: 'new',
  vendorId: '',
  vendorName: '',
  name: '',
  category: '',
  region: '',
  phone: '',
  instagram: '',
  homepage: '',
  contact: '',
  message: '',
  coupon: 'none',
  couponDiscountType: 'amount',
  couponDiscountValue: '',
  couponMaxDiscount: '',
  couponMinAmount: '',
  couponGift: '',
  couponCondition: '',
  couponStacking: '',
};

const EMPTY_EDIT: EditFields = {
  name: '',
  requestType: EDIT_TYPES[0],
  contact: '',
  detail: '',
  refLink: '',
};

const EMPTY_GENERAL: GeneralFields = {
  title: '',
  category: GENERAL_CATEGORIES[0],
  topic: '',
  message: '',
  contact: '',
};

/** 업로드 파일 이름에 쓸 확장자 — 파일명이 없거나 이상하면 MIME 타입에서 추정 */
function photoExtension(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (/^[a-z0-9]{2,5}$/.test(fromName)) return fromName === 'jpeg' ? 'jpg' : fromName;
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  if (file.type === 'image/gif') return 'gif';
  if (file.type === 'image/heic' || file.type === 'image/heif') return 'heic';
  return 'jpg';
}

/**
 * 첨부 사진을 Supabase Storage `inquiry-images` 버킷에 올리고 공개 URL 목록을 돌려줍니다.
 * 버킷이 없거나 권한 정책이 없으면 error 를 던집니다 — 호출한 쪽에서 안내 후 '사진 없이 보내기'를 제공합니다.
 */
async function uploadInquiryPhotos(files: File[]): Promise<string[]> {
  const supabase = getSupabase();
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const urls: string[] = [];
  for (const file of files) {
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const path = `${year}/${month}/${id}.${photoExtension(file)}`;
    const { error } = await supabase.storage.from(INQUIRY_IMAGE_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || 'image/jpeg',
    });
    if (error) throw error;
    const { data } = supabase.storage.from(INQUIRY_IMAGE_BUCKET).getPublicUrl(path);
    if (!data?.publicUrl) throw new Error('public URL missing');
    urls.push(data.publicUrl);
  }
  return urls;
}

function newPhotoId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function line(label: string, value: string): string {
  return `· ${label}: ${value.trim()}`;
}

/** 쿠폰 할인 금액/비율을 천 단위 콤마로 보기 좋게 */
function formatCouponValue(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('ko-KR');
}

/** 쿠폰 혜택 문구 — 예: `금액 50,000원 할인` / `비율 10% 할인` / `증정품 수제 보타이` */
function couponBenefitText(
  join: Pick<JoinFields, 'couponDiscountType' | 'couponDiscountValue' | 'couponGift'>,
): string {
  if (join.couponDiscountType === 'gift') {
    const gift = join.couponGift.trim();
    return gift ? `증정품 ${gift}` : '';
  }
  const value = formatCouponValue(join.couponDiscountValue);
  if (!value) return '';
  return join.couponDiscountType === 'amount' ? `금액 ${value}원 할인` : `비율 ${value}% 할인`;
}

/** 최소 이용/결제 금액 문구 — 예: `1,000,000원 이상 결제 시` */
function couponMinAmountText(join: Pick<JoinFields, 'couponMinAmount'>): string {
  const amount = formatCouponValue(join.couponMinAmount);
  return amount ? `${amount}원 이상 결제 시` : '';
}

/** 비율(%) 쿠폰의 최대 할인 금액 문구 — 예: `100,000원` (비율 방식이 아니면 빈 값) */
function couponMaxDiscountText(join: Pick<JoinFields, 'couponDiscountType' | 'couponMaxDiscount'>): string {
  if (join.couponDiscountType !== 'percent') return '';
  const amount = formatCouponValue(join.couponMaxDiscount);
  return amount ? `${amount}원` : '';
}

/** 신규 입점·쿠폰 등록은 쿠폰 1건 이상 등록이 필수, 제휴 문의는 선택 */
function joinCouponRequired(join: Pick<JoinFields, 'inquiryType'>): boolean {
  return join.inquiryType !== 'partner';
}

/** 이 문의에 쿠폰 정보가 포함되는지 */
function joinHasCoupon(join: Pick<JoinFields, 'inquiryType' | 'coupon'>): boolean {
  return joinCouponRequired(join) || join.coupon === 'yes';
}

/** 중복 사용 가능/불가 표기 — 예: `가능` / `불가` / `선택 안 함` */
function stackingText(choice: CouponStackingChoice): string {
  if (choice === 'allowed') return '가능';
  if (choice === 'blocked') return '불가';
  return '선택 안 함';
}

/** 문의 화면·메일 제목에 쓰는 매장명 — 쿠폰 등록은 선택한 매장명 */
function joinDisplayName(join: Pick<JoinFields, 'inquiryType' | 'name' | 'vendorName'>): string {
  return join.inquiryType === 'coupon' ? join.vendorName.trim() : join.name.trim();
}

function buildSummary(
  tab: ContactRequestType,
  join: JoinFields,
  edit: EditFields,
  general: GeneralFields,
  photoUrls: string[],
): string {
  if (tab === 'general') {
    const rows = [
      line('분류', general.category),
      line('제목', general.title),
      general.topic.trim() ? line('사항', general.topic) : '',
      general.contact.trim() ? line('회신 연락처', general.contact) : '',
      '',
      '· 문의 내용:',
      general.message.trim(),
      ...(photoUrls.length ? ['', ...photoUrls.map((url) => line('첨부 사진', url))] : []),
    ].filter((row) => row !== '');
    return [
      `[올 댓 플래너] 일반 문의(${general.category}) — ${general.title.trim() || '제목 없음'}`,
      '',
      ...rows,
    ].join('\n');
  }
  if (tab === 'join') {
    const hasCoupon = joinHasCoupon(join);
    const couponRequired = joinCouponRequired(join);
    const displayName = joinDisplayName(join);
    const photoLabel = couponRequired ? '사업자등록증 사진' : '첨부 사진';
    const rows = [
      line('문의 유형', JOIN_INQUIRY_LABEL[join.inquiryType]),
      line('매장명', displayName || '매장'),
      ...(join.inquiryType === 'coupon' && join.vendorId.trim() ? [line('매장 ID', join.vendorId)] : []),
      ...(join.inquiryType !== 'coupon'
        ? [
            join.category.trim() ? line('카테고리', join.category) : '',
            join.region.trim() ? line('지역·주소', join.region) : '',
            join.phone.trim() ? line('전화번호', join.phone) : '',
            join.instagram.trim() ? line('인스타그램', join.instagram) : '',
            join.homepage.trim() ? line('홈페이지', join.homepage) : '',
          ]
        : []),
      line('쿠폰 등록', hasCoupon ? '있음' : '없음'),
      ...(hasCoupon && couponBenefitText(join) ? [line('쿠폰 혜택', couponBenefitText(join))] : []),
      ...(hasCoupon && couponMinAmountText(join) ? [line('최소 이용 금액', couponMinAmountText(join))] : []),
      ...(hasCoupon && couponMaxDiscountText(join) ? [line('최대 할인 금액', couponMaxDiscountText(join))] : []),
      ...(hasCoupon && join.couponCondition.trim() ? ['· 쿠폰 조건:', join.couponCondition.trim()] : []),
      line('쿠폰 유효기간', hasCoupon ? '발급일로부터 3개월' : '해당 없음'),
      ...(hasCoupon ? [line('중복 사용', stackingText(join.couponStacking))] : []),
      line('담당자 연락처', join.contact),
      '',
      '· 소개·요청 내용:',
      join.message.trim(),
      ...(photoUrls.length ? ['', ...photoUrls.map((url) => line(photoLabel, url))] : []),
    ].filter((row) => row !== '');
    return [`[올 댓 플래너] ${JOIN_INQUIRY_LABEL[join.inquiryType]} 문의`, '', ...rows].join('\n');
  }

  const rows = [
    line('매장명', edit.name),
    line('요청 유형', edit.requestType),
    line('담당자 연락처', edit.contact),
    '',
    '· 수정·삭제할 내용:',
    edit.detail.trim(),
    ...(edit.refLink.trim() ? ['', line('참고 링크', edit.refLink)] : []),
    ...(photoUrls.length ? ['', ...photoUrls.map((url) => line('첨부 사진', url))] : []),
  ];
  return ['[올 댓 플래너] 정보 수정·삭제 요청', '', ...rows].join('\n');
}

const fieldLabel = 'block text-[13px] font-semibold text-ink/80';

interface PhotoAttachmentFieldProps {
  kind: ContactRequestType;
  photos: PhotoAttachment[];
  inputError: string;
  onSelect: (kind: ContactRequestType, event: React.ChangeEvent<HTMLInputElement>) => void;
  onRemove: (kind: ContactRequestType, id: string) => void;
  /** 제목 — 기본 '사진 첨부' (신규 입점·쿠폰 등록은 '사업자등록증 사진') */
  title?: string;
  /** 필수 여부 — true 면 '*' 와 필수 라벨, false 면 '선택 · 최대 3장, 장당 10MB' */
  required?: boolean;
  /** 제목 아래 안내 문구 */
  guidance?: string;
  /** 첨부 가능한 최대 장수 — 기본 3장 (사업자등록증 사진은 1장) */
  maxPhotos?: number;
  /** 입력 아래 안내 문구 — 기본 '최대 3장' 안내 */
  helperText?: string;
}

const DEFAULT_PHOTO_HELPER_TEXT =
  '사진은 최대 3장까지 첨부할 수 있어요. 첨부한 사진은 메일 본문에 링크로 함께 전송됩니다.';

/** 사진 첨부 입력 + 미리보기 — 입점·제휴 / 정보 수정·삭제 / 일반 문의 3개 탭이 같이 씁니다 */
function PhotoAttachmentField({ kind, photos, inputError, onSelect, onRemove, title, required, guidance, maxPhotos = MAX_PHOTOS, helperText }: PhotoAttachmentFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div>
      <span className={fieldLabel}>
        {title ?? '사진 첨부'}{' '}
        {required ? (
          <span className="ml-0.5 text-[#B4532A]" aria-hidden="true">
            *
          </span>
        ) : (
          <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택 · 최대 3장, 장당 10MB</span>
        )}
      </span>
      {guidance ? (
        <p
          data-testid={`${kind}-photo-guidance`}
          className="mt-1 rounded-xl border border-line bg-ivory/60 px-3 py-2 text-[11.5px] leading-relaxed text-brass-ink"
        >
          {guidance}
        </p>
      ) : null}
      <input
        ref={inputRef}
        id={`${kind}-photos`}
        name="photos"
        data-testid={`${kind}-photos`}
        type="file"
        accept="image/*"
        multiple={maxPhotos > 1}
        onChange={(event) => onSelect(kind, event)}
        className="mt-1.5 block w-full cursor-pointer rounded-2xl border border-line-strong bg-white px-3 py-2.5 text-[16px] leading-relaxed text-ink/70 file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-ink file:px-4 file:py-2 file:text-[13px] file:font-semibold file:text-ivory hover:file:bg-ink-soft sm:text-[13px]"
      />
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink/45">
        {helperText ?? DEFAULT_PHOTO_HELPER_TEXT}
      </p>
      {inputError && (
        <p
          role="alert"
          data-testid={`${kind}-photo-input-error`}
          className="mt-2 rounded-2xl bg-brass-wash/70 px-4 py-2.5 text-[12.5px] font-medium leading-relaxed text-brass-ink"
        >
          {inputError}
        </p>
      )}
      {photos.length > 0 && (
        <div data-testid={`${kind}-photo-previews`}>
          <p className="mt-3 text-[12px] font-medium text-ink/60">첨부한 사진 {photos.length}장</p>
          <ul className="mt-2 grid grid-cols-3 gap-2" aria-label="첨부한 사진 미리보기">
            {photos.map((photo) => (
              <li
                key={photo.id}
                className="relative aspect-square overflow-hidden rounded-2xl border border-line bg-white"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.preview} alt={photo.file.name} className="h-full w-full object-cover" />
                <button
                  type="button"
                  data-testid={`${kind}-photo-remove`}
                  aria-label={`${photo.file.name} 삭제`}
                  onClick={() => {
                    if (inputRef.current) inputRef.current.value = '';
                    onRemove(kind, photo.id);
                  }}
                  className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-ink/85 text-[16px] leading-none text-ivory shadow-card transition hover:bg-ink active:scale-95"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

interface PhotoUploadErrorNoticeProps {
  kind: ContactRequestType;
  message: string;
  submitting: boolean;
  onSkip: () => void;
  onRetry: () => void;
}

/** 사진 업로드 실패 시 안내 + '사진 없이 보내기' / '다시 시도' — 3개 탭 공통 */
function PhotoUploadErrorNotice({ kind, message, submitting, onSkip, onRetry }: PhotoUploadErrorNoticeProps) {
  if (!message) return null;
  return (
    <div
      role="alert"
      data-testid={`${kind}-photo-upload-error`}
      className="mt-3 rounded-2xl border border-line-strong bg-brass-wash/70 px-4 py-3 text-[12.5px] font-medium leading-relaxed text-brass-ink"
    >
      <p>{message}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          data-testid={`${kind}-send-without-photos`}
          disabled={submitting}
          onClick={onSkip}
          className="inline-flex h-10 items-center justify-center rounded-full bg-ink px-4 text-[12.5px] font-semibold text-ivory transition hover:bg-ink-soft disabled:cursor-wait disabled:opacity-60"
        >
          사진 없이 보내기
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={onRetry}
          className="inline-flex h-10 items-center justify-center rounded-full border border-line-strong bg-white px-4 text-[12.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink disabled:cursor-wait disabled:opacity-60"
        >
          다시 시도
        </button>
      </div>
    </div>
  );
}

export default function ContactForm({ contactEmail, web3formsKey = '', vendors = [] }: ContactFormProps) {
  const [tab, setTab] = useState<ContactRequestType>('join');
  const [stage, setStage] = useState<'form' | 'summary' | 'done'>('form');
  const [join, setJoin] = useState<JoinFields>(EMPTY_JOIN);
  /** 쿠폰 등록 — 등록된 매장 검색 입력값 */
  const [vendorQuery, setVendorQuery] = useState('');
  const [edit, setEdit] = useState<EditFields>(EMPTY_EDIT);
  const [general, setGeneral] = useState<GeneralFields>(EMPTY_GENERAL);
  const [photoState, setPhotoState] = useState<Record<ContactRequestType, TabPhotoState>>({
    join: emptyTabPhotoState(),
    edit: emptyTabPhotoState(),
    general: emptyTabPhotoState(),
  });
  const [error, setError] = useState('');
  const [summary, setSummary] = useState('');
  const [submittedTab, setSubmittedTab] = useState<ContactRequestType>('join');
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [toast, setToast] = useState<{ message: string; at: number } | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);
  const photoStateRef = useRef(photoState);
  photoStateRef.current = photoState;
  const directSubmitAvailable = web3formsKey !== '';
  const tabPhotoState = photoState[tab];
  const photos = tabPhotoState.photos;
  const photoInputError = tabPhotoState.inputError;
  const photoUploadError = tabPhotoState.uploadError;

  /* URL 의 ?tab=general / ?tab=partner / ?tab=edit(또는 기존 ?type=edit)로 탭을 바로 열 수 있습니다 */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'general') setTab('general');
    else if (tabParam === 'partner' || tabParam === 'join') setTab('join');
    else if (tabParam === 'edit' || params.get('type') === 'edit') setTab('edit');
  }, []);

  /* 미리보기용 object URL 은 사진이 빠지거나 화면을 떠날 때 해제합니다 (3개 탭 모두) */
  useEffect(() => {
    return () => {
      const state = photoStateRef.current;
      (Object.keys(state) as ContactRequestType[]).forEach((kind) => {
        state[kind].photos.forEach((photo) => URL.revokeObjectURL(photo.preview));
      });
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(timer);
  }, [toast]);

  const notify = (message: string) => setToast({ message, at: Date.now() });

  const selectTab = (next: ContactRequestType) => {
    setTab(next);
    setStage('form');
    setError('');
    setFeedback('');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('type');
      if (next === 'general') url.searchParams.set('tab', 'general');
      else if (next === 'join') url.searchParams.set('tab', 'partner');
      else url.searchParams.set('tab', 'edit');
      replaceUrlSilently(`${url.pathname}${url.search}`);
    }
  };

  const updateJoin = <K extends keyof JoinFields>(key: K, value: JoinFields[K]) => {
    setJoin((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };
  const updateEdit = <K extends keyof EditFields>(key: K, value: EditFields[K]) => {
    setEdit((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };
  const updateGeneral = <K extends keyof GeneralFields>(key: K, value: GeneralFields[K]) => {
    setGeneral((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };

  /** 신규 입점·쿠폰 등록은 사업자등록증 1장만 받으므로, 남아 있는 사진을 첫 1장만 남기고 정리합니다 */
  const trimJoinPhotosToOne = () => {
    const current = photoState.join.photos;
    if (current.length <= 1) return;
    current.slice(1).forEach((photo) => URL.revokeObjectURL(photo.preview));
    updateTabPhotoState('join', (prev) => ({ ...prev, photos: prev.photos.slice(0, 1), inputError: '' }));
  };

  /** 입점·제휴 문의 세부 유형 전환 — 유형을 바꾸면 고른 매장·검색어를 비우고 사업자등록증은 1장만 남깁니다 */
  const selectJoinInquiryType = (next: JoinInquiryType) => {
    updateJoin('inquiryType', next);
    setVendorQuery('');
    setJoin((prev) => ({ ...prev, vendorId: '', vendorName: '' }));
    if (next !== 'partner') trimJoinPhotosToOne();
  };

  /** 쿠폰 등록에서 '등록된 매장이 안 보여요' → 신규 입점 화면으로 전환 (현재는 안내 카드가 덮은 상태) */
  const switchToNewInquiry = () => {
    selectJoinInquiryType('new');
  };

  const updateTabPhotoState = (
    kind: ContactRequestType,
    updater: (prev: TabPhotoState) => TabPhotoState,
  ) => {
    setPhotoState((prev) => ({ ...prev, [kind]: updater(prev[kind]) }));
  };

  const setPhotoUploadError = (kind: ContactRequestType, message: string) => {
    updateTabPhotoState(kind, (prev) => ({ ...prev, uploadError: message }));
  };

  /** 한 탭의 첨부 사진과 안내 문구를 비우고 미리보기 URL 을 해제합니다 */
  const clearPhotos = (kind: ContactRequestType) => {
    setPhotoState((prev) => {
      prev[kind].photos.forEach((photo) => URL.revokeObjectURL(photo.preview));
      return { ...prev, [kind]: emptyTabPhotoState() };
    });
  };

  const handlePhotoChange = (kind: ContactRequestType, event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.currentTarget.files ?? []);
    if (selected.length === 0) return;
    // 입점·제휴 탭의 신규 입점·쿠폰 등록은 사업자등록증 1장만 — 새 사진을 고르면 기존 사진을 교체
    if (kind === 'join' && join.inquiryType !== 'partner') {
      const { photo, inputError } = replacePhoto(selected);
      if (!photo) {
        updateTabPhotoState(kind, (prev) => ({ ...prev, inputError }));
        return;
      }
      photoState[kind].photos.forEach((old) => URL.revokeObjectURL(old.preview));
      updateTabPhotoState(kind, () => ({ photos: [photo], inputError: '', uploadError: '' }));
      return;
    }
    updateTabPhotoState(kind, (prev) => ({
      ...appendPhotos(prev.photos, selected),
      uploadError: '',
    }));
  };

  const removePhoto = (kind: ContactRequestType, id: string) => {
    updateTabPhotoState(kind, (prev) => {
      const target = prev.photos.find((photo) => photo.id === id);
      if (target) URL.revokeObjectURL(target.preview);
      return {
        photos: prev.photos.filter((photo) => photo.id !== id),
        inputError: '',
        uploadError: '',
      };
    });
  };

  /**
   * 접수 처리:
   * - 첨부 사진이 있으면 먼저 Supabase Storage 에 올리고 공개 URL 을 확보합니다.
   *   업로드가 실패하면 안내를 띄우고 멈춥니다 — '사진 없이 보내기'로 이어갈 수 있습니다.
   * - Web3Forms 키가 있으면 사이트에서 바로 전송하고, 성공 시 완료 화면을 보여 줍니다.
   * - 키가 없거나 전송에 실패하면 요약 정리 화면으로 넘겨 이메일 보내기·내용 복사하기로 폴백합니다.
   */
  const submitRequest = async (kind: ContactRequestType, options: { skipPhotos?: boolean } = {}) => {
    // 신규 입점은 현재 일시 중지 — 화면·코드 어느 쪽으로 불려도 접수하지 않습니다
    if (kind === 'join' && join.inquiryType === 'new') {
      notify('현재 신규 입점은 불가능합니다. 신규 입점 재개 시 추후 공지하겠습니다.');
      return;
    }
    setError('');
    setFeedback('');
    setSubmitError('');
    setPhotoUploadError(kind, '');

    const kindPhotos = photoState[kind].photos;
    const shouldUploadPhotos = kindPhotos.length > 0 && !options.skipPhotos;
    let photoUrls: string[] = [];
    if (shouldUploadPhotos) {
      setSubmitting(true);
      try {
        photoUrls = await uploadInquiryPhotos(kindPhotos.map((photo) => photo.file));
      } catch {
        setSubmitting(false);
        setPhotoUploadError(kind, PHOTO_UPLOAD_ERROR_MESSAGE);
        return;
      }
    }
    const photosSkipped = kindPhotos.length > 0 && photoUrls.length === 0;

    const text = buildSummary(kind, join, edit, general, photoUrls);
    const subject =
      kind === 'join'
        ? `[올 댓 플래너] ${JOIN_INQUIRY_LABEL[join.inquiryType]} 문의 — ${joinDisplayName(join) || '매장'}`
        : kind === 'edit'
          ? `[올 댓 플래너] 정보 수정·삭제 요청 — ${edit.name.trim() || '매장'}`
          : `[올 댓 플래너] 일반 문의(${general.category}) — ${general.title.trim() || '제목 없음'}`;

    setSummary(text);
    setSubmittedTab(kind);

    if (!web3formsKey) {
      setSubmitting(false);
      setStage('summary');
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(WEB3FORMS_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(
          buildWeb3Payload(kind, join, edit, general, photoUrls, photosSkipped, subject, web3formsKey),
        ),
      });
      const data = (await response.json().catch(() => null)) as { success?: boolean } | null;
      if (response.ok && data && data.success === true) {
        setStage('done');
        if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      setSubmitError('자동 접수에 실패했어요. 아래 이메일 보내기 또는 내용 복사하기로 보내 주세요.');
      setStage('summary');
    } catch {
      setSubmitError('네트워크 문제로 자동 접수에 실패했어요. 아래 이메일 보내기 또는 내용 복사하기로 보내 주세요.');
      setStage('summary');
    } finally {
      setSubmitting(false);
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };

  const handleJoinSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    // 신규 입점은 현재 일시 중지 — 폼을 직접 제출해도 접수되지 않습니다
    if (join.inquiryType === 'new') {
      notify('현재 신규 입점은 불가능합니다. 신규 입점 재개 시 추후 공지하겠습니다.');
      return;
    }
    const couponRequired = joinCouponRequired(join);
    const hasCoupon = joinHasCoupon(join);
    if (join.inquiryType === 'coupon') {
      if (!join.vendorId.trim() || !join.vendorName.trim()) {
        setError('쿠폰을 등록할 매장을 검색해서 선택해 주세요. 등록된 매장이 안 보이면 신규 입점으로 신청해 주세요.');
        return;
      }
    } else if (!join.name.trim()) {
      setError('매장명을 꼭 적어 주세요.');
      return;
    }
    if (!join.contact.trim()) {
      setError('담당자 연락처(전화번호 또는 이메일)를 꼭 적어 주세요.');
      return;
    }
    // 신규 입점·쿠폰 등록은 사업자등록증 사진 1장이 필수
    if (couponRequired && photoState.join.photos.length === 0) {
      setError('사업자등록증 사진 1장을 첨부해 주세요. (주민등록번호 뒷자리는 가려서 올려 주세요.)');
      return;
    }
    if (hasCoupon) {
      if (join.couponDiscountType === 'gift') {
        if (!join.couponGift.trim()) {
          setError('증정품 내용(혜택 내용)을 적어 주세요.');
          return;
        }
      } else {
        const couponValue = Number(join.couponDiscountValue);
        if (!join.couponDiscountValue.trim() || !Number.isFinite(couponValue) || couponValue <= 0) {
          setError(
            join.couponDiscountType === 'amount'
              ? '쿠폰 할인 금액을 0보다 크게 적어 주세요.'
              : '쿠폰 할인 비율을 1~100%로 적어 주세요.',
          );
          return;
        }
        if (join.couponDiscountType === 'percent' && couponValue > 100) {
          setError('쿠폰 할인 비율은 100% 이하로 적어 주세요.');
          return;
        }
        if (join.couponDiscountType === 'percent' && join.couponMaxDiscount.trim() && Number(join.couponMaxDiscount) <= 0) {
          setError('최대 할인 금액은 0보다 크게 적어 주세요.');
          return;
        }
      }
      if (join.couponMinAmount.trim() && Number(join.couponMinAmount) <= 0) {
        setError('최소 이용 금액은 0보다 크게 적어 주세요.');
        return;
      }
      if (couponRequired && !join.couponStacking) {
        setError('다른 쿠폰과 중복 사용 가능 여부를 꼭 선택해 주세요.');
        return;
      }
    }
    void submitRequest('join');
  };

  const handleEditSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (!edit.name.trim() || !edit.contact.trim() || !edit.detail.trim()) {
      setError('매장명, 담당자 연락처, 수정·삭제할 내용을 꼭 적어 주세요.');
      return;
    }
    void submitRequest('edit');
  };

  const handleGeneralSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    if (!general.title.trim() || !general.message.trim()) {
      setError('제목과 내용을 꼭 적어 주세요.');
      return;
    }
    void submitRequest('general');
  };

  const mailSubject = useMemo(() => {
    if (submittedTab === 'join') {
      return `[올 댓 플래너] ${JOIN_INQUIRY_LABEL[join.inquiryType]} 문의 — ${joinDisplayName(join) || '매장'}`;
    }
    if (submittedTab === 'edit') return `[올 댓 플래너] 정보 수정·삭제 요청 — ${edit.name.trim() || '매장'}`;
    return `[올 댓 플래너] 일반 문의(${general.category}) — ${general.title.trim() || '제목 없음'}`;
  }, [submittedTab, join.inquiryType, join.name, join.vendorName, edit.name, general.category, general.title]);

  const mailto = useMemo(() => {
    if (!contactEmail) return null;
    return `mailto:${contactEmail}?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(summary)}`;
  }, [contactEmail, mailSubject, summary]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(summary);
    const message = ok ? '내용을 복사했어요' : '복사에 실패했어요. 내용을 길게 눌러 직접 복사해 주세요.';
    setFeedback(message);
    notify(message);
  };

  const editToForm = () => {
    setStage('form');
    setError('');
    setFeedback('');
  };

  const requiredMark = <span className="ml-0.5 text-[#B4532A]" aria-hidden="true">*</span>;

  /** 신규 입점 중지 상태 — 실제 신규 입점 폼은 흐리게 남겨 두고 그 위에 안내 카드를 덮습니다 */
  const newInquiryPaused = join.inquiryType === 'new';

  /** 제출 버튼 문구 — 사진이 있으면 업로드 중임을 함께 알려 줍니다 */
  const submitButtonLabel = (photoCount: number) =>
    directSubmitAvailable
      ? submitting
        ? photoCount > 0
          ? '사진 올리고 보내는 중…'
          : '보내는 중…'
        : '문의 보내기'
      : '내용 정리하기';

  /** 쿠폰 정보 입력 칸 — 신규 입점·쿠폰 등록(필수)과 제휴 문의(선택)가 같이 씁니다 */
  const renderCouponFields = (couponRequired: boolean) => (
    <>
      <div>
        <span className={fieldLabel} id="join-coupon-type-label">
          혜택 유형 {couponRequired ? requiredMark : null}
        </span>
        <div
          role="radiogroup"
          aria-labelledby="join-coupon-type-label"
          className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-line bg-paper p-1"
        >
          {([
            { value: 'amount', label: '금액(원)' },
            { value: 'percent', label: '비율(%)' },
            { value: 'gift', label: '증정품' },
          ] as const).map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={join.couponDiscountType === option.value}
              data-testid={`join-coupon-type-${option.value}`}
              onClick={() => updateJoin('couponDiscountType', option.value)}
              className={`inline-flex h-10 items-center justify-center rounded-full px-1 text-[13px] font-semibold transition ${
                join.couponDiscountType === option.value ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {join.couponDiscountType === 'gift' ? (
        <label className={fieldLabel}>
          증정품 내용 {couponRequired ? requiredMark : null}
          <input
            type="text"
            data-testid="join-coupon-gift"
            value={join.couponGift}
            onChange={(e) => updateJoin('couponGift', e.target.value)}
            placeholder="예: 수제 보타이, 실크 포켓치프, 부토니에 등"
            className={inputCls}
          />
        </label>
      ) : (
        <div className={`grid gap-3 ${join.couponDiscountType === 'percent' ? 'sm:grid-cols-2' : ''}`}>
          <label className={fieldLabel}>
            {join.couponDiscountType === 'amount' ? '할인 금액' : '할인 비율'} {couponRequired ? requiredMark : null}
            <span className="relative mt-1.5 block">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                data-testid="join-coupon-value"
                value={join.couponDiscountValue}
                onChange={(e) => updateJoin('couponDiscountValue', e.target.value.replace(/[^0-9]/g, ''))}
                placeholder={join.couponDiscountType === 'amount' ? '예: 50000' : '예: 10'}
                className={`${inputBaseCls} pr-11 tabular-nums`}
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-ink/50">
                {join.couponDiscountType === 'amount' ? '원' : '%'}
              </span>
            </span>
          </label>

          {join.couponDiscountType === 'percent' && (
            <label className={fieldLabel}>
              최대 할인 금액
              <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
              <span className="relative mt-1.5 block">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  data-testid="join-coupon-max-discount"
                  value={join.couponMaxDiscount}
                  onChange={(e) => updateJoin('couponMaxDiscount', e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="예: 100000"
                  className={`${inputBaseCls} pr-11 tabular-nums`}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-ink/50">
                  원
                </span>
              </span>
            </label>
          )}
        </div>
      )}

      <label className={fieldLabel}>
        최소 이용/결제 금액
        <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
        <span className="relative mt-1.5 block">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            data-testid="join-coupon-min-amount"
            value={join.couponMinAmount}
            onChange={(e) => updateJoin('couponMinAmount', e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="예: 1000000"
            className={`${inputBaseCls} pr-11 tabular-nums`}
          />
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-ink/50">
            원
          </span>
        </span>
        {couponMinAmountText(join) && (
          <span className="mt-1.5 block text-[11.5px] font-normal leading-relaxed text-ink/45">
            {couponMinAmountText(join)}
          </span>
        )}
      </label>

      <label className={fieldLabel}>
        쿠폰 조건 / 상세 내용
        <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
        <textarea
          data-testid="join-coupon-condition"
          value={join.couponCondition}
          onChange={(e) => updateJoin('couponCondition', e.target.value)}
          rows={3}
          placeholder="예: 100만 원 이상 계약 시, 사전 예약 필수, 타 할인 중복 불가 등"
          className={`${inputCls} resize-y`}
        />
      </label>

      {/* 다른 쿠폰과 중복 사용 가능/불가 — 신규 입점·쿠폰 등록은 필수 선택 */}
      <div>
        <span className={fieldLabel} id="join-coupon-stacking-label">
          다른 쿠폰과 중복 사용{' '}
          {couponRequired ? (
            requiredMark
          ) : (
            <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
          )}
        </span>
        <div
          role="radiogroup"
          aria-labelledby="join-coupon-stacking-label"
          className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-line bg-paper p-1"
        >
          {COUPON_STACKING_OPTIONS.map((option) => {
            const active = join.couponStacking === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`join-stacking-${option.value}`}
                onClick={() => updateJoin('couponStacking', active && !couponRequired ? '' : option.value)}
                className={`inline-flex h-10 items-center justify-center rounded-full px-2 text-[13px] font-semibold transition ${
                  active ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <p className="flex items-start gap-1.5 border-t border-line pt-3 text-[11.5px] leading-relaxed text-brass-ink">
        <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass" />
        <span>
          쿠폰 유효기간은 <strong className="font-semibold">발급일로부터 3개월</strong>입니다.
          {couponRequired
            ? ' 혜택 유형·혜택 내용·유효기간·중복 사용 여부까지 모두 적어 주셔야 등록할 수 있어요.'
            : ''}
        </span>
      </p>
    </>
  );

  return (
    <div>
      {/* 문의 유형 탭 */}
      <div role="tablist" aria-label="문의 유형" className="grid grid-cols-3 gap-1 rounded-[24px] border border-line bg-white p-1 sm:rounded-full">
        <button
          type="button"
          role="tab"
          id="contact-tab-join"
          aria-selected={tab === 'join'}
          aria-controls="contact-panel"
          onClick={() => selectTab('join')}
          className={`inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full px-1 text-[12px] font-semibold tracking-[-0.02em] transition sm:px-2 sm:text-[13.5px] sm:tracking-normal ${
            tab === 'join' ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
          }`}
        >
          입점·제휴 문의
        </button>
        <button
          type="button"
          role="tab"
          id="contact-tab-edit"
          aria-selected={tab === 'edit'}
          aria-controls="contact-panel"
          onClick={() => selectTab('edit')}
          className={`inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full px-1 text-[12px] font-semibold tracking-[-0.02em] transition sm:px-2 sm:text-[13.5px] sm:tracking-normal ${
            tab === 'edit' ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
          }`}
        >
          정보 수정·삭제 요청
        </button>
        <button
          type="button"
          role="tab"
          id="contact-tab-general"
          aria-selected={tab === 'general'}
          aria-controls="contact-panel"
          onClick={() => selectTab('general')}
          className={`inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full px-1 text-[12px] font-semibold tracking-[-0.02em] transition sm:px-2 sm:text-[13.5px] sm:tracking-normal ${
            tab === 'general' ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
          }`}
        >
          일반 문의
        </button>
      </div>

      <section
        id="contact-panel"
        role="tabpanel"
        aria-labelledby={
          tab === 'join' ? 'contact-tab-join' : tab === 'edit' ? 'contact-tab-edit' : 'contact-tab-general'
        }
        className="mt-4 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6"
      >
        {stage === 'done' ? (
          <div role="status" className="animate-fade-in py-4 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brass-wash text-brass-ink">
              <IconCheck className="h-6 w-6" />
            </span>
            <h2 className="mt-4 font-serif text-[24px] font-semibold text-ink">접수되었습니다!</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-ink/65">확인 후 연락드릴게요.</p>
            <div className="mt-6">
              <Link
                href="/"
                className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-ink px-6 text-[14px] font-semibold text-ivory transition hover:bg-ink-soft"
              >
                지도로 돌아가기
                <IconArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => {
                  clearPhotos(submittedTab);
                  setStage('form');
                  setSubmitError('');
                  setFeedback('');
                }}
                className="text-[12.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
              >
                새 문의 작성하기
              </button>
            </div>
          </div>
        ) : stage === 'summary' ? (
          <div ref={resultRef} className="animate-fade-in scroll-mt-24">
            {submitError && (
              <div
                role="alert"
                data-testid="contact-submit-error"
                className="mb-4 rounded-2xl border border-line-strong bg-brass-wash/70 px-4 py-3 text-[12.5px] font-medium leading-relaxed text-brass-ink"
              >
                {submitError}
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brass-wash text-brass-ink">
                <IconCheck className="h-3.5 w-3.5" />
              </span>
              <h2 className="font-serif text-[21px] font-semibold text-ink">
                {submittedTab === 'join'
                  ? '입점·제휴 문의 내용을 정리했어요'
                  : submittedTab === 'edit'
                    ? '수정·삭제 요청 내용을 정리했어요'
                    : '일반 문의 내용을 정리했어요'}
              </h2>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-ink/60">
              아래 내용을 <b className="text-ink/80">이메일로 보내기</b>로 보내 주시면 담당자가 확인 후 반영하겠습니다. 이메일 앱이 열리지 않으면{' '}
              <b className="text-ink/80">내용 복사하기</b>로 복사해 보내 주세요.
            </p>

            <pre className="mt-4 max-h-[46vh] overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-line bg-white px-4 py-4 font-sans text-[13.5px] leading-relaxed text-ink/85">
              {summary}
            </pre>

            <div className="mt-4 space-y-2">
              {mailto ? (
                <a href={mailto} className={primaryBtn} data-testid="contact-mailto">
                  <IconExternalLink className="h-4 w-4" />
                  이메일로 보내기
                </a>
              ) : (
                <div className="rounded-2xl border border-line-strong bg-brass-wash/60 px-4 py-3 text-[12.5px] leading-relaxed text-brass-ink">
                  문의 이메일 주소가 아직 연결되지 않았어요. <b>내용 복사하기</b>로 복사한 내용을 담당자에게 전달해 주세요.
                </div>
              )}
              <button type="button" onClick={handleCopy} className={ghostBtn} data-testid="contact-copy">
                내용 복사하기
              </button>
            </div>

            {feedback && (
              <p role="status" className="mt-2.5 text-center text-[12.5px] font-medium text-brass-ink">
                {feedback}
              </p>
            )}

            {mailto && (
              <p className="mt-2.5 text-center text-[11.5px] leading-relaxed text-ink/45">
                받는 사람: <span className="font-medium text-ink/65">{contactEmail}</span>
              </p>
            )}

            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={editToForm}
                className="text-[12.5px] font-medium text-brass-ink underline-offset-2 hover:underline"
              >
                내용 다시 작성하기
              </button>
            </div>
          </div>
        ) : tab === 'general' ? (
          <form onSubmit={handleGeneralSubmit} noValidate>
            <h2 className="font-serif text-[21px] font-semibold text-ink">일반 문의</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">
              올 댓 플래너를 이용하시다 궁금한 점이나 불편한 점이 있으면 아래에 적어 보내 주세요.
            </p>

            <div className="mt-5 space-y-4">
              <label className={fieldLabel}>
                제목 {requiredMark}
                <input
                  type="text"
                  name="title"
                  data-testid="general-title"
                  value={general.title}
                  onChange={(e) => updateGeneral('title', e.target.value)}
                  required
                  placeholder="문의 제목을 입력해 주세요"
                  className={inputCls}
                />
              </label>

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <span className={fieldLabel} id="general-category-label">
                    분류
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="general-category-label"
                    className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-line bg-white p-1"
                  >
                    {GENERAL_CATEGORIES.map((option) => (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={general.category === option}
                        data-testid={`general-category-${option === '문의' ? 'question' : 'complaint'}`}
                        onClick={() => updateGeneral('category', option)}
                        className={`inline-flex h-10 items-center justify-center rounded-full px-2 text-[14px] font-semibold transition ${
                          general.category === option ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
                        }`}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>
                <label className={fieldLabel}>
                  사항 <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                  <input
                    type="text"
                    name="topic"
                    data-testid="general-topic"
                    list="general-topic-options"
                    value={general.topic}
                    onChange={(e) => updateGeneral('topic', e.target.value)}
                    placeholder="예: 매장 정보, 추천 결과, 이용 불편 등"
                    className={inputCls}
                  />
                  <datalist id="general-topic-options">
                    {GENERAL_TOPICS.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </label>
              </div>

              <label className={fieldLabel}>
                내용 {requiredMark}
                <textarea
                  name="message"
                  data-testid="general-message"
                  value={general.message}
                  onChange={(e) => updateGeneral('message', e.target.value)}
                  required
                  rows={8}
                  placeholder="문의하실 내용을 자세히 적어 주세요."
                  className={`${inputCls} min-h-[180px] resize-y`}
                />
              </label>

              <label className={fieldLabel}>
                회신 연락처 <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                <input
                  type="text"
                  name="contact"
                  data-testid="general-contact"
                  value={general.contact}
                  onChange={(e) => updateGeneral('contact', e.target.value)}
                  placeholder="전화번호 또는 이메일"
                  className={inputCls}
                />
              </label>

              <PhotoAttachmentField
                kind="general"
                photos={photos}
                inputError={photoInputError}
                onSelect={handlePhotoChange}
                onRemove={removePhoto}
              />
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-2xl bg-brass-wash/70 px-4 py-3 text-[12.5px] font-medium leading-relaxed text-brass-ink">
                {error}
              </p>
            )}

            <PhotoUploadErrorNotice
              kind="general"
              message={photoUploadError}
              submitting={submitting}
              onSkip={() => void submitRequest('general', { skipPhotos: true })}
              onRetry={() => void submitRequest('general')}
            />

            <button type="submit" disabled={submitting} className={`${primaryBtn} mt-5 disabled:cursor-wait disabled:opacity-60`}>
              {submitButtonLabel(photos.length)}
              {!submitting && <IconArrowUpRight className="h-4 w-4" />}
            </button>
            {!directSubmitAvailable && (
              <p className="mt-2.5 flex items-start justify-center gap-1.5 text-center text-[11.5px] leading-relaxed text-ink/45">
                <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass" />
                입력한 내용은 서버에 저장되지 않고, 이 브라우저에서 이메일·복사용 내용으로만 정리됩니다.
              </p>
            )}
          </form>
        ) : tab === 'join' ? (
          <form onSubmit={handleJoinSubmit} noValidate>
            <h2 className="font-serif text-[21px] font-semibold text-ink">입점·제휴 문의</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">
              아래에서 문의 유형을 고르고 필요한 내용을 적어 주세요.
            </p>

            {/* 문의 유형 — 신규 입점(기본) · 쿠폰 등록 · 제휴 문의 */}
            <div>
              <span className={fieldLabel} id="join-inquiry-type-label">
                문의 유형 {requiredMark}
              </span>
              <div
                role="radiogroup"
                aria-labelledby="join-inquiry-type-label"
                className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-line bg-white p-1"
              >
                {JOIN_INQUIRY_TYPES.map((option) => {
                  const active = join.inquiryType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`join-inquiry-${option.value}`}
                      onClick={() => selectJoinInquiryType(option.value)}
                      className={`inline-flex h-10 items-center justify-center rounded-full px-1 text-[13px] font-semibold transition ${
                        active ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative mt-3">
              <div
                data-testid="join-inquiry-body"
                aria-hidden={newInquiryPaused || undefined}
                inert={newInquiryPaused ? true : undefined}
                className={newInquiryPaused ? 'pointer-events-none select-none opacity-60 blur-[2.5px]' : undefined}
              >
                <p
                  data-testid="join-inquiry-desc"
                  className="mt-2 rounded-2xl border border-line bg-ivory/60 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-brass-ink"
                >
                  {join.inquiryType === 'new'
                    ? '신규 입점은 고객 혜택 쿠폰 1건 이상 등록이 필수예요. 사업자등록증 사진과 쿠폰 정보를 꼭 적어 주세요.'
                    : join.inquiryType === 'coupon'
                      ? '쿠폰 등록은 올 댓 플래너에 이미 등록된 매장만 이용할 수 있어요. 매장을 검색해 고르고, 사업자등록증 사진과 쿠폰 정보를 꼭 적어 주세요.'
                      : '제휴·협업 제안은 자유롭게 적어 주세요. 쿠폰 등록과 사진 첨부는 선택이에요.'}
                </p>
                <div className="mt-4 space-y-4">
                {join.inquiryType === 'coupon' ? (
                  /* 쿠폰 등록 — 등록된 매장만: 발음 검색(jk → 제이케이 옴므)으로 찾아 선택 */
                  <div>
                    <AdminVendorSearchInput
                      vendors={vendors}
                      query={vendorQuery}
                      onQueryChange={(value) => {
                        setVendorQuery(value);
                        setJoin((prev) =>
                          prev.vendorId && prev.vendorName !== value ? { ...prev, vendorId: '', vendorName: '' } : prev,
                        );
                        if (error) setError('');
                      }}
                      onSelect={(vendor) => {
                        setJoin((prev) => ({ ...prev, vendorId: vendor.id, vendorName: vendor.name }));
                        setVendorQuery(vendor.name);
                        if (error) setError('');
                      }}
                      selectedId={join.vendorId || undefined}
                      selectedName={join.vendorName}
                      label="매장 검색 *"
                      placeholder="매장명·지역 검색 (예: 제이케이, jk)"
                      hint={`등록된 매장 ${vendors.length.toLocaleString('ko-KR')}곳 중에서 매장명·지역·발음으로 찾아 주세요.`}
                      inputId="join-coupon-vendor-search"
                      testIdPrefix="join-vendor"
                      noResultsExtra={
                        <button
                          type="button"
                          data-testid="join-vendor-noresult-switch"
                          onClick={switchToNewInquiry}
                          className="font-semibold text-brass-ink underline underline-offset-2 hover:text-ink"
                        >
                          신규 입점으로 신청해 주세요
                        </button>
                      }
                    />
                    <p className="mt-2 text-[11.5px] leading-relaxed text-ink/55">
                      등록된 매장이 안 보이나요?{' '}
                      <button
                        type="button"
                        data-testid="join-switch-to-new"
                        onClick={switchToNewInquiry}
                        className="font-semibold text-brass-ink underline underline-offset-2 hover:text-ink"
                      >
                        신규 입점으로 신청해 주세요.
                      </button>
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className={fieldLabel}>
                        매장명 {requiredMark}
                        <input
                          type="text"
                          data-testid="join-name"
                          value={join.name}
                          onChange={(e) => updateJoin('name', e.target.value)}
                          required
                          placeholder="예: 리저브스튜디오 강남점"
                          autoComplete="organization"
                          className={inputCls}
                        />
                      </label>
                      <label className={fieldLabel}>
                        카테고리
                        <select
                          data-testid="join-category"
                          value={join.category}
                          onChange={(e) => updateJoin('category', e.target.value)}
                          className={selectCls}
                          style={{ backgroundImage: selectArrowBg }}
                        >
                          <option value="">선택해 주세요</option>
                          {JOIN_CATEGORIES.map((item) => (
                            <option key={item} value={item}>
                              {item}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className={fieldLabel}>
                      지역·주소
                      <input
                        type="text"
                        data-testid="join-region"
                        value={join.region}
                        onChange={(e) => updateJoin('region', e.target.value)}
                        placeholder="예: 서울 강남구 봉은사로49길 47"
                        autoComplete="street-address"
                        className={inputCls}
                      />
                    </label>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className={fieldLabel}>
                        전화번호
                        <input
                          type="tel"
                          inputMode="tel"
                          data-testid="join-phone"
                          value={join.phone}
                          onChange={(e) => updateJoin('phone', e.target.value)}
                          placeholder="예: 02-549-9711"
                          autoComplete="tel"
                          className={inputCls}
                        />
                      </label>
                      <label className={fieldLabel}>
                        담당자 연락처 {requiredMark}
                        <input
                          type="text"
                          data-testid="join-contact"
                          value={join.contact}
                          onChange={(e) => updateJoin('contact', e.target.value)}
                          required
                          placeholder="전화번호 또는 이메일"
                          className={inputCls}
                        />
                      </label>
                    </div>

                    <fieldset>
                      <legend className={fieldLabel}>
                        온라인 채널 <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                      </legend>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink/45">
                        둘 다 적지 않아도 돼요. 있는 것만 알려 주세요.
                      </p>
                      <div className="mt-3 space-y-4">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <label className={fieldLabel}>
                            인스타그램
                            <input
                              type="text"
                              inputMode="url"
                              name="instagram"
                              data-testid="contact-instagram"
                              value={join.instagram}
                              onChange={(e) => updateJoin('instagram', e.target.value)}
                              placeholder="예: https://www.instagram.com/..."
                              autoComplete="url"
                              className={inputCls}
                            />
                          </label>
                          <label className={fieldLabel}>
                            홈페이지
                            <input
                              type="text"
                              inputMode="url"
                              name="homepage"
                              data-testid="contact-homepage"
                              value={join.homepage}
                              onChange={(e) => updateJoin('homepage', e.target.value)}
                              placeholder="예: https://www...."
                              autoComplete="url"
                              className={inputCls}
                            />
                          </label>
                        </div>
                      </div>
                    </fieldset>
                  </>
                )}

                {join.inquiryType === 'coupon' ? (
                  <label className={fieldLabel}>
                    담당자 연락처 {requiredMark}
                    <input
                      type="text"
                      data-testid="join-contact"
                      value={join.contact}
                      onChange={(e) => updateJoin('contact', e.target.value)}
                      required
                      placeholder="전화번호 또는 이메일"
                      className={inputCls}
                    />
                  </label>
                ) : null}

                {join.inquiryType !== 'partner' ? (
                  <div
                    data-testid="join-coupon-required"
                    className="space-y-3 rounded-2xl border border-[#D4A017]/45 bg-white p-3.5"
                  >
                    <div>
                      <p className="text-[13px] font-semibold text-ink">고객 혜택 쿠폰 {requiredMark}</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink/55">
                        {join.inquiryType === 'new'
                          ? '신규 입점은 고객 혜택 쿠폰 1건 이상 등록이 필수예요.'
                          : '쿠폰 등록은 쿠폰 정보 1건이 필수예요.'}
                      </p>
                    </div>
                    {renderCouponFields(true)}
                  </div>
                ) : (
                  <div>
                    <span className={fieldLabel} id="join-coupon-label">
                      쿠폰 증정
                    </span>
                    <div
                      role="radiogroup"
                      aria-labelledby="join-coupon-label"
                      className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-line bg-white p-1"
                    >
                      {([
                        { value: 'none', label: '없음' },
                        { value: 'yes', label: '있음' },
                      ] as const).map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={join.coupon === option.value}
                          data-testid={`join-coupon-${option.value}`}
                          onClick={() => updateJoin('coupon', option.value)}
                          className={`inline-flex h-10 items-center justify-center rounded-full px-2 text-[13.5px] font-semibold transition ${
                            join.coupon === option.value ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink/45">
                      제휴 문의는 쿠폰 등록이 선택이에요. 나중에 쿠폰만 따로 등록하셔도 돼요.
                    </p>

                    {join.coupon === 'yes' && (
                      <div className="mt-3 space-y-3 rounded-2xl border border-line bg-white p-3.5">
                        {renderCouponFields(false)}
                      </div>
                    )}
                  </div>
                )}

                <label className={fieldLabel}>
                  소개·요청 내용
                  <textarea
                    data-testid="join-message"
                    value={join.message}
                    onChange={(e) => updateJoin('message', e.target.value)}
                    rows={5}
                    placeholder="매장 소개, 입점을 원하는 이유, 궁금한 점 등을 자유롭게 적어 주세요."
                    className={`${inputCls} resize-y`}
                  />
                </label>

                <PhotoAttachmentField
                  kind="join"
                  photos={photoState.join.photos}
                  inputError={photoState.join.inputError}
                  onSelect={handlePhotoChange}
                  onRemove={removePhoto}
                  title={join.inquiryType === 'partner' ? undefined : '사업자등록증 사진'}
                  required={join.inquiryType !== 'partner'}
                  guidance={join.inquiryType === 'partner' ? undefined : BUSINESS_LICENSE_GUIDANCE}
                  maxPhotos={join.inquiryType === 'partner' ? MAX_PHOTOS : 1}
                  helperText={
                    join.inquiryType === 'partner'
                      ? undefined
                      : '첨부한 사진은 확인용 메일에 링크로 전송됩니다.'
                  }
                />
                </div>

              {error && (
                <p
                  role="alert"
                  data-testid="join-form-error"
                  className="mt-3 rounded-2xl bg-brass-wash/70 px-4 py-3 text-[12.5px] font-medium leading-relaxed text-brass-ink"
                >
                  {error}
                </p>
              )}

              <PhotoUploadErrorNotice
                kind="join"
                message={photoState.join.uploadError}
                submitting={submitting}
                onSkip={() => void submitRequest('join', { skipPhotos: true })}
                onRetry={() => void submitRequest('join')}
              />

              <button type="submit" disabled={submitting} className={`${primaryBtn} mt-5 disabled:cursor-wait disabled:opacity-60`}>
                {submitButtonLabel(photoState.join.photos.length)}
                {!submitting && <IconArrowUpRight className="h-4 w-4" />}
              </button>
              {!directSubmitAvailable && (
                <p className="mt-2.5 flex items-start justify-center gap-1.5 text-center text-[11.5px] leading-relaxed text-ink/45">
                  <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass" />
                  입력한 내용은 서버에 저장되지 않고, 이 브라우저에서 이메일·복사용 내용으로만 정리됩니다.
                </p>
              )}
              </div>

              {newInquiryPaused && (
                <div className="absolute inset-0 z-10 flex items-start justify-center">
                  <div
                    data-testid="join-new-paused-card"
                    className="sticky top-20 w-full max-w-sm rounded-2xl border border-ink/10 bg-[#FAF4E1]/75 p-6 text-center shadow-card backdrop-blur-[2px]"
                  >
                    <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-brass-wash text-brass-ink">
                      <IconInfo className="h-5 w-5" />
                    </span>
                    <h3 className="mt-3 font-serif text-[19px] font-semibold leading-snug text-ink sm:text-[21px]">
                      현재 신규 입점은 불가능합니다
                    </h3>
                    <p className="mt-2 text-[13px] leading-relaxed text-ink/65">
                      신규 입점 재개 시 추후 공지하겠습니다.
                    </p>
                    <button
                      type="button"
                      data-testid="join-new-paused-to-coupon"
                      onClick={() => selectJoinInquiryType('coupon')}
                      className="mt-5 inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.99] sm:w-auto"
                    >
                      이미 등록된 매장 → 쿠폰 등록하기
                    </button>
                  </div>
                </div>
              )}
            </div>
          </form>
        ) : (
          <form onSubmit={handleEditSubmit} noValidate>
            <h2 className="font-serif text-[21px] font-semibold text-ink">정보 수정·삭제 요청</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">
              매장 정보가 바뀌었거나 폐업·노출 삭제를 원하시면 아래 내용을 알려 주세요.
            </p>

            <div className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className={fieldLabel}>
                  매장명 {requiredMark}
                  <input
                    type="text"
                    value={edit.name}
                    onChange={(e) => updateEdit('name', e.target.value)}
                    required
                    placeholder="예: 아르코발레노 강남점"
                    autoComplete="organization"
                    className={inputCls}
                  />
                </label>
                <label className={fieldLabel}>
                  요청 유형
                  <select
                    value={edit.requestType}
                    onChange={(e) => updateEdit('requestType', e.target.value)}
                    className={selectCls}
                    style={{ backgroundImage: selectArrowBg }}
                  >
                    {EDIT_TYPES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className={fieldLabel}>
                담당자 연락처 {requiredMark}
                <input
                  type="text"
                  value={edit.contact}
                  onChange={(e) => updateEdit('contact', e.target.value)}
                  required
                  placeholder="전화번호 또는 이메일"
                  className={inputCls}
                />
              </label>

              <label className={fieldLabel}>
                수정·삭제할 내용 {requiredMark}
                <textarea
                  value={edit.detail}
                  onChange={(e) => updateEdit('detail', e.target.value)}
                  required
                  rows={5}
                  placeholder="바뀐 주소·전화번호·영업시간 등 수정할 내용, 또는 삭제 요청 사유를 적어 주세요."
                  className={`${inputCls} resize-y`}
                />
              </label>

              <label className={fieldLabel}>
                참고 링크
                <input
                  type="text"
                  inputMode="url"
                  value={edit.refLink}
                  onChange={(e) => updateEdit('refLink', e.target.value)}
                  placeholder="예: 바뀐 정보를 확인할 수 있는 링크"
                  className={inputCls}
                />
              </label>

              <PhotoAttachmentField
                kind="edit"
                photos={photoState.edit.photos}
                inputError={photoState.edit.inputError}
                onSelect={handlePhotoChange}
                onRemove={removePhoto}
              />
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-2xl bg-brass-wash/70 px-4 py-3 text-[12.5px] font-medium leading-relaxed text-brass-ink">
                {error}
              </p>
            )}

            <PhotoUploadErrorNotice
              kind="edit"
              message={photoState.edit.uploadError}
              submitting={submitting}
              onSkip={() => void submitRequest('edit', { skipPhotos: true })}
              onRetry={() => void submitRequest('edit')}
            />

            <button type="submit" disabled={submitting} className={`${primaryBtn} mt-5 disabled:cursor-wait disabled:opacity-60`}>
              {submitButtonLabel(photoState.edit.photos.length)}
              {!submitting && <IconArrowUpRight className="h-4 w-4" />}
            </button>
            {!directSubmitAvailable && (
              <p className="mt-2.5 flex items-start justify-center gap-1.5 text-center text-[11.5px] leading-relaxed text-ink/45">
                <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass" />
                입력한 내용은 서버에 저장되지 않고, 이 브라우저에서 이메일·복사용 내용으로만 정리됩니다.
              </p>
            )}
          </form>
        )}
      </section>

      {/* 토스트 */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4">
        {toast && (
          <p className="animate-fade-in rounded-full bg-ink px-4 py-2.5 text-[12.5px] font-medium text-ivory shadow-lift">
            {toast.message}
          </p>
        )}
      </div>
    </div>
  );
}
