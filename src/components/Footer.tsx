import Link from 'next/link';

const FOOTER_LINKS = [
  { href: '/contact', label: '입점·제휴 문의' },
  { href: '/contact?type=edit', label: '정보 수정·삭제 요청' },
  { href: '/about', label: '안내' },
] as const;

/**
 * 첫 화면(랜딩) 맨 아래용 얇은 푸터.
 * 검색 결과·상세 페이지의 풀 Footer 와 달리 설명 문구 없이
 * 크림 바탕(#FCEFC5)에 녹는 연한 구분선 위에 안내 링크와 저작권만 얌전하게 보여 줍니다.
 */
export function LandingFooter() {
  return (
    <footer className="w-full border-t border-line/60 bg-transparent">
      <div className="mx-auto flex w-full max-w-[1520px] flex-col items-center gap-x-4 gap-y-1.5 px-4 py-3.5 text-[11px] leading-relaxed text-ink/45 sm:flex-row sm:justify-center sm:py-4">
        <nav
          aria-label="사이트 안내 링크"
          className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 text-[12px] font-medium text-ink/60"
        >
          {FOOTER_LINKS.map((item, index) => (
            <span key={item.href} className="inline-flex items-center">
              {index > 0 && (
                <span aria-hidden="true" className="mx-2 text-ink/25">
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
        <p className="text-center text-[11px] text-ink/40">© 2026 All That Planner. All rights reserved.</p>
      </div>
    </footer>
  );
}

export default function Footer() {
  return (
    <footer className="mt-12 border-t border-line bg-paper/70">
      <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-4 px-4 py-7 text-[12px] leading-relaxed text-ink/50 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-2xl">
            <span className="font-serif text-[16px] font-bold tracking-tight text-ink">All That Planner</span>
            <span className="mx-1.5 text-ink/30">·</span>
            올댓플래너 — 전국 맞춤정장·한복·웨딩촬영스튜디오 웨딩 지도. 매장 정보는 네이버지도 공개 정보를 기준으로 정리했으며, 실제 영업시간·가격 등은 매장에 확인해 주세요.
          </p>
          <nav aria-label="사이트 안내 링크" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
            {FOOTER_LINKS.map((item) => (
              <Link key={item.href} href={item.href} className="whitespace-nowrap transition hover:text-brass-ink">
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex flex-col gap-1 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11.5px] text-ink/45">© 2026 All That Planner. All rights reserved.</p>
          <a
            href="https://map.naver.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11.5px] text-ink/45 transition hover:text-brass-ink"
          >
            네이버지도
          </a>
        </div>
      </div>
    </footer>
  );
}
