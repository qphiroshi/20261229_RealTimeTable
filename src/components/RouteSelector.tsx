import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Footprints,
  MapPin,
  Search,
  Star,
  Train,
  X,
} from 'lucide-react';
import { STATION_GROUPS, StationGroupOption } from '../data/tokyoNetwork';
import { FavoriteRoute } from '../types/transit';

interface RouteSelectorProps {
  originGroupId: string;
  destinationGroupId: string;
  subwayOnly: boolean;
  walkOffsetMin: number;
  preferredExitId?: string;
  favorites: FavoriteRoute[];
  onChangeOrigin: (groupId: string) => void;
  onChangeDestination: (groupId: string) => void;
  onSwap: () => void;
  onToggleSubwayOnly: () => void;
  onChangeWalkOffset: (min: number) => void;
  onChangePreferredExit: (exitId?: string) => void;
  onSelectFavorite: (fav: FavoriteRoute) => void;
  onToggleFavoriteCurrent: () => void;
}

interface StationSearchInputProps {
  label: string;
  dotColorClass: string;
  selectedGroupId: string;
  onSelect: (groupId: string) => void;
}

const StationSearchInput: React.FC<StationSearchInputProps> = ({
  label,
  dotColorClass,
  selectedGroupId,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(
    () => STATION_GROUPS.find((g) => g.groupId === selectedGroupId),
    [selectedGroupId],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return STATION_GROUPS;
    return STATION_GROUPS.filter((g) => {
      if (g.name.toLowerCase().includes(q)) return true;
      if (g.kana.toLowerCase().includes(q)) return true;
      return g.lines.some((l) => l.shortName.toLowerCase().includes(q) || (l.code?.toLowerCase().includes(q) ?? false));
    });
  }, [query]);

  const handleChoose = (group: StationGroupOption) => {
    onSelect(group.groupId);
    setQuery('');
    setOpen(false);
  };

  return (
    <div className="relative flex-1 min-w-0">
      <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        <span className={`h-2 w-2 rounded-full ${dotColorClass}`} />
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-left transition hover:border-sky-500 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="min-w-0">
          <div className="truncate text-base font-bold text-slate-900 dark:text-white">
            {selected?.name ?? '駅を選択'}
          </div>
          {selected && (
            <div className="mt-0.5 flex flex-wrap gap-1">
              {selected.lines.slice(0, 3).map((l) => (
                <span
                  key={l.lineId}
                  className="inline-flex items-center rounded px-1.5 py-0.2 text-[10px] font-semibold text-white"
                  style={{ backgroundColor: l.color }}
                >
                  {l.shortName}
                </span>
              ))}
              {selected.lines.length > 3 && (
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  +{selected.lines.length - 3}
                </span>
              )}
            </div>
          )}
        </div>
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="駅名・かな・路線名で検索…"
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
            />
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setOpen(false);
              }}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="閉じる"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <ul className="max-h-64 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                該当する駅が見つかりませんでした
              </li>
            ) : (
              filtered.map((g) => (
                <li key={g.groupId}>
                  <button
                    type="button"
                    onClick={() => handleChoose(g)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition hover:bg-sky-500/10 ${
                      g.groupId === selectedGroupId ? 'bg-sky-500/15 font-bold' : ''
                    }`}
                  >
                    <div>
                      <span className="text-slate-900 dark:text-white">{g.name}</span>
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-slate-400">{g.kana}</span>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {g.lines.slice(0, 3).map((l) => (
                        <span
                          key={l.lineId}
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: l.color }}
                          title={l.shortName}
                        />
                      ))}
                    </div>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
};

const KAMAKURA_CHIPS: FavoriteRoute[] = [
  {
    id: 'preset-ochiai-kamakura',
    label: '落合南長崎 → 鎌倉',
    originGroupId: 'ochiai-minami-nagasaki',
    destinationGroupId: 'kamakura',
    preferredExitId: 'kamakura-east',
  },
  {
    id: 'preset-shinjuku-kamakura',
    label: '新宿 → 鎌倉',
    originGroupId: 'shinjuku',
    destinationGroupId: 'kamakura',
    preferredExitId: 'kamakura-east',
  },
  {
    id: 'preset-fujisawa-kamakura',
    label: '藤沢 → 鎌倉(江ノ電)',
    originGroupId: 'fujisawa',
    destinationGroupId: 'kamakura',
    preferredExitId: 'kamakura-west',
  },
];

export const RouteSelector: React.FC<RouteSelectorProps> = ({
  originGroupId,
  destinationGroupId,
  subwayOnly,
  walkOffsetMin,
  preferredExitId,
  favorites,
  onChangeOrigin,
  onChangeDestination,
  onSwap,
  onToggleSubwayOnly,
  onChangeWalkOffset,
  onChangePreferredExit,
  onSelectFavorite,
  onToggleFavoriteCurrent,
}) => {
  const destOption = useMemo(
    () => STATION_GROUPS.find((g) => g.groupId === destinationGroupId),
    [destinationGroupId],
  );

  const isCurrentFavorite = favorites.some(
    (f) => f.originGroupId === originGroupId && f.destinationGroupId === destinationGroupId,
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 sm:p-4">
      {/* クイックお気に入りルート */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          <Star className="h-3.5 w-3.5 text-amber-400" />
          よく使う区間:
        </span>
        {favorites.map((fav) => {
          const active =
            fav.originGroupId === originGroupId && fav.destinationGroupId === destinationGroupId;
          return (
            <button
              key={fav.id}
              type="button"
              onClick={() => onSelectFavorite(fav)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                active
                  ? 'bg-sky-600 text-white shadow-sm shadow-sky-500/30'
                  : 'border border-slate-300 bg-slate-100 text-slate-700 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300'
              }`}
            >
              {fav.label}
            </button>
          );
        })}
      </div>

      {/* 鎌倉・江の島お出かけクイックチップ */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
          <MapPin className="h-3.5 w-3.5" />
          鎌倉・江の島:
        </span>
        {KAMAKURA_CHIPS.map((chip) => {
          const active =
            chip.originGroupId === originGroupId && chip.destinationGroupId === destinationGroupId;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onSelectFavorite(chip)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-500/30'
                  : 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-200'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* 乗車駅 / 反転 / 降車駅 */}
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-end sm:gap-2.5">
        <StationSearchInput
          label="乗車駅"
          dotColorClass="bg-emerald-500"
          selectedGroupId={originGroupId}
          onSelect={onChangeOrigin}
        />

        <div className="flex justify-center sm:pb-1">
          <button
            type="button"
            onClick={onSwap}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 text-slate-700 transition hover:border-sky-500 hover:bg-sky-500/10 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-sky-300"
            title="乗車駅と降車駅を入れ替え（往復反転）"
            aria-label="乗車駅と降車駅を入れ替え"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>
        </div>

        <StationSearchInput
          label="降車駅"
          dotColorClass="bg-rose-500"
          selectedGroupId={destinationGroupId}
          onSelect={onChangeDestination}
        />

        <button
          type="button"
          onClick={onToggleFavoriteCurrent}
          className={`inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold transition sm:mb-1 ${
            isCurrentFavorite
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'
              : 'border-slate-300 bg-slate-100 text-slate-600 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
          title={isCurrentFavorite ? 'お気に入りから外す' : 'この区間をお気に入りに登録'}
        >
          <Star className={`h-3.5 w-3.5 ${isCurrentFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          <span className="sm:hidden md:inline">{isCurrentFavorite ? '登録済' : '保存'}</span>
        </button>
      </div>

      {/* オプションバー */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-3 text-xs dark:border-slate-800">
        {/* 地下鉄のみ / 全路線 */}
        <button
          type="button"
          onClick={onToggleSubwayOnly}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-semibold transition ${
            subwayOnly
              ? 'border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
              : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          <Train className="h-3.5 w-3.5" />
          {subwayOnly ? '地下鉄のみ（メトロ・都営）' : '全路線（JR・西武含む）'}
        </button>

        {/* 駅までの徒歩時間オフセット */}
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800">
          <Footprints className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
          <span className="text-[11px] text-slate-600 dark:text-slate-400">駅まで:</span>
          {[0, 5, 10].map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => onChangeWalkOffset(min)}
              className={`rounded px-1.5 py-0.5 text-[11px] font-bold transition ${
                walkOffsetMin === min
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {min}分
            </button>
          ))}
        </div>

        {/* 最終降車駅の出口選択（将来拡張プレビュー） */}
        {destOption?.exits && destOption.exits.length > 0 && (
          <div className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-rose-500" />
            <label htmlFor="exit-select" className="shrink-0 text-[11px] text-slate-600 dark:text-slate-400">
              降車出口:
            </label>
            <select
              id="exit-select"
              value={preferredExitId ?? destOption.exits[0].id}
              onChange={(e) => onChangePreferredExit(e.target.value)}
              className="max-w-[180px] bg-transparent text-[11px] font-semibold text-slate-800 focus:outline-none dark:text-slate-100"
            >
              {destOption.exits.map((ex) => (
                <option key={ex.id} value={ex.id} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                  {ex.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </section>
  );
};
