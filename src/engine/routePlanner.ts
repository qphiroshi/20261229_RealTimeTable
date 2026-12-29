import { getTimeSlot, resolveCarGuidance } from '../data/carGuidanceData';
import { LINE_BY_ID, OPERATORS, STATION_BY_ID, STATIONS, TRANSFER_LINKS_FROM } from '../data/tokyoNetwork';
import {
  getEffectiveTripsByLine,
  getRealTimetableVersion,
  livePositionFor,
} from '../services/realTimetableStore';
import {
  CarGuidance,
  CrowdLevel,
  JourneyCandidate,
  JourneyLeg,
  LegTrainOption,
  RailJourneyLeg,
  ServiceType,
  Station,
  TimetableSource,
  TrainTrip,
  TransferJourneyLeg,
  UserCrowdLog,
} from '../types/transit';
import { haversineDistanceKm } from '../utils/time';

export interface RouteSearchParams {
  originGroupId: string;
  destinationGroupId: string;
  currentTimeSec: number;
  serviceType: ServiceType;
  walkOffsetMin?: number;
  includeDeparted?: boolean;
  subwayOnly?: boolean;
  maxCandidates?: number;
  preferredExitId?: string;
  customGuidances?: Record<string, CarGuidance>;
  crowdLogs?: UserCrowdLog[];
}

interface LineHop {
  lineId: string;
  boardStationId: string;
  alightStationId: string;
}

interface RawPathPattern {
  hops: LineHop[];
  transfers: { fromStationId: string; toStationId: string; walkMinutes: number; note: string }[];
  isSubwayOnly: boolean;
  approxDistanceKm: number;
}

interface StationDepartureEntry {
  trip: TrainTrip;
  boardStopIndex: number;
  depSec: number;
  stopIndexMap: Map<string, number>;
}

// ===== 駅別・発車時刻順インデックス（バイナリサーチ用） =====
let cachedIndexVersion = -1;
const stationDepartureIndex = new Map<string, StationDepartureEntry[]>();

function ensureIndexVersion() {
  const v = getRealTimetableVersion();
  if (v !== cachedIndexVersion) {
    stationDepartureIndex.clear();
    cachedIndexVersion = v;
  }
}

function getStationDepartures(
  serviceType: ServiceType,
  lineId: string,
  boardStationId: string,
): StationDepartureEntry[] {
  ensureIndexVersion();
  const key = `${serviceType}|${lineId}|${boardStationId}`;
  const cached = stationDepartureIndex.get(key);
  if (cached) return cached;

  const lineTrips = getEffectiveTripsByLine(serviceType)[lineId] ?? [];
  const entries: StationDepartureEntry[] = [];

  for (const trip of lineTrips) {
    const boardIdx = trip.stops.findIndex((st) => st.stationId === boardStationId);
    if (boardIdx === -1) continue;
    const stopIndexMap = new Map<string, number>();
    for (let i = 0; i < trip.stops.length; i++) {
      stopIndexMap.set(trip.stops[i].stationId, i);
    }
    entries.push({
      trip,
      boardStopIndex: boardIdx,
      depSec: trip.stops[boardIdx].departureSec,
      stopIndexMap,
    });
  }

  entries.sort((a, b) => a.depSec - b.depSec);
  stationDepartureIndex.set(key, entries);
  return entries;
}

function lowerBoundByDepSec(entries: StationDepartureEntry[], targetSec: number): number {
  let lo = 0;
  let hi = entries.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (entries[mid].depSec < targetSec) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// ===== 経路パターン探索（メモ化＋距離枝刈り） =====
const patternCache = new Map<string, RawPathPattern[]>();

function getStationsByGroup(groupId: string, subwayOnly: boolean): Station[] {
  return STATIONS.filter((st) => {
    if (st.groupId !== groupId || st.isPassOnlyOnLine) return false;
    if (subwayOnly && !OPERATORS[st.operator].isSubway) return false;
    return true;
  });
}

function calcPatternDistanceKm(hops: LineHop[]): number {
  let sum = 0;
  for (const h of hops) {
    const a = STATION_BY_ID[h.boardStationId];
    const b = STATION_BY_ID[h.alightStationId];
    if (a && b) sum += haversineDistanceKm(a.lat, a.lng, b.lat, b.lng);
  }
  return sum;
}

function findReachableStopsOnLine(
  boardStation: Station,
  destinationGroupId: string,
  subwayOnly: boolean,
): { station: Station; isDest: boolean }[] {
  const line = LINE_BY_ID[boardStation.lineId];
  if (!line) return [];
  if (subwayOnly && !OPERATORS[line.operator].isSubway) return [];

  const result: { station: Station; isDest: boolean }[] = [];
  const seen = new Set<string>();

  for (const stId of line.stationIds) {
    if (stId === boardStation.id) continue;
    const st = STATION_BY_ID[stId];
    if (!st || st.isPassOnlyOnLine) continue;
    if (seen.has(st.id)) continue;

    const isDest = st.groupId === destinationGroupId;
    const hasTransfer = (TRANSFER_LINKS_FROM[st.id] ?? []).some((link) => {
      const target = STATION_BY_ID[link.toStationId];
      if (!target || target.isPassOnlyOnLine) return false;
      if (subwayOnly && !OPERATORS[target.operator].isSubway) return false;
      return true;
    });

    if (isDest || hasTransfer) {
      seen.add(st.id);
      result.push({ station: st, isDest });
    }
  }
  return result;
}

function discoverPathPatterns(
  originGroupId: string,
  destinationGroupId: string,
  subwayOnly: boolean,
): RawPathPattern[] {
  if (originGroupId === destinationGroupId) return [];
  const cacheKey = `${originGroupId}|${destinationGroupId}|${subwayOnly ? 1 : 0}`;
  const cached = patternCache.get(cacheKey);
  if (cached) return cached;

  const startStations = getStationsByGroup(originGroupId, subwayOnly);
  const destStations = getStationsByGroup(destinationGroupId, subwayOnly);
  if (startStations.length === 0 || destStations.length === 0) {
    patternCache.set(cacheKey, []);
    return [];
  }

  const directDistKm = haversineDistanceKm(
    startStations[0].lat,
    startStations[0].lng,
    destStations[0].lat,
    destStations[0].lng,
  );
  const maxOneTransferDist = Math.max(18, directDistKm * 2.5 + 10);
  const maxTwoTransferDist = Math.max(16, directDistKm * 2.2 + 10);

  const patterns: RawPathPattern[] = [];
  const seenSignatures = new Set<string>();

  const registerPattern = (
    hops: LineHop[],
    transfers: RawPathPattern['transfers'],
    isSubwayOnly: boolean,
  ) => {
    const sig = hops.map((h) => `${h.lineId}:${h.boardStationId}->${h.alightStationId}`).join('|');
    if (seenSignatures.has(sig)) return;
    const approxDistanceKm = calcPatternDistanceKm(hops);
    if (hops.length === 2 && approxDistanceKm > maxOneTransferDist) return;
    if (hops.length === 3 && approxDistanceKm > maxTwoTransferDist) return;
    seenSignatures.add(sig);
    patterns.push({ hops, transfers, isSubwayOnly, approxDistanceKm });
  };

  for (const st0 of startStations) {
    const reachable1 = findReachableStopsOnLine(st0, destinationGroupId, subwayOnly);

    for (const r1 of reachable1) {
      if (r1.isDest) {
        registerPattern(
          [{ lineId: st0.lineId, boardStationId: st0.id, alightStationId: r1.station.id }],
          [],
          OPERATORS[st0.operator].isSubway,
        );
        continue;
      }

      // 既に遠回り過ぎる1区間目なら次の乗換探索を早期打ち切り
      const leg1Dist = haversineDistanceKm(st0.lat, st0.lng, r1.station.lat, r1.station.lng);
      if (leg1Dist > maxTwoTransferDist) continue;

      const links1 = TRANSFER_LINKS_FROM[r1.station.id] ?? [];
      for (const link1 of links1) {
        const st1 = STATION_BY_ID[link1.toStationId];
        if (!st1 || st1.isPassOnlyOnLine) continue;
        if (subwayOnly && !OPERATORS[st1.operator].isSubway) continue;
        if (st1.lineId === st0.lineId && st1.groupId !== 'tochomae') continue;
        if (st1.groupId === originGroupId) continue;

        const reachable2 = findReachableStopsOnLine(st1, destinationGroupId, subwayOnly);
        for (const r2 of reachable2) {
          if (r2.isDest) {
            registerPattern(
              [
                { lineId: st0.lineId, boardStationId: st0.id, alightStationId: r1.station.id },
                { lineId: st1.lineId, boardStationId: st1.id, alightStationId: r2.station.id },
              ],
              [link1],
              OPERATORS[st0.operator].isSubway && OPERATORS[st1.operator].isSubway,
            );
            continue;
          }

          if (r2.station.groupId === r1.station.groupId || r2.station.groupId === originGroupId) {
            continue;
          }
          const leg2Dist = haversineDistanceKm(st1.lat, st1.lng, r2.station.lat, r2.station.lng);
          if (leg1Dist + leg2Dist > maxTwoTransferDist) continue;

          const links2 = TRANSFER_LINKS_FROM[r2.station.id] ?? [];
          for (const link2 of links2) {
            const st2 = STATION_BY_ID[link2.toStationId];
            if (!st2 || st2.isPassOnlyOnLine) continue;
            if (subwayOnly && !OPERATORS[st2.operator].isSubway) continue;
            if (st2.lineId === st1.lineId || st2.lineId === st0.lineId) continue;
            if (st2.groupId === originGroupId || st2.groupId === r1.station.groupId) continue;

            const destHit = findReachableStopsOnLine(st2, destinationGroupId, subwayOnly).find(
              (x) => x.isDest,
            );
            if (destHit) {
              registerPattern(
                [
                  { lineId: st0.lineId, boardStationId: st0.id, alightStationId: r1.station.id },
                  { lineId: st1.lineId, boardStationId: st1.id, alightStationId: r2.station.id },
                  { lineId: st2.lineId, boardStationId: st2.id, alightStationId: destHit.station.id },
                ],
                [link1, link2],
                OPERATORS[st0.operator].isSubway &&
                  OPERATORS[st1.operator].isSubway &&
                  OPERATORS[st2.operator].isSubway,
              );
            }
          }
        }
      }
    }
  }

  // 乗換回数が少ない順、同数なら総直線距離が短い順
  patterns.sort((a, b) => {
    if (a.hops.length !== b.hops.length) return a.hops.length - b.hops.length;
    return a.approxDistanceKm - b.approxDistanceKm;
  });

  // 乗換0〜1回は全件保持、乗換2回は距離順上位40件に絞り込んで21路線でも高速探索
  const lowTransfer = patterns.filter((p) => p.hops.length <= 2).slice(0, 120);
  const twoTransfer = patterns.filter((p) => p.hops.length === 3).slice(0, 40);
  const result = [...lowTransfer, ...twoTransfer];
  patternCache.set(cacheKey, result);
  return result;
}

// バイナリサーチで earliestDepartureSec 以降の列車を高速検索
function findTripsForHop(
  lineId: string,
  boardStationId: string,
  alightStationId: string,
  earliestDepartureSec: number,
  serviceType: ServiceType,
  limit: number,
  includeDeparted = false,
): { trip: TrainTrip; boardStopIndex: number; alightStopIndex: number }[] {
  const entries = getStationDepartures(serviceType, lineId, boardStationId);
  if (entries.length === 0) return [];

  const startIdx = lowerBoundByDepSec(entries, earliestDepartureSec);
  const matches: { trip: TrainTrip; boardStopIndex: number; alightStopIndex: number }[] = [];

  for (let i = startIdx; i < entries.length; i++) {
    const entry = entries[i];
    const live = livePositionFor(entry.trip);
    if (!includeDeparted && live) {
      const ids = LINE_BY_ID[lineId].stationIds;
      const distance = ids.indexOf(live.fromStationId) - ids.indexOf(boardStationId);
      if ((entry.trip.direction === 'outbound' ? distance : -distance) > 0 ||
          (distance === 0 && live.toStationId)) continue;
    }
    const alightIdx = entry.stopIndexMap.get(alightStationId);
    if (alightIdx === undefined || alightIdx <= entry.boardStopIndex) continue;

    matches.push({
      trip: entry.trip,
      boardStopIndex: entry.boardStopIndex,
      alightStopIndex: alightIdx,
    });
    if (matches.length >= limit) break;
  }

  return matches;
}

function mergeCrowdLogs(
  guidance: CarGuidance,
  logs: UserCrowdLog[] | undefined,
  hour: number,
): CarGuidance {
  if (!logs || logs.length === 0) return guidance;
  const relevant = logs.filter(
    (l) => l.lineId === guidance.lineId && l.direction === guidance.direction && Math.abs(l.hour - hour) <= 1,
  );
  if (relevant.length === 0) return guidance;

  const slot = getTimeSlot(hour);
  const updatedSlot = [...guidance.crowdByTimeSlot[slot]];
  const latestByCar = new Map<number, CrowdLevel>();
  for (const log of [...relevant].sort((a, b) => a.createdAt - b.createdAt)) {
    latestByCar.set(log.carNumber, log.level);
  }
  for (const [car, level] of latestByCar.entries()) {
    if (car >= 1 && car <= updatedSlot.length) {
      updatedSlot[car - 1] = level;
    }
  }

  return {
    ...guidance,
    crowdByTimeSlot: {
      ...guidance.crowdByTimeSlot,
      [slot]: updatedSlot,
    },
  };
}

function computeCandidateTimetableSource(legs: JourneyLeg[]): 'real' | 'mixed' | 'estimated' {
  const railLegs = legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
  let realCount = 0;
  for (const leg of railLegs) {
    const src: TimetableSource = leg.trip.timetableSource ?? 'estimated';
    if (src === 'gtfs-real' || src === 'odpt-real') realCount++;
  }
  if (realCount === 0) return 'estimated';
  if (realCount === railLegs.length) return 'real';
  return 'mixed';
}

function buildSummaryLabel(legs: JourneyLeg[]): string {
  const railLegs = legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
  if (railLegs.length === 1) {
    return `${railLegs[0].line.shortName}（${railLegs[0].trip.trainTypeName}・直通）`;
  }
  const vias = railLegs
    .slice(0, -1)
    .map((l) => l.alightStation.name)
    .join('・');
  const last = railLegs[railLegs.length - 1];
  return `${vias}経由（${last.line.shortName} ${last.trip.trainTypeName}）`;
}

function buildPatternKey(legs: JourneyLeg[]): string {
  const railLegs = legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
  if (railLegs.length <= 1) {
    return `direct:${railLegs[0]?.line.id ?? ''}`;
  }
  return railLegs
    .slice(0, -1)
    .map((l, idx) => `${l.alightStation.groupId}:${railLegs[idx + 1].line.id}`)
    .join('|');
}

function buildPatternLabel(legs: JourneyLeg[]): string {
  const railLegs = legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
  if (railLegs.length <= 1) return '直通';
  if (railLegs.length === 2) {
    return `${railLegs[0].alightStation.name}乗換 (${railLegs[1].line.shortName})`;
  }
  return `${railLegs[0].alightStation.name}・${railLegs[1].alightStation.name}乗換`;
}

// 現在時刻以降のリアルタイム乗換候補を探索するメイン関数
export function findRealtimeJourneys(params: RouteSearchParams): JourneyCandidate[] {
  const {
    originGroupId,
    destinationGroupId,
    currentTimeSec,
    serviceType,
    walkOffsetMin = 0,
    subwayOnly = false,
    maxCandidates = 4,
    preferredExitId,
    customGuidances,
    crowdLogs,
  } = params;

  const earliestBoardSec = currentTimeSec + walkOffsetMin * 60;
  const hour = Math.floor(currentTimeSec / 3600) % 24;
  const activePatterns = discoverPathPatterns(originGroupId, destinationGroupId, subwayOnly);

  const rawCandidates: JourneyCandidate[] = [];

  for (const pattern of activePatterns) {
    const firstHop = pattern.hops[0];
    const firstMatches = findTripsForHop(
      firstHop.lineId,
      firstHop.boardStationId,
      firstHop.alightStationId,
      earliestBoardSec,
      serviceType,
      6,
      params.includeDeparted,
    );

    for (const m0 of firstMatches) {
      const legs: JourneyLeg[] = [];
      let valid = true;
      let cursorArrivalSec = m0.trip.stops[m0.alightStopIndex].arrivalSec;

      const buildRailLeg = (
        hop: LineHop,
        match: { trip: TrainTrip; boardStopIndex: number; alightStopIndex: number },
        transferToLineId?: string,
      ): RailJourneyLeg => {
        const line = LINE_BY_ID[hop.lineId];
        const boardStation = STATION_BY_ID[hop.boardStationId];
        const alightStation = STATION_BY_ID[hop.alightStationId];
        const baseGuidance = resolveCarGuidance({
          boardStationId: boardStation.id,
          alightStationId: alightStation.id,
          lineId: line.id,
          direction: match.trip.direction,
          carCount: match.trip.carCount,
          transferToLineId,
          preferredExitId: transferToLineId ? undefined : preferredExitId,
          customGuidances,
        });
        return {
          kind: 'rail',
          trip: match.trip,
          line,
          boardStation,
          alightStation,
          boardStopIndex: match.boardStopIndex,
          alightStopIndex: match.alightStopIndex,
          carGuidance: mergeCrowdLogs(baseGuidance, crowdLogs, hour),
          transferToLineId,
        };
      };

      legs.push(buildRailLeg(firstHop, m0, pattern.hops[1]?.lineId));

      for (let h = 1; h < pattern.hops.length; h++) {
        const transfer = pattern.transfers[h - 1];
        const nextHop = pattern.hops[h];
        const transferLeg: TransferJourneyLeg = {
          kind: 'transfer',
          fromStation: STATION_BY_ID[transfer.fromStationId],
          toStation: STATION_BY_ID[transfer.toStationId],
          walkMinutes: transfer.walkMinutes,
          note: transfer.note,
        };
        legs.push(transferLeg);

        const nextEarliest = cursorArrivalSec + transfer.walkMinutes * 60;
        const nextMatches = findTripsForHop(
          nextHop.lineId,
          nextHop.boardStationId,
          nextHop.alightStationId,
          nextEarliest,
          serviceType,
          1,
        );

        if (nextMatches.length === 0) {
          valid = false;
          break;
        }
        const mNext = nextMatches[0];
        legs.push(buildRailLeg(nextHop, mNext, pattern.hops[h + 1]?.lineId));
        cursorArrivalSec = mNext.trip.stops[mNext.alightStopIndex].arrivalSec;
      }

      if (!valid) continue;

      const departureSec = m0.trip.stops[m0.boardStopIndex].departureSec;
      const arrivalSec = cursorArrivalSec;
      const totalMinutes = Math.max(1, Math.round((arrivalSec - departureSec) / 60));
      const transferCount = pattern.transfers.length;
      const railLegs = legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
      const routeSignature = railLegs
        .map((l) => `${l.line.id}:${l.trip.trainType}:${l.alightStation.groupId}`)
        .join('>');
      const tripSignature = railLegs.map((l) => l.trip.tripId).join('|');
      const patternKey = buildPatternKey(legs);
      const patternLabel = buildPatternLabel(legs);

      rawCandidates.push({
        id: `${tripSignature}-${patternKey}`,
        legs,
        departureSec,
        arrivalSec,
        totalMinutes,
        transferCount,
        summaryLabel: buildSummaryLabel(legs),
        isSubwayOnly: pattern.isSubwayOnly,
        timetableSource: computeCandidateTimetableSource(legs),
        routeSignature,
        patternKey,
        patternLabel,
        alternatives: [],
      });
    }
  }

  // 1本目の乗車便（tripId + boardStation.id）ごとにグルーピング
  const groupedByFirstTrip = new Map<string, JourneyCandidate[]>();
  for (const cand of rawCandidates) {
    const firstRail = getFirstRailLeg(cand);
    const groupKey = `${firstRail.trip.tripId}|${firstRail.boardStation.id}`;
    const list = groupedByFirstTrip.get(groupKey);
    if (list) list.push(cand);
    else groupedByFirstTrip.set(groupKey, [cand]);
  }

  const groupedCandidates: JourneyCandidate[] = [];
  for (const groupList of groupedByFirstTrip.values()) {
    const bestByPattern = new Map<string, JourneyCandidate>();
    for (const cand of groupList) {
      const prev = bestByPattern.get(cand.patternKey);
      if (
        !prev ||
        cand.arrivalSec < prev.arrivalSec ||
        (cand.arrivalSec === prev.arrivalSec && cand.transferCount < prev.transferCount)
      ) {
        bestByPattern.set(cand.patternKey, cand);
      }
    }

    const patternList = Array.from(bestByPattern.values());
    patternList.sort((a, b) => {
      if (a.arrivalSec !== b.arrivalSec) return a.arrivalSec - b.arrivalSec;
      if (a.transferCount !== b.transferCount) return a.transferCount - b.transferCount;
      return a.departureSec - b.departureSec;
    });

    if (patternList.length === 0) continue;
    const bestArr = patternList[0].arrivalSec;
    const hasLowTransfer = patternList.some((p) => p.transferCount <= 1);

    const filtered = patternList.filter((p) => {
      if (p.transferCount <= 1) return p.arrivalSec <= bestArr + 1500;
      return !hasLowTransfer || p.arrivalSec <= bestArr + 180;
    });

    const sortedForAlts = [...(filtered.length > 0 ? filtered : [patternList[0]])].sort((a, b) => {
      const aLow = a.transferCount <= 1 ? 0 : 1;
      const bLow = b.transferCount <= 1 ? 0 : 1;
      if (aLow !== bLow) return aLow - bLow;
      if (a.arrivalSec !== b.arrivalSec) return a.arrivalSec - b.arrivalSec;
      return a.departureSec - b.departureSec;
    });

    const alternatives: JourneyCandidate[] = sortedForAlts.slice(0, 3).map((item) => ({
      ...item,
      alternatives: [],
    }));

    const primary = alternatives[0];
    groupedCandidates.push({
      ...primary,
      alternatives,
    });
  }

  const minTransfersOverall = groupedCandidates.reduce(
    (min, g) => Math.min(min, g.transferCount),
    Number.POSITIVE_INFINITY,
  );
  const fastestDurationOverall = groupedCandidates.reduce(
    (min, g) => Math.min(min, g.arrivalSec - g.departureSec),
    Number.POSITIVE_INFINITY,
  );

  const directLineIds = new Set<string>(
    groupedCandidates
      .filter((g) => g.transferCount === 0)
      .map((g) => getFirstRailLeg(g).line.id),
  );

  const practicalGroups = groupedCandidates.filter((g) => {
    const duration = g.arrivalSec - g.departureSec;
    // 直通路線が既に存在する場合、わざわざ他路線を挟んで同じ直通路線へ乗り直す冗長な経路を除外
    if (directLineIds.size > 0 && g.transferCount >= 1) {
      const railLegs = g.legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
      const lastLineId = railLegs[railLegs.length - 1]?.line.id;
      const firstLineId = railLegs[0]?.line.id;
      if (directLineIds.has(lastLineId) || directLineIds.has(firstLineId)) {
        return false;
      }
      // 同一区間の途中駅へ行って戻るだけの冗長な乗換も除外（例：新宿→渋谷→藤沢 など）
      if (railLegs.some((l) => l.line.id === 'jr-yamanote' || l.line.id === 'jr-saikyo' || l.line.id === 'jr-shonan')) {
        if (duration > fastestDurationOverall + 120) {
          return false;
        }
      }
    }
    if (minTransfersOverall <= 1 && g.transferCount >= 2 && duration > fastestDurationOverall + 600) {
      return false;
    }
    // 乗換0〜1回でも極端な大回り（最速所要時間+60分超）を除外
    // ※ 小田急＋江ノ電など観光ルートの1回乗換候補を確実に残す
    if (duration > fastestDurationOverall + 3600) {
      return false;
    }
    return true;
  });

  const finalGroups = practicalGroups.length > 0 ? practicalGroups : groupedCandidates;

  finalGroups.sort((a, b) => {
    if (a.departureSec !== b.departureSec) return a.departureSec - b.departureSec;
    if (a.arrivalSec !== b.arrivalSec) return a.arrivalSec - b.arrivalSec;
    return a.transferCount - b.transferCount;
  });

  return finalGroups.slice(0, maxCandidates);
}

export function getFirstRailLeg(candidate: JourneyCandidate): RailJourneyLeg {
  const leg = candidate.legs.find((l): l is RailJourneyLeg => l.kind === 'rail');
  if (!leg) throw new Error('鉄道区間が存在しません');
  return leg;
}

// 乗車後の詳細画面で、特定区間に乗れる前後便（バイナリサーチで高速取得）
export function findAlternativeTripsForLeg(params: {
  leg: RailJourneyLeg;
  currentTimeSec: number;
  prevArrivalPlusWalkSec?: number;
  serviceType: ServiceType;
  countBefore?: number;
  countAfter?: number;
}): LegTrainOption[] {
  const {
    leg,
    currentTimeSec,
    prevArrivalPlusWalkSec,
    serviceType,
    countBefore = 2,
    countAfter = 5,
  } = params;

  const entries = getStationDepartures(serviceType, leg.line.id, leg.boardStation.id);
  const allMatches: {
    trip: TrainTrip;
    boardStopIndex: number;
    alightStopIndex: number;
    departureSec: number;
    arrivalSec: number;
  }[] = [];

  // 前後60分圏内のインデックス範囲を探索して高速化（ただし現在選択中の便は必ず含める）
  const windowStart = Math.min(currentTimeSec, prevArrivalPlusWalkSec ?? currentTimeSec) - 45 * 60;
  const windowEnd = Math.max(currentTimeSec, leg.trip.stops[leg.boardStopIndex].departureSec) + 90 * 60;
  const startIdx = Math.max(0, lowerBoundByDepSec(entries, windowStart));

  let selectedIncluded = false;
  for (let i = startIdx; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.depSec > windowEnd && selectedIncluded) break;
    const alightIdx = entry.stopIndexMap.get(leg.alightStation.id);
    if (alightIdx === undefined || alightIdx <= entry.boardStopIndex) continue;

    if (entry.trip.tripId === leg.trip.tripId) selectedIncluded = true;
    allMatches.push({
      trip: entry.trip,
      boardStopIndex: entry.boardStopIndex,
      alightStopIndex: alightIdx,
      departureSec: entry.depSec,
      arrivalSec: entry.trip.stops[alightIdx].arrivalSec,
    });
  }

  if (!selectedIncluded) {
    for (const entry of entries) {
      if (entry.trip.tripId !== leg.trip.tripId) continue;
      const alightIdx = entry.stopIndexMap.get(leg.alightStation.id);
      if (alightIdx !== undefined && alightIdx > entry.boardStopIndex) {
        allMatches.push({
          trip: entry.trip,
          boardStopIndex: entry.boardStopIndex,
          alightStopIndex: alightIdx,
          departureSec: entry.depSec,
          arrivalSec: entry.trip.stops[alightIdx].arrivalSec,
        });
      }
      break;
    }
    allMatches.sort((a, b) => a.departureSec - b.departureSec);
  }

  if (allMatches.length === 0) return [];

  const selectedDepSec = leg.trip.stops[leg.boardStopIndex].departureSec;
  const anchorSec = prevArrivalPlusWalkSec ?? Math.min(selectedDepSec, currentTimeSec);

  let anchorIdx = allMatches.findIndex((m) => m.departureSec >= anchorSec);
  if (anchorIdx === -1) anchorIdx = allMatches.length - 1;

  const selectedIdx = allMatches.findIndex((m) => m.trip.tripId === leg.trip.tripId);
  const startSlice = Math.max(
    0,
    Math.min(anchorIdx - countBefore, selectedIdx !== -1 ? selectedIdx : anchorIdx),
  );
  const endSlice = Math.min(
    allMatches.length,
    Math.max(anchorIdx + countAfter, selectedIdx !== -1 ? selectedIdx + 1 : anchorIdx + 1),
  );

  const minAllowedDep = currentTimeSec - 20 * 60;
  const sliced = allMatches
    .slice(startSlice, endSlice)
    .filter((m) => m.trip.tripId === leg.trip.tripId || m.departureSec >= minAllowedDep);

  return sliced.map((m) => {
    let connectionStatus: LegTrainOption['connectionStatus'];
    if (prevArrivalPlusWalkSec !== undefined) {
      if (m.departureSec < prevArrivalPlusWalkSec) connectionStatus = 'earlier';
      else if (m.departureSec - prevArrivalPlusWalkSec < 120) connectionStatus = 'tight';
      else connectionStatus = 'comfortable';
    } else {
      connectionStatus = m.departureSec < currentTimeSec ? 'missed' : 'comfortable';
    }

    return {
      trip: m.trip,
      boardStopIndex: m.boardStopIndex,
      alightStopIndex: m.alightStopIndex,
      departureSec: m.departureSec,
      arrivalSec: m.arrivalSec,
      durationMinutes: Math.max(1, Math.round((m.arrivalSec - m.departureSec) / 60)),
      isCurrentSelected: m.trip.tripId === leg.trip.tripId,
      connectionStatus,
    };
  });
}

export function replaceLegTripInCandidate(params: {
  candidate: JourneyCandidate;
  railLegIndex: number;
  newTrip: TrainTrip;
  newBoardStopIndex: number;
  newAlightStopIndex: number;
  serviceType: ServiceType;
  currentTimeSec: number;
  preferredExitId?: string;
  customGuidances?: Record<string, CarGuidance>;
  crowdLogs?: UserCrowdLog[];
}): JourneyCandidate {
  const {
    candidate,
    railLegIndex,
    newTrip,
    newBoardStopIndex,
    newAlightStopIndex,
    serviceType,
    currentTimeSec,
    preferredExitId,
    customGuidances,
    crowdLogs,
  } = params;

  const hour = Math.floor(currentTimeSec / 3600) % 24;
  const newLegs: JourneyLeg[] = [...candidate.legs];
  let railCounter = 0;
  let targetLegPos = -1;

  for (let i = 0; i < newLegs.length; i++) {
    if (newLegs[i].kind === 'rail') {
      if (railCounter === railLegIndex) {
        targetLegPos = i;
        break;
      }
      railCounter++;
    }
  }
  if (targetLegPos === -1) return candidate;

  const targetLeg = newLegs[targetLegPos] as RailJourneyLeg;
  const updatedGuidance = resolveCarGuidance({
    boardStationId: targetLeg.boardStation.id,
    alightStationId: targetLeg.alightStation.id,
    lineId: targetLeg.line.id,
    direction: newTrip.direction,
    carCount: newTrip.carCount,
    transferToLineId: targetLeg.transferToLineId,
    preferredExitId: targetLeg.transferToLineId ? undefined : preferredExitId,
    customGuidances,
  });

  const replacedLeg: RailJourneyLeg = {
    ...targetLeg,
    trip: newTrip,
    boardStopIndex: newBoardStopIndex,
    alightStopIndex: newAlightStopIndex,
    carGuidance: mergeCrowdLogs(updatedGuidance, crowdLogs, hour),
  };
  newLegs[targetLegPos] = replacedLeg;

  let cursorArrivalSec = newTrip.stops[newAlightStopIndex].arrivalSec;
  for (let i = targetLegPos + 1; i < newLegs.length; i++) {
    const leg = newLegs[i];
    if (leg.kind === 'transfer') {
      cursorArrivalSec += leg.walkMinutes * 60;
      continue;
    }
    const nextMatches = findTripsForHop(
      leg.line.id,
      leg.boardStation.id,
      leg.alightStation.id,
      cursorArrivalSec,
      serviceType,
      1,
    );
    if (nextMatches.length > 0) {
      const mNext = nextMatches[0];
      const nextGuidance = resolveCarGuidance({
        boardStationId: leg.boardStation.id,
        alightStationId: leg.alightStation.id,
        lineId: leg.line.id,
        direction: mNext.trip.direction,
        carCount: mNext.trip.carCount,
        transferToLineId: leg.transferToLineId,
        preferredExitId: leg.transferToLineId ? undefined : preferredExitId,
        customGuidances,
      });
      newLegs[i] = {
        ...leg,
        trip: mNext.trip,
        boardStopIndex: mNext.boardStopIndex,
        alightStopIndex: mNext.alightStopIndex,
        carGuidance: mergeCrowdLogs(nextGuidance, crowdLogs, hour),
      };
      cursorArrivalSec = mNext.trip.stops[mNext.alightStopIndex].arrivalSec;
    } else {
      cursorArrivalSec = leg.trip.stops[leg.alightStopIndex].arrivalSec;
    }
  }

  const railLegs = newLegs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
  const firstRail = railLegs[0];
  const lastRail = railLegs[railLegs.length - 1];
  const departureSec = firstRail.trip.stops[firstRail.boardStopIndex].departureSec;
  const arrivalSec = lastRail.trip.stops[lastRail.alightStopIndex].arrivalSec;
  const totalMinutes = Math.max(1, Math.round((arrivalSec - departureSec) / 60));
  const patternKey = buildPatternKey(newLegs);
  const patternLabel = buildPatternLabel(newLegs);
  const routeSignature = railLegs
    .map((l) => `${l.line.id}:${l.trip.trainType}:${l.alightStation.groupId}`)
    .join('>');
  const tripSignature = railLegs.map((l) => l.trip.tripId).join('|');

  const updatedCandidate: JourneyCandidate = {
    ...candidate,
    id: `${tripSignature}-${patternKey}`,
    legs: newLegs,
    departureSec,
    arrivalSec,
    totalMinutes,
    timetableSource: computeCandidateTimetableSource(newLegs),
    summaryLabel: buildSummaryLabel(newLegs),
    routeSignature,
    patternKey,
    patternLabel,
    alternatives: [],
  };

  const nextAlternatives = (candidate.alternatives ?? []).map((alt) =>
    alt.patternKey === patternKey ? { ...updatedCandidate, alternatives: [] } : alt,
  );

  return {
    ...updatedCandidate,
    alternatives: nextAlternatives,
  };
}
