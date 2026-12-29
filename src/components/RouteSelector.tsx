import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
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

type PickerTarget = 'origin' | 'destination' | null;

// 主要駅のクイック選択IDリスト
const QUICK_STATION_IDS = [
  'shinjuku',
  'shibuya',
  'ikebukuro',
  'tokyo',
  'meguro',
  'omiya',
  'ochiai-minami-nagasaki',
  'higashi-nagasaki',
  'ginza',
  'yokohama',
  'fujisawa',
  'kamakura',
];

// 検索テキスト正規化（カタカナ→ひらがな、ヶ/ヵ統一、空白・ハイフン除去）
function normalizeSearchText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[ヶケ]/g, 'け')
    .replace(/[ヵカ]/g, 'か')
    .replace(/[\s\-‐−]/g, '');
}

interface StationButtonProps {
  label: string;
  dotColorClass: string;
  selectedGroupId: string;
  onClick: () => void;
}

const StationTriggerButton: React.FC<StationButtonProps> = ({
  label,
  dotColorClass,
  selectedGroupId,
  onClick,
}) => {
  const selected = useMemo(
    () => STATION_GROUPS.find((g) => g.groupId === selectedGroupId),
    [selectedGroupId],
  );

  return (
    <div className="min-w-0 flex-1">
      <label className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 sm:mb-1 sm:gap-1.5 sm:text-[11px]">
        <span className={`h-2 w-2 rounded-full ${dotColorClass}`} />
        {label}
      </label>
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}を選択（現在：${selected?.name ?? '未選択'}）`}
        className="flex w-full items-center justify-between gap-1 rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-left transition hover:border-sky-500 focus:border-sky-500 focus:outline-none active:scale-[0.99] dark:border-slate-700 dark:bg-slate-900 sm:gap-2 sm:px-3 sm:py-2.5"
      >
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            {selected?.name ?? '駅を選択'}
          </div>
          {selected && (
            <>
              {/* モバイルは代表1路線のみ1行表示 */}
              <div className="mt-0.5 flex items-center gap-1 sm:hidden">
                {selected.lines[0] && (
                  <span
                    className="inline-flex max-w-full truncate rounded px-1 py-0.2 text-[9px] font-semibold text-white"
                    style={{ backgroundColor: selected.lines[0].color }}
                  >
                    {selected.lines[0].shortName}
                  </span>
                )}
                {selected.lines.length > 1 && (
                  <span className="shrink-0 text-[9px] text-slate-500 dark:text-slate-400">
                    +{selected.lines.length - 1}
                  </span>
                )}
              </div>
              {/* PCは複数路線バッジを表示 */}
              <div className="mt-0.5 hidden flex-wrap gap-1 sm:flex">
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
            </>
          )}
        </div>
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400 sm:h-4 sm:w-4" />
      </button>
    </div>
  );
};

interface StationPickerModalProps {
  target: 'origin' | 'destination';
  selectedGroupId: string;
  onSelect: (groupId: string) => void;
  onClose: () => void;
}

const StationPickerModal: React.FC<StationPickerModalProps> = ({
  target,
  selectedGroupId,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isOrigin = target === 'origin';
  const titleText = isOrigin ? '乗車駅を選択' : '降車駅を選択';

  // 開いた直後の自動フォーカス・Escape 閉じ・背景スクロールロック
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const quickStations = useMemo(() => {
    const map = new Map(STATION_GROUPS.map((g) => [g.groupId, g]));
    return QUICK_STATION_IDS.map((id) => map.get(id)).filter((g): g is StationGroupOption => Boolean(g));
  }, []);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return STATION_GROUPS;

    const scored: { group: StationGroupOption; score: number }[] = [];
    for (const g of STATION_GROUPS) {
      const nameNorm = normalizeSearchText(g.name);
      const kanaNorm = normalizeSearchText(g.kana);
      if (nameNorm.startsWith(q) || kanaNorm.startsWith(q)) {
        scored.push({ group: g, score: 0 });
      } else if (nameNorm.includes(q) || kanaNorm.includes(q)) {
        scored.push({ group: g, score: 1 });
      } else if (
        g.lines.some(
          (l) =>
            normalizeSearchText(l.shortName).includes(q) ||
            (l.code ? normalizeSearchText(l.code).includes(q) : false),
        )
      ) {
        scored.push({ group: g, score: 2 });
      }
    }

    scored.sort((a, b) => a.score - b.score || a.group.kana.localeCompare(b.group.kana, 'ja'));
    return scored.map((s) => s.group);
  }, [query]);

  const handleChoose = (group: StationGroupOption) => {
    onSelect(group.groupId);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-stretch justify-center bg-slate-950/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={titleText}
    >
      <div
        className="flex h-[100dvh] w-full flex-col overflow-hidden bg-white shadow-2xl dark:bg-slate-900 sm:h-auto sm:max-h-[80vh] sm:max-w-lg sm:rounded-2xl sm:border sm:border-slate-300 dark:sm:border-slate-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* モーダルヘッダー */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${isOrigin ? 'bg-emerald-500' : 'bg-rose-500'}`}
            />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{titleText}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            aria-label="閉じる"
          >
            <X className="h-4 w-4" />
            閉じる
          </button>
        </div>

        {/* 検索入力欄（16pxでiOS自動ズーム防止） */}
        <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center gap-2 rounded-xl border-2 border-sky-500/70 bg-white px-3 py-2.5 focus-within:border-sky-500 dark:bg-slate-900">
            <Search className="h-5 w-5 shrink-0 text-sky-500" />
            <input
              ref={inputRef}
              type="text"
              inputMode="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="駅名・かな・路線名で検索"
              className="w-full min-w-0 bg-transparent text-base text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
                className="shrink-0 rounded-full bg-slate-200 p-1 text-slate-600 transition hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                aria-label="入力をクリア"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 主要駅クイックボタン（横スクロール・1タップ選択） */}
          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[10px] font-bold text-slate-500 dark:text-slate-400">
              主要駅:
            </span>
            {quickStations.map((g) => {
              const active = g.groupId === selectedGroupId;
              return (
                <button
                  key={g.groupId}
                  type="button"
                  onClick={() => handleChoose(g)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {g.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 検索件数表示 */}
        <div className="shrink-0 bg-white px-4 py-1.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
          {query.trim() ? `検索結果：${filtered.length}駅` : `全${filtered.length}駅（入力して絞り込めます）`}
        </div>

        {/* 駅リスト（指でタップしやすい余白＋スムーズスクロール） */}
        <ul className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100 pb-6 dark:divide-slate-800/80">
          {filtered.length === 0 ? (
            <li className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              該当する駅が見つかりませんでした。
              <div className="mt-1 text-xs">ひらがな・カタカナ・駅コード（例：E33）でも検索できます。</div>
            </li>
          ) : (
            filtered.map((g) => {
              const active = g.groupId === selectedGroupId;
              return (
                <li key={g.groupId}>
                  <button
                    type="button"
                    onClick={() => handleChoose(g)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition active:bg-sky-500/20 ${
                      active ? 'bg-sky-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-bold text-slate-900 dark:text-white">
                          {g.name}
                        </span>
                        <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {g.kana}
                        </span>
                        {active && <Check className="h-4 w-4 shrink-0 text-sky-500" />}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {g.lines.slice(0, 4).map((l) => (
                          <span
                            key={l.lineId}
                            className="inline-flex items-center rounded px-1.5 py-0.2 text-[10px] font-semibold text-white"
                            style={{ backgroundColor: l.color }}
                          >
                            {l.shortName}
                          </span>
                        ))}
                        {g.lines.length > 4 && (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            +{g.lines.length - 4}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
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
  const [mobileOptionsOpen, setMobileOptionsOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);

  const destOption = useMemo(
    () => STATION_GROUPS.find((g) => g.groupId === destinationGroupId),
    [destinationGroupId],
  );

  const selectedExit = useMemo(() => {
    if (!destOption?.exits || destOption.exits.length === 0) return undefined;
    return destOption.exits.find((ex) => ex.id === preferredExitId) ?? destOption.exits[0];
  }, [destOption, preferredExitId]);

  const shortExitName = selectedExit ? selectedExit.name.split('（')[0] : undefined;

  const isCurrentFavorite = favorites.some(
    (f) => f.originGroupId === originGroupId && f.destinationGroupId === destinationGroupId,
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 sm:p-4">
      {/* モバイル：お気に入り＋鎌倉チップを1行横スクロールに統合 */}
      <div className="mb-2 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:hidden">
        {favorites.map((fav) => {
          const active =
            fav.originGroupId === originGroupId && fav.destinationGroupId === destinationGroupId;
          return (
            <button
              key={fav.id}
              type="button"
              onClick={() => onSelectFavorite(fav)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                active
                  ? 'bg-sky-600 text-white shadow-sm shadow-sky-500/30'
                  : 'border border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              <Star className={`h-3 w-3 ${active ? 'fill-amber-300 text-amber-300' : 'text-amber-400'}`} />
              {fav.label}
            </button>
          );
        })}
        {KAMAKURA_CHIPS.map((chip) => {
          const active =
            chip.originGroupId === originGroupId && chip.destinationGroupId === destinationGroupId;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onSelectFavorite(chip)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                active
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-500/30'
                  : 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <MapPin className="h-3 w-3" />
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* PC：よく使う区間＋鎌倉・江の島の2段表示（従来維持） */}
      <div className="mb-2 hidden flex-wrap items-center gap-1.5 sm:flex">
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

      <div className="mb-3 hidden flex-wrap items-center gap-1.5 sm:flex">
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

      {/* 乗車駅 / 反転 / 降車駅（モバイルも1行横並び） */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-1.5 sm:flex sm:items-end sm:gap-2.5">
        <StationTriggerButton
          label="乗車駅"
          dotColorClass="bg-emerald-500"
          selectedGroupId={originGroupId}
          onClick={() => setPickerTarget('origin')}
        />

        <div className="pb-1.5 sm:pb-1">
          <button
            type="button"
            onClick={onSwap}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 text-slate-700 transition hover:border-sky-500 hover:bg-sky-500/10 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-sky-300 sm:h-10 sm:w-10"
            title="乗車駅と降車駅を入れ替え（往復反転）"
            aria-label="乗車駅と降車駅を入れ替え"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </button>
        </div>

        <StationTriggerButton
          label="降車駅"
          dotColorClass="bg-rose-500"
          selectedGroupId={destinationGroupId}
          onClick={() => setPickerTarget('destination')}
        />

        <button
          type="button"
          onClick={onToggleFavoriteCurrent}
          className={`hidden h-10 shrink-0 items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold transition sm:mb-1 sm:inline-flex ${
            isCurrentFavorite
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'
              : 'border-slate-300 bg-slate-100 text-slate-600 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
          title={isCurrentFavorite ? 'お気に入りから外す' : 'この区間をお気に入りに登録'}
        >
          <Star className={`h-3.5 w-3.5 ${isCurrentFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          <span className="md:inline">{isCurrentFavorite ? '登録済' : '保存'}</span>
        </button>
      </div>

      {/* モバイル専用：1行条件サマリー＋開閉トグル＆お気に入り保存 */}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2 text-[11px] dark:border-slate-800 sm:hidden">
        <button
          type="button"
          onClick={() => setMobileOptionsOpen((v) => !v)}
          className="inline-flex min-w-0 flex-1 items-center justify-between gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <span className="truncate">
            {subwayOnly ? '地下鉄のみ' : '全路線'}・徒歩{walkOffsetMin}分
            {shortExitName ? `・${shortExitName}` : ''}
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 text-sky-600 dark:text-sky-400">
            条件
            {mobileOptionsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleFavoriteCurrent}
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold ${
            isCurrentFavorite
              ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'
              : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
          title={isCurrentFavorite ? 'お気に入りから外す' : 'この区間をお気に入りに登録'}
        >
          <Star className={`h-3 w-3 ${isCurrentFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          <span>{isCurrentFavorite ? '済' : '保存'}</span>
        </button>
      </div>

      {/* オプションバー（モバイルは展開時のみ表示・PCは常時表示） */}
      <div
        className={`mt-2 flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5 text-xs dark:border-slate-800 sm:mt-3 sm:flex sm:pt-3 ${
          mobileOptionsOpen ? 'flex' : 'hidden sm:flex'
        }`}
      >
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

      {/* 専用駅検索モーダル（モバイルはフルスクリーン上詰めでキーボード干渉なし） */}
      {pickerTarget && (
        <StationPickerModal
          target={pickerTarget}
          selectedGroupId={pickerTarget === 'origin' ? originGroupId : destinationGroupId}
          onSelect={(gid) => {
            if (pickerTarget === 'origin') onChangeOrigin(gid);
            else onChangeDestination(gid);
          }}
          onClose={() => setPickerTarget(null)}
        />
      )}
    </section>
  );
};
