'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import AdminVendorSearchInput, { type AdminVendorOption } from '@/components/AdminVendorSearchInput';
import CouponStackingBadge from '@/components/CouponStackingBadge';
import {
  IconCheck,
  IconClose,
  IconInfo,
  IconRefresh,
  IconTicket,
} from '@/components/icons';
import {
  COUPON_VALIDITY_TEXT,
  createCoupon,
  deleteCoupon,
  describeCouponBenefit,
  fetchAllCoupons,
  formatNumber,
  formatWon,
  notifyCouponsUpdated,
  setCouponActive,
  updateCoupon,
  type CouponBenefitType,
  type CouponInput,
  type SupabaseCoupon,
} from '@/lib/coupons';

/* ───────────────────────── 폼 상태 ───────────────────────── */

interface FormState {
  vendorId: string;
  vendorName: string;
  benefitType: CouponBenefitType;
  /** 숫자만 저장 (콤마 없음) */
  discountValue: string;
  giftLabel: string;
  title: string;
  minSpend: string;
  maxDiscount: string;
  conditions: string;
  /** 다른 쿠폰과 중복 사용 가능 여부 (기본 false = 중복 사용 불가) */
  allowStacking: boolean;
}

const EMPTY_FORM: FormState = {
  vendorId: '',
  vendorName: '',
  benefitType: 'amount',
  discountValue: '',
  giftLabel: '',
  title: '',
  minSpend: '',
  maxDiscount: '',
  conditions: '',
  allowStacking: false,
};

const BENEFIT_OPTIONS: { value: CouponBenefitType; label: string }[] = [
  { value: 'amount', label: '금액 할인(원)' },
  { value: 'percent', label: '비율 할인(%)' },
  { value: 'gift', label: '증정품' },
];

const inputBaseCls =
  'w-full rounded-2xl border border-line-strong bg-white px-4 py-3 text-[16px] leading-relaxed text-ink placeholder:text-ink/35 transition focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25 sm:text-[14.5px]';
const inputCls = `mt-1.5 ${inputBaseCls}`;
const fieldLabel = 'block text-[13px] font-semibold text-ink/80';
const primaryBtn =
  'inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50';
const smallGhostBtn =
  'inline-flex h-9 items-center justify-center gap-1 rounded-full border border-line-strong bg-white px-3.5 text-[12.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98] disabled:opacity-50';

function onlyDigits(value: string): string {
  return value.replace(/[^0-9]/g, '');
}

/** 0이 아닌 양의 정수면 숫자로, 아니면 null */
function positiveInt(value: string): number | null {
  const digits = onlyDigits(value);
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const numberFormat = new Intl.NumberFormat('ko-KR');
function countText(value: number): string {
  try {
    return numberFormat.format(value);
  } catch {
    return String(value);
  }
}

/** 제목 자동 추천 — 예: `제이케이 옴므 10% 할인` */
function suggestCouponTitle(form: FormState): string | null {
  const vendor = form.vendorName.trim();
  if (!vendor) return null;
  let benefit = '';
  if (form.benefitType === 'gift') {
    const gift = form.giftLabel.trim();
    if (!gift) return null;
    benefit = `${gift} 증정`;
  } else if (form.benefitType === 'percent') {
    const value = positiveInt(form.discountValue);
    if (!value) return null;
    benefit = `${formatNumber(value)}% 할인`;
  } else {
    const value = positiveInt(form.discountValue);
    if (!value) return null;
    benefit = `${formatWon(value)} 할인`;
  }
  const minSpend = positiveInt(form.minSpend);
  const tail = minSpend ? ` (${formatWon(minSpend)} 이상 이용 시)` : '';
  return `${vendor} ${benefit}${tail}`;
}

function validateForm(form: FormState): string | null {
  if (!form.vendorId) return '쿠폰을 적용할 매장을 먼저 선택해 주세요.';
  if (form.benefitType === 'gift') {
    if (!form.giftLabel.trim()) return '증정품 내용을 적어 주세요.';
  } else {
    const value = positiveInt(form.discountValue);
    if (!form.discountValue.trim() || !value) {
      return form.benefitType === 'amount'
        ? '할인 금액을 0보다 크게 적어 주세요.'
        : '할인 비율을 1~100%로 적어 주세요.';
    }
    if (form.benefitType === 'percent' && value > 100) return '할인 비율은 100% 이하로 적어 주세요.';
  }
  if (!form.title.trim()) return '쿠폰 제목을 적어 주세요.';
  if (form.minSpend.trim() && !positiveInt(form.minSpend)) return '최소 이용 금액은 0보다 크게 적어 주세요.';
  if (form.benefitType === 'percent' && form.maxDiscount.trim() && !positiveInt(form.maxDiscount)) {
    return '최대 할인 금액은 0보다 크게 적어 주세요.';
  }
  return null;
}

function formToInput(form: FormState, isActive: boolean): CouponInput {
  const isGift = form.benefitType === 'gift';
  return {
    vendor_id: form.vendorId,
    vendor_name: form.vendorName,
    benefit_type: form.benefitType,
    discount_value: isGift ? null : positiveInt(form.discountValue),
    gift_label: isGift ? form.giftLabel.trim() : null,
    title: form.title.trim(),
    min_spend: positiveInt(form.minSpend),
    max_discount: form.benefitType === 'percent' ? positiveInt(form.maxDiscount) : null,
    conditions: form.conditions.trim() ? form.conditions.trim() : null,
    is_active: isActive,
    allow_stacking: form.allowStacking,
  };
}

interface AdminCouponsPanelProps {
  vendors: AdminVendorOption[];
  email: string;
}

/**
 * /admin → '쿠폰 관리' 탭.
 * 매장 검색 → 쿠폰 등록/수정 폼 + 등록된 쿠폰 목록(활성/중지 토글·수정·삭제).
 * (실제 쓰기 권한은 Supabase RLS 가 관리자 이메일로만 허용합니다 — supabase/admin.sql)
 */
export default function AdminCouponsPanel({ vendors, email }: AdminCouponsPanelProps) {
  const [coupons, setCoupons] = useState<SupabaseCoupon[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tableMissing, setTableMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [vendorQuery, setVendorQuery] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SupabaseCoupon | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState('');

  const formRef = useRef<HTMLFormElement>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const load = useCallback(async () => {
    setLoadState('loading');
    const result = await fetchAllCoupons();
    setTableMissing(result.tableMissing);
    setLoadError(result.error);
    if (result.error) {
      if (result.tableMissing) setCoupons([]);
      setLoadState('error');
      return;
    }
    setCoupons(result.coupons);
    setLoadState('ready');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* 삭제 확인 다이얼로그: 첫 포커스(취소) · Escape 닫기 · 배경 스크롤 잠금 */
  useEffect(() => {
    if (!pendingDelete) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelDeleteRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleting) setPendingDelete(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingDelete, deleting]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setVendorQuery('');
    setFormError('');
  };

  const startEdit = (coupon: SupabaseCoupon) => {
    setEditingId(coupon.id);
    setForm({
      vendorId: coupon.vendor_id,
      vendorName: coupon.vendor_name,
      benefitType: coupon.benefit_type,
      discountValue: coupon.discount_value != null ? String(coupon.discount_value) : '',
      giftLabel: coupon.gift_label ?? '',
      title: coupon.title,
      minSpend: coupon.min_spend != null ? String(coupon.min_spend) : '',
      maxDiscount: coupon.max_discount != null ? String(coupon.max_discount) : '',
      conditions: coupon.conditions ?? '',
      allowStacking: coupon.allow_stacking === true,
    });
    setVendorQuery(coupon.vendor_name);
    setFormError('');
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches) {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSuggestTitle = () => {
    if (!form.vendorName.trim()) {
      setFormError('제목을 추천하려면 먼저 매장을 선택해 주세요.');
      return;
    }
    if (form.benefitType === 'gift' ? !form.giftLabel.trim() : !positiveInt(form.discountValue)) {
      setFormError('제목을 추천하려면 혜택 내용을 먼저 입력해 주세요.');
      return;
    }
    const suggested = suggestCouponTitle(form);
    if (suggested) {
      setForm((prev) => ({ ...prev, title: suggested }));
      setFormError('');
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const invalid = validateForm(form);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setFormError('');
    setSaving(true);
    const editingCoupon = editingId ? coupons.find((item) => item.id === editingId) : null;
    const input = formToInput(form, editingCoupon ? editingCoupon.is_active : true);

    const result = editingId ? await updateCoupon(editingId, input) : await createCoupon(input);
    setSaving(false);

    if (result.error || !result.coupon) {
      if (result.tableMissing) {
        setTableMissing(true);
        showToast('Supabase SQL 실행 전이에요.');
      } else {
        setFormError(result.error ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      }
      return;
    }

    const saved = result.coupon;
    const stackingNote = result.allowStackingUnsupported ? ' (중복 사용 설정은 Supabase SQL 실행 후 반영)' : '';
    if (editingId) {
      setCoupons((list) => list.map((item) => (item.id === saved.id ? saved : item)));
      showToast(`쿠폰을 수정했어요.${stackingNote}`);
    } else {
      setCoupons((list) => [saved, ...list]);
      showToast(`쿠폰을 등록했어요.${stackingNote}`);
    }
    notifyCouponsUpdated();
    resetForm();
  };

  const handleToggle = async (coupon: SupabaseCoupon) => {
    if (busyId) return;
    setBusyId(coupon.id);
    const result = await setCouponActive(coupon.id, !coupon.is_active);
    setBusyId(null);
    if (result.error || !result.coupon) {
      if (result.tableMissing) setTableMissing(true);
      showToast(result.error ?? '상태를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    const updated = result.coupon;
    setCoupons((list) => list.map((item) => (item.id === updated.id ? updated : item)));
    showToast(updated.is_active ? '쿠폰을 활성화했어요.' : '쿠폰을 중지했어요.');
    notifyCouponsUpdated();
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    const target = pendingDelete;
    const result = await deleteCoupon(target.id);
    setDeleting(false);
    setPendingDelete(null);
    if (result.error) {
      if (result.tableMissing) setTableMissing(true);
      showToast(result.error);
      return;
    }
    setCoupons((list) => list.filter((item) => item.id !== target.id));
    if (editingId === target.id) resetForm();
    showToast('쿠폰을 삭제했어요.');
    notifyCouponsUpdated();
  };

  const activeCount = coupons.filter((coupon) => coupon.is_active).length;

  /* ── 테이블이 아직 없을 때 ── */
  if (loadState !== 'loading' && tableMissing) {
    return (
      <section
        data-testid="coupons-table-missing"
        className="rounded-[28px] border border-line bg-paper p-6 shadow-card sm:p-8"
        aria-label="쿠폰 테이블 안내"
      >
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
          <IconInfo className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-[19px] font-bold leading-snug text-[#3D1C02]">Supabase SQL 실행 전이에요</h2>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink/65">
          쿠폰을 저장할 <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">public.coupons</code>{' '}
          테이블이 아직 없어요. 아래 순서로 한 번만 실행해 주시면 이 화면에서 바로 쿠폰을 등록할 수 있어요.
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
              <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">supabase/admin.sql</code>{' '}
              파일 전체(쿠폰 + 업체 관리)를 붙여 넣고 <strong>Run</strong>
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-brass-ink">3</span>
            <span>&ldquo;Success. No rows returned&rdquo; 가 나오면 아래 버튼을 눌러 새로고침</span>
          </li>
        </ol>
        <button type="button" onClick={() => void load()} className={`${primaryBtn} mt-5 w-full sm:w-auto`}>
          <IconRefresh className="h-4 w-4" />
          다시 확인
        </button>
      </section>
    );
  }

  return (
    <div data-testid="admin-coupons-panel">
      {/* 상단 요약 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-ink/55">
          등록된 쿠폰을 관리해요. <span className="font-semibold text-ink/70">{email}</span>
        </p>
        <div className="flex items-center gap-2 text-[12.5px]">
          <span className="inline-flex h-7 items-center gap-1 rounded-full bg-brass-wash px-3 font-semibold text-brass-ink">
            <IconTicket className="h-3.5 w-3.5" />
            등록 {coupons.length}개
          </span>
          <span className="inline-flex h-7 items-center rounded-full border border-line bg-white/70 px-3 font-semibold text-ink/70">
            활성 {activeCount}개
          </span>
        </div>
      </div>

      {loadState === 'error' && loadError ? (
        <div
          role="alert"
          data-testid="admin-load-error"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <span>쿠폰 목록을 불러오지 못했어요. ({loadError})</span>
          <button type="button" onClick={() => void load()} className={smallGhostBtn}>
            <IconRefresh className="h-3.5 w-3.5" />
            다시 시도
          </button>
        </div>
      ) : null}

      <div className="mt-4 lg:grid lg:grid-cols-[minmax(0,430px)_minmax(0,1fr)] lg:items-start lg:gap-6">
        {/* ── 쿠폰 등록/수정 폼 ── */}
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          data-testid="coupon-form"
          className="scroll-mt-20 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6"
          aria-label={editingId ? '쿠폰 수정' : '쿠폰 등록'}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-bold tracking-tight text-[#3D1C02]">
              {editingId ? '쿠폰 수정' : '새 쿠폰 등록'}
            </h2>
            {editingId ? (
              <button type="button" onClick={resetForm} className={smallGhostBtn} data-testid="coupon-cancel-edit">
                <IconClose className="h-3.5 w-3.5" />
                수정 취소
              </button>
            ) : null}
          </div>

          <div className="mt-4 space-y-4">
            {/* 1) 매장 검색 */}
            <AdminVendorSearchInput
              vendors={vendors}
              query={vendorQuery}
              onQueryChange={(value) => {
                setVendorQuery(value);
                // 선택해 둔 매장명과 달라지면 선택을 풀어 다시 고르게 합니다
                setForm((prev) =>
                  prev.vendorId && prev.vendorName !== value ? { ...prev, vendorId: '', vendorName: '' } : prev,
                );
              }}
              onSelect={(vendor) => {
                setForm((prev) => ({ ...prev, vendorId: vendor.id, vendorName: vendor.name }));
                setVendorQuery(vendor.name);
                setFormError('');
              }}
              selectedId={form.vendorId || undefined}
              selectedName={form.vendorName}
              inputId="admin-coupon-vendor-search"
              testIdPrefix="vendor"
              hint={`전체 ${countText(vendors.length)}곳 중에서 매장명이나 지역으로 찾아 주세요.`}
            />

            {/* 2) 혜택 종류 */}
            <div>
              <span className={fieldLabel} id="admin-benefit-label">
                혜택 종류
              </span>
              <div
                role="radiogroup"
                aria-labelledby="admin-benefit-label"
                className="mt-1.5 grid grid-cols-3 gap-1 rounded-full border border-line bg-white p-1"
              >
                {BENEFIT_OPTIONS.map((option) => {
                  const active = form.benefitType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`benefit-type-${option.value}`}
                      onClick={() => {
                        setForm((prev) => ({ ...prev, benefitType: option.value }));
                        setFormError('');
                      }}
                      className={`inline-flex h-10 items-center justify-center rounded-full px-1 text-[12.5px] font-semibold transition sm:text-[13px] ${
                        active ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3) 혜택 내용 */}
            {form.benefitType === 'gift' ? (
              <label className={fieldLabel}>
                증정품명
                <input
                  type="text"
                  data-testid="gift-label-input"
                  value={form.giftLabel}
                  onChange={(event) => setForm((prev) => ({ ...prev, giftLabel: event.target.value }))}
                  placeholder="예: 수제 보타이, 실크 포켓치프"
                  className={inputCls}
                />
              </label>
            ) : (
              <div
                className={`grid gap-4 ${
                  form.benefitType === 'percent' ? 'sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2' : ''
                }`}
              >
                <label className={fieldLabel}>
                  {form.benefitType === 'amount' ? '할인 금액' : '할인율'}
                  <span className="relative mt-1.5 block">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      data-testid="discount-value-input"
                      value={form.discountValue}
                      onChange={(event) =>
                        setForm((prev) => ({ ...prev, discountValue: onlyDigits(event.target.value) }))
                      }
                      placeholder={form.benefitType === 'amount' ? '예: 30000' : '예: 10'}
                      className={`${inputBaseCls} pr-11 tabular-nums`}
                    />
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-ink/50">
                      {form.benefitType === 'amount' ? '원' : '%'}
                    </span>
                  </span>
                  {form.discountValue ? (
                    <span className="mt-1.5 block text-[11.5px] font-normal text-ink/45">
                      {form.benefitType === 'amount'
                        ? `${formatWon(Number(form.discountValue))} 할인`
                        : `${formatNumber(Number(form.discountValue))}% 할인`}
                    </span>
                  ) : null}
                </label>

                {form.benefitType === 'percent' ? (
                  <label className={fieldLabel}>
                    최대 할인 금액
                    <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                    <span className="relative mt-1.5 block">
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        data-testid="max-discount-input"
                        value={form.maxDiscount}
                        onChange={(event) =>
                          setForm((prev) => ({ ...prev, maxDiscount: onlyDigits(event.target.value) }))
                        }
                        placeholder="예: 50000"
                        className={`${inputBaseCls} pr-11 tabular-nums`}
                      />
                      <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-ink/50">
                        원
                      </span>
                    </span>
                  </label>
                ) : null}
              </div>
            )}

            {/* 4) 최소 이용 금액 */}
            <label className={fieldLabel}>
              최소 이용 금액
              <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
              <span className="relative mt-1.5 block">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  data-testid="min-spend-input"
                  value={form.minSpend}
                  onChange={(event) => setForm((prev) => ({ ...prev, minSpend: onlyDigits(event.target.value) }))}
                  placeholder="예: 1000000"
                  className={`${inputBaseCls} pr-11 tabular-nums`}
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[13.5px] font-semibold text-ink/50">
                  원
                </span>
              </span>
              {form.minSpend ? (
                <span className="mt-1.5 block text-[11.5px] font-normal text-ink/45">
                  {formatWon(Number(form.minSpend))} 이상 이용 시
                </span>
              ) : null}
            </label>

            {/* 5) 쿠폰 제목 */}
            <div>
              <div className="flex items-end justify-between gap-2">
                <label htmlFor="admin-title-input" className={fieldLabel}>
                  쿠폰 제목
                </label>
                <button
                  type="button"
                  data-testid="suggest-title-button"
                  onClick={handleSuggestTitle}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-brass/40 bg-brass-wash/60 px-3 text-[12px] font-semibold text-brass-ink transition hover:border-brass hover:bg-brass-wash active:scale-[0.98]"
                >
                  <IconInfo className="h-3.5 w-3.5" />
                  제목 자동 추천
                </button>
              </div>
              <input
                id="admin-title-input"
                type="text"
                data-testid="title-input"
                value={form.title}
                onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                placeholder="예: 맞춤정장 10% 할인"
                className={inputCls}
              />
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink/45">
                고객 화면의 쿠폰 카드에 가장 크게 보여요. 직접 입력해도 돼요.
              </p>
            </div>

            {/* 6) 다른 쿠폰과 중복 사용 가능 여부 — 기본 OFF(중복 사용 불가) */}
            <div>
              <span className={fieldLabel} id="admin-stacking-label">
                다른 쿠폰과 중복 사용
              </span>
              <div className="mt-1.5 flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-3.5 py-3">
                <div className="min-w-0">
                  <p
                    data-testid="allow-stacking-state"
                    className={`text-[13px] font-semibold ${form.allowStacking ? 'text-emerald-800' : 'text-ink/75'}`}
                  >
                    {form.allowStacking ? '중복 사용 가능' : '중복 사용 불가'}
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink/50">
                    {form.allowStacking
                      ? '같은 매장의 다른 쿠폰과 함께 사용할 수 있어요.'
                      : '기본값 — 같은 매장의 다른 쿠폰과 함께 사용할 수 없어요.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.allowStacking}
                  aria-labelledby="admin-stacking-label"
                  data-testid="allow-stacking-toggle"
                  onClick={() => setForm((prev) => ({ ...prev, allowStacking: !prev.allowStacking }))}
                  className="inline-flex shrink-0 items-center rounded-full px-1 py-1 transition disabled:opacity-50"
                >
                  <span
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition ${
                      form.allowStacking ? 'border-emerald-600 bg-emerald-600' : 'border-line-strong bg-ink/10'
                    }`}
                  >
                    <span
                      className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
                        form.allowStacking ? 'left-[22px]' : 'left-[3px]'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>

            {/* 7) 상세 조건 */}
            <label className={fieldLabel}>
              상세 조건
              <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
              <textarea
                data-testid="conditions-input"
                value={form.conditions}
                onChange={(event) => setForm((prev) => ({ ...prev, conditions: event.target.value }))}
                rows={3}
                placeholder="예: 중복 할인 불가, 사전 예약 필수"
                className={`${inputCls} resize-y`}
              />
            </label>

            {/* 8) 유효기간 고정 안내 */}
            <p className="flex items-start gap-1.5 rounded-2xl border border-line bg-ivory/50 px-3.5 py-3 text-[12px] leading-relaxed text-brass-ink">
              <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brass" />
              <span>
                유효기간 안내 — <strong className="font-semibold">{COUPON_VALIDITY_TEXT}</strong>
                <span className="block text-[11.5px] text-ink/50">
                  고객이 쿠폰을 받은 날부터 3개월, 마지막 날까지 사용할 수 있어요.
                </span>
              </span>
            </p>

            {formError ? (
              <p role="alert" data-testid="coupon-form-error" className="text-[12.5px] font-medium text-red-700">
                {formError}
              </p>
            ) : null}

            <div className="grid gap-2">
              <button type="submit" data-testid="coupon-submit-button" disabled={saving} className={primaryBtn}>
                {editingId ? (
                  <>
                    <IconCheck className="h-4 w-4" />
                    {saving ? '저장 중…' : '수정 저장'}
                  </>
                ) : (
                  <>
                    <IconTicket className="h-4 w-4" />
                    {saving ? '등록 중…' : '쿠폰 등록'}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* ── 등록된 쿠폰 목록 ── */}
        <section aria-label="등록된 쿠폰 목록" className="mt-6 min-w-0 lg:mt-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-bold tracking-tight text-[#3D1C02]">등록된 쿠폰</h2>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loadState === 'loading'}
              data-testid="coupon-list-refresh"
              className={smallGhostBtn}
              aria-label="쿠폰 목록 새로고침"
            >
              <IconRefresh className="h-3.5 w-3.5" />
              새로고침
            </button>
          </div>

          {loadState === 'loading' && coupons.length === 0 ? (
            <ul className="mt-3 space-y-3" aria-hidden="true">
              {[0, 1].map((index) => (
                <li key={index} className="rounded-3xl border border-line bg-paper p-5 shadow-card">
                  <span className="block h-3 w-24 animate-pulse rounded-full bg-brass-wash" />
                  <span className="mt-3 block h-4 w-3/4 animate-pulse rounded-full bg-brass-wash" />
                  <span className="mt-2 block h-3 w-1/2 animate-pulse rounded-full bg-brass-wash/70" />
                </li>
              ))}
            </ul>
          ) : coupons.length === 0 ? (
            <div
              data-testid="coupon-list-empty"
              className="mt-3 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
            >
              <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
                <IconTicket className="h-7 w-7" />
              </span>
              <p className="mt-3 text-[15.5px] font-semibold text-[#3D1C02]">아직 등록된 쿠폰이 없어요.</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
                왼쪽(모바일은 위쪽) 폼에서 첫 쿠폰을 등록해 보세요.
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-3">
              {coupons.map((coupon) => {
                const benefit = describeCouponBenefit(coupon);
                const active = coupon.is_active;
                const toggling = busyId === coupon.id;
                return (
                  <li key={coupon.id}>
                    <article
                      data-testid="admin-coupon-card"
                      data-active={active ? 'true' : 'false'}
                      className={`rounded-3xl border p-4 shadow-card transition sm:p-5 ${
                        active ? 'border-[#D4A017]/45 bg-paper' : 'border-line bg-paper/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[12px] font-semibold text-brass-ink">{coupon.vendor_name}</p>
                          <p
                            className={`mt-1 break-words text-[15px] font-bold leading-snug ${
                              active ? 'text-ink' : 'text-ink/50'
                            }`}
                          >
                            {coupon.title}
                          </p>
                        </div>
                        <span
                          className={`inline-flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11.5px] font-bold ${
                            active ? 'bg-[#D4A017] text-white' : 'bg-ink/10 text-ink/50'
                          }`}
                        >
                          {active ? '활성' : '중지'}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <p className={`text-[13px] font-medium ${active ? 'text-[#7A4E00]' : 'text-ink/45'}`}>
                          {benefit.summary}
                        </p>
                        <CouponStackingBadge allowStacking={coupon.allow_stacking} testId="admin-coupon-stacking-badge" />
                      </div>

                      <dl className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-relaxed">
                        <dt className="text-ink/45">최소 이용 금액</dt>
                        <dd className="text-ink/75">
                          {typeof coupon.min_spend === 'number' && coupon.min_spend > 0
                            ? `${formatWon(coupon.min_spend)} 이상`
                            : '제한 없음'}
                        </dd>
                        {coupon.benefit_type === 'percent' ? (
                          <>
                            <dt className="text-ink/45">최대 할인</dt>
                            <dd className="text-ink/75">
                              {typeof coupon.max_discount === 'number' && coupon.max_discount > 0
                                ? `최대 ${formatWon(coupon.max_discount)}`
                                : '제한 없음'}
                            </dd>
                          </>
                        ) : null}
                        {coupon.conditions ? (
                          <>
                            <dt className="text-ink/45">조건</dt>
                            <dd className="min-w-0 break-words text-ink/75">{coupon.conditions}</dd>
                          </>
                        ) : null}
                        <dt className="text-ink/45">유효기간</dt>
                        <dd className="text-ink/75">{COUPON_VALIDITY_TEXT}</dd>
                      </dl>

                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={active}
                          aria-label={`${coupon.vendor_name} 쿠폰 ${active ? '활성' : '중지'} 상태 바꾸기`}
                          data-testid="coupon-toggle"
                          disabled={toggling}
                          onClick={() => void handleToggle(coupon)}
                          className="inline-flex items-center gap-2 rounded-full px-1 py-1 text-[12.5px] font-semibold text-ink/75 transition hover:text-ink disabled:opacity-50"
                        >
                          <span
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition ${
                              active ? 'border-[#D4A017] bg-[#D4A017]' : 'border-line-strong bg-ink/10'
                            }`}
                          >
                            <span
                              className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
                                active ? 'left-[22px]' : 'left-[3px]'
                              }`}
                            />
                          </span>
                          {active ? '활성' : '중지'}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="coupon-edit"
                            onClick={() => startEdit(coupon)}
                            className={smallGhostBtn}
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            data-testid="coupon-delete"
                            onClick={() => setPendingDelete(coupon)}
                            className="inline-flex h-9 items-center justify-center rounded-full border border-red-200 bg-white px-3.5 text-[12.5px] font-semibold text-red-700 transition hover:border-red-300 hover:bg-red-50 active:scale-[0.98]"
                          >
                            삭제
                          </button>
                        </div>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* 삭제 확인 다이얼로그 */}
      {pendingDelete ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/25 px-5 backdrop-blur-[2px]"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !deleting) setPendingDelete(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-delete-title"
            aria-describedby="admin-delete-desc"
            data-testid="delete-confirm-dialog"
            className="animate-fade-in w-full max-w-[340px] rounded-3xl border border-line bg-paper p-6 text-center shadow-lift"
          >
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
              <IconTicket className="h-6 w-6" />
            </span>
            <h2 id="admin-delete-title" className="mt-3 font-serif text-[18px] font-bold leading-tight tracking-tight text-ink">
              이 쿠폰을 삭제할까요?
            </h2>
            <p id="admin-delete-desc" className="mt-2 text-[13px] leading-relaxed text-ink/65">
              삭제하면 되돌릴 수 없어요. 잠시 숨기려면 &lsquo;중지&rsquo;를 사용해 주세요.
            </p>
            <p className="mt-2 break-words text-[12px] font-medium text-brass-ink">
              {pendingDelete.vendor_name} · {pendingDelete.title}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                ref={cancelDeleteRef}
                type="button"
                data-testid="delete-confirm-cancel"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="inline-flex h-11 items-center justify-center rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                data-testid="delete-confirm-button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex h-11 items-center justify-center rounded-full bg-red-700 px-4 text-[13.5px] font-semibold text-white transition hover:bg-red-800 active:scale-[0.98] disabled:opacity-60"
              >
                {deleting ? '삭제 중…' : '삭제'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 토스트 */}
      {toast ? (
        <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4">
          <p
            data-testid="admin-toast"
            className="animate-fade-in rounded-full bg-ink px-4 py-2.5 text-[12.5px] font-medium text-ivory shadow-lift"
          >
            {toast}
          </p>
        </div>
      ) : null}
    </div>
  );
}
