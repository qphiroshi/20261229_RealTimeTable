import React from 'react';
import { CheckCircle2, ChevronsDown, TrainFront } from 'lucide-react';
import { LiveTrainState, TimelineStationEntry } from '../types/transit';
import { formatTimeHM } from '../utils/time';

interface StationTimelineProps {
  timeline: TimelineStationEntry[];
  liveState: LiveTrainState;
  lineColor: string;
}

export const StationTimeline: React.FC<StationTimelineProps> = ({
  timeline,
  liveState,
  lineColor,
}) => {
  const passCount = timeline.filter((t) => !t.isStop).length;
  const stopCount = timeline.filter((t) => t.isStop).length;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          停車駅・通過駅タイムライン
        </h3>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            停車 {stopCount}駅
          </span>
          <span
            className={`rounded-md px-2 py-0.5 ${
              passCount > 0
                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            通過 {passCount}駅
          </span>
        </div>
      </div>

      <ol className="relative space-y-0">
        {timeline.map((entry, idx) => {
          const { station, isStop, isOrigin, isDestination, estimatedPassSec } = entry;
          const displayTime = isStop
            ? (isOrigin ? entry.scheduledDepartureSec : entry.scheduledArrivalSec) + liveState.delaySec
            : estimatedPassSec + liveState.delaySec;

          const isPassed =
            liveState.status === 'arrived' ||
            idx < liveState.timelineIndex ||
            (idx === liveState.timelineIndex && liveState.status === 'running' && liveState.segmentProgress > 0.05);
          const isCurrentStationStopped =
            liveState.status !== 'running' &&
            liveState.status !== 'before_boarding' &&
            idx === liveState.timelineIndex;
          const isTrainInNextSegment =
            liveState.status === 'running' && idx === liveState.timelineIndex;
          const isBeforeOrigin = liveState.status === 'before_boarding' && isOrigin;

          const showNextLine = idx < timeline.length - 1;

          return (
            <li key={`${station.id}-${idx}`} className="relative">
              <div
                className={`flex items-center gap-3 rounded-xl px-2 transition ${
                  isStop ? 'py-2' : 'py-1'
                } ${
                  isCurrentStationStopped || isBeforeOrigin
                    ? 'bg-sky-500/15 ring-1 ring-sky-500/40'
                    : ''
                }`}
              >
                {/* 時刻列 */}
                <div className="w-16 shrink-0 text-right font-mono tabular-nums">
                  {isStop ? (
                    <span
                      className={`text-sm font-bold ${
                        isPassed && !isCurrentStationStopped
                          ? 'text-slate-400 line-through decoration-slate-500/60'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatTimeHM(displayTime)}
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-slate-400">
                      ({formatTimeHM(displayTime)})
                    </span>
                  )}
                </div>

                {/* 路線縦ライン＆駅丸印 */}
                <div className="relative flex w-7 shrink-0 flex-col items-center self-stretch justify-center">
                  {/* 上側の線 */}
                  {idx > 0 && (
                    <span
                      className="absolute top-0 h-1/2 w-1.5"
                      style={{
                        backgroundColor: lineColor,
                        opacity: idx <= liveState.timelineIndex ? 0.35 : 0.9,
                      }}
                    />
                  )}
                  {/* 下側の線 */}
                  {showNextLine && (
                    <span
                      className="absolute bottom-0 h-1/2 w-1.5"
                      style={{
                        backgroundColor: lineColor,
                        opacity: idx < liveState.timelineIndex ? 0.35 : 0.9,
                      }}
                    />
                  )}

                  {/* 駅ノード */}
                  {isCurrentStationStopped || isBeforeOrigin ? (
                    <span
                      className="relative z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-white shadow-md"
                      style={{ backgroundColor: lineColor }}
                    >
                      <TrainFront className="h-3.5 w-3.5" />
                    </span>
                  ) : isOrigin || isDestination ? (
                    <span
                      className={`relative z-10 h-4 w-4 rounded-full border-[3px] border-white shadow ${
                        isOrigin ? 'bg-emerald-500' : 'bg-rose-500'
                      }`}
                    />
                  ) : isStop ? (
                    <span
                      className={`relative z-10 h-3.5 w-3.5 rounded-full border-2 ${
                        isPassed ? 'border-slate-500 bg-slate-700' : 'bg-white'
                      }`}
                      style={isPassed ? undefined : { borderColor: lineColor }}
                    />
                  ) : (
                    <span className="relative z-10 h-2 w-2 rounded-full border border-slate-400 bg-slate-300 dark:border-slate-500 dark:bg-slate-700" />
                  )}
                </div>

                {/* 駅名・ステータス列 */}
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`truncate ${
                          isStop
                            ? isPassed && !isCurrentStationStopped
                              ? 'text-sm font-semibold text-slate-400'
                              : 'text-sm font-bold text-slate-900 dark:text-white'
                            : 'text-xs font-medium text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {station.name}
                      </span>
                      {station.code && isStop && (
                        <span className="rounded bg-slate-200 px-1 py-0.2 font-mono text-[9px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {station.code}
                        </span>
                      )}
                      {isOrigin && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          乗車
                        </span>
                      )}
                      {isDestination && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.2 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                          降車
                        </span>
                      )}
                      {!isStop && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-dashed border-slate-400/70 px-1.5 py-0.2 text-[10px] font-semibold text-slate-500 dark:border-slate-600 dark:text-slate-400">
                          <ChevronsDown className="h-2.5 w-2.5" />
                          通過
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-[10px] font-semibold">
                    {isCurrentStationStopped ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-white">停車中</span>
                    ) : isBeforeOrigin ? (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-white">発車待ち</span>
                    ) : isPassed ? (
                      <span className="inline-flex items-center gap-0.5 text-slate-400">
                        <CheckCircle2 className="h-3 w-3" />
                        済
                      </span>
                    ) : isStop ? (
                      <span className="text-slate-500 dark:text-slate-400">
                        {entry.platform ?? '停車'}
                      </span>
                    ) : (
                      <span className="text-slate-400">推定通過</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 駅間を走行中の場合、ここに現在位置バーをリアルタイム挿入 */}
              {isTrainInNextSegment && showNextLine && (
                <div className="relative my-1 flex items-center gap-3 rounded-xl border border-sky-500/60 bg-sky-500/15 px-2 py-2 shadow-sm">
                  <div className="w-16 shrink-0 text-right font-mono text-[10px] font-bold text-sky-600 dark:text-sky-300">
                    {liveState.source === 'odpt' ? '駅間走行中' : '進捗 ' + Math.round(liveState.segmentProgress * 100) + '%'}
                  </div>
                  <div className="relative flex w-7 shrink-0 items-center justify-center">
                    <span
                      className="flex h-6 w-6 animate-pulse items-center justify-center rounded-full border-2 border-white bg-sky-500 text-white shadow-md shadow-sky-500/50"
                    >
                      <TrainFront className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-sky-700 dark:text-sky-200">
                      現在地：{station.name} ▶ {liveState.toStation?.name ?? timeline[idx + 1].station.name} の間
                    </div>
                    {liveState.source !== 'odpt' && (
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-300/70 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-sky-500 transition-all duration-500"
                          style={{ width: Math.max(6, Math.round(liveState.segmentProgress * 100)) + '%' }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};
