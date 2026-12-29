import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { AlertTriangle, Clock, Info } from 'lucide-react';
import { CandidateList } from './components/CandidateList';
import { CarGuidanceEditorModal } from './components/CarGuidanceEditorModal';
import { HeaderBar } from './components/HeaderBar';
import { LiveTrainDetail } from './components/LiveTrainDetail';
import { RouteSelector } from './components/RouteSelector';
import { SettingsModal } from './components/SettingsModal';
import { getTimeSlot, resolveCarGuidance } from './data/carGuidanceData';
import { LINE_BY_ID, STATION_GROUPS } from './data/tokyoNetwork';
import { detectLikelyBoarding } from './engine/liveTracker';
import { findRealtimeJourneys, replaceLegTripInCandidate } from './engine/routePlanner';
import {
  fetchOdptServiceAlerts,
  fetchOdptTrainPositions,
} from './services/odptClient';
import {
  getRealTimetableMeta,
  loadToeiGtfsTimetable,
  matchToeiFeed,
  setLivePositions,
  subscribeRealTimetable,
} from './services/realTimetableStore';
import {
  loadCrowdLogs,
  loadCustomGuidances,
  loadFavorites,
  loadSettings,
  saveCrowdLogs,
  saveCustomGuidances,
  saveFavorites,
  saveSettings,
} from './services/storage';
import {
  AppSettings,
  CarGuidance,
  CrowdLevel,
  FavoriteRoute,
  GpsCoordinate,
  JourneyCandidate,
  LegTrainOption,
  OdptServiceAlert,
  RealtimeTrainPosition,
  UserCrowdLog,
} from './types/transit';
import { useMetro, metroDateTime } from './services/useMetro';
import { formatTimeHMS, normalizeSecOfDay, serviceClock } from './utils/time';

export const App: React.FC = () => {
  // ユーザー設定・お気に入り・カスタム車両ガイド・混雑ログ
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [favorites, setFavorites] = useState<FavoriteRoute[]>(() => loadFavorites());
  const [customGuidances, setCustomGuidances] = useState<Record<string, CarGuidance>>(() =>
    loadCustomGuidances(),
  );
  const [crowdLogs, setCrowdLogs] = useState<UserCrowdLog[]>(() => loadCrowdLogs());

  // ルート検索条件（初期値はユーザー指定の「落合南長崎 → 目黒」）
  const [originGroupId, setOriginGroupId] = useState('ochiai-minami-nagasaki');
  const [destinationGroupId, setDestinationGroupId] = useState('meguro');
  const [preferredExitId, setPreferredExitId] = useState<string | undefined>('meguro-central');
  const [subwayOnly, setSubwayOnly] = useState(false);
  const [alternateDay, setAlternateDay] = useState<string | null>(null);

  // 時刻管理（実時刻モード / テスト用シミュレーションモード）
  const [now, setNow] = useState(Date.now);
  const clock = serviceClock(new Date(now));
  const manualDay = alternateDay === clock.key;
  const serviceType = manualDay
    ? (clock.serviceType === 'weekday' ? 'holiday' : 'weekday')
    : clock.serviceType;
  const [isSimulating, setIsSimulating] = useState(false);
  const [simSec, setSimSec] = useState<number>(() => 8 * 3600 + 5 * 60);
  const [simSpeed, setSimSpeed] = useState(1);

  // 乗車中状態 & モーダル状態
  const [boardedCandidate, setBoardedCandidate] = useState<JourneyCandidate | null>(null);
  const [dismissedLikelyId, setDismissedLikelyId] = useState<string | null>(null);
  const [editingGuidance, setEditingGuidance] = useState<CarGuidance | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // GPS & ODPT リアルタイム連携 & 公式ダイヤ読込状態
  const [gpsActive, setGpsActive] = useState(false);
  const [gpsCoord, setGpsCoord] = useState<GpsCoordinate | null>(null);
  const [positions, setPositions] = useState<RealtimeTrainPosition[]>([]);
  const [toeiAlerts, setToeiAlerts] = useState<OdptServiceAlert[]>([]);
  const [timetableMeta, setTimetableMeta] = useState(() => getRealTimetableMeta());

  const currentSec = isSimulating ? simSec : clock.seconds;
  const liveEnabled = !isSimulating && !manualDay;
  const validPositions = useMemo(() => positions.filter(p =>
    serviceClock(new Date(p.updatedAt)).key === clock.key), [positions, clock.key]);
  const odptPositions = useMemo(() => {
    if (!liveEnabled) return [];
    if (validPositions.every(p => (p.expiresAt ?? 0) > now)) return validPositions;
    return validPositions.filter(p => (p.expiresAt ?? 0) > now);
  }, [validPositions, liveEnabled, now]);

  // 検索用の発着時刻と詳細表示の位置を同じ配信スナップショットに揃える。
  useLayoutEffect(() => { setLivePositions(odptPositions); }, [odptPositions]);
  const metro = useMetro(settings, serviceType, clock.key, liveEnabled, now);

  // 都営地下鉄4路線 公式GTFSダイヤをアプリ起動時に読込
  useEffect(() => {
    const unsub = subscribeRealTimetable(() => {
      setTimetableMeta(getRealTimetableMeta());
    });
    loadToeiGtfsTimetable();
    return unsub;
  }, []);

  // テーマクラスを <html> へ反映
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // 1秒ごとの時計更新
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (isSimulating) {
        if (simSpeed > 0) {
          setSimSec((prev) => normalizeSecOfDay(prev + simSpeed));
        }
      } else {
        setNow(Date.now());
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSimulating, simSpeed]);

  // 表示中のみ30秒ごとに取得。再表示直後にも更新し、失敗時はダイヤ推定へ戻す。
  useEffect(() => {
    if (!liveEnabled) {
      setPositions([]);
      setToeiAlerts([]);
      return;
    }
    let sequence = 0;
    const poll = () => {
      if (document.hidden) return;
      const id = ++sequence;
      setNow(Date.now());
      if (timetableMeta.gtfsLoaded) {
        fetchOdptTrainPositions().then(rows => {
          if (sequence === id) setPositions(matchToeiFeed(rows, serviceType, Date.now()));
        });
      }
      fetchOdptServiceAlerts('Toei').then(rows => {
        if (sequence === id) setToeiAlerts(rows);
      });
    };
    const timer = window.setTimeout(poll, 0);
    const interval = window.setInterval(poll, 30000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      sequence++;
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [liveEnabled, clock.key, serviceType, timetableMeta.gtfsLoaded]);

  // GPS 監視（ユーザーが「GPS連動ON」にしたときだけ取得）
  useEffect(() => {
    if (!gpsActive || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsCoord({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          speed: pos.coords.speed,
          timestamp: pos.timestamp,
        });
      },
      (err) => {
        console.warn('GPS 取得エラー（ダイヤ連動推定を使用します）:', err.message);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [gpsActive]);

  // 降車駅の既定出口を更新
  const syncDefaultExit = useCallback((groupId: string, overrideExitId?: string) => {
    if (overrideExitId) {
      setPreferredExitId(overrideExitId);
      return;
    }
    const group = STATION_GROUPS.find((g) => g.groupId === groupId);
    setPreferredExitId(group?.exits?.[0]?.id);
  }, []);

  // 現在の時刻（秒単位）に合わせて列車候補を自動再計算（毎分切り替わり＋発車済み即繰り上げ）
  const candidates = useMemo(
    () =>
      findRealtimeJourneys({
        originGroupId,
        destinationGroupId,
        currentTimeSec: currentSec,
        serviceType,
        walkOffsetMin: settings.walkOffsetMin,
        subwayOnly,
        maxCandidates: 4,
        preferredExitId,
        customGuidances,
        crowdLogs,
      }),
    [
      originGroupId,
      destinationGroupId,
      currentSec,
      serviceType,
      settings.walkOffsetMin,
      subwayOnly,
      preferredExitId,
      customGuidances,
      crowdLogs,
      timetableMeta.version,
    ],
  );

  // 半自動乗車検知用：直前90秒以内に発車した候補を検出
  const likelyBoarded = useMemo(() => {
    if (!settings.autoDetectBoarding || boardedCandidate) return null;
    const recent = findRealtimeJourneys({
      originGroupId,
      destinationGroupId,
      currentTimeSec: currentSec - 90,
      includeDeparted: true,
      serviceType,
      walkOffsetMin: 0,
      subwayOnly,
      maxCandidates: 3,
      preferredExitId,
      customGuidances,
      crowdLogs,
    });
    const hit = detectLikelyBoarding(recent, currentSec);
    if (!hit || hit.id === dismissedLikelyId) return null;
    return hit;
  }, [
    settings.autoDetectBoarding,
    boardedCandidate,
    originGroupId,
    destinationGroupId,
    currentSec,
    serviceType,
    subwayOnly,
    preferredExitId,
    customGuidances,
    crowdLogs,
    dismissedLikelyId,
    timetableMeta.version,
  ]);

  // 遅延・運行支障のあるODPT運行情報のみ抽出
  const activeAlerts = liveEnabled
    ? [...toeiAlerts, ...metro.alerts].filter(a => (a.expiresAt ?? 0) > now) : [];

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleSelectFavorite = (fav: FavoriteRoute) => {
    setOriginGroupId(fav.originGroupId);
    setDestinationGroupId(fav.destinationGroupId);
    syncDefaultExit(fav.destinationGroupId, fav.preferredExitId);
    setBoardedCandidate(null);
    setDismissedLikelyId(null);
  };

  const handleToggleFavoriteCurrent = () => {
    const exists = favorites.find(
      (f) => f.originGroupId === originGroupId && f.destinationGroupId === destinationGroupId,
    );
    let next: FavoriteRoute[];
    if (exists) {
      next = favorites.filter((f) => f.id !== exists.id);
    } else {
      const originName = STATION_GROUPS.find((g) => g.groupId === originGroupId)?.name ?? originGroupId;
      const destName = STATION_GROUPS.find((g) => g.groupId === destinationGroupId)?.name ?? destinationGroupId;
      next = [
        ...favorites,
        {
          id: `fav-${Date.now()}`,
          label: `${originName} → ${destName}`,
          originGroupId,
          destinationGroupId,
          preferredExitId,
        },
      ];
    }
    setFavorites(next);
    saveFavorites(next);
  };

  const handleSwap = () => {
    const nextOrigin = destinationGroupId;
    const nextDest = originGroupId;
    setOriginGroupId(nextOrigin);
    setDestinationGroupId(nextDest);
    syncDefaultExit(nextDest);
    setBoardedCandidate(null);
  };

  // 乗車中の詳細画面でガイド・混雑ログ更新を即座に反映させるヘルパー
  const refreshBoardedCandidateMeta = (
    cand: JourneyCandidate,
    nextCustomGuidances: Record<string, CarGuidance>,
    nextCrowdLogs: UserCrowdLog[],
  ): JourneyCandidate => {
    const hour = Math.floor(currentSec / 3600) % 24;
    const slot = getTimeSlot(hour);

    const refreshOne = (target: JourneyCandidate): JourneyCandidate => ({
      ...target,
      legs: target.legs.map((leg) => {
        if (leg.kind !== 'rail') return leg;
        const base = resolveCarGuidance({
          boardStationId: leg.boardStation.id,
          alightStationId: leg.alightStation.id,
          lineId: leg.line.id,
          direction: leg.trip.direction,
          carCount: leg.trip.carCount,
          transferToLineId: leg.transferToLineId,
          preferredExitId: leg.transferToLineId ? undefined : preferredExitId,
          customGuidances: nextCustomGuidances,
        });
        const relevantLogs = nextCrowdLogs.filter(
          (l) => l.lineId === base.lineId && l.direction === base.direction && Math.abs(l.hour - hour) <= 1,
        );
        let merged = base;
        if (relevantLogs.length > 0) {
          const updatedSlot = [...base.crowdByTimeSlot[slot]];
          const latestByCar = new Map<number, CrowdLevel>();
          for (const log of [...relevantLogs].sort((a, b) => a.createdAt - b.createdAt)) {
            latestByCar.set(log.carNumber, log.level);
          }
          for (const [car, level] of latestByCar.entries()) {
            if (car >= 1 && car <= updatedSlot.length) {
              updatedSlot[car - 1] = level;
            }
          }
          merged = {
            ...base,
            crowdByTimeSlot: {
              ...base.crowdByTimeSlot,
              [slot]: updatedSlot,
            },
          };
        }
        return { ...leg, carGuidance: merged };
      }),
    });

    const refreshed = refreshOne(cand);
    return {
      ...refreshed,
      alternatives: (cand.alternatives ?? []).map((alt) => ({
        ...refreshOne(alt),
        alternatives: [],
      })),
    };
  };

  const handleSaveGuidance = (updated: CarGuidance) => {
    const next = { ...customGuidances, [updated.id]: updated };
    setCustomGuidances(next);
    saveCustomGuidances(next);
    setBoardedCandidate((prev) => (prev ? refreshBoardedCandidateMeta(prev, next, crowdLogs) : null));
    setEditingGuidance(null);
  };

  const handleSelectBoarding = (cand: JourneyCandidate) => {
    setBoardedCandidate(cand);
    window.scrollTo({ top: 0 });
  };

  const handleLogCrowd = (
    lineId: string,
    direction: 'outbound' | 'inbound',
    carNumber: number,
    level: CrowdLevel,
  ) => {
    const entry: UserCrowdLog = {
      id: `${Date.now()}-${carNumber}`,
      lineId,
      direction,
      carNumber,
      hour: Math.floor(currentSec / 3600) % 24,
      level,
      createdAt: Date.now(),
    };
    const next = [...crowdLogs, entry];
    setCrowdLogs(next);
    saveCrowdLogs(next);
    setBoardedCandidate((prev) => (prev ? refreshBoardedCandidateMeta(prev, customGuidances, next) : null));
  };

  const handleSwitchBoardedAlternative = (alt: JourneyCandidate) => {
    setBoardedCandidate((prev) => {
      if (!prev) return alt;
      return { ...alt, alternatives: prev.alternatives };
    });
  };

  const handleSelectBoardedLegTrip = (railLegIndex: number, option: LegTrainOption) => {
    setBoardedCandidate((prev) => {
      if (!prev) return null;
      return replaceLegTripInCandidate({
        candidate: prev,
        railLegIndex,
        newTrip: option.trip,
        newBoardStopIndex: option.boardStopIndex,
        newAlightStopIndex: option.alightStopIndex,
        serviceType,
        currentTimeSec: currentSec,
        preferredExitId,
        customGuidances,
        crowdLogs,
      });
    });
  };

  const handleToggleAlightAlert = () => {
    const nextVal = !settings.alightAlertEnabled;
    if (nextVal && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    handleSaveSettings({ ...settings, alightAlertEnabled: nextVal });
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <HeaderBar
        currentSec={currentSec}
        isSimulating={isSimulating}
        simSpeed={simSpeed}
        serviceType={serviceType}
        hasOdptLive={odptPositions.length > 0}
        manualDay={manualDay}
        gtfsLoaded={timetableMeta.gtfsLoaded}
        theme={settings.theme}
        onToggleServiceType={() => setAlternateDay(manualDay ? null : clock.key)}
        onStartSimAtSec={(sec) => {
          setSimSec(sec);
          setIsSimulating(true);
        }}
        onSetSimSpeed={setSimSpeed}
        onResetToRealTime={() => {
          setIsSimulating(false);
          setSimSpeed(1);
          setNow(Date.now());
        }}
        onToggleTheme={() =>
          handleSaveSettings({ ...settings, theme: settings.theme === 'dark' ? 'light' : 'dark' })
        }
        onOpenSettings={() => setSettingsOpen(true)}
        onBackToHome={() => setBoardedCandidate(null)}
      />

      <main className="mx-auto max-w-6xl space-y-2.5 px-2.5 py-2.5 sm:space-y-4 sm:px-5 sm:py-5">
        {manualDay && (
          <button type="button" onClick={() => setAlternateDay(null)}
            className="w-full rounded-lg bg-amber-100 p-2 text-xs font-bold text-amber-900">
            ダイヤを手動選択中・列車位置の取得を停止中　自動に戻す
          </button>
        )}
        {metro.configured && (
          <button type="button" className="flex w-full items-center justify-between gap-2 px-1 text-left text-[11px] font-bold"
            onClick={() => setSettingsOpen(true)} aria-label="東京メトロの取得状況と設定">
            <span className={metro.status?.issue ? 'text-amber-700 dark:text-amber-300' : 'text-sky-700 dark:text-sky-300'}>
              東京メトロ　{!metro.status ? '公式ダイヤ取得中…' : metro.count
                ? '公式ダイヤ ' + metro.count + '/9路線' : '取得できず・目安ダイヤ'}
            </span>
            <span className="shrink-0 text-slate-500 dark:text-slate-400">
              {metro.status?.issue || metro.operation?.issue ? '取得状況を確認 ›' : '路線別に確認 ›'}
            </span>
          </button>
        )}
        {/* ODPT運行支障アラート（存在する場合のみ表示） */}
        {activeAlerts.length > 0 && (
          <div className="space-y-1.5 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs">
            {activeAlerts.map((alert) => (
              <div key={alert.lineId + alert.updatedAt + alert.status} className="flex items-start gap-2 text-rose-700 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <span className="font-bold">[{LINE_BY_ID[alert.lineId].shortName}・{alert.status}] </span> {alert.text}
                  <span className="ml-1 whitespace-nowrap text-[10px]">{metroDateTime(Date.parse(alert.updatedAt))}更新</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {boardedCandidate ? (
          <LiveTrainDetail
            candidate={boardedCandidate}
            currentSec={currentSec}
            isSimulating={isSimulating}
            serviceType={serviceType}
            gpsCoord={gpsCoord}
            gpsActive={gpsActive}
            odptPositions={odptPositions}
            alightAlertEnabled={settings.alightAlertEnabled}
            googleMapsApiKey={settings.googleMapsApiKey}
            mapProvider={settings.mapProvider}
            onChangeMapProvider={(provider) =>
              handleSaveSettings({ ...settings, mapProvider: provider })
            }
            onOpenSettings={() => setSettingsOpen(true)}
            onToggleGps={() => setGpsActive((v) => !v)}
            onToggleAlightAlert={handleToggleAlightAlert}
            onBack={() => setBoardedCandidate(null)}
            onSwitchAlternative={handleSwitchBoardedAlternative}
            onSelectLegTrip={handleSelectBoardedLegTrip}
            onEditGuidance={(g) => setEditingGuidance(g)}
            onLogCrowd={handleLogCrowd}
          />
        ) : (
          <>
            {/* 候補一覧画面の中央上部 現在時刻表示 */}
            <div className="flex justify-center">
              <div
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 sm:gap-2 sm:px-4 sm:py-1.5 ${
                  isSimulating
                    ? 'border-amber-500/50 bg-amber-500/10'
                    : 'border-sky-500/40 bg-sky-500/10'
                }`}
              >
                <Clock
                  className={`h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 ${
                    isSimulating
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-sky-600 dark:text-sky-400'
                  }`}
                />
                <span
                  className={`text-[10px] font-bold sm:text-[11px] ${
                    isSimulating
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-sky-700 dark:text-sky-300'
                  }`}
                >
                  現在時刻
                </span>
                <span className="font-mono text-lg font-extrabold tabular-nums tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                  {formatTimeHMS(currentSec)}
                </span>
                {isSimulating && (
                  <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                    仮想
                  </span>
                )}
              </div>
            </div>

            <RouteSelector
              originGroupId={originGroupId}
              destinationGroupId={destinationGroupId}
              subwayOnly={subwayOnly}
              walkOffsetMin={settings.walkOffsetMin}
              preferredExitId={preferredExitId}
              favorites={favorites}
              onChangeOrigin={(gid) => {
                setOriginGroupId(gid);
                setDismissedLikelyId(null);
              }}
              onChangeDestination={(gid) => {
                setDestinationGroupId(gid);
                syncDefaultExit(gid);
                setDismissedLikelyId(null);
              }}
              onSwap={handleSwap}
              onToggleSubwayOnly={() => setSubwayOnly((v) => !v)}
              onChangeWalkOffset={(min) => handleSaveSettings({ ...settings, walkOffsetMin: min })}
              onChangePreferredExit={setPreferredExitId}
              onSelectFavorite={handleSelectFavorite}
              onToggleFavoriteCurrent={handleToggleFavoriteCurrent}
            />

            <CandidateList
              candidates={candidates}
              currentSec={currentSec}
              walkOffsetMin={settings.walkOffsetMin}
              likelyBoarded={likelyBoarded}
              onSelectBoarding={handleSelectBoarding}
              onDismissLikely={() => likelyBoarded && setDismissedLikelyId(likelyBoarded.id)}
              onEditGuidance={(g) => setEditingGuidance(g)}
            />

            {/* データソース注記 */}
            <footer className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-white/70 p-3 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/50 dark:text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
              <div>
                {timetableMeta.gtfsLoaded
                  ? `都営地下鉄4路線（大江戸・三田・浅草・新宿）は東京都交通局公式 GTFS ダイヤ（版 ${timetableMeta.gtfsFeedVersion ?? ''}・出典：東京都交通局・公共交通オープンデータ協議会 CC BY 4.0）を使用中です。`
                  : '都営地下鉄 GTFS データを読み込み中／未取得のため目安ダイヤを使用しています。'}
                <p>都営の列車位置・遅延は東京都交通局の
                  <a className="underline" href="https://ckan.odpt.org/dataset/r_train_location-toei">ODPT公開データ</a>
                  （<a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>）を加工。
                  照合できない便はダイヤから推定します。</p>
                東京メトロの未取得路線・JR・西武・小田急・江ノ電は目安ダイヤです。
                {metro.count > 0 && metro.status && (
                  <p>東京メトロの時刻表は{metroDateTime(metro.status.fetchedAt)}取得。列車位置はダイヤから推定します。</p>
                )}
              </div>
            </footer>
          </>
        )}
      </main>

      {/* 号車・ドア編集モーダル */}
      {editingGuidance && (
        <CarGuidanceEditorModal
          guidance={editingGuidance}
          onSave={handleSaveGuidance}
          onClose={() => setEditingGuidance(null)}
        />
      )}

      {/* 設定モーダル */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          metro={metro}
          onSaveSettings={handleSaveSettings}
          onDataImported={() => {
            setFavorites(loadFavorites());
            setCustomGuidances(loadCustomGuidances());
            setCrowdLogs(loadCrowdLogs());
            setSettings(loadSettings());
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
};

export default App;
