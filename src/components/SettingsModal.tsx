import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Eye, EyeOff, KeyRound, Map, Save, Upload, X } from 'lucide-react';
import { exportUserData, importUserData } from '../services/storage';
import { AppSettings, MapProvider } from '../types/transit';

interface SettingsModalProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => void;
  onDataImported: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onSaveSettings,
  onDataImported,
  onClose,
}) => {
  const [odptToken, setOdptToken] = useState(settings.odptToken);
  const [odptProxyUrl, setOdptProxyUrl] = useState(settings.odptProxyUrl);
  const [googleMapsApiKey, setGoogleMapsApiKey] = useState(settings.googleMapsApiKey);
  const [mapProvider, setMapProvider] = useState<MapProvider>(settings.mapProvider);
  const [autoDetectBoarding, setAutoDetectBoarding] = useState(settings.autoDetectBoarding);
  const [alightAlertEnabled, setAlightAlertEnabled] = useState(settings.alightAlertEnabled);
  const [showGoogleKey, setShowGoogleKey] = useState(false);
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const originPattern =
    typeof window !== 'undefined' ? `${window.location.origin}/*` : '';

  const handleCopyOrigin = async () => {
    if (!originPattern) return;
    try {
      await navigator.clipboard.writeText(originPattern);
      setCopiedOrigin(true);
      window.setTimeout(() => setCopiedOrigin(false), 2000);
    } catch {
      setStatusMessage('URLのコピーに失敗しました。手動で選択してコピーしてください');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedGoogleKey = googleMapsApiKey.trim();
    const hadGoogleKey = settings.googleMapsApiKey.trim().length > 0;
    let nextProvider: MapProvider = mapProvider;
    // キーを新規入力した場合は自動で Googleマップ に切替、空にした場合は地理院地図へ戻す
    if (!trimmedGoogleKey) {
      nextProvider = 'gsi';
    } else if (!hadGoogleKey && trimmedGoogleKey) {
      nextProvider = 'google';
    }

    onSaveSettings({
      ...settings,
      odptToken: odptToken.trim(),
      odptProxyUrl: odptProxyUrl.trim(),
      googleMapsApiKey: trimmedGoogleKey,
      mapProvider: nextProvider,
      autoDetectBoarding,
      alightAlertEnabled,
    });
    setStatusMessage('設定を保存しました');
    setTimeout(() => onClose(), 600);
  };

  const handleExport = () => {
    const json = exportUserData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rt-timetable-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage('バックアップJSONを書き出しました');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importUserData(text);
      onDataImported();
      setStatusMessage('バックアップデータを読み込みました');
    } catch {
      setStatusMessage('読み込みに失敗しました（JSON形式を確認してください）');
    }
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            設定・ODPT / Googleマップ連携
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="閉じる"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          {/* ODPTトークン */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
              <KeyRound className="h-4 w-4 text-sky-500" />
              ODPT アクセストークン（任意・無料）
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
              未設定でも内蔵ダイヤ＋GPS推定で全機能が動作します。公共交通オープンデータセンターで無料登録してトークンを入力すると、東京メトロ・都営地下鉄の公式在線位置・運行情報と自動連携します。
            </p>
            <a
              href="https://developer.odpt.org/"
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
            >
              開発者サイト（無料登録）を開く
              <ExternalLink className="h-3 w-3" />
            </a>
            <input
              type="password"
              value={odptToken}
              onChange={(e) => setOdptToken(e.target.value)}
              placeholder="acl:consumerKey（端末内保存）"
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:text-xs"
            />
            <label className="mt-2.5 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              プロキシURL（Cloudflare Workers 等を使う場合・任意）
            </label>
            <input
              type="text"
              value={odptProxyUrl}
              onChange={(e) => setOdptProxyUrl(e.target.value)}
              placeholder="例: https://xxx.workers.dev"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:text-xs"
            />
          </div>

          {/* Googleマップ連携 */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
              <Map className="h-4 w-4 shrink-0 text-emerald-500" />
              Googleマップ連携（月10,000回まで無料）
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMapProvider('gsi')}
                className={`rounded-lg border px-2.5 py-1.5 font-bold transition ${
                  mapProvider === 'gsi'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                地理院地図（無料・登録不要）
              </button>
              <button
                type="button"
                onClick={() => setMapProvider('google')}
                className={`rounded-lg border px-2.5 py-1.5 font-bold transition ${
                  mapProvider === 'google'
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                Googleマップ（APIキー）
              </button>
            </div>
            <div className="relative mt-2">
              <input
                type={showGoogleKey ? 'text' : 'password'}
                value={googleMapsApiKey}
                onChange={(e) => setGoogleMapsApiKey(e.target.value)}
                placeholder="Google Maps API キー（AIza...）"
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-10 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:text-xs"
              />
              <button
                type="button"
                onClick={() => setShowGoogleKey((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label={showGoogleKey ? 'APIキーを隠す' : 'APIキーを表示'}
                title={showGoogleKey ? '隠す' : '表示'}
              >
                {showGoogleKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {originPattern && (
              <div className="mt-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px]">
                <div className="font-bold text-emerald-800 dark:text-emerald-200">
                  Google Cloud の「ウェブサイトの制限」に追加するURL:
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <code className="min-w-0 flex-1 truncate rounded bg-white/90 px-2 py-1 font-mono text-[11px] text-slate-900 dark:bg-slate-900 dark:text-emerald-200">
                    {originPattern}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyOrigin}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white transition hover:bg-emerald-500"
                  >
                    {copiedOrigin ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedOrigin ? 'コピー済' : 'コピー'}
                  </button>
                </div>
                <p className="mt-1 text-[10px] leading-snug text-slate-600 dark:text-slate-300">
                  ※ スマホごとにブラウザ内へ保存されるため、PCで設定済みでもスマホ側で一度だけキー入力が必要です。
                </p>
              </div>
            )}

            <ol className="mt-2 list-inside list-decimal space-y-0.5 text-[10px] leading-relaxed text-slate-600 dark:text-slate-400">
              <li>Google Cloud で Maps JavaScript API を有効化（カード登録必要）</li>
              <li>APIキーを作成し、HTTPリファラ制限（上のURL）を追加して保存</li>
              <li>割り当て（Quota）で月上限 9,000回 程度を設定すると課金防止で安心</li>
            </ol>
            <a
              href="https://console.cloud.google.com/google/maps-apis/"
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Google Cloud Console を開く
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* 便利機能トグル */}
          <div className="space-y-2.5 text-xs">
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                半自動乗車検知バナーを表示（発車直後に確認）
              </span>
              <input
                type="checkbox"
                checked={autoDetectBoarding}
                onChange={(e) => setAutoDetectBoarding(e.target.checked)}
                className="h-4 w-4 accent-sky-500"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                降車駅1駅手前アラートを有効にする
              </span>
              <input
                type="checkbox"
                checked={alightAlertEnabled}
                onChange={(e) => setAlightAlertEnabled(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
            </label>
          </div>

          {/* バックアップ */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              マイデータのバックアップ（号車メモ・混雑記録・お気に入り）
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                JSON書き出し
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Upload className="h-3.5 w-3.5" />
                JSON読み込み
                <input type="file" accept="application/json" onChange={handleImport} className="hidden" />
              </label>
            </div>
          </div>

          {statusMessage && (
            <p className="text-center text-xs font-bold text-emerald-600 dark:text-emerald-400">
              {statusMessage}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              閉じる
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500"
            >
              <Save className="h-3.5 w-3.5" />
              設定を保存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
