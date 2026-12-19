import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, CheckCheck, X, ExternalLink, MessageSquare, AlertCircle, FileCheck, DollarSign, Trash2, UserCheck, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { getSocket } from '../lib/socket.ts';
import { apiFetch } from '../lib/api.ts';
import { NotificationItem } from '../types.ts';

import { useNotificationsQuery, invalidateNotificationQueries, queryKeys } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { getDesktopPushState, enableDesktopPush, type DesktopPushState } from '../services/pushService.ts';

const MONTH_DAY_FMT: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: 'short',
};

const FULL_DATE_FMT: Intl.DateTimeFormatOptions = {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
};

const TIME_FMT: Intl.DateTimeFormatOptions = {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
};

function parseLocalDate(value?: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatNotificationTimestamp(value?: string | null): { label: string; title: string } {
  const date = parseLocalDate(value);
  if (!date) return { label: '', title: '' };

  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const datePart = date.toLocaleDateString('en-GB', sameYear ? MONTH_DAY_FMT : FULL_DATE_FMT);
  const timePart = date.toLocaleTimeString('en-US', TIME_FMT);
  const fullTitle = date.toLocaleString(undefined, {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  return {
    label: `${datePart}, ${timePart}`,
    title: fullTitle,
  };
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDayGroupLabel(date: Date | null): string {
  if (!date) return 'Earlier';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(todayStart.getDate() - 1);
  const targetStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  const dateText = date.toLocaleDateString('en-GB', FULL_DATE_FMT);
  if (targetStart.getTime() === todayStart.getTime()) {
    return `Today • ${dateText}`;
  }
  if (targetStart.getTime() === yesterdayStart.getTime()) {
    return `Yesterday • ${dateText}`;
  }
  return dateText;
}

function groupNotificationsByDay(
  items: NotificationItem[]
): { key: string; label: string; items: NotificationItem[] }[] {
  const sorted = [...items].sort((a, b) => {
    const ta = parseLocalDate(a.createdAt)?.getTime() ?? 0;
    const tb = parseLocalDate(b.createdAt)?.getTime() ?? 0;
    return tb - ta;
  });

  const groups: { key: string; label: string; items: NotificationItem[] }[] = [];
  const groupMap = new Map<string, { key: string; label: string; items: NotificationItem[] }>();

  for (const item of sorted) {
    const localDate = parseLocalDate(item.createdAt);
    const key = localDate ? getLocalDayKey(localDate) : 'invalid';
    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        label: formatDayGroupLabel(localDate),
        items: [],
      };
      groupMap.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }

  return groups;
}

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate?: (url: string) => void;
  onSelectProject?: (projectId: string, initialTab?: string) => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onSelectProject,
}) => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [removingBulk, setRemovingBulk] = useState(false);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const [pushState, setPushState] = useState<DesktopPushState | null>(null);
  const [enablingPush, setEnablingPush] = useState(false);
  const [pushPromptDismissed, setPushPromptDismissed] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('pm_push_prompt_dismissed') === '1';
  });

  useEffect(() => {
    if (!isOpen || !currentUser?.id || currentUser?.isSuperAdmin || pushPromptDismissed) return;
    let active = true;
    getDesktopPushState(currentUser.id).then((s) => {
      if (active) setPushState(s);
    });
    return () => {
      active = false;
    };
  }, [isOpen, currentUser?.id, currentUser?.isSuperAdmin, pushPromptDismissed]);

  const { data, isLoading: loading } = useNotificationsQuery(currentUser?.id);
  const notifications = data?.notifications || [];
  const unreadCount = data?.unreadCount || 0;

  // Real-time socket listener
  useEffect(() => {
    if (!currentUser) return;
    const socket = getSocket(currentUser.id);

    const handleNewNotification = (notification: NotificationItem) => {
      queryClient.setQueryData(queryKeys.notifications(currentUser.id), (old: any) => {
        if (!old) return { notifications: [notification], unreadCount: 1 };
        return {
          ...old,
          notifications: [notification, ...(old.notifications || [])],
          unreadCount: (old.unreadCount || 0) + 1,
        };
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.badges(currentUser.id) });
    };

    socket.on('notification:new', handleNewNotification);

    return () => {
      socket.off('notification:new', handleNewNotification);
    };
  }, [currentUser]);

  const pendingReadSetRef = useRef(new Set<string>());

  const markAsRead = async (id: string) => {
    if (pendingReadSetRef.current.has(id)) return;
    pendingReadSetRef.current.add(id);
    try {
      const res = await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
      setSelectedIds((prev) => prev.filter((sid) => sid !== id));
      if (res.ok) {
        queryClient.setQueryData(queryKeys.notifications(currentUser?.id), (old: any) => {
          if (!old) return old;
          return {
            ...old,
            notifications: (old.notifications || []).map((n: NotificationItem) =>
              n.id === id ? { ...n, isRead: true } : n
            ),
            unreadCount: Math.max(0, (old.unreadCount || 1) - 1),
          };
        });
        invalidateNotificationQueries(queryClient, currentUser?.id);
      }
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    } finally {
      pendingReadSetRef.current.delete(id);
    }
  };

  const markAllRead = async () => {
    if (pendingReadSetRef.current.has('ALL')) return;
    pendingReadSetRef.current.add('ALL');
    try {
      const res = await apiFetch('/api/notifications/read-all', { method: 'POST' });
      if (res.ok) {
        queryClient.setQueryData(queryKeys.notifications(currentUser?.id), (old: any) => {
          if (!old) return old;
          return {
            ...old,
            notifications: (old.notifications || []).map((n: NotificationItem) => ({ ...n, isRead: true })),
            unreadCount: 0,
          };
        });
        invalidateNotificationQueries(queryClient, currentUser?.id);
      }
    } catch (err) {
      console.error('Failed to mark all read:', err);
    } finally {
      pendingReadSetRef.current.delete('ALL');
    }
  };

  const removeNotification = async (id: string) => {
    if (pendingReadSetRef.current.has(`del:${id}`)) return;
    pendingReadSetRef.current.add(`del:${id}`);
    try {
      const res = await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      const resData = await res.json().catch(() => ({}));
      setSelectedIds((prev) => prev.filter((sid) => sid !== id));
      if (res.ok) {
        queryClient.setQueryData(queryKeys.notifications(currentUser?.id), (old: any) => {
          if (!old) return old;
          const remaining = (old.notifications || []).filter((n: NotificationItem) => n.id !== id);
          return {
            ...old,
            notifications: remaining,
            unreadCount:
              typeof resData.unreadCount === 'number'
                ? resData.unreadCount
                : remaining.filter((n: NotificationItem) => !n.isRead).length,
          };
        });
        invalidateNotificationQueries(queryClient, currentUser?.id);
      }
    } catch (err) {
      console.error('Failed to delete notification:', err);
    } finally {
      pendingReadSetRef.current.delete(`del:${id}`);
    }
  };

  const handleViewDetails = (item: NotificationItem) => {
    if (!item.isRead) {
      markAsRead(item.id);
    }
    const targetUrl = item.linkUrl || (item.projectId ? `/projects/${item.projectId}` : '');
    if (targetUrl) {
      if (onNavigate) {
        onNavigate(targetUrl);
      } else if (onSelectProject && targetUrl.startsWith('/projects/')) {
        const [pathPart, queryPart] = targetUrl.split('?');
        const projectId = pathPart.replace('/projects/', '').split('/')[0];
        const tab = queryPart ? new URLSearchParams(queryPart).get('tab') || undefined : undefined;
        if (projectId) {
          onSelectProject(projectId, tab);
        } else {
          navigate(targetUrl);
        }
      } else {
        navigate(targetUrl);
      }
    }
    onClose();
  };

  const removeSelectedNotifications = async (idsToDelete: string[]) => {
    if (removingBulk || idsToDelete.length === 0) return;
    setRemovingBulk(true);
    try {
      const res = await apiFetch('/api/notifications/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: idsToDelete }),
      });
      const resData = await res.json().catch(() => ({}));
      if (res.ok) {
        const deletedSet = new Set(idsToDelete);
        queryClient.setQueryData(queryKeys.notifications(currentUser?.id), (old: any) => {
          if (!old) return old;
          const remaining = (old.notifications || []).filter(
            (n: NotificationItem) => !deletedSet.has(n.id)
          );
          return {
            ...old,
            notifications: remaining,
            unreadCount:
              typeof resData.unreadCount === 'number'
                ? resData.unreadCount
                : remaining.filter((n: NotificationItem) => !n.isRead).length,
          };
        });
        setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)));
        invalidateNotificationQueries(queryClient, currentUser?.id);
      }
    } catch (err) {
      console.error('Failed to bulk delete notifications:', err);
    } finally {
      setRemovingBulk(false);
    }
  };

  const filteredNotifications = filter === 'unread'
    ? notifications.filter((n) => !n.isRead)
    : notifications;

  const visibleIds = filteredNotifications.map((n) => n.id);
  const selectedVisibleIds = visibleIds.filter((id) => selectedIds.includes(id));
  const allVisibleSelected =
    visibleIds.length > 0 && selectedVisibleIds.length === visibleIds.length;
  const someVisibleSelected =
    selectedVisibleIds.length > 0 && selectedVisibleIds.length < visibleIds.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  useEffect(() => {
    if (!isOpen) {
      setSelectedIds([]);
    }
  }, [isOpen]);

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  if (!isOpen) return null;

  const groupedNotifications = groupNotificationsByDay(filteredNotifications);

  const getIcon = (type: string) => {
    if (type.includes('chat') || type.includes('mention')) {
      return <MessageSquare className="w-4 h-4 text-accent" />;
    }
    if (type.includes('issue') || type.includes('critical')) {
      return <AlertCircle className="w-4 h-4 text-[#991B1B]" />;
    }
    if (type.includes('approval')) {
      return <FileCheck className="w-4 h-4 text-[#526E55]" />;
    }
    if (type.includes('budget')) {
      return <DollarSign className="w-4 h-4 text-[#B45309]" />;
    }
    if (type.includes('ownership') || type.includes('project')) {
      return <UserCheck className="w-4 h-4 text-accent" />;
    }
    return <Bell className="w-4 h-4 text-muted" />;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div
        id="notifications-modal"
        className="w-full max-w-lg bg-canvas rounded-t-3xl sm:rounded-2xl shadow-2xl border-t sm:border border-line overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[85vh] animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Mobile handle */}
        <div className="pt-3 pb-1 bg-surface sm:hidden">
          <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-surface border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-accent-soft flex items-center justify-center text-accent shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display font-bold text-sm sm:text-base text-ink">Notifications</h3>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-accent text-white">
                    {unreadCount} new
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-muted">Real-time system &amp; collaboration alerts</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {unreadCount > 0 && (
              <button
                id="btn-mark-all-read"
                onClick={markAllRead}
                className="text-xs font-semibold text-[#526E55] hover:text-[#2D5A34] active:scale-95 flex items-center justify-center gap-1 px-3 py-2 rounded-lg hover:bg-[#EBF2EB] transition-colors cursor-pointer min-h-[44px]"
                title="Mark all as read"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-surface-hover active:scale-95 text-muted transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Bar & Bulk Selection Controls */}
        <div className="px-4 sm:px-5 py-2.5 bg-surface-subtle border-b border-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setFilter('all');
                setSelectedIds([]);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all active:scale-95 cursor-pointer min-h-[40px] flex items-center justify-center ${
                filter === 'all'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              All ({notifications.length})
            </button>
            <button
              onClick={() => {
                setFilter('unread');
                setSelectedIds([]);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all active:scale-95 cursor-pointer min-h-[40px] flex items-center justify-center ${
                filter === 'unread'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {filteredNotifications.length > 0 && (
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink cursor-pointer select-none px-2 py-1.5 rounded-lg hover:bg-surface-hover transition-colors">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded accent-[var(--theme-brand)] cursor-pointer"
                  aria-label="Select all notifications"
                />
                <span>Select all</span>
              </label>

              {selectedVisibleIds.length > 0 && (
                <button
                  type="button"
                  disabled={removingBulk}
                  onClick={() => void removeSelectedNotifications(selectedVisibleIds)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-danger-soft hover:opacity-90 border border-danger/30 text-danger text-xs font-semibold cursor-pointer disabled:opacity-50 transition-all"
                  title="Remove selected notifications"
                >
                  {removingBulk ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Remove ({selectedVisibleIds.length})</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Dismissible Background Desktop Push Prompt */}
        {!currentUser?.isSuperAdmin &&
          !pushPromptDismissed &&
          pushState?.supported &&
          pushState?.serverEnabled &&
          !pushState?.subscribed &&
          pushState?.permission !== 'denied' && (
            <div className="px-4 sm:px-5 py-2.5 bg-surface border-b border-line flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-ink">
                  Enable desktop alerts?
                </p>
                <p className="text-[11px] text-muted truncate">
                  Get instant OS notifications even when this tab is closed.
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={enablingPush}
                  onClick={async () => {
                    setEnablingPush(true);
                    try {
                      const next = await enableDesktopPush(currentUser?.id);
                      setPushState(next);
                    } catch {
                      const refreshed = await getDesktopPushState(currentUser?.id);
                      setPushState(refreshed);
                    } finally {
                      setEnablingPush(false);
                    }
                  }}
                  className="crest-btn-primary px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {enablingPush ? 'Enabling...' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPushPromptDismissed(true);
                    try {
                      window.localStorage.setItem('pm_push_prompt_dismissed', '1');
                    } catch {
                      // ignore
                    }
                  }}
                  aria-label="Dismiss desktop notification prompt"
                  className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-2.5">
          {loading ? (
            <div className="py-12 text-center text-xs text-muted">Loading notifications...</div>
          ) : filteredNotifications.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-muted">No notifications found</p>
              <p className="text-xs text-muted">
                {filter === 'unread' ? "You're all caught up!" : 'New alerts will appear here in real-time.'}
              </p>
            </div>
          ) : (
            groupedNotifications.map((group) => (
              <div key={group.key} className="space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted px-1 pt-2 pb-1">
                  {group.label}
                </div>
                {group.items.map((item) => {
                  const ts = formatNotificationTimestamp(item.createdAt);
                  const isSelected = selectedIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className={`p-3 sm:p-3.5 rounded-xl border transition-all flex items-start gap-2.5 sm:gap-3 ${
                        isSelected
                          ? 'bg-accent-soft/25 border-brand/50 shadow-xs'
                          : item.isRead
                            ? 'bg-surface/70 border-line text-muted'
                            : 'bg-surface border-accent/40 shadow-xs'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(item.id)}
                        aria-label={`Select notification: ${item.title}`}
                        className="mt-2.5 w-4 h-4 rounded accent-[var(--theme-brand)] cursor-pointer shrink-0"
                      />

                      <div className="mt-0.5 p-2 rounded-lg bg-surface-subtle shrink-0">
                        {getIcon(item.type)}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h4
                            className={`text-xs font-semibold truncate ${
                              item.isRead ? 'text-ink-secondary' : 'text-ink font-bold'
                            }`}
                          >
                            {item.title}
                          </h4>
                          {ts.label && (
                            <span
                              title={ts.title}
                              className="text-[10px] text-muted whitespace-nowrap shrink-0"
                            >
                              {ts.label}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-muted mt-0.5 leading-relaxed break-words">
                          {item.message}
                        </p>

                        <div className="mt-2.5 flex items-center gap-3 flex-wrap">
                          {(item.linkUrl || item.projectId) && (
                            <button
                              type="button"
                              onClick={() => handleViewDetails(item)}
                              className="text-xs font-semibold text-accent hover:underline active:scale-95 flex items-center gap-1 cursor-pointer py-1"
                            >
                              View details
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {!item.isRead && (
                            <button
                              type="button"
                              onClick={() => markAsRead(item.id)}
                              className="text-xs text-[#526E55] hover:text-[#2D5A34] active:scale-95 font-semibold flex items-center gap-1 cursor-pointer py-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Mark read
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => removeNotification(item.id)}
                            className="ml-auto text-xs text-[#991B1B]/80 hover:text-[#991B1B] active:scale-95 font-medium flex items-center gap-1 cursor-pointer py-1 px-1.5 rounded-md hover:bg-[#FEE2E2]/60 transition-colors"
                            title="Remove notification"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
