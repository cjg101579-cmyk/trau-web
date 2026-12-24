import Link from 'next/link';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import { IconArrowLeft } from '@/components/icons';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader activeLabel="페이지를 찾을 수 없어요" />
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-20 text-center">
        <p className="font-display text-[64px] font-semibold leading-none text-brass">404</p>
        <h1 className="mt-4 font-serif text-[24px] font-semibold text-ink">이 페이지를 찾을 수 없어요</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-ink/55">
          주소가 바뀌었거나 매장이 목록에서 빠졌을 수 있어요. 지도로 돌아가 다시 찾아보세요.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-brass-ink"
        >
          <IconArrowLeft className="h-4 w-4" />
          맞춤정장 지도로 돌아가기
        </Link>
      </main>
      <Footer />
    </div>
  );
}
