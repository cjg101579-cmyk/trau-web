import type { Metadata } from 'next';
import Link from 'next/link';
import BackButton from '@/components/BackButton';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import { IconArrowLeft, IconArrowUpRight } from '@/components/icons';

export const metadata: Metadata = {
  title: '안내',
  description: 'All That Planner · 올댓플래너 입점·제휴 문의와 매장 정보 수정·삭제 요청 안내입니다.',
  alternates: { canonical: '/about' },
};

export default function AboutPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 scroll-mt-20 px-4 pb-10 pt-5 sm:px-6 sm:pt-6">
        <BackButton fallbackHref="/" className="mb-4" />
        <p className="text-[12px] font-semibold tracking-wide text-brass-ink">All That Planner · 올댓플래너</p>
        <h1 className="mt-2 font-display text-[32px] font-semibold leading-[1.18] tracking-tight text-ink sm:text-[40px]">
          안내
        </h1>

        <section className="mt-6 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6" aria-label="입점·제휴 문의 및 정보 수정 요청">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <Link
              href="/contact"
              className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft"
            >
              입점·제휴 문의
              <IconArrowUpRight className="h-4 w-4" />
            </Link>
            <Link
              href="/contact?type=edit"
              className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-5 text-[13.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink"
            >
              정보 수정·삭제 요청
              <IconArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex h-11 items-center gap-1.5 rounded-full border border-line-strong bg-white px-5 text-[13.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink"
          >
            <IconArrowLeft className="h-4 w-4" />
            지도로 돌아가기
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
