'use client';

import Link from 'next/link';
import { notFound } from 'next/navigation';
import { useMemo } from 'react';
import BackButton from '@/components/BackButton';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import VendorActions from '@/components/VendorActions';
import VendorSummaryBox from '@/components/VendorSummaryBox';
import { IconArrowUpRight, IconClock, IconMapPin, IconPhone } from '@/components/icons';
import { useVendorChanges } from '@/components/VendorChangesProvider';
import { CATEGORY_BY_ID } from '@/config/categories';
import { regionLabel, telHref, vendorPath } from '@/lib/format';
import type { Vendor } from '@/lib/types';

interface VendorDetailClientProps {
  vendorId: string;
  /** 정적 JSON(src/data)에 있는 매장 — 없으면 관리자 페이지에서 추가한 매장일 수 있습니다 */
  staticVendor: Vendor | null;
  /** 같은 지역 정적 이웃 매장 (서버에서 계산해 넘김) */
  staticNearby: Vendor[];
  /** 정적 카테고리 매장 수 */
  staticCategoryCount: number;
}

/**
 * 매장 상세(/vendor/[id]) 본문.
 * 정적 JSON 매장은 서버(SSR)에서 그대로 그리고, 관리자 페이지의 업체 오버레이(public.vendor_changes)를
 * 얹습니다 — 숨김 매장은 안내 문구, 수정된 정보는 덮어쓰기, 신규 매장(custom-…)은 오버레이에서 찾아 표시합니다.
 */
export default function VendorDetailClient({
  vendorId,
  staticVendor,
  staticNearby,
  staticCategoryCount,
}: VendorDetailClientProps) {
  const { loading, applyToVendor, additions } = useVendorChanges();

  const vendor = useMemo<Vendor | null>(() => {
    if (staticVendor) return applyToVendor(staticVendor);
    return additions.find((item) => item.id === vendorId) ?? null;
  }, [staticVendor, vendorId, additions, applyToVendor]);

  const nearby = useMemo<Vendor[]>(() => {
    if (!vendor) return [];
    const list: Vendor[] = [];
    for (const item of staticNearby) {
      const patched = applyToVendor(item);
      if (patched && patched.id !== vendor.id) list.push(patched);
    }
    for (const added of additions) {
      if (
        added.id !== vendor.id &&
        added.category === vendor.category &&
        added.sido === vendor.sido &&
        added.sigungu === vendor.sigungu
      ) {
        list.push(added);
      }
    }
    return list.slice(0, 4);
  }, [vendor, staticNearby, additions, applyToVendor]);

  // 정적 JSON 에 없는 id — 오버레이(업체 변경표)를 아직 못 읽었으면 잠깐 기다립니다.
  if (!vendor && !staticVendor && loading) {
    return (
      <div className="flex min-h-dvh flex-col bg-ivory">
        <SiteHeader />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
          <BackButton fallbackHref="/" />
          <div className="mt-6 rounded-[28px] border border-line bg-paper p-6 shadow-card sm:p-8" aria-hidden="true">
            <span className="block h-3 w-24 animate-pulse rounded-full bg-brass-wash" />
            <span className="mt-3 block h-7 w-2/3 animate-pulse rounded-full bg-brass-wash" />
            <span className="mt-4 block h-4 w-full animate-pulse rounded-full bg-brass-wash/70" />
            <span className="mt-2 block h-4 w-1/2 animate-pulse rounded-full bg-brass-wash/70" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // 정적 매장이 숨김 처리됐거나, 정적 JSON·오버레이 어디에도 없는 id
  if (!vendor) {
    if (staticVendor) {
      return (
        <div className="flex min-h-dvh flex-col bg-ivory">
          <SiteHeader />
          <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
            <BackButton fallbackHref="/" />
            <section
              data-testid="vendor-hidden-notice"
              className="mt-6 rounded-[28px] border border-line bg-paper p-6 text-center shadow-card sm:p-8"
            >
              <p className="text-[17px] font-semibold text-[#3D1C02]">이 매장은 지금 숨김 처리되어 있어요.</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-ink/55">
                잠시 후 다시 확인하시거나, 지도에서 다른 매장을 찾아보세요.
              </p>
              <Link
                href="/"
                className="mt-5 inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft active:scale-[0.98]"
              >
                지도로 돌아가기
              </Link>
            </section>
          </main>
          <Footer />
        </div>
      );
    }
    notFound();
  }

  const categoryLabel = CATEGORY_BY_ID[vendor.category]?.label ?? '맞춤정장';
  const tel = telHref(vendor.phone);
  const sharedLink = `/?v=${encodeURIComponent(vendor.id)}`;
  const categoryCount = staticCategoryCount + additions.filter((item) => item.category === vendor.category).length;

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 scroll-mt-20 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
        <BackButton fallbackHref="/" />
        <nav aria-label="위치" className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink/45">
          <span>{categoryLabel}</span>
          <span aria-hidden="true">/</span>
          <span className="text-ink/60">
            {vendor.sido} {vendor.sigungu}
          </span>
        </nav>

        <header className="mt-5">
          <p className="text-[12px] font-semibold tracking-wide text-brass-ink">{regionLabel(vendor)}</p>
          <h1 className="mt-1.5 font-serif text-[30px] font-semibold leading-[1.2] text-ink sm:text-[36px]">
            {vendor.name}
          </h1>
          <p className="mt-2 text-[13px] text-ink/50">
            {vendor.subCategory || categoryLabel}
            {vendor.group ? ` · ${vendor.group}` : ''}
          </p>
        </header>

        <section className="mt-6 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6" aria-label="매장 정보">
          <div className="space-y-3.5 text-[14px] leading-relaxed">
            <div className="flex items-start gap-3">
              <IconMapPin className="mt-0.5 h-[18px] w-[18px] shrink-0 text-brass" />
              <p className="text-ink/85">{vendor.address || '주소 정보 없음'}</p>
            </div>
            {tel && (
              <div className="flex items-center gap-3">
                <IconPhone className="h-[18px] w-[18px] shrink-0 text-brass" />
                <a href={tel} className="tabular-nums text-ink/85 transition hover:text-brass-ink">
                  {vendor.phone}
                </a>
              </div>
            )}
            {vendor.hoursNote ? (
              <div className="flex items-start gap-3">
                <IconClock className="mt-0.5 h-[18px] w-[18px] shrink-0 text-brass" />
                <p className="whitespace-pre-line text-ink/85">{vendor.hoursNote}</p>
              </div>
            ) : null}
          </div>

          <VendorSummaryBox vendor={vendor} className="mt-4" />

          <div className="mt-5 border-t border-line pt-5">
            <VendorActions vendor={vendor} />
          </div>
        </section>

        <p className="mt-4 px-1 text-[11.5px] leading-relaxed text-ink/40">
          매장 정보는 네이버지도 공개 정보를 기준으로 정리했으며, 실제 영업시간·가격·예약 가능 여부는 다를 수 있어요. 방문 전
          매장에 확인해 주세요.
        </p>

        {nearby.length > 0 && (
          <section className="mt-9" aria-label="같은 지역의 다른 매장">
            <h2 className="font-serif text-[20px] font-semibold text-ink">
              {vendor.sigungu}의 다른 {categoryLabel}
            </h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {nearby.map((item) => (
                <Link
                  key={item.id}
                  href={vendorPath(item.id)}
                  className="group rounded-2xl border border-line bg-white/70 p-4 transition hover:border-brass/50 hover:bg-white hover:shadow-card"
                >
                  <p className="text-[11.5px] font-medium text-brass-ink">{item.sigungu}</p>
                  <p className="mt-1 flex items-center justify-between gap-2 font-serif text-[16px] font-semibold text-ink">
                    <span className="line-clamp-1">{item.name}</span>
                    <IconArrowUpRight className="h-4 w-4 shrink-0 text-ink/25 transition group-hover:text-brass" />
                  </p>
                  <p className="mt-1 line-clamp-1 text-[12px] text-ink/50">{item.address}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="mt-9 rounded-[28px] bg-ink px-5 py-6 text-ivory sm:px-7">
          <h2 className="font-serif text-[21px] font-semibold leading-snug">지도에서 주변 매장까지 한눈에</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ivory/60">
            전국 {categoryLabel} {categoryCount}곳을 지도 핀으로 보고, 내 위치에서 가까운 순으로 찾아보세요.
          </p>
          <Link
            href={sharedLink}
            className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-full bg-ivory px-5 text-[13.5px] font-semibold text-ink transition hover:bg-brass-wash"
          >
            지도에서 이 매장 보기
            <IconArrowUpRight className="h-4 w-4" />
          </Link>
        </section>
      </main>
      <Footer />
    </div>
  );
}
