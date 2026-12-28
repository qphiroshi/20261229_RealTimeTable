import { CarGuidance, CrowdLevel, Direction, TimeSlot } from '../types/transit';
import { LINE_BY_ID, STATION_BY_ID } from './tokyoNetwork';

// 時間帯ごとの標準混雑パターン（空き車両傾向）を生成するヘルパー
function buildCrowd(
  carCount: number,
  emptyCars: number[],
  crowdedCars: number[],
): Record<TimeSlot, CrowdLevel[]> {
  const makeSlot = (empty: number[], crowded: number[]): CrowdLevel[] =>
    Array.from({ length: carCount }, (_, idx) => {
      const car = idx + 1;
      if (crowded.includes(car)) return 'crowded';
      if (empty.includes(car)) return 'empty';
      return 'moderate';
    });

  return {
    morning: makeSlot(emptyCars, crowdedCars),
    daytime: makeSlot(
      Array.from({ length: carCount }, (_, i) => i + 1).filter((c) => !crowdedCars.slice(0, 2).includes(c)),
      [],
    ),
    evening: makeSlot(emptyCars, crowdedCars),
    night: makeSlot(
      Array.from({ length: carCount }, (_, i) => i + 1).filter((c) => c === 1 || c === carCount || emptyCars.includes(c)),
      crowdedCars.slice(0, 1),
    ),
  };
}

// 主要な乗換駅・最終降車駅の初期車両ガイドデータ
// ※ ユーザーが編集した場合は LocalStorage のカスタムデータが優先される
export const DEFAULT_CAR_GUIDANCE: CarGuidance[] = [
  // ===== 落合南長崎 → 目黒 ルート =====
  {
    id: 'oedo-yoyogi-outbound-to-yamanote',
    stationId: 'oedo-ochiai-minami-nagasaki',
    lineId: 'toei-oedo',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'jr-yamanote',
    targetLabel: '代々木駅でJR山手線へ乗換（エスカレーター優先）',
    carCount: 8,
    recommendations: [
      { carNumber: 4, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '改札階ES至近', priority: 'best' },
      { carNumber: 2, doorNumber: 1, facilities: ['escalator'], label: 'JR北口側ES', priority: 'good' },
      { carNumber: 8, doorNumber: 3, facilities: ['elevator'], label: 'EV付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 6, 7], [3, 4, 5]),
    note: '代々木駅ホーム中ほどの4号車付近エスカレーターが北口改札（JR山手線連絡）へスムーズです。',
  },
  {
    id: 'oedo-shinjuku-outbound-to-yamanote',
    stationId: 'oedo-ochiai-minami-nagasaki',
    lineId: 'toei-oedo',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'jr-yamanote',
    targetLabel: '新宿駅でJR山手線へ乗換（エスカレーター優先）',
    carCount: 8,
    recommendations: [
      { carNumber: 3, doorNumber: 2, facilities: ['escalator', 'stairs'], label: 'B7F→B4F上りES目の前・京王新線口経由', priority: 'best' },
      { carNumber: 1, doorNumber: 2, facilities: ['stairs'], label: '階段付近', priority: 'good' },
      { carNumber: 7, doorNumber: 1, facilities: ['elevator'], label: 'EV付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 6, 8], [3, 4, 5]),
    note: '3号車2番ドア付近がホーム上りエスカレーター正面です。京王新線口改札を出てJR南口方面へ向かいます。',
  },
  {
    id: 'oedo-azabu-outbound-to-namboku',
    stationId: 'oedo-ochiai-minami-nagasaki',
    lineId: 'toei-oedo',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'metro-namboku',
    targetLabel: '麻布十番駅で東京メトロ南北線へ乗換',
    carCount: 8,
    recommendations: [
      { carNumber: 2, doorNumber: 2, facilities: ['escalator'], label: '南北線連絡ES至近', priority: 'best' },
      { carNumber: 8, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '反対側連絡ES', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 5, 6], [2, 3, 7]),
    note: '大江戸線改札を出たら右へ進み、エスカレーターを乗り継いで南北線ホームへ向かいます（徒歩約6分）。',
  },
  {
    id: 'oedo-kasuga-inbound-to-mita',
    stationId: 'oedo-tochomae-loop',
    lineId: 'toei-oedo',
    direction: 'inbound',
    targetType: 'transfer',
    targetId: 'toei-mita',
    targetLabel: '春日駅で都営三田線（目黒方面）へ乗換',
    carCount: 8,
    recommendations: [
      { carNumber: 7, doorNumber: 2, facilities: ['escalator'], label: '三田線連絡ES（最推奨）', priority: 'best' },
      { carNumber: 4, doorNumber: 3, facilities: ['escalator', 'stairs'], label: '中央階段・ES', priority: 'good' },
      { carNumber: 5, doorNumber: 1, facilities: ['elevator'], label: 'EV・連絡通路側', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 2, 8], [4, 5, 7]),
    note: '7号車付近の上りエスカレーターで上階へ上がり、右へ進むと目黒方面（1番線）への下りエスカレーターがあります。',
  },
  {
    id: 'yamanote-meguro-exit-central',
    stationId: 'ym-yoyogi',
    lineId: 'jr-yamanote',
    direction: 'outbound',
    targetType: 'exit',
    targetId: 'meguro-central',
    targetLabel: '目黒駅 中央口（エスカレーター）',
    carCount: 11,
    recommendations: [
      { carNumber: 3, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '中央口ES至近', priority: 'best' },
      { carNumber: 5, doorNumber: 3, facilities: ['escalator'], label: '中央口側ES', priority: 'good' },
      { carNumber: 7, doorNumber: 1, facilities: ['elevator'], label: 'エレベーター付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(11, [1, 2, 10, 11], [4, 5, 6, 8]),
    note: '山手線内回り（渋谷・目黒方面）は3号車・5号車付近が目黒駅中央口エスカレーターに近いです。',
  },
  {
    id: 'mita-meguro-exit-central',
    stationId: 'mita-kasuga',
    lineId: 'toei-mita',
    direction: 'inbound',
    targetType: 'exit',
    targetId: 'meguro-central',
    targetLabel: '目黒駅 中央口・JR連絡改札',
    carCount: 8,
    recommendations: [
      { carNumber: 3, doorNumber: 2, facilities: ['escalator'], label: '正面・中央改札ES', priority: 'best' },
      { carNumber: 4, doorNumber: 3, facilities: ['elevator', 'stairs'], label: 'EV・階段付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 7, 8], [3, 4, 5]),
    note: '三田線は目黒駅終点。改札階エスカレーターに近い3〜4号車が便利です。',
  },
  {
    id: 'namboku-meguro-exit-central',
    stationId: 'namboku-azabu-juban',
    lineId: 'metro-namboku',
    direction: 'inbound',
    targetType: 'exit',
    targetId: 'meguro-central',
    targetLabel: '目黒駅 中央口・正面口',
    carCount: 6,
    recommendations: [
      { carNumber: 3, doorNumber: 2, facilities: ['escalator'], label: '中央改札ES至近', priority: 'best' },
      { carNumber: 4, doorNumber: 1, facilities: ['elevator'], label: 'EV・西口側', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(6, [1, 6], [3, 4]),
    note: '南北線6両編成の3号車付近がエスカレーターに近い位置です。',
  },

  // ===== 東長崎 → 大宮 ルート =====
  {
    id: 'seibu-ikebukuro-to-saikyo',
    stationId: 'seibu-higashi-nagasaki',
    lineId: 'seibu-ikebukuro',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'jr-saikyo',
    targetLabel: '池袋駅でJR埼京線へ乗換（1F改札→中央1改札）',
    carCount: 8,
    recommendations: [
      { carNumber: 8, doorNumber: 4, facilities: ['escalator', 'stairs'], label: '1F改札最短（最推奨）', priority: 'best' },
      { carNumber: 7, doorNumber: 3, facilities: ['escalator'], label: '1F改札寄りES', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 2, 3], [7, 8]),
    note: '8両編成は8号車4番ドア（10両編成は10号車4番ドア）が1F改札に最も近く、JR中央1改札・埼京線4番線へ最短です。',
  },
  {
    id: 'seibu-ikebukuro-to-shonan',
    stationId: 'seibu-higashi-nagasaki',
    lineId: 'seibu-ikebukuro',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'jr-shonan',
    targetLabel: '池袋駅でJR湘南新宿ラインへ乗換（1F改札→中央1改札）',
    carCount: 8,
    recommendations: [
      { carNumber: 8, doorNumber: 4, facilities: ['escalator', 'stairs'], label: '1F改札最短（最推奨）', priority: 'best' },
      { carNumber: 7, doorNumber: 3, facilities: ['escalator'], label: '1F改札寄りES', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 2, 3], [7, 8]),
    note: '1F改札を出て地下通路経由でJR中央1改札へ。大宮方面湘南新宿ラインは3番線です。',
  },
  {
    id: 'saikyo-omiya-exit-central',
    stationId: 'saikyo-ikebukuro',
    lineId: 'jr-saikyo',
    direction: 'outbound',
    targetType: 'exit',
    targetId: 'omiya-central-south',
    targetLabel: '大宮駅 中央改札（南）・エスカレーター',
    carCount: 10,
    recommendations: [
      { carNumber: 9, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '中央改札ES至近', priority: 'best' },
      { carNumber: 7, doorNumber: 3, facilities: ['escalator', 'elevator'], label: '上りES・EV付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(10, [1, 2, 10], [4, 5, 7, 8]),
    note: '池袋4番線ホームは9号車（下りES）・7号車（上りES/EV）。大宮駅は地下ホームのため9号車・7号車付近のESが便利です。',
  },
  {
    id: 'saikyo-omiya-exit-north',
    stationId: 'saikyo-ikebukuro',
    lineId: 'jr-saikyo',
    direction: 'outbound',
    targetType: 'exit',
    targetId: 'omiya-central-north',
    targetLabel: '大宮駅 中央改札（北）・東口方面',
    carCount: 10,
    recommendations: [
      { carNumber: 7, doorNumber: 3, facilities: ['escalator', 'elevator'], label: '中央(北)ES・EV至近', priority: 'best' },
      { carNumber: 5, doorNumber: 2, facilities: ['escalator'], label: '中間ES付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(10, [1, 2, 10], [4, 5, 7, 8]),
    note: '東口（ルミネ・北口）方面は7号車付近のエスカレーター・エレベーターが便利です。',
  },
  {
    id: 'shonan-omiya-exit-central',
    stationId: 'shonan-ikebukuro',
    lineId: 'jr-shonan',
    direction: 'outbound',
    targetType: 'exit',
    targetId: 'omiya-central-south',
    targetLabel: '大宮駅 中央改札（エスカレーター）',
    carCount: 15,
    recommendations: [
      { carNumber: 10, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '中央改札ES至近', priority: 'best' },
      { carNumber: 9, doorNumber: 3, facilities: ['elevator', 'escalator'], label: 'EV・ES付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(15, [1, 2, 3, 13, 14, 15], [6, 7, 8, 9, 10]),
    greenCars: [4, 5],
    note: '15両編成は10号車付近のエスカレーター・9号車のEVが便利（4・5号車はグリーン車）。空きやすいのは先頭・後方寄り（1〜3・13〜15号車）。',
  },

  // ===== 鎌倉・江の島方面 ルート =====
  {
    id: 'oedo-shinjuku-outbound-to-shonan-kamakura',
    stationId: 'oedo-ochiai-minami-nagasaki',
    lineId: 'toei-oedo',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'jr-shonan-kamakura',
    targetLabel: '新宿駅で湘南新宿ライン（鎌倉方面）へ乗換',
    carCount: 8,
    recommendations: [
      { carNumber: 3, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '京王新線口→JR南口・1/2番線', priority: 'best' },
      { carNumber: 1, doorNumber: 2, facilities: ['stairs'], label: '階段寄り', priority: 'good' },
      { carNumber: 7, doorNumber: 1, facilities: ['elevator'], label: 'EV付近', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 6, 8], [3, 4, 5]),
    note: '3号車2番ドアから上りESで京王新線口へ。JR南口を通り湘南新宿ライン1・2番線（横浜・鎌倉・逗子方面）へ向かいます。',
  },
  {
    id: 'oedo-shinjuku-outbound-to-odakyu',
    stationId: 'oedo-ochiai-minami-nagasaki',
    lineId: 'toei-oedo',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'odakyu-enoshima',
    targetLabel: '新宿駅で小田急線（藤沢・片瀬江ノ島方面）へ乗換',
    carCount: 8,
    recommendations: [
      { carNumber: 3, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '南口・小田急地上/地下改札へ', priority: 'best' },
      { carNumber: 2, doorNumber: 2, facilities: ['escalator'], label: 'ES寄り', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(8, [1, 6, 8], [3, 4, 5]),
    note: '大江戸線新宿駅3号車2番ドアのESを上り、小田急線南口または西口地下改札へ向かいます（徒歩約7分）。',
  },
  {
    id: 'shonan-kamakura-exit-east',
    stationId: 'ysk-shinjuku',
    lineId: 'jr-shonan-kamakura',
    direction: 'outbound',
    targetType: 'exit',
    targetId: 'kamakura-east',
    targetLabel: '鎌倉駅 東口（小町通り・鶴岡八幡宮方面）',
    carCount: 15,
    recommendations: [
      { carNumber: 8, doorNumber: 2, facilities: ['stairs', 'elevator'], label: '東口中央階段・EV至近', priority: 'best' },
      { carNumber: 6, doorNumber: 3, facilities: ['stairs'], label: '西口・江ノ電乗換側', priority: 'good' },
      { carNumber: 4, doorNumber: 1, facilities: ['escalator'], label: 'グリーン車（4・5号車）', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(15, [1, 2, 13, 14, 15], [6, 7, 8, 9, 10]),
    greenCars: [4, 5],
    note: '横須賀線直通の4・5号車はグリーン車。観光時は新宿発車時点で両端（1〜2・13〜15号車）が空いている傾向です。',
  },
  {
    id: 'odakyu-fujisawa-to-enoden',
    stationId: 'odq-shinjuku',
    lineId: 'odakyu-enoshima',
    direction: 'outbound',
    targetType: 'transfer',
    targetId: 'enoden',
    targetLabel: '藤沢駅で江ノ電（鎌倉方面）へ乗換',
    carCount: 10,
    recommendations: [
      { carNumber: 1, doorNumber: 2, facilities: ['escalator', 'stairs'], label: '藤沢駅頭端改札・江ノ電最短', priority: 'best' },
      { carNumber: 2, doorNumber: 3, facilities: ['escalator'], label: '南口連絡デッキ寄り', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(10, [8, 9, 10], [1, 2, 3, 4]),
    note: '小田急藤沢駅はスイッチバック頭端式。先頭の1〜2号車に乗ると改札を出て正面の連絡デッキから江ノ電2Fのりばへ最短で移動できます。',
  },
  {
    id: 'enoden-kamakura-exit',
    stationId: 'enoden-fujisawa',
    lineId: 'enoden',
    direction: 'outbound',
    targetType: 'exit',
    targetId: 'kamakura-west',
    targetLabel: '鎌倉駅（江ノ電ホーム・西口/JR連絡）',
    carCount: 4,
    recommendations: [
      { carNumber: 2, doorNumber: 1, facilities: ['stairs'], label: '鎌倉駅改札寄り', priority: 'best' },
      { carNumber: 1, doorNumber: 2, facilities: ['stairs'], label: '先頭車（車窓・海側）', priority: 'good' },
    ],
    crowdByTimeSlot: buildCrowd(4, [4], [1, 2]),
    note: '江ノ電は4両編成。七里ヶ浜〜稲村ヶ崎間の海側車窓が人気のため、先頭1号車は混雑しやすくなります。',
  },
];

// 時間帯区分を取得する
export function getTimeSlot(hour: number): TimeSlot {
  if (hour >= 6 && hour < 10) return 'morning';
  if (hour >= 10 && hour < 17) return 'daytime';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

// ユーザー編集済みデータ・デフォルトデータ・汎用フォールバックを組み合わせて最適な車両ガイドを返す
export function resolveCarGuidance(params: {
  boardStationId: string;
  alightStationId: string;
  lineId: string;
  direction: Direction;
  carCount: number;
  transferToLineId?: string;
  preferredExitId?: string;
  customGuidances?: Record<string, CarGuidance>;
}): CarGuidance {
  const {
    boardStationId,
    alightStationId,
    lineId,
    direction,
    carCount,
    transferToLineId,
    preferredExitId,
    customGuidances = {},
  } = params;

  const line = LINE_BY_ID[lineId];
  const alightStation = STATION_BY_ID[alightStationId];
  const targetType = transferToLineId ? 'transfer' : 'exit';
  const targetId = transferToLineId ?? preferredExitId ?? `${alightStation?.groupId ?? alightStationId}-default`;

  // 1. ユーザーカスタム編集の厳密一致キーを最優先
  const customKey = `${lineId}|${direction}|${alightStationId}|${targetType}|${targetId}`;
  if (customGuidances[customKey]) {
    return { ...customGuidances[customKey], carCount, isUserCustom: true };
  }

  // 2. 特定の初期データマッチング
  if (lineId === 'toei-oedo' && alightStation?.groupId === 'yoyogi' && transferToLineId === 'jr-yamanote') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'oedo-yoyogi-outbound-to-yamanote')!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'toei-oedo' && alightStation?.groupId === 'shinjuku' && transferToLineId === 'jr-yamanote') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'oedo-shinjuku-outbound-to-yamanote')!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'toei-oedo' && alightStation?.groupId === 'azabu-juban' && transferToLineId === 'metro-namboku') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'oedo-azabu-outbound-to-namboku')!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'toei-oedo' && alightStation?.groupId === 'kasuga' && transferToLineId === 'toei-mita') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'oedo-kasuga-inbound-to-mita')!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'jr-yamanote' && alightStation?.groupId === 'meguro') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'yamanote-meguro-exit-central')!;
    return applyPreferredExitOverride(customGuidances[base.id] ?? base, alightStation, preferredExitId, carCount);
  }
  if (lineId === 'toei-mita' && alightStation?.groupId === 'meguro') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'mita-meguro-exit-central')!;
    return applyPreferredExitOverride(customGuidances[base.id] ?? base, alightStation, preferredExitId, carCount);
  }
  if (lineId === 'metro-namboku' && alightStation?.groupId === 'meguro') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'namboku-meguro-exit-central')!;
    return applyPreferredExitOverride(customGuidances[base.id] ?? base, alightStation, preferredExitId, carCount);
  }
  if (lineId === 'seibu-ikebukuro' && alightStation?.groupId === 'ikebukuro') {
    const id = transferToLineId === 'jr-shonan' ? 'seibu-ikebukuro-to-shonan' : 'seibu-ikebukuro-to-saikyo';
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === id)!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'jr-saikyo' && alightStation?.groupId === 'omiya') {
    const id = preferredExitId === 'omiya-central-north' ? 'saikyo-omiya-exit-north' : 'saikyo-omiya-exit-central';
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === id)!;
    return applyPreferredExitOverride(customGuidances[base.id] ?? base, alightStation, preferredExitId, carCount);
  }
  if (lineId === 'jr-shonan' && alightStation?.groupId === 'omiya') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'shonan-omiya-exit-central')!;
    return applyPreferredExitOverride(customGuidances[base.id] ?? base, alightStation, preferredExitId, carCount);
  }
  if (lineId === 'toei-oedo' && alightStation?.groupId === 'shinjuku' && transferToLineId === 'jr-shonan-kamakura') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'oedo-shinjuku-outbound-to-shonan-kamakura')!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'toei-oedo' && alightStation?.groupId === 'shinjuku' && transferToLineId === 'odakyu-enoshima') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'oedo-shinjuku-outbound-to-odakyu')!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'jr-shonan-kamakura' && alightStation?.groupId === 'kamakura') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'shonan-kamakura-exit-east')!;
    return applyPreferredExitOverride(customGuidances[base.id] ?? base, alightStation, preferredExitId, carCount);
  }
  if (lineId === 'odakyu-enoshima' && alightStation?.groupId === 'fujisawa' && transferToLineId === 'enoden') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'odakyu-fujisawa-to-enoden')!;
    return customGuidances[base.id] ? { ...customGuidances[base.id], isUserCustom: true } : base;
  }
  if (lineId === 'enoden') {
    const base = DEFAULT_CAR_GUIDANCE.find((g) => g.id === 'enoden-kamakura-exit')!;
    return applyPreferredExitOverride(customGuidances[base.id] ?? base, alightStation, preferredExitId, carCount);
  }

  // 3. 汎用フォールバック（未登録の駅もユーザーが編集ボタンから自由に追記できる）
  const midCar = Math.max(1, Math.round(carCount / 2));
  const subCar = Math.min(carCount, midCar + 2);
  const transferLineName = transferToLineId ? LINE_BY_ID[transferToLineId]?.shortName : undefined;
  const fallbackId = customKey;
  const exit = alightStation?.exits?.find((ex) => ex.id === preferredExitId);

  const recCar = exit?.nearestCar && exit.nearestCar <= carCount ? exit.nearestCar : midCar;
  const recDoor = exit?.nearestDoor;

  return {
    id: fallbackId,
    stationId: boardStationId,
    lineId,
    direction,
    targetType,
    targetId,
    targetLabel: transferLineName
      ? `${alightStation?.name ?? ''}駅で${transferLineName}へ乗換`
      : exit
        ? `${alightStation?.name ?? ''}駅 ${exit.name}`
        : `${alightStation?.name ?? ''}駅 改札・エスカレーター付近`,
    carCount,
    recommendations: [
      {
        carNumber: recCar,
        doorNumber: recDoor,
        facilities: ['escalator', 'stairs'],
        label: exit ? `${exit.name} 最寄り目安` : 'ホーム中央付近（標準目安）',
        priority: 'best',
      },
      {
        carNumber: subCar,
        facilities: ['stairs'],
        label: '代替位置',
        priority: 'good',
      },
    ],
    crowdByTimeSlot: buildCrowd(carCount, [1, carCount], [midCar, Math.min(carCount, midCar + 1)]),
    note: `${line?.shortName ?? ''}の標準ガイドです。「編集」から実際のエスカレーター号車・ドアをメモして育てられます。`,
    isUserCustom: false,
  };
}

function applyPreferredExitOverride(
  base: CarGuidance,
  alightStation: ReturnType<typeof STATION_BY_ID[string] extends infer T ? () => T : never> | undefined,
  preferredExitId: string | undefined,
  carCount: number,
): CarGuidance {
  if (!preferredExitId || !alightStation?.exits) return base;
  const exit = alightStation.exits.find((ex) => ex.id === preferredExitId);
  if (!exit || !exit.nearestCar || exit.nearestCar > carCount) return base;

  // 既に同じ出口がターゲットならそのまま返す
  if (base.targetId === exit.id) return base;

  return {
    ...base,
    targetId: exit.id,
    targetLabel: `${alightStation.name}駅 ${exit.name}`,
    recommendations: [
      {
        carNumber: exit.nearestCar,
        doorNumber: exit.nearestDoor,
        facilities: [
          ...(exit.hasEscalator ? (['escalator'] as const) : []),
          ...(exit.hasElevator ? (['elevator'] as const) : []),
        ],
        label: `${exit.name} 至近`,
        priority: 'best',
      },
      ...base.recommendations.filter((r) => r.carNumber !== exit.nearestCar).slice(0, 2),
    ],
    note: exit.note ?? base.note,
  };
}
