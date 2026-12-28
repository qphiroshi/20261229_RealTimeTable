import React, { useState } from 'react';
import { Save, X } from 'lucide-react';
import { CarGuidance } from '../types/transit';

interface CarGuidanceEditorModalProps {
  guidance: CarGuidance;
  onSave: (updated: CarGuidance) => void;
  onClose: () => void;
}

export const CarGuidanceEditorModal: React.FC<CarGuidanceEditorModalProps> = ({
  guidance,
  onSave,
  onClose,
}) => {
  const best = guidance.recommendations[0] ?? {
    carNumber: 1,
    doorNumber: 1,
    facilities: ['escalator'],
    label: 'エスカレーター至近',
    priority: 'best' as const,
  };

  const [carNumber, setCarNumber] = useState(best.carNumber);
  const [doorNumber, setDoorNumber] = useState<string>(best.doorNumber ? String(best.doorNumber) : '');
  const [hasEs, setHasEs] = useState(best.facilities.includes('escalator'));
  const [hasEv, setHasEv] = useState(best.facilities.includes('elevator'));
  const [note, setNote] = useState(guidance.note);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const facilities: ('escalator' | 'elevator' | 'stairs')[] = [];
    if (hasEs) facilities.push('escalator');
    if (hasEv) facilities.push('elevator');
    if (facilities.length === 0) facilities.push('stairs');

    const updated: CarGuidance = {
      ...guidance,
      isUserCustom: true,
      note: note.trim(),
      recommendations: [
        {
          carNumber,
          doorNumber: doorNumber ? Number(doorNumber) : undefined,
          facilities,
          label: hasEs ? 'ES至近（自分メモ）' : hasEv ? 'EV至近（自分メモ）' : 'おすすめ位置',
          priority: 'best',
        },
        ...guidance.recommendations.slice(1).filter((r) => r.carNumber !== carNumber),
      ],
    };
    onSave(updated);
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            乗車位置（号車・ドア）を編集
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

        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{guidance.targetLabel}</p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                おすすめ号車
              </label>
              <select
                value={carNumber}
                onChange={(e) => setCarNumber(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {Array.from({ length: guidance.carCount }, (_, i) => i + 1).map((c) => (
                  <option key={c} value={c}>
                    {c}号車
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                ドア番号（任意）
              </label>
              <select
                value={doorNumber}
                onChange={(e) => setDoorNumber(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">指定なし</option>
                {[1, 2, 3, 4].map((d) => (
                  <option key={d} value={String(d)}>
                    {d}番ドア
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={hasEs}
                onChange={(e) => setHasEs(e.target.checked)}
                className="h-4 w-4 rounded accent-amber-500"
              />
              エスカレーター至近
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={hasEv}
                onChange={(e) => setHasEv(e.target.checked)}
                className="h-4 w-4 rounded accent-sky-500"
              />
              エレベーター至近
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              自分のメモ（改札・階段の向きなど）
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例：降りて右の上りエスカレーターを使うと最短"
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              キャンセル
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500"
            >
              <Save className="h-3.5 w-3.5" />
              ブラウザに保存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
