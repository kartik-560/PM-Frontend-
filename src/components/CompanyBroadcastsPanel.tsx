import React, { useMemo, useState } from 'react';
import {
  Megaphone,
  Plus,
  Send,
  Edit2,
  Trash2,
  Clock,
  Users,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  useCompanyRemindersQuery,
  useCompanyReminderMutations,
  useRolesQuery,
} from '../lib/queries.ts';
import {
  CompanyReminder,
  CompanyReminderPayload,
  CompanyReminderScheduleType,
  CompanyReminderTargetScope,
} from '../types.ts';

const WEEKDAYS: Array<{ value: number; short: string; label: string }> = [
  { value: 0, short: 'S', label: 'Sun' },
  { value: 1, short: 'M', label: 'Mon' },
  { value: 2, short: 'T', label: 'Tue' },
  { value: 3, short: 'W', label: 'Wed' },
  { value: 4, short: 'T', label: 'Thu' },
  { value: 5, short: 'F', label: 'Fri' },
  { value: 6, short: 'S', label: 'Sat' },
];

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
];

function formatDaysSummary(scheduleType: string, daysOfWeek: string): string {
  if (scheduleType === 'DAILY') return 'Daily';
  const nums = daysOfWeek
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    .sort((a, b) => a - b);
  if (nums.join(',') === '1,2,3,4,5') return 'Mon–Fri';
  if (nums.join(',') === '1,2,3,4,5,6') return 'Mon–Sat';
  if (nums.length === 7) return 'Daily';
  return nums.map((n) => WEEKDAYS[n]?.label || '').filter(Boolean).join(', ');
}

function formatRunTime(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function getStatusPillClass(status?: string | null): string {
  if (status === 'SENT') {
    return 'bg-[var(--theme-success-soft)] text-[var(--theme-success)] border-[var(--theme-success)]/30';
  }
  if (status === 'SKIPPED_LATE') {
    return 'bg-[var(--theme-warning-soft)] text-[var(--theme-warning)] border-[var(--theme-warning)]/30';
  }
  if (status === 'FAILED') {
    return 'bg-[var(--theme-danger-soft)] text-[var(--theme-danger)] border-[var(--theme-danger)]/30';
  }
  return 'bg-surface-subtle text-muted border-line';
}

export const CompanyBroadcastsPanel: React.FC = () => {
  const { currentUser, canManageCompanyReminders } = useAuth();
  const userId = currentUser?.id;

  const { data: reminders = [], isLoading, error } = useCompanyRemindersQuery(
    userId,
    canManageCompanyReminders
  );
  const { data: roles = [] } = useRolesQuery(userId, false);
  const {
    createMutation,
    updateMutation,
    toggleMutation,
    deleteMutation,
    testMutation,
  } = useCompanyReminderMutations(userId);

  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<CompanyReminder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CompanyReminder | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [scheduleType, setScheduleType] = useState<CompanyReminderScheduleType>('WEEKLY');
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const [timeOfDay, setTimeOfDay] = useState('09:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [targetScope, setTargetScope] = useState<CompanyReminderTargetScope>('ALL');
  const [targetRoleIds, setTargetRoleIds] = useState<string[]>([]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setTitle('');
    setMessage('');
    setScheduleType('WEEKLY');
    setSelectedDays([1, 2, 3, 4, 5, 6]);
    setTimeOfDay('09:00');
    setTimezone('Asia/Kolkata');
    setTargetScope('ALL');
    setTargetRoleIds([]);
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (item: CompanyReminder) => {
    setEditingItem(item);
    setTitle(item.title);
    setMessage(item.message);
    setScheduleType(item.scheduleType === 'DAILY' ? 'DAILY' : 'WEEKLY');
    const days = item.daysOfWeek
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    setSelectedDays(days.length > 0 ? days : [1, 2, 3, 4, 5, 6]);
    setTimeOfDay(item.timeOfDay || '09:00');
    setTimezone(item.timezone || 'Asia/Kolkata');
    setTargetScope(item.targetScope === 'ROLES' ? 'ROLES' : 'ALL');
    setTargetRoleIds(item.targetRoleIds || []);
    setFormError(null);
    setShowModal(true);
  };

  const toggleDay = (dayVal: number) => {
    setSelectedDays((prev) =>
      prev.includes(dayVal) ? prev.filter((d) => d !== dayVal) : [...prev, dayVal].sort((a, b) => a - b)
    );
  };

  const toggleRoleId = (roleId: string) => {
    setTargetRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !message.trim()) {
      setFormError('Title and message are required.');
      return;
    }
    if (scheduleType === 'WEEKLY' && selectedDays.length === 0) {
      setFormError('Select at least one weekday.');
      return;
    }
    if (targetScope === 'ROLES' && targetRoleIds.length === 0) {
      setFormError('Select at least one role for role-targeted broadcasts.');
      return;
    }

    const payload: CompanyReminderPayload = {
      title: title.trim(),
      message: message.trim(),
      scheduleType,
      timeOfDay,
      daysOfWeek: scheduleType === 'DAILY' ? '0,1,2,3,4,5,6' : selectedDays.join(','),
      timezone: timezone.trim() || 'Asia/Kolkata',
      targetScope,
      targetRoleIds: targetScope === 'ROLES' ? targetRoleIds : [],
    };

    try {
      if (editingItem) {
        await updateMutation.mutateAsync({ id: editingItem.id, payload });
        showToast('success', 'Company broadcast updated.');
      } else {
        await createMutation.mutateAsync(payload);
        showToast('success', 'Company broadcast scheduled.');
      }
      setShowModal(false);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save company broadcast.');
    }
  };

  const handleTest = async (item: CompanyReminder) => {
    try {
      await testMutation.mutateAsync(item.id);
      showToast('success', `Test broadcast sent to you for "${item.title}".`);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to send test broadcast.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      showToast('success', 'Broadcast deleted.');
      setDeleteTarget(null);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete broadcast.');
    }
  };

  const sortedRoles = useMemo(
    () => [...roles].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)),
    [roles]
  );

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-4">
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            toast.type === 'error'
              ? 'bg-[var(--theme-danger-soft)] border-[var(--theme-danger)]/30 text-[var(--theme-danger)]'
              : 'bg-[var(--theme-success-soft)] border-[var(--theme-success)]/30 text-[var(--theme-success)]'
          }`}
        >
          <span className="flex items-center gap-2">
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="crest-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base sm:text-lg font-bold text-ink flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-brand" />
            Company Broadcasts ({reminders.length})
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Scheduled workspace-wide or role-targeted reminders delivered via in-app popup, notification bell, and Web Push.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Broadcast
        </button>
      </div>

      {/* List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="crest-surface rounded-2xl p-4 animate-pulse space-y-2">
              <div className="h-4 w-1/3 bg-surface-subtle rounded" />
              <div className="h-3 w-2/3 bg-surface-subtle rounded" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-5 rounded-2xl bg-[var(--theme-danger-soft)] border border-[var(--theme-danger)]/30 text-xs text-[var(--theme-danger)]">
          {(error as Error).message || 'Failed to load company broadcasts.'}
        </div>
      ) : reminders.length === 0 ? (
        <div className="crest-surface rounded-2xl p-8 text-center space-y-2.5">
          <Megaphone className="w-9 h-9 text-muted mx-auto opacity-60" />
          <h3 className="font-display text-sm font-bold text-ink">No company broadcasts scheduled</h3>
          <p className="text-xs text-muted max-w-md mx-auto">
            Create recurring daily or weekly announcements (e.g., standup reminders, EOD updates, sprint reviews).
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {reminders.map((item) => {
            const scheduleSummary = `${item.timeOfDay} ${item.timezone} • ${formatDaysSummary(
              item.scheduleType,
              item.daysOfWeek
            )}`;
            const audienceLabel =
              item.targetScope === 'ROLES'
                ? item.targetRoleNames && item.targetRoleNames.length > 0
                  ? item.targetRoleNames.join(', ')
                  : `${item.targetRoleIds.length} Role(s)`
                : 'All Active Users';

            return (
              <div
                key={item.id}
                className={`crest-surface rounded-2xl p-4 flex flex-col justify-between gap-3 transition-opacity ${
                  item.isActive ? '' : 'opacity-75'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-bold text-ink truncate">{item.title}</h3>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                            item.isActive
                              ? 'bg-[var(--theme-success-soft)] text-[var(--theme-success)] border-[var(--theme-success)]/30'
                              : 'bg-surface-subtle text-muted border-line'
                          }`}
                        >
                          {item.isActive ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="text-xs text-muted mt-1 line-clamp-2">{item.message}</p>
                    </div>

                    {/* Active/Paused switch */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.isActive}
                      aria-label={`Toggle ${item.title}`}
                      disabled={toggleMutation.isPending}
                      onClick={() => toggleMutation.mutate(item.id)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors ${
                        item.isActive
                          ? 'bg-brand border-brand'
                          : 'bg-surface-subtle border-line-strong'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-[1px] ${
                          item.isActive ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-subtle border border-line">
                      <Clock className="w-3 h-3 text-brand" />
                      {scheduleSummary}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-subtle border border-line">
                      <Users className="w-3 h-3 text-accent" />
                      {audienceLabel}
                    </span>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
                  <div className="space-y-0.5 text-muted">
                    <div>
                      Next Run: <strong className="text-ink">{item.isActive ? formatRunTime(item.nextRunAt) : 'Paused'}</strong>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span>Last Run: {formatRunTime(item.lastRunAt)}</span>
                      {item.lastRunStatus && (
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${getStatusPillClass(
                            item.lastRunStatus
                          )}`}
                        >
                          {item.lastRunStatus}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={testMutation.isPending}
                      onClick={() => handleTest(item)}
                      className="px-2.5 py-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-hover text-ink text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      title="Send test broadcast to yourself"
                    >
                      <Send className="w-3 h-3 text-brand" />
                      Send Test
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="p-1.5 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-muted hover:text-ink cursor-pointer"
                      title="Edit broadcast"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="p-1.5 rounded-lg border border-line bg-surface-subtle hover:bg-[var(--theme-danger-soft)] text-muted hover:text-[var(--theme-danger)] cursor-pointer"
                      title="Delete broadcast"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full max-w-lg bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base sm:text-lg font-bold text-ink">
                {editingItem ? 'Edit Company Broadcast' : 'New Company Broadcast'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-xl hover:bg-surface-subtle text-muted hover:text-ink cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-xl bg-[var(--theme-danger-soft)] border border-[var(--theme-danger)]/30 text-xs text-[var(--theme-danger)]">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Title *</label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Daily Standup Update"
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface-subtle text-sm text-ink focus:outline-hidden focus:ring-1 focus:ring-brand"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink mb-1">Message *</label>
                <textarea
                  required
                  rows={3}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Broadcast message shown in popup, notification bell, and Web Push..."
                  className="w-full px-3 py-2 rounded-xl border border-line-strong bg-surface-subtle text-sm text-ink focus:outline-hidden focus:ring-1 focus:ring-brand"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Schedule Type</label>
                  <select
                    value={scheduleType}
                    onChange={(e) => setScheduleType(e.target.value as CompanyReminderScheduleType)}
                    className="w-full px-2.5 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink focus:outline-hidden focus:ring-1 focus:ring-brand"
                  >
                    <option value="WEEKLY">Weekly</option>
                    <option value="DAILY">Daily</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Time (24h)</label>
                  <input
                    type="time"
                    required
                    value={timeOfDay}
                    onChange={(e) => setTimeOfDay(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink focus:outline-hidden focus:ring-1 focus:ring-brand"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">Timezone</label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs text-ink focus:outline-hidden focus:ring-1 focus:ring-brand"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {scheduleType === 'WEEKLY' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-semibold text-ink">Days of Week</label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedDays([1, 2, 3, 4, 5])}
                        className="px-2 py-0.5 rounded-md border border-line bg-surface-subtle hover:bg-surface-hover text-[10px] font-semibold text-ink cursor-pointer"
                      >
                        Mon–Fri
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDays([1, 2, 3, 4, 5, 6])}
                        className="px-2 py-0.5 rounded-md border border-line bg-surface-subtle hover:bg-surface-hover text-[10px] font-semibold text-ink cursor-pointer"
                      >
                        Mon–Sat
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {WEEKDAYS.map((d) => {
                      const active = selectedDays.includes(d.value);
                      return (
                        <button
                          key={d.value}
                          type="button"
                          onClick={() => toggleDay(d.value)}
                          title={d.label}
                          className={`w-9 h-9 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-brand text-[var(--theme-on-brand)] border-brand'
                              : 'bg-surface-subtle text-muted border-line hover:text-ink'
                          }`}
                        >
                          {d.short}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-ink">Audience</label>
                <div className="inline-flex items-center gap-1 bg-surface-subtle p-1 rounded-xl border border-line">
                  {[
                    { id: 'ALL', label: 'All Active Users' },
                    { id: 'ROLES', label: 'Specific Roles' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTargetScope(opt.id as CompanyReminderTargetScope)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        targetScope === opt.id
                          ? 'bg-brand text-[var(--theme-on-brand)]'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {targetScope === 'ROLES' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {sortedRoles.map((r) => {
                      const checked = targetRoleIds.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => toggleRoleId(r.id)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            checked
                              ? 'bg-brand/15 text-brand border-brand/40'
                              : 'bg-surface-subtle text-muted border-line hover:text-ink'
                          }`}
                        >
                          {r.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-line-strong bg-surface-subtle text-xs font-semibold text-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="crest-btn-primary px-5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingItem ? 'Save Changes' : 'Schedule Broadcast'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-surface rounded-2xl p-5 border border-line shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-display text-base font-bold text-ink">Delete Company Broadcast?</h4>
            <p className="text-xs text-muted">
              Are you sure you want to delete <strong className="text-ink">{deleteTarget.title}</strong>? Scheduled deliveries will stop immediately.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-1.5 rounded-xl border border-line-strong text-xs font-semibold text-muted hover:text-ink cursor-pointer"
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
