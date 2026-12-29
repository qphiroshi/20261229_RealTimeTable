import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildStationTimeline, computeLiveTrainState } from '../../engine/liveTracker';
import { findRealtimeJourneys } from '../../engine/routePlanner';
import { serviceClock, getTodayServiceType } from '../../utils/time';
import { fetchOdptTrainPositions, fetchOdptServiceAlerts } from '../odptClient';
import {
  getEffectiveTripsByLine, hydrateToeiGtfsPayload, matchToeiFeed,
  resetRealTimetableStore, setLivePositions,
} from '../realTimetableStore';

const payload = JSON.parse(fs.readFileSync('public/data/toei-gtfs-timetable.json', 'utf8'));
const now = Date.parse('2026-12-29T21:06:00+09:00');
const sample = {
  'odpt:railway': 'odpt.Railway:Toei.Oedo',
  'odpt:trainNumber': '2061A',
  'odpt:railDirection': 'odpt.RailDirection:InnerLoop',
  'odpt:fromStation': 'odpt.Station:Toei.Oedo.OchiaiMinamiNagasaki',
  'odpt:toStation': null,
  'odpt:delay': 0,
  'dc:date': new Date(now).toISOString(),
};

describe('日本時間の運転日', () => {
  it.each([
    ['2026-12-29', 'weekday'], ['2026-12-30', 'holiday'], ['2026-12-31', 'holiday'],
    ['2027-01-01', 'holiday'], ['2027-01-03', 'holiday'], ['2027-01-04', 'weekday'],
    ['2027-01-11', 'holiday'], ['2027-03-22', 'holiday'], ['2026-09-22', 'holiday'],
  ])('%s は %s', (day, expected) => {
    expect(getTodayServiceType(new Date(day + 'T08:00:00+09:00'))).toBe(expected);
  });

  it('年末の終電は前日扱い、午前3時から新しい運転日', () => {
    expect(serviceClock(new Date('2026-12-29T15:15:00Z'))).toEqual({
      key: '20261229', seconds: 87300, serviceType: 'weekday',
    });
    expect(serviceClock(new Date('2026-12-29T18:00:00Z'))).toEqual({
      key: '20261230', seconds: 10800, serviceType: 'holiday',
    });
  });
});

describe('都営地下鉄の配信と公式ダイヤ', () => {
  beforeEach(() => hydrateToeiGtfsPayload(payload));
  afterEach(() => {
    vi.unstubAllGlobals();
    resetRealTimetableStore();
  });

  it('都営4路線の駅・列車番号・枝番・都庁前の環状部を識別', () => {
    const rows = [
      ['Asakusa', '2069Kb', 'Northbound', 'Gotanda', 'asakusa-gotanda'],
      ['Mita', '2158T', 'Southbound', 'NishiTakashimadaira', 'mita-nishi-takashimadaira'],
      ['Shinjuku', '2133T', 'Westbound', 'Motoyawata', 'tshinjuku-motoyawata'],
      ['Oedo', '2131B', 'OuterLoop', 'Tochomae', 'oedo-tochomae-loop'],
      ['Oedo', '2012A', 'InnerLoop', 'Tochomae', 'oedo-tochomae'],
    ];
    for (const [line, number, direction, station, id] of rows) {
      const positions = matchToeiFeed([{
        ...sample, 'odpt:trainNumber': number, 'odpt:railway': 'odpt.Railway:Toei.' + line,
        'odpt:railDirection': 'odpt.RailDirection:' + direction,
        'odpt:fromStation': 'odpt.Station:Toei.' + line + '.' + station,
      }], 'weekday', now);
      expect(positions.map(p => p.fromStationId)).toEqual([id]);
    }
  });

  it('重複・古い配信・逆方向・未知の駅・異なるダイヤを推測で結びつけない', () => {
    expect(matchToeiFeed([sample, sample], 'weekday', now)).toEqual([]);
    expect(matchToeiFeed([sample], 'weekday', now + 120000)).toEqual([]);
    expect(matchToeiFeed([sample], 'holiday', now)).toEqual([]);
    for (const change of [
      { 'odpt:railDirection': 'odpt.RailDirection:OuterLoop' },
      { 'odpt:toStation': 'odpt.Station:Toei.Oedo.ShinEgota' },
      { 'odpt:toStation': 'unknown' },
      { 'odpt:trainNumber': '061A' },
      { 'dct:valid': new Date(now - 1).toISOString() },
    ]) expect(matchToeiFeed([{ ...sample, ...change }], 'weekday', now)).toEqual([]);
  });

  it('遅れた列車を候補に残し、更新時に重複加算せず、通信断では元に戻す', () => {
    const find = () => findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki', destinationGroupId: 'shinjuku',
      currentTimeSec: 75961, serviceType: 'weekday', subwayOnly: true,
    })[0];
    expect(find().departureSec).toBe(76320);
    for (const delay of [120, 60]) {
      const positions = matchToeiFeed([{ ...sample, 'odpt:delay': delay }], 'weekday', now);
      setLivePositions(positions);
      const journey = find();
      expect(journey.departureSec).toBe(75960 + delay);
      const leg = journey.legs[0];
      if (leg.kind !== 'rail') throw Error('乗車区間なし');
      const scheduled = { ...leg, trip: { ...leg.trip, stops: leg.trip.scheduledStops! } };
      const timeline = buildStationTimeline(scheduled);
      const state = computeLiveTrainState({
        leg: scheduled, timeline, nowSec: 75961, odptPosition: positions[0],
      });
      expect(state.status).toBe('before_boarding');
      expect(state.arrivalEstimatedSec).toBe(journey.arrivalSec);
      const running = computeLiveTrainState({
        leg: scheduled, timeline, nowSec: 75961,
        odptPosition: { ...positions[0], toStationId: 'oedo-nakai' },
      });
      expect(running.headlineText).toContain('落合南長崎 ▶ 中井');
      expect(running.source).toBe('odpt');
      const arrived = computeLiveTrainState({
        leg: scheduled, timeline, nowSec: journey.arrivalSec,
        odptPosition: { ...positions[0], fromStationId: 'oedo-shinjuku' },
      });
      expect(arrived.status).toBe('arrived');
    }
    setLivePositions([]);
    expect(find().departureSec).toBe(76320);
    expect(getEffectiveTripsByLine('weekday')['toei-oedo'].every(t => t.liveDelaySec == null)).toBe(true);
  });

  it('発車を確認した列車を通常候補から外し、直前の乗車確認では残す', () => {
    const options = {
      originGroupId: 'ochiai-minami-nagasaki', destinationGroupId: 'shinjuku',
      currentTimeSec: 75900, serviceType: 'weekday' as const, subwayOnly: true,
    };
    setLivePositions(matchToeiFeed([sample], 'weekday', now));
    expect(findRealtimeJourneys(options)[0].departureSec).toBe(75960);
    setLivePositions(matchToeiFeed([{
      ...sample, 'odpt:toStation': 'odpt.Station:Toei.Oedo.Nakai',
    }], 'weekday', now));
    expect(findRealtimeJourneys(options)[0].departureSec).toBe(76320);
    expect(findRealtimeJourneys({ ...options, includeDeparted: true })[0].departureSec).toBe(75960);
  });

  it('トークンを送らず取得し、本文のみの運転見合わせも検知する', async () => {
    const alert = { ...sample, 'dc:date': new Date().toISOString() };
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json([sample]))
      .mockResolvedValueOnce(Response.json([
        { ...alert, 'odpt:trainInformationText': { ja: '現在、１５分以上の遅延はありません。' } },
        { ...alert, 'odpt:trainInformationText': { ja: '運転を見合わせています。' } },
      ])).mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetcher);
    expect(await fetchOdptTrainPositions()).toEqual([sample]);
    expect(await fetchOdptServiceAlerts('Toei', 'private')).toMatchObject([{ lineId: 'toei-oedo', text: '運転を見合わせています。' }]);
    expect(await fetchOdptTrainPositions()).toEqual([]);
    for (const [url] of fetcher.mock.calls) {
      expect(url).toMatch(/^https:\/\/api-public\.odpt\.org\//);
      expect(url).not.toMatch(/consumerKey|private/);
    }
  });
});
