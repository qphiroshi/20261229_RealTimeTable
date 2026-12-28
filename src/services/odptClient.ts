import { LINE_BY_ID, LINES, STATION_BY_ID } from '../data/tokyoNetwork';
import {
  Direction,
  OdptServiceAlert,
  OperatorId,
  RealtimeTrainPosition,
  ServiceType,
  TrainTrip,
  TrainType,
  TripStop,
} from '../types/transit';

// ODPT（公共交通オープンデータセンター）API クライアント
// アクセストークン未設定時はネットワークアクセスせず、内蔵ダイヤ＋GPS推定へシームレスにフォールバックする

interface OdptTrainRaw {
  'owl:sameAs'?: string;
  'odpt:operator'?: string;
  'odpt:railway'?: string;
  'odpt:trainNumber'?: string;
  'odpt:fromStation'?: string;
  'odpt:toStation'?: string | null;
  'odpt:delay'?: number;
  'dc:date'?: string;
}

interface OdptTrainInfoRaw {
  'odpt:operator'?: string;
  'odpt:railway'?: string;
  'odpt:trainInformationStatus'?: { ja?: string };
  'odpt:trainInformationText'?: { ja?: string };
  'dc:date'?: string;
}

const CACHE_TTL_MS = 30_000;

let trainCache: { timestamp: number; data: RealtimeTrainPosition[] } | null = null;
let alertCache: { timestamp: number; data: OdptServiceAlert[] } | null = null;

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

const OPERATOR_URI_TO_ID: Record<string, OperatorId> = {
  'odpt.Operator:Toei': 'Toei',
  'odpt.Operator:TokyoMetro': 'TokyoMetro',
};

export async function fetchOdptTrainPositions(
  userToken?: string,
  proxyUrl?: string,
): Promise<RealtimeTrainPosition[]> {
  const token = getEffectiveToken(userToken);
  if (!token) return [];

  if (trainCache && Date.now() - trainCache.timestamp < CACHE_TTL_MS) {
    return trainCache.data;
  }

  const baseUrl = buildBaseUrl(proxyUrl);
  const operators = ['odpt.Operator:Toei', 'odpt.Operator:TokyoMetro'];
  const positions: RealtimeTrainPosition[] = [];

  for (const op of operators) {
    try {
      const url = `${baseUrl}/api/v4/odpt:Train?odpt:operator=${encodeURIComponent(op)}&acl:consumerKey=${encodeURIComponent(token)}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const items = (await res.json()) as OdptTrainRaw[];
      for (const item of items) {
        const localLineId = item['odpt:railway'] ? RAILWAY_ID_TO_LOCAL.get(item['odpt:railway']) : undefined;
        if (!localLineId || !item['odpt:trainNumber'] || !item['odpt:fromStation']) continue;
        positions.push({
          trainNumber: item['odpt:trainNumber'],
          lineId: localLineId,
          fromStationId: item['odpt:fromStation'],
          toStationId: item['odpt:toStation'] ?? null,
          delaySec: item['odpt:delay'] ?? 0,
          source: 'odpt',
          updatedAt: Date.now(),
        });
      }
    } catch (err) {
      console.warn('ODPT 在線情報取得エラー（内蔵推定へフォールバック）:', err);
    }
  }

  trainCache = { timestamp: Date.now(), data: positions };
  return positions;
}

export async function fetchOdptServiceAlerts(
  userToken?: string,
  proxyUrl?: string,
): Promise<OdptServiceAlert[]> {
  const token = getEffectiveToken(userToken);
  if (!token) return [];

  if (alertCache && Date.now() - alertCache.timestamp < CACHE_TTL_MS) {
    return alertCache.data;
  }

  const baseUrl = buildBaseUrl(proxyUrl);
  const operators = ['odpt.Operator:Toei', 'odpt.Operator:TokyoMetro'];
  const alerts: OdptServiceAlert[] = [];

  for (const op of operators) {
    try {
      const url = `${baseUrl}/api/v4/odpt:TrainInformation?odpt:operator=${encodeURIComponent(op)}&acl:consumerKey=${encodeURIComponent(token)}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const items = (await res.json()) as OdptTrainInfoRaw[];
      for (const item of items) {
        const localLineId = item['odpt:railway'] ? RAILWAY_ID_TO_LOCAL.get(item['odpt:railway']) : undefined;
        const operatorId = item['odpt:operator'] ? OPERATOR_URI_TO_ID[item['odpt:operator']] : undefined;
        if (!localLineId || !operatorId) continue;
        alerts.push({
          lineId: localLineId,
          operator: operatorId,
          status: item['odpt:trainInformationStatus']?.ja ?? '平常運転',
          text: item['odpt:trainInformationText']?.ja ?? '現在、平常通り運転しています。',
          updatedAt: item['dc:date'] ?? new Date().toISOString(),
        });
      }
    } catch (err) {
      console.warn('ODPT 運行情報取得エラー:', err);
    }
  }

  alertCache = { timestamp: Date.now(), data: alerts };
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
