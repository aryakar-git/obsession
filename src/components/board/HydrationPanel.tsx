import { useState, type FormEvent } from 'react';
import { Check, Plus, Undo2 } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import { BOARD_GLASS_PRESETS_ML } from '../../lib/constants';
import { useFeedback } from '../../context/FeedbackContext';
import { HydrationRing } from './HydrationRing';
import type { BoardDay } from '../../types';

interface HydrationPanelProps {
  date: string;
  board: BoardDay;
  onRefresh: () => void;
}

function parseTarget(value: string, label: string, min: number, max: number): number {
  const trimmed = value.trim();
  const n = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || !Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return n;
}

function formatMl(ml: number): string {
  return `${ml.toLocaleString('en-US')} ml`;
}

export function HydrationPanel({ date, board, onRefresh }: HydrationPanelProps) {
  const { toast } = useFeedback();
  const { hydration } = board;
  const [busy, setBusy] = useState<'add' | 'undo' | null>(null);
  const [targetStr, setTargetStr] = useState(String(hydration.target));
  const [glassStr, setGlassStr] = useState(String(hydration.glassSizeMl));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const remaining = hydration.target - hydration.glasses;
  const filledDots = Math.min(hydration.glasses, hydration.target);
  const extra = Math.max(0, hydration.glasses - hydration.target);

  const changeGlasses = async (delta: 1 | -1) => {
    if (busy) return;
    if (delta === -1 && hydration.glasses <= 0) return;
    setBusy(delta === 1 ? 'add' : 'undo');
    try {
      const result = await api.addGlass(date, delta);
      if (delta === 1) {
        if (result.glasses === hydration.target) {
          toast(`Daily hydration goal met — ${result.glasses} of ${hydration.target} glasses.`, 'success');
        } else {
          toast(`Glass logged: ${result.glasses} of ${hydration.target} glasses today.`, 'success');
        }
      } else {
        toast(`Last glass undone: ${result.glasses} of ${hydration.target} glasses today.`, 'info');
      }
      onRefresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    let hydrationTarget: number;
    let glassSizeMl: number;
    try {
      hydrationTarget = parseTarget(targetStr, 'Daily target', 1, 30);
      glassSizeMl = parseTarget(glassStr, 'Glass size', 50, 2000);
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.updateBoardSettings({ hydrationTarget, glassSizeMl });
      toast('Hydration targets saved.', 'success');
      onRefresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="hydration-hero" aria-label="Today's hydration">
        <HydrationRing
          glasses={hydration.glasses}
          target={hydration.target}
          percent={hydration.percent}
          met={hydration.met}
          size={184}
        />
        <div className="min-w-0 flex-1">
          <p className="font-display text-2xl font-bold leading-tight text-gold-300">
            {hydration.glasses} of {hydration.target} glasses
          </p>
          <p className="mt-1 text-sm text-cream-200">
            {formatMl(hydration.totalMl)} of {formatMl(hydration.targetMl)} · {hydration.glassSizeMl} ml per glass
          </p>
          <p className="mt-3">
            {hydration.met ? (
              <span className="pill pill-gold">
                <Check size={13} strokeWidth={3} aria-hidden="true" />
                {extra > 0 ? `Goal met · ${extra} extra` : 'Daily goal met'}
              </span>
            ) : (
              <span className="pill pill-ink">
                {remaining} {remaining === 1 ? 'glass' : 'glasses'} to go
              </span>
            )}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-gold btn-lg"
              onClick={() => void changeGlasses(1)}
              disabled={busy !== null}
            >
              <Plus size={18} aria-hidden="true" />
              {busy === 'add' ? 'Adding…' : `Add a glass (${hydration.glassSizeMl} ml)`}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-lg"
              onClick={() => void changeGlasses(-1)}
              disabled={busy !== null || hydration.glasses <= 0}
              aria-label="Undo last glass"
            >
              <Undo2 size={17} aria-hidden="true" />
              Undo
            </button>
          </div>

          <ul className="hydration-dots mt-4" aria-hidden="true">
            {Array.from({ length: hydration.target }, (_, index) => (
              <li key={index} className="hydration-dot" data-filled={index < filledDots} />
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-cream-300">
            {hydration.glasses === 0
              ? 'No glasses logged yet today.'
              : extra > 0
                ? `${hydration.target} of ${hydration.target} glasses filled, plus ${extra} extra.`
                : `${filledDots} of ${hydration.target} glasses filled.`}
          </p>
        </div>
      </section>

      <form className="board-form" onSubmit={(event) => void handleSave(event)} noValidate>
        <h3 className="font-display text-base font-semibold text-gold-200">Daily targets</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field">
            <label className="field-label" htmlFor="hydration-target">
              Glasses per day
            </label>
            <input
              id="hydration-target"
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              max={30}
              step={1}
              value={targetStr}
              onChange={(event) => {
                setTargetStr(event.target.value);
                if (error) setError(null);
              }}
            />
            <span className="field-hint">1 to 30 glasses. The ring and goal use this number.</span>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="hydration-glass">
              Glass size (ml)
            </label>
            <input
              id="hydration-glass"
              className="input"
              type="number"
              inputMode="numeric"
              min={50}
              max={2000}
              step={10}
              value={glassStr}
              onChange={(event) => {
                setGlassStr(event.target.value);
                if (error) setError(null);
              }}
            />
            <span className="field-hint">50 to 2000 ml. Used to show millilitres on the board and in notes.</span>
            <div className="mt-1 flex flex-wrap gap-1.5" aria-label="Glass size presets">
              {BOARD_GLASS_PRESETS_ML.map((ml) => (
                <button
                  key={ml}
                  type="button"
                  className="chip-btn"
                  data-active={Number(glassStr) === ml}
                  aria-pressed={Number(glassStr) === ml}
                  onClick={() => {
                    setGlassStr(String(ml));
                    if (error) setError(null);
                  }}
                >
                  {ml} ml
                </button>
              ))}
            </div>
          </div>
        </div>

        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-gold" disabled={saving}>
            <Check size={16} aria-hidden="true" />
            {saving ? 'Saving…' : 'Save targets'}
          </button>
          <p className="text-xs text-cream-300">Saved for every day; your logged glasses stay as they are.</p>
        </div>
      </form>

      <p className="text-xs leading-relaxed text-cream-300">
        Each glass is one tap on the board or here. Undo removes the most recent glass, down to zero. Hydration is tracked
        separately for each date.
      </p>
    </div>
  );
}
