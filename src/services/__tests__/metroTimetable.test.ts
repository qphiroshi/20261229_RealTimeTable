import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LINE_BY_ID, STATION_BY_ID } from '../../data/tokyoNetwork';
import { findRealtimeJourneys } from '../../engine/routePlanner';
import { calendars, metroLines, parseMetroTrips, type MetroTrain } from '../metroTimetable';
import { fetchMetroOperation, fetchOdptMetroTimetables, metroConfig } from '../odptClient';
import { getLineTimetableSource, hydrateToeiGtfsPayload, resetRealTimetableStore, setOdptLineTimetables } from '../realTimetableStore';

const line = LINE_BY_ID['metro-namboku'];
const base = 'odpt.Station:TokyoMetro.Namboku.';
const config = { token: 'test-only', proxyUrl: '' };
const train: MetroTrain = {
  'odpt:railway': line.odptRailwayId, 'odpt:calendar': calendars.holiday,
  'odpt:trainNumber': 'B001', 'odpt:trainType': 'odpt.TrainType:TokyoMetro.Local',
  'odpt:destinationStation': [base + 'Meguro'],
  'odpt:trainTimetableObject': [
    { 'odpt:departureTime': '08:02', 'odpt:departureStation': base + 'AzabuJuban' },
    { 'odpt:arrivalTime': '08:04', 'odpt:arrivalStation': base + 'ShirokaneTakanawa' },
    { 'odpt:departureTime': '08:05', 'odpt:departureStation': base + 'ShirokaneTakanawa' },
    { 'odpt:departureTime': '08:07', 'odpt:departureStation': base + 'Shirokanedai' },
    { 'odpt:arrivalTime': '08:10', 'odpt:arrivalStation': base + 'Meguro' },
  ],
};

afterEach(() => { vi.unstubAllGlobals(); resetRealTimetableStore(); });

describe('東京メトロの時刻表', () => {
  it('南北線の到着と発車をまとめ、乗車候補と公式バッジに反映する', () => {
    const trips = parseMetroTrips(line, 'holiday', [train, train], []);
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({ direction: 'inbound', destinationName: '目黒', timetableSource: 'odpt-real' });
    expect(trips[0].stops).toHaveLength(4);
    expect(trips[0].stops[1]).toMatchObject({ arrivalSec: 29040, departureSec: 29100 });
    setOdptLineTimetables('holiday', { [line.id]: trips });
    const results = findRealtimeJourneys({
      originGroupId: 'azabu-juban', destinationGroupId: 'meguro', serviceType: 'holiday',
      currentTimeSec: 28800, subwayOnly: true,
    });
    expect(results).toContainEqual(expect.objectContaining({ departureSec: 28920, arrivalSec: 29400, timetableSource: 'real' }));
    expect(getLineTimetableSource(line.id, 'weekday')).toBe('estimated');
    setOdptLineTimetables('holiday', {});
    expect(getLineTimetableSource(line.id, 'holiday')).toBe('estimated');
  });

  it('落合南長崎から麻布十番経由で目黒まで、都営GTFSとメトロの乗換を検索する', () => {
    hydrateToeiGtfsPayload(JSON.parse(fs.readFileSync('public/data/toei-gtfs-timetable.json', 'utf8')));
    setOdptLineTimetables('holiday', { [line.id]: parseMetroTrips(line, 'holiday', [train], []) });
    const candidates = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki', destinationGroupId: 'meguro',
      currentTimeSec: 26700, serviceType: 'holiday', subwayOnly: true,
    });
    const viaAzabu = candidates.flatMap(c => [c, ...c.alternatives]).find(c =>
      c.legs.some(leg => leg.kind === 'rail' && leg.trip.trainNumber === 'B001'));
    expect(viaAzabu).toMatchObject({ departureSec: 26760, arrivalSec: 29400, timetableSource: 'real' });
  });

  it('駅番号で表記差を吸収し、他社への直通と翌日0時台を扱う', () => {
    const uri = base + 'StationAlias';
    const trips = parseMetroTrips(line, 'holiday', [{
      ...train, 'odpt:destinationStation': ['odpt.Station:Tokyu.Meguro.Hiyoshi'],
      'odpt:trainTimetableObject': [
        { 'odpt:departureStation': uri, 'odpt:departureTime': '23:58' },
        { 'odpt:arrivalStation': base + 'Meguro', 'odpt:arrivalTime': '00:01' },
        { 'odpt:arrivalStation': 'odpt.Station:Tokyu.Meguro.Hiyoshi', 'odpt:arrivalTime': '00:23' },
      ],
    }], [{ 'owl:sameAs': uri, 'odpt:stationCode': 'N02' }]);
    expect(trips[0].destinationName).toBe('日吉');
    expect(trips[0].stops[0].stationId).toBe('namboku-shirokanedai');
    expect(trips[0].stops[1].arrivalSec).toBe(86460);
  });

  it('未知の途中駅、逆転した時刻、重複便、他の運転日は使わない', () => {
    const rows = train['odpt:trainTimetableObject']!;
    expect(parseMetroTrips(line, 'weekday', [train], [])).toEqual([]);
    for (const mid of [
      { 'odpt:departureTime': '08:03', 'odpt:departureStation': base + 'Unknown' },
      { 'odpt:departureTime': '08:66', 'odpt:departureStation': base + 'Shirokanedai' },
      { 'odpt:departureTime': '07:02', 'odpt:departureStation': base + 'Shirokanedai' },
    ]) {
      expect(parseMetroTrips(line, 'holiday', [{ ...train,
        'odpt:trainTimetableObject': [rows[0], mid, rows[4]] }], [])).toEqual([]);
    }
  });

  it('9路線を別々に照会し、1路線が失敗しても残りの路線は利用可能', async () => {
    const fetcher = vi.fn(async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith(':Station')) return Response.json([]);
      const target = metroLines.find(l => l.odptRailwayId === u.searchParams.get('odpt:railway'))!;
      if (target.id === 'metro-ginza') return new Response(null, { status: 503 });
      const prefix = target.odptRailwayId!.replace('odpt.Railway:', 'odpt.Station:') + '.';
      return Response.json([{ ...train, 'odpt:railway': target.odptRailwayId,
        'odpt:trainTimetableObject': target.stationIds.slice(0, 2).map((id, i) => ({
          'odpt:departureStation': prefix + id.split('-').slice(1).join(''), 'odpt:departureTime': '09:0' + i,
        })) }]);
    });
    vi.stubGlobal('fetch', fetcher);
    const result = await fetchOdptMetroTimetables(config, 'holiday', new AbortController().signal);
    expect(result.issue).toBe('network');
    expect(Object.keys(result.trips)).toHaveLength(8);
    expect(fetcher).toHaveBeenCalledTimes(10);
    for (const [url] of fetcher.mock.calls.slice(1)) {
      expect(new URL(url).searchParams.get('odpt:calendar')).toBe(calendars.holiday);
    }
    for (const [id, [trip]] of Object.entries(result.trips)) {
      expect(STATION_BY_ID[trip.stops[0].stationId].lineId).toBe(id);
    }
  });

  it('認証失敗を表示できる形で返し、余分なリクエストを止める', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 403 }));
    vi.stubGlobal('fetch', fetcher);
    const result = await fetchOdptMetroTimetables(config, 'weekday', new AbortController().signal);
    expect(result).toMatchObject({ issue: 'auth', trips: {} });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('プロキシだけで設定でき、端末トークンを第三者に送らない', async () => {
    const proxy = metroConfig('private', 'https://proxy.example/')!;
    expect(proxy).toEqual(metroConfig('', 'https://proxy.example'));
    const fetcher = vi.fn().mockResolvedValue(Response.json([]));
    vi.stubGlobal('fetch', fetcher);
    await fetchMetroOperation(proxy, new AbortController().signal);
    expect(fetcher.mock.calls[0][0]).not.toMatch(/private|consumerKey/);
  });

  it('期限切れの運行情報と平常運転を除外し、路線の運転見合わせを表示', async () => {
    const alert = { 'odpt:railway': line.odptRailwayId, 'dc:date': new Date().toISOString(),
      'odpt:trainInformationText': { ja: '運転見合わせ' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json([
      { ...alert, 'dct:valid': new Date(Date.now() - 60000).toISOString() },
      { ...alert, 'odpt:trainInformationText': { ja: '平常どおり運転しています。' } }, alert,
    ])));
    const result = await fetchMetroOperation(config, new AbortController().signal);
    expect(result.alerts).toMatchObject([{ lineId: line.id, text: '運転見合わせ' }]);
  });
});
