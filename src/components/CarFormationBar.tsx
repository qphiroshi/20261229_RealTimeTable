import React from 'react';
import { Accessibility, ArrowUpRight, Edit3 } from 'lucide-react';
import { getTimeSlot } from '../data/carGuidanceData';
import { CarGuidance, CrowdLevel } from '../types/transit';

interface CarFormationBarProps {
  guidance: CarGuidance;
  hour: number;
  lineColor: string;
  compact?: boolean;
  prominent?: boolean;
  onEdit?: (guidance: CarGuidance) => void;
}

const CROWD_META: Record<CrowdLevel, { label: string; badgeClass: string; barClass: string }> = {
  empty: {
    label: '空',
    badgeClass: 'text-emerald-600 dark:text-emerald-300',
    barClass: 'bg-emerald-500/20 border-emerald-500/45 text-emerald-700 dark:text-emerald-200',
  },
  moderate: {
    label: '普',
    badgeClass: 'text-slate-500 dark:text-slate-400',
    barClass: 'bg-slate-200/80 border-slate-300 text-slate-700 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-200',
  },
  crowded: {
    label: '混',
    badgeClass: 'text-rose-600 dark:text-rose-300',
    barClass: 'bg-rose-500/20 border-rose-500/45 text-rose-700 dark:text-rose-200',
  },
};

export const CarFormationBar: React.FC<CarFormationBarProps> = ({
  guidance,
  hour,
  lineColor,
  compact = false,
  prominent = false,
  onEdit,
}) => {
  const slot = getTimeSlot(hour);
  const crowdList = guidance.crowdByTimeSlot[slot] ?? [];
  const bestRec = guidance.recommendations.find((r) => r.priority === 'best') ?? guidance.recommendations[0];
  const recByCar = new Map(guidance.recommendations.map((r) => [r.carNumber, r]));
  const greenCars = new Set(guidance.greenCars ?? []);

  const emptyCars = Array.from({ length: guidance.carCount }, (_, i) => i + 1).filter(
    (c) => (crowdList[c - 1] ?? 'moderate') === 'empty' && !greenCars.has(c),
  );

  return (
    <div
      className={`rounded-xl border transition ${
        prominent
          ? 'border-amber-400/70 bg-amber-500/10 ring-1 ring-amber-400/30 dark:border-amber-400/50 dark:bg-amber-950/25'
          : 'border-slate-200 bg-slate-50/90 dark:border-slate-700/80 dark:bg-slate-950/60'
      } ${compact ? 'p-2 sm:p-2.5' : 'p-2.5 sm:p-3'}`}
    >
      {/* 見出し・おすすめ号車ドア・編集ボタン */}
      <div className="mb-1.5 flex items-start justify-between gap-2 sm:mb-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {prominent && (
              <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
                乗る場所
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-lg font-extrabold text-white shadow-sm ${
                prominent ? 'px-2.5 py-1 text-sm' : 'rounded-md px-2 py-0.5 text-[11px] font-bold'
              }`}
              style={{ backgroundColor: lineColor }}
            >
              <ArrowUpRight className={prominent ? 'h-4 w-4' : 'h-3 w-3'} />
              {bestRec
                ? `${bestRec.carNumber}号車${bestRec.doorNumber ? ` ${bestRec.doorNumber}番ドア` : ''}`
                : '号車案内'}
            </span>
            {bestRec?.facilities.includes('escalator') && (
              <span
                className={`rounded bg-amber-500/20 font-bold text-amber-800 dark:text-amber-200 ${
                  prominent ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-0.5 text-[10px]'
                }`}
              >
                ES至近
              </span>
            )}
            {guidance.isUserCustom && (
              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                自分メモ
              </span>
            )}
          </div>
          <p className="mt-0.5 truncate text-[11px] leading-snug text-slate-600 dark:text-slate-300 sm:mt-1 sm:whitespace-normal">
            {guidance.targetLabel}
          </p>
        </div>

        {onEdit && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit(guidance);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-sky-300"
          >
            <Edit3 className="h-3 w-3" />
            編集
          </button>
        )}
      </div>

      {/* 横並び車両編成バー（モバイルでも8両がスクロールなしで全表示） */}
      <div className="flex items-stretch gap-0.5 overflow-x-auto pb-0.5 pt-2 sm:gap-1 sm:pb-1">
        {Array.from({ length: guidance.carCount }, (_, idx) => {
          const car = idx + 1;
          const rec = recByCar.get(car);
          const crowd = crowdList[idx] ?? 'moderate';
          const isBest = rec?.priority === 'best';
          const isGreen = greenCars.has(car);
          const hasEs = rec?.facilities.includes('escalator');
          const hasEv = rec?.facilities.includes('elevator');

          return (
            <div
              key={car}
              className={`relative flex min-w-[1.6rem] flex-1 flex-col items-center justify-between rounded-lg border px-0.5 py-1 text-center transition sm:min-w-[2.15rem] sm:px-1 ${
                isBest
                  ? 'border-amber-400 bg-amber-500/25 text-amber-900 ring-1 ring-amber-400/70 dark:text-amber-100'
                  : rec
                    ? 'border-sky-400/70 bg-sky-500/15 text-sky-800 dark:text-sky-200'
                    : isGreen
                      ? 'border-emerald-600/50 bg-emerald-900/20 text-emerald-700 dark:text-emerald-300'
                      : CROWD_META[crowd].barClass
              }`}
              title={`${car}号車${rec ? `：${rec.label}` : ''} / 混雑傾向：${CROWD_META[crowd].label}${isGreen ? '（グリーン車）' : ''}`}
            >
              <span className="text-[11px] font-bold leading-none">{car}</span>
              <div className="mt-1 flex items-center justify-center gap-0.5 text-[9px] font-bold leading-none">
                {isGreen ? (
                  <span className="text-emerald-600 dark:text-emerald-300">G</span>
                ) : hasEs ? (
                  <span className="text-amber-700 dark:text-amber-300">ES</span>
                ) : hasEv ? (
                  <Accessibility className="h-2.5 w-2.5 text-sky-500" />
                ) : (
                  <span className={CROWD_META[crowd].badgeClass}>{CROWD_META[crowd].label}</span>
                )}
              </div>
              {isBest && (
                <span className="absolute -top-1.5 h-1.5 w-4 rounded-full bg-amber-400" />
              )}
            </div>
          );
        })}
      </div>

      {/* 空き車両・補足テキスト */}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 dark:text-slate-400 sm:mt-1.5">
        <span className="truncate">
          空きやすい目安:{' '}
          <strong className="text-emerald-600 dark:text-emerald-400">
            {emptyCars.length > 0 ? `${emptyCars.slice(0, 5).join('・')}号車` : '均等'}
          </strong>
        </span>
        {!compact && guidance.note && <span className="truncate">{guidance.note}</span>}
      </div>
    </div>
  );
};
