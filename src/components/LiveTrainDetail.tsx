import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  List,
  LocateFixed,
  Map as MapIcon,
  Navigation2,
  Repeat,
  Route,
  SlidersHorizontal,
  TrainFront,
  Users,
} from 'lucide-react';
import { STATION_BY_ID } from '../data/tokyoNetwork';
import { buildStationTimeline, computeLiveTrainState } from '../engine/liveTracker';
import { findAlternativeTripsForLeg } from '../engine/routePlanner';
import {
  CarGuidance,
  CrowdLevel,
  GpsCoordinate,
  JourneyCandidate,
  LegTrainOption,
  MapProvider,
  RailJourneyLeg,
  RealtimeTrainPosition,
  ServiceType,
  TransferJourneyLeg,
} from '../types/transit';
import { formatCountdown, formatDelay, formatTimeHM, formatTimeHMS, getNowSecOfDay } from '../utils/time';
import { CarFormationBar } from './CarFormationBar';
import { LiveMap } from './LiveMap';
import { StationTimeline } from './StationTimeline';

interface LiveTrainDetailProps {
  candidate: JourneyCandidate;
  currentSec: number;
  isSimulating: boolean;
  serviceType: ServiceType;
  gpsCoord: GpsCoordinate | null;
  gpsActive: boolean;
  odptPositions: RealtimeTrainPosition[];
  alightAlertEnabled: boolean;
  googleMapsApiKey?: string;
  mapProvider: MapProvider;
  onChangeMapProvider: (provider: MapProvider) => void;
  onOpenSettings: () => void;
  onToggleGps: () => void;
  onToggleAlightAlert: () => void;
  onBack: () => void;
  onSwitchAlternative: (alt: JourneyCandidate) => void;
  onSelectLegTrip: (railLegIndex: number, option: LegTrainOption) => void;
  onEditGuidance: (guidance: CarGuidance) => void;
  onLogCrowd: (lineId: string, direction: 'outbound' | 'inbound', carNumber: number, level: CrowdLevel) => void;
}

const OPTION_BADGE_STYLE: Record<string, string> = {
  commuter_rapid: 'bg-rose-600 text-white',
  rapid_express: 'bg-blue-700 text-white',
  airport_rapid: 'bg-orange-600 text-white',
  tokaido_rapid: 'bg-orange-600 text-white',
  rapid: 'bg-sky-600 text-white',
  shonan_rapid: 'bg-orange-600 text-white',
  shonan_local: 'bg-amber-600 text-white',
  express: 'bg-fuchsia-600 text-white',
  local: 'bg-slate-600 text-white',
};

type MobileDetailTab = 'timeline' | 'map' | 'car';

export const LiveTrainDetail: React.FC<LiveTrainDetailProps> = ({
  candidate,
  currentSec,
  isSimulating,
  serviceType,
  gpsCoord,
  gpsActive,
  odptPositions,
  alightAlertEnabled,
  googleMapsApiKey,
  mapProvider,
  onChangeMapProvider,
  onOpenSettings,
  onToggleGps,
  onToggleAlightAlert,
  onBack,
  onSwitchAlternative,
  onSelectLegTrip,
  onEditGuidance,
  onLogCrowd,
}) => {
  // 選択時の遅延を取り除き、最新の配信値だけを定刻に加算する。
  const railLegs = useMemo(
    () => candidate.legs.filter((l): l is RailJourneyLeg => l.kind === 'rail').map(leg =>
      leg.trip.scheduledStops
        ? { ...leg, trip: { ...leg.trip, stops: leg.trip.scheduledStops } }
        : leg),
    [candidate],
  );
  const transferLegs = useMemo(
    () => candidate.legs.filter((l): l is TransferJourneyLeg => l.kind === 'transfer'),
    [candidate],
  );

  const [activeLegIndex, setActiveLegIndex] = useState(0);
  const [manualDelaySec, setManualDelaySec] = useState(0);
  const [selectedLogCar, setSelectedLogCar] = useState(1);
  const [crowdSavedToast, setCrowdSavedToast] = useState<string | null>(null);
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileDetailTab>('timeline');

  const safeLegIdx = Math.min(activeLegIndex, Math.max(0, railLegs.length - 1));
  const activeLeg = railLegs[safeLegIdx];
  const lastRailLeg = railLegs[railLegs.length - 1];
  const hasMoreLegs = railLegs.length > 1 && safeLegIdx < railLegs.length - 1;

  useEffect(() => {
    const rec = activeLeg.carGuidance.recommendations[0]?.carNumber ?? 1;
    setSelectedLogCar(rec);
  }, [activeLeg.line.id, activeLeg.carGuidance.recommendations]);

  const timeline = useMemo(() => buildStationTimeline(activeLeg), [activeLeg]);

  const positionFor = (leg: RailJourneyLeg) =>
    odptPositions.find(p => p.tripId === leg.trip.tripId) ?? null;
  const matchedOdpt = positionFor(activeLeg);

  const liveState = useMemo(
    () =>
      computeLiveTrainState({
        leg: activeLeg,
        timeline,
        nowSec: currentSec,
        manualDelaySec,
        gpsCoord: gpsActive ? gpsCoord : null,
        odptPosition: matchedOdpt,
      }),
    [activeLeg, timeline, currentSec, manualDelaySec, gpsActive, gpsCoord, matchedOdpt],
  );

  // 発車時刻・乗車時間・停車駅数・到着予定
  const boardStop = activeLeg.trip.stops[activeLeg.boardStopIndex];
  const boardScheduledSec = boardStop.departureSec;
  const boardEstimatedSec = boardScheduledSec + liveState.delaySec;
  const secUntilDeparture = Math.max(0, boardEstimatedSec - currentSec);
  const rideDurationMin = Math.max(1, Math.round((liveState.arrivalScheduledSec - boardScheduledSec) / 60));
  const totalStopsOnLeg = Math.max(1, timeline.filter((t) => t.isStop).length - 1);
  const passCountOnLeg = timeline.filter((t) => !t.isStop).length;
  const isDeparted =
    liveState.status === 'running' ||
    liveState.status === 'stopped' ||
    liveState.status === 'arrived';
  const isArrived = liveState.status === 'arrived';
  const finalArrivalEstSec = lastRailLeg.trip.stops[lastRailLeg.alightStopIndex].arrivalSec
    + (positionFor(lastRailLeg)?.delaySec ?? 0) + manualDelaySec;
  const finalRemainingMin = Math.max(0, Math.ceil((finalArrivalEstSec - currentSec) / 60));
  const bestRec =
    activeLeg.carGuidance.recommendations.find((r) => r.priority === 'best') ??
    activeLeg.carGuidance.recommendations[0];
  const shortPatternName = candidate.patternLabel?.split(' ')[0] ?? '直通';
  const progressPct = Math.max(4, Math.min(100, Math.round(liveState.segmentProgress * 100)));

  const nextTransferLeg = transferLegs[safeLegIdx];
  const prevRailLeg = safeLegIdx > 0 ? railLegs[safeLegIdx - 1] : undefined;
  const prevTransferLeg = safeLegIdx > 0 ? transferLegs[safeLegIdx - 1] : undefined;
  const prevArrivalPlusWalkSec =
    prevRailLeg && prevTransferLeg
      ? prevRailLeg.trip.stops[prevRailLeg.alightStopIndex].arrivalSec +
        prevTransferLeg.walkMinutes * 60 + (positionFor(prevRailLeg)?.delaySec ?? 0) +
        manualDelaySec
      : undefined;

  const nextLeg = railLegs[safeLegIdx + 1];
  const connectionAtRisk = nextLeg && nextTransferLeg &&
    liveState.arrivalEstimatedSec + nextTransferLeg.walkMinutes * 60 >
      nextLeg.trip.stops[nextLeg.boardStopIndex].departureSec + (positionFor(nextLeg)?.delaySec ?? 0);

  const legTrainOptions = useMemo(
    () =>
      findAlternativeTripsForLeg({
        leg: activeLeg,
        currentTimeSec: currentSec,
        prevArrivalPlusWalkSec,
        serviceType,
        countBefore: 2,
        countAfter: 5,
      }),
    [activeLeg, currentSec, prevArrivalPlusWalkSec, serviceType, odptPositions],
  );

  const hour = Math.floor(currentSec / 3600) % 24;

  // 降車1駅手前アラート通知
  useEffect(() => {
    if (!alightAlertEnabled) return;
    if (liveState.status === 'running' && liveState.remainingStopsCount === 1) {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`まもなく ${activeLeg.alightStation.name} に到着します`, {
          body: `${activeLeg.line.name} ${activeLeg.alightStation.name} が次の停車駅です。`,
        });
      }
    }
  }, [alightAlertEnabled, liveState.status, liveState.remainingStopsCount, activeLeg]);

  const handleCrowdClick = (level: CrowdLevel) => {
    onLogCrowd(activeLeg.line.id, activeLeg.trip.direction, selectedLogCar, level);
    const label = level === 'empty' ? '空いてる' : level === 'moderate' ? '普通' : '混んでる';
    setCrowdSavedToast(`${selectedLogCar}号車「${label}」を記録しました`);
    setTimeout(() => setCrowdSavedToast(null), 2600);
  };

  return (
    <section className="space-y-2.5 sm:space-y-4">
      {/* 1行ユーティリティバー（モバイルでも必ず1行に収め、1画面目を圧迫しない） */}
      <div className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-sky-300 sm:gap-1.5 sm:px-3 sm:py-2"
        >
          <ArrowLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span className="sm:hidden">戻る</span>
          <span className="hidden sm:inline">候補一覧に戻る</span>
        </button>

        {/* 中央：現在時刻を大きく表示 */}
        <div
          className={`flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1 sm:gap-2 sm:px-4 sm:py-1.5 ${
            isSimulating
              ? 'border-amber-500/50 bg-amber-500/10'
              : 'border-sky-500/40 bg-sky-500/10'
          }`}
        >
          <Clock
            className={`hidden h-4 w-4 shrink-0 sm:inline ${
              isSimulating
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-sky-600 dark:text-sky-400'
            }`}
          />
          <span
            className={`hidden text-[11px] font-bold sm:inline ${
              isSimulating
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-sky-700 dark:text-sky-300'
            }`}
          >
            現在時刻
          </span>
          <span className="font-mono text-base font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            {formatTimeHMS(currentSec)}
          </span>
          {isSimulating && (
            <span className="rounded bg-amber-500 px-1 py-0.5 text-[9px] font-bold text-slate-950 sm:px-1.5 sm:text-[10px]">
              仮想
            </span>
          )}
          {manualDelaySec > 0 && (
            <span className="rounded bg-amber-500/25 px-1 py-0.5 text-[9px] font-bold text-amber-700 dark:text-amber-300 sm:px-1.5 sm:text-[10px]">
              +{Math.round(manualDelaySec / 60)}分
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={onToggleGps}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition sm:px-2.5 sm:text-xs ${
              gpsActive
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
            title={gpsActive ? 'GPS連動ON' : 'GPS連動OFF'}
          >
            <LocateFixed className="h-3.5 w-3.5" />
            <span className="sm:hidden">GPS</span>
            <span className="hidden sm:inline">{gpsActive ? 'GPS連動ON' : 'GPS連動OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAlightAlert}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition sm:px-2.5 sm:text-xs ${
              alightAlertEnabled
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
            title="降車アラート切替"
          >
            {alightAlertEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">降車アラート</span>
          </button>
        </div>
      </div>

      {/* 最優先ヒーローカード（発車前は「あと何分・乗る号車ドア」、発車後は「着時刻・現在走行位置」を最上部へ！） */}
      <div
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        style={{ borderTopWidth: 4, borderTopColor: activeLeg.line.color }}
      >
        <div className="p-3 sm:p-5">
          {/* 路線・種別・出典バッジ */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span
                className="rounded-lg px-2 py-0.5 text-[11px] font-bold text-white sm:px-2.5 sm:py-1 sm:text-xs"
                style={{ backgroundColor: activeLeg.line.color }}
              >
                {activeLeg.line.shortName}
              </span>
              <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200 sm:px-2 sm:text-xs">
                {activeLeg.trip.trainTypeName}
              </span>
              <span className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400 sm:text-xs">
                {activeLeg.trip.destinationLabel ?? activeLeg.trip.destinationName + '行'}（{activeLeg.trip.carCount}両）
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold sm:px-2.5 sm:text-[11px] ${
                  activeLeg.trip.timetableSource === 'gtfs-real' ||
                  activeLeg.trip.timetableSource === 'odpt-real'
                    ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {activeLeg.trip.timetableSource === 'gtfs-real'
                  ? '公式ダイヤ'
                  : activeLeg.trip.timetableSource === 'odpt-real'
                    ? 'ODPT公式'
                    : '目安ダイヤ'}
              </span>
              <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300 sm:px-2.5 sm:text-[11px]">
                {matchedOdpt
                  ? '列車位置受信'
                  : liveState.source === 'gps'
                    ? 'GPS連動'
                    : 'ダイヤ推定'}
              </span>
            </div>
          </div>

          {matchedOdpt && (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
              <span>都営 {formatTimeHMS(getNowSecOfDay(new Date(matchedOdpt.updatedAt)))}更新</span>
              <span className={matchedOdpt.delaySec > 0 ? 'text-rose-600 dark:text-rose-300' : ''}>
                {formatDelay(matchedOdpt.delaySec)}
              </span>
              {liveState.status === 'before_boarding' && (
                <span>{STATION_BY_ID[matchedOdpt.fromStationId].name}
                  {matchedOdpt.toStationId ? ' → ' + STATION_BY_ID[matchedOdpt.toStationId].name : ' 停車中'}
                </span>
              )}
              {liveState.source === 'odpt' && liveState.status === 'running' && <span>地図は駅間の中点</span>}
            </div>
          )}
          {connectionAtRisk && (
            <p className="mt-1 text-xs font-bold text-rose-600 dark:text-rose-300">
              乗換時間が足りません。次の区間の便を選び直してください。
            </p>
          )}

          {/* ===== モバイル専用 ヒーローレイアウト（sm:hidden） ===== */}
          {!isDeparted ? (
            /* 状態A：発車前 — 「あと何分で出発して、どこに乗るか」を1画面目に集約 */
            <div className="mt-2.5 space-y-2.5 sm:hidden">
              <div
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                  secUntilDeparture < 120
                    ? 'border-rose-500/55 bg-rose-500/15'
                    : 'border-amber-500/50 bg-amber-500/10'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-baseline gap-1">
                    <span className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                      {activeLeg.boardStation.name}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      発
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-extrabold tabular-nums leading-none text-slate-900 dark:text-white">
                      {formatTimeHM(boardEstimatedSec)}
                    </span>
                    {boardStop.platform && (
                      <span className="rounded bg-slate-200 px-1 py-0.2 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {boardStop.platform}
                      </span>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div
                    className={`text-xs font-extrabold ${
                      secUntilDeparture < 120
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    発車まで
                  </div>
                  <div
                    className={`font-mono text-2xl font-extrabold tabular-nums leading-tight ${
                      secUntilDeparture < 120
                        ? 'animate-blink-soft text-rose-600 dark:text-rose-300'
                        : 'text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {formatCountdown(secUntilDeparture)}
                  </div>
                </div>
              </div>

              {/* 乗る場所（何号車・何番ドア・空き車両）をスクロールなしで直下に表示 */}
              <CarFormationBar
                guidance={activeLeg.carGuidance}
                hour={hour}
                lineColor={activeLeg.line.color}
                compact
                prominent
                onEdit={onEditGuidance}
              />

              {/* 横1行の区間サマリー */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 font-bold text-slate-800 dark:text-slate-100">
                    <span className="font-mono">{formatTimeHM(boardEstimatedSec)}</span>{' '}
                    <span className="truncate">{activeLeg.boardStation.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                    <span>{rideDurationMin}分・{totalStopsOnLeg}駅</span>
                    <ArrowRight className="h-3 w-3" />
                  </div>
                  <div className="min-w-0 text-right font-bold text-slate-800 dark:text-slate-100">
                    <span className="font-mono">{formatTimeHM(liveState.arrivalEstimatedSec)}</span>{' '}
                    <span className="truncate">{activeLeg.alightStation.name}着</span>
                  </div>
                </div>
                {hasMoreLegs && (
                  <div className="mt-1 flex items-center justify-between border-t border-slate-200 pt-1 text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                    <span>最終目的地 {lastRailLeg.alightStation.name}</span>
                    <span className="font-mono">
                      {formatTimeHM(finalArrivalEstSec)}着（あと{finalRemainingMin}分）
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* 状態B：発車後・走行中 — 「目的地に何時に着いて、今どこを走っているか」を最強調 */
            <div className="mt-2.5 space-y-2.5 sm:hidden">
              {/* 到着予定ヒーロー（超強調） */}
              <div
                className={`rounded-xl border p-3 ${
                  isArrived
                    ? 'border-emerald-500/70 bg-emerald-500/15 ring-1 ring-emerald-500/40'
                    : 'border-sky-500/70 bg-sky-500/15 ring-1 ring-sky-500/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-1.5">
                      {!hasMoreLegs && (
                        <span className="shrink-0 rounded bg-sky-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                          目的地
                        </span>
                      )}
                      <span className="truncate text-lg font-extrabold text-slate-900 dark:text-white">
                        {activeLeg.alightStation.name}
                      </span>
                      <span
                        className={`shrink-0 text-xs font-bold ${
                          isArrived
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        着予定
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-4xl font-extrabold tabular-nums leading-none tracking-tight text-slate-900 dark:text-white">
                      {formatTimeHM(liveState.arrivalEstimatedSec)}
                    </div>
                  </div>

                  {isArrived ? (
                    <span className="shrink-0 rounded-xl bg-emerald-500/25 px-3 py-2 text-lg font-extrabold text-emerald-700 dark:text-emerald-200">
                      到着済み
                    </span>
                  ) : (
                    <div className="shrink-0 rounded-xl bg-sky-500/25 px-3 py-1.5 text-center">
                      <div className="text-[10px] font-bold text-sky-700 dark:text-sky-200">あと</div>
                      <div className="flex items-baseline justify-center gap-0.5 leading-none">
                        <span className="font-mono text-3xl font-extrabold tabular-nums text-sky-800 dark:text-white">
                          {liveState.remainingMinutes}
                        </span>
                        <span className="text-sm font-extrabold text-sky-700 dark:text-sky-200">
                          分
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {hasMoreLegs ? (
                  <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-950/20 px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:bg-slate-950/50 dark:text-sky-100">
                    <span>最終目的地 {lastRailLeg.alightStation.name}</span>
                    <span className="font-mono">
                      {formatTimeHM(finalArrivalEstSec)}着（あと{finalRemainingMin}分）
                    </span>
                  </div>
                ) : (
                  <div className="mt-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    定刻 {formatTimeHM(liveState.arrivalScheduledSec)} ・ 残り停車 {liveState.remainingStopsCount}駅
                  </div>
                )}

                <div className="mt-2 flex items-center justify-between gap-2 border-t border-sky-500/25 pt-1.5 text-[11px]">
                  <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
                    {activeLeg.boardStation.name} {formatTimeHM(boardEstimatedSec)}発
                  </span>
                  {bestRec && (
                    <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                      降車目安: {bestRec.carNumber}号車
                      {bestRec.doorNumber ? `${bestRec.doorNumber}番ドア` : ''}
                      {bestRec.facilities.includes('escalator') ? '(ES)' : ''}
                    </span>
                  )}
                </div>
              </div>

              {/* 現在走行位置ヒーロー（駅間ビジュアル進捗バー付き） */}
              <div className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/80">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                    <Navigation2 className="h-3.5 w-3.5 shrink-0" />
                    現在の走行位置
                  </div>
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isArrived ? '到着済み' : `残り停車 ${liveState.remainingStopsCount}駅`}
                  </span>
                </div>
                <div className="mt-1 text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {liveState.headlineText}
                </div>

                {liveState.status === 'running' && liveState.toStation ? (
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      <span className="truncate">{liveState.fromStation.name}</span>
                      <span className="font-mono text-[10px] text-sky-600 dark:text-sky-300">
                        {liveState.source === 'odpt' ? '駅間' : progressPct + '%'}
                      </span>
                      <span className="truncate text-right">{liveState.toStation.name}</span>
                    </div>
                    <div className="relative mt-1.5 flex items-center">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-300 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${progressPct}%`, backgroundColor: activeLeg.line.color }}
                        />
                      </div>
                      <span
                        className="absolute -translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-sky-500 text-white shadow"
                        style={{ left: `${progressPct}%` }}
                      >
                        <TrainFront className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                    {liveState.subText}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ===== PC向け 従来レイアウト（hidden sm:block） ===== */}
          <div className="hidden sm:block">
            <div className="mt-3 flex flex-col gap-3 rounded-xl bg-slate-100 px-4 py-3 dark:bg-slate-950/80 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-bold text-sky-600 dark:text-sky-400">
                  <Navigation2 className="h-4 w-4 shrink-0" />
                  現在の走行位置
                </div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {liveState.headlineText}
                </div>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  {liveState.status === 'before_boarding'
                    ? `${boardStop.platform ? `${boardStop.platform}より発車予定 ・ ` : ''}${
                        activeLeg.line.isUnderground ? '地下鉄・ダイヤ連動' : 'ダイヤ連動'
                      }`
                    : liveState.subText}
                </p>
              </div>

              {liveState.status === 'before_boarding' && (
                <div
                  className={`flex shrink-0 flex-row items-baseline gap-2.5 rounded-xl border px-5 py-3 ${
                    secUntilDeparture < 120
                      ? 'border-rose-500/50 bg-rose-500/15'
                      : 'border-amber-500/45 bg-amber-500/10'
                  }`}
                >
                  <span
                    className={`text-2xl font-extrabold tracking-tight ${
                      secUntilDeparture < 120
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    発車まで
                  </span>
                  <span
                    className={`font-mono text-3xl font-extrabold tabular-nums tracking-tight ${
                      secUntilDeparture < 120
                        ? 'animate-blink-soft text-rose-600 dark:text-rose-300'
                        : 'text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {formatCountdown(secUntilDeparture)}
                  </span>
                </div>
              )}
            </div>

            <div
              className={`mt-3 grid items-stretch gap-3 ${
                isDeparted
                  ? 'sm:grid-cols-[minmax(0,0.72fr)_minmax(150px,0.82fr)_minmax(0,1.7fr)]'
                  : 'sm:grid-cols-[minmax(0,1fr)_minmax(155px,0.95fr)_minmax(0,1.25fr)]'
              }`}
            >
              <div
                className={`flex flex-col justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 ${
                  isDeparted ? 'p-3 opacity-90' : 'p-3.5'
                }`}
              >
                <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                  <span className="text-base font-bold text-slate-800 dark:text-slate-100">
                    {activeLeg.boardStation.name}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">発</span>
                  {boardStop.platform && (
                    <span className="rounded bg-slate-200 px-1.5 py-0.2 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {boardStop.platform}
                    </span>
                  )}
                </div>
                <div
                  className={`mt-1 font-mono tabular-nums ${
                    isDeparted
                      ? 'text-xl font-bold text-slate-700 dark:text-slate-300'
                      : 'text-3xl font-extrabold text-slate-900 dark:text-white'
                  }`}
                >
                  {formatTimeHM(boardEstimatedSec)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {manualDelaySec > 0
                    ? `定刻 ${formatTimeHM(boardScheduledSec)}（+${Math.round(manualDelaySec / 60)}分補正）`
                    : `定刻 ${formatTimeHM(boardScheduledSec)}`}
                </div>
              </div>

              <div className="relative flex min-h-[96px] items-center justify-center">
                <svg
                  viewBox="0 0 240 110"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <polygon
                    points="4,8 192,8 234,55 192,102 4,102 22,55"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    className={
                      isDeparted
                        ? 'fill-sky-50 stroke-sky-400 dark:fill-sky-950/50 dark:stroke-sky-500/60'
                        : 'fill-slate-100 stroke-slate-300 dark:fill-slate-900/90 dark:stroke-slate-700'
                    }
                  />
                </svg>
                <div className="relative z-10 flex flex-col items-center justify-center py-2 pl-6 pr-8 text-center">
                  <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                    {rideDurationMin}分間乗車
                  </span>
                  <span className="mt-0.5 text-sm font-bold text-sky-700 dark:text-sky-300">
                    {totalStopsOnLeg}駅停車
                  </span>
                  <span className="mt-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {isDeparted
                      ? isArrived
                        ? '到着済み'
                        : `残り停車 ${liveState.remainingStopsCount}駅`
                      : passCountOnLeg > 0
                        ? `通過 ${passCountOnLeg}駅`
                        : '各駅停車'}
                  </span>
                </div>
              </div>

              <div
                className={`flex flex-col justify-center rounded-xl border p-4 transition ${
                  isArrived
                    ? 'border-emerald-500/70 bg-emerald-500/15 ring-1 ring-emerald-500/40'
                    : isDeparted
                      ? 'border-sky-500/70 bg-sky-500/15 ring-1 ring-sky-500/40'
                      : 'border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60'
                }`}
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span
                    className={`font-extrabold tracking-tight ${
                      isDeparted ? 'text-2xl text-slate-900 dark:text-white' : 'text-base font-bold text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {activeLeg.alightStation.name}
                  </span>
                  <span
                    className={
                      isArrived
                        ? 'text-base font-bold text-emerald-700 dark:text-emerald-300'
                        : isDeparted
                          ? 'text-base font-bold text-sky-700 dark:text-sky-300'
                          : 'text-xs font-semibold text-slate-500 dark:text-slate-400'
                    }
                  >
                    着予定
                  </span>
                </div>

                {isDeparted ? (
                  <>
                    <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
                      <span className="font-mono text-4xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white">
                        {formatTimeHM(liveState.arrivalEstimatedSec)}
                      </span>
                      {isArrived ? (
                        <span className="text-3xl font-extrabold tracking-tight text-emerald-700 dark:text-emerald-300">
                          到着済み
                        </span>
                      ) : (
                        <span className="inline-flex items-baseline gap-1 rounded-lg bg-sky-500/20 px-2.5 py-0.5 font-extrabold tracking-tight">
                          <span className="font-mono text-3xl tabular-nums text-sky-700 dark:text-sky-200">
                            {liveState.remainingMinutes}
                          </span>
                          <span className="text-lg text-sky-700 dark:text-sky-300">分後に到着</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {hasMoreLegs ? (
                        <span>
                          最終着 {formatTimeHM(finalArrivalEstSec)}（{finalRemainingMin}分後）
                        </span>
                      ) : (
                        <span>定刻 {formatTimeHM(liveState.arrivalScheduledSec)}</span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="font-mono text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                        {formatTimeHM(liveState.arrivalEstimatedSec)}
                      </span>
                      <span className="text-base font-bold text-sky-700 dark:text-sky-300">
                        {liveState.remainingMinutes}分後に到着
                      </span>
                    </div>
                    {hasMoreLegs ? (
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        最終着 {formatTimeHM(finalArrivalEstSec)}（{finalRemainingMin}分後）
                      </div>
                    ) : (
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        定刻 {formatTimeHM(liveState.arrivalScheduledSec)}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 乗換・便選び直し・遅延補正コントロール（ヒーローの下に配置。モバイルは1行折りたたみ） */}
      <button
        type="button"
        onClick={() => setMobileControlsOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 sm:hidden"
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-sky-500" />
          <span className="truncate">
            {shortPatternName}
            {railLegs.length > 1 ? `・区間${safeLegIdx + 1}/${railLegs.length}` : ''}
            ・便/遅延を変更
          </span>
        </span>
        {mobileControlsOpen ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
        )}
      </button>

      <div className={`space-y-3 ${mobileControlsOpen ? 'block' : 'hidden sm:block'}`}>
        {/* 乗換パターン切替バー */}
        {candidate.alternatives && candidate.alternatives.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-sky-500/35 bg-sky-500/10 p-2.5">
            <span className="inline-flex items-center gap-1 px-1 text-[11px] font-bold text-sky-700 dark:text-sky-300">
              <Route className="h-3.5 w-3.5" />
              乗換パターン切替:
            </span>
            <div className="flex flex-wrap gap-1.5">
              {candidate.alternatives.map((alt) => {
                const isSelected = alt.patternKey === candidate.patternKey;
                return (
                  <button
                    key={alt.patternKey}
                    type="button"
                    onClick={() => onSwitchAlternative(alt)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                      isSelected
                        ? 'border-sky-500 bg-sky-600 text-white shadow-sm'
                        : 'border-slate-300 bg-white text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <span>{alt.patternLabel}</span>
                    <span className="font-mono text-[10px] opacity-90">
                      {formatTimeHM(alt.arrivalSec)}着・{alt.totalMinutes}分
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 乗換ステップバー */}
        {railLegs.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900/90">
            <span className="inline-flex items-center gap-1 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <Repeat className="h-3.5 w-3.5" />
              行程区間:
            </span>
            {railLegs.map((leg, idx) => {
              const active = idx === safeLegIdx;
              return (
                <React.Fragment key={`${leg.trip.tripId}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => setActiveLegIndex(idx)}
                    className={`flex max-w-full flex-wrap items-center gap-1 rounded-xl px-3 py-1.5 text-left text-xs font-bold transition ${
                      active
                        ? 'text-white shadow-sm'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                    style={active ? { backgroundColor: leg.line.color } : undefined}
                  >
                    <span>区間{idx + 1}:</span>
                    <span>{leg.line.shortName}</span>
                    <span className="opacity-85">({leg.trip.trainTypeName})</span>
                    <span className="text-[10px] opacity-90">
                      {leg.boardStation.name}→{leg.alightStation.name}
                    </span>
                  </button>
                  {transferLegs[idx] && (
                    <span className="text-[11px] text-slate-400">
                      ▶ 乗換{transferLegs[idx].walkMinutes}分 ▶
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* 実際に乗る／乗った電車を選ぶセレクタパネル */}
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 sm:p-3.5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
              <TrainFront className="h-4 w-4 text-sky-500" />
              <span>
                区間{safeLegIdx + 1}（{activeLeg.line.shortName} {activeLeg.boardStation.name}→
                {activeLeg.alightStation.name}）で実際に乗る／乗った電車を選ぶ
              </span>
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              選ぶと走行位置・通過駅・地図・到着予定が即座に更新されます
            </span>
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {legTrainOptions.map((opt) => {
              const secDiff = opt.departureSec - currentSec;
              const timeLabel =
                secDiff >= 0
                  ? formatCountdown(secDiff)
                  : `発車済(${Math.max(1, Math.floor(-secDiff / 60))}分前)`;

              let statusLabel = '接続OK';
              let statusClass = 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
              if (opt.isCurrentSelected) {
                statusLabel = '選択中';
                statusClass = 'bg-sky-600 text-white';
              } else if (opt.connectionStatus === 'earlier') {
                statusLabel = '1本前(急げば)';
                statusClass = 'bg-amber-500/20 text-amber-700 dark:text-amber-300';
              } else if (opt.connectionStatus === 'tight') {
                statusLabel = '余裕少';
                statusClass = 'bg-amber-500/20 text-amber-700 dark:text-amber-300';
              } else if (opt.connectionStatus === 'missed') {
                statusLabel = '発車済';
                statusClass = 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
              }

              return (
                <button
                  key={opt.trip.tripId}
                  type="button"
                  onClick={() => onSelectLegTrip(safeLegIdx, opt)}
                  className={`flex min-w-[168px] shrink-0 flex-col justify-between gap-1.5 rounded-xl border p-2.5 text-left transition ${
                    opt.isCurrentSelected
                      ? 'border-sky-500 bg-sky-500/15 ring-1 ring-sky-500/40'
                      : 'border-slate-300 bg-slate-50 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-sky-500/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        OPTION_BADGE_STYLE[opt.trip.trainType] ?? 'bg-slate-600 text-white'
                      }`}
                    >
                      {opt.trip.trainTypeName}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${statusClass}`}
                    >
                      {opt.isCurrentSelected && <CheckCircle2 className="h-2.5 w-2.5" />}
                      {statusLabel}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-1 font-mono text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                    <span>{formatTimeHM(opt.departureSec)}</span>
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <span>{formatTimeHM(opt.arrivalSec)}</span>
                    <span className="ml-auto font-sans text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      {opt.durationMinutes}分
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <span className="truncate text-slate-500 dark:text-slate-400">
                      {opt.trip.destinationLabel ?? opt.trip.destinationName + '行'}
                    </span>
                    <span
                      className={`shrink-0 font-mono font-semibold ${
                        secDiff >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {timeLabel}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 遅延微調整バー */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
          <span className="font-semibold text-slate-500 dark:text-slate-400">
            実際の遅れを手動補正:
          </span>
          <div className="flex items-center gap-1.5">
            {[-60, 60, 180, 0].map((delta) => (
              <button
                key={delta}
                type="button"
                onClick={() =>
                  setManualDelaySec((prev) => (delta === 0 ? 0 : Math.max(0, prev + delta)))
                }
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  delta === 0
                    ? 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-amber-500 hover:text-amber-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {delta === 0 ? 'リセット' : delta > 0 ? `+${delta / 60}分` : `${delta / 60}分`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* モバイル専用 ビュー切替タブ（駅タイムライン / ライブ地図 / 号車・混雑記録） */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:hidden">
        {(
          [
            { key: 'timeline', label: '駅タイムライン', Icon: List },
            { key: 'map', label: 'ライブ地図', Icon: MapIcon },
            { key: 'car', label: '号車・混雑記録', Icon: Users },
          ] as const
        ).map(({ key, label, Icon }) => {
          const active = mobileTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setMobileTab(key)}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-[11px] font-bold transition ${
                active
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* メイン2カラム：PCは左右同時表示、モバイルはタブ切替で1画面を有効活用 */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div
          className={`min-w-0 space-y-4 lg:col-span-6 ${
            mobileTab === 'timeline' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className={mobileTab === 'map' ? 'block' : 'hidden lg:block'}>
            <LiveMap
              timeline={timeline}
              liveState={liveState}
              lineColor={activeLeg.line.color}
              lineName={activeLeg.line.name}
              googleMapsApiKey={googleMapsApiKey}
              mapProvider={mapProvider}
              onChangeMapProvider={onChangeMapProvider}
              onOpenSettings={onOpenSettings}
            />
          </div>

          <div className={`space-y-4 ${mobileTab === 'car' ? 'block' : 'hidden lg:block'}`}>
            {/* この区間のエスカレーター・空き車両ガイド */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 sm:p-4">
              <h3 className="mb-2.5 text-sm font-bold text-slate-900 dark:text-white">
                降車・乗換のおすすめ号車＆ドア
              </h3>
              <CarFormationBar
                guidance={activeLeg.carGuidance}
                hour={hour}
                lineColor={activeLeg.line.color}
                onEdit={onEditGuidance}
              />

              {nextTransferLeg && (
                <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-amber-800 dark:text-amber-300">
                        次の乗換：{nextTransferLeg.fromStation.name}（徒歩目安 {nextTransferLeg.walkMinutes}分）
                      </div>
                      <p className="mt-0.5 text-slate-700 dark:text-slate-300">{nextTransferLeg.note}</p>
                    </div>
                    {railLegs[safeLegIdx + 1] && (
                      <button
                        type="button"
                        onClick={() => setActiveLegIndex(safeLegIdx + 1)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400"
                      >
                        区間{safeLegIdx + 2}（{railLegs[safeLegIdx + 1].line.shortName}）の便を選ぶ
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 1タップ混雑ログ記録 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <Users className="h-4 w-4 text-emerald-500" />
                  今の号車の混み具合を記録（自分専用データ化）
                </div>
                <select
                  value={selectedLogCar}
                  onChange={(e) => setSelectedLogCar(Number(e.target.value))}
                  aria-label="記録する号車"
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {Array.from({ length: activeLeg.trip.carCount }, (_, i) => i + 1).map((c) => (
                    <option key={c} value={c}>
                      {c}号車
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleCrowdClick('empty')}
                  className="rounded-xl border border-emerald-500/50 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
                >
                  空いてる
                </button>
                <button
                  type="button"
                  onClick={() => handleCrowdClick('moderate')}
                  className="rounded-xl border border-slate-400/50 bg-slate-200/70 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-300/70 dark:bg-slate-800 dark:text-slate-200"
                >
                  普通
                </button>
                <button
                  type="button"
                  onClick={() => handleCrowdClick('crowded')}
                  className="rounded-xl border border-rose-500/50 bg-rose-500/15 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-500/25 dark:text-rose-300"
                >
                  混んでる
                </button>
              </div>
              {crowdSavedToast && (
                <p className="mt-2 text-center text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  {crowdSavedToast}
                </p>
              )}
            </div>
          </div>
        </div>

        <div
          className={`min-w-0 lg:col-span-6 ${
            mobileTab === 'timeline' ? 'block' : 'hidden lg:block'
          }`}
        >
          <StationTimeline
            timeline={timeline}
            liveState={liveState}
            lineColor={activeLeg.line.color}
          />
        </div>
      </div>
    </section>
  );
};
