# All That Planner · 올 댓 플래너 — 전국 맞춤정장·한복·웨딩촬영스튜디오 웨딩 지도 (웹앱)

결혼을 준비하는 분들이 **네이버지도 기준 전국 맞춤정장·한복·웨딩촬영스튜디오 1,266곳**(맞춤정장 497 · 한복 121 · 웨딩촬영스튜디오 648)을 지역·이름·현재 위치로 찾아보고, 마음에 드는 매장을 찜해 두고 네이버지도·전화로 바로 연결되는 웨딩 지도 웹앱입니다.

- **v1 범위**: 맞춤정장 전용. (맞춤한복·웨딩스튜디오·드레스는 DB 스키마와 코드 구조만 준비되어 있고 UI에는 노출되지 않습니다 — [카테고리 확장](#7-카테고리-확장-한복스튜디오드레스) 참고)
- **기술 스택**: Next.js 15 (App Router) · TypeScript · Tailwind CSS · 네이버 지도 JS API v3 · Supabase(스키마·시드 SQL 준비) · PWA
- **키가 없어도 바로 동작**: 네이버 지도 키를 넣지 않으면 실제 위·경도로 핀을 찍는 **오프라인 미리보기 지도**가 자동 표시됩니다. `.env.local`에 키만 넣으면 즉시 실제 네이버지도 다중 핀 + 클러스터링으로 바뀝니다.

---

## 1. 빠른 시작 (로컬 미리보기)

> 준비물: **Node.js 18.18 이상** (권장 20 LTS)과 npm. Python 3는 시드 SQL 재생성 등 선택 작업에만 씁니다.

```bash
cd trau-web
npm install
cp .env.example .env.local   # 값은 비워 두어도 됩니다 (미리보기 지도로 동작)
npm run dev
```

브라우저에서 <http://localhost:3000> 을 엽니다.

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 (핫 리로드) |
| `npm run build` | 프로덕션 빌드 (배포 전 타입·빌드 검증) |
| `npm run start` | 빌드 결과 로컬 실행 |
| `npm run typecheck` | `tsc --noEmit` 타입 검사 |
| `npm run seed:sql` | `src/data/*.json` → `supabase/seed_*.sql` 재생성 |

> ⚠️ 이 코드셋은 Node.js가 없는 제작 환경에서 작성되었습니다. 첫 배포 전에 `npm install && npm run typecheck && npm run build` 를 한 번 실행해 주세요. (코드·데이터·SQL은 별도 스크립트로 검증했으며, 결과는 작업 보고에 기록되어 있습니다.)

---

## 2. 네이버 지도 JS API v3 키 발급

1. <https://console.ncloud.com> 로그인 → **Services > Maps** (또는 Naver Cloud Platform > Application Services > Maps) 로 이동합니다.
2. **Application 등록**:
   - 이름: 예) `trau-web`
   - **Web Dynamic Map** 서비스 체크
   - **Web 서비스 URL** 에 아래 도메인을 등록합니다. (로컬과 배포 도메인을 함께 등록 가능)
     - `http://localhost:3000`
     - `https://<배포-도메인>` (예: `https://trau.vercel.app`)
3. 등록 후 발급되는 **Client ID** 를 확인합니다.
   - 새 콘솔의 `ncpKeyId` 값 → `.env.local` 의 `NAVER_MAP_KEY_ID`
   - 구 콘솔의 `ncpClientId` 값 → `.env.local` 의 `NAVER_MAP_CLIENT_ID`
   - 어느 쪽인지 헷갈리면 `NAVER_MAP_KEY_PARAM=ncpKeyId` 또는 `ncpClientId` 로 직접 지정할 수 있습니다.
4. `.env.local` 예시:

```dotenv
NAVER_MAP_KEY_ID=여기에_발급받은_Client_ID
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

5. 개발 서버를 껐다 켜면(`Ctrl+C` → `npm run dev`) 지도 화면이 실제 네이버지도로 바뀝니다.
   - 지도가 에러 배너와 함께 나오면: 키 종류(`ncpKeyId`/`ncpClientId`)와 **Web 서비스 URL 등록 여부**를 확인하세요. 에러가 나도 미리보기 지도로 계속 동작합니다.

> 앱 코드가 키를 읽는 방식: 서버 컴포넌트(`src/app/page.tsx`)에서 `NAVER_MAP_KEY_ID`(또는 `NAVER_MAP_CLIENT_ID`)를 읽어 클라이언트로 전달합니다. `NEXT_PUBLIC_` 접두사는 필요 없지만, 붙여도(`NEXT_PUBLIC_NAVER_MAP_KEY_ID`) 동작합니다.

---

## 3. Supabase 세팅 (DB 스키마 + 497곳 시드)

> 현재 프론트엔드(v1)는 `src/data/suits.json` 을 직접 읽습니다. Supabase는 **DB를 미리 준비해 두는 단계**이며, 매장 정보를 DB에서 관리·수정하거나 관리자 기능을 붙일 때 이어서 연결하면 됩니다.

1. <https://supabase.com> 에서 새 프로젝트를 만듭니다. (Region: `Northeast Asia (Seoul)` 권장)
2. 왼쪽 메뉴 **SQL Editor** → **New query** 에 `supabase/schema.sql` 전체를 붙여 넣고 **Run**.
   - `public.vendors` 테이블, 인덱스 6개, RLS 정책(읽기 공개 · 쓰기 관리자 전용), `vendor_counts` 뷰가 만들어집니다.
3. 이어서 새 쿼리에 `supabase/seed_suits.sql` 전체를 붙여 넣고 **Run**.
   - 맞춤정장 **497곳**이 `id` 기준 upsert로 들어갑니다. (여러 번 실행해도 안전)
   - 확인: `select count(*) from public.vendors where category = 'suit';` → `497`
4. **RLS 요약**
   - `anon` / `authenticated`(프론트에 노출되는 키): `is_active = true` 인 행만 **읽기** 가능. 쓰기 정책이 없어 insert/update/delete 불가.
   - 쓰기는 RLS를 우회하는 **service_role 키**로만: Supabase Table Editor / SQL Editor 또는 서버 전용 클라이언트. **service_role 키는 절대 브라우저·`NEXT_PUBLIC_` 변수에 넣지 마세요.**
   - Supabase Auth로 특정 관리자 이메일에게만 쓰기를 허용하려면 `schema.sql` 하단의 주석 처리된 `vendors_admin_write` 정책을 참고하세요.
5. (선택) `.env.local` 에 나중에 연결할 값 메모:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>
```

### 데이터 갱신

- 원본 목록(`src/data/suits.json`)을 새 JSON으로 교체한 뒤:

```bash
python3 scripts/generate_seed_sql.py     # supabase/seed_suits.sql 재생성 (497행 → 새 행 수)
# → Supabase SQL Editor에서 seed_suits.sql 다시 실행 (id 기준 upsert)
npm run build                            # 사이트 재배포
```

- 시드 SQL 문법·행 수는 스크립트가 직접 계산하며, `src/data/suits.json` 은 **한글 키 원본 형식**(`상호명`, `시도`, `시군구`, `주소`, `전화번호`, `영업시간/상태`, `네이버지도 링크`, `플레이스ID`, `지역내순위`, `선정근거`, `비고`, `latitude`, `longitude`, `번호`…)과 **영문 키 형식**(`name`, `sido`, `sigungu`, `address`, `phone`, `hours_note`, `naver_map_url`, `naver_place_id`, `lat`, `lng`, `region_rank`, `selection_reason`, `order`…)을 모두 읽습니다.

---

## 4. Vercel 무료 배포

1. 변경 사항을 GitHub 저장소에 올립니다. (`.env.local`·`node_modules`·`.next` 는 `.gitignore`로 제외되어 있습니다)

```bash
cd trau-web
git init
git add .
git commit -m "feat: All That Planner 웨딩 지도 웹앱 v1"
git branch -M main
git remote add origin https://github.com/<계정>/trau-web.git
git push -u origin main
```

2. <https://vercel.com> → **Add New > Project** → 위 GitHub 저장소를 Import.
   - Framework Preset: **Next.js** (자동 감지)
   - Root Directory: `./` (저장소 루트가 `trau-web` 이면 그 폴더 선택)
   - Build Command / Output: 기본값 그대로
3. **Environment Variables** 에 등록 (Production · Preview · Development 모두):

| 변수 | 값 예시 | 설명 |
| --- | --- | --- |
| `NAVER_MAP_KEY_ID` | `xxxxxxxx` | 네이버 지도 Client ID (ncpKeyId) — 또는 `NAVER_MAP_CLIENT_ID` |
| `NAVER_MAP_KEY_PARAM` | `ncpKeyId` | (선택) 키 파라미터 강제 지정 |
| `NEXT_PUBLIC_SITE_URL` | `https://trau.vercel.app` | OG·sitemap·공유 링크 주소 (실제 도메인) |
| `NEXT_PUBLIC_CONTACT_EMAIL` | `hello@example.com` | (선택) 안내 페이지 문의 버튼에 쓰일 이메일 |

4. **Deploy** → 배포가 끝나면 표시되는 도메인을 확인합니다.
5. **네이버 클라우드 콘솔로 돌아가** Maps Application의 **Web 서비스 URL** 에 배포 도메인(`https://trau.vercel.app`)을 추가합니다. (이 단계를 빼먹으면 지도에 인증 오류가 납니다)
6. `NEXT_PUBLIC_SITE_URL` 을 배포 도메인으로 맞춰 두었다면, 변경 후 **Redeploy** 한 번 더 해 주세요.

### 커스텀 도메인 (선택)

- Vercel 프로젝트 **Settings > Domains** 에서 도메인 연결 → DNS 설정 → 네이버 클라우드 Maps **Web 서비스 URL** 에도 새 도메인 추가 → `NEXT_PUBLIC_SITE_URL` 교체 후 Redeploy.

---

## 5. PWA (홈 화면에 추가) — 앱처럼 사용

- `public/manifest.webmanifest`, `public/sw.js`, `public/icons/*` 가 포함되어 있어 별도 설정 없이 동작합니다.
- **iPhone (Safari)**: 사이트 열기 → 공유 버튼 → **홈 화면에 추가** → 이름 `올 댓 플래너`로 설치. (아이콘·스플래시·전체 화면 `standalone` 모드)
- **Android (Chrome)**: 주소창 메뉴 → **앱 설치** 또는 **홈 화면에 추가**.
- 서비스 워커는 프로덕션 빌드에서만 등록됩니다(`PwaRegister.tsx`). 정적 자산 캐시 + 오프라인 시 마지막으로 본 페이지를 보여 주는 가벼운 수준이며, 지도 타일·네이버 API는 캐시하지 않습니다.
- 아이콘·OG 이미지를 다시 만들려면: `python3 scripts/generate_brand_assets.py` (Pillow 필요)

---

## 6. 앱스토어 래핑 (Capacitor) 옵션

웹앱을 그대로 iOS/Android 앱으로 감쌀 수 있습니다. 두 가지 방식이 있습니다.

### A. 원격 URL 방식 (가장 간단 — 배포 후 바로)

```bash
cd trau-web
npm install @capacitor/core @capacitor/cli @capacitor/ios @capacitor/android
npx cap init "올 댓 플래너" "kr.allthatplanner.app" --web-dir=public
npx cap add ios
npx cap add android
```

`capacitor.config.ts` 에 배포 주소를 지정합니다.

```ts
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'kr.trau.app',
  appName: '올 댓 플래너',
  webDir: 'public',
  server: {
    url: 'https://trau.vercel.app', // Vercel 배포 주소
    cleartext: false,
  },
};

export default config;
```

```bash
npx cap sync
npx cap open ios      # Xcode에서 서명·실행 (macOS 필요)
npx cap open android  # Android Studio에서 서명·실행
```

- 장점: 웹을 고치면 앱 업데이트 없이 바로 반영.
- 주의: 네이버 지도 **Web 서비스 URL** 에 `https://localhost`(iOS Capacitor 기본 출처) 등 앱 출처도 등록해야 지도가 보입니다. 스토어 심사 기준상 "단순 웹뷰" 앱은 거절될 수 있으니, 위치·푸시·네이티브 공유 등 앱만의 기능을 조금 더하는 것을 권합니다(예: `@capacitor/geolocation`, `@capacitor/share`).

### B. 정적 내보내기 방식 (오프라인 껍데기 포함)

`next.config.mjs` 에 `output: 'export'` 를 추가하고 `npm run build` → `out/` 을 `webDir` 로 지정합니다. 이 경우 서버 기능(동적 env 읽기·sitemap 등)에는 제약이 있으니, 지도 키는 `NEXT_PUBLIC_NAVER_MAP_KEY_ID` 로 빌드 시 주입하세요. (v1은 A 방식을 권장합니다)

---

## 7. 카테고리 확장 (한복·스튜디오·드레스)

v1은 **맞춤정장만** UI에 노출됩니다. `category` 컬럼·데이터 로더·설정 파일은 확장 준비가 끝나 있어, 데이터만 채우면 됩니다.

1. 새 카테고리 원본 JSON 준비 (네이버지도 수집 JSON 그대로 가능)
2. 정규 형식으로 변환:

```bash
python3 scripts/convert_raw_to_category.py \
  --input ../전국_맞춤한복_매장_목록.json \
  --category hanbok \
  --output src/data/hanbok.json
```

3. `src/config/categories.ts` 에서 해당 카테고리의 `enabled: false` → **`true`** 로 변경
   - 상단 카테고리 탭(맞춤정장 · 맞춤한복 …), 검색·지역 필터·지도 핀·상세 페이지(`/vendor/[id]`)·sitemap 이 자동으로 켜집니다.
4. 시드 SQL 재생성 후 Supabase에서 실행:

```bash
python3 scripts/generate_seed_sql.py     # supabase/seed_hanbok.sql 등 생성
```

5. `npm run build` → 배포. (탭이 2개 이상이 되면 `CategoryTabs` 가 자동으로 나타납니다)

> `category` check 제약(`schema.sql`)에 `'suit'`, `'hanbok'`, `'studio'`, `'dress'` 가 이미 들어 있습니다.

---

## 8. 화면·기능 요약

| 경로 | 설명 |
| --- | --- |
| `/` | 메인 탐색 — 검색, 시·도/시·군·구 필터, 지역별 빠른 찾기, **내 근처 보기**(Geolocation 거리순), 찜한 매장(localStorage), 데스크톱 좌측 목록 + 우측 네이버지도, 모바일 목록/지도 토글 + 바텀시트 상세 |
| `/vendor/[id]` | 매장 상세 SEO 페이지 (정적 생성 + 동적 파라미터, OpenGraph/Twitter 메타, LocalBusiness JSON-LD, 같은 지역 다른 매장 4곳) |
| `/about` | 서비스 소개, 정보 수집 원칙, 카테고리 로드맵, 입점·수정 문의, 개인정보 안내 |
| `/sitemap.xml`, `/robots.txt` | 검색엔진용 (497곳 상세 페이지 포함) |

### 지도 동작

- **키 없음**: 오프라인 미리보기 지도 — 실제 위·경도로 핀을 배치한 인터랙티브 지도(핀 클릭 → 상세 패널). 좌표가 없는 16곳은 개수 안내로 표시.
- **키 있음**: 네이버 지도 JS API v3
  - 다중 핀: 매장별 맞춤 SVG 마커, 선택 매장은 잉크색 강조 핀
  - **마커 클러스터링**: 줌 15 미만에서 격자 기반 클러스터(개수 표시) → 클러스터 클릭 시 확대, 줌 15 이상에서 개별 핀
  - 선택한 매장으로 자동 이동(`panTo`), 필터 변경 시 `fitBounds`
  - 내 근처 보기: 현재 위치 원(정확도 반경) + 위치 마커, 현재 위치 중심 표시
  - 로드 실패 시 에러 배너 + 다시 시도 버튼, 미리보기 지도로 자동 폴백

### 찜한 매장

- `localStorage` 에 `trau:fav:<매장ID>` 개별 키로 저장합니다. (서버 전송 없음, 로그인 없음)
- 헤더의 `찜한 매장 N` 또는 필터바의 찜 칩으로 찜한 매장만 모아 볼 수 있습니다.
- 공유 링크: `/?v=<매장ID>` 로 열면 해당 매장 상세가 바로 열립니다. (`/vendor/<ID>` 의 "지도에서 이 매장 보기" 버튼)

### 디자인 토큰

| 토큰 | 값 | 용도 |
| --- | --- | --- |
| `ivory` | `#FCEFC5` | 배경 (로고에서 샘플링한 따뜻한 크림) |
| `paper` | `#FFFCF0` | 카드·패널 |
| `sand` | `#F2E5B8` | 보조 면 (지도 로딩·뱃지) |
| `ink` | `#3D1C02` | 본문 (다크 에스프레소) / `ink.muted` `#6E4C2E` |
| `brass` | `#9C7A3C` | 포인트 (샴페인 브라스) |
| `brass-ink` | `#6E4C2E` | 진한 브라스 (버튼·텍스트 대비용) |
| `line` | `rgba(61,28,2,.14)` | 1px 헤어라인 보더 |

- 폰트: 한글 본문 **Pretendard Variable**, 제목 **Noto Serif KR**, 영문 디스플레이 **Cormorant Garamond** (CDN 로드, 실패 시 시스템 폰트로 폴백)

---

## 9. 프로젝트 구조

```
trau-web/
├── public/
│   ├── favicon.svg
│   ├── manifest.webmanifest        # PWA 매니페스트
│   ├── sw.js                       # 서비스 워커(정적 캐시 + 오프라인 폴백)
│   ├── icons/                      # 192·512·maskable·apple-touch 아이콘
│   └── og/og-cover.png             # OG 커버(1200×630)
├── scripts/
│   ├── generate_seed_sql.py        # src/data/*.json → supabase/seed_*.sql
│   ├── convert_raw_to_category.py  # 네이버 원본 JSON → 카테고리 정규 JSON
│   └── generate_brand_assets.py    # 아이콘·OG 이미지 생성 (Pillow)
├── supabase/
│   ├── schema.sql                  # vendors 테이블·인덱스·RLS·뷰
│   └── seed_suits.sql              # 맞춤정장 497곳 upsert 시드
├── src/
│   ├── app/
│   │   ├── layout.tsx              # 메타데이터·폰트·PWA 등록
│   │   ├── globals.css             # 토큰·지도 마커·애니메이션
│   │   ├── page.tsx                # 메인(서버) → Explorer(클라이언트)
│   │   ├── vendor/[id]/page.tsx    # 매장 상세 SEO 페이지
│   │   ├── about/page.tsx          # 안내·입점 문의
│   │   ├── not-found.tsx
│   │   ├── sitemap.ts · robots.ts
│   ├── components/                 # Explorer, NaverMap, OfflineMapPreview, FilterBar …
│   ├── config/categories.ts        # ★ 카테고리 on/off 설정 (v1: suit만 enabled)
│   ├── data/
│   │   ├── suits.json              # 원본 497곳 복사본 (한글 키, 수정 금지 · 교체만)
│   │   ├── hanbok.json · studio.json · dress.json   # 빈 스켈레톤 []
│   └── lib/                        # vendors(정규화), regions, geo, favorites, naverMaps …
├── .env.example
├── next.config.mjs · tailwind.config.ts · tsconfig.json · package.json
└── README.md
```

---

## 10. 문제 해결

| 증상 | 원인·해결 |
| --- | --- |
| 지도 자리에 "네이버 지도를 불러오지 못해 미리보기 지도로 표시" | 키 종류 불일치(`ncpKeyId` ↔ `ncpClientId`) 또는 **Web 서비스 URL 미등록**. 콘솔에서 도메인을 추가하고 `NAVER_MAP_KEY_PARAM` 을 지정해 보세요. |
| 지도가 회색/빈 화면 | 같은 원인. 브라우저 개발자도구 Network에서 `oapi.map.naver.com/openapi/v3/maps.js` 응답을 확인하세요. |
| `내 근처 보기` 에서 권한 오류 | HTTPS(또는 localhost)에서만 위치 권한이 동작합니다. 브라우저 주소창의 위치 권한을 허용하세요. |
| OG 이미지·공유 링크가 localhost 로 나감 | `NEXT_PUBLIC_SITE_URL` 을 실제 도메인으로 바꾸고 Redeploy. |
| Supabase에서 `new row violates row-level security policy` | 관리자 쓰기는 `service_role` 키 또는 SQL Editor/Table Editor에서 하세요. (anon 키는 읽기 전용) |
| 빌드 오류 `Type error` | Node 18.18 이상인지 확인 → `npm install` 재실행 → `npm run typecheck` 로 위치 확인. |

---

## 11. 데이터·저작권 주의

- 매장 목록은 **네이버지도 검색 결과만** 기준으로 수집했습니다. 리뷰·평점·사진은 담지 않았고, 모든 매장에 실제 **네이버지도 링크**로 연결됩니다.
- 매장 정보(영업시간·전화번호)는 변동될 수 있습니다. 사이트 곳곳에 "방문 전 매장 확인" 안내를 표시하고 있습니다.
- 원본 데이터 파일(`src/data/suits.json`)은 복사본이며, 상위 폴더의 원본 `전국_맞춤정장_*` 파일은 수정하지 않았습니다.
- 브랜드·디자인 토큰: 아이보리 리넨 · 옵시디언 잉크 · 샴페인 브라스 (독일어 아틀리에 웨딩 무드).
