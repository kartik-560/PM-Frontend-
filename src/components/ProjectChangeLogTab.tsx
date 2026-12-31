import React, { useEffect, useMemo, useState } from 'react';
import {
  History,
  ArrowRight,
  Calendar,
  Search,
  Download,
  Copy,
  Check,
  ChevronDown,
  ChevronRight,
  User as UserIcon,
} from 'lucide-react';
import { ChangeLogItem } from '../types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useProjectChangeLogQuery } from '../lib/queries.ts';
import { addDaysToDayString, getLocalTodayString, toLocalDayString } from '../utils/taskDateFilter.ts';

type DateFilterPreset = 'TODAY' | 'LAST_7_DAYS' | 'LAST_30_DAYS' | 'CUSTOM_RANGE' | 'ALL_TIME';
type CategoryFilter = 'ALL' | 'STATUS' | 'CHARTER' | 'TASKS' | 'BUDGET';
type EventTone = 'delete' | 'create' | 'override' | 'update';

interface ProjectChangeLogTabProps {
  projectId: string;
  projectName: string;
  initialCategoryFilter?: CategoryFilter;
}

const CUID_LIKE_RE = /^c[a-z0-9]{20,}$/i;

function isRawId(val?: string | null): boolean {
  return Boolean(val && CUID_LIKE_RE.test(val.trim()));
}

function resolveActorName(item: ChangeLogItem): string {
  if (item.actorName && !isRawId(item.actorName)) return item.actorName;
  if (item.changedBy && !isRawId(item.changedBy)) return item.changedBy;
  if (item.actorId && !isRawId(item.actorId)) return item.actorId;
  const raw = item.actorId || item.changedBy;
  return raw ? `Unknown User (ID: ${raw.slice(0, 8)}…)` : 'System';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function classifyEvent(item: ChangeLogItem): {
  entityLabel: string;
  actionLabel: string;
  tone: EventTone;
  category: CategoryFilter;
} {
  const actionRaw = (item.action || '').toUpperCase();
  const entityRaw = (item.entityType || '').toUpperCase();
  const whatRaw = (item.what || '').toUpperCase();
  const toRaw = (item.toValue || '').trim().toUpperCase();

  let entityLabel = 'Project';
  let category: CategoryFilter = 'CHARTER';
  if (entityRaw.includes('STATUS') || actionRaw.includes('STATUS_OVERRIDE')) {
    entityLabel = 'Status';
    category = 'STATUS';
  } else if (entityRaw.includes('TASK') || actionRaw.includes('TASK')) {
    entityLabel = 'Task';
    category = 'TASKS';
  } else if (entityRaw.includes('BUDGET') || actionRaw.includes('SPEND') || whatRaw.includes('BUDGET')) {
    entityLabel = 'Budget';
    category = 'BUDGET';
  } else if (
    entityRaw.includes('PROJECT') ||
    actionRaw.includes('CHARTER') ||
    actionRaw.includes('OWNERSHIP') ||
    actionRaw.includes('PROJECT_CREATED')
  ) {
    entityLabel = 'Charter';
    category = 'CHARTER';
  }

  let actionLabel = 'Updated';
  let tone: EventTone = 'update';
  if (actionRaw.includes('DELETE') || actionRaw.includes('REMOVE') || toRaw === 'DELETED') {
    actionLabel = 'Deleted';
    tone = 'delete';
  } else if (actionRaw.includes('CREATE') || actionRaw.includes('ADD')) {
    actionLabel = 'Created';
    tone = 'create';
  } else if (actionRaw.includes('OVERRIDE')) {
    actionLabel = 'Overridden';
    tone = 'override';
  } else if (actionRaw.includes('TRANSFER')) {
    actionLabel = 'Transferred';
    tone = 'update';
  } else if (actionRaw.includes('SPEND')) {
    actionLabel = 'Recorded';
    tone = 'update';
  }

  return { entityLabel, actionLabel, tone, category };
}

const TONE_STYLES: Record<EventTone, { badge: string; dot: string }> = {
  delete: {
    badge:
      'bg-rose-50 text-rose-700 border-rose-200 [[data-theme="dark"]_&]:bg-rose-500/15 [[data-theme="dark"]_&]:text-rose-300 [[data-theme="dark"]_&]:border-rose-500/30',
    dot: 'bg-rose-500',
  },
  create: {
    badge:
      'bg-emerald-50 text-emerald-700 border-emerald-200 [[data-theme="dark"]_&]:bg-emerald-500/15 [[data-theme="dark"]_&]:text-emerald-300 [[data-theme="dark"]_&]:border-emerald-500/30',
    dot: 'bg-emerald-500',
  },
  override: {
    badge:
      'bg-amber-50 text-amber-800 border-amber-200 [[data-theme="dark"]_&]:bg-amber-500/15 [[data-theme="dark"]_&]:text-amber-300 [[data-theme="dark"]_&]:border-amber-500/30',
    dot: 'bg-amber-500',
  },
  update: {
    badge:
      'bg-blue-50 text-blue-700 border-blue-200 [[data-theme="dark"]_&]:bg-blue-500/15 [[data-theme="dark"]_&]:text-blue-300 [[data-theme="dark"]_&]:border-blue-500/30',
    dot: 'bg-blue-500',
  },
};

function formatDayHeader(dayStr: string): string {
  const [y, m, d] = dayStr.split('-').map(Number);
  if (!y || !m || !d) return dayStr;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatRangeShort(startStr: string, endStr: string): string {
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = endStr.split('-').map(Number);
  const s = new Date(sy, (sm || 1) - 1, sd || 1);
  const e = new Date(ey, (em || 1) - 1, ed || 1);
  const sameYear = sy === ey;
  const startFmt = s.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endFmt = e.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return startStr === endStr ? endFmt : `${startFmt} – ${endFmt}`;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (isNaN(diffMs)) return '';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks}w ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

function formatTimestampWithTz(iso: string): string {
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function formatShortTimeWithTz(iso: string): string {
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const ProjectChangeLogTab: React.FC<ProjectChangeLogTabProps> = ({
  projectId,
  projectName,
  initialCategoryFilter = 'ALL',
}) => {
  const { currentUser } = useAuth();
  const {
    data,
    isLoading: loading,
    error: changelogErr,
  } = useProjectChangeLogQuery(projectId, currentUser?.id);
  const error = changelogErr ? (changelogErr as Error).message : null;

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>(initialCategoryFilter);

  useEffect(() => {
    setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('LAST_30_DAYS');
  const [customStart, setCustomStart] = useState<string>(() => addDaysToDayString(getLocalTodayString(), -29));
  const [customEnd, setCustomEnd] = useState<string>(() => getLocalTodayString());
  const [actorFilter, setActorFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(25);

  const entries: ChangeLogItem[] = useMemo(() => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray((data as any).changeLogs)) {
      const logs = (data as any).changeLogs || [];
      const statusOverrides = ((data as any).statusOverrides || []).map((s: any) => ({
        id: s.id,
        projectId: s.projectId,
        what: 'Status Override',
        fromValue: s.fromStatus,
        toValue: s.toStatus,
        actorId: s.overriddenBy,
        actorName: s.user?.name || null,
        actorRole: s.user?.role || null,
        entityType: 'STATUS_OVERRIDE',
        entityId: s.projectId,
        action: 'STATUS_OVERRIDE',
        details: s.reason,
        changedBy: s.user?.name || null,
        createdAt: s.createdAt,
      }));
      return [...logs, ...statusOverrides].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return [];
  }, [data]);

  const actorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of entries) {
      const name = resolveActorName(item);
      const key = item.actorId || name;
      if (!map.has(key)) map.set(key, name);
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [entries]);

  const todayStr = getLocalTodayString();
  const resolvedRange = useMemo(() => {
    if (datePreset === 'TODAY') return { start: todayStr, end: todayStr };
    if (datePreset === 'LAST_7_DAYS') return { start: addDaysToDayString(todayStr, -6), end: todayStr };
    if (datePreset === 'LAST_30_DAYS') return { start: addDaysToDayString(todayStr, -29), end: todayStr };
    if (datePreset === 'CUSTOM_RANGE') {
      const s = customStart || todayStr;
      const e = customEnd || todayStr;
      return s <= e ? { start: s, end: e } : { start: e, end: s };
    }
    return null;
  }, [datePreset, customStart, customEnd, todayStr]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((item) => {
      const meta = classifyEvent(item);
      if (categoryFilter !== 'ALL' && meta.category !== categoryFilter) {
        return false;
      }

      if (actorFilter !== 'ALL') {
        const actorKey = item.actorId || resolveActorName(item);
        if (actorKey !== actorFilter) return false;
      }

      if (resolvedRange) {
        const entryDay = toLocalDayString(item.createdAt);
        if (!entryDay || entryDay < resolvedRange.start || entryDay > resolvedRange.end) {
          return false;
        }
      }

      if (q) {
        const actorName = resolveActorName(item).toLowerCase();
        const title = (item.what || item.action || '').toLowerCase();
        const details = (item.details || '').toLowerCase();
        const refId = (item.entityId || item.id || '').toLowerCase();
        if (!actorName.includes(q) && !title.includes(q) && !details.includes(q) && !refId.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [entries, categoryFilter, actorFilter, resolvedRange, searchQuery]);

  const pagedEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount]
  );

  const groupedByDay = useMemo(() => {
    const groups: Array<{ day: string; label: string; items: ChangeLogItem[] }> = [];
    const indexMap = new Map<string, number>();
    for (const item of pagedEntries) {
      const day = toLocalDayString(item.createdAt) || 'Unknown';
      const idx = indexMap.get(day);
      if (idx === undefined) {
        indexMap.set(day, groups.length);
        groups.push({ day, label: day === 'Unknown' ? 'Unknown Date' : formatDayHeader(day), items: [item] });
      } else {
        groups[idx].items.push(item);
      }
    }
    return groups;
  }, [pagedEntries]);

  const handleCopyRef = (e: React.MouseEvent, refVal: string, key: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(refVal);
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1800);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportCsv = () => {
    const headers = [
      'Timestamp',
      'Entity',
      'Action',
      'Event',
      'Previous Value',
      'New Value',
      'Details',
      'Recorded By',
      'Actor Role',
      'Actor ID',
      'Reference ID',
    ];
    const rows = filteredEntries.map((item) => {
      const meta = classifyEvent(item);
      return [
        formatTimestampWithTz(item.createdAt),
        meta.entityLabel,
        meta.actionLabel,
        item.what || item.action || '',
        item.fromValue || '',
        item.toValue || '',
        item.details || '',
        resolveActorName(item),
        item.actorRole || '',
        item.actorId || '',
        item.entityId || item.id,
      ]
        .map(escapeCsvCell)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${safeName || 'project'}-changelog-${todayStr}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasActiveFilters =
    categoryFilter !== 'ALL' ||
    actorFilter !== 'ALL' ||
    searchQuery.trim() !== '' ||
    datePreset !== 'ALL_TIME';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
        <div className="min-w-0">
          <h3 className="font-display font-bold text-sm sm:text-base text-ink">Governance Change Log</h3>
          <p className="text-xs text-muted">
            Immutable audit trail of status overrides, charter adjustments, budget updates, and task changes
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredEntries.length === 0}
          className="px-3.5 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 min-h-[38px]"
        >
          <Download className="w-3.5 h-3.5 text-brand" />
          Export CSV
        </button>
      </div>

      {/* Unified Filter & Search Toolbar */}
      <div className="crest-surface rounded-2xl p-3 space-y-2.5">
        {/* Row 1: Search + Actor + Category Segmented Pills */}
        <div className="flex flex-col lg:flex-row lg:items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(25);
              }}
              placeholder="Search event title, actor, or Ref ID..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink placeholder:text-muted focus:outline-hidden focus:ring-1 focus:ring-brand min-h-[36px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Actor Dropdown */}
            <div className="relative">
              <select
                value={actorFilter}
                onChange={(e) => {
                  setActorFilter(e.target.value);
                  setVisibleCount(25);
                }}
                aria-label="Filter by recorded by actor"
                className="pl-2.5 pr-7 py-1.5 rounded-xl bg-surface-subtle border border-line text-xs font-medium text-ink focus:outline-hidden focus:ring-1 focus:ring-brand min-h-[36px] cursor-pointer"
              >
                <option value="ALL">All Actors ({actorOptions.length})</option>
                {actorOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Category Segmented Pills */}
            <div className="inline-flex flex-wrap items-center gap-1 bg-surface-subtle p-1 rounded-xl border border-line">
              {[
                { id: 'ALL', label: 'All Events' },
                { id: 'STATUS', label: 'Status Overrides' },
                { id: 'CHARTER', label: 'Charter' },
                { id: 'TASKS', label: 'Tasks' },
                { id: 'BUDGET', label: 'Budget' },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(pill.id as CategoryFilter);
                    setVisibleCount(25);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    categoryFilter === pill.id
                      ? 'bg-brand text-[var(--theme-on-brand)] shadow-2xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Time Range Pills + Resolved Date Range + Explicit Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted mr-0.5">
              <Calendar className="w-3.5 h-3.5 text-brand" />
              Range:
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 bg-surface-subtle p-1 rounded-xl border border-line">
              {[
                { id: 'TODAY', label: 'Today' },
                { id: 'LAST_7_DAYS', label: 'Last 7 Days' },
                { id: 'LAST_30_DAYS', label: 'Last 30 Days' },
                { id: 'CUSTOM_RANGE', label: 'Custom Range' },
                { id: 'ALL_TIME', label: 'All Time' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setDatePreset(opt.id as DateFilterPreset);
                    setVisibleCount(25);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    datePreset === opt.id
                      ? 'bg-brand text-[var(--theme-on-brand)] shadow-2xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {datePreset === 'CUSTOM_RANGE' && (
              <div className="inline-flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => {
                    setCustomStart(e.target.value);
                    setVisibleCount(25);
                  }}
                  aria-label="Start date"
                  className="px-2 py-1 rounded-lg text-[11px] font-medium bg-surface border border-line-strong text-ink focus:outline-hidden focus:ring-1 focus:ring-brand min-h-[30px]"
                />
                <span className="text-[11px] text-muted">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => {
                    setCustomEnd(e.target.value);
                    setVisibleCount(25);
                  }}
                  aria-label="End date"
                  className="px-2 py-1 rounded-lg text-[11px] font-medium bg-surface border border-line-strong text-ink focus:outline-hidden focus:ring-1 focus:ring-brand min-h-[30px]"
                />
              </div>
            )}

            {resolvedRange && (
              <span className="text-[11px] font-medium text-muted px-2 py-0.5 rounded-md bg-surface-subtle border border-line/70">
                {formatRangeShort(resolvedRange.start, resolvedRange.end)}
              </span>
            )}
          </div>

          <span className="text-[11px] text-muted tabular-nums">
            {filteredEntries.length} {filteredEntries.length === 1 ? 'event' : 'events'} matching filters ({entries.length} total)
          </span>
        </div>
      </div>

      {/* Timeline Content */}
      {loading ? (
        <div className="py-16 text-center text-xs text-muted">Loading project audit entries...</div>
      ) : error ? (
        <div className="p-6 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B] text-center">
          {error}
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="p-8 sm:p-10 rounded-2xl bg-surface border border-line text-center space-y-2.5">
          <History className="w-9 h-9 text-line-strong mx-auto" />
          <h4 className="font-display font-bold text-sm text-ink">No audit events found</h4>
          <p className="text-xs text-muted max-w-md mx-auto">
            {entries.length > 0
              ? 'No audit events match the active search, actor, category, or date range filters.'
              : 'Audit records will appear automatically when governance actions or charter updates occur.'}
          </p>
          {entries.length > 0 && hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('ALL');
                setActorFilter('ALL');
                setSearchQuery('');
                setDatePreset('ALL_TIME');
              }}
              className="mt-1 px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-line-strong bg-surface-subtle hover:bg-surface-hover text-ink cursor-pointer"
            >
              Show All Time ({entries.length})
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDay.map((group) => (
            <div key={group.day} className="space-y-1.5">
              {/* Date Group Header */}
              <div className="sticky top-0 z-10 flex items-center justify-between px-2 py-1 bg-canvas/90 backdrop-blur-xs border-b border-line/80">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  {group.label}
                </span>
                <span className="text-[10px] text-muted tabular-nums">
                  {group.items.length} {group.items.length === 1 ? 'event' : 'events'}
                </span>
              </div>

              {/* Compact Expandable Rows */}
              <div className="crest-surface rounded-2xl divide-y divide-line overflow-hidden">
                {group.items.map((item) => {
                  const meta = classifyEvent(item);
                  const toneStyle = TONE_STYLES[meta.tone];
                  const actorName = resolveActorName(item);
                  const isExpanded = Boolean(expandedIds[item.id]);
                  const fullRef = item.entityId || item.id;
                  const shortRef = fullRef.slice(0, 8);
                  const fullTime = formatTimestampWithTz(item.createdAt);
                  const shortTime = formatShortTimeWithTz(item.createdAt);
                  const relTime = formatRelativeTime(item.createdAt);

                  const isDeletion = meta.tone === 'delete';
                  const hasEditDiff = !isDeletion && Boolean(item.fromValue && item.toValue);

                  return (
                    <div key={item.id} className="transition-colors">
                      {/* Collapsed Summary Row */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleExpand(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleExpand(item.id);
                          }
                        }}
                        className="px-3.5 py-2.5 hover:bg-surface-hover/50 cursor-pointer flex flex-col lg:flex-row lg:items-center justify-between gap-2"
                      >
                        {/* Left: Indicator + Entity/Action Badges + Title + Concise Summary */}
                        <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap sm:flex-nowrap">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${toneStyle.dot}`} />

                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-surface-subtle border border-line text-muted shrink-0">
                            {meta.entityLabel}
                          </span>

                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${toneStyle.badge}`}
                          >
                            {meta.actionLabel}
                          </span>

                          <span className="text-xs font-semibold text-ink truncate">
                            {item.what || item.action || 'Project Modification'}
                          </span>

                          {isDeletion && item.fromValue && (
                            <span className="text-[11px] text-rose-700 [[data-theme='dark']_&]:text-rose-300 truncate">
                              (was: {item.fromValue})
                            </span>
                          )}

                          {hasEditDiff && (
                            <span className="inline-flex items-center gap-1 text-[11px] bg-surface-subtle px-2 py-0.5 rounded-md border border-line truncate max-w-[260px]">
                              <span className="text-muted line-through truncate">{item.fromValue}</span>
                              <ArrowRight className="w-3 h-3 text-muted shrink-0" />
                              <span className="text-ink font-semibold truncate">{item.toValue}</span>
                            </span>
                          )}

                          {!isDeletion && !hasEditDiff && item.details && (
                            <span className="text-[11px] text-muted truncate hidden sm:inline">
                              {item.details}
                            </span>
                          )}
                        </div>

                        {/* Right: Actor + Timestamp w/ TZ + Copyable Ref ID + Expand Chevron */}
                        <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0 text-[11px] text-muted pl-4 lg:pl-0">
                          <span
                            className="inline-flex items-center gap-1.5 text-ink font-medium truncate max-w-[160px]"
                            title={`${actorName}${item.actorRole ? ` (${item.actorRole})` : ''}${item.actorId ? ` · ID: ${item.actorId}` : ''}`}
                          >
                            <span className="w-5 h-5 rounded-full bg-brand/15 text-brand text-[9px] font-bold inline-flex items-center justify-center shrink-0">
                              {getInitials(actorName)}
                            </span>
                            <span className="truncate">{actorName}</span>
                          </span>

                          <span
                            className="tabular-nums whitespace-nowrap"
                            title={`${fullTime}${relTime ? ` (${relTime})` : ''}`}
                          >
                            {shortTime}
                            {relTime && <span className="text-muted/80 hidden xl:inline"> · {relTime}</span>}
                          </span>

                          <button
                            type="button"
                            onClick={(e) => handleCopyRef(e, fullRef, `row-${item.id}`)}
                            title={`Copy Reference ID: ${fullRef}`}
                            className="inline-flex items-center gap-1 font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-surface-subtle border border-line hover:border-line-strong text-muted hover:text-ink cursor-pointer"
                          >
                            {copiedId === `row-${item.id}` ? (
                              <>
                                <Check className="w-2.5 h-2.5 text-emerald-600" />
                                <span className="text-emerald-600 font-sans font-semibold">Copied</span>
                              </>
                            ) : (
                              <>
                                <span>{shortRef}</span>
                                <Copy className="w-2.5 h-2.5" />
                              </>
                            )}
                          </button>

                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" />
                          )}
                        </div>
                      </div>

                      {/* Expanded Audit Details */}
                      {isExpanded && (
                        <div className="px-4 py-3 bg-surface-subtle/50 border-t border-line/70 space-y-2.5 text-xs">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                                Recorded By
                              </span>
                              <div className="flex items-center gap-2 text-ink">
                                <UserIcon className="w-3.5 h-3.5 text-brand shrink-0" />
                                <span className="font-semibold">{actorName}</span>
                                {item.actorRole && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-surface border border-line text-muted">
                                    {item.actorRole}
                                  </span>
                                )}
                              </div>
                              {item.actorId && (
                                <div className="text-[10px] font-mono text-muted">
                                  Actor ID: {item.actorId}
                                </div>
                              )}
                            </div>

                            <div className="space-y-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                                Timestamp &amp; Reference
                              </span>
                              <div className="text-ink tabular-nums">
                                {fullTime} {relTime ? `(${relTime})` : ''}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-mono text-muted break-all">
                                  Ref: {fullRef}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => handleCopyRef(e, fullRef, `exp-${item.id}`)}
                                  className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-surface border border-line hover:border-line-strong text-muted hover:text-ink cursor-pointer shrink-0"
                                >
                                  {copiedId === `exp-${item.id}` ? (
                                    <>
                                      <Check className="w-2.5 h-2.5 text-emerald-600" />
                                      <span>Copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-2.5 h-2.5" />
                                      <span>Copy</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          {(item.fromValue || item.toValue) && (
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                                {isDeletion ? 'Removed Snapshot' : 'Before / After'}
                              </span>
                              {isDeletion ? (
                                <div className="p-2 rounded-xl bg-rose-50/70 [[data-theme='dark']_&]:bg-rose-500/10 border border-rose-200/80 [[data-theme='dark']_&]:border-rose-500/25 text-rose-800 [[data-theme='dark']_&]:text-rose-200 text-xs">
                                  Removed: {item.fromValue || item.what || 'Item'}
                                </div>
                              ) : (
                                <div className="flex flex-wrap items-center gap-2 p-2 rounded-xl bg-surface border border-line font-mono text-[11px]">
                                  <span className="text-muted line-through">{item.fromValue || '—'}</span>
                                  <ArrowRight className="w-3.5 h-3.5 text-muted shrink-0" />
                                  <span className="text-ink font-semibold">{item.toValue || '—'}</span>
                                </div>
                              )}
                            </div>
                          )}

                          {item.details && (
                            <div className="space-y-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                                Audit Details / Justification
                              </span>
                              <p className="text-xs text-ink leading-relaxed bg-surface p-2.5 rounded-xl border border-line break-words">
                                {item.details}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {filteredEntries.length > visibleCount && (
            <div className="flex items-center justify-between pt-2 text-xs text-muted">
              <span className="tabular-nums">
                Showing 1–{pagedEntries.length} of {filteredEntries.length} matching events
              </span>
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 25)}
                className="px-4 py-2 rounded-xl border border-line-strong bg-surface hover:bg-surface-subtle text-ink font-semibold cursor-pointer"
              >
                Load More ({filteredEntries.length - pagedEntries.length} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
