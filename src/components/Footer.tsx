import Link from 'next/link';

const FOOTER_LINKS = [
  { href: '/contact?tab=partner', label: '입점·제휴 문의' },
  { href: '/contact?tab=general', label: '고객센터' },
] as const;

/**
 * 전 페이지 공통 초미니멀 푸터.
 * 모바일에서는 링크 줄·저작권 줄 2줄, PC(sm 이상)에서는 한 줄로 글자만 얌전하게 보여 줍니다.
 */
function FooterContent({ className = '' }: { className?: string }) {
  return (
    <div
      className={`mx-auto flex w-full max-w-[1520px] flex-col items-center gap-x-4 gap-y-1.5 text-[12px] leading-relaxed text-ink/55 sm:flex-row sm:justify-center ${className}`}
    >
      <nav
        aria-label="사이트 안내 링크"
        className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 text-[13px] font-medium text-ink/75 sm:text-[13.5px]"
      >
        {FOOTER_LINKS.map((item, index) => (
          <span key={item.href} className="inline-flex items-center">
            {index > 0 && (
              <span aria-hidden="true" className="mx-2 text-ink/30">
                ·
              </span>
            )}
            <Link href={item.href} className="whitespace-nowrap transition hover:text-brass-ink">
              {item.label}
            </Link>
          </span>
        ))}
      </nav>
      <span aria-hidden="true" className="hidden h-3 w-px bg-line-strong sm:block" />
      <p className="text-center text-xs text-ink/55">© 2026 All That Planner. All rights reserved.</p>
    </div>
  );
}

/** 첫 화면(랜딩) 맨 아래용 얇은 푸터 — 크림 바탕(#FCEFC5)에 녹는 연한 구분선. */
export function LandingFooter() {
  return (
    <footer className="w-full border-t border-line/60 bg-transparent">
      <FooterContent className="px-4 py-3.5 sm:py-4" />
    </footer>
  );
}

/** 검색 결과·상세 등 나머지 페이지용 푸터 — LandingFooter 와 같은 초미니멀 2줄 구성. */
export default function Footer() {
  return (
    <footer className="mt-12 border-t border-line bg-paper/70">
      <FooterContent className="px-4 py-3.5 sm:px-6 sm:py-4 lg:px-8" />
    </footer>
  );
}
