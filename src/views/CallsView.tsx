import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Loader2,
  Phone,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, callApiUrl } from '../lib/api.ts';
import { useCall } from '../context/CallContext.tsx';
import { useDebounce } from '../lib/useDebounce.ts';
import type { CallDirectoryMember } from '../components/AddCallMemberModal.tsx';
import { getAvatarColorClass } from '../utils/avatarColors.ts';

function getInitials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface CallHistoryParticipant {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: string;
  deletedAt: string | null;
  direction: string;
  outcome: string;
}

interface CallHistoryItem {
  id: string;
  callId: string;
  type: 'DIRECT' | 'GROUP';
  groupName: string | null;
  status: string;
  startedAt: string;
  connectedAt: string | null;
  endedAt: string | null;
  durationSec: number;
  myDirection: 'OUTGOING' | 'INCOMING';
  myOutcome: string;
  invitedAt: string;
  otherParticipants: CallHistoryParticipant[];
}

function formatCallDuration(sec: number): string {
  if (!sec || sec <= 0) return '';
  if (sec < 60) return `${sec}s`;
  const hours = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hours === 0) {
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }
  const parts = [`${hours}h`];
  if (mins > 0) parts.push(`${mins}m`);
  if (rem > 0) parts.push(`${rem}s`);
  return parts.join(' ');
}

function formatHistoryTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleString([], {
    day: '2-digit',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function getCallOutcomeMeta(item: CallHistoryItem): {
  label: string;
  icon: React.ReactNode;
  badgeClass: string;
} {
  if (item.myOutcome === 'MISSED') {
    return {
      label: 'Missed',
      icon: <PhoneMissed className="w-3.5 h-3.5" />,
      badgeClass: 'bg-danger-soft text-danger',
    };
  }
  if (item.myOutcome === 'DECLINED') {
    return {
      label: 'Declined',
      icon: <PhoneOff className="w-3.5 h-3.5" />,
      badgeClass: 'bg-danger-soft text-danger',
    };
  }
  if (item.myOutcome === 'BUSY') {
    return {
      label: 'Busy',
      icon: <PhoneOff className="w-3.5 h-3.5" />,
      badgeClass: 'bg-amber-500/15 text-amber-600',
    };
  }
  if (item.myOutcome === 'CANCELLED') {
    return {
      label: 'Cancelled',
      icon: <ArrowUpRight className="w-3.5 h-3.5" />,
      badgeClass: 'bg-surface-subtle text-muted',
    };
  }
  if (item.myOutcome === 'INTERRUPTED') {
    return {
      label: 'Interrupted',
      icon: <AlertTriangle className="w-3.5 h-3.5" />,
      badgeClass: 'bg-amber-500/15 text-amber-600',
    };
  }
  if (item.myDirection === 'OUTGOING') {
    return {
      label: 'Outgoing',
      icon: <ArrowUpRight className="w-3.5 h-3.5" />,
      badgeClass: 'bg-brand/10 text-brand',
    };
  }
  return {
    label: 'Incoming',
    icon: <ArrowDownLeft className="w-3.5 h-3.5" />,
    badgeClass: 'bg-emerald-500/10 text-emerald-600',
  };
}

export const CallsView: React.FC = () => {
  const { callStatus, historyVersion, startCompanyCall } = useCall();
  const [members, setMembers] = useState<CallDirectoryMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [presenceFilter, setPresenceFilter] = useState<'all' | 'online'>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState<number>(10);
  const [pagination, setPagination] = useState({
    total: 0,
    totalAll: 0,
    onlineCount: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
  });

  const [groupMode, setGroupMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedNamesMap, setSelectedNamesMap] = useState<Record<string, string>>({});
  const [groupTitle, setGroupTitle] = useState('');

  // Persistent Call History state
  const [historyFilter, setHistoryFilter] = useState<'all' | 'missed'>('all');
  const [historyItems, setHistoryItems] = useState<CallHistoryItem[]>([]);
  const [historyNextCursor, setHistoryNextCursor] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [deletingCallIds, setDeletingCallIds] = useState<Record<string, boolean>>({});
  const prevCallStatusRef = useRef(callStatus);

  const loadDirectory = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(currentPage),
          limit: String(perPage),
          presence: presenceFilter,
        });
        if (debouncedSearch.trim()) {
          params.set('search', debouncedSearch.trim());
        }
        const res = await apiFetch(callApiUrl(`/api/calls/directory?${params.toString()}`));
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load company call directory');
        }
        setMembers(Array.isArray(data.members) ? data.members : []);
        if (data.pagination) {
          setPagination({
            total: Number(data.pagination.total ?? 0),
            totalAll: Number(data.pagination.totalAll ?? 0),
            onlineCount: Number(data.pagination.onlineCount ?? 0),
            page: Number(data.pagination.page ?? currentPage),
            limit: Number(data.pagination.limit ?? perPage),
            totalPages: Math.max(1, Number(data.pagination.totalPages ?? 1)),
          });
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to load company call directory');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [currentPage, debouncedSearch, perPage, presenceFilter]
  );

  useEffect(() => {
    void loadDirectory(false);
  }, [loadDirectory]);

  const loadHistory = useCallback(
    async (opts?: { cursor?: string | null; append?: boolean; silent?: boolean }) => {
      const append = Boolean(opts?.append);
      if (append) {
        setHistoryLoadingMore(true);
      } else if (!opts?.silent) {
        setHistoryLoading(true);
      }
      setHistoryError(null);
      try {
        const params = new URLSearchParams({
          filter: historyFilter,
          limit: '20',
        });
        if (opts?.cursor) {
          params.set('cursor', opts.cursor);
        }
        const res = await apiFetch(callApiUrl(`/api/calls/history?${params.toString()}`));
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load call history');
        }
        const items: CallHistoryItem[] = Array.isArray(data.items) ? data.items : [];
        setHistoryItems((prev) => (append ? [...prev, ...items] : items));
        setHistoryNextCursor(data.nextCursor || null);
      } catch (err: any) {
        setHistoryError(err?.message || 'Failed to load call history');
      } finally {
        setHistoryLoading(false);
        setHistoryLoadingMore(false);
      }
    },
    [historyFilter]
  );

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (historyVersion === 0) return;
    const timer = window.setTimeout(() => {
      void loadHistory({ silent: true });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [historyVersion, loadHistory]);

  useEffect(() => {
    if (prevCallStatusRef.current !== 'idle' && callStatus === 'idle') {
      const timer = window.setTimeout(() => {
        void loadHistory({ silent: true });
      }, 350);
      prevCallStatusRef.current = callStatus;
      return () => window.clearTimeout(timer);
    }
    prevCallStatusRef.current = callStatus;
  }, [callStatus, loadHistory]);

  const handleDeleteHistoryItem = async (item: CallHistoryItem) => {
    if (item.status === 'RINGING' || item.status === 'ACTIVE') return;
    const snapshot = historyItems;
    setDeletingCallIds((prev) => ({ ...prev, [item.callId]: true }));
    setHistoryItems((prev) => prev.filter((x) => x.callId !== item.callId));
    setHistoryError(null);
    try {
      const res = await apiFetch(callApiUrl(`/api/calls/history/${item.callId}`), {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete call history entry');
      }
    } catch (err: any) {
      setHistoryItems(snapshot);
      setHistoryError(err?.message || 'Failed to delete call history entry');
    } finally {
      setDeletingCallIds((prev) => {
        const next = { ...prev };
        delete next[item.callId];
        return next;
      });
    }
  };

  const handleClearHistory = async () => {
    if (clearingHistory) return;
    setClearingHistory(true);
    setHistoryError(null);
    try {
      const res = await apiFetch(callApiUrl('/api/calls/history'), {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to clear call history');
      }
      setHistoryItems((prev) =>
        prev.filter((item) => item.status === 'RINGING' || item.status === 'ACTIVE')
      );
      setHistoryNextCursor(null);
      setShowClearModal(false);
    } catch (err: any) {
      setHistoryError(err?.message || 'Failed to clear call history');
    } finally {
      setClearingHistory(false);
    }
  };

  const isBusyCalling = callStatus !== 'idle';

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, presenceFilter, perPage]);

  const totalPages = pagination.totalPages;
  const safePage = Math.min(pagination.page, totalPages);
  const rangeStart = pagination.total === 0 ? 0 : (safePage - 1) * perPage + 1;
  const rangeEnd = Math.min(pagination.total, safePage * perPage);

  const toggleSelect = (member: CallDirectoryMember) => {
    if (member.presence === 'in_call') return;
    setSelectedIds((prev) => {
      if (prev.includes(member.id)) {
        return prev.filter((id) => id !== member.id);
      }
      if (prev.length >= 7) {
        return prev;
      }
      return [...prev, member.id];
    });
    setSelectedNamesMap((prev) => ({ ...prev, [member.id]: member.name }));
  };

  const handleStartGroupCall = async () => {
    if (selectedIds.length === 0 || isBusyCalling) return;
    const defaultLabel =
      groupTitle.trim() ||
      selectedIds
        .slice(0, 3)
        .map((id) => (selectedNamesMap[id] || 'Member').split(' ')[0])
        .join(', ');
    setGroupMode(false);
    const ids = [...selectedIds];
    const title = groupTitle.trim() || undefined;
    setSelectedIds([]);
    setSelectedNamesMap({});
    setGroupTitle('');
    await startCompanyCall(ids, defaultLabel, title);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-line">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-bold text-ink">Company Calls</h1>
          <p className="text-xs text-muted mt-0.5">
            Start a 1-on-1 or group voice call with anyone in your organization
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadDirectory(true)}
            disabled={refreshing}
            className="px-3 py-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Refresh presence"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            disabled={isBusyCalling}
            onClick={() => {
              setGroupMode((prev) => !prev);
              setSelectedIds([]);
              setGroupTitle('');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
              groupMode
                ? 'bg-surface-subtle border border-line text-ink hover:bg-surface-hover'
                : 'bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] shadow-xs'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>{groupMode ? 'Cancel Group Select' : 'New Group Call'}</span>
          </button>
        </div>
      </div>

      {/* Group Call Sticky Selection Bar */}
      {groupMode && (
        <div className="bg-surface border border-brand/35 rounded-2xl p-3.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
            <span className="text-xs font-semibold text-ink shrink-0">
              {selectedIds.length} / 7 selected
            </span>
            <input
              type="text"
              maxLength={60}
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Optional group call title (e.g. Daily Standup)..."
              className="flex-1 px-3 py-2 rounded-xl border border-line bg-surface-subtle text-xs text-ink placeholder:text-muted focus:outline-hidden focus:border-brand"
            />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setGroupMode(false);
                setSelectedIds([]);
                setGroupTitle('');
              }}
              className="px-3 py-2 rounded-xl border border-line text-xs font-semibold text-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || isBusyCalling}
              onClick={() => void handleStartGroupCall()}
              className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>Start Group Call ({selectedIds.length} selected)</span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main Directory Column */}
        <div className="lg:col-span-2 space-y-3">
          {/* Search & Filter Row */}
          <div className="bg-surface border border-line rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search teammates by name, role, or department..."
                className="w-full pl-8 pr-8 py-1.5 rounded-lg border border-line bg-surface-subtle text-xs text-ink placeholder:text-muted min-h-[36px] focus:outline-hidden focus:border-brand"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPresenceFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  presenceFilter === 'all'
                    ? 'bg-brand text-[var(--theme-on-brand)]'
                    : 'bg-surface-subtle border border-line text-ink hover:bg-surface-hover'
                }`}
              >
                All ({pagination.totalAll})
              </button>
              <button
                type="button"
                onClick={() => setPresenceFilter('online')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  presenceFilter === 'online'
                    ? 'bg-brand text-[var(--theme-on-brand)]'
                    : 'bg-surface-subtle border border-line text-ink hover:bg-surface-hover'
                }`}
              >
                Online ({pagination.onlineCount})
              </button>
            </div>
          </div>

          {/* Pagination Bar */}
          {!loading && !error && pagination.total > 0 && (
            <div className="bg-surface border border-line rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 text-muted tabular-nums">
                <span>
                  Showing <strong className="text-ink">{rangeStart}</strong>–
                  <strong className="text-ink">{rangeEnd}</strong> of{' '}
                  <strong className="text-ink">{pagination.total}</strong>
                </span>
                <select
                  value={perPage}
                  onChange={(e) => setPerPage(Number(e.target.value))}
                  aria-label="Members per page"
                  className="px-2 py-1 rounded-lg border border-line bg-surface-subtle text-xs text-ink font-medium cursor-pointer focus:outline-hidden focus:border-brand"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Prev
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1)
                    .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                    .reduce<Array<number | 'ellipsis'>>((acc, p, idx, arr) => {
                      if (idx > 0 && p - arr[idx - 1] > 1) acc.push('ellipsis');
                      acc.push(p);
                      return acc;
                    }, [])
                    .map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span key={`el-${idx}`} className="px-1.5 text-muted">
                          &hellip;
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setCurrentPage(item)}
                          className={`min-w-[28px] px-2 py-1 rounded-lg text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                            safePage === item
                              ? 'bg-brand text-[var(--theme-on-brand)]'
                              : 'bg-surface-subtle hover:bg-surface-hover border border-line text-ink'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-ink cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Directory List */}
          <div className="bg-surface border border-line rounded-2xl overflow-hidden divide-y divide-line">
            {loading ? (
              <div className="py-16 flex items-center justify-center gap-2 text-xs text-muted">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading company directory...</span>
              </div>
            ) : error ? (
              <div className="p-6 text-center text-xs text-rose-600 dark:text-rose-400">
                {error}
              </div>
            ) : members.length === 0 ? (
              <div className="py-14 px-4 text-center text-xs text-muted">
                {search || presenceFilter === 'online'
                  ? 'No team members match your current filter.'
                  : 'No other active team members found in your company.'}
              </div>
            ) : (
              members.map((member, idx) => {
                const isSelected = selectedIds.includes(member.id);
                const isInCall = member.presence === 'in_call';
                const isOffline = member.presence === 'offline';

                return (
                  <div
                    key={member.id}
                    onClick={groupMode ? () => toggleSelect(member) : undefined}
                    className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                      groupMode ? 'cursor-pointer hover:bg-surface-hover/60' : 'hover:bg-surface-hover/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {groupMode && (
                        <button
                          type="button"
                          disabled={isInCall || (!isSelected && selectedIds.length >= 7)}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelect(member);
                          }}
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-40 ${
                            isSelected
                              ? 'bg-brand border-brand text-[var(--theme-on-brand)]'
                              : 'border-line-strong bg-surface-subtle'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </button>
                      )}

                      <div className="relative shrink-0">
                        <div
                          className={`w-10 h-10 rounded-full border flex items-center justify-center text-xs font-bold ${getAvatarColorClass(member.id || member.name, idx)}`}
                        >
                          {getInitials(member.name)}
                        </div>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-surface ${
                            member.presence === 'online'
                              ? 'bg-emerald-500'
                              : isInCall
                                ? 'bg-amber-500'
                                : 'bg-slate-400'
                          }`}
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-ink truncate">
                            {member.name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              member.presence === 'online'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                : isInCall
                                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                  : 'bg-surface-subtle text-muted border-line'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                member.presence === 'online'
                                  ? 'bg-emerald-500'
                                  : isInCall
                                    ? 'bg-amber-500'
                                    : 'bg-slate-400'
                              }`}
                            />
                            {member.presence === 'online'
                              ? 'Online'
                              : isInCall
                                ? 'In a call'
                                : 'Offline'}
                          </span>
                        </div>
                        <p className="text-xs text-muted truncate mt-0.5">
                          {member.role}
                          {member.department ? ` · ${member.department}` : ''}
                        </p>
                        {member.email && (
                          <p className="text-[11px] text-muted truncate">{member.email}</p>
                        )}
                      </div>
                    </div>

                    {!groupMode && (
                      <button
                        type="button"
                        disabled={isInCall || isBusyCalling}
                        onClick={() => void startCompanyCall([member.id], member.name)}
                        title={
                          isBusyCalling
                            ? 'You are already in a call'
                            : isInCall
                              ? 'User is currently in another call'
                              : isOffline
                                ? 'Offline — will send push alert'
                                : `Call ${member.name}`
                        }
                        className="shrink-0 px-3.5 py-2 rounded-xl bg-surface-subtle hover:bg-brand hover:text-[var(--theme-on-brand)] border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>Call</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Persistent Call History */}
        <div className="space-y-3">
          <div className="bg-surface border border-line rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-line bg-surface-subtle/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Call History
                </h2>
                {historyItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowClearModal(true)}
                    className="text-[11px] font-semibold text-danger hover:underline cursor-pointer"
                  >
                    Clear History
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {(['all', 'missed'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setHistoryFilter(tab)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      historyFilter === tab
                        ? 'bg-brand text-[var(--theme-on-brand)] border-brand'
                        : 'bg-surface border-line text-muted hover:text-ink hover:bg-surface-hover'
                    }`}
                  >
                    {tab === 'all' ? 'All' : 'Missed'}
                  </button>
                ))}
              </div>
            </div>

            {historyError && (
              <div className="px-4 py-2.5 bg-danger-soft border-b border-danger/30 text-[11px] text-danger flex items-center justify-between gap-2">
                <span>{historyError}</span>
                <button
                  type="button"
                  onClick={() => setHistoryError(null)}
                  className="text-danger hover:opacity-80 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {historyLoading ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-muted">
                <Loader2 className="w-4 h-4 animate-spin text-accent" />
                <span>Loading call history...</span>
              </div>
            ) : historyItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">
                {historyFilter === 'missed'
                  ? 'No missed or declined calls.'
                  : 'Your recent direct and group calls will appear here.'}
              </div>
            ) : (
              <div className="divide-y divide-line">
                {historyItems.map((item) => {
                  const meta = getCallOutcomeMeta(item);
                  const isActiveCall = item.status === 'RINGING' || item.status === 'ACTIVE';
                  const activeTargets = item.otherParticipants.filter((p) => !p.deletedAt);
                  const hasInactiveDirectUser =
                    item.type === 'DIRECT' &&
                    item.otherParticipants.length > 0 &&
                    Boolean(item.otherParticipants[0].deletedAt);
                  const displayName =
                    item.type === 'GROUP'
                      ? item.groupName ||
                        (item.otherParticipants.length > 0
                          ? item.otherParticipants.map((p) => p.name).join(', ')
                          : 'Group Call')
                      : item.otherParticipants[0]?.name || 'Team Member';
                  const durationText = formatCallDuration(item.durationSec);
                  const isDeletingThis = Boolean(deletingCallIds[item.callId]);

                  return (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex items-center justify-between gap-2.5 hover:bg-surface-hover/30 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                          title={meta.label}
                        >
                          {meta.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-semibold text-ink truncate">{displayName}</p>
                            {item.type === 'GROUP' && (
                              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-semibold bg-surface-subtle border border-line text-muted shrink-0">
                                Group
                              </span>
                            )}
                            {hasInactiveDirectUser && (
                              <span className="px-1.5 py-0.2 rounded-full text-[9px] font-semibold bg-surface-subtle border border-line text-muted shrink-0">
                                Inactive
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-muted tabular-nums truncate">
                            <span
                              className={
                                item.myOutcome === 'MISSED' || item.myOutcome === 'DECLINED'
                                  ? 'text-danger font-semibold'
                                  : 'font-medium'
                              }
                            >
                              {meta.label}
                            </span>
                            {' · '}
                            {formatHistoryTimestamp(item.invitedAt)}
                            {durationText ? ` · ${durationText}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isBusyCalling || activeTargets.length === 0}
                          onClick={() =>
                            void startCompanyCall(
                              activeTargets.map((p) => p.id),
                              displayName,
                              item.type === 'GROUP' ? item.groupName || displayName : undefined
                            )
                          }
                          title={
                            activeTargets.length === 0
                              ? 'User is inactive'
                              : isBusyCalling
                                ? 'Already in a call'
                                : 'Call back'
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-[11px] font-semibold text-ink inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                        >
                          <Phone className="w-3 h-3 text-brand" />
                          <span>Call Back</span>
                        </button>

                        {!isActiveCall && (
                          <button
                            type="button"
                            disabled={isDeletingThis}
                            onClick={() => void handleDeleteHistoryItem(item)}
                            title="Delete from my history"
                            aria-label={`Delete ${displayName} call from history`}
                            className="p-1.5 rounded-lg text-muted hover:text-danger hover:bg-danger-soft cursor-pointer disabled:opacity-45 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {historyNextCursor && (
              <div className="p-3 border-t border-line bg-surface-subtle/40 text-center">
                <button
                  type="button"
                  disabled={historyLoadingMore}
                  onClick={() => void loadHistory({ cursor: historyNextCursor, append: true })}
                  className="px-4 py-1.5 rounded-lg bg-surface hover:bg-surface-hover border border-line text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {historyLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />}
                  <span>{historyLoadingMore ? 'Loading...' : 'Load more'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Clear History Confirmation Modal */}
      {showClearModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !clearingHistory && setShowClearModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface border border-line rounded-2xl p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-danger-soft text-danger shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">Clear Call History</h3>
                <p className="text-xs text-muted mt-1 leading-relaxed">
                  Clear call history from your view only? Other participants will still keep their history.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => setShowClearModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-surface-subtle hover:bg-surface-hover border border-line text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => void handleClearHistory()}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-danger text-white hover:opacity-90 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {clearingHistory && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
