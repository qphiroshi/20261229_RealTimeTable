import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Loader2, Maximize2 } from 'lucide-react';
import {
  GInfoWindow,
  GMap,
  GMarker,
  GOverlayView,
  GPolyline,
  GoogleMapsNamespace,
  loadGoogleMapsApi,
  subscribeGoogleMapsAuthError,
} from '../services/googleMapsLoader';
import { LiveTrainState, TimelineStationEntry } from '../types/transit';
import { formatTimeHM } from '../utils/time';

interface GoogleLiveMapProps {
  apiKey: string;
  timeline: TimelineStationEntry[];
  liveState: LiveTrainState;
  lineColor: string;
  onError: (message: string) => void;
}

// 駅名ラベルやパルス列車マーカーをGoogleマップ上に配置するための OverlayView ヘルパー
function createHtmlOverlay(
  gmaps: GoogleMapsNamespace,
  map: GMap,
  lat: number,
  lng: number,
  html: string,
  offsetX = 0,
  offsetY = 0,
): GOverlayView & { setPosition: (nextLat: number, nextLng: number) => void } {
  const overlay = new gmaps.OverlayView() as GOverlayView & {
    setPosition: (nextLat: number, nextLng: number) => void;
  };
  let div: HTMLDivElement | null = null;
  let currentLat = lat;
  let currentLng = lng;

  overlay.onAdd = () => {
    div = document.createElement('div');
    div.style.position = 'absolute';
    div.style.pointerEvents = 'none';
    div.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
    div.innerHTML = html;
    overlay.getPanes()?.overlayMouseTarget.appendChild(div);
  };

  overlay.draw = () => {
    if (!div) return;
    const projection = overlay.getProjection();
    if (!projection) return;
    const pos = projection.fromLatLngToDivPixel(new gmaps.LatLng(currentLat, currentLng));
    if (pos) {
      div.style.left = `${pos.x}px`;
      div.style.top = `${pos.y}px`;
    }
  };

  overlay.onRemove = () => {
    if (div) {
      div.parentNode?.removeChild(div);
      div = null;
    }
  };

  overlay.setPosition = (nextLat: number, nextLng: number) => {
    currentLat = nextLat;
    currentLng = nextLng;
    overlay.draw?.();
  };

  overlay.setMap(map);
  return overlay;
}

export const GoogleLiveMap: React.FC<GoogleLiveMapProps> = ({
  apiKey,
  timeline,
  liveState,
  lineColor,
  onError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gmapsRef = useRef<GoogleMapsNamespace | null>(null);
  const mapRef = useRef<GMap | null>(null);
  const polylinesRef = useRef<GPolyline[]>([]);
  const markersRef = useRef<GMarker[]>([]);
  const labelOverlaysRef = useRef<GOverlayView[]>([]);
  const infoWindowRef = useRef<GInfoWindow | null>(null);
  const trainOverlayRef = useRef<(GOverlayView & { setPosition: (lat: number, lng: number) => void }) | null>(null);
  const delayRef = useRef(liveState.delaySec);
  useEffect(() => { delayRef.current = liveState.delaySec; }, [liveState.delaySec]);
  const timelineRef = useRef<TimelineStationEntry[]>(timeline);

  const [loading, setLoading] = useState(true);
  const [followMode, setFollowMode] = useState(false);

  timelineRef.current = timeline;

  // 認証失敗コールバックの購読
  useEffect(() => {
    return subscribeGoogleMapsAuthError((msg) => onError(msg));
  }, [onError]);

  // モバイルの「ライブ地図」タブ切替時（0x0 → 可視サイズ）に fitBounds を再実行して描画ズレを防止
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let wasZero = el.clientWidth === 0 || el.clientHeight === 0;
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        if (wasZero && gmapsRef.current && mapRef.current && timelineRef.current.length > 0) {
          const gmaps = gmapsRef.current;
          const bounds = new gmaps.LatLngBounds();
          timelineRef.current.forEach((t) =>
            bounds.extend({ lat: t.station.lat, lng: t.station.lng }),
          );
          mapRef.current.fitBounds(bounds, { top: 44, right: 56, bottom: 52, left: 48 });
          wasZero = false;
        }
      } else {
        wasZero = true;
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // SDK ロードと Map 初期化
  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    loadGoogleMapsApi(apiKey)
      .then((gmaps) => {
        if (cancelled || !containerRef.current) return;
        gmapsRef.current = gmaps;
        const center = timeline[0]
          ? { lat: timeline[0].station.lat, lng: timeline[0].station.lng }
          : { lat: liveState.lat, lng: liveState.lng };

        mapRef.current = new gmaps.Map(containerRef.current, {
          center,
          zoom: 13,
          zoomControl: true,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: false,
          gestureHandling: 'greedy',
        });
        infoWindowRef.current = new gmaps.InfoWindow();
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoading(false);
        onError(err instanceof Error ? err.message : 'Googleマップを読み込めませんでした。');
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      markersRef.current.forEach((m) => m.setMap(null));
      labelOverlaysRef.current.forEach((o) => o.setMap(null));
      trainOverlayRef.current?.setMap(null);
      infoWindowRef.current?.close();
      polylinesRef.current = [];
      markersRef.current = [];
      labelOverlaysRef.current = [];
      trainOverlayRef.current = null;
      mapRef.current = null;
    };
    // apiKey 変更時のみ再初期化する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // 路線ポリライン・停車駅/通過駅マーカー・ラベルの描画
  useEffect(() => {
    const gmaps = gmapsRef.current;
    const map = mapRef.current;
    if (!gmaps || !map || loading || timeline.length === 0) return;

    // 既存図形をクリア
    polylinesRef.current.forEach((p) => p.setMap(null));
    markersRef.current.forEach((m) => m.setMap(null));
    labelOverlaysRef.current.forEach((o) => o.setMap(null));
    polylinesRef.current = [];
    markersRef.current = [];
    labelOverlaysRef.current = [];

    const path = timeline.map((t) => ({ lat: t.station.lat, lng: t.station.lng }));

    // 外枠ハロー線＋路線カラー本線
    polylinesRef.current.push(
      new gmaps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#0f172a',
        strokeOpacity: 0.65,
        strokeWeight: 9,
        zIndex: 1,
        map,
      }),
    );
    polylinesRef.current.push(
      new gmaps.Polyline({
        path,
        geodesic: true,
        strokeColor: lineColor,
        strokeOpacity: 0.95,
        strokeWeight: 5,
        zIndex: 2,
        map,
      }),
    );

    const bounds = new gmaps.LatLngBounds();
    const total = timeline.length;

    // 距離ベースの近接駅ラベル自動間引き（乗車駅・降車駅を最優先）
    const minLat = Math.min(...timeline.map((t) => t.station.lat));
    const maxLat = Math.max(...timeline.map((t) => t.station.lat));
    const minLng = Math.min(...timeline.map((t) => t.station.lng));
    const maxLng = Math.max(...timeline.map((t) => t.station.lng));
    const spanDeg = Math.max(Math.hypot(maxLat - minLat, maxLng - minLng), 0.005);
    const minLabelGapDeg = spanDeg * 0.22;

    const permanentIndices = new Set<number>();
    const placedCoords: { lat: number; lng: number }[] = [];

    timeline.forEach((entry, idx) => {
      if (entry.isOrigin || entry.isDestination) {
        permanentIndices.add(idx);
        placedCoords.push({ lat: entry.station.lat, lng: entry.station.lng });
      }
    });
    timeline.forEach((entry, idx) => {
      if (permanentIndices.has(idx) || !entry.isStop) return;
      if (total <= 4) {
        permanentIndices.add(idx);
        placedCoords.push({ lat: entry.station.lat, lng: entry.station.lng });
        return;
      }
      const tooClose = placedCoords.some(
        (c) => Math.hypot(entry.station.lat - c.lat, entry.station.lng - c.lng) < minLabelGapDeg,
      );
      if (!tooClose) {
        permanentIndices.add(idx);
        placedCoords.push({ lat: entry.station.lat, lng: entry.station.lng });
      }
    });

    timeline.forEach((entry, idx) => {
      const { station, isStop, isOrigin, isDestination, estimatedPassSec } = entry;
      const isEndpoint = isOrigin || isDestination;
      bounds.extend({ lat: station.lat, lng: station.lng });

      const marker = new gmaps.Marker({
        position: { lat: station.lat, lng: station.lng },
        map,
        title: `${station.name}${isStop ? '' : '（通過）'}`,
        zIndex: isEndpoint ? 10 : isStop ? 8 : 5,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: isEndpoint ? 8 : isStop ? 6 : 4,
          fillColor: isOrigin ? '#10b981' : isDestination ? '#f43f5e' : isStop ? '#ffffff' : '#64748b',
          fillOpacity: isStop ? 1 : 0.85,
          strokeColor: isEndpoint ? '#ffffff' : isStop ? lineColor : '#cbd5e1',
          strokeWeight: isEndpoint ? 3 : isStop ? 2.5 : 1.5,
        },
      });

      marker.addListener('click', () => {
        const displaySec = isStop
          ? (isOrigin ? entry.scheduledDepartureSec : entry.scheduledArrivalSec) + delayRef.current
          : estimatedPassSec + delayRef.current;
        const kindLabel = isOrigin ? '乗車駅' : isDestination ? '降車駅' : isStop ? '停車駅' : '通過駅（推定）';
        infoWindowRef.current?.setContent(
          `<div style="color:#0f172a;font-size:12px;line-height:1.4;">
            <div style="font-weight:700;">${station.name}</div>
            <div>${kindLabel} ・ ${formatTimeHM(displaySec)}</div>
          </div>`,
        );
        infoWindowRef.current?.open({ anchor: marker, map });
      });
      markersRef.current.push(marker);

      if (permanentIndices.has(idx)) {
        const labelHtml = `<span class="${
          isStop ? 'rt-station-label' : 'rt-station-label-pass'
        }">${station.name}${isStop ? '' : '（通過）'}</span>`;
        const overlay = createHtmlOverlay(
          gmaps,
          map,
          station.lat,
          station.lng,
          labelHtml,
          idx % 2 === 0 ? 12 : -12,
          -10,
        );
        labelOverlaysRef.current.push(overlay);
      }
    });

    map.fitBounds(bounds, { top: 44, right: 56, bottom: 52, left: 48 });
  }, [timeline, lineColor, loading]);

  // 現在地列車マーカーのリアルタイム更新
  useEffect(() => {
    const gmaps = gmapsRef.current;
    const map = mapRef.current;
    if (!gmaps || !map || loading) return;

    const trainHtml = `
      <div class="rt-train-marker-wrapper" style="transform:translate(-50%,-50%);">
        <span class="rt-train-marker-pulse"></span>
        <span class="rt-train-marker-core" style="background:${lineColor}">
          <span style="width:6px;height:6px;border-radius:9999px;background:#fff;"></span>
        </span>
      </div>
    `;

    if (!trainOverlayRef.current) {
      trainOverlayRef.current = createHtmlOverlay(gmaps, map, liveState.lat, liveState.lng, trainHtml);
    } else {
      trainOverlayRef.current.setPosition(liveState.lat, liveState.lng);
    }

    if (followMode) {
      map.panTo({ lat: liveState.lat, lng: liveState.lng });
    }
  }, [liveState.lat, liveState.lng, lineColor, loading, followMode]);

  const handleFitAll = () => {
    const gmaps = gmapsRef.current;
    const map = mapRef.current;
    if (!gmaps || !map || timeline.length === 0) return;
    setFollowMode(false);
    const bounds = new gmaps.LatLngBounds();
    timeline.forEach((t) => bounds.extend({ lat: t.station.lat, lng: t.station.lng }));
    map.fitBounds(bounds, { top: 44, right: 56, bottom: 52, left: 48 });
  };

  const handleCenterTrain = () => {
    const map = mapRef.current;
    if (!map) return;
    setFollowMode(true);
    map.setCenter({ lat: liveState.lat, lng: liveState.lng });
    map.setZoom(Math.max(map.getZoom() ?? 13, 14));
  };

  return (
    <>
      <div ref={containerRef} className="h-72 w-full sm:h-80 lg:h-[360px]" />

      {loading && (
        <div className="absolute inset-0 z-[350] flex items-center justify-center bg-slate-950/65 text-xs font-semibold text-white backdrop-blur-xs">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-400" />
          Googleマップを読み込み中…
        </div>
      )}

      {/* 右下：追従・全体フィット操作（Googleマップ版） */}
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
