import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  UserCheck,
  Lock,
  Edit2,
  Trash2,
  Calendar,
  Clock,
  ClipboardList,
  X,
  Loader2,
  SlidersHorizontal,
  MoreVertical,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Task, TaskPriority, TaskState } from '../types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { useDebounce } from '../lib/useDebounce.ts';
import {
  useTasksQuery,
  useUsersListQuery,
  invalidateTaskQueries,
} from '../lib/queries.ts';
import { SoftSelect, SoftMultiSelect } from '../components/SoftSelect.tsx';

const GENERAL_CATEGORIES = [
  'Management',
  'Coordination',
  'Scrum / Agile',
  'Operations',
  'Admin',
  'General',
] as const;

const PRIORITY_BADGE: Record<TaskPriority, string> = {
  High: 'bg-amber-50 text-amber-700 border-amber-200 [[data-theme="dark"]_&]:bg-amber-500/15 [[data-theme="dark"]_&]:text-amber-300 [[data-theme="dark"]_&]:border-amber-500/30',
  Normal: 'bg-slate-100 text-slate-600 border-slate-200 [[data-theme="dark"]_&]:bg-slate-500/15 [[data-theme="dark"]_&]:text-slate-300 [[data-theme="dark"]_&]:border-slate-500/30',
  Low: 'bg-zinc-50 text-zinc-500 border-zinc-200 [[data-theme="dark"]_&]:bg-zinc-500/15 [[data-theme="dark"]_&]:text-zinc-400 [[data-theme="dark"]_&]:border-zinc-500/30',
};

const STATE_OPTIONS: { value: TaskState; label: string }[] = [
  { value: 'Not started', label: 'Not Started' },
  { value: 'In progress', label: 'In Progress' },
  { value: 'Blocked', label: 'Blocked' },
  { value: 'Completed', label: 'Completed' },
];

function getStateSelectClasses(state: TaskState): string {
  if (state === 'Completed') {
    return '[&>button]:!bg-emerald-50 [&>button]:!text-emerald-700 [&>button]:!border-emerald-200 [[data-theme="dark"]_&]:[&>button]:!bg-emerald-500/15 [[data-theme="dark"]_&]:[&>button]:!text-emerald-300 [[data-theme="dark"]_&]:[&>button]:!border-emerald-500/30';
  }
  if (state === 'In progress') {
    return '[&>button]:!bg-blue-50 [&>button]:!text-blue-700 [&>button]:!border-blue-200 [[data-theme="dark"]_&]:[&>button]:!bg-blue-500/15 [[data-theme="dark"]_&]:[&>button]:!text-blue-300 [[data-theme="dark"]_&]:[&>button]:!border-blue-500/30';
  }
  if (state === 'Blocked') {
    return '[&>button]:!bg-red-50 [&>button]:!text-red-700 [&>button]:!border-red-200 [[data-theme="dark"]_&]:[&>button]:!bg-red-500/15 [[data-theme="dark"]_&]:[&>button]:!text-red-300 [[data-theme="dark"]_&]:[&>button]:!border-red-500/30';
  }
  return '[&>button]:!bg-slate-100 [&>button]:!text-slate-600 [&>button]:!border-slate-200 [[data-theme="dark"]_&]:[&>button]:!bg-slate-500/15 [[data-theme="dark"]_&]:[&>button]:!text-slate-300 [[data-theme="dark"]_&]:[&>button]:!border-slate-500/30';
}

function formatHumanDueDate(
  iso?: string | null,
  isCompleted?: boolean
): { text: string; isOverdue: boolean } {
  if (!iso) return { text: '—', isOverdue: false };
  const raw = new Date(iso);
  if (Number.isNaN(raw.getTime())) return { text: '—', isOverdue: false };

  const target = new Date(raw.getFullYear(), raw.getMonth(), raw.getDate());
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  const shortDate = target.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  if (!isCompleted && diffDays < 0) {
    return { text: `${shortDate} · ${Math.abs(diffDays)}d overdue`, isOverdue: true };
  }
  return { text: shortDate, isOverdue: false };
}

function getUrgencyRank(task: Task): number {
  if (task.state === 'Completed') return 4;
  if (isTaskOverdue(task)) return 0;
  if (task.state === 'Blocked') return 1;
  if (task.state === 'In progress') return 2;
  return 3;
}

type TaskFrequency = 'ONE_TIME' | 'DAILY' | 'WEEKLY';

const FREQUENCY_OPTIONS: { value: TaskFrequency; label: string }[] = [
  { value: 'ONE_TIME', label: 'One-Time' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
];

function formatAddedDateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function toDateInputValue(iso?: string | null): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function isTaskOverdue(task: Task): boolean {
  if (task.state === 'Completed') return false;
  const end = new Date(task.plannedEnd);
  if (Number.isNaN(end.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return end.getTime() < today.getTime();
}

export const GeneralTasksView: React.FC = () => {
  const { currentUser, canAssignGeneralTasks, canManageAllGeneralTasks } = useAuth();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [stateFilter, setStateFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [dateField, setDateField] = useState<'createdAt' | 'dueDate'>('dueDate');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'last_7_days' | 'this_month' | 'overdue' | 'custom'>('all');
  const [sortBy, setSortBy] = useState<'urgency' | 'dueDate' | 'createdAt'>('urgency');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showMobileFilterSheet, setShowMobileFilterSheet] = useState(false);
  const [draftCategoryFilter, setDraftCategoryFilter] = useState('ALL');
  const [draftStateFilter, setDraftStateFilter] = useState('ALL');
  const [draftSortBy, setDraftSortBy] = useState<'urgency' | 'dueDate' | 'createdAt'>('urgency');
  const [draftDatePreset, setDraftDatePreset] = useState<'all' | 'today' | 'last_7_days' | 'this_month' | 'overdue' | 'custom'>('all');
  const [draftAssignedToMe, setDraftAssignedToMe] = useState(false);
  const [openMobileMenuId, setOpenMobileMenuId] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deleteConfirmTask, setDeleteConfirmTask] = useState<Task | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingStateId, setUpdatingStateId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal form state (edit mode uses single fields; create mode supports up to 25 rows)
  interface GeneralTaskRow {
    key: string;
    title: string;
    description: string;
    category: string;
    assigneeIds: string[];
    priority: TaskPriority;
    frequency: TaskFrequency;
    dailyHours: string;
    plannedHours: number;
    plannedStart: string;
    plannedEnd: string;
    isPrivate: boolean;
  }

  const createEmptyGeneralRow = (overrides?: Partial<GeneralTaskRow>): GeneralTaskRow => {
    const today = new Date().toISOString().slice(0, 10);
    return {
      key: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title: '',
      description: '',
      category: 'General',
      assigneeIds: currentUser?.id ? [currentUser.id] : [],
      priority: 'Normal',
      frequency: 'ONE_TIME',
      dailyHours: '',
      plannedHours: 2,
      plannedStart: today,
      plannedEnd: today,
      isPrivate: false,
      ...overrides,
    };
  };

  const [taskRows, setTaskRows] = useState<GeneralTaskRow[]>(() => [createEmptyGeneralRow()]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('General');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [priority, setPriority] = useState<TaskPriority>('Normal');
  const [frequency, setFrequency] = useState<TaskFrequency>('ONE_TIME');
  const [dailyHours, setDailyHours] = useState<string>('');
  const [plannedHours, setPlannedHours] = useState<number>(2);
  const [plannedStart, setPlannedStart] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [plannedEnd, setPlannedEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [isPrivate, setIsPrivate] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const {
    data: tasks = [],
    isLoading,
    error: tasksError,
  } = useTasksQuery(currentUser?.id, {
    scope: 'general',
    state: 'ALL',
    category: categoryFilter,
    assignedToMe,
    dateField,
    datePreset: datePreset === 'overdue' ? 'all' : datePreset,
    fromDate: datePreset === 'custom' ? fromDate : undefined,
    toDate: datePreset === 'custom' ? toDate : undefined,
    search: debouncedSearch,
  });

  const { data: users = [] } = useUsersListQuery(currentUser?.id);

  const canAssignOthers = canAssignGeneralTasks;

  const assignableUsers = useMemo(() => {
    const seen = new Set<string>();
    const deduped = users.filter((u: any) => {
      if (!u?.id || seen.has(u.id)) return false;
      seen.add(u.id);
      return true;
    });
    if (canAssignOthers) return deduped;
    return deduped.filter((u: any) => u.id === currentUser?.id);
  }, [users, canAssignOthers, currentUser?.id]);

  // KPI metrics computed on current general tasks result
  const kpis = useMemo(() => {
    const total = tasks.length;
    const inProgress = tasks.filter((t) => t.state === 'In progress').length;
    const completed = tasks.filter((t) => t.state === 'Completed').length;
    const overdue = tasks.filter((t) => isTaskOverdue(t)).length;
    return { total, inProgress, completed, overdue };
  }, [tasks]);

  // Client-side status/overdue filtering + sorting (keeps KPI strip counts intact across clicks)
  const sortedTasks = useMemo(() => {
    const filtered = tasks.filter((t) => {
      if (stateFilter !== 'ALL' && t.state !== stateFilter) return false;
      if (datePreset === 'overdue' && !isTaskOverdue(t)) return false;
      return true;
    });
    return filtered.sort((a, b) => {
      if (sortBy === 'urgency') {
        const rankDiff = getUrgencyRank(a) - getUrgencyRank(b);
        if (rankDiff !== 0) return rankDiff;
      } else if (sortBy === 'createdAt') {
        const aCreated = new Date(a.createdAt || 0).getTime();
        const bCreated = new Date(b.createdAt || 0).getTime();
        if (bCreated !== aCreated) return bCreated - aCreated;
      }
      const aDue = a.plannedEnd ? new Date(a.plannedEnd).getTime() : Number.MAX_SAFE_INTEGER;
      const bDue = b.plannedEnd ? new Date(b.plannedEnd).getTime() : Number.MAX_SAFE_INTEGER;
      return aDue - bDue;
    });
  }, [tasks, stateFilter, datePreset, sortBy]);

  const openCreateModal = () => {
    setEditingTask(null);
    setTaskRows([createEmptyGeneralRow()]);
    setShowModal(true);
  };

  const openEditModal = (task: Task) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description || '');
    setCategory(task.category || 'General');
    setAssigneeId(task.assigneeId || '');
    setPriority(task.priority);
    setFrequency((task.frequency as TaskFrequency) || 'ONE_TIME');
    setDailyHours(task.dailyHours != null ? String(task.dailyHours) : '');
    setPlannedHours(task.plannedHours || 0);
    setPlannedStart(toDateInputValue(task.plannedStart));
    setPlannedEnd(toDateInputValue(task.plannedEnd));
    setIsPrivate(Boolean(task.isPrivate));
    setShowModal(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();

    if (editingTask) {
      if (!title.trim()) {
        showToast('error', 'Task title is required.');
        return;
      }
      if (plannedEnd < plannedStart) {
        showToast('error', 'Due date cannot be earlier than start date.');
        return;
      }
      const effectiveAssigneeId = isPrivate ? currentUser?.id || '' : assigneeId;
      if (!effectiveAssigneeId) {
        showToast('error', 'Please select an assignee for this task.');
        return;
      }
      const parsedDailyHours =
        frequency === 'DAILY' && dailyHours.trim() !== '' ? Number(dailyHours) : null;
      if (frequency === 'DAILY' && parsedDailyHours !== null && (Number.isNaN(parsedDailyHours) || parsedDailyHours <= 0)) {
        showToast('error', 'Daily hours must be greater than 0.');
        return;
      }

      try {
        setSubmitting(true);
        const payload = {
          title: title.trim(),
          description: description.trim() || null,
          phaseId: null,
          category,
          assigneeId: effectiveAssigneeId,
          priority,
          frequency,
          dailyHours: parsedDailyHours,
          plannedHours: Number(plannedHours) || 0,
          plannedStart,
          plannedEnd,
          isPrivate: effectiveAssigneeId === currentUser?.id ? isPrivate : false,
        };

        const res = await apiFetch(`/api/tasks/${editingTask.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Failed to save task');
        }

        showToast('success', 'General task updated.');
        setShowModal(false);
        invalidateTaskQueries(queryClient, currentUser?.id);
      } catch (err: any) {
        showToast('error', err?.message || 'Failed to save task');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Create mode (1 to 25 rows)
    for (let i = 0; i < taskRows.length; i++) {
      const row = taskRows[i];
      const prefix = taskRows.length > 1 ? `Task #${i + 1}: ` : '';
      if (!row.title.trim()) {
        showToast('error', `${prefix}Task title is required.`);
        return;
      }
      if (row.plannedEnd < row.plannedStart) {
        showToast('error', `${prefix}Due date cannot be earlier than start date.`);
        return;
      }
      const effectiveAssigneeIds = row.isPrivate
        ? currentUser?.id
          ? [currentUser.id]
          : []
        : row.assigneeIds;
      if (effectiveAssigneeIds.length === 0) {
        showToast('error', `${prefix}Please select at least one assignee for this task.`);
        return;
      }
      const parsedDaily =
        row.frequency === 'DAILY' && row.dailyHours.trim() !== '' ? Number(row.dailyHours) : null;
      if (row.frequency === 'DAILY' && parsedDaily !== null && (Number.isNaN(parsedDaily) || parsedDaily <= 0)) {
        showToast('error', `${prefix}Daily hours must be greater than 0.`);
        return;
      }
    }

    try {
      setSubmitting(true);
      let createdCount = 0;
      const remainingRows: GeneralTaskRow[] = [];

      for (const row of taskRows) {
        const effectiveAssigneeIds = row.isPrivate
          ? currentUser?.id
            ? [currentUser.id]
            : []
          : row.assigneeIds;
        const parsedDaily =
          row.frequency === 'DAILY' && row.dailyHours.trim() !== '' ? Number(row.dailyHours) : null;
        const isOnlySelf =
          effectiveAssigneeIds.length === 1 && effectiveAssigneeIds[0] === currentUser?.id;
        const payload = {
          title: row.title.trim(),
          description: row.description.trim() || null,
          phaseId: null,
          category: row.category,
          assigneeIds: effectiveAssigneeIds,
          priority: row.priority,
          frequency: row.frequency,
          dailyHours: parsedDaily,
          plannedHours: Number(row.plannedHours) || 0,
          plannedStart: row.plannedStart,
          plannedEnd: row.plannedEnd,
          isPrivate: isOnlySelf ? row.isPrivate : false,
        };

        const res = await apiFetch('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          remainingRows.push(row);
          if (remainingRows.length === 1) {
            showToast('error', data.error || `Failed to create "${row.title.trim()}".`);
          }
        } else {
          createdCount += 1;
        }
      }

      if (createdCount > 0) {
        invalidateTaskQueries(queryClient, currentUser?.id);
      }

      if (remainingRows.length > 0) {
        setTaskRows(remainingRows);
        return;
      }

      showToast(
        'success',
        createdCount === 1 ? 'General task created.' : `${createdCount} general tasks created.`
      );
      setShowModal(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save task');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickStateChange = async (task: Task, nextState: TaskState) => {
    if (task.state === nextState) return;
    try {
      setUpdatingStateId(task.id);
      const res = await apiFetch(`/api/tasks/${task.id}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: nextState }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update task state');
      }
      invalidateTaskQueries(queryClient, currentUser?.id);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update task state');
    } finally {
      setUpdatingStateId(null);
    }
  };

  const handleDeleteTask = (task: Task) => {
    setDeleteConfirmTask(task);
  };

  const confirmDeleteTask = async () => {
    if (!deleteConfirmTask) return;
    const task = deleteConfirmTask;
    try {
      setDeletingId(task.id);
      const res = await apiFetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete task');
      }
      setDeleteConfirmTask(null);
      showToast('success', 'General task deleted.');
      invalidateTaskQueries(queryClient, currentUser?.id);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete task');
    } finally {
      setDeletingId(null);
    }
  };

  const canModifyTask = (task: Task) => {
    if (task.isPrivate) return task.createdById === currentUser?.id;
    return (
      canManageAllGeneralTasks ||
      canAssignOthers ||
      task.createdById === currentUser?.id ||
      task.assigneeId === currentUser?.id
    );
  };

  const canDeleteCurrentTask = (task: Task) => {
    if (task.isPrivate) return task.createdById === currentUser?.id;
    return canManageAllGeneralTasks || task.createdById === currentUser?.id;
  };

  const activeMobileFilterCount = [
    categoryFilter !== 'ALL',
    stateFilter !== 'ALL',
    sortBy !== 'urgency',
    datePreset !== 'all',
    assignedToMe,
  ].filter(Boolean).length;

  const openMobileFilterSheet = () => {
    setDraftCategoryFilter(categoryFilter);
    setDraftStateFilter(stateFilter);
    setDraftSortBy(sortBy);
    setDraftDatePreset(datePreset);
    setDraftAssignedToMe(assignedToMe);
    setShowMobileFilterSheet(true);
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setStateFilter('ALL');
    setCategoryFilter('ALL');
    setAssignedToMe(false);
    setDateField('dueDate');
    setDatePreset('all');
    setSortBy('urgency');
    setFromDate('');
    setToDate('');
  };

  return (
    <div className="space-y-3 sm:space-y-5 pb-24 lg:pb-8 max-w-full">
      {toast && (
        <div
          className={`fixed top-16 right-4 left-4 sm:left-auto z-50 p-4 rounded-2xl shadow-xl border max-w-md text-xs font-semibold flex items-center justify-between gap-3 bg-surface ${
            toast.type === 'error'
              ? 'text-danger border-danger/40'
              : 'text-success border-success/40'
          }`}
        >
          <span className="font-medium">{toast.text}</span>
          <button onClick={() => setToast(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 py-1 lg:py-2">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight truncate">
            General Tasks
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-muted mt-0.5">
            Management, Scrum coordination, and non-project operational work
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="crest-btn-primary px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-sm sm:text-xs font-semibold shadow-sm flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span className="sm:hidden">New</span>
          <span className="hidden sm:inline">New Task</span>
        </button>
      </div>

      {/* Mobile Compact Wrapping Metric Pills (< lg) */}
      <div className="lg:hidden flex flex-wrap gap-1.5">
        {[
          {
            id: 'total',
            label: 'Total',
            value: kpis.total,
            dot: 'bg-brand',
            active: stateFilter === 'ALL' && datePreset !== 'overdue',
            valueClass: 'text-ink',
            onClick: () => {
              setStateFilter('ALL');
              if (datePreset === 'overdue') setDatePreset('all');
            },
          },
          {
            id: 'in-progress',
            label: 'In Progress',
            value: kpis.inProgress,
            dot: 'bg-blue-500',
            active: stateFilter === 'In progress',
            valueClass: 'text-blue-600 [[data-theme="dark"]_&]:text-blue-400',
            onClick: () => {
              setStateFilter((prev) => (prev === 'In progress' ? 'ALL' : 'In progress'));
              if (datePreset === 'overdue') setDatePreset('all');
            },
          },
          {
            id: 'completed',
            label: 'Completed',
            value: kpis.completed,
            dot: 'bg-emerald-600',
            active: stateFilter === 'Completed',
            valueClass: 'text-emerald-700 [[data-theme="dark"]_&]:text-emerald-400',
            onClick: () => {
              setStateFilter((prev) => (prev === 'Completed' ? 'ALL' : 'Completed'));
              if (datePreset === 'overdue') setDatePreset('all');
            },
          },
          {
            id: 'overdue',
            label: 'Overdue',
            value: kpis.overdue,
            dot: 'bg-red-600',
            active: datePreset === 'overdue',
            valueClass:
              kpis.overdue > 0 ? 'text-red-600 [[data-theme="dark"]_&]:text-red-400' : 'text-ink',
            onClick: () => {
              setDateField('dueDate');
              setDatePreset((prev) => (prev === 'overdue' ? 'all' : 'overdue'));
              setStateFilter('ALL');
            },
          },
        ].map((kpi) => (
          <button
            key={kpi.id}
            type="button"
            onClick={kpi.onClick}
            className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer bg-surface ${
              kpi.active
                ? 'border-brand ring-1 ring-brand/40 bg-accent-soft/45'
                : 'border-line hover:bg-surface-hover/60'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${kpi.dot}`} />
            <span className="text-muted">{kpi.label} ·</span>
            <span className={`font-bold tabular-nums ${kpi.valueClass}`}>{kpi.value}</span>
          </button>
        ))}
      </div>

      {/* Desktop Slim Horizontal Clickable Metric Bar (lg+) */}
      <div className="hidden lg:grid lg:grid-cols-4 bg-surface border border-line rounded-xl overflow-hidden divide-x divide-line">
        {[
          {
            id: 'total',
            label: 'Total',
            value: kpis.total,
            dot: 'bg-brand',
            active: stateFilter === 'ALL' && datePreset !== 'overdue',
            valueClass: 'text-ink',
            onClick: () => {
              setStateFilter('ALL');
              if (datePreset === 'overdue') setDatePreset('all');
            },
          },
          {
            id: 'in-progress',
            label: 'In Progress',
            value: kpis.inProgress,
            dot: 'bg-blue-500',
            active: stateFilter === 'In progress',
            valueClass: 'text-blue-600 [[data-theme="dark"]_&]:text-blue-400',
            onClick: () => {
              setStateFilter((prev) => (prev === 'In progress' ? 'ALL' : 'In progress'));
              if (datePreset === 'overdue') setDatePreset('all');
            },
          },
          {
            id: 'completed',
            label: 'Completed',
            value: kpis.completed,
            dot: 'bg-emerald-600',
            active: stateFilter === 'Completed',
            valueClass: 'text-emerald-700 [[data-theme="dark"]_&]:text-emerald-400',
            onClick: () => {
              setStateFilter((prev) => (prev === 'Completed' ? 'ALL' : 'Completed'));
              if (datePreset === 'overdue') setDatePreset('all');
            },
          },
          {
            id: 'overdue',
            label: 'Overdue',
            value: kpis.overdue,
            dot: 'bg-red-600',
            active: datePreset === 'overdue',
            valueClass:
              kpis.overdue > 0 ? 'text-red-600 [[data-theme="dark"]_&]:text-red-400' : 'text-ink',
            onClick: () => {
              setDateField('dueDate');
              setDatePreset((prev) => (prev === 'overdue' ? 'all' : 'overdue'));
              setStateFilter('ALL');
            },
          },
        ].map((kpi) => (
          <button
            key={kpi.id}
            type="button"
            onClick={kpi.onClick}
            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer min-h-[44px] ${
              kpi.active
                ? 'bg-accent-soft/45 ring-1 ring-inset ring-brand/40'
                : 'hover:bg-surface-hover/60'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted uppercase tracking-wider whitespace-nowrap">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${kpi.dot}`} />
              <span>{kpi.label}</span>
            </span>
            <span className={`text-sm font-bold tabular-nums shrink-0 ${kpi.valueClass}`}>
              {kpi.value}
            </span>
          </button>
        ))}
      </div>

      {/* Mobile Single-Row Search + Filters Button (< lg) */}
      <div className="lg:hidden flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tasks..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-surface border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand h-[38px]"
          />
        </div>
        <button
          type="button"
          onClick={openMobileFilterSheet}
          className="h-[38px] px-3 rounded-xl bg-surface border border-line hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-muted" />
          <span>Filters</span>
          {activeMobileFilterCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-brand text-[var(--theme-on-brand)] text-[10px] font-bold tabular-nums leading-none">
              {activeMobileFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Desktop Single-Row Filter Toolbar (lg+) */}
      <div className="hidden lg:block space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-surface border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand h-[36px]"
            />
          </div>

          {/* Category Dropdown */}
          <SoftSelect
            value={categoryFilter}
            onChange={(val) => setCategoryFilter(val)}
            className="w-auto min-w-[132px] [&>button]:h-[36px] [&>button]:py-1.5 [&>button]:px-3 [&>button]:whitespace-nowrap shrink-0"
            aria-label="Filter by category"
            options={[
              { value: 'ALL', label: 'All Categories' },
              ...GENERAL_CATEGORIES.map((c) => ({ value: c, label: c })),
            ]}
          />

          {/* Status Dropdown */}
          <SoftSelect
            value={stateFilter}
            onChange={(val) => setStateFilter(val)}
            className="w-auto min-w-[124px] [&>button]:h-[36px] [&>button]:py-1.5 [&>button]:px-3 [&>button]:whitespace-nowrap shrink-0"
            aria-label="Filter by status"
            options={[
              { value: 'ALL', label: 'All Status' },
              { value: 'Not started', label: 'Not Started' },
              { value: 'In progress', label: 'In Progress' },
              { value: 'Blocked', label: 'Blocked' },
              { value: 'Completed', label: 'Completed' },
            ]}
          />

          {/* Sort Dropdown */}
          <SoftSelect
            value={sortBy}
            onChange={(val) => setSortBy(val as 'urgency' | 'dueDate' | 'createdAt')}
            className="w-auto min-w-[132px] [&>button]:h-[36px] [&>button]:py-1.5 [&>button]:px-3 [&>button]:whitespace-nowrap shrink-0"
            aria-label="Sort tasks"
            options={[
              { value: 'urgency', label: 'Sort: Urgency' },
              { value: 'dueDate', label: 'Sort: Due Date' },
              { value: 'createdAt', label: 'Sort: Added Date' },
            ]}
          />

          {/* Date Range Dropdown */}
          <SoftSelect
            value={datePreset}
            onChange={(val) => {
              const next = val as 'all' | 'today' | 'last_7_days' | 'this_month' | 'overdue' | 'custom';
              setDatePreset(next);
              if (next === 'overdue') setDateField('dueDate');
            }}
            className="w-auto min-w-[124px] [&>button]:h-[36px] [&>button]:py-1.5 [&>button]:px-3 [&>button]:whitespace-nowrap shrink-0"
            aria-label="Date filter preset"
            options={[
              { value: 'all', label: 'All Dates' },
              { value: 'today', label: 'Today' },
              { value: 'last_7_days', label: 'Last 7 Days' },
              { value: 'this_month', label: 'This Month' },
              { value: 'overdue', label: 'Overdue' },
              { value: 'custom', label: 'Custom Range' },
            ]}
          />

          {/* Assigned to Me Toggle */}
          <button
            type="button"
            onClick={() => setAssignedToMe((prev) => !prev)}
            className={`h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0 border whitespace-nowrap ${
              assignedToMe
                ? 'bg-brand text-[var(--theme-on-brand)] border-brand shadow-2xs'
                : 'bg-surface hover:bg-surface-hover border-line text-ink'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            Assigned to Me
          </button>

          {(searchQuery ||
            stateFilter !== 'ALL' ||
            categoryFilter !== 'ALL' ||
            assignedToMe ||
            sortBy !== 'urgency' ||
            datePreset !== 'all') && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="h-[36px] px-2.5 rounded-lg text-xs font-semibold text-accent hover:bg-surface-hover transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              Reset
            </button>
          )}
        </div>

        {/* Custom Date Range Pickers */}
        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="text-[11px] font-medium text-muted">Range:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
              className="px-3 py-1.5 rounded-xl bg-surface border border-line text-xs text-ink focus:outline-hidden focus:border-brand h-[36px]"
            />
            <span className="text-xs text-muted">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className="px-3 py-1.5 rounded-xl bg-surface border border-line text-xs text-ink focus:outline-hidden focus:border-brand h-[36px]"
            />
          </div>
        )}
      </div>

      {/* Task List */}
      {isLoading ? (
        <div className="crest-surface p-12 rounded-2xl border border-line bg-surface flex items-center justify-center gap-2 text-xs text-muted">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          Loading general tasks...
        </div>
      ) : tasksError ? (
        <div className="crest-surface p-8 rounded-2xl border border-danger/30 bg-danger-soft text-center text-xs text-danger">
          {(tasksError as Error).message || 'Failed to load general tasks.'}
        </div>
      ) : sortedTasks.length === 0 ? (
        <div className="crest-surface p-12 rounded-2xl border border-line bg-surface text-center space-y-3">
          <ClipboardList className="w-8 h-8 text-muted mx-auto opacity-70" />
          <div>
            <p className="text-sm font-semibold text-ink">No general tasks found</p>
            <p className="text-xs text-muted mt-1">
              Create standalone operational, management, or Scrum coordination tasks without linking a project.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Create General Task
          </button>
        </div>
      ) : (
        <div className="crest-surface rounded-2xl border border-line bg-surface overflow-hidden">
          {/* Desktop Table (lg+) */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-subtle/70 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="py-2.5 px-4">Task</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Assignee</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 px-3 text-right">Hours</th>
                  <th className="py-2.5 px-3">Due Date</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {sortedTasks.map((task) => {
                  const dueInfo = formatHumanDueDate(task.plannedEnd, task.state === 'Completed');
                  const addedTooltip = task.createdAt
                    ? `Added ${formatAddedDateTime(task.createdAt)}`
                    : undefined;
                  return (
                    <tr key={task.id} className="h-[54px] hover:bg-surface-hover/50 transition-colors">
                      <td className="py-2 px-4 max-w-xs" title={addedTooltip}>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-ink truncate">{task.title}</span>
                          {task.frequency && task.frequency !== 'ONE_TIME' && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface-subtle text-muted border border-line shrink-0">
                              {task.frequency === 'DAILY'
                                ? `Daily${task.dailyHours ? ` · ${task.dailyHours}h/d` : ''}`
                                : 'Weekly'}
                            </span>
                          )}
                          {task.isPrivate && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface-subtle border border-line text-muted shrink-0">
                              <Lock className="w-2.5 h-2.5" />
                              Private
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-[11px] text-muted mt-0.5 line-clamp-1">{task.description}</p>
                        )}
                        {addedTooltip && (
                          <p className="text-[11px] text-muted/85 mt-0.5 inline-flex items-center gap-1 whitespace-nowrap">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>{addedTooltip}</span>
                          </p>
                        )}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium text-muted border border-line">
                          {task.category || 'General'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-ink whitespace-nowrap">
                        {task.assignee ? (
                          <span className="font-medium">{task.assignee.name}</span>
                        ) : (
                          <span className="text-muted italic">Unassigned</span>
                        )}
                      </td>
                      <td className="py-2 px-3 w-40">
                        <SoftSelect
                          value={task.state}
                          disabled={updatingStateId === task.id || !canModifyTask(task)}
                          className={`[&>button]:py-1 [&>button]:px-2.5 [&>button]:text-[11px] ${getStateSelectClasses(
                            task.state
                          )}`}
                          onChange={(val) => handleQuickStateChange(task, val as TaskState)}
                          options={STATE_OPTIONS}
                          aria-label={`Status for ${task.title}`}
                        />
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            PRIORITY_BADGE[task.priority] || PRIORITY_BADGE.Normal
                          }`}
                        >
                          {task.priority}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-ink font-medium whitespace-nowrap">
                        {task.plannedHours}h
                      </td>
                      <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                        <span
                          className={
                            dueInfo.isOverdue
                              ? 'text-red-600 [[data-theme="dark"]_&]:text-red-400 font-medium'
                              : 'text-muted'
                          }
                        >
                          {dueInfo.text}
                        </span>
                      </td>
                      <td className="py-2 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canModifyTask(task) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                              title="Edit task"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteCurrentTask(task) && (
                            <button
                              type="button"
                              disabled={deletingId === task.id}
                              onClick={() => handleDeleteTask(task)}
                              className="p-1.5 rounded-lg text-muted hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer disabled:opacity-50"
                              title="Delete task"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Cards (< lg) */}
          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-3 md:p-3">
            {sortedTasks.map((task) => {
              const dueInfo = formatHumanDueDate(task.plannedEnd, task.state === 'Completed');
              return (
                <div
                  key={task.id}
                  className="p-3.5 space-y-2 md:rounded-xl md:border md:border-line md:bg-surface-subtle/40 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-sm font-semibold text-ink line-clamp-2 break-words">
                            {task.title}
                          </h3>
                          {task.frequency && task.frequency !== 'ONE_TIME' && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface-subtle text-muted border border-line shrink-0">
                              {task.frequency === 'DAILY'
                                ? `Daily${task.dailyHours ? ` · ${task.dailyHours}h/d` : ''}`
                                : 'Weekly'}
                            </span>
                          )}
                          {task.isPrivate && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface-subtle border border-line text-muted shrink-0">
                              <Lock className="w-2.5 h-2.5" />
                              Private
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-xs text-muted line-clamp-1">{task.description}</p>
                        )}
                        {task.createdAt && formatAddedDateTime(task.createdAt) && (
                          <p className="text-[11px] text-muted/85 inline-flex items-center gap-1 whitespace-nowrap">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>Added {formatAddedDateTime(task.createdAt)}</span>
                          </p>
                        )}
                      </div>

                      {(canModifyTask(task) || canDeleteCurrentTask(task)) && (
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMobileMenuId((prev) => (prev === task.id ? null : task.id))
                            }
                            aria-label={`Actions for ${task.title}`}
                            className="min-w-[40px] min-h-[40px] -mr-2 -mt-1 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle flex items-center justify-center cursor-pointer"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {openMobileMenuId === task.id && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={() => setOpenMobileMenuId(null)}
                              />
                              <div className="absolute right-0 mt-1 w-40 rounded-xl bg-surface border border-line shadow-xl py-1 z-40">
                                {canModifyTask(task) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMobileMenuId(null);
                                      openEditModal(task);
                                    }}
                                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5 text-muted" />
                                    <span>Edit Task</span>
                                  </button>
                                )}
                                {canDeleteCurrentTask(task) && (
                                  <button
                                    type="button"
                                    disabled={deletingId === task.id}
                                    onClick={() => {
                                      setOpenMobileMenuId(null);
                                      handleDeleteTask(task);
                                    }}
                                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-red-600 [[data-theme='dark']_&]:text-red-400 hover:bg-red-500/10 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete Task</span>
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap gap-2 text-[11px]">
                      <span className="px-2 py-0.5 rounded-md text-muted font-medium border border-line">
                        {task.category || 'General'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold border ${
                          PRIORITY_BADGE[task.priority] || PRIORITY_BADGE.Normal
                        }`}
                      >
                        {task.priority}
                      </span>
                      <span className="text-muted flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {task.plannedHours}h
                      </span>
                      <span
                        className={`flex items-center gap-1 tabular-nums ${
                          dueInfo.isOverdue
                            ? 'text-red-600 [[data-theme="dark"]_&]:text-red-400 font-medium'
                            : 'text-muted'
                        }`}
                      >
                        <Calendar className="w-3 h-3" />
                        {dueInfo.text}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-muted min-w-0 truncate">
                      Assignee: <strong className="text-ink">{task.assignee?.name || 'Unassigned'}</strong>
                    </span>
                    <div className="w-36 sm:w-40 shrink-0">
                      <SoftSelect
                        value={task.state}
                        disabled={updatingStateId === task.id || !canModifyTask(task)}
                        className={`[&>button]:py-1.5 [&>button]:px-2.5 [&>button]:text-[11px] ${getStateSelectClasses(
                          task.state
                        )}`}
                        onChange={(val) => handleQuickStateChange(task, val as TaskState)}
                        options={STATE_OPTIONS}
                        aria-label={`Status for ${task.title}`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4">
          <div className="crest-surface w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[90vh]">
            <div className="flex items-center justify-between px-4 sm:px-5 py-4 border-b border-line shrink-0">
              <div>
                <h2 className="text-base font-bold text-ink">
                  {editingTask ? 'Edit General Task' : 'New General Task'}
                </h2>
                <p className="text-[11px] text-muted mt-0.5">
                  Standalone operational task (not tied to any project)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              {editingTask ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">Title *</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Weekly Scrum Sync Preparation"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1.5">Description</label>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Add context, checklist notes, or coordination details..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">Category</label>
                      <SoftSelect
                        value={category}
                        onChange={(val) => setCategory(val)}
                        options={GENERAL_CATEGORIES.map((c) => ({ value: c, label: c }))}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">Priority</label>
                      <SoftSelect
                        value={priority}
                        onChange={(val) => setPriority(val as TaskPriority)}
                        options={[
                          { value: 'Low', label: 'Low' },
                          { value: 'Normal', label: 'Normal' },
                          { value: 'High', label: 'High' },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">
                        Assignee <span className="text-red-500">*</span>
                        {!canAssignOthers && (
                          <span className="ml-1.5 text-[10px] font-normal text-muted">(Self-assigned)</span>
                        )}
                      </label>
                      <SoftSelect
                        value={isPrivate || !canAssignOthers ? currentUser?.id || '' : assigneeId}
                        disabled={isPrivate || !canAssignOthers}
                        searchable={assignableUsers.length > 10}
                        searchPlaceholder="Search member..."
                        onChange={(val) => {
                          setAssigneeId(val);
                          if (val !== currentUser?.id) {
                            setIsPrivate(false);
                          }
                        }}
                        options={[
                          ...(!assigneeId ? [{ value: '', label: 'Select assignee...' }] : []),
                          ...assignableUsers.map((u: any) => ({
                            value: u.id,
                            label: u.name,
                          })),
                        ]}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">Planned Hours</label>
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={plannedHours}
                        onChange={(e) => setPlannedHours(Math.max(0, Number(e.target.value)))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">Frequency</label>
                      <SoftSelect
                        value={frequency}
                        onChange={(val) => setFrequency(val as TaskFrequency)}
                        options={FREQUENCY_OPTIONS}
                      />
                    </div>

                    {frequency === 'DAILY' && (
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1.5">Daily Hours</label>
                        <input
                          type="number"
                          min={0.5}
                          max={24}
                          step={0.5}
                          placeholder="e.g. 2"
                          value={dailyHours}
                          onChange={(e) => setDailyHours(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">Start Date</label>
                      <input
                        type="date"
                        value={plannedStart}
                        onChange={(e) => setPlannedStart(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1.5">Due Date</label>
                      <input
                        type="date"
                        value={plannedEnd}
                        onChange={(e) => setPlannedEnd(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                      />
                    </div>
                  </div>

                  {editingTask.createdById === currentUser?.id && (() => {
                    const assignedToOther = Boolean(assigneeId && assigneeId !== currentUser?.id);
                    return (
                      <label
                        title={assignedToOther ? 'Private tasks can only be assigned to yourself' : undefined}
                        className={`flex items-center justify-between p-3 rounded-xl bg-surface-subtle border border-line ${
                          assignedToOther ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Lock className="w-4 h-4 text-accent" />
                          <div>
                            <p className="text-xs font-semibold text-ink">Private Task</p>
                            <p className="text-[11px] text-muted">
                              {assignedToOther
                                ? 'Private tasks can only be assigned to yourself'
                                : 'Visible strictly to you only'}
                            </p>
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          disabled={assignedToOther}
                          checked={!assignedToOther && isPrivate}
                          onChange={(e) => {
                            setIsPrivate(e.target.checked);
                            if (e.target.checked && currentUser?.id) {
                              setAssigneeId(currentUser.id);
                            }
                          }}
                          className="w-4 h-4 accent-[var(--theme-brand)] cursor-pointer disabled:cursor-not-allowed"
                        />
                      </label>
                    );
                  })()}
                </>
              ) : (
                <>
                  <div className="space-y-4">
                    {taskRows.map((row, idx) => {
                      const updateRow = (patch: Partial<GeneralTaskRow>) => {
                        setTaskRows((rows) =>
                          rows.map((r) => (r.key === row.key ? { ...r, ...patch } : r))
                        );
                      };
                      return (
                        <div
                          key={row.key}
                          className={
                            taskRows.length > 1
                              ? 'p-3.5 rounded-2xl bg-surface-subtle/40 border border-line space-y-3.5'
                              : 'space-y-4'
                          }
                        >
                          {taskRows.length > 1 && (
                            <div className="flex items-center justify-between pb-1 border-b border-line/70">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                                Task #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setTaskRows((rows) => rows.filter((r) => r.key !== row.key))
                                }
                                className="p-1 rounded-lg text-muted hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer transition-colors"
                                title="Remove task row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          <div>
                            <label className="block text-xs font-semibold text-ink mb-1.5">Title *</label>
                            <input
                              type="text"
                              required
                              maxLength={120}
                              value={row.title}
                              onChange={(e) => updateRow({ title: e.target.value })}
                              placeholder="e.g., Weekly Scrum Sync Preparation"
                              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-ink mb-1.5">Description</label>
                            <textarea
                              rows={taskRows.length > 1 ? 2 : 3}
                              value={row.description}
                              onChange={(e) => updateRow({ description: e.target.value })}
                              placeholder="Add context, checklist notes, or coordination details..."
                              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand resize-none"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-ink mb-1.5">Category</label>
                              <SoftSelect
                                value={row.category}
                                onChange={(val) => updateRow({ category: val })}
                                options={GENERAL_CATEGORIES.map((c) => ({ value: c, label: c }))}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-ink mb-1.5">Priority</label>
                              <SoftSelect
                                value={row.priority}
                                onChange={(val) => updateRow({ priority: val as TaskPriority })}
                                options={[
                                  { value: 'Low', label: 'Low' },
                                  { value: 'Normal', label: 'Normal' },
                                  { value: 'High', label: 'High' },
                                ]}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-ink mb-1.5">
                                Assignees <span className="text-red-500">*</span>
                                {!canAssignOthers && (
                                  <span className="ml-1.5 text-[10px] font-normal text-muted">(Self-assigned)</span>
                                )}
                              </label>
                              <SoftMultiSelect
                                values={
                                  row.isPrivate || !canAssignOthers
                                    ? currentUser?.id
                                      ? [currentUser.id]
                                      : []
                                    : row.assigneeIds
                                }
                                disabled={row.isPrivate || !canAssignOthers}
                                searchable={assignableUsers.length > 5}
                                searchPlaceholder="Search member..."
                                placeholder="Select assignees..."
                                onChange={(vals) => {
                                  const hasOther = vals.some((id) => id !== currentUser?.id) || vals.length > 1;
                                  updateRow({
                                    assigneeIds: vals,
                                    isPrivate: hasOther ? false : row.isPrivate,
                                  });
                                }}
                                options={assignableUsers.map((u: any) => ({
                                  value: u.id,
                                  label: u.name,
                                }))}
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-ink mb-1.5">Planned Hours</label>
                              <input
                                type="number"
                                min={0}
                                max={999}
                                value={row.plannedHours}
                                onChange={(e) =>
                                  updateRow({ plannedHours: Math.max(0, Number(e.target.value)) })
                                }
                                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-ink mb-1.5">Frequency</label>
                              <SoftSelect
                                value={row.frequency}
                                onChange={(val) => updateRow({ frequency: val as TaskFrequency })}
                                options={FREQUENCY_OPTIONS}
                              />
                            </div>

                            {row.frequency === 'DAILY' && (
                              <div>
                                <label className="block text-xs font-semibold text-ink mb-1.5">Daily Hours</label>
                                <input
                                  type="number"
                                  min={0.5}
                                  max={24}
                                  step={0.5}
                                  placeholder="e.g. 2"
                                  value={row.dailyHours}
                                  onChange={(e) => updateRow({ dailyHours: e.target.value })}
                                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                                />
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-semibold text-ink mb-1.5">Start Date</label>
                              <input
                                type="date"
                                value={row.plannedStart}
                                onChange={(e) => updateRow({ plannedStart: e.target.value })}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                              />
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-ink mb-1.5">Due Date</label>
                              <input
                                type="date"
                                value={row.plannedEnd}
                                onChange={(e) => updateRow({ plannedEnd: e.target.value })}
                                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand"
                              />
                            </div>
                          </div>

                          {(() => {
                            const assignedToOther =
                              row.assigneeIds.some((id) => id !== currentUser?.id) ||
                              row.assigneeIds.length > 1;
                            return (
                              <label
                                title={
                                  assignedToOther
                                    ? 'Private tasks can only be assigned to yourself'
                                    : undefined
                                }
                                className={`flex items-center justify-between p-3 rounded-xl bg-surface-subtle border border-line ${
                                  assignedToOther ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                                }`}
                              >
                                <div className="flex items-center gap-2.5">
                                  <Lock className="w-4 h-4 text-accent" />
                                  <div>
                                    <p className="text-xs font-semibold text-ink">Private Task</p>
                                    <p className="text-[11px] text-muted">
                                      {assignedToOther
                                        ? 'Private tasks can only be assigned to yourself'
                                        : 'Visible strictly to you only'}
                                    </p>
                                  </div>
                                </div>
                                <input
                                  type="checkbox"
                                  disabled={assignedToOther}
                                  checked={!assignedToOther && row.isPrivate}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    updateRow({
                                      isPrivate: checked,
                                      assigneeIds:
                                        checked && currentUser?.id ? [currentUser.id] : row.assigneeIds,
                                    });
                                  }}
                                  className="w-4 h-4 accent-[var(--theme-brand)] cursor-pointer disabled:cursor-not-allowed"
                                />
                              </label>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>

                  {taskRows.length < 25 && (
                    <button
                      type="button"
                      onClick={() => {
                        const prev = taskRows[taskRows.length - 1];
                        setTaskRows((rows) => [
                          ...rows,
                          createEmptyGeneralRow({
                            category: prev?.category || 'General',
                            priority: prev?.priority || 'Normal',
                            assigneeIds:
                              prev?.assigneeIds || (currentUser?.id ? [currentUser.id] : []),
                            frequency: prev?.frequency || 'ONE_TIME',
                            dailyHours: prev?.dailyHours || '',
                            plannedHours: prev?.plannedHours ?? 2,
                            plannedStart: prev?.plannedStart || new Date().toISOString().slice(0, 10),
                            plannedEnd: prev?.plannedEnd || new Date().toISOString().slice(0, 10),
                            isPrivate: prev?.isPrivate ?? false,
                          }),
                        ]);
                      }}
                      className="w-full py-2.5 px-4 rounded-xl border border-dashed border-line-strong bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px]"
                    >
                      <Plus className="w-4 h-4 text-accent" />
                      <span>Add Another Task ({taskRows.length}/25)</span>
                    </button>
                  )}
                </>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-line text-ink cursor-pointer min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="crest-btn-primary w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 min-h-[44px]"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingTask
                    ? 'Save Changes'
                    : taskRows.length > 1
                      ? `Create ${taskRows.length} Tasks`
                      : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="crest-surface w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-danger-soft text-danger shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-ink">Delete General Task</h3>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Delete task <strong className="text-ink">&ldquo;{deleteConfirmTask.title}&rdquo;</strong>
                  {deleteConfirmTask.assignee?.name ? (
                    <>
                      {' '}assigned to <strong className="text-ink">{deleteConfirmTask.assignee.name}</strong>
                    </>
                  ) : null}
                  ? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingId === deleteConfirmTask.id}
                onClick={() => setDeleteConfirmTask(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-line text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingId === deleteConfirmTask.id}
                onClick={confirmDeleteTask}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-danger text-white hover:opacity-90 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {deletingId === deleteConfirmTask.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete Task
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Filter Bottom Sheet (< lg) */}
      {showMobileFilterSheet && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/50 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setShowMobileFilterSheet(false)}
        >
          <div
            className="w-full max-h-[85dvh] rounded-t-3xl border-t border-line bg-surface shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-line-strong rounded-full mx-auto mt-2.5 shrink-0" />
            <div className="px-4 py-3 border-b border-line flex items-center justify-between shrink-0">
              <h3 className="text-sm font-bold text-ink">Filter &amp; Sort Tasks</h3>
              <button
                type="button"
                onClick={() => setShowMobileFilterSheet(false)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3.5 overflow-y-auto flex-1">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Category
                </label>
                <SoftSelect
                  value={draftCategoryFilter}
                  onChange={(val) => setDraftCategoryFilter(val)}
                  className="w-full"
                  aria-label="Filter by category"
                  options={[
                    { value: 'ALL', label: 'All Categories' },
                    ...GENERAL_CATEGORIES.map((c) => ({ value: c, label: c })),
                  ]}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Status
                </label>
                <SoftSelect
                  value={draftStateFilter}
                  onChange={(val) => setDraftStateFilter(val)}
                  className="w-full"
                  aria-label="Filter by status"
                  options={[
                    { value: 'ALL', label: 'All Status' },
                    { value: 'Not started', label: 'Not Started' },
                    { value: 'In progress', label: 'In Progress' },
                    { value: 'Blocked', label: 'Blocked' },
                    { value: 'Completed', label: 'Completed' },
                  ]}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Sort By
                </label>
                <SoftSelect
                  value={draftSortBy}
                  onChange={(val) => setDraftSortBy(val as 'urgency' | 'dueDate' | 'createdAt')}
                  className="w-full"
                  aria-label="Sort by"
                  options={[
                    { value: 'urgency', label: 'Sort: Urgency' },
                    { value: 'dueDate', label: 'Sort: Due Date' },
                    { value: 'createdAt', label: 'Sort: Added Date' },
                  ]}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Date Range
                </label>
                <SoftSelect
                  value={draftDatePreset}
                  onChange={(val) =>
                    setDraftDatePreset(
                      val as 'all' | 'today' | 'last_7_days' | 'this_month' | 'overdue' | 'custom'
                    )
                  }
                  className="w-full"
                  aria-label="Date range"
                  options={[
                    { value: 'all', label: 'All Dates' },
                    { value: 'today', label: 'Today' },
                    { value: 'last_7_days', label: 'Last 7 Days' },
                    { value: 'this_month', label: 'This Month' },
                    { value: 'overdue', label: 'Overdue' },
                    { value: 'custom', label: 'Custom Range' },
                  ]}
                />
              </div>

              {draftDatePreset === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    aria-label="From date"
                    className="px-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs text-ink"
                  />
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    aria-label="To date"
                    className="px-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs text-ink"
                  />
                </div>
              )}

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-subtle border border-line cursor-pointer">
                <span className="text-xs font-semibold text-ink">Assigned to Me</span>
                <input
                  type="checkbox"
                  checked={draftAssignedToMe}
                  onChange={(e) => setDraftAssignedToMe(e.target.checked)}
                  className="h-4 w-4 accent-[var(--theme-brand)] rounded cursor-pointer"
                />
              </label>
            </div>

            <div className="px-4 py-3 border-t border-line bg-surface flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  resetAllFilters();
                  setShowMobileFilterSheet(false);
                }}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-muted hover:text-ink hover:bg-surface-hover border border-line cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter(draftCategoryFilter);
                  setStateFilter(draftStateFilter);
                  setSortBy(draftSortBy);
                  setDatePreset(draftDatePreset);
                  if (draftDatePreset === 'overdue') setDateField('dueDate');
                  setAssignedToMe(draftAssignedToMe);
                  setShowMobileFilterSheet(false);
                }}
                className="flex-1 py-2.5 rounded-xl text-xs font-semibold bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
