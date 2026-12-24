/**
 * 찜한 매장 저장소 (브라우저 localStorage 전용, 서버 전송 없음)
 * 매장별 개별 키(`trau:fav:<id>`)로 저장해 한 키를 통째로 덮어쓰지 않습니다.
 */
export const FAVORITE_KEY_PREFIX = 'trau:fav:';
/** 찜 목록이 바뀔 때 window 에 발생하는 이벤트 이름 */
export const FAVORITES_CHANGED_EVENT = 'trau:favorites-changed';

function storageAvailable(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

export function loadFavorites(): Set<string> {
  const result = new Set<string>();
  if (!storageAvailable()) return result;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(FAVORITE_KEY_PREFIX)) {
        const id = key.slice(FAVORITE_KEY_PREFIX.length);
        if (id) result.add(id);
      }
    }
  } catch {
    // 저장소 접근이 막힌 브라우저(사생활 보호 모드 등)에서는 빈 목록으로 동작
  }
  return result;
}

export function writeFavorite(vendorId: string, on: boolean): void {
  if (!storageAvailable()) return;
  try {
    const key = `${FAVORITE_KEY_PREFIX}${vendorId}`;
    if (on) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    // 무시: 저장 실패해도 화면은 계속 동작
  }
  // 헤더 프로필 메뉴의 '찜한 업체 N' 배지를 바로 갱신하도록 알립니다.
  try {
    window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT));
  } catch {
    // 무시
  }
}
