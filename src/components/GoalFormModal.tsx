import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CalendarRange, Check, LoaderCircle, RotateCcw, Trophy, Upload } from 'lucide-react';
import { Modal } from './Modal';
import { Select } from './Select';
import { GoalImage } from './GoalImage';
import { api, errorMessage } from '../lib/api';
import { GOAL_ART, GOAL_ART_MAP, CATEGORIES, CATEGORY_MAP } from '../lib/constants';
import { formatMediumDate, lastDayOfMonth, monthName } from '../lib/dates';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import type { Category, GoalType, GoalWithProgress } from '../types';

export interface GoalFormDefaults {
  type?: GoalType;
  year?: number;
  month?: number;
  parentId?: number | null;
}

interface GoalFormModalProps {
  open: boolean;
  onClose: () => void;
  /** When provided the form edits this goal; otherwise it creates a new one. */
  goal?: GoalWithProgress | null;
  defaults?: GoalFormDefaults;
}

const MAX_UPLOAD_BYTES = 1_800_000;
const UPLOAD_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function presetIdOf(image: string | null | undefined): string | null {
  if (!image) return null;
  return GOAL_ART_MAP[image] ? image : null;
}

interface FieldErrors {
  title?: string;
  year?: string;
  parent?: string;
  url?: string;
  image?: string;
}

export function GoalFormModal({ open, onClose, goal, defaults }: GoalFormModalProps) {
  const { goals, settings, refresh } = useAppData();
  const { toast } = useFeedback();
  const formId = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);

  const goalType: GoalType = goal?.type ?? defaults?.type ?? 'annual';
  const isAnnual = goalType === 'annual';
  const annualGoals = useMemo(() => goals.filter((g) => g.type === 'annual'), [goals]);

  const defType = defaults?.type;
  const defYear = defaults?.year;
  const defMonth = defaults?.month;
  const defParentId = defaults?.parentId ?? null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category>('Personal');
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('1');
  const [parentId, setParentId] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [targetDirty, setTargetDirty] = useState(false);
  const [preset, setPreset] = useState('flame');
  const [url, setUrl] = useState('');
  const [upload, setUpload] = useState<string | null>(null);
  const [imageTouched, setImageTouched] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reset the form each time the modal opens.
  useEffect(() => {
    if (!open) return;
    const type: GoalType = goal?.type ?? defType ?? 'annual';
    const parent =
      goal?.parentId != null
        ? goals.find((g) => g.id === goal.parentId)
        : defParentId != null
          ? goals.find((g) => g.id === defParentId)
          : goals.find((g) => g.type === 'annual');
    const initialParentId =
      type === 'monthly' ? String(goal?.parentId ?? defParentId ?? annualGoals[0]?.id ?? '') : '';
    const initYear = goal?.year ?? (type === 'monthly' ? parent?.year : undefined) ?? defYear ?? settings.activeYear;
    const initMonth = goal?.month ?? defMonth ?? new Date().getMonth() + 1;
    const initImage = goal?.image ?? (type === 'monthly' ? parent?.image : '') ?? '';
    const isData = /^data:image\//i.test(initImage);
    const isHttp = /^https?:\/\//i.test(initImage);

    setTitle(goal?.title ?? '');
    setDescription(goal?.description ?? '');
    setCategory(goal?.category ?? 'Personal');
    setYear(String(initYear));
    setMonth(String(initMonth));
    setParentId(initialParentId);
    setTargetDate(goal ? (goal.targetDate ?? '') : '');
    setTargetDirty(Boolean(goal));
    setPreset(presetIdOf(initImage) ?? 'flame');
    setUrl(isHttp ? initImage : '');
    setUpload(isData ? initImage : null);
    setImageTouched(false);
    setErrors({});
    setFormError(null);
    setSaving(false);
  }, [open, goal, defType, defYear, defMonth, defParentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedParent = useMemo(
    () => annualGoals.find((g) => String(g.id) === parentId) ?? null,
    [annualGoals, parentId],
  );

  const defaultTarget = useMemo(() => {
    if (isAnnual) return /^\d{4}$/.test(year) ? `${year}-12-31` : '';
    if (selectedParent && /^\d{1,2}$/.test(month)) {
      const m = Number(month);
      return m >= 1 && m <= 12 ? lastDayOfMonth(selectedParent.year, m) : '';
    }
    return '';
  }, [isAnnual, year, selectedParent, month]);

  // While the user has not touched the target date, keep it at the natural default.
  useEffect(() => {
    if (!open || targetDirty) return;
    setTargetDate(defaultTarget);
  }, [open, targetDirty, defaultTarget]);

  // New milestones borrow their parent's built-in artwork until the user picks their own.
  useEffect(() => {
    if (!open || isAnnual || imageTouched) return;
    const p = annualGoals.find((g) => String(g.id) === parentId);
    if (p) {
      const fromParent = presetIdOf(p.image);
      if (fromParent) setPreset(fromParent);
    }
  }, [open, isAnnual, imageTouched, parentId, annualGoals]);

  const trimmedUrl = url.trim();
  const previewImage = upload ?? (/^https?:\/\/\S+$/i.test(trimmedUrl) ? trimmedUrl : preset);
  const presetActive = !upload && trimmedUrl === '';
  const canSave = !saving && (isAnnual || annualGoals.length > 0);

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!UPLOAD_TYPES.includes(file.type)) {
      setErrors((prev) => ({ ...prev, image: 'Upload a PNG, JPG, WebP or GIF image.' }));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrors((prev) => ({ ...prev, image: 'That image is larger than 1.8 MB. Pick a smaller file or paste a URL.' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUpload(reader.result);
        setUrl('');
        setImageTouched(true);
        setErrors((prev) => ({ ...prev, image: undefined, url: undefined }));
      }
    };
    reader.onerror = () => setErrors((prev) => ({ ...prev, image: 'Could not read that file. Try another image.' }));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: FieldErrors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) next.title = 'Give your goal a title.';
    if (!upload && trimmedUrl && (!/^https?:\/\/\S+$/i.test(trimmedUrl) || trimmedUrl.length > 2000)) {
      next.url = 'Enter a full image URL starting with http:// or https://.';
    }
    let yearNum = 0;
    if (isAnnual) {
      yearNum = Number(year);
      if (!/^\d{4}$/.test(year.trim()) || yearNum < 2000 || yearNum > 2100) {
        next.year = 'Enter a year between 2000 and 2100.';
      }
    }
    if (!isAnnual && !selectedParent) {
      next.parent = 'Pick the annual goal this milestone belongs to.';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      if (next.title) titleRef.current?.focus();
      return;
    }

    const image = upload ?? (trimmedUrl || preset);
    const desc = description.trim();
    const monthNum = Number(month);
    setSaving(true);
    setFormError(null);
    try {
      if (goal) {
        if (goal.type === 'annual') {
          await api.updateGoal(goal.id, {
            title: trimmedTitle,
            description: desc,
            category,
            year: yearNum,
            targetDate: targetDate || null,
            image,
          });
        } else {
          await api.updateGoal(goal.id, {
            title: trimmedTitle,
            description: desc,
            parentId: selectedParent ? selectedParent.id : goal.parentId ?? undefined,
            month: monthNum,
            targetDate: targetDate || null,
            image,
          });
        }
        toast('Goal updated.', 'success');
      } else if (isAnnual) {
        await api.createGoal({
          type: 'annual',
          title: trimmedTitle,
          description: desc,
          category,
          year: yearNum,
          targetDate: targetDate || null,
          image,
        });
        toast('Annual goal created.', 'success');
      } else {
        await api.createGoal({
          type: 'monthly',
          title: trimmedTitle,
          description: desc,
          parentId: Number(parentId),
          month: monthNum,
          image,
          ...(targetDate ? { targetDate } : {}),
        });
        toast('Monthly milestone created.', 'success');
      }
      await refresh();
      onClose();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      dismissible={!saving}
      size="lg"
      icon={isAnnual ? <Trophy size={20} aria-hidden="true" /> : <CalendarRange size={20} aria-hidden="true" />}
      title={goal ? (isAnnual ? 'Edit annual goal' : 'Edit monthly milestone') : isAnnual ? 'New annual goal' : 'New monthly milestone'}
      subtitle={
        isAnnual
          ? 'A year-long intention. Break it into monthly milestones yourself or let the goal helper draft them.'
          : 'One month’s step toward an annual goal. Tasks linked to it feed both progress rings.'
      }
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form={formId} className="btn btn-gold" disabled={!canSave}>
            {saving ? (
              <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
            ) : (
              <Check size={16} aria-hidden="true" />
            )}
            {goal ? 'Save changes' : isAnnual ? 'Create goal' : 'Add milestone'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {!isAnnual && annualGoals.length === 0 ? (
          <div className="notice">
            A milestone needs an annual goal to belong to. Close this dialog and create an annual goal on the annual
            board first.
          </div>
        ) : null}

        <div className="field">
          <label className="field-label" htmlFor={`${formId}-title`}>
            Title
          </label>
          <input
            ref={titleRef}
            id={`${formId}-title`}
            data-autofocus
            className="input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
            }}
            placeholder={isAnnual ? 'e.g. Run a half marathon' : 'e.g. Finish a 10k training block'}
            maxLength={140}
            aria-invalid={errors.title ? 'true' : undefined}
            aria-describedby={errors.title ? `${formId}-title-error` : undefined}
          />
          {errors.title ? (
            <p id={`${formId}-title-error`} className="field-error" role="alert">
              {errors.title}
            </p>
          ) : null}
        </div>

        <div className="field">
          <label className="field-label" htmlFor={`${formId}-desc`}>
            Description <span className="font-normal text-cream-300">(optional)</span>
          </label>
          <textarea
            id={`${formId}-desc`}
            rows={3}
            className="textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Why this matters, and what done looks like."
            maxLength={2000}
          />
        </div>

        {isAnnual ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="field">
              <label className="field-label" htmlFor={`${formId}-category`}>
                Category
              </label>
              <Select
                id={`${formId}-category`}
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id}
                  </option>
                ))}
              </Select>
              <p className="field-hint">{CATEGORY_MAP[category].blurb}</p>
            </div>
            <div className="field">
              <label className="field-label" htmlFor={`${formId}-year`}>
                Year
              </label>
              <input
                id={`${formId}-year`}
                type="number"
                inputMode="numeric"
                min={2000}
                max={2100}
                step={1}
                className="input"
                value={year}
                onChange={(e) => {
                  setYear(e.target.value);
                  if (errors.year) setErrors((prev) => ({ ...prev, year: undefined }));
                }}
                aria-invalid={errors.year ? 'true' : undefined}
                aria-describedby={errors.year ? `${formId}-year-error` : undefined}
              />
              {errors.year ? (
                <p id={`${formId}-year-error`} className="field-error" role="alert">
                  {errors.year}
                </p>
              ) : (
                <p className="field-hint">
                  {goal && goal.type === 'annual'
                    ? 'Changing the year also moves its monthly milestones.'
                    : 'Monthly milestones inherit this year.'}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="field">
              <label className="field-label" htmlFor={`${formId}-parent`}>
                Annual goal
              </label>
              <Select
                id={`${formId}-parent`}
                value={parentId}
                onChange={(e) => {
                  setParentId(e.target.value);
                  if (errors.parent) setErrors((prev) => ({ ...prev, parent: undefined }));
                }}
                aria-invalid={errors.parent ? 'true' : undefined}
                disabled={annualGoals.length === 0}
              >
                {annualGoals.length === 0 ? <option value="">No annual goals yet</option> : null}
                {annualGoals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} · {g.year}
                  </option>
                ))}
              </Select>
              {errors.parent ? (
                <p className="field-error" role="alert">
                  {errors.parent}
                </p>
              ) : selectedParent ? (
                <p className="field-hint">
                  Inherits {selectedParent.category} · {selectedParent.year} from the annual goal.
                </p>
              ) : (
                <p className="field-hint">Create an annual goal first, then add milestones to it.</p>
              )}
            </div>
            <div className="field">
              <label className="field-label" htmlFor={`${formId}-month`}>
                Month
              </label>
              <Select id={`${formId}-month`} value={month} onChange={(e) => setMonth(e.target.value)}>
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m, 'long')}
                  </option>
                ))}
              </Select>
              <p className="field-hint">
                Stays inside {selectedParent ? selectedParent.year : 'the annual goal’s year'} — the year comes from
                the parent goal.
              </p>
            </div>
          </div>
        )}

        <div className="field">
          <label className="field-label" htmlFor={`${formId}-target`}>
            Target date <span className="font-normal text-cream-300">(optional)</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={`${formId}-target`}
              type="date"
              className="input sm:max-w-[13.5rem]"
              value={targetDate}
              onChange={(e) => {
                setTargetDate(e.target.value);
                setTargetDirty(true);
              }}
            />
            {defaultTarget && targetDate !== defaultTarget ? (
              <button
                type="button"
                className="chip-btn"
                onClick={() => {
                  setTargetDirty(false);
                  setTargetDate(defaultTarget);
                }}
              >
                <RotateCcw size={12} aria-hidden="true" />
                Use {formatMediumDate(defaultTarget)}
              </button>
            ) : null}
          </div>
          <p className="field-hint">
            When you aim to finish. {isAnnual ? 'Defaults to the last day of the year.' : 'Defaults to the last day of its month.'}
          </p>
        </div>

        <fieldset className="field">
          <legend className="field-label mb-1.5">Cover art</legend>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="flex shrink-0 flex-col items-center gap-1.5">
              <GoalImage
                image={previewImage}
                className="h-24 w-36 rounded-2xl border border-gold-300/25"
                iconSize={40}
              />
              <span className="text-[0.7rem] text-cream-300">Preview</span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Built-in cover presets">
                {GOAL_ART.map((p) => {
                  const Icon = p.icon;
                  const active = presetActive && preset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`art ${p.art} relative grid aspect-square place-items-center rounded-xl border transition-colors ${
                        active
                          ? 'border-gold-300 ring-2 ring-gold-300/35'
                          : 'border-gold-300/15 hover:border-gold-300/60'
                      }`}
                      onClick={() => {
                        setPreset(p.id);
                        setUrl('');
                        setUpload(null);
                        setImageTouched(true);
                        setErrors((prev) => ({ ...prev, url: undefined, image: undefined }));
                      }}
                      aria-label={`${p.label} preset`}
                      aria-pressed={active}
                      title={p.label}
                    >
                      <Icon size={20} strokeWidth={1.5} className="art-icon" aria-hidden="true" />
                      {active ? (
                        <span className="absolute right-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-gold-300 text-ink-950">
                          <Check size={10} strokeWidth={3.6} aria-hidden="true" />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[0.72rem] leading-relaxed text-cream-300">
                Pick a crest, paste an image URL, or upload your own (PNG, JPG, WebP or GIF up to 1.8 MB).
              </p>
            </div>
          </div>

          <div className="mt-1 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start">
            <div className="field">
              <label className="sr-only" htmlFor={`${formId}-url`}>
                Image URL
              </label>
              <input
                id={`${formId}-url`}
                className="input"
                value={url}
                placeholder="https://example.com/cover.jpg"
                inputMode="url"
                autoComplete="off"
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (e.target.value) setUpload(null);
                  setImageTouched(true);
                  if (errors.url) setErrors((prev) => ({ ...prev, url: undefined }));
                }}
                aria-invalid={errors.url ? 'true' : undefined}
                aria-describedby={errors.url ? `${formId}-url-error` : undefined}
              />
            </div>
            <input
              ref={fileRef}
              type="file"
              accept={UPLOAD_TYPES.join(',')}
              className="hidden"
              onChange={handleFile}
              tabIndex={-1}
              aria-hidden="true"
            />
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()} disabled={saving}>
              <Upload size={15} aria-hidden="true" />
              {upload ? 'Replace upload' : 'Upload image'}
            </button>
          </div>
          {errors.url ? (
            <p id={`${formId}-url-error`} className="field-error" role="alert">
              {errors.url}
            </p>
          ) : null}
          {errors.image ? (
            <p className="field-error" role="alert">
              {errors.image}
            </p>
          ) : null}
          {upload && !errors.image && !errors.url ? (
            <p className="field-hint">Uploaded image ready. It is stored with the goal in your local database.</p>
          ) : null}
        </fieldset>

        {formError ? (
          <div className="notice notice-error" role="alert">
            {formError}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
