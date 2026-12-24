import type { Metadata } from 'next';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import ContactForm from '@/components/ContactForm';
import { getContactEmail } from '@/lib/env';

export const metadata: Metadata = {
  title: '입점 문의 · 정보 수정 요청',
  description:
    'All That Planner · 올댓플래너에 매장 입점을 문의하거나, 등록된 매장 정보의 수정·삭제를 요청하는 페이지입니다.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  const contactEmail = getContactEmail();

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-7 sm:px-6 sm:pt-8">
        <p className="text-[12px] font-semibold tracking-wide text-brass-ink">All That Planner · 올댓플래너</p>
        <h1 className="mt-1.5 font-serif text-[28px] font-semibold leading-[1.2] tracking-tight text-ink sm:text-[34px]">
          입점 문의 · 정보 수정 요청
        </h1>
        <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-ink/60">
          새 매장 입점 문의와 등록된 매장 정보의 수정·삭제 요청을 이곳에서 받고 있어요. 내용을 적어 주시면 깔끔한 요약으로 정리해 드리고, 이메일로
          보내거나 복사해서 전달할 수 있어요.
        </p>

        <div className="mt-5">
          <ContactForm contactEmail={contactEmail} />
        </div>

        <p className="mt-5 px-1 text-[11.5px] leading-relaxed text-ink/45">
          · 매장 정보는 네이버지도 공개 정보를 기준으로 정리하고 있으며, 실제 영업시간·가격 등은 매장에 확인해 주세요.
          <br />
          · 문의 내용은 서버에 저장되지 않으니, 작성 후 꼭 <b className="text-ink/65">이메일로 보내기</b> 또는{' '}
          <b className="text-ink/65">내용 복사하기</b>로 담당자에게 전달해 주세요.
        </p>
      </main>
      <Footer />
    </div>
  );
}
