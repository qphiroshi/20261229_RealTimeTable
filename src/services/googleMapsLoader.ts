// Google Maps JavaScript API 動的ローダー（追加パッケージ不要）
// ユーザー設定キーまたは環境変数 VITE_GOOGLE_MAPS_API_KEY が設定された場合のみ読み込む

export interface GLatLngLiteral {
  lat: number;
  lng: number;
}

export interface GPoint {
  x: number;
  y: number;
}

export interface GMapProjection {
  fromLatLngToDivPixel(latLng: GLatLng): GPoint | null;
}

export interface GLatLng {
  lat(): number;
  lng(): number;
}

export interface GLatLngBounds {
  extend(point: GLatLngLiteral): GLatLngBounds;
}

export interface GMap {
  fitBounds(bounds: GLatLngBounds, padding?: number | { top?: number; right?: number; bottom?: number; left?: number }): void;
  panTo(latLng: GLatLngLiteral): void;
  setCenter(latLng: GLatLngLiteral): void;
  setZoom(zoom: number): void;
  getZoom(): number | undefined;
}

export interface GPolyline {
  setMap(map: GMap | null): void;
}

export interface GInfoWindow {
  open(options: { anchor?: GMarker; map?: GMap }): void;
  close(): void;
  setContent(content: string): void;
}

export interface GMarker {
  setMap(map: GMap | null): void;
  addListener(eventName: string, handler: () => void): void;
}

export interface GOverlayView {
  setMap(map: GMap | null): void;
  getProjection(): GMapProjection | null;
  getPanes(): { overlayMouseTarget: HTMLElement } | null;
  onAdd?(): void;
  draw?(): void;
  onRemove?(): void;
}

export interface GoogleMapsNamespace {
  Map: new (
    el: HTMLElement,
    opts: {
      center: GLatLngLiteral;
      zoom: number;
      zoomControl?: boolean;
      streetViewControl?: boolean;
      mapTypeControl?: boolean;
      fullscreenControl?: boolean;
      gestureHandling?: string;
    },
  ) => GMap;
  LatLng: new (lat: number, lng: number) => GLatLng;
  LatLngBounds: new () => GLatLngBounds;
  Polyline: new (opts: {
    path: GLatLngLiteral[];
    geodesic?: boolean;
    strokeColor: string;
    strokeOpacity: number;
    strokeWeight: number;
    zIndex?: number;
    map: GMap;
  }) => GPolyline;
  Marker: new (opts: {
    position: GLatLngLiteral;
    map: GMap;
    title?: string;
    zIndex?: number;
    icon: {
      path: number;
      scale: number;
      fillColor: string;
      fillOpacity: number;
      strokeColor: string;
      strokeWeight: number;
    };
  }) => GMarker;
  InfoWindow: new (opts?: { content?: string }) => GInfoWindow;
  OverlayView: new () => GOverlayView;
  SymbolPath: {
    CIRCLE: number;
  };
}

declare global {
  interface Window {
    google?: {
      maps?: GoogleMapsNamespace;
    };
    gm_authFailure?: () => void;
    __rtGoogleMapsCallback?: () => void;
  }
}

type AuthErrorListener = (message: string) => void;
const authErrorListeners = new Set<AuthErrorListener>();
let loadedKey: string | null = null;
let loadPromise: Promise<GoogleMapsNamespace> | null = null;
let authHookInstalled = false;

function installAuthFailureHook(): void {
  if (typeof window === 'undefined' || authHookInstalled) return;
  authHookInstalled = true;
  const prev = window.gm_authFailure;
  window.gm_authFailure = () => {
    const msg =
      'Googleマップの認証に失敗しました。APIキー・HTTPリファラ制限・課金設定を確認してください。';
    for (const listener of authErrorListeners) {
      listener(msg);
    }
    if (typeof prev === 'function') prev();
  };
}

export function subscribeGoogleMapsAuthError(listener: AuthErrorListener): () => void {
  installAuthFailureHook();
  authErrorListeners.add(listener);
  return () => {
    authErrorListeners.delete(listener);
  };
}

export function getEffectiveGoogleMapsKey(userKey?: string): string {
  if (userKey && userKey.trim()) return userKey.trim();
  const envKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  return typeof envKey === 'string' ? envKey.trim() : '';
}

export function hasGoogleMapsKey(userKey?: string): boolean {
  return getEffectiveGoogleMapsKey(userKey).length > 0;
}

export function loadGoogleMapsApi(apiKey: string): Promise<GoogleMapsNamespace> {
  const key = apiKey.trim();
  if (!key) {
    return Promise.reject(new Error('Google Maps API キーが設定されていません。'));
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('ブラウザ環境でのみ利用できます。'));
  }

  installAuthFailureHook();

  // 同一キーで既にロード済みなら即返す
  if (window.google?.maps && loadedKey === key) {
    return Promise.resolve(window.google.maps);
  }
  if (loadPromise && loadedKey === key) {
    return loadPromise;
  }

  // 別キーで読み込み直す場合は旧スクリプトを差し替え
  const existing = document.getElementById('rt-google-maps-sdk');
  if (existing && loadedKey !== key) {
    existing.remove();
    delete window.google;
    loadPromise = null;
  }

  loadedKey = key;
  loadPromise = new Promise<GoogleMapsNamespace>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      loadPromise = null;
      reject(new Error('Googleマップの読み込みがタイムアウトしました。'));
    }, 10_000);

    window.__rtGoogleMapsCallback = () => {
      window.clearTimeout(timeoutId);
      if (window.google?.maps) {
        resolve(window.google.maps);
      } else {
        loadPromise = null;
        reject(new Error('Google Maps API の初期化に失敗しました。'));
      }
    };

    const script = document.createElement('script');
    script.id = 'rt-google-maps-sdk';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      key,
    )}&language=ja&region=JP&callback=__rtGoogleMapsCallback`;
    script.onerror = () => {
      window.clearTimeout(timeoutId);
      loadPromise = null;
      reject(new Error('Googleマップのスクリプト読み込みに失敗しました。ネットワークやAPIキー設定を確認してください。'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}
