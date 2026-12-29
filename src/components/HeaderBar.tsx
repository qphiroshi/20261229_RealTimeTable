import React, { useState } from 'react';
import {
  Clock,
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
  manualDay: boolean;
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
  manualDay,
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
  const [mobileSimOpen, setMobileSimOpen] = useState(false);

  const badgeLabelDesktop = hasOdptLive
    ? '都営・列車位置受信中'
    : gtfsLoaded
      ? '都営4路線 公式ダイヤ'
      : '目安ダイヤ';
  const badgeLabelMobile = hasOdptLive
    ? '都営LIVE'
    : gtfsLoaded
      ? '都営公式'
      : '目安';

  return (
    <header className="sticky top-0 z-[1000] border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800/90 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-6xl flex-nowrap items-center justify-between gap-1.5 px-2.5 py-2 sm:gap-2 sm:px-5 sm:py-2.5">
        {/* ブランド・タイトル（モバイル1行固定） */}
        <button
          type="button"
          onClick={onBackToHome}
          className="flex min-w-0 items-center gap-2 text-left transition-opacity hover:opacity-90 sm:gap-2.5"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-md shadow-sky-500/20 sm:h-9 sm:w-9 sm:rounded-xl">
            <TrainFront className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white sm:text-base">
                リアルタイム時刻表
              </h1>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:px-2 ${
                  hasOdptLive || gtfsLoaded
                    ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-300'
                    : 'bg-sky-500/15 text-sky-700 ring-1 ring-sky-500/40 dark:text-sky-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full sm:hidden ${
                    hasOdptLive || gtfsLoaded ? 'bg-emerald-500' : 'bg-sky-500'
                  }`}
                />
                <Radio className="hidden h-2.5 w-2.5 sm:inline" />
                <span className="sm:hidden">{badgeLabelMobile}</span>
                <span className="hidden sm:inline">{badgeLabelDesktop}</span>
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:block">
              都内地下鉄全13路線・JR・西武・小田急・江ノ電（鎌倉方面対応）
            </p>
          </div>
        </button>

        {/* 右側：ダイヤ種別・モバイル時刻テスト開閉・操作ボタン */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={onToggleServiceType}
            className="rounded-lg border border-slate-300 bg-slate-100 px-1.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 sm:px-2 sm:py-1.5 sm:text-xs"
            title={manualDay ? "自動判定に戻す" : "平日ダイヤと土休日ダイヤを切替"}
          >
            {serviceType === 'weekday' ? '平日' : '土休日'}{manualDay && '＊'}
          </button>

          {/* モバイル専用 時刻テスト開閉トグル */}
          <button
            type="button"
            onClick={() => setMobileSimOpen((v) => !v)}
            className={`inline-flex items-center rounded-lg border p-1 transition sm:hidden ${
              isSimulating || mobileSimOpen
                ? 'border-amber-500/70 bg-amber-500/20 text-amber-700 dark:text-amber-300'
                : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
            aria-label="時刻テストバーを表示"
            title="時刻テストバーの開閉"
          >
            <Clock className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-lg border border-slate-300 bg-slate-100 p-1 text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 sm:p-1.5"
            aria-label="テーマ切替"
            title={theme === 'dark' ? 'ライトモードへ切替' : 'ダークモードへ切替'}
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Moon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="rounded-lg border border-slate-300 bg-slate-100 p-1 text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 sm:p-1.5"
            aria-label="設定を開く"
            title="ODPTトークン・設定・データ管理"
          >
            <Settings className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
        </div>
      </div>

      {/* テスト・検証用 時刻シミュレーションバー（モバイルは開閉式・シミュレーション時は常時表示、PCは常時表示） */}
      <div
        className={`border-t border-slate-200/70 bg-slate-50/90 dark:border-slate-800/70 dark:bg-slate-900/60 ${
          mobileSimOpen || isSimulating ? 'block' : 'hidden sm:block'
        }`}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 text-xs sm:gap-2 sm:px-5">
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
                  onClick={() => {
                    setMobileSimOpen(false);
                    onResetToRealTime();
                  }}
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
