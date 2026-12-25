'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminVendorSearchInput, { type AdminVendorOption } from '@/components/AdminVendorSearchInput';
import {
  IconCheck,
  IconClose,
  IconInfo,
  IconPlus,
  IconRefresh,
  IconSparkle,
} from '@/components/icons';
import { CATEGORY_BY_ID, ENABLED_CATEGORIES } from '@/config/categories';
import type { CategoryId, Vendor } from '@/lib/types';
import {
  createVendorChange,
  deleteVendorChange,
  fetchVendorChanges,
  notifyVendorChangesUpdated,
  updateVendorChange,
  type VendorChangeInput,
  type VendorChangeRow,
} from '@/lib/vendorChanges';

/* ───────────────────────── 폼 상태 ───────────────────────── */

interface EditForm {
  name: string;
  phone: string;
  address: string;
  hours: string;
  instagramUrl: string;
  homepageUrl: string;
  aiSummary: string;
}

interface AddForm extends EditForm {
  category: CategoryId;
  sido: string;
  sigungu: string;
  lat: string;
  lng: string;
}

const EMPTY_EDIT: EditForm = {
  name: '',
  phone: '',
  address: '',
  hours: '',
  instagramUrl: '',
  homepageUrl: '',
  aiSummary: '',
};

const EMPTY_ADD: AddForm = {
  category: 'suit',
  name: '',
  sido: '',
  sigungu: '',
  address: '',
  phone: '',
  hours: '',
  instagramUrl: '',
  homepageUrl: '',
  aiSummary: '',
  lat: '',
  lng: '',
};

const ADD_CATEGORIES = ENABLED_CATEGORIES;

const inputBaseCls =
  'w-full rounded-2xl border border-line-strong bg-white px-4 py-3 text-[16px] leading-relaxed text-ink placeholder:text-ink/35 transition focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25 sm:text-[14.5px]';
const inputCls = `mt-1.5 ${inputBaseCls}`;
const fieldLabel = 'block text-[13px] font-semibold text-ink/80';
const primaryBtn =
  'inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50';
const smallGhostBtn =
  'inline-flex h-9 items-center justify-center gap-1 rounded-full border border-line-strong bg-white px-3.5 text-[12.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink active:scale-[0.98] disabled:opacity-50';
const dangerOutlineBtn =
  'inline-flex h-12 items-center justify-center gap-1.5 rounded-full border border-red-200 bg-white px-5 text-[14px] font-semibold text-red-700 transition hover:border-red-300 hover:bg-red-50 active:scale-[0.99] disabled:opacity-50';

const ACTION_LABEL: Record<VendorChangeRow['action'], string> = {
  add: '신규 추가',
  update: '정보 수정',
  hide: '숨김',
};

const ACTION_BADGE_CLASS: Record<VendorChangeRow['action'], string> = {
  add: 'bg-[#D4A017] text-white',
  update: 'bg-brass-wash text-brass-ink',
  hide: 'bg-ink/10 text-ink/60',
};

function fillEditFormFromVendor(vendor: Vendor): EditForm {
  return {
    name: vendor.name ?? '',
    phone: vendor.phone ?? '',
    address: vendor.address ?? '',
    hours: vendor.hoursNote ?? '',
    instagramUrl: vendor.instagramUrl ?? '',
    homepageUrl: vendor.homepageUrl ?? '',
    aiSummary: vendor.aiSummary?.summary ?? '',
  };
}

function fillEditFormFromRow(row: VendorChangeRow): EditForm {
  return {
    name: row.name ?? '',
    phone: row.phone ?? '',
    address: row.address ?? '',
    hours: row.hours ?? '',
    instagramUrl: row.instagram_url ?? '',
    homepageUrl: row.homepage_url ?? '',
    aiSummary: row.ai_summary ?? '',
  };
}

function fillAddFormFromRow(row: VendorChangeRow): AddForm {
  return {
    category: (CATEGORY_BY_ID[(row.category ?? 'suit') as CategoryId] ? row.category : 'suit') as CategoryId,
    name: row.name ?? '',
    sido: row.sido ?? '',
    sigungu: row.sigungu ?? '',
    address: row.address ?? '',
    phone: row.phone ?? '',
    hours: row.hours ?? '',
    instagramUrl: row.instagram_url ?? '',
    homepageUrl: row.homepage_url ?? '',
    aiSummary: row.ai_summary ?? '',
    lat: row.lat != null ? String(row.lat) : '',
    lng: row.lng != null ? String(row.lng) : '',
  };
}

/** 신규 매장 ID — custom- + 무작위 hex 8자리 */
function randomVendorId(): string {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 4; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `custom-${Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')}`;
}

function parseCoord(value: string): number | null | 'invalid' {
  const trimmed = value.trim().replace(/,/g, '.');
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return 'invalid';
  return n;
}

/** 카테고리 라벨 → CategoryId (AdminVendorOption.category 는 라벨 문자열) */
const CATEGORY_ID_BY_LABEL: Record<string, CategoryId> = Object.fromEntries(
  Object.values(CATEGORY_BY_ID).map((category) => [category.label, category.id]),
);

function emptyFilterFields(): Pick<
  VendorChangeInput,
  'phone' | 'address' | 'hours' | 'instagram_url' | 'homepage_url' | 'ai_summary' | 'lat' | 'lng' | 'sido' | 'sigungu'
> {
  return {
    phone: null,
    address: null,
    hours: null,
    instagram_url: null,
    homepage_url: null,
    ai_summary: null,
    lat: null,
    lng: null,
    sido: null,
    sigungu: null,
  };
}

interface AdminVendorsPanelProps {
  vendors: AdminVendorOption[];
  email: string;
}

/**
 * /admin → '업체 관리' 탭.
 * Supabase public.vendor_changes 오버레이(기존 정적 JSON 은 건드리지 않음)를 관리합니다.
 *  1) 기존 매장 검색 → 정보 수정 저장 또는 숨김(삭제) 처리 · 숨김 해제
 *  2) 신규 매장 등록 (custom-xxxxxxxx)
 *  3) 변경 내역 리스트 → 수정 / 원래대로 되돌리기(삭제)
 */
export default function AdminVendorsPanel({ vendors, email }: AdminVendorsPanelProps) {
  const [changes, setChanges] = useState<VendorChangeRow[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tableMissing, setTableMissing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const [mode, setMode] = useState<'edit' | 'add'>('edit');

  /* 기존 매장 수정 */
  const [editVendor, setEditVendor] = useState<AdminVendorOption | null>(null);
  const [editQuery, setEditQuery] = useState('');
  const [editForm, setEditForm] = useState<EditForm>(EMPTY_EDIT);
  const [editCategoryId, setEditCategoryId] = useState<CategoryId | null>(null);
  const [editRowId, setEditRowId] = useState<string | null>(null);
  const [editRowAction, setEditRowAction] = useState<VendorChangeRow['action'] | null>(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [hiding, setHiding] = useState(false);

  /* 신규 매장 등록 */
  const [addForm, setAddForm] = useState<AddForm>(EMPTY_ADD);
  const [addRowId, setAddRowId] = useState<string | null>(null);
  const [addError, setAddError] = useState('');
  const [savingAdd, setSavingAdd] = useState(false);

  /* 되돌리기 확인 다이얼로그 */
  const [pendingRevert, setPendingRevert] = useState<VendorChangeRow | null>(null);
  const [reverting, setReverting] = useState(false);
  const cancelRevertRef = useRef<HTMLButtonElement>(null);

  const editFormRef = useRef<HTMLFormElement>(null);
  const addFormRef = useRef<HTMLFormElement>(null);

  const scrollTo = (element: HTMLElement | null) => {
    if (!element || typeof window === 'undefined') return;
    if (window.matchMedia('(max-width: 1023px)').matches) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const load = useCallback(async () => {
    setLoadState('loading');
    const result = await fetchVendorChanges();
    setTableMissing(result.tableMissing);
    setLoadError(result.error);
    if (result.error) {
      if (result.tableMissing) setChanges([]);
      setLoadState('error');
      return;
    }
    setChanges(result.changes);
    setLoadState('ready');
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* 되돌리기 확인 다이얼로그: 첫 포커스(취소) · Escape 닫기 · 배경 스크롤 잠금 */
  useEffect(() => {
    if (!pendingRevert) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    cancelRevertRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !reverting) setPendingRevert(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingRevert, reverting]);

  const sortedChanges = useMemo(() => [...changes].reverse(), [changes]);

  const upsertChangeInState = (row: VendorChangeRow) => {
    setChanges((list) => {
      const exists = list.some((item) => item.id === row.id);
      return exists ? list.map((item) => (item.id === row.id ? row : item)) : [...list, row];
    });
  };

  /* ── 기존 매장 선택 → 현재 정보 불러오기 ── */
  const selectExistingVendor = async (vendor: AdminVendorOption) => {
    setMode('edit');
    setEditVendor(vendor);
    setEditQuery(vendor.name);
    setEditError('');
    setEditCategoryId(CATEGORY_ID_BY_LABEL[vendor.category] ?? null);
    scrollTo(editFormRef.current);

    const row = changes.find((item) => item.vendor_id === vendor.id) ?? null;
    setEditRowId(row ? row.id : null);
    setEditRowAction(row ? row.action : null);

    if (row && row.action === 'update') {
      setEditForm(fillEditFormFromRow(row));
      setEditLoading(false);
      return;
    }

    // 숨김 행이거나 변경 내역이 없으면 정적 매장 정보를 불러와 폼을 채웁니다
    setEditLoading(true);
    try {
      const response = await fetch(`/api/vendors/${encodeURIComponent(vendor.id)}`, { cache: 'no-store' });
      const data = (await response.json()) as { vendor?: Vendor | null };
      if (data.vendor) {
        setEditForm(fillEditFormFromVendor(data.vendor));
        setEditCategoryId(data.vendor.category);
      } else {
        setEditForm({ ...EMPTY_EDIT, name: vendor.name, address: vendor.address });
      }
    } catch {
      setEditForm({ ...EMPTY_EDIT, name: vendor.name, address: vendor.address });
      setEditError('매장 정보를 불러오지 못했어요. 필요한 칸을 직접 채워 저장해 주세요.');
    } finally {
      setEditLoading(false);
    }
  };

  const resetEdit = () => {
    setEditVendor(null);
    setEditQuery('');
    setEditForm(EMPTY_EDIT);
    setEditRowId(null);
    setEditRowAction(null);
    setEditCategoryId(null);
    setEditError('');
  };

  /* ── 기존 매장 수정 저장 ── */
  const handleSaveEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingEdit || !editVendor) return;
    if (!editForm.name.trim()) {
      setEditError('매장명을 적어 주세요.');
      return;
    }
    setEditError('');
    setSavingEdit(true);
    const input: VendorChangeInput = {
      vendor_id: editVendor.id,
      action: 'update',
      category: editCategoryId,
      name: editForm.name.trim(),
      phone: editForm.phone.trim(),
      address: editForm.address.trim(),
      hours: editForm.hours.trim(),
      instagram_url: editForm.instagramUrl.trim(),
      homepage_url: editForm.homepageUrl.trim(),
      ai_summary: editForm.aiSummary.trim(),
      lat: null,
      lng: null,
      sido: null,
      sigungu: null,
    };
    const result = editRowId
      ? await updateVendorChange(editRowId, input)
      : await createVendorChange(input);
    setSavingEdit(false);
    if (result.error || !result.change) {
      if (result.tableMissing) setTableMissing(true);
      setEditError(result.error ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    upsertChangeInState(result.change);
    setEditRowId(result.change.id);
    setEditRowAction(result.change.action);
    notifyVendorChangesUpdated();
    setToast('매장 정보를 수정했어요. 지도·목록·상세에 바로 반영돼요.');
  };

  /* ── 기존 매장 숨김(삭제) 처리 ── */
  const handleHide = async () => {
    if (hiding || !editVendor) return;
    setEditError('');
    setHiding(true);
    const input: VendorChangeInput = {
      vendor_id: editVendor.id,
      action: 'hide',
      category: editCategoryId,
      name: editForm.name.trim() || editVendor.name,
      ...emptyFilterFields(),
    };
    const result = editRowId ? await updateVendorChange(editRowId, input) : await createVendorChange(input);
    setHiding(false);
    if (result.error || !result.change) {
      if (result.tableMissing) setTableMissing(true);
      setEditError(result.error ?? '숨김 처리하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    upsertChangeInState(result.change);
    setEditRowId(result.change.id);
    setEditRowAction('hide');
    notifyVendorChangesUpdated();
    setToast('숨김 처리했어요. 지도·목록·검색·상세에서 바로 숨겨집니다.');
  };

  /* ── 숨김 해제 (숨김 행 삭제 → 원래 정적 정보로 복귀) ── */
  const handleUnhide = async () => {
    if (hiding || !editRowId) return;
    setEditError('');
    setHiding(true);
    const rowId = editRowId;
    const result = await deleteVendorChange(rowId);
    setHiding(false);
    if (result.error) {
      if (result.tableMissing) setTableMissing(true);
      setEditError(result.error);
      return;
    }
    setChanges((list) => list.filter((item) => item.id !== rowId));
    setEditRowId(null);
    setEditRowAction(null);
    notifyVendorChangesUpdated();
    setToast('숨김을 해제했어요. 다시 지도·목록에 보여요.');
  };

  /* ── 신규 매장 등록 / 수정 저장 ── */
  const handleSaveAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingAdd) return;
    if (!addForm.name.trim()) {
      setAddError('매장명을 적어 주세요.');
      return;
    }
    if (!addForm.sido.trim()) {
      setAddError('시/도를 적어 주세요. (예: 서울특별시)');
      return;
    }
    const lat = parseCoord(addForm.lat);
    const lng = parseCoord(addForm.lng);
    if (lat === 'invalid' || lng === 'invalid') {
      setAddError('위도·경도는 숫자로 적어 주세요. (예: 37.4979 / 127.0276)');
      return;
    }
    if ((lat === null) !== (lng === null)) {
      setAddError('지도 핀을 표시하려면 위도와 경도를 함께 적어 주세요.');
      return;
    }
    setAddError('');
    setSavingAdd(true);

    const existingRow = addRowId ? changes.find((item) => item.id === addRowId) : null;
    const vendorId = existingRow?.vendor_id ?? randomVendorId();
    const input: VendorChangeInput = {
      vendor_id: vendorId,
      action: 'add',
      category: addForm.category,
      name: addForm.name.trim(),
      phone: addForm.phone.trim(),
      address: addForm.address.trim(),
      hours: addForm.hours.trim(),
      instagram_url: addForm.instagramUrl.trim(),
      homepage_url: addForm.homepageUrl.trim(),
      ai_summary: addForm.aiSummary.trim(),
      lat,
      lng,
      sido: addForm.sido.trim(),
      sigungu: addForm.sigungu.trim(),
    };
    const result = addRowId ? await updateVendorChange(addRowId, input) : await createVendorChange(input);
    setSavingAdd(false);
    if (result.error || !result.change) {
      if (result.tableMissing) setTableMissing(true);
      setAddError(result.error ?? '저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      return;
    }
    upsertChangeInState(result.change);
    notifyVendorChangesUpdated();
    setToast(addRowId ? '매장 정보를 수정했어요.' : '새 매장을 등록했어요. 지도·목록·검색에 바로 반영돼요.');
    setAddForm(EMPTY_ADD);
    setAddRowId(null);
  };

  const resetAdd = () => {
    setAddForm(EMPTY_ADD);
    setAddRowId(null);
    setAddError('');
  };

  /* ── 변경 내역: 수정 ── */
  const startEditRow = (row: VendorChangeRow) => {
    if (row.action === 'add') {
      setMode('add');
      setAddForm(fillAddFormFromRow(row));
      setAddRowId(row.id);
      setAddError('');
      scrollTo(addFormRef.current);
      return;
    }
    setMode('edit');
    const option = vendors.find((item) => item.id === row.vendor_id) ?? {
      id: row.vendor_id,
      name: row.name ?? row.vendor_id,
      region: [row.sido, row.sigungu].filter(Boolean).join(' '),
      address: row.address ?? '',
      category: row.category ? (CATEGORY_BY_ID[row.category as CategoryId]?.label ?? '') : '',
    };
    setEditVendor(option);
    setEditQuery(option.name);
    setEditRowId(row.id);
    setEditRowAction(row.action);
    setEditError('');
    setEditCategoryId((row.category as CategoryId) ?? CATEGORY_ID_BY_LABEL[option.category] ?? null);
    if (row.action === 'update') {
      setEditForm(fillEditFormFromRow(row));
      setEditLoading(false);
    } else {
      // 숨김 행 — 정적 매장 정보를 불러와 폼에 채워 둡니다 (저장하면 수정으로 바뀌며 다시 보이게 됨)
      setEditForm({ ...EMPTY_EDIT, name: row.name ?? option.name });
      setEditLoading(true);
      fetch(`/api/vendors/${encodeURIComponent(row.vendor_id)}`, { cache: 'no-store' })
        .then((response) => response.json() as Promise<{ vendor?: Vendor | null }>)
        .then((data) => {
          if (data.vendor) {
            setEditForm(fillEditFormFromVendor(data.vendor));
            setEditCategoryId(data.vendor.category);
          }
        })
        .catch(() => undefined)
        .finally(() => setEditLoading(false));
    }
    scrollTo(editFormRef.current);
  };

  /* ── 변경 내역: 되돌리기(행 삭제) 확정 ── */
  const handleConfirmRevert = async () => {
    if (!pendingRevert || reverting) return;
    setReverting(true);
    const target = pendingRevert;
    const result = await deleteVendorChange(target.id);
    setReverting(false);
    setPendingRevert(null);
    if (result.error) {
      if (result.tableMissing) setTableMissing(true);
      setToast(result.error);
      return;
    }
    setChanges((list) => list.filter((item) => item.id !== target.id));
    if (editRowId === target.id) {
      setEditRowId(null);
      setEditRowAction(null);
    }
    if (addRowId === target.id) resetAdd();
    notifyVendorChangesUpdated();
    setToast(
      target.action === 'add'
        ? '등록한 매장을 되돌렸어요. 사이트에서 빠졌어요.'
        : target.action === 'hide'
          ? '숨김을 해제했어요. 다시 지도·목록에 보여요.'
          : '원래 매장 정보로 되돌렸어요.',
    );
  };

  const changeCount = changes.length;
  const addCount = changes.filter((item) => item.action === 'add').length;
  const hideCount = changes.filter((item) => item.action === 'hide').length;

  /* ── 테이블이 아직 없을 때 ── */
  if (loadState !== 'loading' && tableMissing) {
    return (
      <section
        data-testid="vendor-changes-table-missing"
        className="rounded-[28px] border border-line bg-paper p-6 shadow-card sm:p-8"
        aria-label="업체 변경표 안내"
      >
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
          <IconInfo className="h-6 w-6" />
        </span>
        <h2 className="mt-3 text-[19px] font-bold leading-snug text-[#3D1C02]">Supabase SQL 실행 전이에요</h2>
        <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-ink/65">
          업체 정보를 저장할{' '}
          <code className="rounded bg-ivory px-1.5 py-0.5 text-[12.5px] font-semibold">public.vendor_changes</code> 테이블이
          아직 없어요. 아래 순서로 한 번만 실행해 주시면 이 화면에서 바로 업체를 추가·수정·숨김할 수 있어요.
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
    <div data-testid="admin-vendors-panel">
      {/* 상단 요약 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-ink/55">
          업체 정보를 고치거나 숨기고, 새 매장을 등록해요.{' '}
          <span className="font-semibold text-ink/70">{email}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="inline-flex h-7 items-center gap-1 rounded-full bg-brass-wash px-3 font-semibold text-brass-ink">
            변경 {changeCount}건
          </span>
          <span className="inline-flex h-7 items-center rounded-full border border-line bg-white/70 px-3 font-semibold text-ink/70">
            신규 {addCount} · 숨김 {hideCount}
          </span>
        </div>
      </div>

      {loadState === 'error' && loadError ? (
        <div
          role="alert"
          data-testid="admin-vendors-load-error"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
        >
          <span>변경 내역을 불러오지 못했어요. ({loadError})</span>
          <button type="button" onClick={() => void load()} className={smallGhostBtn}>
            <IconRefresh className="h-3.5 w-3.5" />
            다시 시도
          </button>
        </div>
      ) : null}

      {/* 모드: 기존 매장 수정·숨김 | 신규 매장 등록 */}
      <div
        role="tablist"
        aria-label="업체 관리 방식"
        className="mt-4 grid grid-cols-2 gap-1 rounded-full border border-line bg-white p-1 sm:max-w-[420px]"
      >
        {(
          [
            { id: 'edit', label: '기존 매장 수정·숨김' },
            { id: 'add', label: '신규 매장 등록' },
          ] as const
        ).map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`vendor-mode-${item.id}`}
              onClick={() => setMode(item.id)}
              className={`inline-flex h-10 items-center justify-center rounded-full px-2 text-[13px] font-semibold transition ${
                active ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 lg:grid lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:items-start lg:gap-6">
        {/* ── 왼쪽: 폼 ── */}
        <div className="min-w-0">
          {mode === 'edit' ? (
            <form
              ref={editFormRef}
              onSubmit={handleSaveEdit}
              noValidate
              data-testid="vendor-edit-form"
              className="scroll-mt-20 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6"
              aria-label="기존 매장 정보 수정"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-bold tracking-tight text-[#3D1C02]">기존 매장 수정 · 숨김</h2>
                {editVendor ? (
                  <button type="button" onClick={resetEdit} className={smallGhostBtn} data-testid="vendor-edit-reset">
                    <IconClose className="h-3.5 w-3.5" />
                    닫기
                  </button>
                ) : null}
              </div>

              <div className="mt-4">
                <AdminVendorSearchInput
                  vendors={vendors}
                  query={editQuery}
                  onQueryChange={(value) => {
                    setEditQuery(value);
                    if (editVendor && editVendor.name !== value) {
                      setEditVendor(null);
                      setEditRowId(null);
                      setEditRowAction(null);
                      setEditError('');
                    }
                  }}
                  onSelect={(vendor) => void selectExistingVendor(vendor)}
                  selectedId={editVendor?.id}
                  selectedName={editVendor?.name}
                  inputId="admin-edit-vendor-search"
                  testIdPrefix="edit-vendor"
                  hint={`전체 ${vendors.length.toLocaleString('ko-KR')}곳 중에서 매장명·지역으로 찾아 선택해 주세요.`}
                />
              </div>

              {!editVendor ? (
                <div className="mt-4 rounded-2xl border border-dashed border-line-strong bg-ivory/40 px-4 py-6 text-center text-[13px] leading-relaxed text-ink/55">
                  매장을 선택하면 지금 등록된 정보를 불러와요.
                  <br />
                  정보를 고쳐 저장하거나, 목록에서 숨길 수 있어요.
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  {/* 상태 배너 */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-ivory/50 px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-ink">{editVendor.name}</p>
                      <p className="mt-0.5 truncate text-[11.5px] text-ink/45">
                        ID {editVendor.id}
                        {editRowAction === 'hide'
                          ? ' · 숨김 처리됨'
                          : editRowAction === 'update'
                            ? ' · 수정된 정보'
                            : ' · 원본 정보'}
                      </p>
                    </div>
                    {editRowAction === 'hide' ? (
                      <button
                        type="button"
                        data-testid="vendor-unhide-button"
                        onClick={() => void handleUnhide()}
                        disabled={hiding}
                        className={smallGhostBtn}
                      >
                        숨김 해제
                      </button>
                    ) : null}
                  </div>

                  {editRowAction === 'hide' ? (
                    <p className="flex items-start gap-1.5 rounded-2xl border border-[#D4A017]/45 bg-[#FFF3D6] px-3.5 py-3 text-[12px] leading-relaxed text-[#7A4E00]">
                      <IconInfo className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      지금 숨김 상태라 지도·목록·검색·상세에서 보이지 않아요. &lsquo;숨김 해제&rsquo;를 누르면 원래 정보로
                      다시 보여요.
                    </p>
                  ) : null}

                  {editLoading ? (
                    <div className="space-y-3" aria-hidden="true">
                      {[0, 1, 2, 3].map((index) => (
                        <span key={index} className="block h-11 w-full animate-pulse rounded-2xl bg-brass-wash/60" />
                      ))}
                    </div>
                  ) : (
                    <>
                      <label className={fieldLabel}>
                        매장명
                        <input
                          type="text"
                          data-testid="vendor-edit-name"
                          value={editForm.name}
                          onChange={(event) => setEditForm((prev) => ({ ...prev, name: event.target.value }))}
                          className={inputCls}
                        />
                      </label>

                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                        <label className={fieldLabel}>
                          전화번호
                          <input
                            type="tel"
                            inputMode="tel"
                            data-testid="vendor-edit-phone"
                            value={editForm.phone}
                            onChange={(event) => setEditForm((prev) => ({ ...prev, phone: event.target.value }))}
                            placeholder="예: 02-549-9711"
                            className={inputCls}
                          />
                        </label>
                        <label className={fieldLabel}>
                          영업시간
                          <input
                            type="text"
                            data-testid="vendor-edit-hours"
                            value={editForm.hours}
                            onChange={(event) => setEditForm((prev) => ({ ...prev, hours: event.target.value }))}
                            placeholder="예: 화~일 11:00~20:00 (월 휴무)"
                            className={inputCls}
                          />
                        </label>
                      </div>

                      <label className={fieldLabel}>
                        주소
                        <input
                          type="text"
                          data-testid="vendor-edit-address"
                          value={editForm.address}
                          onChange={(event) => setEditForm((prev) => ({ ...prev, address: event.target.value }))}
                          placeholder="예: 서울특별시 강남구 논현로 123"
                          className={inputCls}
                        />
                      </label>

                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                        <label className={fieldLabel}>
                          인스타그램
                          <input
                            type="text"
                            inputMode="url"
                            data-testid="vendor-edit-instagram"
                            value={editForm.instagramUrl}
                            onChange={(event) => setEditForm((prev) => ({ ...prev, instagramUrl: event.target.value }))}
                            placeholder="https://www.instagram.com/..."
                            className={inputCls}
                          />
                        </label>
                        <label className={fieldLabel}>
                          홈페이지
                          <input
                            type="text"
                            inputMode="url"
                            data-testid="vendor-edit-homepage"
                            value={editForm.homepageUrl}
                            onChange={(event) => setEditForm((prev) => ({ ...prev, homepageUrl: event.target.value }))}
                            placeholder="https://..."
                            className={inputCls}
                          />
                        </label>
                      </div>

                      <label className={fieldLabel}>
                        &lsquo;AI가 분석한 매장&rsquo; 소개
                        <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                        <textarea
                          data-testid="vendor-edit-ai-summary"
                          value={editForm.aiSummary}
                          onChange={(event) => setEditForm((prev) => ({ ...prev, aiSummary: event.target.value }))}
                          rows={4}
                          placeholder="매장 안내 박스의 'AI가 분석한 매장' 소개로 보여요. 비우면 기본 소개로 보여요."
                          className={`${inputCls} resize-y`}
                        />
                      </label>
                    </>
                  )}

                  {editError ? (
                    <p role="alert" data-testid="vendor-edit-error" className="text-[12.5px] font-medium text-red-700">
                      {editError}
                    </p>
                  ) : null}

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <button
                      type="submit"
                      data-testid="vendor-edit-save"
                      disabled={savingEdit || editLoading || editRowAction === 'hide'}
                      className={primaryBtn}
                    >
                      <IconCheck className="h-4 w-4" />
                      {savingEdit ? '저장 중…' : '수정 저장'}
                    </button>
                    <button
                      type="button"
                      data-testid="vendor-hide-button"
                      disabled={hiding || editLoading || editRowAction === 'hide'}
                      onClick={() => void handleHide()}
                      className={dangerOutlineBtn}
                    >
                      <IconClose className="h-4 w-4" />
                      {hiding ? '처리 중…' : '숨김(삭제) 처리'}
                    </button>
                  </div>
                  {editRowAction === 'hide' ? (
                    <p className="text-[11.5px] leading-relaxed text-ink/45">
                      숨김을 풀려면 위 &lsquo;숨김 해제&rsquo;를 누르세요. 숨김 해제 후에 정보를 수정할 수 있어요.
                    </p>
                  ) : null}
                </div>
              )}
            </form>
          ) : (
            <form
              ref={addFormRef}
              onSubmit={handleSaveAdd}
              noValidate
              data-testid="vendor-add-form"
              className="scroll-mt-20 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6"
              aria-label="신규 매장 등록"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-bold tracking-tight text-[#3D1C02]">
                  {addRowId ? '등록한 매장 수정' : '신규 매장 등록'}
                </h2>
                {addRowId ? (
                  <button type="button" onClick={resetAdd} className={smallGhostBtn} data-testid="vendor-add-reset">
                    <IconClose className="h-3.5 w-3.5" />
                    수정 취소
                  </button>
                ) : null}
              </div>

              <div className="mt-4 space-y-4">
                <div>
                  <span className={fieldLabel} id="admin-add-category-label">
                    카테고리
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="admin-add-category-label"
                    className="mt-1.5 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-white p-1"
                  >
                    {ADD_CATEGORIES.map((category) => {
                      const active = addForm.category === category.id;
                      return (
                        <button
                          key={category.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`vendor-add-category-${category.id}`}
                          onClick={() => setAddForm((prev) => ({ ...prev, category: category.id }))}
                          className={`inline-flex h-10 items-center justify-center rounded-xl px-2 text-[12.5px] font-semibold transition ${
                            active ? 'bg-ink text-ivory' : 'text-ink/60 hover:text-ink'
                          }`}
                        >
                          {category.chipLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className={fieldLabel}>
                  매장명
                  <input
                    type="text"
                    data-testid="vendor-add-name"
                    value={addForm.name}
                    onChange={(event) => setAddForm((prev) => ({ ...prev, name: event.target.value }))}
                    placeholder="예: 제이케이 옴므"
                    className={inputCls}
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className={fieldLabel}>
                    시/도
                    <input
                      type="text"
                      data-testid="vendor-add-sido"
                      value={addForm.sido}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, sido: event.target.value }))}
                      placeholder="예: 서울특별시"
                      className={inputCls}
                    />
                  </label>
                  <label className={fieldLabel}>
                    시/군/구
                    <input
                      type="text"
                      data-testid="vendor-add-sigungu"
                      value={addForm.sigungu}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, sigungu: event.target.value }))}
                      placeholder="예: 강남구"
                      className={inputCls}
                    />
                  </label>
                </div>

                <label className={fieldLabel}>
                  주소
                  <input
                    type="text"
                    data-testid="vendor-add-address"
                    value={addForm.address}
                    onChange={(event) => setAddForm((prev) => ({ ...prev, address: event.target.value }))}
                    placeholder="예: 서울특별시 강남구 논현로 123"
                    className={inputCls}
                  />
                </label>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  <label className={fieldLabel}>
                    전화번호
                    <input
                      type="tel"
                      inputMode="tel"
                      data-testid="vendor-add-phone"
                      value={addForm.phone}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, phone: event.target.value }))}
                      placeholder="예: 02-549-9711"
                      className={inputCls}
                    />
                  </label>
                  <label className={fieldLabel}>
                    영업시간
                    <input
                      type="text"
                      data-testid="vendor-add-hours"
                      value={addForm.hours}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, hours: event.target.value }))}
                      placeholder="예: 화~일 11:00~20:00"
                      className={inputCls}
                    />
                  </label>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  <label className={fieldLabel}>
                    인스타그램
                    <input
                      type="text"
                      inputMode="url"
                      data-testid="vendor-add-instagram"
                      value={addForm.instagramUrl}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, instagramUrl: event.target.value }))}
                      placeholder="https://www.instagram.com/..."
                      className={inputCls}
                    />
                  </label>
                  <label className={fieldLabel}>
                    홈페이지
                    <input
                      type="text"
                      inputMode="url"
                      data-testid="vendor-add-homepage"
                      value={addForm.homepageUrl}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, homepageUrl: event.target.value }))}
                      placeholder="https://..."
                      className={inputCls}
                    />
                  </label>
                </div>

                <label className={fieldLabel}>
                  매장 소개
                  <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                  <textarea
                    data-testid="vendor-add-ai-summary"
                    value={addForm.aiSummary}
                    onChange={(event) => setAddForm((prev) => ({ ...prev, aiSummary: event.target.value }))}
                    rows={4}
                    placeholder="매장 안내 박스의 'AI가 분석한 매장' 소개로 보여요."
                    className={`${inputCls} resize-y`}
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className={fieldLabel}>
                    위도
                    <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      data-testid="vendor-add-lat"
                      value={addForm.lat}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, lat: event.target.value }))}
                      placeholder="예: 37.4979"
                      className={`${inputCls} tabular-nums`}
                    />
                  </label>
                  <label className={fieldLabel}>
                    경도
                    <span className="ml-1 text-[11.5px] font-normal text-ink/45">선택</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      data-testid="vendor-add-lng"
                      value={addForm.lng}
                      onChange={(event) => setAddForm((prev) => ({ ...prev, lng: event.target.value }))}
                      placeholder="예: 127.0276"
                      className={`${inputCls} tabular-nums`}
                    />
                  </label>
                </div>
                <p className="text-[11.5px] leading-relaxed text-ink/45">
                  위도·경도를 넣으면 지도 핀에도 보여요. 비워 두면 목록·검색·상세에는 보이고 지도 핀에서만 빠져요.
                </p>

                {addError ? (
                  <p role="alert" data-testid="vendor-add-error" className="text-[12.5px] font-medium text-red-700">
                    {addError}
                  </p>
                ) : null}

                <button type="submit" data-testid="vendor-add-save" disabled={savingAdd} className={`${primaryBtn} w-full`}>
                  {addRowId ? <IconCheck className="h-4 w-4" /> : <IconPlus className="h-4 w-4" />}
                  {savingAdd ? '저장 중…' : addRowId ? '수정 저장' : '매장 등록'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* ── 오른쪽: 변경 내역 ── */}
        <section aria-label="업체 변경 내역" className="mt-6 min-w-0 lg:mt-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[18px] font-bold tracking-tight text-[#3D1C02]">변경 내역</h2>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loadState === 'loading'}
              data-testid="vendor-change-refresh"
              className={smallGhostBtn}
              aria-label="변경 내역 새로고침"
            >
              <IconRefresh className="h-3.5 w-3.5" />
              새로고침
            </button>
          </div>

          {loadState === 'loading' && changes.length === 0 ? (
            <ul className="mt-3 space-y-3" aria-hidden="true">
              {[0, 1].map((index) => (
                <li key={index} className="rounded-3xl border border-line bg-paper p-5 shadow-card">
                  <span className="block h-3 w-24 animate-pulse rounded-full bg-brass-wash" />
                  <span className="mt-3 block h-4 w-3/4 animate-pulse rounded-full bg-brass-wash" />
                </li>
              ))}
            </ul>
          ) : sortedChanges.length === 0 ? (
            <div
              data-testid="vendor-change-empty"
              className="mt-3 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
            >
              <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
                <IconSparkle className="h-7 w-7" />
              </span>
              <p className="mt-3 text-[15.5px] font-semibold text-[#3D1C02]">아직 업체 변경 내역이 없어요.</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
                왼쪽(모바일은 위쪽)에서 매장 정보를 고치거나 새 매장을 등록해 보세요.
              </p>
            </div>
          ) : (
            <ul className="mt-3 space-y-3" data-testid="vendor-change-list">
              {sortedChanges.map((row) => (
                <li key={row.id}>
                  <article
                    data-testid="vendor-change-card"
                    data-action={row.action}
                    className="rounded-3xl border border-line bg-paper p-4 shadow-card sm:p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span
                          className={`inline-flex h-6 items-center rounded-full px-2.5 text-[11.5px] font-bold ${ACTION_BADGE_CLASS[row.action]}`}
                        >
                          {ACTION_LABEL[row.action]}
                        </span>
                        <p className="mt-1.5 break-words text-[15px] font-bold leading-snug text-ink">
                          {row.name || row.vendor_id}
                        </p>
                        <p className="mt-0.5 truncate text-[11.5px] text-ink/45">ID {row.vendor_id}</p>
                      </div>
                    </div>

                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] leading-relaxed">
                      {row.action === 'add' ? (
                        <>
                          <dt className="text-ink/45">카테고리</dt>
                          <dd className="text-ink/75">
                            {CATEGORY_BY_ID[(row.category ?? '') as CategoryId]?.chipLabel ?? row.category ?? '-'}
                          </dd>
                          <dt className="text-ink/45">지역</dt>
                          <dd className="text-ink/75">{[row.sido, row.sigungu].filter(Boolean).join(' ') || '-'}</dd>
                        </>
                      ) : null}
                      {row.action === 'update' ? (
                        <>
                          <dt className="text-ink/45">전화번호</dt>
                          <dd className="break-words text-ink/75">{row.phone || '-'}</dd>
                          <dt className="text-ink/45">주소</dt>
                          <dd className="min-w-0 break-words text-ink/75">{row.address || '-'}</dd>
                        </>
                      ) : null}
                      {row.action === 'hide' ? (
                        <>
                          <dt className="text-ink/45">상태</dt>
                          <dd className="text-ink/75">지도·목록·검색·상세에서 숨김</dd>
                        </>
                      ) : null}
                    </dl>

                    <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-line pt-3">
                      <button
                        type="button"
                        data-testid="vendor-change-edit"
                        onClick={() => startEditRow(row)}
                        className={smallGhostBtn}
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        data-testid="vendor-change-revert"
                        onClick={() => setPendingRevert(row)}
                        className="inline-flex h-9 items-center justify-center rounded-full border border-red-200 bg-white px-3.5 text-[12.5px] font-semibold text-red-700 transition hover:border-red-300 hover:bg-red-50 active:scale-[0.98]"
                      >
                        되돌리기
                      </button>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 되돌리기 확인 다이얼로그 */}
      {pendingRevert ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/25 px-5 backdrop-blur-[2px]"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget && !reverting) setPendingRevert(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-revert-title"
            aria-describedby="admin-revert-desc"
            data-testid="vendor-revert-dialog"
            className="animate-fade-in w-full max-w-[340px] rounded-3xl border border-line bg-paper p-6 text-center shadow-lift"
          >
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF3D6] text-[#7A4E00]">
              <IconRefresh className="h-6 w-6" />
            </span>
            <h2 id="admin-revert-title" className="mt-3 font-serif text-[18px] font-bold leading-tight tracking-tight text-ink">
              {pendingRevert.action === 'add'
                ? '등록한 매장을 되돌릴까요?'
                : pendingRevert.action === 'hide'
                  ? '숨김을 해제할까요?'
                  : '원래 정보로 되돌릴까요?'}
            </h2>
            <p id="admin-revert-desc" className="mt-2 text-[13px] leading-relaxed text-ink/65">
              {pendingRevert.action === 'add'
                ? '사이트에서 이 매장이 빠지고, 되돌릴 수 없어요.'
                : pendingRevert.action === 'hide'
                  ? '지도·목록·검색·상세에 다시 보여요.'
                  : '관리자 페이지에서 고친 내용이 지워지고 원래 정보로 보여요.'}
            </p>
            <p className="mt-2 break-words text-[12px] font-medium text-brass-ink">
              {ACTION_LABEL[pendingRevert.action]} · {pendingRevert.name || pendingRevert.vendor_id}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                ref={cancelRevertRef}
                type="button"
                data-testid="vendor-revert-cancel"
                disabled={reverting}
                onClick={() => setPendingRevert(null)}
                className="inline-flex h-11 items-center justify-center rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-medium text-ink transition hover:border-brass/50 hover:text-brass-ink disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                data-testid="vendor-revert-confirm"
                disabled={reverting}
                onClick={() => void handleConfirmRevert()}
                className="inline-flex h-11 items-center justify-center rounded-full bg-red-700 px-4 text-[13.5px] font-semibold text-white transition hover:bg-red-800 active:scale-[0.98] disabled:opacity-60"
              >
                {reverting ? '처리 중…' : '되돌리기'}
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
            className="animate-fade-in max-w-[92vw] rounded-full bg-ink px-4 py-2.5 text-center text-[12.5px] font-medium text-ivory shadow-lift"
          >
            {toast}
          </p>
        </div>
      ) : null}
    </div>
  );
}
