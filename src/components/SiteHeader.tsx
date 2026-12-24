import Link from 'next/link';
import { IconHeart, IconHeartFilled, IconMap } from './icons';

interface SiteHeaderProps {
  /** 찜한 매장 개수 (전달되면 찜 토글 버튼 표시) */
  favCount?: number;
  favActive?: boolean;
  onFavClick?: () => void;
  /** 로고 클릭 시 첫 화면으로 되돌리는 처리 (메인 화면에서만 전달) */
  onHome?: () => void;
}

/** 로고 옆 사이트 소개 한 문장 */
const SITE_TAGLINE = '결혼 준비, 어디가 좋을지 어디가 좋은지';

export default function SiteHeader({ favCount, favActive = false, onFavClick, onHome }: SiteHeaderProps) {
  const showFavToggle = typeof onFavClick === 'function' && typeof favCount === 'number';

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ivory/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1520px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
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
          className="group flex min-w-0 items-center gap-2.5"
          aria-label="All That Planner · 올댓플래너 홈으로"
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
            <span className="whitespace-nowrap font-serif text-[20px] font-bold leading-none tracking-tight text-ink sm:text-[22px]">
              All That Planner
            </span>
            <span className="hidden whitespace-nowrap text-[11px] font-medium text-ink/50 lg:inline">올댓플래너</span>
          </span>
          <span className="mx-1 hidden h-4 w-px bg-line-strong md:block" aria-hidden="true" />
          <span className="hidden min-w-0 truncate text-[13.5px] font-medium text-ink/85 md:block">{SITE_TAGLINE}</span>
        </Link>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {showFavToggle ? (
            <button
              type="button"
              onClick={onFavClick}
              aria-pressed={favActive}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition ${
                favActive
                  ? 'border-brass bg-brass-wash text-brass-ink'
                  : 'border-line-strong bg-white/80 text-ink/75 hover:border-brass/50 hover:text-ink'
              }`}
            >
              {favActive ? <IconHeartFilled className="h-4 w-4 text-brass" /> : <IconHeart className="h-4 w-4" />}
              <span className="hidden sm:inline">찜한 매장</span>
              <span className="tabular-nums">{favCount}</span>
            </button>
          ) : (
            <Link
              href="/?view=map"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-white/80 px-3.5 text-[13px] font-medium text-ink/75 transition hover:border-brass/50 hover:text-ink"
            >
              <IconMap className="h-4 w-4" />
              지도 보기
            </Link>
          )}
          <Link
            href="/contact"
            className="inline-flex h-10 items-center rounded-full px-3 text-[13px] font-medium text-ink/65 transition hover:bg-ink/5 hover:text-ink"
          >
            문의
          </Link>
        </div>
      </div>
    </header>
  );
}
