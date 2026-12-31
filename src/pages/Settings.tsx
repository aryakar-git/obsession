import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Database,
  Eraser,
  Info,
  LoaderCircle,
  PackagePlus,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
  Target,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAppData } from '../context/AppDataContext';
import { useFeedback } from '../context/FeedbackContext';
import { api, errorMessage } from '../lib/api';
import type { AiConfigInfo, AiStatus } from '../types';

type Tone = 'ok' | 'warn' | 'off' | 'loading';

interface AiView {
  tone: Tone;
  label: string;
  summary: string;
}

/** Turns the live status check and the server config into one plain-language verdict. */
function describeAi(status: AiStatus | null, config: AiConfigInfo | null, loading: boolean): AiView {
  if (config && !config.enabled) {
    return {
      tone: 'off',
      label: 'Turned off',
      summary:
        'AI is switched off in .env, so daily notes and the goal helper always use the built-in templates. Everything still works.',
    };
  }
  if (loading && !status) {
    return { tone: 'loading', label: 'Checking…', summary: 'Asking Ollama whether it is awake.' };
  }
  if (!status) {
    return {
      tone: 'warn',
      label: 'Status unknown',
      summary: 'The status check did not come back. Try checking again.',
    };
  }
  if (!status.reachable) {
    return {
      tone: 'warn',
      label: 'Not reachable',
      summary: `Ollama is not answering at ${status.baseUrl}${
        status.error ? ` (${status.error})` : ''
      }. Daily notes and the goal helper fall back to the built-in templates until it is running.`,
    };
  }
  if (!status.modelAvailable) {
    return {
      tone: 'warn',
      label: 'Model missing',
      summary: `Ollama is running at ${status.baseUrl}, but the model “${status.model}” is not installed. Until it is, notes and goal plans use the built-in templates.`,
    };
  }
  return {
    tone: 'ok',
    label: 'Connected',
    summary: `Ollama is answering at ${status.baseUrl} and “${status.model}” is ready. Daily notes and goal plans are written by your local model.`,
  };
}

const AI_TONE_PILL: Record<Tone, string> = {
  ok: 'pill-gold',
  warn: 'pill-ember',
  off: 'pill-ink',
  loading: 'pill-ink',
};

function AiStatusIcon({ tone }: { tone: Tone }) {
  if (tone === 'ok') return <CheckCircle2 size={14} aria-hidden="true" />;
  if (tone === 'warn') return <AlertTriangle size={14} aria-hidden="true" />;
  if (tone === 'loading') return <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />;
  return <Info size={14} aria-hidden="true" />;
}

function CodeLine({ children }: { children: string }) {
  return (
    <code className="block overflow-x-auto whitespace-pre rounded-lg border border-gold-300/15 bg-ink-950/70 px-3 py-1.5 font-mono text-[0.74rem] leading-relaxed text-gold-200">
      {children}
    </code>
  );
}

export function Settings() {
  const { goals, tasks, settings, refresh, updateSettings } = useAppData();
  const { toast, confirm } = useFeedback();

  // ------------------------------------------------------------------ profile
  const [name, setName] = useState(settings.displayName);
  const [year, setYear] = useState(String(settings.activeYear));
  const [nameError, setNameError] = useState<string | null>(null);
  const [yearError, setYearError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Keep the form in step when settings change elsewhere (year switcher, another tab).
  useEffect(() => {
    setName(settings.displayName);
    setYear(String(settings.activeYear));
    setNameError(null);
    setYearError(null);
    setProfileError(null);
  }, [settings.displayName, settings.activeYear]);

  const trimmedName = name.trim();
  const yearNum = Number(year.trim());
  const yearValid = /^\d{4}$/.test(year.trim()) && Number.isInteger(yearNum) && yearNum >= 2000 && yearNum <= 2100;
  const profileDirty = trimmedName !== settings.displayName || year.trim() !== String(settings.activeYear);

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingProfile) return;
    const nextNameError = trimmedName.length === 0 ? 'Enter the name you want to see on the dashboard.' : null;
    const nextYearError = yearValid ? null : 'Enter a whole year between 2000 and 2100.';
    setNameError(nextNameError);
    setYearError(nextYearError);
    setProfileError(null);
    if (nextNameError || nextYearError) return;

    setSavingProfile(true);
    try {
      await updateSettings({ displayName: trimmedName, activeYear: yearNum });
      toast('Profile saved.', 'success');
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const resetProfile = () => {
    setName(settings.displayName);
    setYear(String(settings.activeYear));
    setNameError(null);
    setYearError(null);
    setProfileError(null);
  };

  // ----------------------------------------------------------------- AI status
  const [aiConfig, setAiConfig] = useState<AiConfigInfo | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiConfigError, setAiConfigError] = useState<string | null>(null);
  const [aiChecking, setAiChecking] = useState(true);

  const checkAi = useCallback(async () => {
    setAiChecking(true);
    try {
      const next = await api.aiStatus();
      setAiStatus(next);
    } catch (err) {
      setAiStatus(null);
      setAiConfigError(errorMessage(err));
    } finally {
      setAiChecking(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setAiConfigError(null);
    api
      .getSettings()
      .then((res) => {
        if (!cancelled) setAiConfig(res.ai);
      })
      .catch((err: unknown) => {
        if (!cancelled) setAiConfigError(errorMessage(err));
      });
    void checkAi();
    return () => {
      cancelled = true;
    };
  }, [checkAi]);

  const aiView = describeAi(aiStatus, aiConfig, aiChecking);
  const effectiveModel = aiStatus?.model ?? aiConfig?.model ?? '';
  const effectiveBaseUrl = aiConfig?.baseUrl ?? aiStatus?.baseUrl ?? '';
  const effectiveTimeoutSec = aiConfig ? Math.round(aiConfig.timeoutMs / 1000) : null;
  const enabled = aiConfig?.enabled ?? true;
  const installedModels = aiStatus?.models ?? [];
  const otherModels = useMemo(
    () => installedModels.filter((m) => m !== effectiveModel && m.split(':')[0] !== effectiveModel),
    [installedModels, effectiveModel],
  );

  // ---------------------------------------------------------------- data tools
  const [sampleBusy, setSampleBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const counts = useMemo(() => {
    const annual = goals.filter((g) => g.type === 'annual').length;
    const monthly = goals.filter((g) => g.type === 'monthly').length;
    const openTasks = tasks.filter((t) => !t.completed).length;
    return { annual, monthly, openTasks, doneTasks: tasks.length - openTasks, totalTasks: tasks.length };
  }, [goals, tasks]);

  const handleAddSample = async () => {
    if (sampleBusy || resetBusy) return;
    const ok = await confirm({
      title: 'Add sample goals and tasks?',
      message:
        'Adds a ready-made set of sample annual goals, monthly milestones and tasks so you can see every view in action. Your existing goals, tasks and notes are kept — you can delete the samples piece by piece or erase everything below.',
      confirmLabel: 'Add sample data',
    });
    if (!ok) return;
    setSampleBusy(true);
    try {
      const res = await api.addSampleData();
      await refresh();
      toast(
        `Added ${res.goalsAdded} ${res.goalsAdded === 1 ? 'goal' : 'goals'} and ${res.tasksAdded} ${
          res.tasksAdded === 1 ? 'task' : 'tasks'
        } of sample data.`,
        'success',
      );
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSampleBusy(false);
    }
  };

  const handleReset = async () => {
    if (resetBusy || sampleBusy) return;
    const ok = await confirm({
      title: 'Erase all goals, tasks, notes and board data?',
      message: (
        <>
          This permanently deletes{' '}
          <strong className="font-semibold text-cream-100">
            {counts.annual + counts.monthly} {counts.annual + counts.monthly === 1 ? 'goal' : 'goals'}
          </strong>
          ,{' '}
          <strong className="font-semibold text-cream-100">
            {counts.totalTasks} {counts.totalTasks === 1 ? 'task' : 'tasks'}
          </strong>
          , every saved daily note and every Daily Goal Board entry (time blocks, exercises, rest days, glasses and screen
          time logs) from your local database. Your profile, year setting and board targets stay. This cannot be undone.
        </>
      ),
      confirmLabel: 'Erase everything',
      tone: 'danger',
    });
    if (!ok) return;
    setResetBusy(true);
    try {
      await api.resetData();
      await refresh();
      toast('All goals, tasks, notes and board entries were erased.', 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setResetBusy(false);
    }
  };

  // ------------------------------------------------------------ reference rows
  const rules: { icon: LucideIcon; title: string; body: string }[] = [
    {
      icon: Sparkles,
      title: 'Rings measure what is due',
      body: 'Year and month progress count the tasks due in that window that are ticked off. A task with no due date never moves them.',
    },
    {
      icon: CheckCircle2,
      title: 'Charts follow the day you finish',
      body: 'The daily line, monthly bars, streak and heatmap count each task on the date it was ticked off — not the date it was due.',
    },
    {
      icon: Target,
      title: 'Daily Goal Board pillars',
      body: 'Each pillar is scored from what you logged on that date: every planned block done, every exercise done (or a rest day), glasses reaching your target, and screen time logged without going over the limit. The overall ring is the rounded average of the four.',
    },
    {
      icon: ShieldCheck,
      title: 'Nothing leaves your machine',
      body: 'Goals, tasks, notes and board data live in a local SQLite file. If AI is on, prompts go only to the Ollama address in your .env.',
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Tune the workshop"
        subtitle="Your name and working year, the state of your local AI, and the keys to the sample data and a clean slate. Every number in the app is calculated from what you enter — none of it is estimated."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] xl:items-start xl:gap-6">
        {/* ============================================================ left column */}
        <div className="flex flex-col gap-5 xl:gap-6">
          {/* ---------------------------------------------------------- profile */}
          <section className="card card-edge p-5 sm:p-6" aria-labelledby="profile-title">
            <div className="mb-4 flex items-start gap-3">
              <div className="icon-tile h-10 w-10 shrink-0 rounded-xl">
                <UserRound size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 id="profile-title" className="font-display text-lg font-semibold text-gold-300">
                  Profile and working year
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                  The name greets you on the dashboard. The working year drives the dashboard rings and the annual
                  board.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveProfile(e)} className="flex flex-col gap-4" noValidate>
              <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10.5rem]">
                <div className="field">
                  <label className="field-label" htmlFor="settings-name">
                    Display name
                  </label>
                  <input
                    id="settings-name"
                    className="input"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (nameError) setNameError(null);
                      if (profileError) setProfileError(null);
                    }}
                    placeholder="What should the dashboard call you?"
                    maxLength={60}
                    autoComplete="nickname"
                    aria-invalid={nameError ? 'true' : undefined}
                    aria-describedby={nameError ? 'settings-name-error' : 'settings-name-hint'}
                  />
                  {nameError ? (
                    <p id="settings-name-error" className="field-error" role="alert">
                      {nameError}
                    </p>
                  ) : (
                    <p id="settings-name-hint" className="field-hint">
                      Up to 60 characters.
                    </p>
                  )}
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="settings-year">
                    Working year
                  </label>
                  <input
                    id="settings-year"
                    type="number"
                    inputMode="numeric"
                    min={2000}
                    max={2100}
                    step={1}
                    className="input"
                    value={year}
                    onChange={(e) => {
                      setYear(e.target.value);
                      if (yearError) setYearError(null);
                      if (profileError) setProfileError(null);
                    }}
                    aria-invalid={yearError ? 'true' : undefined}
                    aria-describedby={yearError ? 'settings-year-error' : 'settings-year-hint'}
                  />
                  {yearError ? (
                    <p id="settings-year-error" className="field-error" role="alert">
                      {yearError}
                    </p>
                  ) : (
                    <p id="settings-year-hint" className="field-hint">
                      2000 – 2100.
                    </p>
                  )}
                </div>
              </div>

              {profileError ? (
                <div className="notice notice-error" role="alert">
                  <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{profileError}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 border-t border-gold-300/12 pt-4">
                <button type="submit" className="btn btn-gold" disabled={!profileDirty || savingProfile}>
                  {savingProfile ? (
                    <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Save size={16} aria-hidden="true" />
                  )}
                  {savingProfile ? 'Saving…' : 'Save profile'}
                </button>
                {profileDirty ? (
                  <button type="button" className="btn btn-ghost" onClick={resetProfile} disabled={savingProfile}>
                    Reset
                  </button>
                ) : (
                  <span className="text-xs text-cream-300" aria-live="polite">
                    Everything here is saved.
                  </span>
                )}
              </div>
            </form>
          </section>

          {/* ---------------------------------------------------------- AI status */}
          <section className="card card-edge p-5 sm:p-6" aria-labelledby="ai-title">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="icon-tile h-10 w-10 shrink-0 rounded-xl">
                  <Bot size={18} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 id="ai-title" className="font-display text-lg font-semibold text-gold-300">
                    Local AI
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                    Daily notes and the goal helper talk to Ollama running on this machine. No API key, no cloud bill.
                  </p>
                </div>
              </div>
              <span className={`pill ${AI_TONE_PILL[aiView.tone]} shrink-0`} aria-live="polite">
                <AiStatusIcon tone={aiView.tone} />
                {aiView.label}
              </span>
            </div>

            <div
              className={`rounded-2xl border px-4 py-3 text-sm leading-relaxed ${
                aiView.tone === 'ok'
                  ? 'border-gold-300/35 bg-gold-300/[0.07] text-cream-100'
                  : aiView.tone === 'warn'
                    ? 'border-ember-400/35 bg-ember-400/[0.07] text-cream-100'
                    : 'border-gold-300/15 bg-ink-950/40 text-cream-100'
              }`}
              role="status"
            >
              <p className="break-words">{aiView.summary}</p>
            </div>

            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <dt className="flex items-center gap-1.5 text-[0.64rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">
                  <Server size={12} aria-hidden="true" />
                  Model
                </dt>
                <dd className="mt-1.5 break-all font-mono text-[0.78rem] leading-snug text-cream-100">
                  {effectiveModel || '—'}
                </dd>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <dt className="flex items-center gap-1.5 text-[0.64rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">
                  <Server size={12} aria-hidden="true" />
                  Address
                </dt>
                <dd className="mt-1.5 break-all font-mono text-[0.78rem] leading-snug text-cream-100">
                  {effectiveBaseUrl || '—'}
                </dd>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <dt className="flex items-center gap-1.5 text-[0.64rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">
                  <Sparkles size={12} aria-hidden="true" />
                  Switch
                </dt>
                <dd className="mt-1.5 text-[0.82rem] font-semibold leading-snug text-cream-100">
                  {enabled ? 'On' : 'Off'}
                  {effectiveTimeoutSec !== null ? (
                    <span className="block text-[0.7rem] font-normal text-cream-300">
                      Waits up to {effectiveTimeoutSec}s per request
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>

            {aiStatus?.reachable && installedModels.length > 0 ? (
              <div className="mt-4">
                <p className="text-[0.68rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">
                  Models installed in Ollama
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {installedModels.slice(0, 10).map((m) => {
                    const isCurrent = m === effectiveModel || m.split(':')[0] === effectiveModel;
                    return (
                      <span key={m} className={`pill ${isCurrent ? 'pill-gold' : 'pill-ink'} font-mono`}>
                        {isCurrent ? <Check size={11} aria-hidden="true" /> : null}
                        {m}
                      </span>
                    );
                  })}
                  {installedModels.length > 10 ? (
                    <span className="pill pill-ink">+{installedModels.length - 10} more</span>
                  ) : null}
                </div>
                {otherModels.length > 0 && aiStatus.modelAvailable ? (
                  <p className="mt-2 text-[0.72rem] leading-relaxed text-cream-300">
                    To use a different one, set OLLAMA_MODEL in .env to its name and restart the server.
                  </p>
                ) : null}
              </div>
            ) : null}

            {aiConfigError ? (
              <div className="notice notice-error mt-4" role="alert">
                <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{aiConfigError}</span>
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-gold-300/12 bg-ink-950/35 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-cream-100">
                <Info size={15} className="shrink-0 text-gold-300" aria-hidden="true" />
                {aiView.tone === 'ok' ? 'Keep it running' : 'Turn the model on'}
              </p>

              {aiView.tone === 'ok' ? (
                <p className="text-xs leading-relaxed text-cream-200">
                  Ollama is ready. If you ever stop it, nothing breaks: notes and goal plans simply switch to the
                  built-in templates and say so.
                </p>
              ) : (
                <>
                  <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-xs leading-relaxed text-cream-200 marker:font-semibold marker:text-gold-300">
                    <li>Install Ollama from ollama.com and make sure it is running.</li>
                    <li>
                      Download the model this app expects:
                      <span className="mt-1.5 block">
                        <CodeLine>{`ollama pull ${effectiveModel || 'llama3.2'}`}</CodeLine>
                      </span>
                    </li>
                    <li>
                      Press check again. If you changed the model, address or switch, update <code className="font-mono text-gold-200">.env</code>{' '}
                      (OLLAMA_MODEL, OLLAMA_BASE_URL, OLLAMA_TIMEOUT_MS, AI_ENABLED) and restart the server.
                    </li>
                  </ol>
                  <p className="text-xs leading-relaxed text-cream-300">
                    Until then, every AI feature still works using the built-in templates, and each result tells you it
                    came from a template rather than the model.
                  </p>
                </>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void checkAi()}
                  disabled={aiChecking}
                >
                  {aiChecking ? (
                    <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw size={14} aria-hidden="true" />
                  )}
                  {aiChecking ? 'Checking…' : 'Check again'}
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* =========================================================== right column */}
        <div className="flex flex-col gap-5 xl:gap-6">
          {/* -------------------------------------------------------------- data */}
          <section className="card card-edge p-5 sm:p-6" aria-labelledby="data-title">
            <div className="mb-4 flex items-start gap-3">
              <div className="icon-tile h-10 w-10 shrink-0 rounded-xl">
                <Database size={18} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 id="data-title" className="font-display text-lg font-semibold text-gold-300">
                  Your data
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                  Stored in a local SQLite database on this machine. Add the sample set to explore, or wipe the slate
                  clean.
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <dt className="text-[0.64rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">Annual goals</dt>
                <dd className="mt-1.5 font-display text-2xl font-bold leading-none text-gold-300">{counts.annual}</dd>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <dt className="text-[0.64rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">Milestones</dt>
                <dd className="mt-1.5 font-display text-2xl font-bold leading-none text-gold-300">{counts.monthly}</dd>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <dt className="text-[0.64rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">Open tasks</dt>
                <dd className="mt-1.5 font-display text-2xl font-bold leading-none text-gold-300">{counts.openTasks}</dd>
              </div>
              <div className="rounded-xl border border-gold-300/12 bg-ink-950/40 px-3.5 py-3">
                <dt className="text-[0.64rem] font-bold uppercase tracking-[0.13em] text-gold-200/80">Done tasks</dt>
                <dd className="mt-1.5 font-display text-2xl font-bold leading-none text-gold-300">{counts.doneTasks}</dd>
              </div>
            </dl>

            <div className="mt-4 flex flex-col gap-3">
              <div className="flex flex-col gap-3 rounded-2xl border border-gold-300/12 bg-ink-950/35 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-cream-100">
                    <PackagePlus size={15} className="shrink-0 text-gold-300" aria-hidden="true" />
                    Sample goals and tasks
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-cream-200">
                    A spread of goals, milestones and tasks across every category. Adding it again appends another
                    copy; existing data is never touched.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm shrink-0 self-start sm:self-auto"
                  onClick={() => void handleAddSample()}
                  disabled={sampleBusy || resetBusy}
                >
                  {sampleBusy ? (
                    <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <PackagePlus size={14} aria-hidden="true" />
                  )}
                  {sampleBusy ? 'Adding…' : 'Add sample data'}
                </button>
              </div>

              <div className="flex flex-col gap-3 rounded-2xl border border-blood-400/30 bg-blood-900/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-cream-100">
                    <Eraser size={15} className="shrink-0 text-ember-300" aria-hidden="true" />
                    Erase everything
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-cream-200">
                    Deletes every goal, milestone, task, saved daily note and Daily Goal Board entry. Your name, working
                    year and board targets stay. This cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm shrink-0 self-start sm:self-auto"
                  onClick={() => void handleReset()}
                  disabled={resetBusy || sampleBusy}
                >
                  {resetBusy ? (
                    <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Eraser size={14} aria-hidden="true" />
                  )}
                  {resetBusy ? 'Erasing…' : 'Erase everything'}
                </button>
              </div>
            </div>
          </section>

          {/* ------------------------------------------------- how numbers work */}
          <section className="card card-edge p-5 sm:p-6" aria-labelledby="rules-title">
            <div className="mb-4">
              <h2 id="rules-title" className="font-display text-lg font-semibold text-gold-300">
                How the numbers work
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-cream-300">
                Short rules so every ring and chart means exactly what it says.
              </p>
            </div>

            <ul className="flex flex-col gap-3">
              {rules.map((rule) => {
                const Icon = rule.icon;
                return (
                  <li key={rule.title} className="flex items-start gap-3">
                    <div className="icon-tile h-9 w-9 shrink-0 rounded-xl">
                      <Icon size={16} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold leading-snug text-cream-100">{rule.title}</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-cream-200">{rule.body}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
