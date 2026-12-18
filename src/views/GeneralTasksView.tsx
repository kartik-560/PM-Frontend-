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
  CheckCircle2,
  AlertTriangle,
  X,
  Loader2,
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
  High: 'bg-danger-soft text-danger border-danger/30',
  Normal: 'bg-surface-subtle text-ink border-line',
  Low: 'bg-surface-subtle text-muted border-line',
};

const STATE_OPTIONS: { value: TaskState; label: string }[] = [
  { value: 'Not started', label: 'Not started' },
  { value: 'In progress', label: 'In progress' },
  { value: 'Blocked', label: 'Blocked' },
  { value: 'Completed', label: 'Completed' },
];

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
  const [dateField, setDateField] = useState<'createdAt' | 'dueDate'>('createdAt');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'last_7_days' | 'this_month' | 'overdue' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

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
    state: stateFilter,
    category: categoryFilter,
    assignedToMe,
    dateField,
    datePreset,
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

  return (
    <div className="space-y-5 sm:space-y-6 pb-20 sm:pb-24 max-w-full">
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

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">General Tasks</h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            Management, Scrum coordination, and non-project operational work
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="crest-btn-primary w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 min-h-[44px] cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Task
        </button>
      </div>

      {/* Compact KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Total</span>
            <ClipboardList className="w-4 h-4 text-accent" />
          </div>
          <p className="text-2xl font-bold text-ink mt-1 tabular-nums">{kpis.total}</p>
        </div>
        <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>In Progress</span>
            <Clock className="w-4 h-4 text-accent" />
          </div>
          <p className="text-2xl font-bold text-ink mt-1 tabular-nums">{kpis.inProgress}</p>
        </div>
        <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Completed</span>
            <CheckCircle2 className="w-4 h-4 text-success" />
          </div>
          <p className="text-2xl font-bold text-ink mt-1 tabular-nums">{kpis.completed}</p>
        </div>
        <div className="crest-surface p-4 rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between text-xs text-muted font-medium">
            <span>Overdue</span>
            <AlertTriangle className="w-4 h-4 text-danger" />
          </div>
          <p className="text-2xl font-bold text-ink mt-1 tabular-nums">{kpis.overdue}</p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="crest-surface p-3.5 sm:p-4 rounded-2xl border border-line bg-surface space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* Search */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search general tasks..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand min-h-[42px]"
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-nowrap lg:items-center gap-2 shrink-0">
            {/* Category Dropdown */}
            <div className="w-full sm:w-44 lg:w-40 shrink-0">
              <SoftSelect
                value={categoryFilter}
                onChange={(val) => setCategoryFilter(val)}
                className="w-full [&>button]:min-h-[42px]"
                aria-label="Filter by category"
                options={[
                  { value: 'ALL', label: 'All Categories' },
                  ...GENERAL_CATEGORIES.map((c) => ({ value: c, label: c })),
                ]}
              />
            </div>

            {/* Date Field Dropdown */}
            <div className="w-full sm:w-36 lg:w-32 shrink-0">
              <SoftSelect
                value={dateField}
                onChange={(val) => setDateField(val as 'createdAt' | 'dueDate')}
                className="w-full [&>button]:min-h-[42px]"
                aria-label="Date filter field"
                options={[
                  { value: 'createdAt', label: 'Added Date' },
                  { value: 'dueDate', label: 'Due Date' },
                ]}
              />
            </div>

            {/* Date Preset Dropdown */}
            <div className="w-full sm:w-40 lg:w-36 shrink-0">
              <SoftSelect
                value={datePreset}
                onChange={(val) =>
                  setDatePreset(val as 'all' | 'today' | 'last_7_days' | 'this_month' | 'overdue' | 'custom')
                }
                className="w-full [&>button]:min-h-[42px]"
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
            </div>

            {/* Assigned to Me Toggle */}
            <button
              type="button"
              onClick={() => setAssignedToMe((prev) => !prev)}
              className={`w-full sm:w-auto px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors min-h-[42px] cursor-pointer flex items-center justify-center gap-1.5 shrink-0 border whitespace-nowrap ${
                assignedToMe
                  ? 'bg-brand text-[var(--theme-on-brand)] border-brand shadow-2xs'
                  : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              Assigned to Me
            </button>
          </div>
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
              className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand min-h-[38px]"
            />
            <span className="text-xs text-muted">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className="px-3 py-1.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-hidden focus:border-brand min-h-[38px]"
            />
          </div>
        )}

        {/* Status Pills + Reset */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center sm:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {[
              { id: 'ALL', label: 'All' },
              { id: 'Not started', label: 'Not Started' },
              { id: 'In progress', label: 'In Progress' },
              { id: 'Blocked', label: 'Blocked' },
              { id: 'Completed', label: 'Completed' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStateFilter(pill.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors min-h-[36px] cursor-pointer shrink-0 border ${
                  stateFilter === pill.id
                    ? 'bg-brand text-[var(--theme-on-brand)] border-brand shadow-2xs'
                    : 'bg-surface-subtle hover:bg-surface-hover border-line text-muted hover:text-ink'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {(searchQuery ||
            stateFilter !== 'ALL' ||
            categoryFilter !== 'ALL' ||
            assignedToMe ||
            datePreset !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStateFilter('ALL');
                setCategoryFilter('ALL');
                setAssignedToMe(false);
                setDateField('createdAt');
                setDatePreset('all');
                setFromDate('');
                setToDate('');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-accent hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
            >
              Reset
            </button>
          )}
        </div>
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
      ) : tasks.length === 0 ? (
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
                  <th className="py-3 px-4">Task</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Assignee</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Priority</th>
                  <th className="py-3 px-3 text-right">Hours</th>
                  <th className="py-3 px-3">Due Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {tasks.map((task) => {
                  const overdue = isTaskOverdue(task);
                  return (
                    <tr key={task.id} className="hover:bg-surface-hover/50 transition-colors">
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-ink">{task.title}</span>
                          {task.frequency && task.frequency !== 'ONE_TIME' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent border border-accent/25">
                              {task.frequency === 'DAILY'
                                ? `Daily${task.dailyHours ? ` · ${task.dailyHours}h/d` : ''}`
                                : 'Weekly'}
                            </span>
                          )}
                          {task.isPrivate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-subtle border border-line text-muted">
                              <Lock className="w-2.5 h-2.5" />
                              Private
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-[11px] text-muted mt-0.5 line-clamp-1">{task.description}</p>
                        )}
                        {task.createdAt && formatAddedDateTime(task.createdAt) && (
                          <span
                            className="inline-flex items-center gap-1.5 mt-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-accent-soft text-ink border border-accent-border whitespace-nowrap"
                            title={new Date(task.createdAt).toLocaleString()}
                          >
                            <Clock className="w-3 h-3 text-accent shrink-0" />
                            <span>Added {formatAddedDateTime(task.createdAt)}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-accent-soft text-accent border border-accent/20">
                          {task.category || 'General'}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-ink">
                        {task.assignee ? (
                          <span className="font-medium">{task.assignee.name}</span>
                        ) : (
                          <span className="text-muted italic">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 w-40">
                        <SoftSelect
                          value={task.state}
                          disabled={updatingStateId === task.id || !canModifyTask(task)}
                          onChange={(val) => handleQuickStateChange(task, val as TaskState)}
                          options={STATE_OPTIONS}
                          aria-label={`Status for ${task.title}`}
                        />
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            PRIORITY_BADGE[task.priority] || PRIORITY_BADGE.Normal
                          }`}
                        >
                          {task.priority}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums text-ink font-medium">
                        {task.plannedHours}h
                      </td>
                      <td className="py-3.5 px-3 tabular-nums">
                        <span className={overdue ? 'text-danger font-semibold' : 'text-muted'}>
                          {toDateInputValue(task.plannedEnd)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canModifyTask(task) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(task)}
                              className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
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
                              className="p-2 rounded-lg text-muted hover:text-danger hover:bg-danger-soft transition-colors cursor-pointer disabled:opacity-50"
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
            {tasks.map((task) => {
              const overdue = isTaskOverdue(task);
              return (
                <div
                  key={task.id}
                  className="p-4 space-y-3 md:rounded-xl md:border md:border-line md:bg-surface-subtle/40 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold text-ink break-words">{task.title}</h3>
                          {task.frequency && task.frequency !== 'ONE_TIME' && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent border border-accent/25 shrink-0">
                              {task.frequency === 'DAILY'
                                ? `Daily${task.dailyHours ? ` · ${task.dailyHours}h/d` : ''}`
                                : 'Weekly'}
                            </span>
                          )}
                          {task.isPrivate && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-subtle border border-line text-muted shrink-0">
                              <Lock className="w-2.5 h-2.5" />
                              Private
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <p className="text-xs text-muted line-clamp-2">{task.description}</p>
                        )}
                        {task.createdAt && formatAddedDateTime(task.createdAt) && (
                          <span
                            className="inline-flex items-center gap-1.5 mt-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-accent-soft text-ink border border-accent-border whitespace-nowrap"
                            title={new Date(task.createdAt).toLocaleString()}
                          >
                            <Clock className="w-3 h-3 text-accent shrink-0" />
                            <span>Added {formatAddedDateTime(task.createdAt)}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {canModifyTask(task) && (
                          <button
                            type="button"
                            onClick={() => openEditModal(task)}
                            aria-label={`Edit ${task.title}`}
                            className="p-2 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                        {canDeleteCurrentTask(task) && (
                          <button
                            type="button"
                            disabled={deletingId === task.id}
                            onClick={() => handleDeleteTask(task)}
                            aria-label={`Delete ${task.title}`}
                            className="p-2 rounded-lg text-muted hover:text-danger hover:bg-danger-soft cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center flex-wrap gap-2 text-[11px]">
                      <span className="px-2.5 py-0.5 rounded-full bg-accent-soft text-accent font-medium border border-accent/20">
                        {task.category || 'General'}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-semibold border ${
                          PRIORITY_BADGE[task.priority] || PRIORITY_BADGE.Normal
                        }`}
                      >
                        {task.priority}
                      </span>
                      <span className="text-muted flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {task.plannedHours}h
                      </span>
                      <span className={`flex items-center gap-1 tabular-nums ${overdue ? 'text-danger font-semibold' : 'text-muted'}`}>
                        <Calendar className="w-3 h-3" />
                        {toDateInputValue(task.plannedEnd)}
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
    </div>
  );
};
