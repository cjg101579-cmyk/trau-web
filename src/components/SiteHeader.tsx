import Link from 'next/link';
import { BrandMark, IconHeart, IconHeartFilled, IconMap } from './icons';

interface SiteHeaderProps {
  /** 헤더 브랜드 옆에 표시할 현재 카테고리 라벨 */
  activeLabel?: string;
  /** 찜한 매장 개수 (전달되면 찜 토글 버튼 표시) */
  favCount?: number;
  favActive?: boolean;
  onFavClick?: () => void;
  /** 로고 클릭 시 첫 화면으로 되돌리는 처리 (메인 화면에서만 전달) */
  onHome?: () => void;
}

export default function SiteHeader({ activeLabel = '맞춤정장 지도', favCount, favActive = false, onFavClick, onHome }: SiteHeaderProps) {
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
          aria-label="Trau · 트라우 홈으로"
        >
          <BrandMark className="h-9 w-9 shrink-0" />
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="font-display text-[24px] font-semibold leading-none tracking-tight text-ink">Trau</span>
            <span className="text-[12px] font-medium text-ink/45">트라우</span>
          </span>
          <span className="mx-1 hidden h-4 w-px bg-line-strong sm:block" aria-hidden="true" />
          <span className="hidden truncate text-[12.5px] text-ink/55 sm:block">{activeLabel}</span>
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
            href="/about"
            className="inline-flex h-10 items-center rounded-full px-3 text-[13px] font-medium text-ink/65 transition hover:bg-ink/5 hover:text-ink"
          >
            안내
          </Link>
        </div>
      </div>
    </header>
  );
}
