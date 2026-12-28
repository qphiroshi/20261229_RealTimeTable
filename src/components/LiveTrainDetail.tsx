import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  LocateFixed,
  Navigation2,
  Repeat,
  Route,
  TrainFront,
  Users,
} from 'lucide-react';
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
import { formatCountdown, formatTimeHM, formatTimeHMS } from '../utils/time';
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
  const railLegs = useMemo(
    () => candidate.legs.filter((l): l is RailJourneyLeg => l.kind === 'rail'),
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

  const safeLegIdx = Math.min(activeLegIndex, Math.max(0, railLegs.length - 1));
  const activeLeg = railLegs[safeLegIdx];

  useEffect(() => {
    const rec = activeLeg.carGuidance.recommendations[0]?.carNumber ?? 1;
    setSelectedLogCar(rec);
  }, [activeLeg.line.id, activeLeg.carGuidance.recommendations]);

  const timeline = useMemo(() => buildStationTimeline(activeLeg), [activeLeg]);

  const matchedOdpt = useMemo(
    () =>
      odptPositions.find(
        (p) =>
          p.lineId === activeLeg.line.id &&
          (p.trainNumber === activeLeg.trip.trainNumber || p.trainNumber === activeLeg.trip.odptTrainNumber),
      ) ?? null,
    [odptPositions, activeLeg],
  );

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
  const finalArrivalEstSec = candidate.arrivalSec + manualDelaySec;
  const finalRemainingMin = Math.max(0, Math.ceil((finalArrivalEstSec - currentSec) / 60));

  const nextTransferLeg = transferLegs[safeLegIdx];
  const prevRailLeg = safeLegIdx > 0 ? railLegs[safeLegIdx - 1] : undefined;
  const prevTransferLeg = safeLegIdx > 0 ? transferLegs[safeLegIdx - 1] : undefined;
  const prevArrivalPlusWalkSec =
    prevRailLeg && prevTransferLeg
      ? prevRailLeg.trip.stops[prevRailLeg.alightStopIndex].arrivalSec +
        prevTransferLeg.walkMinutes * 60 +
        manualDelaySec
      : undefined;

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
    [activeLeg, currentSec, prevArrivalPlusWalkSec, serviceType],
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
    <section className="space-y-4">
      {/* 上部戻るバー・現在時刻（中央強調）・GPS/アラート操作 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-sky-300"
        >
          <ArrowLeft className="h-4 w-4" />
          候補一覧に戻る
        </button>

        {/* 中央：現在時刻を大きく表示 */}
        <div
          className={`order-3 flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-1.5 sm:order-2 sm:w-auto ${
            isSimulating
              ? 'border-amber-500/50 bg-amber-500/10'
              : 'border-sky-500/40 bg-sky-500/10'
          }`}
        >
          <Clock
            className={`h-4 w-4 shrink-0 ${
              isSimulating
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-sky-600 dark:text-sky-400'
            }`}
          />
          <span
            className={`text-[11px] font-bold ${
              isSimulating
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-sky-700 dark:text-sky-300'
            }`}
          >
            現在時刻
          </span>
          <span className="font-mono text-xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            {formatTimeHMS(currentSec)}
          </span>
          {isSimulating && (
            <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
              仮想
            </span>
          )}
          {manualDelaySec > 0 && (
            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
              +{Math.round(manualDelaySec / 60)}分補正
            </span>
          )}
        </div>

        <div className="order-2 flex flex-wrap items-center gap-1.5 sm:order-3">
          <button
            type="button"
            onClick={onToggleGps}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              gpsActive
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5" />
            {gpsActive ? 'GPS連動ON' : 'GPS連動OFF'}
          </button>

          <button
            type="button"
            onClick={onToggleAlightAlert}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              alightAlertEnabled
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {alightAlertEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            降車アラート
          </button>
        </div>
      </div>

      {/* 乗換パターン切替バー（1本目の電車を保ったまま別乗換駅・別路線へ切替可能） */}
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

          {/* 乗換ステップバー（乗換ありの場合に表示） */}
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
                    {opt.trip.destinationName}行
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

      {/* 現在位置・時刻・残り分数ダッシュボード */}
      <div
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        style={{ borderTopWidth: 4, borderTopColor: activeLeg.line.color }}
      >
        <div className="p-4 sm:p-5">
          {/* 路線・種別・ソースバッジ */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-lg px-2.5 py-1 text-xs font-bold text-white"
                style={{ backgroundColor: activeLeg.line.color }}
              >
                {activeLeg.line.name}
              </span>
              <span className="rounded-md bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                {activeLeg.trip.trainTypeName}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {activeLeg.trip.destinationName} 行（{activeLeg.trip.carCount}両）
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  activeLeg.trip.timetableSource === 'gtfs-real' ||
                  activeLeg.trip.timetableSource === 'odpt-real'
                    ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {activeLeg.trip.timetableSource === 'gtfs-real'
                  ? '公式ダイヤ（都営GTFS）'
                  : activeLeg.trip.timetableSource === 'odpt-real'
                    ? '公式ダイヤ（ODPT）'
                    : '目安ダイヤ'}
              </span>
              <span className="rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                {liveState.source === 'odpt'
                  ? 'ODPT公式在線'
                  : liveState.source === 'gps'
                    ? 'GPS線路スナップ'
                    : 'ダイヤ連動推定'}
              </span>
            </div>
          </div>

          {/* 今の駅間ステータス（発車待ち時は右側に発車カウントダウンを大きく配置） */}
          <div className="mt-3 flex flex-col gap-3 rounded-xl bg-slate-100 px-4 py-3 dark:bg-slate-950/80 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-600 dark:text-sky-400">
                <Navigation2 className="h-4 w-4 shrink-0" />
                現在の走行位置
              </div>
              <div className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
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
                className={`flex shrink-0 flex-col items-start justify-center rounded-xl border px-4 py-2.5 sm:flex-row sm:items-baseline sm:gap-2.5 sm:px-5 sm:py-3 ${
                  secUntilDeparture < 120
                    ? 'border-rose-500/50 bg-rose-500/15'
                    : 'border-amber-500/45 bg-amber-500/10'
                }`}
              >
                <span
                  className={`text-lg font-extrabold tracking-tight sm:text-2xl ${
                    secUntilDeparture < 120
                      ? 'text-rose-600 dark:text-rose-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  発車まで
                </span>
                <span
                  className={`font-mono text-2xl font-extrabold tabular-nums tracking-tight sm:text-3xl ${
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

          {/* 発時刻 ─ 右矢印型（乗車時間・停車駅数） ─ 着予定（〜分後に到着） */}
          <div
            className={`mt-3 grid grid-cols-1 items-stretch gap-2.5 sm:gap-3 ${
              isDeparted
                ? 'sm:grid-cols-[minmax(0,0.72fr)_minmax(150px,0.82fr)_minmax(0,1.7fr)]'
                : 'sm:grid-cols-[minmax(0,1fr)_minmax(155px,0.95fr)_minmax(0,1.25fr)]'
            }`}
          >
            {/* 左枠：乗車駅の発車時刻（発車後は少しコンパクトに） */}
            <div
              className={`flex flex-col justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 ${
                isDeparted ? 'p-2.5 opacity-90 sm:p-3' : 'p-3.5'
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                <span className="text-sm font-bold text-slate-800 dark:text-slate-100 sm:text-base">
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
                    ? 'text-lg font-bold text-slate-700 dark:text-slate-300 sm:text-xl'
                    : 'text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl'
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

            {/* 中央枠：右矢印の形をした乗車時間・停車駅数ボックス */}
            <div className="relative flex min-h-[78px] items-center justify-center sm:min-h-[96px]">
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
                <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-base">
                  {rideDurationMin}分間乗車
                </span>
                <span className="mt-0.5 text-xs font-bold text-sky-700 dark:text-sky-300 sm:text-sm">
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

            {/* 右枠：降車駅 着予定（発車後は駅名・時刻・分後に到着・補足を大きく強調） */}
            <div
              className={`flex flex-col justify-center rounded-xl border transition ${
                isArrived
                  ? 'border-emerald-500/70 bg-emerald-500/15 p-3.5 ring-1 ring-emerald-500/40 sm:p-4'
                  : isDeparted
                    ? 'border-sky-500/70 bg-sky-500/15 p-3.5 ring-1 ring-sky-500/40 sm:p-4'
                    : 'border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60'
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span
                  className={`font-extrabold tracking-tight ${
                    isDeparted
                      ? 'text-lg text-slate-900 dark:text-white sm:text-2xl'
                      : 'text-sm font-bold text-slate-800 dark:text-slate-100 sm:text-base'
                  }`}
                >
                  {activeLeg.alightStation.name}
                </span>
                <span
                  className={
                    isArrived
                      ? 'text-sm font-bold text-emerald-700 dark:text-emerald-300 sm:text-base'
                      : isDeparted
                        ? 'text-sm font-bold text-sky-700 dark:text-sky-300 sm:text-base'
                        : 'text-xs font-semibold text-slate-500 dark:text-slate-400'
                  }
                >
                  着予定
                </span>
              </div>

              {isDeparted ? (
                <>
                  <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
                    <span className="font-mono text-3xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                      {formatTimeHM(liveState.arrivalEstimatedSec)}
                    </span>

                    {isArrived ? (
                      <span className="text-2xl font-extrabold tracking-tight text-emerald-700 dark:text-emerald-300 sm:text-3xl">
                        到着済み
                      </span>
                    ) : (
                      <span className="inline-flex items-baseline gap-1 rounded-lg bg-sky-500/20 px-2.5 py-0.5 font-extrabold tracking-tight">
                        <span className="font-mono text-2xl tabular-nums text-sky-700 dark:text-sky-200 sm:text-3xl">
                          {liveState.remainingMinutes}
                        </span>
                        <span className="text-base text-sky-700 dark:text-sky-300 sm:text-lg">
                          分後に到着
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 sm:text-sm">
                    {railLegs.length > 1 && safeLegIdx < railLegs.length - 1 ? (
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
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-slate-900 dark:text-white sm:text-3xl">
                      {formatTimeHM(liveState.arrivalEstimatedSec)}
                    </span>
                    <span className="text-sm font-bold text-sky-700 dark:text-sky-300 sm:text-base">
                      {liveState.remainingMinutes}分後に到着
                    </span>
                  </div>
                  {railLegs.length > 1 && safeLegIdx < railLegs.length - 1 ? (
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

          {/* 遅延微調整バー */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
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
      </div>

      {/* メイン2カラム：左に地図＋車両・乗換ガイド、右に停車/通過全駅タイムライン */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-4 lg:col-span-6">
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

          {/* 1タップ混雑ログ記録（自分だけの空き車両データに育てる） */}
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

        <div className="min-w-0 lg:col-span-6">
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
