import { Line, OperatorId, Station, StationExit, TransferLink } from '../types/transit';
import { SUBWAY_LINES, SUBWAY_STATIONS } from './lines/subwayLines';
import { SUBURBAN_LINES, SUBURBAN_STATIONS } from './lines/suburbanLines';

// 事業者メタ情報
export const OPERATORS: Record<
  OperatorId,
  { name: string; shortName: string; isSubway: boolean; odptOperatorId?: string }
> = {
  Toei: {
    name: '東京都交通局（都営地下鉄）',
    shortName: '都営',
    isSubway: true,
    odptOperatorId: 'odpt.Operator:Toei',
  },
  TokyoMetro: {
    name: '東京メトロ',
    shortName: 'メトロ',
    isSubway: true,
    odptOperatorId: 'odpt.Operator:TokyoMetro',
  },
  'JR-East': {
    name: 'JR東日本',
    shortName: 'JR',
    isSubway: false,
    odptOperatorId: 'odpt.Operator:JR-East',
  },
  Seibu: {
    name: '西武鉄道',
    shortName: '西武',
    isSubway: false,
    odptOperatorId: 'odpt.Operator:Seibu',
  },
  Odakyu: {
    name: '小田急電鉄',
    shortName: '小田急',
    isSubway: false,
    odptOperatorId: 'odpt.Operator:Odakyu',
  },
  Enoden: {
    name: '江ノ島電鉄（江ノ電）',
    shortName: '江ノ電',
    isSubway: false,
  },
};

// 主要駅の改札・出口データ（将来の目的地間ナビ＆最終降車駅案内用）
export const STATION_EXITS_BY_GROUP: Record<string, StationExit[]> = {
  meguro: [
    {
      id: 'meguro-central',
      name: '中央口（JR・アトレ方面）',
      lat: 35.63395,
      lng: 139.71565,
      nearestCar: 3,
      nearestDoor: 2,
      hasEscalator: true,
      hasElevator: true,
      note: 'JR線連絡・アトレ1方面エスカレーター至近',
    },
    {
      id: 'meguro-west',
      name: '西口（目黒通り・バスロータリー）',
      lat: 35.6341,
      lng: 139.7149,
      nearestCar: 4,
      nearestDoor: 3,
      hasEscalator: true,
      hasElevator: false,
      note: '権之助坂・目黒通り西口方面',
    },
    {
      id: 'meguro-east',
      name: '東口（白金台・庭園美術館方面）',
      lat: 35.63345,
      lng: 139.7163,
      nearestCar: 2,
      nearestDoor: 1,
      hasEscalator: true,
      hasElevator: true,
      note: '東口ロータリー・目黒通り東側方面',
    },
  ],
  omiya: [
    {
      id: 'omiya-central-south',
      name: '中央改札（南）・西口方面',
      lat: 35.9061,
      lng: 139.6238,
      nearestCar: 9,
      nearestDoor: 2,
      hasEscalator: true,
      hasElevator: true,
      note: 'そごう・アルシェ・西口ペデストリアンデッキ方面',
    },
    {
      id: 'omiya-central-north',
      name: '中央改札（北）・東口方面',
      lat: 35.90685,
      lng: 139.62415,
      nearestCar: 7,
      nearestDoor: 3,
      hasEscalator: true,
      hasElevator: true,
      note: 'ルミネ・東口（北/南）方面エスカレーター・EV至近',
    },
    {
      id: 'omiya-north',
      name: '北改札（鉄道博物館・大宮公園方面）',
      lat: 35.9073,
      lng: 139.6234,
      nearestCar: 10,
      nearestDoor: 4,
      hasEscalator: true,
      hasElevator: false,
      note: 'ニューシャトル・東武アーバンパークライン連絡',
    },
  ],
  ikebukuro: [
    {
      id: 'ikebukuro-east',
      name: '東口（サンシャイン・西武百貨店方面）',
      lat: 35.7295,
      lng: 139.7118,
      nearestCar: 10,
      nearestDoor: 4,
      hasEscalator: true,
      hasElevator: true,
    },
    {
      id: 'ikebukuro-west',
      name: '西口（東京芸術劇場・東武百貨店方面）',
      lat: 35.7295,
      lng: 139.7097,
      nearestCar: 6,
      nearestDoor: 2,
      hasEscalator: true,
      hasElevator: true,
    },
  ],
  shinjuku: [
    {
      id: 'shinjuku-south',
      name: '南口・バスタ新宿方面',
      lat: 35.6893,
      lng: 139.7005,
      nearestCar: 3,
      nearestDoor: 1,
      hasEscalator: true,
      hasElevator: true,
    },
    {
      id: 'shinjuku-east',
      name: '東口（新宿三丁目・アルタ方面）',
      lat: 35.6915,
      lng: 139.7013,
      nearestCar: 8,
      nearestDoor: 3,
      hasEscalator: true,
      hasElevator: true,
    },
  ],
  kamakura: [
    {
      id: 'kamakura-east',
      name: '東口（小町通り・鶴岡八幡宮方面）',
      lat: 35.319,
      lng: 139.5508,
      nearestCar: 8,
      nearestDoor: 2,
      hasEscalator: true,
      hasElevator: true,
      note: 'JR横須賀線ホーム中ほど階段・EV利用で小町通り・鶴岡八幡宮方面へ直結',
    },
    {
      id: 'kamakura-west',
      name: '西口（江ノ電・御成通り・銭洗弁財天方面）',
      lat: 35.3186,
      lng: 139.5498,
      nearestCar: 6,
      nearestDoor: 3,
      hasEscalator: false,
      hasElevator: true,
      note: '江ノ電鎌倉駅・市役所・御成通り方面',
    },
  ],
  fujisawa: [
    {
      id: 'fujisawa-south',
      name: '南口（江ノ電のりば・湘南江の島方面）',
      lat: 35.3378,
      lng: 139.4876,
      nearestCar: 1,
      nearestDoor: 2,
      hasEscalator: true,
      hasElevator: true,
      note: '小田急は先頭（1・2号車）改札を出て正面連絡デッキ経由で江ノ電2Fのりばへ',
    },
    {
      id: 'fujisawa-north',
      name: '北口（さいか屋・ビックカメラ方面）',
      lat: 35.3395,
      lng: 139.4875,
      nearestCar: 5,
      nearestDoor: 3,
      hasEscalator: true,
      hasElevator: true,
      note: '北口ペデストリアンデッキ直結',
    },
  ],
  hase: [
    {
      id: 'hase-daibutsu',
      name: '改札口（鎌倉大仏・長谷寺方面）',
      lat: 35.3116,
      lng: 139.5359,
      nearestCar: 2,
      nearestDoor: 1,
      hasEscalator: false,
      hasElevator: false,
      note: '長谷寺へ徒歩約5分、高徳院（鎌倉大仏）へ徒歩約7分',
    },
  ],
};

// 全21路線の駅データ（都内地下鉄13路線 + JR/西武/小田急/江ノ電8路線）
export const STATIONS: Station[] = [...SUBWAY_STATIONS, ...SUBURBAN_STATIONS].map((st) => {
  const exits = STATION_EXITS_BY_GROUP[st.groupId];
  return exits ? { ...st, exits } : st;
});

export const STATION_BY_ID: Record<string, Station> = Object.fromEntries(
  STATIONS.map((st) => [st.id, st]),
);

// 全21路線定義
export const LINES: Line[] = [...SUBWAY_LINES, ...SUBURBAN_LINES];

export const LINE_BY_ID: Record<string, Line> = Object.fromEntries(LINES.map((l) => [l.id, l]));

// 双方向乗換リンク生成ヘルパー
function bidirectionalTransfer(
  a: string,
  b: string,
  walkMinutes: number,
  note: string,
): TransferLink[] {
  return [
    { fromStationId: a, toStationId: b, walkMinutes, note },
    { fromStationId: b, toStationId: a, walkMinutes, note },
  ];
}

// 詳細コメント付き特別乗換リンク・別駅名地下連絡通路・江の島徒歩連絡
const EXPLICIT_TRANSFER_LINKS: TransferLink[] = [
  // 代々木（落合南長崎 → 目黒 最短ルート）
  ...bidirectionalTransfer('oedo-yoyogi', 'ym-yoyogi', 5, '大江戸線4号車エスカレーター→北口改札経由でJR山手線へ'),
  // 麻布十番（地下鉄のみルート）
  ...bidirectionalTransfer('oedo-azabu-juban', 'namboku-azabu-juban', 6, '大江戸線2/8号車エスカレーター→地下連絡通路経由で南北線へ'),
  // 春日 ↔ 後楽園（別駅名地下連絡）
  ...bidirectionalTransfer('oedo-kasuga', 'mita-kasuga', 4, '大江戸線7号車エスカレーター→連絡通路経由で三田線ホームへ'),
  ...bidirectionalTransfer('oedo-kasuga', 'namboku-korakuen', 6, '春日駅〜後楽園駅 地下連絡通路経由'),
  ...bidirectionalTransfer('oedo-kasuga', 'maru-korakuen', 6, '春日駅〜後楽園駅 地下連絡通路経由'),
  ...bidirectionalTransfer('mita-kasuga', 'namboku-korakuen', 5, '連絡通路・エスカレーター経由'),
  ...bidirectionalTransfer('mita-kasuga', 'maru-korakuen', 5, '連絡通路・エスカレーター経由'),
  ...bidirectionalTransfer('namboku-korakuen', 'maru-korakuen', 4, '改札内連絡通路経由'),
  // 都庁前（大江戸線 放射部↔環状部 同一路線内乗換）
  ...bidirectionalTransfer('oedo-tochomae', 'oedo-tochomae-loop', 2, '同一駅ホーム乗換（飯田橋・春日方面）'),
  // 池袋（東長崎 → 大宮 ルート）
  ...bidirectionalTransfer('seibu-ikebukuro', 'saikyo-ikebukuro', 6, '西武8号車4番ドア→1F改札→JR中央1改札→4番線埼京線'),
  ...bidirectionalTransfer('seibu-ikebukuro', 'shonan-ikebukuro', 6, '西武8号車4番ドア→1F改札→JR中央1改札→3番線湘南新宿ライン'),
  ...bidirectionalTransfer('seibu-ikebukuro', 'ysk-ikebukuro', 6, '西武8号車4番ドア→1F改札→JR中央1改札→3番線湘南新宿ライン（横須賀線直通）'),
  ...bidirectionalTransfer('seibu-ikebukuro', 'tkd-ikebukuro', 6, '西武8号車4番ドア→1F改札→JR中央1改札→3番線湘南新宿ライン（東海道線直通）'),
  ...bidirectionalTransfer('seibu-ikebukuro', 'ym-ikebukuro', 5, '西武1F改札→JR中央1改札'),
  ...bidirectionalTransfer('seibu-ikebukuro', 'maru-ikebukuro', 5, '地下通路経由で丸ノ内線改札へ'),
  ...bidirectionalTransfer('ym-ikebukuro', 'saikyo-ikebukuro', 3, 'JR改札内連絡'),
  ...bidirectionalTransfer('ym-ikebukuro', 'shonan-ikebukuro', 3, 'JR改札内連絡'),
  ...bidirectionalTransfer('saikyo-ikebukuro', 'shonan-ikebukuro', 2, '同一ホーム対面乗換（3・4番線）'),
  ...bidirectionalTransfer('saikyo-ikebukuro', 'ysk-ikebukuro', 2, '同一ホーム（1・2番線）'),
  ...bidirectionalTransfer('saikyo-ikebukuro', 'tkd-ikebukuro', 2, '同一ホーム（1・2番線）'),
  ...bidirectionalTransfer('ysk-ikebukuro', 'tkd-ikebukuro', 1, '同一ホーム（湘南新宿ライン南行）'),
  // 新宿
  ...bidirectionalTransfer('oedo-shinjuku', 'ym-shinjuku', 7, '大江戸線改札→JR南口方面'),
  ...bidirectionalTransfer('oedo-shinjuku', 'saikyo-shinjuku', 8, '大江戸線改札→JR南口→3・4番線'),
  ...bidirectionalTransfer('oedo-shinjuku', 'shonan-shinjuku', 8, '大江戸線改札→JR南口→3・4番線'),
  ...bidirectionalTransfer('oedo-shinjuku', 'ysk-shinjuku', 8, '大江戸線3号車2番ドア→京王新線口→JR南口→1・2番線（鎌倉方面）'),
  ...bidirectionalTransfer('oedo-shinjuku', 'tkd-shinjuku', 8, '大江戸線3号車2番ドア→京王新線口→JR南口→1・2番線（藤沢方面）'),
  ...bidirectionalTransfer('oedo-shinjuku', 'odq-shinjuku', 7, '大江戸線改札→小田急南口または西口地下改札'),
  ...bidirectionalTransfer('oedo-shinjuku', 'maru-shinjuku', 7, '地下プロムナード経由'),
  ...bidirectionalTransfer('ym-shinjuku', 'saikyo-shinjuku', 4, 'JR改札内連絡'),
  ...bidirectionalTransfer('ym-shinjuku', 'shonan-shinjuku', 4, 'JR改札内連絡'),
  ...bidirectionalTransfer('saikyo-shinjuku', 'shonan-shinjuku', 2, '同一ホーム（3・4番線）'),
  ...bidirectionalTransfer('ysk-shinjuku', 'tkd-shinjuku', 1, '同一ホーム（1・2番線）'),
  // 新宿 ↔ 新宿西口（別駅名）
  ...bidirectionalTransfer('oedo-shinjuku-nishiguchi', 'maru-shinjuku', 5, '地下通路経由'),
  ...bidirectionalTransfer('oedo-shinjuku-nishiguchi', 'ym-shinjuku', 6, '西口地下広場経由'),
  ...bidirectionalTransfer('oedo-shinjuku-nishiguchi', 'odq-shinjuku', 7, '西口地下広場→小田急改札'),
  // 新宿三丁目（丸ノ内・副都心・都営新宿）
  ...bidirectionalTransfer('maru-shinjuku-sanchome', 'fuku-shinjuku-sanchome', 4, '地下連絡通路経由'),
  ...bidirectionalTransfer('tshinjuku-shinjuku-sanchome', 'maru-shinjuku-sanchome', 4, '地下連絡通路経由'),
  ...bidirectionalTransfer('tshinjuku-shinjuku-sanchome', 'fuku-shinjuku-sanchome', 3, '地下連絡通路経由'),
  // 白金台・白金高輪・目黒（三田線↔南北線 同一ホーム共用区間）
  ...bidirectionalTransfer('mita-shirokanedai', 'namboku-shirokanedai', 1, '同一ホーム乗換'),
  ...bidirectionalTransfer('mita-shirokane-takanawa', 'namboku-shirokane-takanawa', 1, '同一ホーム乗換'),
  ...bidirectionalTransfer('mita-meguro', 'namboku-meguro', 1, '同一ホーム乗換'),
  ...bidirectionalTransfer('mita-meguro', 'ym-meguro', 4, '地下鉄連絡改札→JRホーム'),
  ...bidirectionalTransfer('namboku-meguro', 'ym-meguro', 4, '地下鉄連絡改札→JRホーム'),
  // 大手町 ↔ 東京
  ...bidirectionalTransfer('mita-otemachi', 'maru-tokyo', 7, '大手町・東京 地下連絡通路経由'),
  ...bidirectionalTransfer('tozai-otemachi', 'maru-tokyo', 6, '大手町・東京 地下連絡通路経由'),
  ...bidirectionalTransfer('chiyoda-otemachi', 'maru-tokyo', 6, '大手町・東京 地下連絡通路経由'),
  ...bidirectionalTransfer('hanzo-otemachi', 'maru-tokyo', 7, '大手町・東京 地下連絡通路経由'),
  // 銀座 ↔ 東銀座 ↔ 銀座一丁目 ↔ 有楽町 ↔ 日比谷
  ...bidirectionalTransfer('ginza-ginza', 'asakusa-higashi-ginza', 6, '銀座地下連絡通路経由'),
  ...bidirectionalTransfer('maru-ginza', 'asakusa-higashi-ginza', 7, '銀座地下連絡通路経由'),
  ...bidirectionalTransfer('hibiya-ginza', 'asakusa-higashi-ginza', 4, '地下直結連絡通路経由'),
  ...bidirectionalTransfer('maru-ginza', 'yura-ginza-itchome', 5, '地下連絡通路経由'),
  ...bidirectionalTransfer('ginza-ginza', 'yura-ginza-itchome', 5, '地下連絡通路経由'),
  ...bidirectionalTransfer('hibiya-ginza', 'yura-ginza-itchome', 6, '地下連絡通路経由'),
  ...bidirectionalTransfer('yura-yurakucho', 'mita-hibiya', 4, '有楽町〜日比谷 地下連絡通路経由'),
  ...bidirectionalTransfer('yura-yurakucho', 'chiyoda-hibiya', 4, '有楽町〜日比谷 地下連絡通路経由'),
  ...bidirectionalTransfer('yura-yurakucho', 'hibiya-hibiya', 5, '有楽町〜日比谷 地下連絡通路経由'),
  ...bidirectionalTransfer('yura-yurakucho', 'maru-ginza', 5, '銀座・有楽町 地下連絡通路経由'),
  // 赤坂見附 ↔ 永田町
  ...bidirectionalTransfer('ginza-akasaka-mitsuke', 'yura-nagatacho', 5, '改札内連絡通路経由（約5分）'),
  ...bidirectionalTransfer('ginza-akasaka-mitsuke', 'hanzo-nagatacho', 5, '改札内連絡通路経由（約5分）'),
  ...bidirectionalTransfer('ginza-akasaka-mitsuke', 'namboku-nagatacho', 6, '改札内連絡通路経由（約6分）'),
  ...bidirectionalTransfer('maru-akasaka-mitsuke', 'yura-nagatacho', 5, '改札内連絡通路経由（約5分）'),
  ...bidirectionalTransfer('maru-akasaka-mitsuke', 'hanzo-nagatacho', 5, '改札内連絡通路経由（約5分）'),
  ...bidirectionalTransfer('maru-akasaka-mitsuke', 'namboku-nagatacho', 6, '改札内連絡通路経由（約6分）'),
  // 溜池山王 ↔ 国会議事堂前
  ...bidirectionalTransfer('ginza-tameike-sanno', 'maru-kokkai-gijidomae', 5, '改札内地下連絡通路経由'),
  ...bidirectionalTransfer('ginza-tameike-sanno', 'chiyoda-kokkai-gijidomae', 5, '改札内地下連絡通路経由'),
  ...bidirectionalTransfer('namboku-tameike-sanno', 'maru-kokkai-gijidomae', 5, '改札内地下連絡通路経由'),
  ...bidirectionalTransfer('namboku-tameike-sanno', 'chiyoda-kokkai-gijidomae', 5, '改札内地下連絡通路経由'),
  // 人形町 ↔ 水天宮前
  ...bidirectionalTransfer('asakusa-ningyocho', 'hanzo-suitengumae', 6, '地上・地下連絡経由（徒歩約6分）'),
  ...bidirectionalTransfer('hibiya-ningyocho', 'hanzo-suitengumae', 6, '地上・地下連絡経由（徒歩約6分）'),
  // 東日本橋 ↔ 馬喰横山
  ...bidirectionalTransfer('asakusa-higashi-nihombashi', 'tshinjuku-bakuro-yokoyama', 3, '改札内地下連絡通路経由'),
  // 上野御徒町 ↔ 仲御徒町 ↔ 上野広小路
  ...bidirectionalTransfer('oedo-ueno-okachimachi', 'hibiya-naka-okachimachi', 4, '地下連絡通路経由'),
  ...bidirectionalTransfer('oedo-ueno-okachimachi', 'ginza-ueno-hirokoji', 3, '地下連絡通路経由'),
  ...bidirectionalTransfer('hibiya-naka-okachimachi', 'ginza-ueno-hirokoji', 4, '地下連絡通路経由'),
  // 御茶ノ水 ↔ 新御茶ノ水 ↔ 淡路町 ↔ 小川町
  ...bidirectionalTransfer('maru-ochanomizu', 'chiyoda-shin-ochanomizu', 4, '地上連絡（聖橋口方面）'),
  ...bidirectionalTransfer('chiyoda-shin-ochanomizu', 'maru-awajicho', 4, '改札内地下連絡通路経由'),
  ...bidirectionalTransfer('chiyoda-shin-ochanomizu', 'tshinjuku-ogawamachi', 4, '改札内地下連絡通路経由'),
  ...bidirectionalTransfer('maru-awajicho', 'tshinjuku-ogawamachi', 3, '改札内地下連絡通路経由'),
  // 築地 ↔ 築地市場（別駅名・徒歩圏）
  ...bidirectionalTransfer('hibiya-tsukiji', 'oedo-tsukijishijo', 6, '地上徒歩連絡（約6分）'),
  // 渋谷・赤羽・大崎・恵比寿・藤沢・鎌倉・片瀬江ノ島↔江ノ島
  ...bidirectionalTransfer('saikyo-shibuya', 'shonan-shibuya', 1, '同一ホーム（3・4番線）'),
  ...bidirectionalTransfer('saikyo-shibuya', 'ysk-shibuya', 1, '同一ホーム（1・2番線）'),
  ...bidirectionalTransfer('saikyo-shibuya', 'tkd-shibuya', 1, '同一ホーム（1・2番線）'),
  ...bidirectionalTransfer('ysk-shibuya', 'tkd-shibuya', 1, '同一ホーム（南行）'),
  ...bidirectionalTransfer('saikyo-akabane', 'shonan-akabane', 3, 'JR改札内 7・8番線↔3・4番線'),
  ...bidirectionalTransfer('odq-fujisawa', 'enoden-fujisawa', 5, '小田急先頭（1・2号車）改札→連絡デッキ経由で江ノ電2Fのりばへ'),
  ...bidirectionalTransfer('tkd-fujisawa', 'enoden-fujisawa', 5, 'JR南口→連絡デッキ経由で江ノ電2Fのりばへ'),
  ...bidirectionalTransfer('odq-fujisawa', 'tkd-fujisawa', 4, '小田急改札→JR南口改札'),
  ...bidirectionalTransfer('ysk-kamakura', 'enoden-kamakura', 4, 'JR西口方面連絡改札→江ノ電鎌倉駅ホーム'),
  ...bidirectionalTransfer('odq-katase-enoshima', 'enoden-enoshima', 10, '弁天橋・すばな通りを歩いて約10分（江の島観光ルート）'),
  // 有楽町線・副都心線 共用区間（同一ホーム）
  ...bidirectionalTransfer('yura-wakoshi', 'fuku-wakoshi', 1, '同一ホーム共用'),
  ...bidirectionalTransfer('yura-chikatetsu-narimasu', 'fuku-chikatetsu-narimasu', 1, '同一ホーム共用'),
  ...bidirectionalTransfer('yura-chikatetsu-akatsuka', 'fuku-chikatetsu-akatsuka', 1, '同一ホーム共用'),
  ...bidirectionalTransfer('yura-heiwadai', 'fuku-heiwadai', 1, '同一ホーム共用'),
  ...bidirectionalTransfer('yura-hikawadai', 'fuku-hikawadai', 1, '同一ホーム共用'),
  ...bidirectionalTransfer('yura-kotake-mukaihara', 'fuku-kotake-mukaihara', 1, '同一ホーム共用'),
  ...bidirectionalTransfer('yura-senkawa', 'fuku-senkawa', 1, '同一ホーム共用'),
  ...bidirectionalTransfer('yura-kanamecho', 'fuku-kanamecho', 1, '同一ホーム共用'),
  // 大崎・大船・戸塚（横須賀直通 ↔ 東海道直通）
  ...bidirectionalTransfer('ysk-osaki', 'tkd-osaki', 1, '同一ホーム'),
  ...bidirectionalTransfer('ysk-musashi-kosugi', 'tkd-musashi-kosugi', 1, '同一ホーム'),
  ...bidirectionalTransfer('ysk-yokohama', 'tkd-yokohama', 3, 'JR改札内連絡'),
  ...bidirectionalTransfer('ysk-totsuka', 'tkd-totsuka', 2, '同一ホーム'),
  ...bidirectionalTransfer('ysk-ofuna', 'tkd-ofuna', 3, 'JR改札内連絡'),
];

// 同一 groupId の別路線駅を自動で乗換リンク化する
function buildAllTransferLinks(): TransferLink[] {
  const seen = new Set<string>();
  const links: TransferLink[] = [];

  const push = (link: TransferLink) => {
    const key = `${link.fromStationId}->${link.toStationId}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push(link);
  };

  for (const explicit of EXPLICIT_TRANSFER_LINKS) {
    push(explicit);
  }

  const byGroup = new Map<string, Station[]>();
  for (const st of STATIONS) {
    if (st.isPassOnlyOnLine) continue;
    const arr = byGroup.get(st.groupId);
    if (arr) arr.push(st);
    else byGroup.set(st.groupId, [st]);
  }

  for (const groupStations of byGroup.values()) {
    if (groupStations.length < 2) continue;
    for (let i = 0; i < groupStations.length; i++) {
      for (let j = i + 1; j < groupStations.length; j++) {
        const a = groupStations[i];
        const b = groupStations[j];
        if (a.lineId === b.lineId) continue;

        const sameOp = a.operator === b.operator;
        const walkMinutes = sameOp ? 4 : 5;
        const note = `${a.name}駅 乗換連絡（約${walkMinutes}分）`;
        push({ fromStationId: a.id, toStationId: b.id, walkMinutes, note });
        push({ fromStationId: b.id, toStationId: a.id, walkMinutes, note });
      }
    }
  }

  return links;
}

export const TRANSFER_LINKS: TransferLink[] = buildAllTransferLinks();

export interface StationGroupOption {
  groupId: string;
  name: string;
  kana: string;
  lines: { lineId: string; shortName: string; color: string; operator: OperatorId; code?: string }[];
  exits?: StationExit[];
}

export function getStationGroupOptions(): StationGroupOption[] {
  const map = new Map<string, StationGroupOption>();
  for (const st of STATIONS) {
    if (st.isPassOnlyOnLine) continue;
    const line = LINE_BY_ID[st.lineId];
    if (!line) continue;
    let entry = map.get(st.groupId);
    if (!entry) {
      entry = {
        groupId: st.groupId,
        name: st.name,
        kana: st.kana,
        lines: [],
        exits: STATION_EXITS_BY_GROUP[st.groupId],
      };
      map.set(st.groupId, entry);
    }
    if (!entry.lines.some((l) => l.lineId === st.lineId)) {
      entry.lines.push({
        lineId: line.id,
        shortName: line.shortName,
        color: line.color,
        operator: line.operator,
        code: st.code,
      });
    }
  }
  return Array.from(map.values());
}

export const STATION_GROUPS = getStationGroupOptions();

export const TRANSFER_LINKS_FROM: Record<string, TransferLink[]> = {};
for (const link of TRANSFER_LINKS) {
  if (!TRANSFER_LINKS_FROM[link.fromStationId]) {
    TRANSFER_LINKS_FROM[link.fromStationId] = [];
  }
  TRANSFER_LINKS_FROM[link.fromStationId].push(link);
}
