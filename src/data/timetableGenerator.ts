import { Direction, ServiceType, TrainTrip, TrainType, TripStop } from '../types/transit';
import { haversineDistanceKm } from '../utils/time';
import { LINE_BY_ID, STATION_BY_ID } from './tokyoNetwork';

const DEFAULT_DWELL_SEC = 25;

function buildSequentialSegments(stationIds: string[], secondsBetween: number[]): number[] {
  if (secondsBetween.length !== stationIds.length - 1) {
    throw new Error(
      `区間所要時間の数が一致しません: expected=${stationIds.length - 1}, actual=${secondsBetween.length}`,
    );
  }
  return secondsBetween;
}

// 駅間距離（ハーバーサイン）から現実的な駅間走行秒数を算出するヘルパー
function buildDistanceSegments(
  lineId: string,
  avgSpeedKmh = 35,
  minSec = 80,
  maxSec = 260,
): number[] {
  const line = LINE_BY_ID[lineId];
  if (!line) throw new Error(`路線が見つかりません: ${lineId}`);
  const segs: number[] = [];
  for (let i = 0; i < line.stationIds.length - 1; i++) {
    const a = STATION_BY_ID[line.stationIds[i]];
    const b = STATION_BY_ID[line.stationIds[i + 1]];
    const distKm = Math.max(0.45, haversineDistanceKm(a.lat, a.lng, b.lat, b.lng));
    const runSec = Math.round(((distKm * 1.18) / avgSpeedKmh) * 3600 + 18);
    segs.push(Math.max(minSec, Math.min(maxSec, runSec)));
  }
  return segs;
}

interface LineScheduleSpec {
  lineId: string;
  segmentSec: number[];
  carCount: number;
  headwaySec: {
    peakMorning: number;
    daytime: number;
    peakEvening: number;
    late: number;
    holiday: number;
  };
  outboundOffsetSec: number;
  inboundOffsetSec: number;
  outboundLabel: string;
  inboundLabel: string;
  outboundDest: string;
  inboundDest: string;
}

const LINE_SPECS: LineScheduleSpec[] = [
  // ===== 都内地下鉄13路線 =====
  {
    lineId: 'toei-oedo',
    carCount: 8,
    segmentSec: buildSequentialSegments(LINE_BY_ID['toei-oedo'].stationIds, [
      120, 110, 100, 115, 130, 105, 110, 100, 95, 100, 105, 100, 120, 115, 110, 110, 95, 110, 95, 95,
      115, 100, 120, 110, 95, 105, 100, 95, 95, 115, 95, 110, 105, 100, 95, 110, 105, 100,
    ]),
    headwaySec: { peakMorning: 240, daytime: 360, peakEvening: 270, late: 480, holiday: 360 },
    outboundOffsetSec: 60,
    inboundOffsetSec: 180,
    outboundLabel: '都庁前・六本木・大門方面',
    inboundLabel: '光が丘方面',
    outboundDest: '都庁前（六本木・大門経由）',
    inboundDest: '光が丘',
  },
  {
    lineId: 'toei-mita',
    carCount: 8,
    segmentSec: buildDistanceSegments('toei-mita', 34, 85, 155),
    headwaySec: { peakMorning: 240, daytime: 360, peakEvening: 270, late: 480, holiday: 360 },
    outboundOffsetSec: 30,
    inboundOffsetSec: 120,
    outboundLabel: '大手町・春日・西高島平方面',
    inboundLabel: '目黒方面',
    outboundDest: '西高島平',
    inboundDest: '目黒',
  },
  {
    lineId: 'toei-asakusa',
    carCount: 8,
    segmentSec: buildDistanceSegments('toei-asakusa', 35, 80, 165),
    headwaySec: { peakMorning: 240, daytime: 360, peakEvening: 270, late: 480, holiday: 360 },
    outboundOffsetSec: 70,
    inboundOffsetSec: 210,
    outboundLabel: '新橋・日本橋・浅草・押上方面',
    inboundLabel: '泉岳寺・西馬込方面',
    outboundDest: '押上（スカイツリー前）',
    inboundDest: '西馬込',
  },
  {
    lineId: 'toei-shinjuku',
    carCount: 10,
    segmentSec: buildDistanceSegments('toei-shinjuku', 37, 80, 175),
    headwaySec: { peakMorning: 240, daytime: 360, peakEvening: 270, late: 480, holiday: 360 },
    outboundOffsetSec: 110,
    inboundOffsetSec: 250,
    outboundLabel: '市ケ谷・神保町・本八幡方面',
    inboundLabel: '新宿方面',
    outboundDest: '本八幡',
    inboundDest: '新宿',
  },
  {
    lineId: 'metro-ginza',
    carCount: 6,
    segmentSec: buildDistanceSegments('metro-ginza', 30, 75, 145),
    headwaySec: { peakMorning: 180, daytime: 240, peakEvening: 210, late: 360, holiday: 240 },
    outboundOffsetSec: 15,
    inboundOffsetSec: 120,
    outboundLabel: '銀座・上野・浅草方面',
    inboundLabel: '渋谷方面',
    outboundDest: '浅草',
    inboundDest: '渋谷',
  },
  {
    lineId: 'metro-marunouchi',
    carCount: 6,
    segmentSec: buildDistanceSegments('metro-marunouchi', 33, 80, 155),
    headwaySec: { peakMorning: 210, daytime: 300, peakEvening: 240, late: 420, holiday: 300 },
    outboundOffsetSec: 45,
    inboundOffsetSec: 135,
    outboundLabel: '東京・新宿・荻窪方面',
    inboundLabel: '池袋方面',
    outboundDest: '荻窪',
    inboundDest: '池袋',
  },
  {
    lineId: 'metro-hibiya',
    carCount: 7,
    segmentSec: buildDistanceSegments('metro-hibiya', 34, 80, 170),
    headwaySec: { peakMorning: 210, daytime: 300, peakEvening: 240, late: 420, holiday: 300 },
    outboundOffsetSec: 60,
    inboundOffsetSec: 180,
    outboundLabel: '六本木・銀座・上野・北千住方面',
    inboundLabel: '中目黒方面',
    outboundDest: '北千住',
    inboundDest: '中目黒',
  },
  {
    lineId: 'metro-tozai',
    carCount: 10,
    segmentSec: buildDistanceSegments('metro-tozai', 39, 85, 220),
    headwaySec: { peakMorning: 180, daytime: 300, peakEvening: 210, late: 420, holiday: 300 },
    outboundOffsetSec: 80,
    inboundOffsetSec: 200,
    outboundLabel: '大手町・日本橋・西船橋方面',
    inboundLabel: '中野方面',
    outboundDest: '西船橋',
    inboundDest: '中野',
  },
  {
    lineId: 'metro-chiyoda',
    carCount: 10,
    segmentSec: buildDistanceSegments('metro-chiyoda', 37, 85, 195),
    headwaySec: { peakMorning: 210, daytime: 300, peakEvening: 240, late: 420, holiday: 300 },
    outboundOffsetSec: 40,
    inboundOffsetSec: 170,
    outboundLabel: '大手町・北千住・北綾瀬方面',
    inboundLabel: '代々木上原方面',
    outboundDest: '北綾瀬',
    inboundDest: '代々木上原',
  },
  {
    lineId: 'metro-yurakucho',
    carCount: 10,
    segmentSec: buildDistanceSegments('metro-yurakucho', 37, 85, 185),
    headwaySec: { peakMorning: 240, daytime: 300, peakEvening: 270, late: 420, holiday: 300 },
    outboundOffsetSec: 100,
    inboundOffsetSec: 220,
    outboundLabel: '池袋・有楽町・新木場方面',
    inboundLabel: '和光市方面',
    outboundDest: '新木場',
    inboundDest: '和光市',
  },
  {
    lineId: 'metro-hanzomon',
    carCount: 10,
    segmentSec: buildDistanceSegments('metro-hanzomon', 37, 85, 175),
    headwaySec: { peakMorning: 210, daytime: 300, peakEvening: 240, late: 420, holiday: 300 },
    outboundOffsetSec: 55,
    inboundOffsetSec: 190,
    outboundLabel: '大手町・錦糸町・押上方面',
    inboundLabel: '渋谷方面',
    outboundDest: '押上',
    inboundDest: '渋谷',
  },
  {
    lineId: 'metro-namboku',
    carCount: 6,
    segmentSec: buildDistanceSegments('metro-namboku', 35, 85, 185),
    headwaySec: { peakMorning: 240, daytime: 360, peakEvening: 270, late: 480, holiday: 360 },
    outboundOffsetSec: 90,
    inboundOffsetSec: 150,
    outboundLabel: '飯田橋・駒込・赤羽岩淵方面',
    inboundLabel: '目黒方面',
    outboundDest: '赤羽岩淵',
    inboundDest: '目黒',
  },
  {
    lineId: 'metro-fukutoshin',
    carCount: 8,
    segmentSec: buildDistanceSegments('metro-fukutoshin', 38, 85, 185),
    headwaySec: { peakMorning: 240, daytime: 360, peakEvening: 270, late: 480, holiday: 360 },
    outboundOffsetSec: 120,
    inboundOffsetSec: 240,
    outboundLabel: '池袋・新宿三丁目・渋谷方面',
    inboundLabel: '和光市方面',
    outboundDest: '渋谷',
    inboundDest: '和光市',
  },
  // ===== 既存JR・西武4路線 =====
  {
    lineId: 'jr-yamanote',
    carCount: 11,
    segmentSec: buildSequentialSegments(LINE_BY_ID['jr-yamanote'].stationIds, [
      125, 115, 115, 130, 100, 130, 130, 125, 135, 115, 115, 155,
    ]),
    headwaySec: { peakMorning: 180, daytime: 240, peakEvening: 210, late: 360, holiday: 240 },
    outboundOffsetSec: 20,
    inboundOffsetSec: 110,
    outboundLabel: '新宿・渋谷・品川方面（内回り）',
    inboundLabel: '池袋方面（外回り）',
    outboundDest: '品川・東京方面',
    inboundDest: '池袋・上野方面',
  },
  {
    lineId: 'seibu-ikebukuro',
    carCount: 8,
    segmentSec: buildSequentialSegments(LINE_BY_ID['seibu-ikebukuro'].stationIds, [
      105, 105, 110, 115, 165,
    ]),
    headwaySec: { peakMorning: 300, daytime: 420, peakEvening: 330, late: 540, holiday: 420 },
    outboundOffsetSec: 50,
    inboundOffsetSec: 160,
    outboundLabel: '池袋方面',
    inboundLabel: '練馬・所沢方面',
    outboundDest: '池袋',
    inboundDest: '保谷・石神井公園',
  },
  {
    lineId: 'jr-saikyo',
    carCount: 10,
    segmentSec: buildSequentialSegments(LINE_BY_ID['jr-saikyo'].stationIds, [
      220, 135, 295, 315, 185, 145, 210, 120, 120, 165, 115, 115, 155, 115, 125, 130, 110, 155,
    ]),
    headwaySec: { peakMorning: 240, daytime: 360, peakEvening: 270, late: 480, holiday: 360 },
    outboundOffsetSec: 40,
    inboundOffsetSec: 170,
    outboundLabel: '赤羽・武蔵浦和・大宮方面',
    inboundLabel: '池袋・新宿・大崎方面',
    outboundDest: '大宮・川越',
    inboundDest: '新宿・新木場',
  },
  {
    lineId: 'jr-shonan',
    carCount: 15,
    segmentSec: buildSequentialSegments(LINE_BY_ID['jr-shonan'].stationIds, [
      290, 310, 110, 85, 75, 95, 75, 165, 105, 85, 85, 105, 95, 85, 85, 75, 95,
    ]),
    headwaySec: { peakMorning: 480, daytime: 600, peakEvening: 540, late: 780, holiday: 600 },
    outboundOffsetSec: 150,
    inboundOffsetSec: 300,
    outboundLabel: '赤羽・浦和・大宮方面',
    inboundLabel: '池袋・新宿・渋谷方面',
    outboundDest: '宇都宮・高崎方面',
    inboundDest: '横浜・大船方面',
  },
  // ===== 鎌倉・江の島方面 4路線 =====
  {
    lineId: 'jr-shonan-kamakura',
    carCount: 15,
    segmentSec: buildSequentialSegments(LINE_BY_ID['jr-shonan-kamakura'].stationIds, [
      300, 290, 120, 240, 200, 340, 190, 520, 175, 250, 240, 330, 165, 170, 240,
    ]),
    headwaySec: { peakMorning: 900, daytime: 900, peakEvening: 900, late: 1200, holiday: 900 },
    outboundOffsetSec: 180,
    inboundOffsetSec: 420,
    outboundLabel: '横浜・大船・鎌倉・逗子方面',
    inboundLabel: '新宿・池袋・大宮方面',
    outboundDest: '逗子（鎌倉経由）',
    inboundDest: '新宿・宇都宮方面',
  },
  {
    lineId: 'jr-tokaido-shonan',
    carCount: 15,
    segmentSec: buildSequentialSegments(LINE_BY_ID['jr-tokaido-shonan'].stationIds, [
      300, 290, 120, 240, 190, 310, 170, 480, 145, 210, 205, 320, 260,
    ]),
    headwaySec: { peakMorning: 720, daytime: 900, peakEvening: 780, late: 1200, holiday: 900 },
    outboundOffsetSec: 480,
    inboundOffsetSec: 120,
    outboundLabel: '横浜・大船・藤沢・小田原方面',
    inboundLabel: '新宿・池袋・大宮方面',
    outboundDest: '平塚・小田原（藤沢経由）',
    inboundDest: '新宿・籠原方面',
  },
  {
    lineId: 'odakyu-enoshima',
    carCount: 10,
    segmentSec: buildDistanceSegments('odakyu-enoshima', 52, 75, 260),
    headwaySec: { peakMorning: 360, daytime: 420, peakEvening: 360, late: 600, holiday: 420 },
    outboundOffsetSec: 120,
    inboundOffsetSec: 300,
    outboundLabel: '相模大野・藤沢・片瀬江ノ島方面',
    inboundLabel: '町田・下北沢・新宿方面',
    outboundDest: '藤沢・片瀬江ノ島',
    inboundDest: '新宿',
  },
  {
    lineId: 'enoden',
    carCount: 4,
    segmentSec: buildSequentialSegments(LINE_BY_ID['enoden'].stationIds, [
      105, 95, 115, 120, 120, 115, 120, 130, 175, 135, 130, 95, 90, 125,
    ]),
    headwaySec: { peakMorning: 720, daytime: 780, peakEvening: 780, late: 900, holiday: 720 },
    outboundOffsetSec: 180,
    inboundOffsetSec: 360,
    outboundLabel: '江ノ島・長谷・鎌倉方面',
    inboundLabel: '稲村ヶ崎・江ノ島・藤沢方面',
    outboundDest: '鎌倉',
    inboundDest: '藤沢',
  },
];

// 埼京線の種別別停車駅ID
const SAIKYO_RAPID_SKIP = new Set([
  'saikyo-kita-akabane',
  'saikyo-ukima-funado',
  'saikyo-toda',
  'saikyo-kita-toda',
]);

const SAIKYO_COMMUTER_RAPID_SKIP = new Set([
  'saikyo-kita-akabane',
  'saikyo-ukima-funado',
  'saikyo-toda-koen',
  'saikyo-toda',
  'saikyo-kita-toda',
  'saikyo-naka-urawa',
  'saikyo-minami-yono',
  'saikyo-yono-hommachi',
  'saikyo-kita-yono',
]);

// 湘南新宿ライン（北方面）：渋谷・新宿・池袋・赤羽・浦和・大宮のみ停車
const SHONAN_STOP_IDS = new Set([
  'shonan-shibuya',
  'shonan-shinjuku',
  'shonan-ikebukuro',
  'shonan-akabane',
  'shonan-urawa',
  'shonan-omiya',
]);

// 湘南新宿ライン（東海道線直通）：西大井・新川崎・保土ケ谷・東戸塚を通過
const TOKAIDO_SHONAN_SKIP = new Set([
  'tkd-nishi-oi',
  'tkd-shin-kawasaki',
  'tkd-hodogaya',
  'tkd-higashi-totsuka',
]);

// 都営浅草線 エアポート快特
const ASAKUSA_AIRPORT_RAPID_STOPS = new Set([
  'asakusa-nishi-magome',
  'asakusa-sengakuji',
  'asakusa-mita',
  'asakusa-daimon',
  'asakusa-shimbashi',
  'asakusa-higashi-ginza',
  'asakusa-nihombashi',
  'asakusa-higashi-nihombashi',
  'asakusa-asakusa',
  'asakusa-oshiage',
]);

// 都営新宿線 急行主要停車駅
const TSHINJUKU_EXPRESS_STOPS = new Set([
  'tshinjuku-shinjuku',
  'tshinjuku-ichigaya',
  'tshinjuku-jimbocho',
  'tshinjuku-bakuro-yokoyama',
  'tshinjuku-morishita',
  'tshinjuku-ojima',
  'tshinjuku-funabori',
  'tshinjuku-motoyawata',
]);

// 小田急 快速急行停車駅（中央林間を含む11駅＋片瀬江ノ島）
const ODAKYU_RAPID_EXPRESS_STOPS = new Set([
  'odq-shinjuku',
  'odq-yoyogi-uehara',
  'odq-shimokitazawa',
  'odq-noborito',
  'odq-shin-yurigaoka',
  'odq-machida',
  'odq-sagami-ono',
  'odq-chuo-rinkan',
  'odq-yamato',
  'odq-shonandai',
  'odq-fujisawa',
  'odq-katase-enoshima',
]);

// 小田急 急行停車駅
const ODAKYU_EXPRESS_STOPS = new Set([
  'odq-shinjuku',
  'odq-yoyogi-uehara',
  'odq-shimokitazawa',
  'odq-kyodo',
  'odq-seijogakuenmae',
  'odq-noborito',
  'odq-mukogaoka-yuen',
  'odq-shin-yurigaoka',
  'odq-machida',
  'odq-sagami-ono',
  'odq-chuo-rinkan',
  'odq-minami-rinkan',
  'odq-yamato',
  'odq-chogo',
  'odq-shonandai',
  'odq-fujisawa',
  'odq-katase-enoshima',
]);

function getHeadway(spec: LineScheduleSpec, sec: number, serviceType: ServiceType): number {
  if (serviceType === 'holiday') {
    if (sec >= 22 * 3600) return spec.headwaySec.late;
    return spec.headwaySec.holiday;
  }
  const hour = sec / 3600;
  if (hour >= 7 && hour < 9.5) return spec.headwaySec.peakMorning;
  if (hour >= 17.5 && hour < 20.5) return spec.headwaySec.peakEvening;
  if (hour >= 22 || hour < 6) return spec.headwaySec.late;
  return spec.headwaySec.daytime;
}

function pickSaikyoType(
  tripSeq: number,
  departureSec: number,
  serviceType: ServiceType,
): { type: TrainType; name: string; speedFactor: number } {
  const hour = departureSec / 3600;
  const isCommuterWindow =
    serviceType === 'weekday' && ((hour >= 6.5 && hour < 9.5) || (hour >= 17.5 && hour < 21.0));

  if (isCommuterWindow && tripSeq % 3 === 1) {
    return { type: 'commuter_rapid', name: '通勤快速', speedFactor: 0.88 };
  }
  if (tripSeq % 3 === 0) {
    return { type: 'rapid', name: '快速', speedFactor: 0.93 };
  }
  return { type: 'local', name: '各駅停車', speedFactor: 1.0 };
}

function buildTripStops(
  stationIds: string[],
  segmentSec: number[],
  startSec: number,
  direction: Direction,
  skipSet: Set<string>,
  speedFactor: number,
  lineId: string,
  trainType: TrainType,
  dwellSec = DEFAULT_DWELL_SEC,
): TripStop[] {
  const orderedIds = direction === 'outbound' ? stationIds : [...stationIds].reverse();
  const orderedSegs = direction === 'outbound' ? segmentSec : [...segmentSec].reverse();
  const stops: TripStop[] = [];

  let cursor = startSec;
  for (let i = 0; i < orderedIds.length; i++) {
    const stId = orderedIds[i];
    const isFirst = i === 0;
    const isLast = i === orderedIds.length - 1;
    const shouldSkip = !isFirst && !isLast && skipSet.has(stId);

    if (!shouldSkip) {
      const arrivalSec = Math.round(cursor);
      const dwell = isFirst || isLast ? 0 : dwellSec;
      const departureSec = arrivalSec + dwell;
      const platform = getPlatformLabel(lineId, stId, direction, trainType);
      stops.push({ stationId: stId, arrivalSec, departureSec, platform });
      cursor = departureSec;
    }

    if (!isLast) {
      const seg = orderedSegs[i];
      const effectiveSeg = shouldSkip ? seg * 0.85 * speedFactor : seg * speedFactor;
      cursor += effectiveSeg;
    }
  }
  return stops;
}

function getPlatformLabel(
  lineId: string,
  stationId: string,
  direction: Direction,
  trainType: TrainType,
): string | undefined {
  if (lineId === 'seibu-ikebukuro' && stationId === 'seibu-higashi-nagasaki') {
    return direction === 'outbound' ? '2番ホーム' : '1番ホーム';
  }
  if (lineId === 'jr-saikyo' && stationId === 'saikyo-ikebukuro') {
    return direction === 'outbound' ? '4番線' : '1番線';
  }
  if (lineId === 'jr-shonan' && stationId === 'shonan-ikebukuro') {
    return direction === 'outbound' ? '3番線' : '2番線';
  }
  if (lineId === 'jr-shonan-kamakura' && stationId === 'ysk-shinjuku') {
    return direction === 'outbound' ? '1・2番線' : '3・4番線';
  }
  if (lineId === 'jr-tokaido-shonan' && stationId === 'tkd-shinjuku') {
    return direction === 'outbound' ? '1・2番線' : '3・4番線';
  }
  if (lineId === 'toei-oedo' && stationId === 'oedo-ochiai-minami-nagasaki') {
    return direction === 'outbound' ? '1番線' : '2番線';
  }
  if (lineId === 'toei-mita' && stationId === 'mita-kasuga') {
    return direction === 'inbound' ? '1番線' : '2番線';
  }
  if (lineId === 'jr-yamanote' && stationId === 'ym-yoyogi') {
    return direction === 'outbound' ? '1番線' : '2番線';
  }
  if (lineId === 'jr-saikyo' && stationId === 'saikyo-omiya') {
    return trainType === 'commuter_rapid' ? '21番線' : '22番線';
  }
  if (lineId === 'enoden' && stationId === 'enoden-fujisawa') {
    return '1番線';
  }
  return undefined;
}

const timetableCache = new Map<ServiceType, TrainTrip[]>();

export function generateNetworkTimetable(serviceType: ServiceType = 'weekday'): TrainTrip[] {
  const cached = timetableCache.get(serviceType);
  if (cached) return cached;

  const trips: TrainTrip[] = [];
  const startOfService = 4 * 3600 + 30 * 60;
  const endOfService = 24 * 3600 + 20 * 60;

  for (const spec of LINE_SPECS) {
    const line = LINE_BY_ID[spec.lineId];
    if (!line) continue;

    for (const direction of ['outbound', 'inbound'] as Direction[]) {
      let cursor =
        startOfService + (direction === 'outbound' ? spec.outboundOffsetSec : spec.inboundOffsetSec);
      let seq = 0;

      while (cursor <= endOfService) {
        let trainType: TrainType = 'local';
        let trainTypeName = '各駅停車';
        let skipSet = new Set<string>();
        let speedFactor = 1.0;
        let dwellSec = DEFAULT_DWELL_SEC;
        let destName = direction === 'outbound' ? spec.outboundDest : spec.inboundDest;

        let trainStationIds = line.stationIds;
        let trainSegmentSec = spec.segmentSec;

        if (spec.lineId === 'jr-saikyo') {
          const picked = pickSaikyoType(seq, cursor, serviceType);
          trainType = picked.type;
          trainTypeName = picked.name;
          speedFactor = picked.speedFactor;
          if (trainType === 'rapid') skipSet = SAIKYO_RAPID_SKIP;
          if (trainType === 'commuter_rapid') skipSet = SAIKYO_COMMUTER_RAPID_SKIP;
        } else if (spec.lineId === 'jr-shonan') {
          trainType = seq % 2 === 0 ? 'shonan_rapid' : 'shonan_local';
          trainTypeName = seq % 2 === 0 ? '快速' : '普通';
          speedFactor = 0.96;
          for (const stId of line.stationIds) {
            if (!SHONAN_STOP_IDS.has(stId)) skipSet.add(stId);
          }
        } else if (spec.lineId === 'jr-shonan-kamakura') {
          trainType = 'shonan_local';
          trainTypeName = '普通';
          speedFactor = 1.0;
        } else if (spec.lineId === 'jr-tokaido-shonan') {
          trainType = 'tokaido_rapid';
          trainTypeName = seq % 2 === 0 ? '特別快速' : '普通';
          speedFactor = seq % 2 === 0 ? 0.95 : 1.0;
          skipSet = new Set(TOKAIDO_SHONAN_SKIP);
        } else if (spec.lineId === 'toei-asakusa') {
          if (seq % 5 === 0) {
            trainType = 'airport_rapid';
            trainTypeName = 'エアポート快特';
            speedFactor = 0.92;
            for (const stId of line.stationIds) {
              if (!ASAKUSA_AIRPORT_RAPID_STOPS.has(stId)) skipSet.add(stId);
            }
          }
        } else if (spec.lineId === 'toei-shinjuku') {
          if (seq % 4 === 0) {
            trainType = 'express';
            trainTypeName = '急行';
            speedFactor = 0.92;
            for (const stId of line.stationIds) {
              if (!TSHINJUKU_EXPRESS_STOPS.has(stId)) skipSet.add(stId);
            }
          }
        } else if (spec.lineId === 'odakyu-enoshima') {
          if (seq % 3 === 0) {
            trainType = 'rapid_express';
            trainTypeName = '快速急行';
            speedFactor = 0.85;
            destName = direction === 'outbound' ? '藤沢' : '新宿';
            // 快速急行は実ダイヤと同様に新宿〜藤沢間運転（片瀬江ノ島へは急行・各駅停車が直通）
            const fujisawaIdx = line.stationIds.indexOf('odq-fujisawa');
            if (fujisawaIdx !== -1) {
              trainStationIds = line.stationIds.slice(0, fujisawaIdx + 1);
              trainSegmentSec = spec.segmentSec.slice(0, fujisawaIdx);
            }
            for (const stId of trainStationIds) {
              if (!ODAKYU_RAPID_EXPRESS_STOPS.has(stId)) skipSet.add(stId);
            }
          } else if (seq % 3 === 1) {
            trainType = 'express';
            trainTypeName = '急行';
            speedFactor = 0.92;
            destName = direction === 'outbound' ? '片瀬江ノ島' : '新宿';
            for (const stId of line.stationIds) {
              if (!ODAKYU_EXPRESS_STOPS.has(stId)) skipSet.add(stId);
            }
          } else {
            trainType = 'local';
            trainTypeName = '各駅停車';
            speedFactor = 1.08;
            destName = direction === 'outbound' ? '片瀬江ノ島' : '新宿';
          }
        } else if (spec.lineId === 'enoden') {
          trainType = 'local';
          trainTypeName = '各駅停車';
          dwellSec = 30;
        }

        const stops = buildTripStops(
          trainStationIds,
          trainSegmentSec,
          cursor,
          direction,
          skipSet,
          speedFactor,
          spec.lineId,
          trainType,
          dwellSec,
        );

        const dirCode = direction === 'outbound' ? 'A' : 'B';
        const hourPrefix = String(Math.floor(cursor / 3600)).padStart(2, '0');
        const trainNumber = `${hourPrefix}${String(seq % 100).padStart(2, '0')}${dirCode}`;

        trips.push({
          tripId: `${serviceType}-${spec.lineId}-${direction}-${seq}`,
          trainNumber,
          lineId: spec.lineId,
          direction,
          directionLabel: direction === 'outbound' ? spec.outboundLabel : spec.inboundLabel,
          trainType,
          trainTypeName,
          destinationName: destName,
          carCount: spec.carCount,
          stops,
          serviceType,
          timetableSource: 'estimated',
        });

        cursor += getHeadway(spec, cursor, serviceType);
        seq++;
      }
    }
  }

  timetableCache.set(serviceType, trips);
  return trips;
}

const tripsByLineCache = new Map<ServiceType, Record<string, TrainTrip[]>>();

export function getTripsByLine(serviceType: ServiceType): Record<string, TrainTrip[]> {
  const cached = tripsByLineCache.get(serviceType);
  if (cached) return cached;

  const grouped: Record<string, TrainTrip[]> = {};
  for (const trip of generateNetworkTimetable(serviceType)) {
    if (!grouped[trip.lineId]) grouped[trip.lineId] = [];
    grouped[trip.lineId].push(trip);
  }
  for (const list of Object.values(grouped)) {
    list.sort((a, b) => a.stops[0].departureSec - b.stops[0].departureSec);
  }
  tripsByLineCache.set(serviceType, grouped);
  return grouped;
}

export const PASS_SKIP_DEFINITIONS = {
  SAIKYO_RAPID_SKIP,
  SAIKYO_COMMUTER_RAPID_SKIP,
  SHONAN_STOP_IDS,
  TOKAIDO_SHONAN_SKIP,
  ODAKYU_RAPID_EXPRESS_STOPS,
  ODAKYU_EXPRESS_STOPS,
};
