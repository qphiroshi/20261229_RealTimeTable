import React from 'react';
import {
  FastForward,
  Moon,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Settings,
  Sun,
  TrainFront,
} from 'lucide-react';
import { ServiceType } from '../types/transit';

interface HeaderBarProps {
  currentSec: number;
  isSimulating: boolean;
  simSpeed: number;
  serviceType: ServiceType;
  hasOdptLive: boolean;
  gtfsLoaded?: boolean;
  theme: 'dark' | 'light';
  onToggleServiceType: () => void;
  onStartSimAtSec: (sec: number) => void;
  onSetSimSpeed: (speed: number) => void;
  onResetToRealTime: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onBackToHome?: () => void;
}

const SIM_PRESETS = [
  { label: '08:05 朝ラッシュ', sec: 8 * 3600 + 5 * 60 },
  { label: '12:30 日中', sec: 12 * 3600 + 30 * 60 },
  { label: '18:20 夕方', sec: 18 * 3600 + 20 * 60 },
];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  currentSec,
  isSimulating,
  simSpeed,
  serviceType,
  hasOdptLive,
  gtfsLoaded = false,
  theme,
  onToggleServiceType,
  onStartSimAtSec,
  onSetSimSpeed,
  onResetToRealTime,
  onToggleTheme,
  onOpenSettings,
  onBackToHome,
}) => {
  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800/90 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        {/* ブランド・タイトル */}
        <button
          type="button"
          onClick={onBackToHome}
          className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-90"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/20">
            <TrainFront className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white sm:text-base">
                リアルタイム時刻表
              </h1>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  hasOdptLive || gtfsLoaded
                    ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-300'
                    : 'bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/40 dark:text-sky-300'
                }`}
              >
                <Radio className="h-2.5 w-2.5" />
                {hasOdptLive
                  ? 'ODPT接続中'
                  : gtfsLoaded
                    ? '都営4路線 公式ダイヤ'
                    : '目安ダイヤ'}
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:block">
              都内地下鉄全13路線・JR・西武・小田急・江ノ電（鎌倉方面対応）
            </p>
          </div>
        </button>

        {/* 右側：ダイヤ種別・操作ボタン（現在時刻は画面中央上部へ統合） */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleServiceType}
            className="rounded-lg border border-slate-300 bg-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            title="平日ダイヤと土休日ダイヤを切替"
          >
            {serviceType === 'weekday' ? '平日' : '土休日'}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-lg border border-slate-300 bg-slate-100 p-1.5 text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="テーマ切替"
            title={theme === 'dark' ? 'ライトモードへ切替' : 'ダークモードへ切替'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg border border-slate-300 bg-slate-100 p-1.5 text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="設定を開く"
            title="ODPTトークン・設定・データ管理"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* テスト・検証用 時刻シミュレーションバー（通勤快速や発車繰上がりを即座に確認可能） */}
      <div className="border-t border-slate-200/70 bg-slate-50/90 dark:border-slate-800/70 dark:bg-slate-900/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-500 dark:text-slate-400">時刻テスト:</span>
            {SIM_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onStartSimAtSec(preset.sec)}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                  isSimulating && Math.abs(currentSec - preset.sec) < 30
                    ? 'border-sky-500 bg-sky-600 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:border-sky-400 dark:hover:text-sky-300'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="range"
              min={5 * 3600}
              max={23 * 3600 + 50 * 60}
              step={60}
              value={Math.max(5 * 3600, Math.min(23 * 3600 + 50 * 60, currentSec))}
              onChange={(e) => onStartSimAtSec(Number(e.target.value))}
              aria-label="時刻シークバー"
              className="h-1.5 w-24 cursor-pointer accent-sky-500 sm:w-36"
            />
            {isSimulating && (
              <>
                <button
                  type="button"
                  onClick={() => onSetSimSpeed(simSpeed === 0 ? 1 : 0)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  title={simSpeed === 0 ? '再開' : '一時停止'}
                >
                  {simSpeed === 0 ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onSetSimSpeed(simSpeed === 30 ? 1 : 30)}
                  className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
                    simSpeed === 30
                      ? 'border-amber-500 bg-amber-500 text-slate-950'
                      : 'border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                  title="30倍速で列車移動・候補繰上がりをテスト"
                >
                  <FastForward className="h-3 w-3" />
                  30x
                </button>
                <button
                  type="button"
                  onClick={onResetToRealTime}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[11px] font-semibold text-white transition hover:bg-sky-500"
                >
                  <RotateCcw className="h-3 w-3" />
                  実時刻へ
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
