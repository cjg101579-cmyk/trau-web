export type NaverKeyParam = 'ncpKeyId' | 'ncpClientId';

interface NaverWindow extends Window {
  naver?: { maps?: unknown };
  __trauNaverMapsCallback?: () => void;
}

let loadPromise: Promise<void> | null = null;

/**
 * 네이버 지도 JS API v3 스크립트를 한 번만 로드합니다.
 * - https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=...   (신규 콘솔)
 * - https://oapi.map.naver.com/openapi/v3/maps.js?ncpClientId=... (구 콘솔)
 */
export function loadNaverMaps(keyId: string, keyParam: NaverKeyParam): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('브라우저 환경에서만 지도를 불러올 수 있어요.'));
  }
  const w = window as NaverWindow;
  if (w.naver?.maps) return Promise.resolve();
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      if (error) {
        loadPromise = null;
        reject(error);
      } else {
        resolve();
      }
    };

    const script = document.createElement('script');
    const params = new URLSearchParams();
    params.set(keyParam, keyId);
    script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?${params.toString()}`;
    script.async = true;
    script.defer = true;
    script.dataset.trauNaverMaps = 'true';
    script.onload = () => {
      if ((window as NaverWindow).naver?.maps) finish();
      else {
        script.remove();
        finish(new Error('네이버 지도 스크립트는 로드됐지만 지도 객체를 찾지 못했어요. 키 종류(ncpKeyId/ncpClientId)를 확인해 주세요.'));
      }
    };
    script.onerror = () => {
      script.remove();
      finish(new Error('네이버 지도 스크립트를 불러오지 못했어요. 키와 웹 서비스 도메인 등록을 확인해 주세요.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

export function resetNaverMapsLoader(): void {
  loadPromise = null;
}

/**
 * 첫 화면(랜딩)에서도 네이버 지도 SDK를 백그라운드로 미리 받아 둡니다.
 * 지도 화면에 들어가기 전에 스크립트를 받아 두어 첫 검색 시 지도가 바로 뜨게 합니다.
 * (이미 로드 중이거나 로드됐으면 같은 로드를 재사용합니다)
 */
export function preloadNaverMaps(keyId: string | null, keyParam: NaverKeyParam): void {
  if (typeof window === 'undefined' || !keyId) return;
  const w = window as NaverWindow;
  if (w.naver?.maps) return;
  loadNaverMaps(keyId, keyParam).catch(() => {
    // 미리 받기 실패는 지도 화면에 들어갈 때 다시 시도합니다.
  });
}
