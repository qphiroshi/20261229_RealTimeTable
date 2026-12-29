import React, { useState } from 'react';
import { ArrowRight, BellRing, Clock, Navigation, Repeat, Route, TrainFront } from 'lucide-react';
import { CarGuidance, JourneyCandidate, RailJourneyLeg } from '../types/transit';
import { formatCountdown, formatDelay, formatTimeHM } from '../utils/time';
import { CarFormationBar } from './CarFormationBar';

interface CandidateListProps {
  candidates: JourneyCandidate[];
  currentSec: number;
  walkOffsetMin: number;
  likelyBoarded: JourneyCandidate | null;
  onSelectBoarding: (candidate: JourneyCandidate) => void;
  onDismissLikely: () => void;
  onEditGuidance: (guidance: CarGuidance) => void;
}

const TRAIN_TYPE_BADGE: Record<string, string> = {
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

const SOURCE_BADGE: Record<'real' | 'mixed' | 'estimated', { label: string; className: string }> = {
  real: {
    label: '公式ダイヤ',
    className: 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-300',
  },
  mixed: {
    label: '一部公式',
    className: 'bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/40 dark:text-amber-300',
  },
  estimated: {
    label: '目安ダイヤ',
    className: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
};

export const CandidateList: React.FC<CandidateListProps> = ({
  candidates,
  currentSec,
  walkOffsetMin,
  likelyBoarded,
  onSelectBoarding,
  onDismissLikely,
  onEditGuidance,
}) => {
  const hour = Math.floor(currentSec / 3600) % 24;
  // 1本目列車ID＋乗車駅IDごとに、カード内で選択中の乗換パターンインデックスを保持する
  // （毎秒の再描画や発車繰り上がりが起きても選択状態が維持される）
  const [selectedAltByTripKey, setSelectedAltByTripKey] = useState<Record<string, number>>({});

  return (
    <section className="space-y-3">
      {/* 半自動乗車検知バナー（モバイルでも1画面目を圧迫しないようコンパクト化） */}
      {likelyBoarded && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-2.5 shadow-sm sm:gap-3 sm:p-3.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950 sm:h-9 sm:w-9 sm:rounded-xl">
              <BellRing className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold text-amber-700 dark:text-amber-300 sm:text-xs">
                発車直後 — この列車に乗りましたか？
              </div>
              <div className="truncate text-xs font-bold text-slate-900 dark:text-white sm:text-sm">
                {formatTimeHM(likelyBoarded.departureSec)}発 {likelyBoarded.summaryLabel} →{' '}
                {formatTimeHM(likelyBoarded.arrivalSec)}着
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => onSelectBoarding(likelyBoarded)}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs"
            >
              はい、詳細を表示
            </button>
            <button
              type="button"
              onClick={onDismissLikely}
              className="rounded-lg border border-slate-400/50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800 sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs"
            >
              違う
            </button>
          </div>
        </div>
      )}

      {/* 見出し */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <TrainFront className="h-4 w-4 text-sky-500" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            次の列車候補（現在時刻に連動して自動更新）
          </h2>
        </div>
        {walkOffsetMin > 0 && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            駅まで徒歩 {walkOffsetMin}分を考慮して表示中
          </span>
        )}
      </div>

      {candidates.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center dark:border-slate-700 dark:bg-slate-900/50">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            この条件で乗れる直近の列車が見つかりませんでした
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            「地下鉄のみ」を解除するか、時刻テストバーで日中・朝ラッシュの時刻を試してください。
          </p>
        </div>
      ) : (
      <div className="grid gap-3 sm:gap-3.5 lg:grid-cols-2">
        {candidates.map((cand, index) => {
            const baseRailLegs = cand.legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
            const baseFirstRail = baseRailLegs[0];
            const tripKey = `${baseFirstRail.trip.tripId}|${baseFirstRail.boardStation.id}`;
            const altList = cand.alternatives.length > 0 ? cand.alternatives : [cand];
            const selectedIdx = Math.min(selectedAltByTripKey[tripKey] ?? 0, altList.length - 1);
            const activeCand = altList[selectedIdx] ?? cand;

            const secUntilDep = activeCand.departureSec - currentSec;
            const isUrgent = secUntilDep > 0 && secUntilDep < 120;
            const railLegs = activeCand.legs.filter((l): l is RailJourneyLeg => l.kind === 'rail');
            const firstRail = railLegs[0];
            const isNext = index === 0;

            return (
              <article
                key={tripKey}
                className={`group flex min-w-0 flex-col justify-between gap-2.5 rounded-2xl border bg-white p-3 shadow-sm transition hover:border-sky-500/70 dark:bg-slate-900/90 sm:gap-3 sm:p-4 ${
                  isNext
                    ? 'border-sky-500/70 ring-1 ring-sky-500/25'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="space-y-2.5 sm:space-y-3">
                  {/* 上段：次発バッジ＆カウントダウン、所要時間・乗換回数 */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isNext
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {isNext ? '次の列車' : `候補 ${index + 1}`}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-extrabold tabular-nums ${
                          isNext ? 'text-base sm:text-sm' : 'text-sm font-bold'
                        } ${
                          isUrgent
                            ? 'animate-blink-soft text-rose-600 dark:text-rose-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {formatCountdown(secUntilDep)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 text-xs sm:gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                          SOURCE_BADGE[activeCand.timetableSource].className
                        }`}
                      >
                        {SOURCE_BADGE[activeCand.timetableSource].label}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:px-2">
                        {activeCand.totalMinutes}分
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300 sm:px-2">
                        <Repeat className="h-3 w-3" />
                        {activeCand.transferCount === 0 ? '直通' : `乗換${activeCand.transferCount}回`}
                      </span>
                    </div>
                  </div>

                  {railLegs.filter(leg => leg.trip.liveDelaySec !== undefined).map(leg => (
                    <div key={leg.trip.tripId} className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {leg.line.shortName}・運行データ反映
                      <span className={leg.trip.liveDelaySec ? 'ml-2 text-rose-600 dark:text-rose-300' : 'ml-2'}>
                        {formatDelay(leg.trip.liveDelaySec!)}
                      </span>
                    </div>
                  ))}

                  {/* 乗車駅時刻 → 降車駅時刻（大きく見やすく） */}
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100/90 px-2.5 py-2 dark:bg-slate-950/70 sm:gap-3 sm:px-3.5 sm:py-2.5">
                    <div className="shrink-0">
                      <div className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {firstRail.boardStation.name} 発
                        {firstRail.trip.stops[firstRail.boardStopIndex].platform && (
                          <span className="ml-1.5 rounded bg-slate-200 px-1 py-0.2 text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {firstRail.trip.stops[firstRail.boardStopIndex].platform}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-2xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white">
                        {formatTimeHM(activeCand.departureSec)}
                      </div>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col items-center justify-center px-1">
                      <div className="flex w-full items-center gap-1">
                        <span className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
                        <ArrowRight className="h-4 w-4 shrink-0 text-sky-500" />
                        <span className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
                      </div>
                      <span className="mt-0.5 max-w-full truncate text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {firstRail.trip.destinationLabel ?? (activeCand.isSubwayOnly ? '地下鉄のみ' : firstRail.trip.destinationName + '行')}
                      </span>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {railLegs[railLegs.length - 1].alightStation.name} 着
                      </div>
                      <div className="font-mono text-2xl font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white">
                        {formatTimeHM(activeCand.arrivalSec)}
                      </div>
                    </div>
                  </div>

                  {/* 乗換パターン選択タブ（モバイルは1行横スクロールで縦幅を節約） */}
                  {altList.length > 1 && (
                    <div className="space-y-1 rounded-xl border border-slate-200/80 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950/50 sm:space-y-1.5 sm:p-2">
                      <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        <Route className="h-3 w-3 text-sky-500" />
                        乗換パターン:
                      </div>
                      <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                        {altList.map((alt, altIdx) => {
                          const isAltActive = altIdx === selectedIdx;
                          return (
                            <button
                              key={alt.patternKey}
                              type="button"
                              onClick={() =>
                                setSelectedAltByTripKey((prev) => ({
                                  ...prev,
                                  [tripKey]: altIdx,
                                }))
                              }
                              className={`flex min-w-[126px] shrink-0 flex-col rounded-lg border px-2 py-1 text-left transition sm:flex-1 sm:px-2.5 sm:py-1.5 ${
                                isAltActive
                                  ? 'border-sky-500 bg-sky-500/15 text-sky-800 ring-1 ring-sky-500/40 dark:text-sky-200'
                                  : 'border-slate-300 bg-white text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-500/60'
                              }`}
                            >
                              <span className="truncate text-[11px] font-bold">
                                {alt.patternLabel}
                              </span>
                              <span className="mt-0.5 font-mono text-[10px] tabular-nums opacity-85">
                                {formatTimeHM(alt.arrivalSec)}着 ・ {alt.totalMinutes}分
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* 区間チップ（路線・種別・乗換駅） */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeCand.legs.map((leg, i) => {
                      if (leg.kind === 'transfer') {
                        return (
                          <span
                            key={`tr-${i}`}
                            className="inline-flex items-center gap-0.5 rounded-md border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                          >
                            {leg.fromStation.name} 乗換{leg.walkMinutes}分
                          </span>
                        );
                      }
                      return (
                        <span
                          key={`rail-${i}`}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                          style={{ backgroundColor: leg.line.color }}
                        >
                          <span>{leg.line.shortName}</span>
                          <span
                            className={`rounded px-1 py-0.2 text-[10px] font-bold ${
                              TRAIN_TYPE_BADGE[leg.trip.trainType] ?? 'bg-black/30 text-white'
                            }`}
                          >
                            {leg.trip.trainTypeName}
                          </span>
                        </span>
                      );
                    })}
                  </div>

                  {/* 乗車駅の車両編成バー（何号車のどのドア・空き車両） */}
                  <CarFormationBar
                    guidance={firstRail.carGuidance}
                    hour={hour}
                    lineColor={firstRail.line.color}
                    compact
                    prominent={isNext}
                    onEdit={onEditGuidance}
                  />
                </div>

                {/* 乗車確定ボタン（選択中パターン＋全代替パターンを次画面へ渡す） */}
                <button
                  type="button"
                  onClick={() => onSelectBoarding({ ...activeCand, alternatives: altList })}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition ${
                    isNext
                      ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25 hover:bg-sky-500'
                      : 'bg-slate-800 text-white hover:bg-slate-700 dark:bg-slate-800 dark:hover:bg-sky-600'
                  }`}
                >
                  <Navigation className="h-4 w-4" />
                  この電車に乗る（走行位置・通過駅を表示）
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
