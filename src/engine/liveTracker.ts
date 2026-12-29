import { STATION_BY_ID } from '../data/tokyoNetwork';
import {
  GpsCoordinate,
  JourneyCandidate,
  LiveTrainState,
  RailJourneyLeg,
  RealtimeTrainPosition,
  TimelineStationEntry,
} from '../types/transit';
import { haversineDistanceKm } from '../utils/time';

// 乗車駅〜降車駅の間の「全駅（停車駅＋通過駅）」タイムラインを構築する
// 通過駅の通過推定時刻は、前後の停車駅間の累積距離比率（ハーバーサイン公式）で線形補間する
export function buildStationTimeline(leg: RailJourneyLeg): TimelineStationEntry[] {
  const { line, trip, boardStation, alightStation, boardStopIndex, alightStopIndex } = leg;
  const isForward = trip.direction === 'outbound';
  const orderedIds = isForward ? line.stationIds : [...line.stationIds].reverse();

  const startIdx = orderedIds.indexOf(boardStation.id);
  const endIdx = orderedIds.indexOf(alightStation.id, startIdx + 1);
  if (startIdx === -1 || endIdx === -1) {
    // 万一見つからない場合は停車駅のみ返す
    return trip.stops.slice(boardStopIndex, alightStopIndex + 1).map((stop, idx, arr) => {
      const station = STATION_BY_ID[stop.stationId];
      return {
        station,
        isStop: true,
        isOrigin: idx === 0,
        isDestination: idx === arr.length - 1,
        scheduledArrivalSec: stop.arrivalSec,
        scheduledDepartureSec: stop.departureSec,
        estimatedPassSec: stop.arrivalSec,
        platform: stop.platform,
        cumulativeDistanceKm: 0,
      };
    });
  }

  // 該当区間のトリップ停車マップ
  const stopMap = new Map<string, { arrivalSec: number; departureSec: number; platform?: string }>();
  for (let i = boardStopIndex; i <= alightStopIndex; i++) {
    const st = trip.stops[i];
    stopMap.set(st.stationId, {
      arrivalSec: st.arrivalSec,
      departureSec: st.departureSec,
      platform: st.platform,
    });
  }

  const sliceIds = orderedIds.slice(startIdx, endIdx + 1);
  const distances: number[] = [0];
  for (let i = 1; i < sliceIds.length; i++) {
    const prev = STATION_BY_ID[sliceIds[i - 1]];
    const curr = STATION_BY_ID[sliceIds[i]];
    const d = haversineDistanceKm(prev.lat, prev.lng, curr.lat, curr.lng);
    distances.push(distances[i - 1] + Math.max(d, 0.25));
  }

  const entries: TimelineStationEntry[] = sliceIds.map((stId, idx) => {
    const station = STATION_BY_ID[stId];
    const stop = stopMap.get(stId);
    return {
      station,
      isStop: Boolean(stop),
      isOrigin: idx === 0,
      isDestination: idx === sliceIds.length - 1,
      scheduledArrivalSec: stop?.arrivalSec ?? 0,
      scheduledDepartureSec: stop?.departureSec ?? 0,
      estimatedPassSec: stop?.arrivalSec ?? 0,
      platform: stop?.platform,
      cumulativeDistanceKm: distances[idx],
    };
  });

  // 通過駅の推定通過時刻を前後停車駅から補間
  let prevStopIdx = 0;
  for (let i = 1; i < entries.length; i++) {
    if (!entries[i].isStop) continue;
    if (i - prevStopIdx > 1) {
      const startTime = entries[prevStopIdx].scheduledDepartureSec;
      const endTime = entries[i].scheduledArrivalSec;
      const startDist = entries[prevStopIdx].cumulativeDistanceKm;
      const endDist = entries[i].cumulativeDistanceKm;
      const spanDist = Math.max(endDist - startDist, 0.001);

      for (let k = prevStopIdx + 1; k < i; k++) {
        const ratio = (entries[k].cumulativeDistanceKm - startDist) / spanDist;
        const est = Math.round(startTime + (endTime - startTime) * ratio);
        entries[k].scheduledArrivalSec = est;
        entries[k].scheduledDepartureSec = est;
        entries[k].estimatedPassSec = est;
      }
    }
    prevStopIdx = i;
  }

  return entries;
}

// 路線ポリライン上でGPS座標がどの駅間に近いかを算出する
function snapGpsToTimeline(
  timeline: TimelineStationEntry[],
  gps: GpsCoordinate,
): { segmentIndex: number; progress: number; distanceKm: number } | null {
  if (timeline.length < 2) return null;

  let bestDistKm = Number.POSITIVE_INFINITY;
  let bestIdx = 0;
  let bestT = 0;

  for (let i = 0; i < timeline.length - 1; i++) {
    const a = timeline[i].station;
    const b = timeline[i + 1].station;

    const abLat = b.lat - a.lat;
    const abLng = b.lng - a.lng;
    const apLat = gps.lat - a.lat;
    const apLng = gps.lng - a.lng;
    const abLenSq = abLat * abLat + abLng * abLng;
    const t = abLenSq > 0 ? Math.max(0, Math.min(1, (apLat * abLat + apLng * abLng) / abLenSq)) : 0;

    const projLat = a.lat + abLat * t;
    const projLng = a.lng + abLng * t;
    const distKm = haversineDistanceKm(gps.lat, gps.lng, projLat, projLng);

    if (distKm < bestDistKm) {
      bestDistKm = distKm;
      bestIdx = i;
      bestT = t;
    }
  }

  // 路線から 1.5km 以上離れている場合は誤判定を防ぐため無視する
  if (bestDistKm > 1.5) return null;
  return { segmentIndex: bestIdx, progress: bestT, distanceKm: bestDistKm };
}

// 3層ハイブリッド（①ODPT公式在線 → ②地上GPSスナップ → ③ダイヤ補間）で現在位置を算出
export function computeLiveTrainState(params: {
  leg: RailJourneyLeg;
  timeline: TimelineStationEntry[];
  nowSec: number;
  manualDelaySec?: number;
  gpsCoord?: GpsCoordinate | null;
  odptPosition?: RealtimeTrainPosition | null;
}): LiveTrainState {
  const { leg, timeline, nowSec, manualDelaySec = 0, gpsCoord, odptPosition } = params;
  const delaySec = odptPosition ? odptPosition.delaySec + manualDelaySec : manualDelaySec;
  const effectiveSec = nowSec - delaySec;

  const origin = timeline[0];
  const dest = timeline[timeline.length - 1];
  const arrivalScheduledSec = dest.scheduledArrivalSec;
  const arrivalEstimatedSec = arrivalScheduledSec + delaySec;
  const remainingSec = Math.max(0, arrivalEstimatedSec - nowSec);
  const remainingMinutes = Math.ceil(remainingSec / 60);

  // ① ODPT 公式在線位置がマッチする場合
  let approaching = false;
  let passedDestination = false;
  if (odptPosition) {
    const fromIdx = timeline.findIndex((t) => t.station.id === odptPosition.fromStationId);
    const ids = leg.line.stationIds;
    const sign = leg.trip.direction === 'outbound' ? 1 : -1;
    const at = ids.indexOf(odptPosition.fromStationId);
    approaching = at >= 0 && sign * (at - ids.indexOf(origin.station.id)) < 0;
    passedDestination = at >= 0 && sign * (at - ids.indexOf(dest.station.id)) >= 0;
    if (fromIdx !== -1 && !passedDestination) {
      const fromEntry = timeline[fromIdx];
      const toIdx = odptPosition.toStationId
        ? timeline.findIndex((t) => t.station.id === odptPosition.toStationId)
        : -1;
      const toEntry = toIdx !== -1 ? timeline[toIdx] : null;
      const isStopped = !toEntry || toIdx === fromIdx;
      const progress = isStopped ? 0 : 0.5;
      const lat = isStopped ? fromEntry.station.lat : (fromEntry.station.lat + toEntry.station.lat) / 2;
      const lng = isStopped ? fromEntry.station.lng : (fromEntry.station.lng + toEntry.station.lng) / 2;

      const remainingStopsCount = timeline.slice(fromIdx + 1).filter((t) => t.isStop).length;
      const boarding = isStopped && fromIdx === 0;

      return {
        effectiveSec,
        delaySec,
        status: boarding ? 'before_boarding' : isStopped ? 'stopped' : 'running',
        currentStation: fromEntry.station,
        fromStation: fromEntry.station,
        toStation: toEntry?.station ?? null,
        segmentProgress: progress,
        timelineIndex: fromIdx,
        headlineText: isStopped
          ? `${fromEntry.station.name} 停車中`
          : `${fromEntry.station.name} ▶ ${toEntry!.station.name} の間を走行中`,
        subText: isStopped ? '都営の列車位置情報' : '都営の列車位置情報。地図上の位置は駅間の中点です。',
        lat,
        lng,
        arrivalScheduledSec,
        arrivalEstimatedSec,
        remainingSec,
        remainingMinutes,
        remainingStopsCount,
        remainingAllStationsCount: Math.max(0, timeline.length - 1 - fromIdx),
        source: 'odpt',
      };
    }
  }

  // ② 地上路線でGPS座標が路線近傍にある場合
  if (!leg.line.isUnderground && gpsCoord) {
    const snapped = snapGpsToTimeline(timeline, gpsCoord);
    if (snapped) {
      const fromEntry = timeline[snapped.segmentIndex];
      const toEntry = timeline[snapped.segmentIndex + 1];
      const nearFrom = snapped.progress < 0.08;
      const nearTo = snapped.progress > 0.92;
      const activeIdx = nearTo ? snapped.segmentIndex + 1 : snapped.segmentIndex;
      const isStopped = nearFrom || nearTo;

      const lat = fromEntry.station.lat + (toEntry.station.lat - fromEntry.station.lat) * snapped.progress;
      const lng = fromEntry.station.lng + (toEntry.station.lng - fromEntry.station.lng) * snapped.progress;
      const remainingStopsCount = timeline.slice(activeIdx + 1).filter((t) => t.isStop).length;

      return {
        effectiveSec,
        delaySec,
        status: nearTo && toEntry.isDestination ? 'arrived' : isStopped ? 'stopped' : 'running',
        currentStation: timeline[activeIdx].station,
        fromStation: fromEntry.station,
        toStation: isStopped ? null : toEntry.station,
        segmentProgress: snapped.progress,
        timelineIndex: activeIdx,
        headlineText: isStopped
          ? `${timeline[activeIdx].station.name} 付近`
          : `${fromEntry.station.name} ▶ ${toEntry.station.name} の間を走行中`,
        subText: `GPS測位で線路上にスナップ表示（進捗 ${Math.round(snapped.progress * 100)}%）`,
        lat,
        lng,
        arrivalScheduledSec,
        arrivalEstimatedSec,
        remainingSec,
        remainingMinutes,
        remainingStopsCount,
        remainingAllStationsCount: Math.max(0, timeline.length - 1 - activeIdx),
        source: 'gps',
      };
    }
  }

  // ③ 時刻表ベースの秒単位スムーズ補間（地下鉄・GPS未取得時の標準）
  if (approaching || (!passedDestination && effectiveSec < origin.scheduledDepartureSec)) {
    const secToDep = Math.max(0, origin.scheduledDepartureSec + delaySec - nowSec);
    return {
      effectiveSec,
      delaySec,
      status: 'before_boarding',
      currentStation: origin.station,
      fromStation: origin.station,
      toStation: timeline[1]?.station ?? null,
      segmentProgress: 0,
      timelineIndex: 0,
      headlineText: `${origin.station.name} 発車待ち`,
      subText: `発車まであと ${Math.floor(secToDep / 60)}分${String(Math.floor(secToDep % 60)).padStart(2, '0')}秒（${leg.line.isUnderground ? '地下鉄・ダイヤ連動' : 'ダイヤ連動'}）`,
      lat: origin.station.lat,
      lng: origin.station.lng,
      arrivalScheduledSec,
      arrivalEstimatedSec,
      remainingSec,
      remainingMinutes,
      remainingStopsCount: timeline.filter((t) => t.isStop).length - 1,
      remainingAllStationsCount: timeline.length - 1,
      source: 'schedule',
    };
  }

  if (passedDestination || effectiveSec >= dest.scheduledArrivalSec) {
    return {
      effectiveSec,
      delaySec,
      status: 'arrived',
      currentStation: dest.station,
      fromStation: dest.station,
      toStation: null,
      segmentProgress: 1,
      timelineIndex: timeline.length - 1,
      headlineText: `${dest.station.name} 到着済み`,
      subText: '降車駅に到着しました。お疲れさまでした。',
      lat: dest.station.lat,
      lng: dest.station.lng,
      arrivalScheduledSec,
      arrivalEstimatedSec,
      remainingSec: 0,
      remainingMinutes: 0,
      remainingStopsCount: 0,
      remainingAllStationsCount: 0,
      source: passedDestination ? 'odpt' : 'schedule',
    };
  }

  // 停車中判定
  for (let i = 0; i < timeline.length; i++) {
    const entry = timeline[i];
    if (entry.isStop && effectiveSec >= entry.scheduledArrivalSec && effectiveSec <= entry.scheduledDepartureSec) {
      const remainingStopsCount = timeline.slice(i + 1).filter((t) => t.isStop).length;
      return {
        effectiveSec,
        delaySec,
        status: 'stopped',
        currentStation: entry.station,
        fromStation: entry.station,
        toStation: timeline[i + 1]?.station ?? null,
        segmentProgress: 0,
        timelineIndex: i,
        headlineText: `${entry.station.name} 停車中`,
        subText: `次は ${timeline[i + 1]?.station.name ?? dest.station.name} 方面へ発車します${delaySec > 0 ? `（手動補正 +${Math.round(delaySec / 60)}分）` : ''}`,
        lat: entry.station.lat,
        lng: entry.station.lng,
        arrivalScheduledSec,
        arrivalEstimatedSec,
        remainingSec,
        remainingMinutes,
        remainingStopsCount,
        remainingAllStationsCount: Math.max(0, timeline.length - 1 - i),
        source: 'schedule',
      };
    }
  }

  // 駅間走行中判定（通過駅も含めた全駅区間で厳密に位置を算出）
  for (let i = 0; i < timeline.length - 1; i++) {
    const from = timeline[i];
    const to = timeline[i + 1];
    const segStart = from.isStop ? from.scheduledDepartureSec : from.estimatedPassSec;
    const segEnd = to.isStop ? to.scheduledArrivalSec : to.estimatedPassSec;

    if (effectiveSec >= segStart && effectiveSec < segEnd) {
      const progress = Math.max(0, Math.min(1, (effectiveSec - segStart) / Math.max(segEnd - segStart, 1)));
      const lat = from.station.lat + (to.station.lat - from.station.lat) * progress;
      const lng = from.station.lng + (to.station.lng - from.station.lng) * progress;
      const remainingStopsCount = timeline.slice(i + 1).filter((t) => t.isStop).length;
      const nextStopEntry = timeline.slice(i + 1).find((t) => t.isStop) ?? dest;

      return {
        effectiveSec,
        delaySec,
        status: 'running',
        currentStation: from.station,
        fromStation: from.station,
        toStation: to.station,
        segmentProgress: progress,
        timelineIndex: i,
        headlineText: `${from.station.name} ▶ ${to.station.name} の間を走行中`,
        subText: `${to.isStop ? '次駅停車' : '通過予定'}：${to.station.name}（次の停車駅：${nextStopEntry.station.name}） ・ 区間進捗 ${Math.round(progress * 100)}%`,
        lat,
        lng,
        arrivalScheduledSec,
        arrivalEstimatedSec,
        remainingSec,
        remainingMinutes,
        remainingStopsCount,
        remainingAllStationsCount: Math.max(0, timeline.length - 1 - i),
        source: 'schedule',
      };
    }
  }

  return {
    effectiveSec,
    delaySec,
    status: 'stopped',
    currentStation: origin.station,
    fromStation: origin.station,
    toStation: timeline[1]?.station ?? null,
    segmentProgress: 0,
    timelineIndex: 0,
    headlineText: `${origin.station.name} 付近`,
    subText: 'ダイヤ連動で追跡中',
    lat: origin.station.lat,
    lng: origin.station.lng,
    arrivalScheduledSec,
    arrivalEstimatedSec,
    remainingSec,
    remainingMinutes,
    remainingStopsCount: timeline.filter((t) => t.isStop).length - 1,
    remainingAllStationsCount: timeline.length - 1,
    source: 'schedule',
  };
}

// 半自動乗車検知：直前に発車した候補を検出して確認バナーに表示する
export function detectLikelyBoarding(
  allCandidatesIncludingJustDeparted: JourneyCandidate[],
  nowSec: number,
): JourneyCandidate | null {
  for (const cand of allCandidatesIncludingJustDeparted) {
    const elapsed = nowSec - cand.departureSec;
    if (elapsed >= 0 && elapsed <= 90) {
      return cand;
    }
  }
  return null;
}
