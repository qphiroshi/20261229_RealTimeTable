import { AppSettings, CarGuidance, FavoriteRoute, UserCrowdLog } from '../types/transit';

// LocalStorage キー定義（個人データをブラウザに安全保存）
const KEYS = {
  settings: 'rt-timetable:settings:v1',
  favorites: 'rt-timetable:favorites:v1',
  customGuidances: 'rt-timetable:car-guidances:v1',
  crowdLogs: 'rt-timetable:crowd-logs:v1',
};

export const DEFAULT_SETTINGS: AppSettings = {
  odptToken: '',
  odptProxyUrl: '',
  googleMapsApiKey: '',
  mapProvider: 'gsi',
  walkOffsetMin: 0,
  autoDetectBoarding: true,
  alightAlertEnabled: true,
  theme: 'dark',
};

export const DEFAULT_FAVORITES: FavoriteRoute[] = [
  {
    id: 'fav-ochiai-meguro',
    label: '落合南長崎 → 目黒',
    originGroupId: 'ochiai-minami-nagasaki',
    destinationGroupId: 'meguro',
    preferredExitId: 'meguro-central',
  },
  {
    id: 'fav-higashinagasaki-omiya',
    label: '東長崎 → 大宮',
    originGroupId: 'higashi-nagasaki',
    destinationGroupId: 'omiya',
    preferredExitId: 'omiya-central-south',
  },
];

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('LocalStorage 保存失敗:', err);
  }
}

export function loadSettings(): AppSettings {
  const data = { ...DEFAULT_SETTINGS, ...safeReadJson<Partial<AppSettings>>(KEYS.settings, {}) };
  if (typeof data.odptToken !== 'string') data.odptToken = '';
  if (typeof data.odptProxyUrl !== 'string') data.odptProxyUrl = '';
  return data;
}

export function saveSettings(settings: AppSettings): void {
  safeWriteJson(KEYS.settings, settings);
}

export function loadFavorites(): FavoriteRoute[] {
  const list = safeReadJson<FavoriteRoute[]>(KEYS.favorites, DEFAULT_FAVORITES);
  return Array.isArray(list) && list.length > 0 ? list : DEFAULT_FAVORITES;
}

export function saveFavorites(favorites: FavoriteRoute[]): void {
  safeWriteJson(KEYS.favorites, favorites);
}

export function loadCustomGuidances(): Record<string, CarGuidance> {
  return safeReadJson<Record<string, CarGuidance>>(KEYS.customGuidances, {});
}

export function saveCustomGuidances(map: Record<string, CarGuidance>): void {
  safeWriteJson(KEYS.customGuidances, map);
}

export function loadCrowdLogs(): UserCrowdLog[] {
  return safeReadJson<UserCrowdLog[]>(KEYS.crowdLogs, []);
}

export function saveCrowdLogs(logs: UserCrowdLog[]): void {
  safeWriteJson(KEYS.crowdLogs, logs.slice(-200));
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  settings: Omit<AppSettings, 'odptToken' | 'googleMapsApiKey'>;
  favorites: FavoriteRoute[];
  customGuidances: Record<string, CarGuidance>;
  crowdLogs: UserCrowdLog[];
}

export function exportUserData(): string {
  const settings = loadSettings();
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      odptProxyUrl: settings.odptProxyUrl,
      mapProvider: settings.mapProvider,
      walkOffsetMin: settings.walkOffsetMin,
      autoDetectBoarding: settings.autoDetectBoarding,
      alightAlertEnabled: settings.alightAlertEnabled,
      theme: settings.theme,
    },
    favorites: loadFavorites(),
    customGuidances: loadCustomGuidances(),
    crowdLogs: loadCrowdLogs(),
  };
  return JSON.stringify(payload, null, 2);
}

export function importUserData(jsonText: string): {
  favorites: FavoriteRoute[];
  customGuidances: Record<string, CarGuidance>;
  crowdLogs: UserCrowdLog[];
} {
  const parsed = JSON.parse(jsonText) as Partial<BackupPayload>;
  const favorites = Array.isArray(parsed.favorites) ? parsed.favorites : loadFavorites();
  const customGuidances =
    parsed.customGuidances && typeof parsed.customGuidances === 'object'
      ? parsed.customGuidances
      : loadCustomGuidances();
  const crowdLogs = Array.isArray(parsed.crowdLogs) ? parsed.crowdLogs : loadCrowdLogs();

  saveFavorites(favorites);
  saveCustomGuidances(customGuidances);
  saveCrowdLogs(crowdLogs);
  if (parsed.settings) {
    const current = loadSettings();
    // 手元の認証情報はバックアップの内容で上書きしない。
    saveSettings({ ...current, ...parsed.settings,
      odptToken: current.odptToken, googleMapsApiKey: current.googleMapsApiKey,
    });
  }

  return { favorites, customGuidances, crowdLogs };
}
