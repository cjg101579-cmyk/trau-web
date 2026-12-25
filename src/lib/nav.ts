/**
 * 사이트 내 이동 기록·URL 조용한 갱신을 담당하는 클라이언트 유틸.
 *
 * 1) Next.js App Router는 히스토리 엔트리의 history.state(__NA·__PRIVATE_NEXTJS_INTERNALS_TREE)로
 *    뒤로가기를 복원합니다. 페이지가 처음 뜰 때 Next가 history.replaceState 패치를 설치하기 전에
 *    `replaceState(null, ...)`를 부르면 그 상태가 지워져 popstate에서 Next가 아무것도 하지 않고
 *    (URL만 바뀌고 화면은 이전 그대로) 멈춥니다. 그래서 모든 URL 갱신은 이 파일의
 *    `replaceUrlSilently`를 거쳐 현재 라우터 상태를 절대 잃지 않게 합니다.
 *
 * 2) 같은 탭 안에서의 페이지 이동 기록을 sessionStorage(`atp:nav-stack`)에 남겨,
 *    `← 이전` 버튼이 "직전에 보던 화면"으로 정확히 돌아갈 수 있게 합니다.
 */

export const NAV_STACK_KEY = 'atp:nav-stack';
export const NAV_BACK_FLAG_KEY = 'atp:nav-back';
export const EXPLORER_STATE_KEY = 'atp:explorer-state';
const MAX_STACK = 40;

export interface ExplorerStoredState {
  q?: string;
  cat?: string;
  cats?: string[];
  view?: 'map';
  saved?: boolean;
  /** 열어 둔 매장(지도 패널·모바일 카드) ID */
  v?: string;
}

interface NavStackState {
  entries: string[];
  index: number;
}

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

/** Next.js 라우터 히스토리 상태가 들어 있는지 */
function hasNextHistoryState(state: unknown): state is Record<string, unknown> {
  return !!state && typeof state === 'object' && ('__NA' in (state as object) || '__PRIVATE_NEXTJS_INTERNALS_TREE' in (state as object));
}

/** Next가 history.pushState/replaceState를 패치했는지 (패치본은 내부 상태 키 __NA 를 참조) */
function isHistoryPatched(): boolean {
  try {
    return window.history.replaceState.toString().includes('__NA');
  } catch {
    return false;
  }
}

/**
 * 주소창만 조용히 바꿉니다(히스토리 추가 없음).
 * Next.js의 라우터 히스토리 상태(__NA·트리)를 절대 덮어쓰지 않아 뒤로가기 복원이 항상 동작합니다.
 */
export function replaceUrlSilently(url: string) {
  if (typeof window === 'undefined') return;
  try {
    const state = window.history.state;
    if (isHistoryPatched()) {
      if (hasNextHistoryState(state)) {
        // 패치된 replaceState에 null을 넘기면 Next가 내부 상태를 복사하고 라우터 URL도 함께 맞춥니다.
        window.history.replaceState(null, '', url);
      } else {
        window.history.replaceState(state ?? null, '', url);
      }
      return;
    }
    // 아직 패치 설치 전(초기 마운트 직후): 현재 state(Next 내부 상태 포함)를 그대로 복사해 넘깁니다.
    if (state && typeof state === 'object') {
      window.history.replaceState({ ...state }, '', url);
    } else {
      window.history.replaceState(null, '', url);
    }
  } catch {
    // history를 쓸 수 없는 환경에서는 조용히 건너뜁니다.
  }
}

/* ───────────────────────── 탐색 기록(atp:nav-stack) ───────────────────────── */

let stack: NavStackState | null = null;
let trackerInstalled = false;
let originalPush: typeof history.pushState | null = null;
let originalReplace: typeof history.replaceState | null = null;
let popHandler: ((event: PopStateEvent) => void) | null = null;
let patchedPush: typeof history.pushState | null = null;
let patchedReplace: typeof history.replaceState | null = null;

function loadStack(): NavStackState | null {
  try {
    const raw = window.sessionStorage.getItem(NAV_STACK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NavStackState> | null;
    if (!parsed || !Array.isArray(parsed.entries)) return null;
    const entries = parsed.entries.filter((item): item is string => typeof item === 'string' && item.startsWith('/'));
    if (entries.length === 0) return null;
    const index = typeof parsed.index === 'number' && parsed.index >= 0 && parsed.index < entries.length ? parsed.index : entries.length - 1;
    return { entries, index };
  } catch {
    return null;
  }
}

function saveStack(next: NavStackState) {
  try {
    window.sessionStorage.setItem(NAV_STACK_KEY, JSON.stringify(next));
  } catch {
    // 저장소를 쓸 수 없으면 기록 없이 계속 동작합니다.
  }
}

function pushEntry(next: NavStackState, url: string) {
  next.entries = next.entries.slice(0, next.index + 1);
  if (next.entries[next.index] === url) return false;
  next.entries.push(url);
  if (next.entries.length > MAX_STACK) next.entries = next.entries.slice(next.entries.length - MAX_STACK);
  next.index = next.entries.length - 1;
  return true;
}

/** 뒤로가기(popstate)로 화면이 바뀌었다는 표시 — Explorer가 마운트 시 저장 상태를 복원해도 되는지 판단에 씁니다. */
function markBackNavigation() {
  try {
    window.sessionStorage.setItem(NAV_BACK_FLAG_KEY, '1');
  } catch {
    // ignore
  }
}

/** 직전 이동이 뒤로가기였는지 한 번만 확인합니다. */
export function consumeBackNavigationFlag(): boolean {
  try {
    const flag = window.sessionStorage.getItem(NAV_BACK_FLAG_KEY) === '1';
    if (flag) window.sessionStorage.removeItem(NAV_BACK_FLAG_KEY);
    return flag;
  } catch {
    return false;
  }
}

/** 새 페이지로 이동(로고 클릭·링크 이동 등)할 때 남아 있던 '뒤로가기' 표시를 지웁니다. */
export function clearBackNavigationFlag() {
  try {
    window.sessionStorage.removeItem(NAV_BACK_FLAG_KEY);
  } catch {
    // ignore
  }
}

/**
 * 루트 레이아웃에서 한 번 호출해 history.pushState/replaceState와 popstate를 감시합니다.
 * StrictMode의 effect 재실행에도 안전하도록 정리 시에는 자기 패치만 되돌립니다.
 */
export function installNavStackTracker() {
  if (typeof window === 'undefined') return;
  if (trackerInstalled) return;
  trackerInstalled = true;

  let navType: string = 'navigate';
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    navType = nav?.type ?? 'navigate';
  } catch {
    navType = 'navigate';
  }
  let sameOriginReferrer = false;
  try {
    if (document.referrer) sameOriginReferrer = new URL(document.referrer).origin === window.location.origin;
  } catch {
    sameOriginReferrer = false;
  }
  // 외부에서 새로 들어온 문서(북마클릭·주소 입력·외부 링크)면 그 이전의 탐색 기록은 다른 탭 흐름이므로 비웁니다.
  const freshEntryFromOutside = navType === 'navigate' && !sameOriginReferrer;

  let current = freshEntryFromOutside ? null : loadStack();
  const here = currentPath();
  if (!current) {
    current = { entries: [here], index: 0 };
  } else {
    const { entries } = current;
    if (entries[current.index] === here) {
      // 같은 화면 새로고침/재진입
    } else if (current.index > 0 && entries[current.index - 1] === here) {
      current.index -= 1;
      markBackNavigation();
    } else if (current.index < entries.length - 1 && entries[current.index + 1] === here) {
      current.index += 1;
    } else {
      pushEntry(current, here);
    }
  }
  if (navType === 'back_forward') markBackNavigation();
  stack = current;
  saveStack(stack);

  originalPush = window.history.pushState;
  originalReplace = window.history.replaceState;

  patchedPush = function patchedPushState(this: History, data: unknown, unused: string, url?: string | URL | null) {
    const ret = originalPush!.apply(this, arguments as unknown as Parameters<typeof history.pushState>);
    try {
      // 앞으로 가기(새 화면으로 이동)면 직전의 '뒤로가기' 표시는 더 이상 유효하지 않습니다.
      window.sessionStorage.removeItem(NAV_BACK_FLAG_KEY);
      if (stack) {
        const next = currentPath();
        if (stack.entries[stack.index] !== next) {
          pushEntry(stack, next);
          saveStack(stack);
        }
      }
    } catch {
      // ignore
    }
    return ret;
  } as typeof history.pushState;

  patchedReplace = function patchedReplaceState(this: History, data: unknown, unused: string, url?: string | URL | null) {
    const ret = originalReplace!.apply(this, arguments as unknown as Parameters<typeof history.replaceState>);
    try {
      if (stack) {
        const next = currentPath();
        if (stack.entries[stack.index] !== next) {
          stack.entries[stack.index] = next;
          saveStack(stack);
        }
      }
    } catch {
      // ignore
    }
    return ret;
  } as typeof history.replaceState;

  window.history.pushState = patchedPush;
  window.history.replaceState = patchedReplace;

  popHandler = (event: PopStateEvent) => {
    if (!stack) return;
    try {
      const next = currentPath();
      const { entries } = stack;
      if (stack.index > 0 && entries[stack.index - 1] === next) {
        stack.index -= 1;
      } else if (stack.index < entries.length - 1 && entries[stack.index + 1] === next) {
        stack.index += 1;
      } else {
        let found = -1;
        for (let i = stack.index - 1; i >= 0; i -= 1) {
          if (entries[i] === next) {
            found = i;
            break;
          }
        }
        if (found < 0) {
          for (let i = stack.index + 1; i < entries.length; i += 1) {
            if (entries[i] === next) {
              found = i;
              break;
            }
          }
        }
        if (found >= 0) {
          stack.index = found;
        } else {
          pushEntry(stack, next);
        }
      }
      saveStack(stack);
      markBackNavigation();
      // Next가 복원할 수 없는 엔트리(라우터 상태 없음)라면 화면이 멈추지 않게 새로 불러옵니다.
      if (!event.state) {
        window.location.reload();
        return;
      }
    } catch {
      // ignore
    }
  };
  window.addEventListener('popstate', popHandler);
}

/** 직전에 보던 같은 사이트 안의 화면 경로(pathname+search). 없으면 null. */
export function getPreviousUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const current = stack ?? loadStack();
  if (!current) return null;
  if (current.index <= 0) return null;
  const prev = current.entries[current.index - 1];
  if (!prev || !prev.startsWith('/')) return null;
  return prev;
}

/** 현재 기록된 화면 경로 */
export function getCurrentStackUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const current = stack ?? loadStack();
  if (!current) return null;
  return current.entries[current.index] ?? null;
}

/* ───────────────────────── Explorer 검색 상태 저장 ───────────────────────── */

export function writeExplorerState(state: ExplorerStoredState) {
  try {
    window.sessionStorage.setItem(EXPLORER_STATE_KEY, JSON.stringify({ ...state, at: Date.now() }));
  } catch {
    // ignore
  }
}

export function readExplorerState(): ExplorerStoredState | null {
  try {
    const raw = window.sessionStorage.getItem(EXPLORER_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExplorerStoredState> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      q: typeof parsed.q === 'string' ? parsed.q : undefined,
      cat: typeof parsed.cat === 'string' ? parsed.cat : undefined,
      cats: Array.isArray(parsed.cats) ? parsed.cats.filter((item): item is string => typeof item === 'string') : undefined,
      view: parsed.view === 'map' ? 'map' : undefined,
      saved: parsed.saved === true ? true : undefined,
      v: typeof parsed.v === 'string' ? parsed.v : undefined,
    };
  } catch {
    return null;
  }
}

export function clearExplorerState() {
  try {
    window.sessionStorage.removeItem(EXPLORER_STATE_KEY);
  } catch {
    // ignore
  }
}
