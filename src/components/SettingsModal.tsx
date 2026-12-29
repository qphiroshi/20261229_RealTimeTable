import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Eye, EyeOff, KeyRound, Map, Save, Upload, X } from 'lucide-react';
import { metroErrors } from '../services/odptClient';
import { metroLines } from '../services/metroTimetable';
import { metroDateTime, type MetroState } from '../services/useMetro';
import { exportUserData, importUserData } from '../services/storage';
import { AppSettings, MapProvider } from '../types/transit';

interface SettingsModalProps {
  settings: AppSettings;
  metro: MetroState;
  onSaveSettings: (next: AppSettings) => void;
  onDataImported: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  metro,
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

  const metroChanged = odptToken.trim() !== settings.odptToken || odptProxyUrl.trim() !== settings.odptProxyUrl;
  const metroInput = { odptToken: odptToken.trim(), odptProxyUrl: odptProxyUrl.trim() };
  const invalidProxy = !!metroInput.odptProxyUrl && !/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[\w./-]*)?$/i.test(metroInput.odptProxyUrl);
  const contact = import.meta.env.VITE_CONTACT_EMAIL?.trim();
  const metroIssue = metro.status?.issue || metro.operation?.issue;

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
    if (invalidProxy) return;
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
      ...metroInput,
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
              東京メトロ・公式ダイヤと運行情報
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
              ODPTトークンはこの端末のブラウザに保存します。列車位置はダイヤから推定します。都営地下鉄は設定不要です。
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
              aria-label="ODPTアクセストークン"
              autoComplete="off"
              spellCheck={false}
              value={odptToken}
              onChange={(e) => setOdptToken(e.target.value)}
              placeholder="ODPTアクセストークン"
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white sm:text-xs"
            />
            <details className="mt-2 text-[11px] text-slate-600 dark:text-slate-400" open={!!settings.odptProxyUrl}>
              <summary className="cursor-pointer">設定済みの専用プロキシを使う場合</summary>
              <input type="url" aria-label="ODPTプロキシURL" value={odptProxyUrl}
                onChange={e => setOdptProxyUrl(e.target.value)} placeholder="https://xxx.workers.dev"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-base dark:border-slate-700 dark:bg-slate-900 sm:text-xs" />
              URLがあるときはサーバーのトークンを使います。端末のトークンは送信しません。
            </details>
            {invalidProxy && <p role="alert" className="text-xs text-rose-500">https から始まるプロキシURLを確認してください。</p>}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div role="status" className="text-xs font-bold">
                {!metro.configured ? '未設定・目安ダイヤ' : !metro.status ? '公式ダイヤ取得中…' :
                  '公式ダイヤ ' + metro.count + ' / 9路線'}
              </div>
              <button type="button" disabled={invalidProxy || (!metroChanged && !metro.status)}
                onClick={() => metroChanged ? onSaveSettings({ ...settings, ...metroInput }) : metro.retry()}
                className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                {metroChanged ? (metroInput.odptToken || metroInput.odptProxyUrl ? '保存して接続' : '連携を解除') : '再取得'}
              </button>
            </div>
            {metro.configured && metro.status && (
              <div className="mt-2 space-y-1.5 text-[11px]">
                {metroIssue && <p className="text-amber-700 dark:text-amber-300">{metroErrors[metroIssue]}</p>}
                <p>
                  {metro.count > 0 && metroDateTime(metro.status.fetchedAt) + ' 取得。'}
                  {metro.count < metroLines.length && '未取得の路線は目安ダイヤです。'}
                </p>
                <div className="grid grid-cols-3 gap-1">
                  {metroLines.map(line => {
                    const count = metro.status?.counts[line.id];
                    return <div key={line.id} className="rounded bg-white px-1 py-1 text-center dark:bg-slate-900">
                      <div className="font-semibold">{line.shortName}</div>
                      <span className={count ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500'}>
                        {count ? count + '本' : '目安'}
                      </span>
                    </div>;
                  })}
                </div>
                <p>運行情報　{!metro.live ? 'テスト・手動選択中は停止' : metro.operation?.updatedAt
                  ? metroDateTime(metro.operation.updatedAt) + ' 更新' : '未取得'}</p>
              </div>
            )}
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
              出典　公共交通オープンデータセンター（東京メトロ）。情報の正確性・完全性は保証されません。
              アプリへのお問い合わせは鉄道会社ではなく
              <a href={contact ? 'mailto:' + contact : 'https://github.com/qphiroshi/20261229_RealTimeTable/issues'} target="_blank" rel="noreferrer"
                className="underline">{contact || '開発者窓口'}</a>へ。トークンは送らないでください。
            </p>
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
