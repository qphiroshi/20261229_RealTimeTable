import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, Crosshair, ExternalLink, Maximize2, X } from 'lucide-react';
import { getEffectiveGoogleMapsKey } from '../services/googleMapsLoader';
import { LiveTrainState, MapProvider, TimelineStationEntry } from '../types/transit';
import { GoogleLiveMap } from './GoogleLiveMap';

interface LiveMapProps {
  timeline: TimelineStationEntry[];
  liveState: LiveTrainState;
  lineColor: string;
  lineName: string;
  googleMapsApiKey?: string;
  mapProvider: MapProvider;
  onChangeMapProvider: (provider: MapProvider) => void;
  onOpenSettings: () => void;
}

interface LeafletLiveMapInnerProps {
  timeline: TimelineStationEntry[];
  liveState: LiveTrainState;
  lineColor: string;
}

const LeafletLiveMapInner: React.FC<LeafletLiveMapInnerProps> = ({
  timeline,
  liveState,
  lineColor,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const trainMarkerRef = useRef<L.Marker | null>(null);
  const [followMode, setFollowMode] = useState(false);

  // Leaflet マップ初期化
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: true,
    });

    // 国土地理院 淡色地図タイル（完全無料・APIキー不要）
    // ※ オフライン/制限環境では背景CSSグリッド＋路線ポリラインがクリアに表示される
    L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png', {
      attribution:
        '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">地理院タイル</a>',
      maxZoom: 18,
      opacity: 0.72,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      trainMarkerRef.current = null;
    };
  }, []);

  // 路線ポリライン・停車駅・通過駅の描画（区間切替時）
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || timeline.length === 0) return;

    group.clearLayers();
    trainMarkerRef.current = null;

    const latlngs: L.LatLngExpression[] = timeline.map((t) => [t.station.lat, t.station.lng]);

    // 外枠（視認性向上のためのハロー線）
    L.polyline(latlngs, {
      color: '#0f172a',
      weight: 9,
      opacity: 0.65,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(group);

    // 路線カラー本線
    L.polyline(latlngs, {
      color: lineColor,
      weight: 5,
      opacity: 0.95,
      lineCap: 'round',
      lineJoin: 'round',
    }).addTo(group);

    // 各駅マーカー（停車駅 vs 通過駅を視覚的に区別）
    const total = timeline.length;
    timeline.forEach((entry, idx) => {
      const { station, isStop, isOrigin, isDestination } = entry;
      const isEndpoint = isOrigin || isDestination;

      const marker = L.circleMarker([station.lat, station.lng], {
        radius: isEndpoint ? 8 : isStop ? 6 : 4,
        fillColor: isOrigin ? '#10b981' : isDestination ? '#f43f5e' : isStop ? '#ffffff' : '#64748b',
        color: isEndpoint ? '#ffffff' : isStop ? lineColor : '#cbd5e1',
        weight: isEndpoint ? 3 : isStop ? 2.5 : 1.5,
        fillOpacity: isStop ? 1 : 0.85,
      });

      marker.bindTooltip(
        `<span class="${isStop ? 'rt-station-label' : 'rt-station-label-pass'}">${station.name}${
          isStop ? '' : '（通過）'
        }</span>`,
        {
          permanent: isEndpoint || total <= 6 || (isStop && idx % 2 === 0),
          direction: idx % 2 === 0 ? 'right' : 'left',
          offset: idx % 2 === 0 ? [10, 0] : [-10, 0],
          className: '!bg-transparent !border-0 !shadow-none !p-0',
        },
      );

      marker.addTo(group);
    });

    const bounds = L.latLngBounds(latlngs);
    map.fitBounds(bounds, { padding: [44, 56], maxZoom: 14 });
    // コンテナ描画直後のサイズ確定を反映
    setTimeout(() => map.invalidateSize(), 120);
  }, [timeline, lineColor]);

  // 現在位置列車マーカーのリアルタイム更新
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    const icon = L.divIcon({
      className: '!bg-transparent !border-0',
      html: `
        <div class="rt-train-marker-wrapper">
          <span class="rt-train-marker-pulse"></span>
          <span class="rt-train-marker-core" style="background:${lineColor}">
            <span style="width:6px;height:6px;border-radius:9999px;background:#fff;"></span>
          </span>
        </div>
      `,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    if (!trainMarkerRef.current) {
      trainMarkerRef.current = L.marker([liveState.lat, liveState.lng], {
        icon,
        zIndexOffset: 1000,
      }).addTo(group);
    } else {
      trainMarkerRef.current.setLatLng([liveState.lat, liveState.lng]);
      trainMarkerRef.current.setIcon(icon);
    }

    if (followMode) {
      map.panTo([liveState.lat, liveState.lng], { animate: true, duration: 0.45 });
    }
  }, [liveState.lat, liveState.lng, lineColor, followMode]);

  const handleFitAll = () => {
    const map = mapRef.current;
    if (!map || timeline.length === 0) return;
    setFollowMode(false);
    const bounds = L.latLngBounds(timeline.map((t) => [t.station.lat, t.station.lng]));
    map.fitBounds(bounds, { padding: [44, 56], maxZoom: 14 });
  };

  const handleCenterTrain = () => {
    const map = mapRef.current;
    if (!map) return;
    setFollowMode(true);
    map.setView([liveState.lat, liveState.lng], Math.max(map.getZoom(), 13), { animate: true });
  };

  return (
    <>
      <div ref={containerRef} className="rt-map-container h-72 w-full sm:h-80 lg:h-[360px]" />

      {/* 右下：追従・全体フィット操作 */}
      <div className="absolute bottom-7 right-2.5 z-[400] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={handleCenterTrain}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold shadow-md backdrop-blur-sm transition ${
            followMode
              ? 'border-sky-400 bg-sky-600 text-white'
              : 'border-slate-600/80 bg-slate-900/90 text-slate-100 hover:bg-slate-800'
          }`}
          title="現在位置を追従"
        >
          <Crosshair className="h-3.5 w-3.5" />
          追従
        </button>
        <button
          type="button"
          onClick={handleFitAll}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-600/80 bg-slate-900/90 px-2.5 py-1.5 text-[11px] font-bold text-slate-100 shadow-md backdrop-blur-sm transition hover:bg-slate-800"
          title="区間全体を表示"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          全体
        </button>
      </div>
    </>
  );
};

export const LiveMap: React.FC<LiveMapProps> = ({
  timeline,
  liveState,
  lineColor,
  lineName,
  googleMapsApiKey,
  mapProvider,
  onChangeMapProvider,
  onOpenSettings,
}) => {
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [needKeyBanner, setNeedKeyBanner] = useState(false);

  const effectiveKey = getEffectiveGoogleMapsKey(googleMapsApiKey);
  const showGoogleMap = mapProvider === 'google' && effectiveKey.length > 0 && !googleError;

  // APIキーや切替先が更新されたらエラー表示をクリア
  useEffect(() => {
    setGoogleError(null);
    if (effectiveKey.length > 0) {
      setNeedKeyBanner(false);
    }
  }, [effectiveKey, mapProvider]);

  const handleSelectProvider = (next: MapProvider) => {
    if (next === 'google' && effectiveKey.length === 0) {
      setNeedKeyBanner(true);
      return;
    }
    setNeedKeyBanner(false);
    setGoogleError(null);
    onChangeMapProvider(next);
  };

  const externalGoogleUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${liveState.lat},${liveState.lng}`,
  )}`;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 shadow-sm dark:border-slate-800">
      {/* 案内バナー（APIキー未設定でGoogleを選択した場合、または認証/読込エラー時） */}
      {(needKeyBanner || googleError) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
          <div className="flex items-start gap-1.5 font-semibold">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {googleError
                ? `${googleError}（地理院地図で表示中）`
                : 'Googleマップを使うにはAPIキー設定が必要です（個人利用は月10,000回まで無料）。'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setNeedKeyBanner(false);
                onOpenSettings();
              }}
              className="rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400"
            >
              設定を開く
            </button>
            <button
              type="button"
              onClick={() => {
                setNeedKeyBanner(false);
                setGoogleError(null);
                if (mapProvider === 'google') onChangeMapProvider('gsi');
              }}
              className="rounded p-0.5 hover:bg-amber-500/20"
              aria-label="閉じる"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="relative">
        {showGoogleMap ? (
          <GoogleLiveMap
            apiKey={effectiveKey}
            timeline={timeline}
            liveState={liveState}
            lineColor={lineColor}
            onError={(msg) => setGoogleError(msg)}
          />
        ) : (
          <LeafletLiveMapInner
            timeline={timeline}
            liveState={liveState}
            lineColor={lineColor}
          />
        )}

        {/* 右上：凡例（左上のズームボタンとの重なりを回避） */}
        <div className="pointer-events-none absolute right-2.5 top-2.5 z-[400] flex max-w-[78%] flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/70 bg-slate-950/85 px-2.5 py-1.5 text-[10px] font-semibold text-slate-100 backdrop-blur-sm">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500 ring-2 ring-white/80" />
            現在地
          </span>
          <span className="inline-flex items-center gap-1">
            <span
              className="h-2.5 w-2.5 rounded-full bg-white ring-2"
              style={{ borderColor: lineColor }}
            />
            停車駅
          </span>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <span className="h-2 w-2 rounded-full bg-slate-400" />
            通過駅
          </span>
          <span className="ml-1 border-l border-slate-700 pl-2 text-sky-300">{lineName}</span>
        </div>

        {/* 左下：地図プロバイダ切替（地理院 / Google）＋ 外部Googleマップ起動 */}
        <div className="absolute bottom-2.5 left-2.5 z-[400] flex flex-wrap items-center gap-1.5">
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-600/80 bg-slate-900/90 p-0.5 text-[11px] font-bold shadow-md backdrop-blur-sm">
            <button
              type="button"
              onClick={() => handleSelectProvider('gsi')}
              className={`rounded-md px-2 py-1 transition ${
                !showGoogleMap
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-200 hover:bg-slate-800'
              }`}
            >
              地理院
            </button>
            <button
              type="button"
              onClick={() => handleSelectProvider('google')}
              className={`rounded-md px-2 py-1 transition ${
                showGoogleMap
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-200 hover:bg-slate-800'
              }`}
            >
              Google
            </button>
          </div>

          <a
            href={externalGoogleUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-600/80 bg-slate-900/90 px-2 py-1.5 text-[10px] font-bold text-slate-100 shadow-md backdrop-blur-sm transition hover:bg-slate-800"
            title="現在地をGoogleマップ（別タブ・アプリ）で開く"
          >
            <ExternalLink className="h-3 w-3 text-sky-400" />
            <span className="hidden sm:inline">外部で開く</span>
          </a>
        </div>
      </div>
    </div>
  );
};
