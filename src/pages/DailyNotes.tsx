import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileDown,
  Info,
  LoaderCircle,
  NotebookPen,
  PenLine,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { MarkdownView } from '../components/MarkdownView';
import { useFeedback } from '../context/FeedbackContext';
import { api, errorMessage, type SaveNoteInput } from '../lib/api';
import { NOTE_SOURCE_LABEL } from '../lib/constants';
import { addDaysStr, formatLongDate, formatMediumDate, formatTimestamp, isValidDateStr, todayStr } from '../lib/dates';
import type { DailyNote, NoteSummary } from '../types';

type EditorMode = 'edit' | 'preview';

export function DailyNotes() {
  const { toast, confirm } = useFeedback();
  const today = todayStr();

  const [date, setDate] = useState(today);
  const [savedNote, setSavedNote] = useState<DailyNote | null>(null);
  const [draft, setDraft] = useState('');
  const [generated, setGenerated] = useState<{ content: string; source: 'ai' | 'template'; model: string | null } | null>(
    null,
  );
  const [warning, setWarning] = useState<string | null>(null);
  const [noteLoading, setNoteLoading] = useState(true);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [mode, setMode] = useState<EditorMode>('edit');
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState<'md' | 'pdf' | null>(null);
  const [notesList, setNotesList] = useState<NoteSummary[]>([]);
  const [notesError, setNotesError] = useState<string | null>(null);

  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  // Load the saved note whenever the date changes (an empty answer simply means no saved note yet).
  useEffect(() => {
    let cancelled = false;
    setNoteLoading(true);
    setNoteError(null);
    api
      .getNote(date)
      .then((note) => {
        if (cancelled) return;
        setSavedNote(note ?? null);
        setDraft(note?.content ?? '');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSavedNote(null);
        setDraft('');
        setNoteError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setNoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [date, reloadKey]);

  const reloadNotesList = useCallback(async () => {
    try {
      const list = await api.listNotes();
      setNotesList(list);
      setNotesError(null);
    } catch (err) {
      setNotesError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void reloadNotesList();
  }, [reloadNotesList]);

  const baseline = savedNote?.content ?? '';
  const isDirty = !noteLoading && !noteError && draft !== baseline;
  const generatedDraft = generated !== null && draft === generated.content;
  const trimmedDraft = draft.trim();

  const switchDate = async (next: string) => {
    if (next === date || !isValidDateStr(next)) return;
    if (isDirty) {
      const ok = await confirm({
        title: 'Leave this draft behind?',
        message: `You have unsaved changes in the note for ${formatLongDate(date)}. Switching days will discard them.`,
        confirmLabel: 'Discard changes',
        cancelLabel: 'Keep editing',
        tone: 'danger',
      });
      if (!ok) return;
    }
    setDate(next);
    setSavedNote(null);
    setDraft('');
    setGenerated(null);
    setWarning(null);
    setGenerateError(null);
    setNoteError(null);
    setMode('edit');
    setNoteLoading(true);
  };

  const handleGenerate = async () => {
    if (generating || noteLoading) return;
    if (isDirty) {
      const ok = await confirm({
        title: 'Replace your current draft?',
        message: `Generating a fresh note will replace what is in the editor for ${formatLongDate(date)}. Your unsaved changes will be lost${
          savedNote ? ', and your saved note stays as it is until you press Save note' : ''
        }.`,
        confirmLabel: 'Generate anyway',
        cancelLabel: 'Keep my draft',
        tone: 'danger',
      });
      if (!ok) return;
    }
    const requestDate = date;
    setGenerating(true);
    setGenerateError(null);
    try {
      const res = await api.generateNote(requestDate);
      if (dateRef.current !== requestDate) return;
      setDraft(res.content);
      setGenerated({ content: res.content, source: res.source, model: res.model });
      setWarning(res.warning);
      setMode('edit');
      toast(
        res.source === 'ai'
          ? 'Note generated with your local AI. Review it, then save.'
          : 'Draft generated from the built-in template. Review it, then save.',
        res.source === 'ai' ? 'success' : 'info',
      );
    } catch (err) {
      if (dateRef.current !== requestDate) return;
      setGenerateError(errorMessage(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (saving || deleting || noteLoading || noteError) return;
    if (!trimmedDraft) {
      toast('Nothing to save yet. Write something or generate a note from your tasks.', 'error');
      return;
    }
    const requestDate = date;
    const payload: SaveNoteInput = generatedDraft && generated
      ? { content: draft, source: generated.source, model: generated.model }
      : { content: draft, source: 'manual', model: null };
    setSaving(true);
    try {
      const note = await api.saveNote(requestDate, payload);
      if (dateRef.current === requestDate) {
        setSavedNote(note);
        setDraft(note.content);
      }
      toast('Note saved.', 'success');
      void reloadNotesList();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!savedNote || deleting) return;
    const requestDate = date;
    const ok = await confirm({
      title: 'Delete this note?',
      message: `The saved note for ${formatLongDate(requestDate)} will be removed permanently.${
        isDirty ? ' Your unsaved editor changes will be discarded too.' : ''
      }`,
      confirmLabel: 'Delete note',
      tone: 'danger',
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await api.deleteNote(requestDate);
      if (dateRef.current === requestDate) {
        setSavedNote(null);
        setDraft('');
        setGenerated(null);
        setWarning(null);
        setGenerateError(null);
        setMode('edit');
      }
      toast('Note deleted.', 'success');
      void reloadNotesList();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExport = async (format: 'md' | 'pdf') => {
    if (exporting) return;
    setExporting(format);
    try {
      await api.downloadNote(date, format);
      toast(`${format === 'md' ? 'Markdown' : 'PDF'} file downloaded.`, 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setExporting(null);
    }
  };

  const exportsDisabled = !savedNote || isDirty || noteLoading || Boolean(noteError) || exporting !== null;
  const exportTitle = !savedNote
    ? 'Save the note before exporting'
    : isDirty
      ? 'Save your changes before exporting'
      : 'Download the saved note';

  return (
    <>
      <PageHeader
        eyebrow="Daily notes"
        title={formatLongDate(date)}
        subtitle="A short briefing drawn from your task list and Daily Goal Board: the top three priorities, what is still pending, what you finished, today’s board numbers, a suggested order for the day, and a line to keep you going."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-2xl border border-gold-300/20 bg-ink-950/45 p-1.5">
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm"
                aria-label="Previous day"
                onClick={() => void switchDate(addDaysStr(date, -1))}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor="note-date-input">
                Note date
              </label>
              <input
                id="note-date-input"
                type="date"
                className="input date-inline"
                value={date}
                onChange={(e) => {
                  if (isValidDateStr(e.target.value)) void switchDate(e.target.value);
                }}
              />
              <button
                type="button"
                className="btn btn-quiet btn-icon-sm"
                aria-label="Next day"
                onClick={() => void switchDate(addDaysStr(date, 1))}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
            {date !== today ? (
              <button type="button" className="btn btn-ghost" onClick={() => void switchDate(today)}>
                Today
              </button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_19rem] xl:items-start xl:gap-6 2xl:grid-cols-[minmax(0,1fr)_21rem]">
        {/* -------------------------------------------------------- editor card */}
        <section className="card card-edge flex flex-col gap-4 p-4 sm:p-5 lg:p-6" aria-label="Daily note editor">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" aria-live="polite">
              {noteLoading ? (
                <span className="pill pill-ink">
                  <LoaderCircle size={12} className="animate-spin" aria-hidden="true" />
                  Loading note…
                </span>
              ) : noteError ? (
                <span className="pill pill-ember">Could not load</span>
              ) : isDirty ? (
                <>
                  <span className="pill pill-yellow">Unsaved changes</span>
                  {generatedDraft && generated ? (
                    <span className="pill pill-gold">
                      Generated · {NOTE_SOURCE_LABEL[generated.source]}
                      {generated.source === 'ai' && generated.model ? ` · ${generated.model}` : ''}
                    </span>
                  ) : savedNote ? (
                    <span className="pill pill-ink">Editing saved note</span>
                  ) : (
                    <span className="pill pill-ink">New draft</span>
                  )}
                </>
              ) : savedNote ? (
                <>
                  <span className="pill pill-gold">
                    <Check size={12} aria-hidden="true" />
                    Saved
                  </span>
                  <span className="pill pill-ink">
                    {NOTE_SOURCE_LABEL[savedNote.source]}
                    {savedNote.source === 'ai' && savedNote.model ? ` · ${savedNote.model}` : ''}
                  </span>
                  <span className="text-xs text-cream-300">Last saved {formatTimestamp(savedNote.updatedAt)}</span>
                </>
              ) : (
                <span className="pill pill-ink">No saved note for this day</span>
              )}
            </div>

            <div className="seg" role="group" aria-label="Editor mode">
              <button
                type="button"
                className="seg-btn"
                data-active={mode === 'edit' ? 'true' : undefined}
                aria-pressed={mode === 'edit'}
                onClick={() => setMode('edit')}
              >
                <PenLine size={14} aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                className="seg-btn"
                data-active={mode === 'preview' ? 'true' : undefined}
                aria-pressed={mode === 'preview'}
                onClick={() => setMode('preview')}
              >
                <Eye size={14} aria-hidden="true" />
                Preview
              </button>
            </div>
          </div>

          {warning && !noteLoading && !noteError ? (
            <div className="notice" role="status">
              <Info size={16} className="shrink-0 text-gold-300" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold">Built from the built-in template</p>
                <p className="mt-0.5 break-words">{warning}</p>
                <p className="mt-0.5">You can edit the draft below before saving.</p>
              </div>
            </div>
          ) : null}

          {generateError ? (
            <div className="notice notice-error" role="alert">
              <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{generateError}</span>
            </div>
          ) : null}

          {!noteLoading && !noteError && !savedNote && draft === '' ? (
            <div className="notice">
              <Info size={16} className="shrink-0 text-gold-300" aria-hidden="true" />
              <span>
                Nothing is saved for this day yet. Generate a note from your task list, or start writing below — nothing
                is stored until you press Save note.
              </span>
            </div>
          ) : null}

          {noteLoading ? (
            <div
              className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gold-300/20 bg-ink-950/30 px-6 py-12 text-center"
              aria-busy="true"
            >
              <LoaderCircle size={24} className="animate-spin text-gold-300" aria-hidden="true" />
              <p className="text-sm text-cream-200">Opening the note for {formatMediumDate(date)}…</p>
            </div>
          ) : noteError ? (
            <div className="flex flex-col gap-3">
              <div className="notice notice-error" role="alert">
                <AlertTriangle size={16} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0 break-words">{noteError}</span>
              </div>
              <div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReloadKey((k) => k + 1)}>
                  Try again
                </button>
              </div>
            </div>
          ) : mode === 'edit' ? (
            <textarea
              className="note-editor"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write freely, or generate a note from today’s tasks. Markdown works here — headings, checklists, quotes."
              aria-label={`Note for ${formatLongDate(date)}`}
              spellCheck
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  void handleSave();
                }
              }}
            />
          ) : trimmedDraft ? (
            <div className="rounded-2xl border border-gold-300/12 bg-ink-950/35 p-5 sm:p-6">
              <MarkdownView content={draft} />
            </div>
          ) : (
            <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-gold-300/20 bg-ink-950/30 px-6 py-10 text-center">
              <div className="icon-tile h-10 w-10 rounded-xl">
                <Eye size={18} aria-hidden="true" />
              </div>
              <p className="font-display text-base font-semibold text-gold-300">Nothing to preview yet</p>
              <p className="max-w-sm text-xs leading-relaxed text-cream-200">
                Switch to Edit and write, or generate a note from your task list first.
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2.5 border-t border-gold-300/12 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-blood"
                onClick={() => void handleGenerate()}
                disabled={generating || noteLoading || saving || Boolean(noteError)}
              >
                {generating ? (
                  <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles size={16} aria-hidden="true" />
                )}
                {generating ? 'Generating…' : savedNote ? 'Regenerate note' : 'Generate note'}
              </button>
              <button
                type="button"
                className="btn btn-gold"
                onClick={() => void handleSave()}
                disabled={!isDirty || saving || deleting || noteLoading}
              >
                {saving ? (
                  <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <Save size={16} aria-hidden="true" />
                )}
                {saving ? 'Saving…' : 'Save note'}
              </button>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void handleExport('md')}
                  disabled={exportsDisabled}
                  title={exportTitle}
                >
                  {exporting === 'md' ? (
                    <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <FileDown size={15} aria-hidden="true" />
                  )}
                  Markdown
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => void handleExport('pdf')}
                  disabled={exportsDisabled}
                  title={exportTitle}
                >
                  {exporting === 'pdf' ? (
                    <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <FileDown size={15} aria-hidden="true" />
                  )}
                  PDF
                </button>
                {savedNote ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleDelete()}
                    disabled={deleting || saving}
                    title="Delete the saved note"
                  >
                    {deleting ? (
                      <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 size={15} className="text-ember-300" aria-hidden="true" />
                    )}
                    Delete
                  </button>
                ) : null}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-cream-300">
              {savedNote && isDirty
                ? 'You have unsaved changes. Save before exporting or switching days — exports always use the saved version.'
                : isDirty
                  ? 'Nothing is saved yet. Save the draft before exporting or switching days.'
                  : savedNote
                    ? 'Exports download the saved note as a Markdown file or a print-ready PDF.'
                    : 'Generate a note, edit it until it sounds like you, then save it to unlock exports.'}
            </p>
          </div>
        </section>

        {/* ------------------------------------------------------- saved notes */}
        <aside className="xl:sticky xl:top-6" aria-label="Saved notes">
          <section className="card card-edge p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-gold-300">Saved notes</h2>
              <span className="pill pill-ink tabular-nums">{notesList.length}</span>
            </div>

            {notesError ? (
              <div className="flex flex-col gap-2">
                <p className="break-words text-xs text-ember-300">{notesError}</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm self-start"
                  onClick={() => void reloadNotesList()}
                >
                  Try again
                </button>
              </div>
            ) : notesList.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-gold-300/20 bg-ink-950/30 px-4 py-6 text-center">
                <div className="icon-tile mx-auto h-10 w-10 rounded-xl">
                  <NotebookPen size={18} aria-hidden="true" />
                </div>
                <p className="mt-2.5 font-display text-base font-semibold text-gold-300">No notes saved yet</p>
                <p className="mt-1 text-xs leading-relaxed text-cream-200">
                  Generate a note from your tasks and save it. Saved notes collect here by date so you can look back on
                  them.
                </p>
              </div>
            ) : (
              <ul className="flex max-h-[30rem] flex-col gap-1.5 overflow-y-auto pr-1 xl:max-h-[calc(100dvh-13rem)]">
                {notesList.map((note) => {
                  const active = note.date === date;
                  return (
                    <li key={note.date}>
                      <button
                        type="button"
                        onClick={() => void switchDate(note.date)}
                        aria-current={active ? 'true' : undefined}
                        className={`flex w-full flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
                          active
                            ? 'border-gold-300/60 bg-blood-700/35'
                            : 'border-gold-300/10 bg-ink-950/35 hover:border-gold-300/40 hover:bg-ink-950/60'
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-gold-200">{formatMediumDate(note.date)}</span>
                          <span
                            className={`pill ${
                              note.source === 'ai' ? 'pill-gold' : note.source === 'template' ? 'pill-yellow' : 'pill-cream'
                            }`}
                          >
                            {NOTE_SOURCE_LABEL[note.source]}
                          </span>
                        </span>
                        <span className="truncate text-sm font-medium text-cream-100">{note.title}</span>
                        <span className="line-clamp-2 text-xs leading-relaxed text-cream-300">{note.snippet}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
