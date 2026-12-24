import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '@/components/Footer';
import SiteHeader from '@/components/SiteHeader';
import { IconArrowUpRight, IconCheck, IconInfo, IconMapPin, IconPhone } from '@/components/icons';
import { getContactEmail } from '@/lib/env';
import { getVendorsByCategory } from '@/lib/vendors';

export const metadata: Metadata = {
  title: '안내 · 입점 문의',
  description:
    'All That Planner · 올댓플래너가 맞춤정장·맞춤한복·웨딩촬영스튜디오 매장 정보를 모으고 정리하는 기준, 정보 수정·입점 문의 방법, 개인정보 처리 방식을 안내합니다.',
  alternates: { canonical: '/about' },
};

const principles = [
  '매장 목록은 네이버지도 검색 결과만을 기준으로 수집했습니다. 카카오·구글 등 다른 지도 데이터는 섞지 않았어요.',
  '매장의 기본 사실 정보(상호, 주소, 전화번호)와 실제 네이버지도 링크만 담았습니다. 리뷰·평점·사진은 수집하지 않아요.',
  '지역별로 네이버지도 검색 노출, 영업 상태 표기, 맞춤정장·맞춤한복·웨딩촬영스튜디오 전문성을 함께 살펴 대표 매장을 골랐어요.',
  '매장 정보는 자주 바뀔 수 있어요. 방문 전 전화로 영업시간·예약 가능 여부를 확인하시길 권합니다.',
];

export default function AboutPage() {
  const contactEmail = getContactEmail();
  const suitCount = getVendorsByCategory('suit').length;
  const hanbokCount = getVendorsByCategory('hanbok').length;
  const studioCount = getVendorsByCategory('studio').length;
  const totalCount = suitCount + hanbokCount + studioCount;
  const mailto = contactEmail
    ? `mailto:${contactEmail}?subject=${encodeURIComponent('[올댓플래너] 매장 정보 수정·입점 문의')}&body=${encodeURIComponent(
        '매장명:\n지역(시·도/시·군·구):\n문의 내용:\n',
      )}`
    : null;

  return (
    <div className="flex min-h-dvh flex-col bg-ivory">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-10 pt-8 sm:px-6">
        <p className="text-[12px] font-semibold tracking-wide text-brass-ink">All That Planner · 올댓플래너 소개</p>
        <h1 className="mt-2 font-display text-[32px] font-semibold leading-[1.18] tracking-tight text-ink sm:text-[40px]">
          결혼을 준비하는 분들이
          <br />
          <span className="text-brass-ink">좋은 맞춤정장·한복·웨딩촬영스튜디오를 찾도록.</span>
        </h1>
        <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-ink/60">
          올댓플래너는 네이버지도 기준 전국 맞춤정장·한복·웨딩촬영스튜디오 {totalCount.toLocaleString()}곳(맞춤정장 {suitCount}곳 · 한복 {hanbokCount}곳 · 웨딩촬영스튜디오 {studioCount}곳)을
          지역·이름·현재 위치로 찾아보는 웨딩 지도입니다. 수선집·기성복·예복 대여와 섞이지 않도록 맞춤정장과 맞춤한복, 웨딩촬영스튜디오만 골라 정리했어요.
        </p>

        <section className="mt-8 rounded-[28px] border border-line bg-paper p-5 shadow-card sm:p-6" aria-label="정보 수집 원칙">
          <h2 className="font-serif text-[21px] font-semibold text-ink">어떤 기준으로 모았나요</h2>
          <ul className="mt-4 space-y-3.5">
            {principles.map((text) => (
              <li key={text} className="flex items-start gap-3 text-[13.5px] leading-relaxed text-ink/75">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brass-wash text-brass-ink">
                  <IconCheck className="h-3 w-3" />
                </span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-4 grid gap-4 sm:grid-cols-2" aria-label="서비스 특징">
          <div className="rounded-[24px] border border-line bg-white/70 p-5">
            <IconMapPin className="h-5 w-5 text-brass" />
            <h3 className="mt-2.5 font-serif text-[17px] font-semibold text-ink">지도에서 한눈에</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">
              네이버 지도 위에 전국 매장을 핀으로 표시합니다. <b>내 근처 보기</b>를 누르면 현재 위치에서 가까운 순으로 정렬돼요.
            </p>
          </div>
          <div className="rounded-[24px] border border-line bg-white/70 p-5">
            <IconPhone className="h-5 w-5 text-brass" />
            <h3 className="mt-2.5 font-serif text-[17px] font-semibold text-ink">지도·전화로 바로 연결</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink/60">
              매장 상세에서 카카오맵·티맵 길찾기와 전화 연결을 바로 할 수 있으며, 마음에 드는 매장은 하트를 눌러 <b>찜한 매장</b>에 모아 둘 수 있어요.
            </p>
          </div>
        </section>

        <section className="mt-4 rounded-[28px] border border-line bg-paper p-5 sm:p-6" aria-label="다음 카테고리">
          <h2 className="font-serif text-[21px] font-semibold text-ink">차례로 넓혀 갑니다</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink/60">
            지금은 <b className="text-ink">맞춤정장·한복·웨딩촬영스튜디오</b>가 열려 있어요. 결혼 준비에 꼭 필요한 아래 카테고리를 순서대로 추가할 예정입니다.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {['드레스 대여·맞춤'].map((label) => (
              <span key={label} className="rounded-full border border-line bg-sand/70 px-3.5 py-1.5 text-[12.5px] text-ink/55">
                {label} <span className="text-ink/35">준비 중</span>
              </span>
            ))}
          </div>
        </section>

        <section className="mt-4 rounded-[28px] border border-line bg-paper p-5 sm:p-6" aria-label="입점 및 수정 문의">
          <h2 className="font-serif text-[21px] font-semibold text-ink">매장 정보 수정 · 입점 문의</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-ink/60">
            매장명·주소·전화번호·영업시간이 달라졌거나, 새 매장 등록을 원하시면 문의 페이지에서 내용을 적어 주세요. 확인 후 빠르게 반영하겠습니다.
          </p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Link
              href="/contact"
              className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-ink-soft"
            >
              입점·수정 문의 작성하기
              <IconArrowUpRight className="h-4 w-4" />
            </Link>
            <Link
              href="/contact?type=edit"
              className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-white px-5 text-[13.5px] font-semibold text-ink transition hover:border-brass/50 hover:text-brass-ink"
            >
              정보 수정·삭제 요청
            </Link>
          </div>
          {mailto && contactEmail && (
            <p className="mt-3 text-[12px] leading-relaxed text-ink/45">
              이메일로 바로 보내고 싶다면{' '}
              <a href={mailto} className="font-medium text-brass-ink underline-offset-2 hover:underline">
                {contactEmail}
              </a>
              으로 보내 주셔도 돼요.
            </p>
          )}
        </section>

        <section className="mt-4 rounded-[28px] border border-line bg-paper p-5 sm:p-6" aria-label="개인정보 안내">
          <h2 className="flex items-center gap-2 font-serif text-[21px] font-semibold text-ink">
            <IconInfo className="h-[18px] w-[18px] text-brass" />
            개인정보는 이렇게 다뤄요
          </h2>
          <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-ink/65">
            <li>· 회원가입·로그인이 없어 이름·이메일 같은 개인정보를 수집하지 않습니다.</li>
            <li>· <b>찜한 매장</b>은 브라우저 저장소(localStorage)에만 남고 서버로 보내지 않습니다.</li>
            <li>· <b>내 근처 보기</b>를 눌렀을 때만 브라우저 위치 권한을 요청하며, 위치 정보는 기기 안에서 거리 계산에만 쓰고 저장하지 않습니다.</li>
            <li>· 지도·폰트 등 외부 서비스(네이버 지도, Google Fonts, jsDelivr)는 각 서비스의 정책에 따라 동작합니다.</li>
          </ul>
        </section>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-ivory transition hover:bg-brass-ink"
          >
            웨딩 지도 열기
            <IconArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
