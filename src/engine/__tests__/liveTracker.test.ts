import { describe, expect, it } from 'vitest';
import { resolveCarGuidance } from '../../data/carGuidanceData';
import { getTripsByLine } from '../../data/timetableGenerator';
import { LINE_BY_ID, STATION_BY_ID } from '../../data/tokyoNetwork';
import { buildStationTimeline, computeLiveTrainState } from '../liveTracker';
import { RailJourneyLeg } from '../../types/transit';

function buildSaikyoLeg(trainType: 'rapid' | 'commuter_rapid' | 'local'): RailJourneyLeg {
  const trips = getTripsByLine('weekday')['jr-saikyo'];
  const trip = trips.find(
    (t) =>
      t.direction === 'outbound' &&
      t.trainType === trainType &&
      t.stops.some((s) => s.stationId === 'saikyo-ikebukuro' && s.departureSec >= 8 * 3600),
  );
  if (!trip) throw new Error(`埼京線のテスト列車が見つかりません: ${trainType}`);

  const boardIdx = trip.stops.findIndex((s) => s.stationId === 'saikyo-ikebukuro');
  const alightIdx = trip.stops.findIndex((s) => s.stationId === 'saikyo-omiya');
  return {
    kind: 'rail',
    trip,
    line: LINE_BY_ID['jr-saikyo'],
    boardStation: STATION_BY_ID['saikyo-ikebukuro'],
    alightStation: STATION_BY_ID['saikyo-omiya'],
    boardStopIndex: boardIdx,
    alightStopIndex: alightIdx,
    carGuidance: resolveCarGuidance({
      boardStationId: 'saikyo-ikebukuro',
      alightStationId: 'saikyo-omiya',
      lineId: 'jr-saikyo',
      direction: 'outbound',
      carCount: 10,
      preferredExitId: 'omiya-central-south',
    }),
  };
}

describe('liveTracker（通過駅補間・ライブ位置追跡）', () => {
  it('JR埼京線 快速のタイムラインで 北赤羽・浮間舟渡・戸田・北戸田 が通過駅として補間されること', () => {
    const leg = buildSaikyoLeg('rapid');
    const timeline = buildStationTimeline(leg);

    const passNames = timeline.filter((t) => !t.isStop).map((t) => t.station.name);
    expect(passNames).toEqual(['北赤羽', '浮間舟渡', '戸田', '北戸田']);

    // 戸田公園・武蔵浦和・大宮は停車駅
    const stopNames = timeline.filter((t) => t.isStop).map((t) => t.station.name);
    expect(stopNames).toContain('戸田公園');
    expect(stopNames).toContain('武蔵浦和');
    expect(stopNames).toContain('大宮');

    // 推定時刻が単調増加すること
    for (let i = 1; i < timeline.length; i++) {
      expect(timeline[i].estimatedPassSec).toBeGreaterThanOrEqual(timeline[i - 1].estimatedPassSec);
    }
  });

  it('JR埼京線 通勤快速で赤羽〜大宮間の9駅が通過駅として含まれること', () => {
    const leg = buildSaikyoLeg('commuter_rapid');
    const timeline = buildStationTimeline(leg);

    const passNames = timeline.filter((t) => !t.isStop).map((t) => t.station.name);
    expect(passNames).toHaveLength(9);
    expect(passNames).toContain('戸田公園');
    expect(passNames).toContain('中浦和');
    expect(passNames).toContain('北与野');
  });

  it('駅間走行中・停車中・遅延加算（+180秒）が正しく反映されること', () => {
    const leg = buildSaikyoLeg('rapid');
    const timeline = buildStationTimeline(leg);

    // 池袋発車後の走行中時刻
    const runSec = timeline[0].scheduledDepartureSec + 60;
    const stateRun = computeLiveTrainState({ leg, timeline, nowSec: runSec });
    expect(stateRun.status).toBe('running');
    expect(stateRun.headlineText).toContain('▶');
    expect(stateRun.segmentProgress).toBeGreaterThan(0);
    expect(stateRun.segmentProgress).toBeLessThan(1);

    // +3分遅延を加えると到着予定時刻が180秒延び、残り時間も延びる
    const stateDelayed = computeLiveTrainState({
      leg,
      timeline,
      nowSec: runSec,
      manualDelaySec: 180,
    });
    expect(stateDelayed.arrivalEstimatedSec).toBe(stateRun.arrivalEstimatedSec + 180);
    expect(stateDelayed.remainingSec).toBe(stateRun.remainingSec + 180);

    // 停車中判定（赤羽停車中）
    const akabane = timeline.find((t) => t.station.id === 'saikyo-akabane')!;
    const stateStop = computeLiveTrainState({
      leg,
      timeline,
      nowSec: akabane.scheduledArrivalSec + 5,
    });
    expect(stateStop.status).toBe('stopped');
    expect(stateStop.headlineText).toContain('赤羽 停車中');
  });

  it('小田急 快速急行のタイムラインで 中央林間 が停車し途中通過駅が補間されること', () => {
    const trips = getTripsByLine('weekday')['odakyu-enoshima'];
    const trip = trips.find(
      (t) => t.direction === 'outbound' && t.trainType === 'rapid_express',
    );
    if (!trip) throw new Error('小田急快速急行のテスト列車が見つかりません');

    const boardIdx = trip.stops.findIndex((s) => s.stationId === 'odq-shinjuku');
    const alightIdx = trip.stops.findIndex((s) => s.stationId === 'odq-fujisawa');
    const leg: RailJourneyLeg = {
      kind: 'rail',
      trip,
      line: LINE_BY_ID['odakyu-enoshima'],
      boardStation: STATION_BY_ID['odq-shinjuku'],
      alightStation: STATION_BY_ID['odq-fujisawa'],
      boardStopIndex: boardIdx,
      alightStopIndex: alightIdx,
      carGuidance: resolveCarGuidance({
        boardStationId: 'odq-shinjuku',
        alightStationId: 'odq-fujisawa',
        lineId: 'odakyu-enoshima',
        direction: 'outbound',
        carCount: 10,
        transferToLineId: 'enoden',
      }),
    };

    const timeline = buildStationTimeline(leg);
    const stopNames = timeline.filter((t) => t.isStop).map((t) => t.station.name);
    const passNames = timeline.filter((t) => !t.isStop).map((t) => t.station.name);

    expect(stopNames).toContain('中央林間');
    expect(stopNames).toContain('相模大野');
    expect(stopNames).toContain('湘南台');
    expect(passNames).toContain('代々木八幡');
    expect(passNames).toContain('経堂');
    expect(passNames).toContain('鶴川');
    expect(passNames).toContain('善行');

    for (let i = 1; i < timeline.length; i++) {
      expect(timeline[i].estimatedPassSec).toBeGreaterThanOrEqual(timeline[i - 1].estimatedPassSec);
    }
  });

  it('江ノ電のタイムラインに 藤沢〜鎌倉 全15駅が順に含まれ、所要時間が約35〜40分であること', () => {
    const trips = getTripsByLine('weekday')['enoden'];
    const trip = trips.find((t) => t.direction === 'outbound');
    if (!trip) throw new Error('江ノ電のテスト列車が見つかりません');

    const leg: RailJourneyLeg = {
      kind: 'rail',
      trip,
      line: LINE_BY_ID['enoden'],
      boardStation: STATION_BY_ID['enoden-fujisawa'],
      alightStation: STATION_BY_ID['enoden-kamakura'],
      boardStopIndex: 0,
      alightStopIndex: trip.stops.length - 1,
      carGuidance: resolveCarGuidance({
        boardStationId: 'enoden-fujisawa',
        alightStationId: 'enoden-kamakura',
        lineId: 'enoden',
        direction: 'outbound',
        carCount: 4,
      }),
    };

    const timeline = buildStationTimeline(leg);
    expect(timeline).toHaveLength(15);
    const names = timeline.map((t) => t.station.name);
    expect(names[0]).toBe('藤沢');
    expect(names).toContain('江ノ島');
    expect(names).toContain('鎌倉高校前');
    expect(names).toContain('稲村ヶ崎');
    expect(names).toContain('長谷');
    expect(names[14]).toBe('鎌倉');

    const durationMin = Math.round(
      (timeline[14].scheduledArrivalSec - timeline[0].scheduledDepartureSec) / 60,
    );
    expect(durationMin).toBeGreaterThanOrEqual(32);
    expect(durationMin).toBeLessThanOrEqual(42);
  });
});
