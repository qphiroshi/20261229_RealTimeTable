import { resolveToeiPositions, toeiTrainNumber, type ToeiTrain } from './toeiRealtime';
import { getTripsByLine } from '../data/timetableGenerator';
import {
  Direction,
  RealtimeTrainPosition,
  ServiceType,
  TimetableSource,
  TrainTrip,
  TrainType,
  TripStop,
} from '../types/transit';

// build-toei-gtfs.mjs が出力するコンパクト JSON の型
export type CompactGtfsTripTuple = [
  string, // tripId
  0 | 1, // direction (0 = outbound, 1 = inbound)
  'L' | 'A' | 'E' | 'R', // trainTypeCode
  string, // headsign
  [number, number, number][], // [stationIdx, arrivalSec, departureSec][]
];

export interface ToeiGtfsLineData {
  stationIds: string[];
  carCount: number;
  outboundLabel: string;
  inboundLabel: string;
  weekday: CompactGtfsTripTuple[];
  holiday: CompactGtfsTripTuple[];
}

export interface ToeiGtfsPayload {
  source: string;
  attribution: string;
  feedVersion: string;
  validFrom: string;
  validTo: string;
  generatedAt: string;
  lines: Record<string, ToeiGtfsLineData>;
}

export interface RealTimetableMeta {
  gtfsLoaded: boolean;
  gtfsLineIds: string[];
  gtfsFeedVersion?: string;
  gtfsAttribution?: string;
  odptLineIds: string[];
  version: number;
}

const TYPE_MAP: Record<string, { type: TrainType; name: string }> = {
  L: { type: 'local', name: '各駅停車' },
  A: { type: 'airport_rapid', name: 'エアポート快特' },
  E: { type: 'express', name: '急行' },
  R: { type: 'rapid', name: '快速' },
};

const gtfsTripsStore: Record<ServiceType, Record<string, TrainTrip[]>> = {
  weekday: {},
  holiday: {},
};

const odptTripsStore: Record<ServiceType, Record<string, TrainTrip[]>> = {
  weekday: {},
  holiday: {},
};

const effectiveCache: Partial<Record<ServiceType, { version: number; map: Record<string, TrainTrip[]> }>> = {};

let gtfsLoaded = false;
let gtfsFeedVersion: string | undefined;
let gtfsAttribution: string | undefined;
let gtfsLoadPromise: Promise<boolean> | null = null;
let storeVersion = 0;

const listeners = new Set<() => void>();

function notifyListeners() {
  storeVersion++;
  delete effectiveCache.weekday;
  delete effectiveCache.holiday;
  for (const fn of listeners) {
    fn();
  }
}

export function subscribeRealTimetable(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getRealTimetableVersion(): number {
  return storeVersion;
}

export function getRealTimetableMeta(): RealTimetableMeta {
  const gtfsLineIds = Object.keys(gtfsTripsStore.weekday);
  const odptLineIds = Array.from(
    new Set([...Object.keys(odptTripsStore.weekday), ...Object.keys(odptTripsStore.holiday)]),
  );
  return {
    gtfsLoaded,
    gtfsLineIds,
    gtfsFeedVersion,
    gtfsAttribution,
    odptLineIds,
    version: storeVersion,
  };
}

function hydrateLineTuples(
  lineId: string,
  lineData: ToeiGtfsLineData,
  serviceType: ServiceType,
): TrainTrip[] {
  const tuples = serviceType === 'weekday' ? lineData.weekday : lineData.holiday;
  const trips: TrainTrip[] = [];

  for (const [tripId, dirNum, typeCode, headsign, rawStops] of tuples) {
    if (!rawStops || rawStops.length < 2) continue;
    const direction: Direction = dirNum === 0 ? 'outbound' : 'inbound';
    const mappedType = TYPE_MAP[typeCode] ?? TYPE_MAP.L;
    const stops: TripStop[] = rawStops.map(([stationIdx, arrivalSec, departureSec]) => ({
      stationId: lineData.stationIds[stationIdx],
      arrivalSec,
      departureSec,
    }));
    if (stops.some((s) => !s.stationId)) continue;

    trips.push({
      tripId: `gtfs-${serviceType}-${lineId}-${tripId}`,
      trainNumber: tripId,
      odptTrainNumber: toeiTrainNumber(tripId),
      lineId,
      direction,
      directionLabel: dirNum === 0 ? lineData.outboundLabel : lineData.inboundLabel,
      trainType: mappedType.type,
      trainTypeName: mappedType.name,
      destinationName: headsign || (dirNum === 0 ? lineData.outboundLabel : lineData.inboundLabel),
      carCount: lineData.carCount,
      stops,
      serviceType,
      timetableSource: 'gtfs-real',
    });
  }

  trips.sort((a, b) => a.stops[0].departureSec - b.stops[0].departureSec);
  return trips;
}

// テスト・ブラウザ共通：GTFS JSON ペイロードをストアへ反映する
export function hydrateToeiGtfsPayload(payload: ToeiGtfsPayload): void {
  const nextWeekday: Record<string, TrainTrip[]> = {};
  const nextHoliday: Record<string, TrainTrip[]> = {};

  for (const [lineId, lineData] of Object.entries(payload.lines)) {
    nextWeekday[lineId] = hydrateLineTuples(lineId, lineData, 'weekday');
    nextHoliday[lineId] = hydrateLineTuples(lineId, lineData, 'holiday');
  }

  gtfsTripsStore.weekday = nextWeekday;
  gtfsTripsStore.holiday = nextHoliday;
  gtfsLoaded = true;
  gtfsFeedVersion = payload.feedVersion;
  gtfsAttribution = payload.attribution;
  notifyListeners();
}

// テスト用リセットヘルパー
export function resetRealTimetableStore(): void {
  gtfsTripsStore.weekday = {};
  gtfsTripsStore.holiday = {};
  odptTripsStore.weekday = {};
  odptTripsStore.holiday = {};
  liveByTrip.clear();
  gtfsLoaded = false;
  gtfsFeedVersion = undefined;
  gtfsAttribution = undefined;
  gtfsLoadPromise = null;
  notifyListeners();
}

// ブラウザ起動時に public/data/toei-gtfs-timetable.json を非同期読み込みする
export async function loadToeiGtfsTimetable(): Promise<boolean> {
  if (gtfsLoaded) return true;
  if (gtfsLoadPromise) return gtfsLoadPromise;

  gtfsLoadPromise = (async () => {
    try {
      const res = await fetch('/data/toei-gtfs-timetable.json');
      if (!res.ok) return false;
      const payload = (await res.json()) as ToeiGtfsPayload;
      if (!payload || !payload.lines) return false;
      hydrateToeiGtfsPayload(payload);
      return true;
    } catch (err) {
      console.warn('都営GTFS公式ダイヤの読み込みに失敗しました（目安ダイヤで継続します）:', err);
      return false;
    } finally {
      gtfsLoadPromise = null;
    }
  })();

  return gtfsLoadPromise;
}

export function setOdptLineTimetables(
  serviceType: ServiceType,
  tripsByLine: Record<string, TrainTrip[]>,
): void {
  // 部分的な取得失敗でも前回のダイヤを残さない。
  const next: Record<string, TrainTrip[]> = {};
  for (const [lineId, trips] of Object.entries(tripsByLine)) {
    if (trips.length) next[lineId] = [...trips].sort(
      (a, b) => a.stops[0].departureSec - b.stops[0].departureSec,
    );
  }
  odptTripsStore[serviceType] = next;
  notifyListeners();
}

export function clearOdptTimetables(): void {
  if (
    Object.keys(odptTripsStore.weekday).length === 0 &&
    Object.keys(odptTripsStore.holiday).length === 0
  ) {
    return;
  }
  odptTripsStore.weekday = {};
  odptTripsStore.holiday = {};
  notifyListeners();
}

export function getLineTimetableSource(
  lineId: string,
  serviceType: ServiceType = 'weekday',
): TimetableSource {
  if (odptTripsStore[serviceType][lineId]?.length) return 'odpt-real';
  if (gtfsTripsStore[serviceType][lineId]?.length) return 'gtfs-real';
  return 'estimated';
}

let liveByTrip = new Map<string, RealtimeTrainPosition>();

export function matchToeiFeed(rows: ToeiTrain[], type: ServiceType, now: number) {
  return resolveToeiPositions(rows, gtfsTripsStore[type], now);
}

export function livePositionFor(trip: TrainTrip) {
  return liveByTrip.get(trip.tripId);
}

export function setLivePositions(positions: RealtimeTrainPosition[]) {
  const next = new Map<string, RealtimeTrainPosition>();
  for (const position of positions) {
    if (position.tripId) next.set(position.tripId, position);
  }
  const changed = next.size !== liveByTrip.size ||
    [...next].some(([key, p]) => {
      const prev = liveByTrip.get(key);
      return !prev || p.delaySec !== prev.delaySec || p.fromStationId !== prev.fromStationId ||
        p.toStationId !== prev.toStationId;
    });
  liveByTrip = next;
  if (changed) notifyListeners();
}

function applyDelay(trip: TrainTrip): TrainTrip {
  const live = livePositionFor(trip);
  if (!live) return trip;
  const { delaySec } = live;
  return {
    ...trip, scheduledStops: trip.stops, liveDelaySec: delaySec,
    stops: delaySec === 0 ? trip.stops : trip.stops.map(stop => ({
      ...stop, arrivalSec: stop.arrivalSec + delaySec, departureSec: stop.departureSec + delaySec,
    })),
  };
}

// 優先順位: ① ODPT実ダイヤ → ② 都営GTFS実ダイヤ → ③ 内蔵目安ダイヤ
export function getEffectiveTripsByLine(serviceType: ServiceType): Record<string, TrainTrip[]> {
  const cached = effectiveCache[serviceType];
  if (cached && cached.version === storeVersion) {
    return cached.map;
  }

  const estimated = getTripsByLine(serviceType);
  const merged: Record<string, TrainTrip[]> = { ...estimated };

  for (const [lineId, trips] of Object.entries(gtfsTripsStore[serviceType])) {
    if (trips.length > 0) merged[lineId] = trips.map(applyDelay);
  }
  for (const [lineId, trips] of Object.entries(odptTripsStore[serviceType])) {
    if (trips.length > 0) merged[lineId] = trips;
  }

  effectiveCache[serviceType] = { version: storeVersion, map: merged };
  return merged;
}
