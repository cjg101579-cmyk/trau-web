import type { Metadata } from 'next';
import BackButton from '@/components/BackButton';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import ContactForm from '@/components/ContactForm';
import { getContactEmail, WEB3FORMS_KEY } from '@/lib/env';

export const metadata: Metadata = {
  title: '입점·제휴 문의 · 정보 수정 요청',
  description:
    'All That Planner · 올댓플래너에 매장 입점을 문의하거나, 등록된 매장 정보의 수정·삭제를 요청하는 페이지입니다.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  const contactEmail = getContactEmail();

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 scroll-mt-20 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
        <BackButton fallbackHref="/" className="mb-4" />
        <p className="text-[12px] font-semibold tracking-wide text-brass-ink">All That Planner · 올댓플래너</p>
        <h1 className="mt-1.5 font-serif text-[28px] font-semibold leading-[1.2] tracking-tight text-ink sm:text-[34px]">
          입점·제휴 문의 · 정보 수정 요청
        </h1>
        <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-ink/60">
          새 매장 입점·제휴 문의와 등록된 매장 정보의 수정·삭제 요청을 이곳에서 받고 있어요. 아래 내용을 적어 보내 주시면 담당자가 확인 후 연락드립니다.
        </p>

        <div className="mt-5">
          <ContactForm contactEmail={contactEmail} web3formsKey={WEB3FORMS_KEY} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
