import { LINE_BY_ID, LINES, STATION_BY_ID } from '../data/tokyoNetwork';
import {
  Direction,
  OdptServiceAlert,
  ServiceType,
  TrainTrip,
  TrainType,
  TripStop,
} from '../types/transit';

import { feedTime, type FeedTime, type ToeiTrain } from './toeiRealtime';

interface OdptTrainInfoRaw extends FeedTime {
  'odpt:operator'?: string;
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

function buildBaseUrl(proxyUrl?: string): string {
  if (proxyUrl && proxyUrl.trim()) {
    return proxyUrl.trim().replace(/\/+$/, '');
  }
  // 開発サーバー時は Vite プロキシ /api/odpt を経由して CORS を回避
  if (import.meta.env.DEV) {
    return '/api/odpt';
  }
  return 'https://api.odpt.org';
}

function getEffectiveToken(userToken?: string): string {
  if (userToken && userToken.trim()) return userToken.trim();
  const envToken = import.meta.env.VITE_ODPT_TOKEN;
  return typeof envToken === 'string' ? envToken.trim() : '';
}

export function hasOdptToken(userToken?: string): boolean {
  return getEffectiveToken(userToken).length > 0;
}

const RAILWAY_ID_TO_LOCAL = new Map<string, string>(
  LINES.filter((l) => l.odptRailwayId).map((l) => [l.odptRailwayId!, l.id]),
);

// 都営は認証不要の専用エンドポイントを使い、利用者のトークンは送らない。
export function fetchOdptTrainPositions(): Promise<ToeiTrain[]> {
  return fetchRows(PUBLIC_TOEI + 'Train?odpt:operator=odpt.Operator:Toei');
}

export async function fetchOdptServiceAlerts(
  operator: 'Toei' | 'TokyoMetro', userToken?: string, proxyUrl?: string,
): Promise<OdptServiceAlert[]> {
  const token = getEffectiveToken(userToken);
  if (operator !== 'Toei' && !token) return [];
  const url = operator === 'Toei'
    ? PUBLIC_TOEI + 'TrainInformation?odpt:operator=odpt.Operator:Toei'
    : buildBaseUrl(proxyUrl) + '/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:TokyoMetro&acl:consumerKey=' + encodeURIComponent(token);
  const rows = await fetchRows<OdptTrainInfoRaw>(url);
  const alerts: OdptServiceAlert[] = [];
  for (const row of rows) {
    const lineId = RAILWAY_ID_TO_LOCAL.get(row['odpt:railway'] ?? '');
    const time = feedTime(row, Date.now(), 5 * 60000);
    if (!lineId || LINE_BY_ID[lineId].operator !== operator || !time) continue;
    const text = row['odpt:trainInformationText']?.ja ?? '';
    const status = row['odpt:trainInformationStatus']?.ja;
    if (typeof text !== 'string' || (status != null && typeof status !== 'string')) continue;
    if (status?.includes('平常') || (!status && (!text || /平常|遅延はありません|遅れはありません/.test(text)))) continue;
    alerts.push({ lineId, operator, status: status || '運行情報', text,
      updatedAt: new Date(time.updatedAt).toISOString(), expiresAt: time.expiresAt });
  }
  return alerts;
}

// ODPT TrainTimetable API から東京メトロ全9路線の公式ダイヤを取得する
interface OdptTrainTimetableRaw {
  'owl:sameAs'?: string;
  'odpt:railway'?: string;
  'odpt:calendar'?: string;
  'odpt:trainNumber'?: string;
  'odpt:trainType'?: string;
  'odpt:destinationStation'?: string[];
  'odpt:trainTimetableObject'?: {
    'odpt:departureTime'?: string;
    'odpt:arrivalTime'?: string;
    'odpt:departureStation'?: string;
    'odpt:arrivalStation'?: string;
  }[];
}

function parseHmToSec(hm: string | undefined): number | null {
  if (!hm) return null;
  const parts = hm.split(':');
  if (parts.length < 2) return null;
  const hh = Number(parts[0]);
  const mm = Number(parts[1]);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
  // 深夜0〜3時台は24〜27時台として扱う
  const adjustedHour = hh < 3 ? hh + 24 : hh;
  return adjustedHour * 3600 + mm * 60;
}

function mapOdptTrainType(uri: string | undefined): { type: TrainType; name: string } {
  if (!uri) return { type: 'local', name: '各駅停車' };
  if (uri.includes('RapidExpress')) return { type: 'rapid_express', name: '快速急行' };
  if (uri.includes('CommuterRapid')) return { type: 'commuter_rapid', name: '通勤快速' };
  if (uri.includes('Express')) return { type: 'express', name: '急行' };
  if (uri.includes('Rapid')) return { type: 'rapid', name: '快速' };
  return { type: 'local', name: '各駅停車' };
}

function buildStationSuffixMap(lineId: string): Map<string, string> {
  const line = LINE_BY_ID[lineId];
  const map = new Map<string, string>();
  if (!line) return map;
  for (const stId of line.stationIds) {
    const st = STATION_BY_ID[stId];
    if (!st) continue;
    // id は "maru-ikebukuro" の形式なのでハイフン以降を正規化比較キーとして登録
    const slug = stId.split('-').slice(1).join('').toLowerCase();
    map.set(slug, stId);
  }
  return map;
}

export async function fetchOdptMetroTimetables(
  userToken: string | undefined,
  proxyUrl: string | undefined,
  serviceType: ServiceType,
): Promise<Record<string, TrainTrip[]>> {
  const token = getEffectiveToken(userToken);
  if (!token) return {};

  const baseUrl = buildBaseUrl(proxyUrl);
  const calendarUri =
    serviceType === 'weekday' ? 'odpt.Calendar:Weekday' : 'odpt.Calendar:SaturdayHoliday';
  const grouped: Record<string, TrainTrip[]> = {};

  try {
    const url = `${baseUrl}/api/v4/odpt:TrainTimetable?odpt:operator=odpt.Operator:TokyoMetro&odpt:calendar=${encodeURIComponent(calendarUri)}&acl:consumerKey=${encodeURIComponent(token)}`;
    const res = await fetch(url);
    if (!res.ok) return {};
    const items = (await res.json()) as OdptTrainTimetableRaw[];

    const suffixMaps = new Map<string, Map<string, string>>();

    for (const item of items) {
      const localLineId = item['odpt:railway'] ? RAILWAY_ID_TO_LOCAL.get(item['odpt:railway']) : undefined;
      if (!localLineId) continue;
      const line = LINE_BY_ID[localLineId];
      if (!line) continue;

      let sMap = suffixMaps.get(localLineId);
      if (!sMap) {
        sMap = buildStationSuffixMap(localLineId);
        suffixMaps.set(localLineId, sMap);
      }

      const rawStops = item['odpt:trainTimetableObject'] ?? [];
      const stops: TripStop[] = [];
      const lineIndices: number[] = [];

      for (const obj of rawStops) {
        const stUri = obj['odpt:departureStation'] ?? obj['odpt:arrivalStation'];
        if (!stUri) continue;
        const rawSlug = stUri.split('.').pop()?.toLowerCase() ?? '';
        const localStId = sMap.get(rawSlug);
        if (!localStId) continue;

        const depSec = parseHmToSec(obj['odpt:departureTime'] ?? obj['odpt:arrivalTime']);
        const arrSec = parseHmToSec(obj['odpt:arrivalTime'] ?? obj['odpt:departureTime']);
        if (depSec === null || arrSec === null) continue;

        const idx = line.stationIds.indexOf(localStId);
        if (idx === -1) continue;
        stops.push({ stationId: localStId, arrivalSec: arrSec, departureSec: depSec });
        lineIndices.push(idx);
      }

      if (stops.length < 2) continue;
      const direction: Direction = lineIndices[lineIndices.length - 1] >= lineIndices[0] ? 'outbound' : 'inbound';
      const mappedType = mapOdptTrainType(item['odpt:trainType']);
      const destUri = item['odpt:destinationStation']?.[0];
      const destSlug = destUri?.split('.').pop()?.toLowerCase() ?? '';
      const destLocalId = sMap.get(destSlug);
      const destName = destLocalId
        ? STATION_BY_ID[destLocalId]?.name ?? ''
        : STATION_BY_ID[stops[stops.length - 1].stationId]?.name ?? '';

      const trip: TrainTrip = {
        tripId: `odpt-${serviceType}-${item['owl:sameAs'] ?? item['odpt:trainNumber'] ?? Math.random()}`,
        trainNumber: item['odpt:trainNumber'] ?? '',
        odptTrainNumber: item['odpt:trainNumber'],
        lineId: localLineId,
        direction,
        directionLabel: direction === 'outbound' ? `${destName}方面` : `${destName}方面`,
        trainType: mappedType.type,
        trainTypeName: mappedType.name,
        destinationName: destName,
        carCount: line.defaultCarCount,
        stops,
        serviceType,
        timetableSource: 'odpt-real',
      };

      if (!grouped[localLineId]) grouped[localLineId] = [];
      grouped[localLineId].push(trip);
    }
  } catch (err) {
    console.warn('ODPT メトロ時刻表取得エラー（目安ダイヤで継続します）:', err);
  }

  return grouped;
}
