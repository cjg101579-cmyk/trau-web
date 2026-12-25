import type { Metadata } from 'next';
import BackButton from '@/components/BackButton';
import Footer from '@/components/Footer';
import RecommendWizard, { type RecCategory, type RecVendor } from '@/components/RecommendWizard';
import SiteHeader from '@/components/SiteHeader';
import { ENABLED_CATEGORIES } from '@/config/categories';
import { VENDOR_COUPONS } from '@/config/coupons';
import { getVendorsByCategory } from '@/lib/vendors';

export const metadata: Metadata = {
  title: '0원 추천 마법사 — 어디부터 볼지 모르겠어요',
  description:
    '지역·카테고리·기준을 버튼으로 고르면 올댓플래너 실제 매장 DB에서 맞는 곳만 추천받는 무료 추천 마법사. 맞춤 정장/예복, 대여 · 한복 맞춤, 대여 · 촬영 스튜디오 · 헤어, 메이크업.',
  alternates: { canonical: '/recommend' },
};

export default function RecommendPage() {
  const couponVendorIds = new Set(VENDOR_COUPONS.map((coupon) => coupon.vendorId));

  const categories: RecCategory[] = ENABLED_CATEGORIES.map((category) => ({
    id: category.id,
    label: category.chipLabel,
    dot: category.chip.dot,
  }));

  const vendors: RecVendor[] = ENABLED_CATEGORIES.flatMap((category) =>
    getVendorsByCategory(category.id).map((vendor) => ({
      id: vendor.id,
      category: vendor.category,
      name: vendor.name,
      address: vendor.address,
      phone: vendor.phone,
      sido: vendor.sido,
      sigungu: vendor.sigungu,
      lat: vendor.lat,
      lng: vendor.lng,
      hasInstagram: !!vendor.instagramUrl,
      hasCoupon: couponVendorIds.has(vendor.id),
    })),
  );

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 scroll-mt-20 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
        <BackButton fallbackHref="/" className="mb-4" />
        <RecommendWizard categories={categories} vendors={vendors} />
      </main>
      <Footer />
    </div>
  );
}
