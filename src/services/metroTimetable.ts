import { LINES, STATION_BY_ID } from '../data/tokyoNetwork';
import type { Line, ServiceType, TrainTrip, TrainType, TripStop } from '../types/transit';

export const metroLines = LINES.filter(line => line.operator === 'TokyoMetro');
export const calendars = { weekday: 'odpt.Calendar:Weekday', holiday: 'odpt.Calendar:SaturdayHoliday' };

export interface MetroStation {
  'owl:sameAs'?: string;
  'odpt:stationCode'?: string;
  'dc:title'?: string;
}

interface StopRow {
  'odpt:departureTime'?: string;
  'odpt:arrivalTime'?: string;
  'odpt:departureStation'?: string;
  'odpt:arrivalStation'?: string;
}

export interface MetroTrain {
  'owl:sameAs'?: string;
  'odpt:railway'?: string;
  'odpt:calendar'?: string;
  'odpt:trainNumber'?: string;
  'odpt:trainType'?: string;
  'odpt:destinationStation'?: string[];
  'odpt:carComposition'?: number;
  'odpt:trainTimetableObject'?: StopRow[];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const normalizeName = (s: string) => s.replace(/[ヶケ]/g, 'ケ').replace(/[〈（(].*$/, '');

// 同名の乗換駅は路線ごとに別ID。公式駅コードを優先し、表記揺れは駅名とローマ字で補う。
export function metroStationIndex(line: Line, rows: MetroStation[]) {
  const ids = new Map<string, string>();
  const prefix = line.odptRailwayId!.replace('odpt.Railway:', 'odpt.Station:') + '.';
  const stations = line.stationIds.map(id => STATION_BY_ID[id]);
  for (const station of stations) {
    ids.set(slug(prefix + station.id.split('-').slice(1).join('')), station.id);
  }
  for (const row of rows) {
    const uri = row['owl:sameAs'];
    if (typeof uri !== 'string' || !uri.startsWith(prefix)) continue;
    const code = row['odpt:stationCode'];
    const name = row['dc:title'];
    const found = (typeof code === 'string' && stations.find(s => s.code && slug(s.code) === slug(code)))
      || (typeof name === 'string' && stations.find(s => normalizeName(s.name) === normalizeName(name)));
    if (found) ids.set(slug(uri), found.id);
  }
  return ids;
}

function seconds(value: string | undefined) {
  if (typeof value !== 'string' || !/^(?:[01]?\d|2[0-6]):[0-5]\d(?::[0-5]\d)?$/.test(value)) return null;
  const [hh, mm, ss = 0] = value.split(':').map(Number);
  return (hh < 3 ? hh + 24 : hh) * 3600 + mm * 60 + ss;
}

const trainTypes: Record<string, [TrainType, string]> = {
  Local: ['local', '各駅停車'], Rapid: ['rapid', '快速'], CommuterRapid: ['commuter_rapid', '通勤快速'],
  Express: ['express', '急行'], CommuterExpress: ['express', '通勤急行'],
  RapidExpress: ['rapid_express', '快速急行'], SemiExpress: ['express', '準急'],
  LimitedExpress: ['express', '特急'], F_Liner: ['express', 'Fライナー'],
};

const destinations: Record<string, string> = {
  Hanno: '飯能', Kotesashi: '小手指', Tokorozawa: '所沢', ShinrinKoen: '森林公園', Kawagoeshi: '川越市',
  MotomachiChukagai: '元町・中華街', Yokohama: '横浜', Hiyoshi: '日吉', ShinYokohama: '新横浜',
  MusashiKosugi: '武蔵小杉', UrawaMisono: '浦和美園', Hatogaya: '鳩ヶ谷',
  MinamiKurihashi: '南栗橋', Kuki: '久喜', KitaKoshigaya: '北越谷', TobuDobutsuKoen: '東武動物公園',
  ChuoRinkan: '中央林間', Nagatsuta: '長津田', Saginuma: '鷺沼', Mitaka: '三鷹', ToyoKatsutadai: '東葉勝田台',
  Tsudanuma: '津田沼', Abiko: '我孫子', Toride: '取手', Kashiwa: '柏', HonAtsugi: '本厚木',
  Isehara: '伊勢原', Karakida: '唐木田', Honancho: '方南町',
};

export function parseMetroTrips(line: Line, serviceType: ServiceType, rows: MetroTrain[], stations: MetroStation[]) {
  const ids = metroStationIndex(line, stations);
  const trips = new Map<string, TrainTrip>();
  const indices = new Map(line.stationIds.map((id, i) => [id, i]));
  trains: for (const row of rows) {
    const calendar = row['odpt:calendar'];
    if (row['odpt:railway'] !== line.odptRailwayId || (calendar && calendar !== calendars[serviceType])) continue;
    const objects = row['odpt:trainTimetableObject'];
    if (!Array.isArray(objects)) continue;
    const stops: TripStop[] = [];
    let sign = 0;
    let outside = false;
    for (const obj of objects) {
      const uri = obj?.['odpt:departureStation'] ?? obj?.['odpt:arrivalStation'];
      if (typeof uri !== 'string') continue trains;
      const stationId = ids.get(slug(uri));
      if (!stationId) {
        // 直通先は区間外。途中の未知の駅を通過駅として表示しない。
        if (uri.startsWith(line.odptRailwayId!.replace('odpt.Railway:', 'odpt.Station:') + '.')) continue trains;
        if (stops.length) outside = true;
        continue;
      }
      if (outside) continue trains;
      const arr = seconds(obj['odpt:arrivalTime'] ?? obj['odpt:departureTime']);
      const dep = seconds(obj['odpt:departureTime'] ?? obj['odpt:arrivalTime']);
      if (arr === null || dep === null || dep < arr) continue trains;
      const prev = stops.at(-1);
      if (prev && arr < prev.departureSec) continue trains;
      if (prev?.stationId === stationId) {
        prev.departureSec = dep;
        continue;
      }
      if (prev) {
        const delta = Math.sign(indices.get(stationId)! - indices.get(prev.stationId)!);
        if (sign && delta !== sign) continue trains;
        sign = delta;
      }
      stops.push({ stationId, arrivalSec: arr, departureSec: dep });
    }
    if (stops.length < 2) continue;
    const trainNumber = row['odpt:trainNumber'];
    if (typeof trainNumber !== 'string' || !trainNumber) continue;
    const key = row['owl:sameAs'] || [trainNumber, stops[0].stationId, stops[0].departureSec].join('-');
    const tripId = 'odpt-' + serviceType + '-' + line.id + '-' + key;
    const kind = row['odpt:trainType'];
    const [trainType, trainTypeName] = trainTypes[typeof kind === 'string' ? kind.split('.').pop()! : '']
      ?? ['local', '種別不明'];
    const dest = row['odpt:destinationStation']?.[0];
    const last = STATION_BY_ID[stops.at(-1)!.stationId].name;
    const local = typeof dest === 'string' && ids.get(slug(dest));
    const namedDestination = local ? STATION_BY_ID[local].name : typeof dest === 'string'
      ? destinations[dest.split('.').pop()!] : last;
    const destinationName = namedDestination ?? last;
    const cars = row['odpt:carComposition'];
    trips.set(tripId, {
      tripId, trainNumber, odptTrainNumber: trainNumber, lineId: line.id,
      direction: sign === 1 ? 'outbound' : 'inbound', directionLabel: last + '方面',
      trainType, trainTypeName, destinationName,
      destinationLabel: namedDestination ? namedDestination + '行' : last + 'から先へ直通',
      carCount: typeof cars === 'number' && Number.isInteger(cars) && cars > 0 && cars <= 16 ? cars : line.defaultCarCount,
      stops, serviceType, timetableSource: 'odpt-real',
    });
  }
  return [...trips.values()].sort((a, b) => a.stops[0].departureSec - b.stops[0].departureSec);
}
