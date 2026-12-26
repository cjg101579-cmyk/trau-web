import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import VendorDetailClient from '@/components/VendorDetailClient';
import { CATEGORY_BY_ID } from '@/config/categories';
import { getSiteUrl } from '@/lib/env';
import { vendorPath } from '@/lib/format';
import type { Vendor } from '@/lib/types';
import { getVendorById, getVendorIds, getVendorsByCategory } from '@/lib/vendors';

export const dynamicParams = true;

export function generateStaticParams() {
  return getVendorIds().map((id) => ({ id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const vendor = getVendorById(id);
  if (!vendor) return {};

  // 링크 미리보기에는 어떤 매장 페이지를 공유해도 브랜드 이름과 브랜드 문구만 표시합니다.
  const description = '결혼 준비, 어디가 좋을지 어디가 좋은지';
  const path = vendorPath(vendor.id);
  const shareTitle = 'All That Planner · 올 댓 플래너';

  return {
    description,
    alternates: { canonical: path },
    openGraph: {
      title: shareTitle,
      siteName: shareTitle,
      description,
      url: path,
      type: 'website',
      images: [{ url: '/og/og-cover.png', width: 1200, height: 630, alt: shareTitle }],
    },
    twitter: {
      card: 'summary_large_image',
      title: shareTitle,
      description,
      images: ['/og/og-cover.png'],
    },
  };
}

/**
 * 매장 상세 페이지(/vendor/[id]).
 * - 정적 JSON 매장은 빌드 때 그대로 정적 생성합니다 (SEO·sitemap 유지).
 * - 관리자 페이지에서 추가한 매장(custom-…)만 정적 JSON 에 없으므로 notFound() 하지 않고
 *   VendorDetailClient 가 업체 오버레이(public.vendor_changes)에서 찾아 보여 줍니다.
 * - 목록에서 삭제됐거나 없는 매장 ID 는 서버에서 바로 404 로 응답합니다.
 *   (예전에는 클라이언트에서만 404 화면을 그려 HTTP 상태가 200 으로 남았습니다)
 * - 관리자 페이지에서 수정·숨김 처리한 내용도 VendorDetailClient 가 실시간으로 덮어씁니다.
 */
export default async function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vendor = getVendorById(id);

  // 관리자 페이지에서 추가한 신규 매장만 정적 JSON 에 없어도 상세를 엽니다(custom-xxxxxxxx).
  if (!vendor && !id.startsWith('custom-')) {
    notFound();
  }

  let staticNearby: Vendor[] = [];
  let staticCategoryCount = 0;
  let jsonLd: Record<string, unknown> | null = null;

  if (vendor) {
    const categoryLabel = CATEGORY_BY_ID[vendor.category]?.label ?? '맞춤정장';
    const categoryVendors = getVendorsByCategory(vendor.category);
    staticCategoryCount = categoryVendors.length;
    staticNearby = categoryVendors
      .filter((item) => item.sido === vendor.sido && item.sigungu === vendor.sigungu && item.id !== vendor.id)
      .slice(0, 4);
    const canonical = `${getSiteUrl()}${vendorPath(vendor.id)}`;

    jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'LocalBusiness',
      name: vendor.name,
      description: `${vendor.sido} ${vendor.sigungu} ${categoryLabel} 매장.`,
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
  }

  return (
    <>
      <VendorDetailClient
        vendorId={id}
        staticVendor={vendor ?? null}
        staticNearby={staticNearby}
        staticCategoryCount={staticCategoryCount}
      />
      {jsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      )}
    </>
  );
}
