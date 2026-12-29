import { LINE_BY_ID, LINES } from '../data/tokyoNetwork';
import type { RealtimeTrainPosition, TrainTrip } from '../types/transit';
import { serviceClock } from '../utils/time';

export interface FeedTime {
  'dc:date'?: string;
  'dct:valid'?: string;
}

export interface ToeiTrain extends FeedTime {
  'odpt:railway'?: string;
  'odpt:railDirection'?: string;
  'odpt:trainNumber'?: string;
  'odpt:fromStation'?: string;
  'odpt:toStation'?: string | null;
  'odpt:delay'?: number;
}

export function feedTime(row: FeedTime, now: number, maxAgeMs: number) {
  const updatedAt = Date.parse(row['dc:date'] ?? '');
  const expiresAt = Math.min(updatedAt + maxAgeMs,
    row['dct:valid'] ? Date.parse(row['dct:valid']) : Infinity);
  if (!(updatedAt <= now + 30000 && expiresAt > now)) return null;
  return { updatedAt, expiresAt };
}

const toeiLines = new Map(LINES.filter(l => l.operator === 'Toei').map(l => [l.odptRailwayId, l]));
const outbound = new Set(['Northbound', 'Eastbound', 'InnerLoop']);
const inbound = new Set(['Southbound', 'Westbound', 'OuterLoop']);

// 都営GTFSでは先頭2桁が路線・運転区分、末尾0は枝番なし。浅草線の枝番はAPI側で小文字。
export function toeiTrainNumber(id: string): string | undefined {
  const match = /^[1-4][0-3](\d{4}[A-Z])([0A-Z])$/.exec(id);
  return match ? match[1] + (match[2] === '0' ? '' : match[2].toLowerCase()) : undefined;
}

function stationUri(railway: string, id: string) {
  // 都庁前の本線側と環状部側は配信上は同じ駅。列車の通過時刻で区別する。
  const slug = id.replace(/-loop$/, '').split('-').slice(1).join('');
  return (railway.replace('odpt.Railway:', 'odpt.Station:') + '.' + slug).toLowerCase();
}

function matchStation(trip: TrainTrip, row: ToeiTrain, at: number) {
  const line = LINE_BY_ID[trip.lineId];
  const ids = trip.direction === 'outbound' ? line.stationIds : [...line.stationIds].reverse();
  const first = ids.indexOf(trip.stops[0].stationId);
  const last = ids.indexOf(trip.stops[trip.stops.length - 1].stationId);
  const railway = line.odptRailwayId!;
  const from = row['odpt:fromStation']?.toLowerCase();
  const to = row['odpt:toStation']?.toLowerCase();
  const matches = [];
  for (let i = first; i >= 0 && i <= last; i++) {
    if (stationUri(railway, ids[i]) !== from) continue;
    const end = to ? ids.findIndex((id, j) => j > i && j <= last && stationUri(railway, id) === to) : i;
    if (end < i) continue;
    // 急行の通過駅も前後の停車駅で挟み、配信時刻と大きく食い違う便を除く。
    const before = trip.stops.filter(s => ids.indexOf(s.stationId) <= i).pop();
    const after = trip.stops.find(s => ids.indexOf(s.stationId) >= end);
    // 折返し列車は始発駅で発車の数分前から配信される。
    const leadTime = i === first && !to ? 15 * 60 : 5 * 60;
    if (!before || !after || at < before.arrivalSec - leadTime || at > after.departureSec + 300) continue;
    matches.push({ fromStationId: ids[i], toStationId: to ? ids[end] : null });
  }
  return matches.length === 1 ? matches[0] : null;
}

export function resolveToeiPositions(
  rows: ToeiTrain[], schedules: Record<string, TrainTrip[]>, now: number,
): RealtimeTrainPosition[] {
  const clock = serviceClock(new Date(now));
  const matches = new Map<string, RealtimeTrainPosition | null>();
  for (const row of rows) {
    if (typeof row['odpt:fromStation'] !== 'string' ||
        typeof row['odpt:railDirection'] !== 'string' ||
        (row['odpt:toStation'] != null && typeof row['odpt:toStation'] !== 'string')) continue;
    const line = toeiLines.get(row['odpt:railway']);
    const trainNumber = row['odpt:trainNumber'];
    const time = feedTime(row, now, 120000);
    const delaySec = row['odpt:delay'];
    if (!line || !trainNumber || !time || typeof delaySec !== 'number' || !Number.isFinite(delaySec)) continue;
    const stamp = serviceClock(new Date(time.updatedAt));
    if (stamp.key !== clock.key) continue;
    const dir = row['odpt:railDirection'].split(':').pop() ?? '';
    const direction = outbound.has(dir) ? 'outbound' : inbound.has(dir) ? 'inbound' : null;
    const trips = (schedules[line.id] ?? []).filter(t =>
      t.serviceType === clock.serviceType && t.direction === direction && t.odptTrainNumber === trainNumber);
    if (trips.length !== 1) continue;
    const trip = trips[0];
    const station = matchStation(trip, row, stamp.seconds - delaySec);
    if (!station) continue;
    const tripId = trip.tripId;
    matches.set(tripId, matches.has(tripId) ? null : {
      tripId, trainNumber, lineId: line.id, ...station, delaySec, source: 'odpt', ...time,
    });
  }
  return [...matches.values()].filter((p): p is RealtimeTrainPosition => p !== null);
}
