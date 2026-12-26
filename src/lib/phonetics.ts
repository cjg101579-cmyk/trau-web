/**
 * 한글 발음 ↔ 영문 이니셜 양방향 검색 매칭.
 *
 * 매장명에 적힌 영문 이니셜을 한글 발음으로도 찾고(예: HK테일러 → 에이치케이테일러, W옴므 → 더블유옴므),
 * 한글로 적힌 글자 이름을 영문 이니셜로도 찾습니다(예: 제이케이 옴므 → jk 옴므, 에스코티지 → s코티지).
 * 화면에 보여 주는 매장명은 그대로 두고, 검색용 문자열에만 덧붙입니다.
 */

/** 영문 알파벳 한 글자의 한글 이름 */
const LETTER_TO_KOREAN: Record<string, string> = {
  a: '에이',
  b: '비',
  c: '씨',
  d: '디',
  e: '이',
  f: '에프',
  g: '지',
  h: '에이치',
  i: '아이',
  j: '제이',
  k: '케이',
  l: '엘',
  m: '엠',
  n: '엔',
  o: '오',
  p: '피',
  q: '큐',
  r: '알',
  s: '에스',
  t: '티',
  u: '유',
  v: '브이',
  w: '더블유',
  x: '엑스',
  y: '와이',
  z: '제트',
};

/** 한글 글자 이름 → 영문 이니셜 */
const KOREAN_LETTER_NAME_PAIRS: Array<[string, string]> = [
  ['에이치', 'h'],
  ['더블유', 'w'],
  ['제트', 'z'],
  ['브이', 'v'],
  ['에이', 'a'],
  ['케이', 'k'],
  ['제이', 'j'],
  ['에스', 's'],
  ['아이', 'i'],
  ['엑스', 'x'],
  ['에프', 'f'],
  ['와이', 'y'],
  ['비', 'b'],
  ['씨', 'c'],
  ['디', 'd'],
  ['지', 'g'],
  ['이', 'e'],
  ['엠', 'm'],
  ['엔', 'n'],
  ['오', 'o'],
  ['피', 'p'],
  ['큐', 'q'],
  ['알', 'r'],
  ['티', 't'],
  ['유', 'u'],
];

/** 긴 이름(에이치·더블유)을 먼저 검사하도록 길이 순으로 정렬합니다. */
const KOREAN_LETTER_NAMES = [...KOREAN_LETTER_NAME_PAIRS].sort((a, b) => b[0].length - a[0].length);

/** 단어로 읽는 영문 표기 — 이니셜 발음(에이·비·지…)으로 바꾸지 않습니다. */
const ENGLISH_WORDS = new Set([
  'THE',
  'AND',
  'FOR',
  'YOU',
  'ARE',
  'ME',
  'MY',
  'BY',
  'IN',
  'ON',
  'AT',
  'TO',
  'OF',
  'IS',
  'IT',
  'WITH',
  'MAKE',
  'LOVE',
  'SUIT',
]);

function isHangulOrDigit(char: string | undefined): boolean {
  return char !== undefined && /[가-힣0-9]/.test(char);
}

/**
 * 영문 글자 묶음이 '이니셜'로 읽혀야 하는지 판단합니다.
 * - 대문자만으로 된 짧은 묶음(HK, W, JSK, 여의도IFC점 …)은 이니셜.
 * - 소문자·혼합 표기는 모음이 없는 짧은 두문자어(jw스튜디오, dvd, kcg, 그림s)만 이니셜.
 *   스튜디오(studio)·with·by 같은 일반 영문 단어는 그대로 둡니다.
 */
function isInitialismRun(run: string, before: string | undefined, after: string | undefined): boolean {
  const adjacentToHangulOrDigit = isHangulOrDigit(before) || isHangulOrDigit(after);
  if (/^[A-Z]+$/.test(run)) {
    if (ENGLISH_WORDS.has(run)) return false;
    return run.length <= 3 || (run.length <= 4 && adjacentToHangulOrDigit);
  }
  if (/[aeiouy]/i.test(run)) return false;
  return run.length <= 4 && (adjacentToHangulOrDigit || run.length <= 3);
}

/** 매장명 속 영문 이니셜을 한글 글자 이름으로 풀어 씁니다. (HK테일러 → 에이치케이테일러) */
export function latinInitialismsToKorean(text: string): string {
  let result = '';
  let lastIndex = 0;
  for (const match of text.matchAll(/[A-Za-z]+/g)) {
    const run = match[0];
    const start = match.index ?? 0;
    const before = start > 0 ? text[start - 1] : undefined;
    const after = text[start + run.length];
    result += text.slice(lastIndex, start);
    if (isInitialismRun(run, before, after)) {
      result += Array.from(run.toLowerCase(), (letter) => LETTER_TO_KOREAN[letter] ?? letter).join('');
    } else {
      result += run;
    }
    lastIndex = start + run.length;
  }
  return result + text.slice(lastIndex);
}

function matchKoreanLetterAt(segment: string, index: number): [string, string] | null {
  for (const entry of KOREAN_LETTER_NAMES) {
    if (segment.startsWith(entry[0], index)) return entry;
  }
  return null;
}

/**
 * 한글 구간 하나를 영문 이니셜로 바꿉니다.
 * ① 구간 전체가 글자 이름이면 통째로: "제이케이" → "jk", "더블유오엔" → "won"
 * ② 두 음절 이상 글자 이름으로 시작하면 그 앞부분만: "제이진옴므" → "j진옴므", "에이치밍" → "h밍"
 *    ('스튜디오', '이유'처럼 일반 단어 안에 들어간 한 음절 글자 이름은 건드리지 않습니다)
 */
function convertHangulSegment(segment: string): string {
  let cursor = 0;
  let whole = '';
  while (cursor < segment.length) {
    const matched = matchKoreanLetterAt(segment, cursor);
    if (!matched) break;
    whole += matched[1];
    cursor += matched[0].length;
  }
  if (cursor === segment.length && whole.length >= 2) return whole;

  const first = matchKoreanLetterAt(segment, 0);
  if (!first || first[0].length < 2) return segment;
  let letters = first[1];
  cursor = first[0].length;
  let next = matchKoreanLetterAt(segment, cursor);
  while (next) {
    letters += next[1];
    cursor += next[0].length;
    next = matchKoreanLetterAt(segment, cursor);
  }
  return letters + segment.slice(cursor);
}

/** 매장명 속 한글 글자 이름을 영문 이니셜로 바꿉니다. (제이케이 옴므 → jk 옴므) */
export function koreanLetterNamesToLatin(text: string): string {
  return text.replace(/[가-힣]+/g, convertHangulSegment);
}

/**
 * 매장명에서 검색용으로 덧붙일 발음 표기 목록.
 * 화면에 보여 주는 매장명과 같은 표기는 빼고 돌려줍니다.
 */
export function phoneticSearchTerms(name: string): string[] {
  const terms: string[] = [];
  const korean = latinInitialismsToKorean(name);
  if (korean !== name) terms.push(korean);
  const latin = koreanLetterNamesToLatin(name);
  if (latin !== name) terms.push(latin);
  return terms;
}

/** 검색 비교용: 소문자로 바꾸고 모든 공백을 제거합니다. ("제이케이 옴므" ↔ "제이케이옴므") */
export function compactSearchText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

/**
 * 매장 검색에서 비교할 문자열(haystack, 소문자)을 만듭니다.
 * 넘긴 항목들(지역·주소·카테고리 등) 뒤에 매장명과 매장명의 발음 표기(phoneticSearchTerms)를 덧붙입니다.
 * 홈 검색(Explorer)과 관리자 매장 검색이 같은 기준으로 비교하도록 한곳에서 만듭니다.
 * (예: "HK테일러" → "… hk테일러 에이치케이테일러")
 */
export function vendorSearchHaystack(parts: Array<string | null | undefined>, name: string): string {
  return [...parts, name, ...phoneticSearchTerms(name)]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(' ')
    .toLowerCase();
}
