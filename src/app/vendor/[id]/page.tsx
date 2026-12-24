import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import VendorActions from '@/components/VendorActions';
import { IconArrowLeft, IconArrowUpRight, IconClock, IconMapPin, IconPhone } from '@/components/icons';
import { CATEGORY_BY_ID } from '@/config/categories';
import { getSiteUrl } from '@/lib/env';
import { regionLabel, telHref, vendorPath } from '@/lib/format';
import { getVendorById, getVendorIds, getVendorsByCategory } from '@/lib/vendors';

export const dynamicParams = true;

export function generateStaticParams() {
  return getVendorIds().map((id) => ({ id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const vendor = getVendorById(id);
  if (!vendor) return { title: '매장을 찾을 수 없어요' };

  const categoryLabel = CATEGORY_BY_ID[vendor.category]?.label ?? '맞춤정장';
  const title = `${vendor.name} — ${vendor.sido} ${vendor.sigungu} ${categoryLabel}`;
  const summary = [vendor.address, vendor.phone ? `전화 ${vendor.phone}` : '', vendor.hoursNote].filter(Boolean).join(' · ');
  const description = `${vendor.name} · ${summary}. 네이버지도 기준 ${vendor.sido} ${vendor.sigungu} ${categoryLabel}${
    vendor.regionRank ? ` 지역 ${vendor.regionRank}위` : ''
  } 매장 정보와 지도 링크.`;
  const path = vendorPath(vendor.id);

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: `${vendor.name} · Trau`,
      description,
      url: path,
      type: 'website',
      images: [{ url: '/og/og-cover.png', width: 1200, height: 630, alt: `${vendor.name} · Trau` }],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${vendor.name} · Trau`,
      description,
      images: ['/og/og-cover.png'],
    },
  };
}

export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = getVendorById(id);
  if (!vendor) notFound();

  const categoryLabel = CATEGORY_BY_ID[vendor.category]?.label ?? '맞춤정장';
  const tel = telHref(vendor.phone);
  const categoryVendors = getVendorsByCategory(vendor.category);
  const nearby = categoryVendors
    .filter((item) => item.sido === vendor.sido && item.sigungu === vendor.sigungu && item.id !== vendor.id)
    .slice(0, 4);
  const canonical = `${getSiteUrl()}${vendorPath(vendor.id)}`;
  const sharedLink = `/?v=${encodeURIComponent(vendor.id)}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: vendor.name,
    description:
      vendor.selectionReason ||
      `${vendor.sido} ${vendor.sigungu} ${categoryLabel} 매장. 네이버지도 기준 지역 ${vendor.regionRank ?? '-'}위.`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: vendor.address,
      addressLocality: vendor.sigungu,
      addressRegion: vendor.sido,
      addressCountry: 'KR',
    },
    ...(vendor.phone ? { telephone: vendor.phone } : {}),
    ...(vendor.lat !== null && vendor.lng !== null
      ? { geo: { '@type': 'GeoCoordinates', latitude: vendor.lat, longitude: vendor.lng } }
      : {}),
    url: canonical,
    ...(vendor.naverMapUrl ? { hasMap: vendor.naverMapUrl, sameAs: [vendor.naverMapUrl] } : {}),
  };

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader activeLabel={`${categoryLabel} 지도`} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-6 sm:px-6">
        <nav aria-label="위치" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink/45">
          <Link href="/" className="inline-flex items-center gap-1.5 transition hover:text-brass-ink">
            <IconArrowLeft className="h-3.5 w-3.5" />
            지도로 돌아가기
          </Link>
          <span aria-hidden="true">/</span>
          <span>{categoryLabel}</span>
          <span aria-hidden="true">/</span>
          <span className="text-ink/60">{vendor.sido} {vendor.sigungu}</span>
        </nav>

        <header className="mt-5">
          <p className="text-[12px] font-semibold tracking-wide text-brass-ink">{regionLabel(vendor)}</p>
          <h1 className="mt-1.5 font-serif text-[30px] font-semibold leading-[1.2] text-ink sm:text-[36px]">{vendor.name}</h1>
          <p className="mt-2 text-[13px] text-ink/50">
            {vendor.subCategory || categoryLabel}
            {vendor.naverRank ? ` · 네이버지도 검색 노출 ${vendor.naverRank}위` : ''}
            {vendor.group ? ` · ${vendor.group}` : ''}
          </p>
        </header>

        <section className="mt-6 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6" aria-label="매장 정보">
          <div className="space-y-3.5 text-[14px] leading-relaxed">
            <div className="flex items-start gap-3">
              <IconMapPin className="mt-0.5 h-[18px] w-[18px] shrink-0 text-brass" />
              <p className="text-ink/85">{vendor.address}</p>
            </div>
            {tel && (
              <div className="flex items-center gap-3">
                <IconPhone className="h-[18px] w-[18px] shrink-0 text-brass" />
                <a href={tel} className="tabular-nums text-ink/85 transition hover:text-brass-ink">
                  {vendor.phone}
                </a>
              </div>
            )}
            {vendor.hoursNote && (
              <div className="flex items-start gap-3">
                <IconClock className="mt-0.5 h-[18px] w-[18px] shrink-0 text-brass" />
                <div>
                  <p className="text-ink/75">{vendor.hoursNote}</p>
                  <p className="mt-0.5 text-[11.5px] text-ink/40">네이버지도 영업 안내 표기 기준 · 방문 전 확인을 권해요</p>
                </div>
              </div>
            )}
          </div>

          <div className="mt-5 border-t border-line pt-5">
            <VendorActions vendor={vendor} />
          </div>
        </section>

        {vendor.selectionReason && (
          <section className="mt-4 rounded-[24px] bg-brass-wash/60 px-5 py-4" aria-label="선정 근거">
            <h2 className="text-[12px] font-semibold tracking-wide text-brass-ink">이 매장을 고른 이유</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/70">{vendor.selectionReason}</p>
          </section>
        )}

        {vendor.note && <p className="mt-3 px-1 text-[12px] leading-relaxed text-ink/45">참고 · {vendor.note}</p>}

        <p className="mt-4 px-1 text-[11.5px] leading-relaxed text-ink/40">
          매장 정보는 네이버지도 공개 정보를 기준으로 정리했으며, 실제 영업시간·가격·예약 가능 여부는 다를 수 있어요. 방문 전 매장에 확인해 주세요.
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
                  <p className="text-[11.5px] font-medium text-brass-ink">
                    {item.sigungu}
                    {item.regionRank ? ` ${item.regionRank}위` : ''}
                  </p>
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
            전국 맞춤정장 {categoryVendors.length}곳을 지도 핀으로 보고, 내 위치에서 가까운 순으로 찾아보세요.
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

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </div>
  );
}
