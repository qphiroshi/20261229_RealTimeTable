import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LINES, OPERATORS } from '../../data/tokyoNetwork';
import {
  hydrateToeiGtfsPayload,
  resetRealTimetableStore,
  ToeiGtfsPayload,
} from '../../services/realTimetableStore';
import {
  findAlternativeTripsForLeg,
  findRealtimeJourneys,
  replaceLegTripInCandidate,
} from '../routePlanner';
import { RailJourneyLeg } from '../../types/transit';

describe('findRealtimeJourneys（リアルタイム経路探索）', () => {
  it('落合南長崎 → 目黒 で複数の乗換候補が返り、時刻を進めると発車済み便が繰り上がること', () => {
    const morning = 8 * 3600 + 5 * 60;
    const candidates1 = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki',
      destinationGroupId: 'meguro',
      currentTimeSec: morning,
      serviceType: 'weekday',
      maxCandidates: 4,
    });

    expect(candidates1.length).toBeGreaterThanOrEqual(2);
    expect(candidates1.every((c) => c.departureSec >= morning)).toBe(true);
    expect(candidates1.every((c) => c.transferCount >= 1)).toBe(true);

    // 1本目の発車時刻より後に進めると、その1本目の出発時刻を持つ便は候補から消えること
    const nextTime = candidates1[0].departureSec + 5;
    const candidates2 = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki',
      destinationGroupId: 'meguro',
      currentTimeSec: nextTime,
      serviceType: 'weekday',
      maxCandidates: 4,
    });
    expect(candidates2.length).toBeGreaterThanOrEqual(1);
    expect(candidates2.every((c) => c.departureSec >= nextTime)).toBe(true);
  });

  it('落合南長崎 → 目黒 の地下鉄のみモードで都営・メトロ路線のみが選ばれること', () => {
    const candidates = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki',
      destinationGroupId: 'meguro',
      currentTimeSec: 12 * 3600,
      serviceType: 'weekday',
      subwayOnly: true,
      maxCandidates: 4,
    });

    expect(candidates.length).toBeGreaterThanOrEqual(1);
    for (const cand of candidates) {
      expect(cand.isSubwayOnly).toBe(true);
      const railLegs = cand.legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
      for (const leg of railLegs) {
        expect(['Toei', 'TokyoMetro']).toContain(leg.line.operator);
      }
    }
  });

  it('東長崎 → 大宮 で西武池袋線→池袋乗換→JR埼京線／湘南新宿ラインが接続時間を守ること', () => {
    const candidates = findRealtimeJourneys({
      originGroupId: 'higashi-nagasaki',
      destinationGroupId: 'omiya',
      currentTimeSec: 8 * 3600 + 5 * 60,
      serviceType: 'weekday',
      maxCandidates: 4,
    });

    expect(candidates.length).toBeGreaterThanOrEqual(2);
    for (const cand of candidates) {
      const first = cand.legs[0] as RailJourneyLeg;
      expect(first.line.id).toBe('seibu-ikebukuro');
      expect(first.carGuidance.recommendations[0].carNumber).toBe(8);
      expect(first.carGuidance.recommendations[0].doorNumber).toBe(4);

      const transfer = cand.legs[1];
      const second = cand.legs[2] as RailJourneyLeg;
      expect(transfer.kind).toBe('transfer');
      if (transfer.kind === 'transfer') {
        const arr1 = first.trip.stops[first.alightStopIndex].arrivalSec;
        const dep2 = second.trip.stops[second.boardStopIndex].departureSec;
        expect(dep2).toBeGreaterThanOrEqual(arr1 + transfer.walkMinutes * 60);
      }
    }
  });

  it('落合南長崎 → 目黒 の各候補に 代々木乗換（4号車2番ドア）と 新宿乗換（3号車2番ドア）の両方が含まれること', () => {
    const candidates = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki',
      destinationGroupId: 'meguro',
      currentTimeSec: 12 * 3600 + 25 * 60,
      serviceType: 'weekday',
      maxCandidates: 4,
    });

    expect(candidates).toHaveLength(4);
    for (const cand of candidates) {
      const keys = cand.alternatives.map((a) => a.patternKey);
      expect(keys).toContain('yoyogi:jr-yamanote');
      expect(keys).toContain('shinjuku:jr-yamanote');

      const yoyogiAlt = cand.alternatives.find((a) => a.patternKey === 'yoyogi:jr-yamanote')!;
      const yoyogiRail1 = yoyogiAlt.legs[0] as RailJourneyLeg;
      expect(yoyogiRail1.carGuidance.recommendations[0].carNumber).toBe(4);
      expect(yoyogiRail1.carGuidance.recommendations[0].doorNumber).toBe(2);

      const shinjukuAlt = cand.alternatives.find((a) => a.patternKey === 'shinjuku:jr-yamanote')!;
      const shinjukuRail1 = shinjukuAlt.legs[0] as RailJourneyLeg;
      expect(shinjukuRail1.carGuidance.recommendations[0].carNumber).toBe(3);
      expect(shinjukuRail1.carGuidance.recommendations[0].doorNumber).toBe(2);

      // ネストされた alternatives は空配列（循環参照防止）
      for (const alt of cand.alternatives) {
        expect(alt.alternatives).toEqual([]);
      }
    }
  });

  it('東長崎 → 大宮 の各候補に 湘南新宿 と 埼京線 の両パターンが含まれること', () => {
    const candidates = findRealtimeJourneys({
      originGroupId: 'higashi-nagasaki',
      destinationGroupId: 'omiya',
      currentTimeSec: 12 * 3600 + 25 * 60,
      serviceType: 'weekday',
      maxCandidates: 4,
    });

    expect(candidates.length).toBeGreaterThanOrEqual(2);
    for (const cand of candidates) {
      const keys = cand.alternatives.map((a) => a.patternKey);
      expect(keys).toContain('ikebukuro:jr-shonan');
      expect(keys).toContain('ikebukuro:jr-saikyo');
    }
  });

  it('findAlternativeTripsForLeg と replaceLegTripInCandidate で実乗車便の差し替えと再接続ができること', () => {
    const baseSec = 12 * 3600 + 25 * 60;
    const candidates = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki',
      destinationGroupId: 'meguro',
      currentTimeSec: baseSec,
      serviceType: 'weekday',
      maxCandidates: 4,
    });
    const cand = candidates[0];
    const leg0 = cand.legs[0] as RailJourneyLeg;
    const leg1 = cand.legs[2] as RailJourneyLeg;
    const tr0 = cand.legs[1];
    const prevArrPlusWalk =
      tr0.kind === 'transfer'
        ? leg0.trip.stops[leg0.alightStopIndex].arrivalSec + tr0.walkMinutes * 60
        : undefined;

    // 区間2の候補便一覧
    const leg1Options = findAlternativeTripsForLeg({
      leg: leg1,
      currentTimeSec: baseSec,
      prevArrivalPlusWalkSec: prevArrPlusWalk,
      serviceType: 'weekday',
    });
    expect(leg1Options.length).toBeGreaterThanOrEqual(2);
    expect(leg1Options.filter((o) => o.isCurrentSelected)).toHaveLength(1);

    // 1本後の便へ差し替える
    const curIdx1 = leg1Options.findIndex((o) => o.isCurrentSelected);
    const laterOpt1 = leg1Options[curIdx1 + 1];
    expect(laterOpt1).toBeDefined();

    const updatedLeg1Cand = replaceLegTripInCandidate({
      candidate: cand,
      railLegIndex: 1,
      newTrip: laterOpt1.trip,
      newBoardStopIndex: laterOpt1.boardStopIndex,
      newAlightStopIndex: laterOpt1.alightStopIndex,
      serviceType: 'weekday',
      currentTimeSec: baseSec,
    });
    expect(updatedLeg1Cand.arrivalSec).toBeGreaterThan(cand.arrivalSec);
    expect(updatedLeg1Cand.departureSec).toBe(cand.departureSec);

    // 区間1を1本後の便へ差し替えると、後続区間も接続可能な便へ更新されること
    const leg0Options = findAlternativeTripsForLeg({
      leg: leg0,
      currentTimeSec: baseSec,
      serviceType: 'weekday',
    });
    const curIdx0 = leg0Options.findIndex((o) => o.isCurrentSelected);
    const laterOpt0 = leg0Options[curIdx0 + 1];
    expect(laterOpt0).toBeDefined();

    const updatedLeg0Cand = replaceLegTripInCandidate({
      candidate: cand,
      railLegIndex: 0,
      newTrip: laterOpt0.trip,
      newBoardStopIndex: laterOpt0.boardStopIndex,
      newAlightStopIndex: laterOpt0.alightStopIndex,
      serviceType: 'weekday',
      currentTimeSec: baseSec,
    });
    expect(updatedLeg0Cand.departureSec).toBeGreaterThan(cand.departureSec);
    const newFirst = updatedLeg0Cand.legs[0] as RailJourneyLeg;
    const newSecond = updatedLeg0Cand.legs[2] as RailJourneyLeg;
    const newTr = updatedLeg0Cand.legs[1];
    if (newTr.kind === 'transfer') {
      expect(newSecond.trip.stops[newSecond.boardStopIndex].departureSec).toBeGreaterThanOrEqual(
        newFirst.trip.stops[newFirst.alightStopIndex].arrivalSec + newTr.walkMinutes * 60,
      );
    }
  });

  it('都内地下鉄全13路線が登録され、都心横断ルート（落合南長崎→銀座、池袋→東京）が探索できること', () => {
    const subwayLines = LINES.filter((l) => OPERATORS[l.operator].isSubway);
    expect(subwayLines).toHaveLength(13);

    const ochiaiToGinza = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki',
      destinationGroupId: 'ginza',
      currentTimeSec: 12 * 3600,
      serviceType: 'weekday',
      subwayOnly: true,
      maxCandidates: 4,
    });
    expect(ochiaiToGinza.length).toBeGreaterThanOrEqual(1);
    expect(ochiaiToGinza.every((c) => c.isSubwayOnly)).toBe(true);

    const ikebukuroToTokyo = findRealtimeJourneys({
      originGroupId: 'ikebukuro',
      destinationGroupId: 'tokyo',
      currentTimeSec: 12 * 3600,
      serviceType: 'weekday',
      subwayOnly: true,
      maxCandidates: 4,
    });
    expect(ikebukuroToTokyo.length).toBeGreaterThanOrEqual(1);
    expect(ikebukuroToTokyo.some((c) => c.transferCount === 0)).toBe(true);
  });

  it('新宿 → 鎌倉 で湘南新宿ライン直通と小田急→藤沢乗換→江ノ電の両方が候補に現れ、落合南長崎 → 鎌倉 も探索できること', () => {
    const baseSec = 10 * 3600;
    const shinjukuToKamakura = findRealtimeJourneys({
      originGroupId: 'shinjuku',
      destinationGroupId: 'kamakura',
      currentTimeSec: baseSec,
      serviceType: 'weekday',
      maxCandidates: 6,
    });
    expect(shinjukuToKamakura.length).toBeGreaterThanOrEqual(2);
    const hasDirectShonan = shinjukuToKamakura.some((c) =>
      c.legs.some((l) => l.kind === 'rail' && l.line.id === 'jr-shonan-kamakura'),
    );
    const hasOdakyuEnoden = shinjukuToKamakura.some((c) => {
      const rails = c.legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
      return (
        rails.some((r) => r.line.id === 'odakyu-enoshima') &&
        rails.some((r) => r.line.id === 'enoden')
      );
    });
    expect(hasDirectShonan).toBe(true);
    expect(hasOdakyuEnoden).toBe(true);

    const ochiaiToKamakura = findRealtimeJourneys({
      originGroupId: 'ochiai-minami-nagasaki',
      destinationGroupId: 'kamakura',
      currentTimeSec: baseSec,
      serviceType: 'weekday',
      maxCandidates: 4,
    });
    expect(ochiaiToKamakura.length).toBeGreaterThanOrEqual(1);
  });

  it('都営公式 GTFS JSON（public/data/toei-gtfs-timetable.json）を読み込むと大江戸線便が gtfs-real になること', () => {
    const gtfsPath = path.resolve('public/data/toei-gtfs-timetable.json');
    expect(fs.existsSync(gtfsPath)).toBe(true);
    const payload = JSON.parse(fs.readFileSync(gtfsPath, 'utf8')) as ToeiGtfsPayload;

    try {
      hydrateToeiGtfsPayload(payload);
      const candidates = findRealtimeJourneys({
        originGroupId: 'ochiai-minami-nagasaki',
        destinationGroupId: 'meguro',
        currentTimeSec: 8 * 3600 + 5 * 60,
        serviceType: 'weekday',
        maxCandidates: 4,
      });
      expect(candidates.length).toBeGreaterThanOrEqual(2);
      const firstLeg = candidates[0].legs[0] as RailJourneyLeg;
      expect(firstLeg.trip.timetableSource).toBe('gtfs-real');
      expect(['real', 'mixed']).toContain(candidates[0].timetableSource);

      // 地下鉄のみ（大江戸線→三田線/浅草線/新宿線 or メトロ）も正常探索できる
      const subway = findRealtimeJourneys({
        originGroupId: 'ochiai-minami-nagasaki',
        destinationGroupId: 'meguro',
        currentTimeSec: 8 * 3600 + 5 * 60,
        serviceType: 'weekday',
        subwayOnly: true,
        maxCandidates: 4,
      });
      expect(subway.length).toBeGreaterThanOrEqual(1);
    } finally {
      resetRealTimetableStore();
    }
  });
});
