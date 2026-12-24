import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="mt-12 border-t border-line bg-paper/70">
      <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-3 px-4 py-7 text-[12px] leading-relaxed text-ink/50 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <p className="max-w-2xl">
          <span className="font-serif text-[16px] font-bold tracking-tight text-ink">All That Planner</span>
          <span className="mx-1.5 text-ink/30">·</span>
          올댓플래너 — 전국 맞춤정장·한복·웨딩촬영스튜디오 웨딩 지도. 매장 정보는 네이버지도 공개 정보를 기준으로 정리했으며, 실제 영업시간·가격 등은 매장에 확인해 주세요.
        </p>
        <div className="flex shrink-0 items-center gap-4">
          <Link href="/about" className="transition hover:text-brass-ink">
            안내
          </Link>
          <Link href="/contact" className="transition hover:text-brass-ink">
            입점·수정 문의
          </Link>
          <a href="https://map.naver.com" target="_blank" rel="noopener noreferrer" className="transition hover:text-brass-ink">
            네이버지도
          </a>
        </div>
      </div>
    </footer>
  );
}
