import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Lock,
  Plus,
  Search,
  Pin,
  Trash2,
  X,
  Bell,
  ClipboardCheck,
  Loader2,
  Check,
  StickyNote,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  useSelfNotesQuery,
  useSelfNoteMutations,
  invalidateTaskQueries,
  queryKeys,
} from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { apiFetch } from '../lib/api.ts';
import { SelfNote, TaskPriority } from '../types.ts';

function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (isNaN(diffMs)) return '';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function getLocalTodayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultReminderTime(): string {
  const next = new Date(Date.now() + 60 * 60 * 1000);
  return `${String(next.getHours()).padStart(2, '0')}:${String(next.getMinutes()).padStart(2, '0')}`;
}

export const SelfNotesView: React.FC = () => {
  const { currentUser } = useAuth();
  const userId = currentUser?.id;

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 250);

  const { data: notes = [], isLoading, error } = useSelfNotesQuery(userId, debouncedSearch);
  const { createMutation, updateMutation, deleteMutation } = useSelfNoteMutations(userId);

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftPinned, setDraftPinned] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  // Refs for duplicate-safe autosave
  const activeNoteIdRef = useRef<string | null>(null);
  const creatingPromiseRef = useRef<Promise<SelfNote> | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftRef = useRef({ title: '', content: '', isPinned: false });
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<SelfNote | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Quick-action sub-modal 1: Set Reminder
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remDesc, setRemDesc] = useState('');
  const [remDate, setRemDate] = useState(getLocalTodayString);
  const [remTime, setRemTime] = useState(getDefaultReminderTime);
  const [remError, setRemError] = useState<string | null>(null);
  const [remSubmitting, setRemSubmitting] = useState(false);

  // Quick-action sub-modal 2: Convert to General Task
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('Normal');
  const [taskStart, setTaskStart] = useState(getLocalTodayString);
  const [taskEnd, setTaskEnd] = useState(getLocalTodayString);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [taskSubmitting, setTaskSubmitting] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  // Auto-expand textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.max(160, textareaRef.current.scrollHeight)}px`;
    }
  }, [draftContent, editorOpen]);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const persistDraftNow = async (snapshot: { title: string; content: string; isPinned: boolean }) => {
    if (!snapshot.title.trim() && !snapshot.content.trim()) {
      return;
    }
    setSaveState('saving');
    setSaveError(null);

    try {
      // Wait for any in-flight create before deciding POST vs PATCH
      if (creatingPromiseRef.current) {
        await creatingPromiseRef.current.catch(() => {});
      }

      if (!activeNoteIdRef.current) {
        const promise = createMutation.mutateAsync({
          title: snapshot.title,
          content: snapshot.content,
          isPinned: snapshot.isPinned,
        });
        creatingPromiseRef.current = promise;
        try {
          const created = await promise;
          activeNoteIdRef.current = created.id;
        } finally {
          creatingPromiseRef.current = null;
        }
      } else {
        await updateMutation.mutateAsync({
          id: activeNoteIdRef.current,
          payload: {
            title: snapshot.title,
            content: snapshot.content,
            isPinned: snapshot.isPinned,
          },
        });
      }
      setSaveState('saved');
    } catch (err: any) {
      setSaveState('error');
      setSaveError(err?.message || 'Failed to save note');
    }
  };

  const scheduleAutosave = (next: { title: string; content: string; isPinned: boolean }) => {
    latestDraftRef.current = next;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (!next.title.trim() && !next.content.trim()) {
      setSaveState('idle');
      return;
    }
    setSaveState('saving');
    debounceTimerRef.current = setTimeout(() => {
      void persistDraftNow(latestDraftRef.current);
    }, 700);
  };

  const openNewNote = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    activeNoteIdRef.current = null;
    creatingPromiseRef.current = null;
    latestDraftRef.current = { title: '', content: '', isPinned: false };
    setDraftTitle('');
    setDraftContent('');
    setDraftPinned(false);
    setSaveState('idle');
    setSaveError(null);
    setEditorOpen(true);
  };

  const openExistingNote = (note: SelfNote) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    activeNoteIdRef.current = note.id;
    creatingPromiseRef.current = null;
    latestDraftRef.current = { title: note.title, content: note.content, isPinned: note.isPinned };
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setDraftPinned(note.isPinned);
    setSaveState('saved');
    setSaveError(null);
    setEditorOpen(true);
  };

  const handleCloseEditor = async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    await persistDraftNow(latestDraftRef.current);
    setEditorOpen(false);
  };

  const handleTogglePinInCard = (e: React.MouseEvent, note: SelfNote) => {
    e.stopPropagation();
    updateMutation.mutate({ id: note.id, payload: { isPinned: !note.isPinned } });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      if (activeNoteIdRef.current === deleteTarget.id) {
        setEditorOpen(false);
      }
      setDeleteTarget(null);
      showToast('success', 'Note deleted.');
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete note.');
    }
  };

  const openSetReminderFromEditor = () => {
    setRemTitle(draftTitle.trim() || 'Note Reminder');
    setRemDesc(draftContent.trim());
    setRemDate(getLocalTodayString());
    setRemTime(getDefaultReminderTime());
    setRemError(null);
    setShowReminderModal(true);
  };

  const handleSubmitReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || !remDate || !remTime) {
      setRemError('Title, date, and time are required.');
      return;
    }
    const dt = new Date(`${remDate}T${remTime}`);
    if (isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
      setRemError('Reminder date and time must be in the future.');
      return;
    }
    setRemSubmitting(true);
    setRemError(null);
    try {
      const isoUtc = dt.toISOString();
      const res = await apiFetch('/api/calendar/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: remTitle.trim(),
          description: remDesc.trim(),
          remindAt: isoUtc,
          reminderDate: isoUtc,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to create reminder');
      queryClient.invalidateQueries({ queryKey: queryKeys.calendarToday(userId) });
      queryClient.invalidateQueries({ queryKey: ['calendar-events', userId] });
      queryClient.invalidateQueries({ queryKey: ['due-reminders', userId] });
      setShowReminderModal(false);
      showToast('success', 'Personal reminder scheduled.');
    } catch (err: any) {
      setRemError(err?.message || 'Failed to create reminder');
    } finally {
      setRemSubmitting(false);
    }
  };

  const openConvertToTaskFromEditor = () => {
    setTaskTitle(draftTitle.trim() || 'Follow-up Task');
    setTaskDesc(draftContent.trim());
    setTaskPriority('Normal');
    const today = getLocalTodayString();
    setTaskStart(today);
    setTaskEnd(today);
    setTaskError(null);
    setShowTaskModal(true);
  };

  const handleSubmitGeneralTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setTaskError('Task title is required.');
      return;
    }
    setTaskSubmitting(true);
    setTaskError(null);
    try {
      const payload = {
        title: taskTitle.trim(),
        description: taskDesc.trim() || null,
        phaseId: null,
        category: 'General',
        assigneeIds: userId ? [userId] : [],
        priority: taskPriority,
        frequency: 'ONE_TIME',
        dailyHours: null,
        plannedHours: 2,
        plannedStart: taskStart,
        plannedEnd: taskEnd >= taskStart ? taskEnd : taskStart,
        isPrivate: false,
      };
      const res = await apiFetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to create general task');
      invalidateTaskQueries(queryClient, userId);
      setShowTaskModal(false);
      showToast('success', 'Converted to General Task.');
    } catch (err: any) {
      setTaskError(err?.message || 'Failed to create general task');
    } finally {
      setTaskSubmitting(false);
    }
  };

  const pinnedNotes = useMemo(() => notes.filter((n) => n.isPinned), [notes]);
  const otherNotes = useMemo(() => notes.filter((n) => !n.isPinned), [notes]);

  const renderNoteCard = (note: SelfNote) => (
    <div
      key={note.id}
      role="button"
      tabIndex={0}
      onClick={() => openExistingNote(note)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openExistingNote(note);
        }
      }}
      className="crest-surface rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-brand/45 transition-all cursor-pointer group text-left"
    >
      <div className="space-y-1.5 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-ink truncate">
            {note.title.trim() || 'Untitled Note'}
          </h3>
          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={(e) => handleTogglePinInCard(e, note)}
              title={note.isPinned ? 'Unpin note' : 'Pin note'}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                note.isPinned
                  ? 'text-brand bg-brand/15'
                  : 'text-muted hover:text-ink hover:bg-surface-hover opacity-70 group-hover:opacity-100'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteTarget(note);
              }}
              title="Delete note"
              className="p-1.5 rounded-lg text-muted hover:text-[var(--theme-danger)] hover:bg-[var(--theme-danger-soft)] transition-colors cursor-pointer opacity-70 group-hover:opacity-100"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <p className="text-xs text-muted line-clamp-4 whitespace-pre-wrap break-words">
          {note.content.trim() || 'Empty note'}
        </p>
      </div>

      <div className="pt-2 border-t border-line/70 flex items-center justify-between text-[11px] text-muted">
        <span>Updated {formatRelativeTime(note.updatedAt)}</span>
        {note.isPinned && <span className="text-brand font-semibold">Pinned</span>}
      </div>
    </div>
  );

  return (
    <div className="space-y-5 pb-24 max-w-6xl">
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            toast.type === 'error'
              ? 'bg-[var(--theme-danger-soft)] border-[var(--theme-danger)]/30 text-[var(--theme-danger)]'
              : 'bg-[var(--theme-success-soft)] border-[var(--theme-success)]/30 text-[var(--theme-success)]'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-ink flex items-center gap-2">
            <StickyNote className="w-5 h-5 text-brand" />
            Self Notes
          </h1>
          <p className="text-xs text-muted mt-0.5 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-brand shrink-0" />
            Private &amp; encrypted — only visible to you (invisible to managers and admins)
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search your notes..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-surface border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:ring-1 focus:ring-brand"
            />
          </div>
          <button
            type="button"
            onClick={openNewNote}
            className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Note
          </button>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="crest-surface rounded-2xl p-4 h-36 animate-pulse space-y-2.5">
              <div className="h-4 w-1/2 bg-surface-subtle rounded" />
              <div className="h-3 w-full bg-surface-subtle rounded" />
              <div className="h-3 w-2/3 bg-surface-subtle rounded" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-5 rounded-2xl bg-[var(--theme-danger-soft)] border border-[var(--theme-danger)]/30 text-xs text-[var(--theme-danger)]">
          {(error as Error).message || 'Failed to load self notes.'}
        </div>
      ) : notes.length === 0 ? (
        <div className="crest-surface rounded-2xl p-10 text-center space-y-3">
          <Lock className="w-9 h-9 text-brand/70 mx-auto" />
          <h3 className="font-display text-sm font-bold text-ink">
            {debouncedSearch ? 'No matching notes found' : 'Your private encrypted notebook is empty'}
          </h3>
          <p className="text-xs text-muted max-w-md mx-auto">
            {debouncedSearch
              ? 'Try a different search keyword.'
              : 'Jot down personal ideas, meeting scratchpads, or reminders. Everything is encrypted at rest and never visible to anyone else.'}
          </p>
          {!debouncedSearch && (
            <button
              type="button"
              onClick={openNewNote}
              className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First Note
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {pinnedNotes.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted px-1">
                Pinned ({pinnedNotes.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {pinnedNotes.map(renderNoteCard)}
              </div>
            </div>
          )}

          {otherNotes.length > 0 && (
            <div className="space-y-2.5">
              {pinnedNotes.length > 0 && (
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted px-1">
                  Others ({otherNotes.length})
                </h2>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {otherNotes.map(renderNoteCard)}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Note Editor Modal */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => void handleCloseEditor()}
        >
          <div
            className="w-full max-w-2xl bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-muted">
                <Lock className="w-3.5 h-3.5 text-brand" />
                {saveState === 'saving' && (
                  <span className="inline-flex items-center gap-1 text-muted">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Saving...
                  </span>
                )}
                {saveState === 'saved' && (
                  <span className="inline-flex items-center gap-1 text-[var(--theme-success)]">
                    <Check className="w-3 h-3" />
                    Saved
                  </span>
                )}
                {saveState === 'error' && (
                  <span className="text-[var(--theme-danger)]">{saveError || 'Save failed'}</span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextPinned = !draftPinned;
                    setDraftPinned(nextPinned);
                    scheduleAutosave({
                      title: draftTitle,
                      content: draftContent,
                      isPinned: nextPinned,
                    });
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                    draftPinned
                      ? 'bg-brand/15 text-brand border-brand/40'
                      : 'bg-surface-subtle text-muted border-line hover:text-ink'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  {draftPinned ? 'Pinned' : 'Pin'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCloseEditor()}
                  className="p-1.5 rounded-xl hover:bg-surface-subtle text-muted hover:text-ink cursor-pointer"
                  aria-label="Close note editor"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <input
              type="text"
              maxLength={200}
              value={draftTitle}
              onChange={(e) => {
                const nextTitle = e.target.value;
                setDraftTitle(nextTitle);
                scheduleAutosave({
                  title: nextTitle,
                  content: draftContent,
                  isPinned: draftPinned,
                });
              }}
              placeholder="Note title..."
              className="w-full bg-transparent text-lg font-bold text-ink placeholder:text-muted focus:outline-hidden"
            />

            <textarea
              ref={textareaRef}
              maxLength={20000}
              value={draftContent}
              onChange={(e) => {
                const nextContent = e.target.value;
                setDraftContent(nextContent);
                scheduleAutosave({
                  title: draftTitle,
                  content: nextContent,
                  isPinned: draftPinned,
                });
              }}
              placeholder="Write your private note..."
              className="w-full min-h-[160px] bg-surface-subtle/60 border border-line rounded-2xl p-3.5 text-sm text-ink placeholder:text-muted focus:outline-hidden focus:ring-1 focus:ring-brand resize-none leading-relaxed"
            />

            <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!draftTitle.trim() && !draftContent.trim()}
                  onClick={openSetReminderFromEditor}
                  className="px-3 py-1.5 rounded-xl border border-line-strong bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Bell className="w-3.5 h-3.5 text-brand" />
                  Set Reminder
                </button>
                <button
                  type="button"
                  disabled={!draftTitle.trim() && !draftContent.trim()}
                  onClick={openConvertToTaskFromEditor}
                  className="px-3 py-1.5 rounded-xl border border-line-strong bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-accent" />
                  Convert to General Task
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleCloseEditor()}
                className="crest-btn-primary px-4 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Modal 1: Set Reminder */}
      {showReminderModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowReminderModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-2xl p-5 border border-line shadow-2xl space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display text-base font-bold text-ink">Set Personal Reminder</h4>
              <button
                type="button"
                onClick={() => setShowReminderModal(false)}
                className="p-1 text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {remError && (
              <div className="p-2.5 rounded-xl bg-[var(--theme-danger-soft)] border border-[var(--theme-danger)]/30 text-xs text-[var(--theme-danger)]">
                {remError}
              </div>
            )}
            <form onSubmit={handleSubmitReminder} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Description</label>
                <textarea
                  rows={2}
                  value={remDesc}
                  onChange={(e) => setRemDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={remDate}
                    onChange={(e) => setRemDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Time *</label>
                  <input
                    type="time"
                    required
                    value={remTime}
                    onChange={(e) => setRemTime(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowReminderModal(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-line-strong text-xs font-semibold text-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={remSubmitting}
                  className="crest-btn-primary px-4 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {remSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Reminder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Modal 2: Convert to General Task */}
      {showTaskModal && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowTaskModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-2xl p-5 border border-line shadow-2xl space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display text-base font-bold text-ink">Convert to General Task</h4>
              <button
                type="button"
                onClick={() => setShowTaskModal(false)}
                className="p-1 text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {taskError && (
              <div className="p-2.5 rounded-xl bg-[var(--theme-danger-soft)] border border-[var(--theme-danger)]/30 text-xs text-[var(--theme-danger)]">
                {taskError}
              </div>
            )}
            <form onSubmit={handleSubmitGeneralTask} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Task Title *</label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Description</label>
                <textarea
                  rows={3}
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Priority</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                    className="w-full px-2 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                  >
                    <option value="Low">Low</option>
                    <option value="Normal">Normal</option>
                    <option value="High">High</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Start</label>
                  <input
                    type="date"
                    value={taskStart}
                    onChange={(e) => setTaskStart(e.target.value)}
                    className="w-full px-2 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Due</label>
                  <input
                    type="date"
                    value={taskEnd}
                    onChange={(e) => setTaskEnd(e.target.value)}
                    className="w-full px-2 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowTaskModal(false)}
                  className="px-3.5 py-1.5 rounded-xl border border-line-strong text-xs font-semibold text-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={taskSubmitting}
                  className="crest-btn-primary px-4 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {taskSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-surface rounded-2xl p-5 border border-line shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-display text-base font-bold text-ink">Delete Private Note?</h4>
            <p className="text-xs text-muted">
              This will permanently delete <strong className="text-ink">{deleteTarget.title.trim() || 'Untitled Note'}</strong>.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-1.5 rounded-xl border border-line-strong text-xs font-semibold text-muted cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={handleConfirmDelete}
                className="px-4 py-1.5 rounded-xl bg-[var(--theme-danger)] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
