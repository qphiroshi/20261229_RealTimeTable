// リアルタイム時刻表＆乗車ナビ 共通データ型定義

export type OperatorId = 'Toei' | 'TokyoMetro' | 'JR-East' | 'Seibu' | 'Odakyu' | 'Enoden';

export type TrainType =
  | 'local'
  | 'rapid'
  | 'commuter_rapid'
  | 'express'
  | 'rapid_express'
  | 'airport_rapid'
  | 'tokaido_rapid'
  | 'shonan_local'
  | 'shonan_rapid';

export type TimetableSource = 'gtfs-real' | 'odpt-real' | 'estimated';

export type ServiceType = 'weekday' | 'holiday';

export type CrowdLevel = 'empty' | 'moderate' | 'crowded';

export type TimeSlot = 'morning' | 'daytime' | 'evening' | 'night';

export type Direction = 'outbound' | 'inbound';

// 将来の「目的地間ナビ＆改札出口案内」拡張用ノード
export interface StationExit {
  id: string;
  name: string;
  lat: number;
  lng: number;
  nearestCar?: number;
  nearestDoor?: number;
  hasEscalator?: boolean;
  hasElevator?: boolean;
  note?: string;
}

export interface Station {
  id: string;
  groupId: string;
  name: string;
  kana: string;
  code?: string;
  operator: OperatorId;
  lineId: string;
  lat: number;
  lng: number;
  isUnderground: boolean;
  // 湘南新宿ラインの通過専用ノードなど、乗車・降車検索の対象外にする場合 true
  isPassOnlyOnLine?: boolean;
  exits?: StationExit[];
}

export interface Line {
  id: string;
  name: string;
  shortName: string;
  operator: OperatorId;
  color: string;
  isUnderground: boolean;
  defaultCarCount: number;
  stationIds: string[];
  odptRailwayId?: string;
  // 6の字運転など環状接続がある路線フラグ
  isLoopSixShape?: boolean;
}

export interface TransferLink {
  fromStationId: string;
  toStationId: string;
  walkMinutes: number;
  note: string;
}

export interface TripStop {
  stationId: string;
  arrivalSec: number;
  departureSec: number;
  platform?: string;
}

export interface TrainTrip {
  tripId: string;
  trainNumber: string;
  lineId: string;
  direction: Direction;
  directionLabel: string;
  trainType: TrainType;
  trainTypeName: string;
  destinationName: string;
  destinationLabel?: string;
  carCount: number;
  stops: TripStop[];
  serviceType: ServiceType;
  odptTrainNumber?: string;
  // 候補検索用に遅延を反映した便でも、乗車後は元の時刻に最新の遅延を加算する。
  scheduledStops?: TripStop[];
  liveDelaySec?: number;
  timetableSource?: TimetableSource;
}

export interface CarRecommendation {
  carNumber: number;
  doorNumber?: number;
  facilities: ('escalator' | 'elevator' | 'stairs')[];
  label: string;
  priority: 'best' | 'good';
}

export interface CarGuidance {
  id: string;
  stationId: string;
  lineId: string;
  direction: Direction;
  targetType: 'transfer' | 'exit';
  targetId: string;
  targetLabel: string;
  carCount: number;
  recommendations: CarRecommendation[];
  crowdByTimeSlot: Record<TimeSlot, CrowdLevel[]>;
  greenCars?: number[];
  note: string;
  isUserCustom?: boolean;
}

export interface UserCrowdLog {
  id: string;
  lineId: string;
  direction: Direction;
  carNumber: number;
  hour: number;
  level: CrowdLevel;
  createdAt: number;
}

export interface RealtimeTrainPosition {
  tripId?: string;
  expiresAt?: number;
  trainNumber: string;
  lineId: string;
  fromStationId: string;
  toStationId: string | null;
  delaySec: number;
  source: 'odpt' | 'gps' | 'schedule';
  updatedAt: number;
}

export interface OdptServiceAlert {
  expiresAt?: number;
  lineId: string;
  operator: OperatorId;
  status: string;
  text: string;
  updatedAt: string;
}

export interface RailJourneyLeg {
  kind: 'rail';
  trip: TrainTrip;
  line: Line;
  boardStation: Station;
  alightStation: Station;
  boardStopIndex: number;
  alightStopIndex: number;
  carGuidance: CarGuidance;
  // 乗換で降りた場合、次の路線ID
  transferToLineId?: string;
}

export interface TransferJourneyLeg {
  kind: 'transfer';
  fromStation: Station;
  toStation: Station;
  walkMinutes: number;
  note: string;
}

export type JourneyLeg = RailJourneyLeg | TransferJourneyLeg;

export interface JourneyCandidate {
  id: string;
  legs: JourneyLeg[];
  departureSec: number;
  arrivalSec: number;
  totalMinutes: number;
  transferCount: number;
  summaryLabel: string;
  isSubwayOnly: boolean;
  // ダイヤ出典（全区間公式 / 一部公式 / 目安）
  timetableSource: 'real' | 'mixed' | 'estimated';
  // 候補の並び替え・多様性判定用の特徴キー（経由駅＋路線＋種別）
  routeSignature: string;
  // 同一発車便内の乗換パターン表示用ラベルと識別キー
  patternLabel: string;
  patternKey: string;
  // 同じ1本目の列車から選べる主な乗換パターン一覧（ネスト要素の alternatives は []）
  alternatives: JourneyCandidate[];
}

// 乗車後の詳細画面で「実際にどの電車に乗ったか」を選ぶための便候補
export interface LegTrainOption {
  trip: TrainTrip;
  boardStopIndex: number;
  alightStopIndex: number;
  departureSec: number;
  arrivalSec: number;
  durationMinutes: number;
  isCurrentSelected: boolean;
  connectionStatus: 'comfortable' | 'tight' | 'earlier' | 'missed';
}

export interface TimelineStationEntry {
  station: Station;
  isStop: boolean;
  isOrigin: boolean;
  isDestination: boolean;
  // 停車駅はダイヤ時刻、通過駅は駅間距離比率から推定した時刻
  scheduledArrivalSec: number;
  scheduledDepartureSec: number;
  estimatedPassSec: number;
  platform?: string;
  cumulativeDistanceKm: number;
}

export interface LiveTrainState {
  effectiveSec: number;
  delaySec: number;
  status: 'before_boarding' | 'stopped' | 'running' | 'arrived';
  // 現在地（停車駅または直前の駅、直後の駅）
  currentStation: Station;
  fromStation: Station;
  toStation: Station | null;
  segmentProgress: number; // 0〜1
  timelineIndex: number;
  headlineText: string;
  subText: string;
  lat: number;
  lng: number;
  arrivalScheduledSec: number;
  arrivalEstimatedSec: number;
  remainingSec: number;
  remainingMinutes: number;
  remainingStopsCount: number;
  remainingAllStationsCount: number;
  source: 'odpt' | 'gps' | 'schedule';
}

export interface FavoriteRoute {
  id: string;
  label: string;
  originGroupId: string;
  destinationGroupId: string;
  preferredExitId?: string;
}

export type MapProvider = 'gsi' | 'google';

export interface AppSettings {
  odptToken: string;
  odptProxyUrl: string;
  googleMapsApiKey: string;
  mapProvider: MapProvider;
  walkOffsetMin: number;
  autoDetectBoarding: boolean;
  alightAlertEnabled: boolean;
  theme: 'dark' | 'light';
}

export interface GpsCoordinate {
  lat: number;
  lng: number;
  accuracy?: number;
  speed?: number | null;
  timestamp: number;
}
