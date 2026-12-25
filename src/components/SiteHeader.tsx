import Link from 'next/link';
import AuthButton from './AuthButton';

interface SiteHeaderProps {
  /** 로고 클릭 시 첫 화면으로 되돌리는 처리 (메인 화면에서만 전달) */
  onHome?: () => void;
}

/** 로고 옆 사이트 소개 한 문장 */
const SITE_TAGLINE = '결혼 준비, 어디가 좋을지 어디가 좋은지';

/**
 * 상단 헤더.
 * 오른쪽에는 프로필(로그인) 버튼만 둡니다. 입점·제휴 문의 등 안내 링크는 하단 푸터에 있습니다.
 * 찜한 업체 목록은 프로필 드롭다운의 '찜한 업체 (N)' → /?fav=1 로 엽니다.
 */
export default function SiteHeader({ onHome }: SiteHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ivory/90 backdrop-blur-md">
      {/* 오른쪽 로그인 버튼이 화면 끝·스크롤바에 잘리지 않도록 좌우 여백을 넉넉히 두고, 로고 영역만 줄어들게 합니다 */}
      <div className="mx-auto grid h-16 w-full max-w-[1520px] grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:px-8 xl:px-12">
        <Link
          href="/"
          onClick={
            onHome
              ? (event) => {
                  event.preventDefault();
                  onHome();
                }
              : undefined
          }
          className="group flex min-w-0 items-center gap-2 sm:gap-2.5"
          aria-label="All That Planner · 올 댓 플래너 홈으로"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-mark.png"
            alt=""
            width={80}
            height={80}
            className="h-10 w-10 shrink-0 sm:h-11 sm:w-11"
          />
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span className="whitespace-nowrap font-serif text-[18px] font-bold leading-none tracking-tight text-ink sm:text-[22px]">
              All That Planner
            </span>
            <span className="hidden whitespace-nowrap text-[11px] font-medium text-ink/50 lg:inline">올 댓 플래너</span>
          </span>
          <span className="mx-1 hidden h-4 w-px bg-line-strong md:block" aria-hidden="true" />
          <span className="hidden min-w-0 truncate text-[13.5px] font-medium text-ink/85 md:block">{SITE_TAGLINE}</span>
        </Link>

        <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-2">
          <AuthButton />
        </div>
      </div>
    </header>
  );
}
