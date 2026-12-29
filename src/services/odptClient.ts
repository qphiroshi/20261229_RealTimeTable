import { LINE_BY_ID, LINES } from '../data/tokyoNetwork';
import {
  OdptServiceAlert,
  ServiceType,
  TrainTrip,
} from '../types/transit';

import { calendars, metroLines, parseMetroTrips, type MetroStation, type MetroTrain } from './metroTimetable';
import { feedTime, type FeedTime, type ToeiTrain } from './toeiRealtime';

interface OdptTrainInfoRaw extends FeedTime {
  'odpt:frequency'?: number;
  'odpt:railway'?: string;
  'odpt:trainInformationStatus'?: { ja?: string };
  'odpt:trainInformationText'?: { ja?: string };
}

const PUBLIC_TOEI = 'https://api-public.odpt.org/api/v4/odpt:';

async function fetchRows<T>(url: string): Promise<T[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data.filter(item => item && typeof item === 'object') : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export type MetroConfig = { token: string; proxyUrl: string };
export type MetroFailure = 'auth' | 'network' | 'format' | 'empty' | 'limit';
export const metroErrors: Record<MetroFailure, string> = {
  auth: '認証できません。ODPTトークンと利用権限を確認してください。',
  network: '通信できません。接続を確認して再試行してください。',
  format: '受信データの形式を確認できませんでした。',
  empty: '利用できるデータがありません。',
  limit: 'アクセス上限に達しました。時間をおいて再試行してください。',
};

export function metroConfig(userToken: string, proxyUrl: string): MetroConfig | null {
  const proxy = (typeof proxyUrl === 'string' ? proxyUrl.trim() : '').replace(/\/+$/, '');
  // 端末のキーはODPTにだけ送る。プロキシはサーバー自身のシークレットを利用。
  if (proxy) return { token: '', proxyUrl: proxy };
  const token = (typeof userToken === 'string' && userToken.trim()) || (import.meta.env.DEV ? import.meta.env.VITE_ODPT_TOKEN?.trim() : '');
  return token ? { token, proxyUrl: '' } : null;
}

class MetroError extends Error {
  constructor(readonly reason: MetroFailure) { super(metroErrors[reason]); }
}

function failure(error: unknown): MetroFailure {
  return error instanceof MetroError ? error.reason : 'network';
}

async function metroRows<T>(config: MetroConfig, kind: 'Station' | 'TrainTimetable' | 'TrainInformation',
  signal: AbortSignal, filters: Record<string, string> = {}): Promise<T[]> {
  const url = new URL((config.proxyUrl || 'https://api.odpt.org') + '/api/v4/odpt:' + kind);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new MetroError('format');
  url.searchParams.set('odpt:operator', 'odpt.Operator:TokyoMetro');
  for (const [key, value] of Object.entries(filters)) url.searchParams.set(key, value);
  if (!config.proxyUrl) url.searchParams.set('acl:consumerKey', config.token);
  signal.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, kind === 'TrainTimetable' ? 25000 : 10000);
  try {
    const response = await fetch(url.href, {
      signal: controller.signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if ([401, 403].includes(response.status)) throw new MetroError('auth');
    if (response.status === 429) throw new MetroError('limit');
    if (response.status === 404) throw new MetroError('empty');
    if (!response.ok) throw new MetroError('network');
    const rows = await response.json().catch(() => { throw new MetroError('format'); });
    if (!Array.isArray(rows)) throw new MetroError('format');
    return rows.filter(row => row && typeof row === 'object');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export interface MetroResult {
  trips: Record<string, TrainTrip[]>;
  issue?: MetroFailure;
  fetchedAt: number;
}

export async function fetchOdptMetroTimetables(config: MetroConfig, type: ServiceType, signal: AbortSignal): Promise<MetroResult> {
  const trips: Record<string, TrainTrip[]> = {};
  let stations: MetroStation[] = [];
  let issue: MetroFailure | undefined;
  try {
    stations = await metroRows<MetroStation>(config, 'Station', signal);
  } catch (error) {
    const reason = failure(error);
    if (reason === 'auth' || reason === 'limit') return { trips, issue: reason, fetchedAt: Date.now() };
    // 駅マスターが取得できなくても、既知の駅IDだけで照合できる路線を使う。
  }
  const pending = [...metroLines];
  async function loadLine() {
    while (!signal.aborted && pending.length && issue !== 'auth' && issue !== 'limit') {
      const line = pending.shift()!;
      try {
        const rows = await metroRows<MetroTrain>(config, 'TrainTimetable', signal, {
          'odpt:railway': line.odptRailwayId!, 'odpt:calendar': calendars[type],
        });
        const parsed = parseMetroTrips(line, type, rows, stations);
        if (parsed.length) trips[line.id] = parsed;
        else issue ??= rows.length ? 'format' : 'empty';
      } catch (error) {
        const reason = failure(error);
        if (!issue || reason === 'auth' || reason === 'limit') issue = reason;
      }
    }
  }
  // 全路線分の巨大なJSONをスマホで一度に展開しない。
  await Promise.all([loadLine(), loadLine()]);
  return { trips, issue, fetchedAt: Date.now() };
}

const RAILWAY_ID_TO_LOCAL = new Map<string, string>(
  LINES.filter((l) => l.odptRailwayId).map((l) => [l.odptRailwayId!, l.id]),
);

// 都営は認証不要の専用エンドポイントを使い、利用者のトークンは送らない。
export function fetchOdptTrainPositions(): Promise<ToeiTrain[]> {
  return fetchRows(PUBLIC_TOEI + 'Train?odpt:operator=odpt.Operator:Toei');
}

export async function fetchOdptServiceAlerts(operator: 'Toei', _unusedToken?: string): Promise<OdptServiceAlert[]> {
  const rows = await fetchRows<OdptTrainInfoRaw>(PUBLIC_TOEI + 'TrainInformation?odpt:operator=odpt.Operator:Toei');
  return readAlerts(operator, rows).alerts;
}

export interface MetroOperation {
  alerts: OdptServiceAlert[];
  refreshAfterMs?: number;
  updatedAt?: number;
  expiresAt?: number;
  issue?: MetroFailure;
}

export async function fetchMetroOperation(config: MetroConfig, signal: AbortSignal): Promise<MetroOperation> {
  try {
    const rows = await metroRows<OdptTrainInfoRaw>(config, 'TrainInformation', signal);
    return readAlerts('TokyoMetro', rows);
  } catch (error) {
    return { alerts: [], issue: failure(error) };
  }
}

function readAlerts(operator: 'Toei' | 'TokyoMetro', rows: OdptTrainInfoRaw[]): MetroOperation {
  const alerts: OdptServiceAlert[] = [];
  let refreshAfterMs: number | undefined;
  let updatedAt = 0;
  let expiresAt = 0;
  for (const row of rows) {
    const lineId = RAILWAY_ID_TO_LOCAL.get(row['odpt:railway'] ?? '');
    const time = feedTime(row, Date.now(), 5 * 60000);
    if (!lineId || LINE_BY_ID[lineId].operator !== operator || !time) continue;
    const text = row['odpt:trainInformationText']?.ja ?? '';
    const status = row['odpt:trainInformationStatus']?.ja;
    if (typeof text !== 'string' || (status != null && typeof status !== 'string')) continue;
    if (!text && !status) continue;
    const frequency = row['odpt:frequency'];
    if (typeof frequency === 'number' && frequency > 0) {
      refreshAfterMs = Math.min(refreshAfterMs ?? Infinity, frequency * 1000);
    }
    updatedAt = Math.max(time.updatedAt, updatedAt);
    expiresAt = Math.max(time.expiresAt, expiresAt);
    if (status?.includes('平常') || (!status && (!text || /平常|遅延はありません|遅れはありません/.test(text)))) continue;
    alerts.push({ lineId, operator, status: status || '運行情報', text,
      updatedAt: new Date(time.updatedAt).toISOString(), expiresAt: time.expiresAt });
  }
  return updatedAt ? { alerts, updatedAt, expiresAt, refreshAfterMs } : { alerts, issue: 'empty' };
}
