import type { Metadata } from 'next';
import BackButton from '@/components/BackButton';
import type { AdminVendorOption } from '@/components/AdminVendorSearchInput';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import ContactForm from '@/components/ContactForm';
import { CATEGORIES, CATEGORY_BY_ID } from '@/config/categories';
import { getContactEmail, WEB3FORMS_KEY } from '@/lib/env';
import { shortRegion } from '@/lib/summary';
import { getVendorsByCategory } from '@/lib/vendors';

export const metadata: Metadata = {
  description: '결혼 준비, 어디가 좋을지 어디가 좋은지',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  const contactEmail = getContactEmail();
  // 입점·제휴 문의 → '쿠폰 등록'에서 이미 등록된 매장만 고를 수 있도록 전체 매장 검색 목록을 넘깁니다 (발음 검색 포함)
  const vendors: AdminVendorOption[] = CATEGORIES.flatMap((category) =>
    getVendorsByCategory(category.id).map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      region: shortRegion(vendor),
      address: vendor.address,
      category: CATEGORY_BY_ID[vendor.category]?.label ?? '',
    })),
  );

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 scroll-mt-20 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
        <BackButton fallbackHref="/" className="mb-4" />
        <p className="max-w-xl text-[13.5px] leading-relaxed text-ink/60">
          새 매장 입점·제휴 문의, 등록된 매장 정보의 수정·삭제 요청, 일반 고객 문의를 이곳에서 받고 있어요.
          <br />
          아래에서 해당하는 문의를 골라 적어 보내 주시면 담당자가 확인 후 연락드립니다.
        </p>

        <div className="mt-5">
          <ContactForm contactEmail={contactEmail} web3formsKey={WEB3FORMS_KEY} vendors={vendors} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
