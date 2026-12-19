import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  MoreVertical,
  Eye,
  Pencil,
  CheckCircle2,
  RotateCcw,
  Trash2,
  Paperclip,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
} from 'lucide-react';
import { Issue } from '../types.ts';
import {
  getIssueSeverityBadgeClasses,
  getIssueSeverityDotClass,
  getIssueStatusBadgeClasses,
  getIssueStatusLabel,
} from '../utils/issueBadges.ts';

function getInitials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatRelativeTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMs = Date.now() - d.getTime();
  if (diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatShortIssueId(id: string): string {
  return `#${id.slice(-5).toUpperCase()}`;
}

function getPageNumbers(currentPage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p++) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export interface IssuePaginationConfig {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

export interface IssueTableListProps {
  issues: Issue[];
  showProjectColumn?: boolean;
  onProjectClick?: (projectId: string) => void;
  selectable?: boolean;
  selectedIds?: string[];
  allSelected?: boolean;
  onToggleSelect?: (issueId: string) => void;
  onToggleSelectAll?: () => void;
  canManageIssue: (issue: Issue) => boolean;
  canMarkResolved?: (issue: Issue) => boolean;
  canVerifyOrReopen?: (issue: Issue) => boolean;
  onEditIssue: (issue: Issue) => void;
  onMarkResolved?: (issue: Issue) => void;
  onVerifyClose?: (issue: Issue) => void;
  onCloseIssue: (issue: Issue) => void;
  onReopenIssue: (issue: Issue) => void;
  onDeleteIssue: (issue: Issue) => void;
  pagination?: IssuePaginationConfig;
}

export const IssueTableList: React.FC<IssueTableListProps> = ({
  issues,
  showProjectColumn = true,
  onProjectClick,
  selectable = false,
  selectedIds = [],
  allSelected = false,
  onToggleSelect,
  onToggleSelectAll,
  canManageIssue,
  canMarkResolved,
  canVerifyOrReopen,
  onEditIssue,
  onMarkResolved,
  onVerifyClose,
  onCloseIssue,
  onReopenIssue,
  onDeleteIssue,
  pagination,
}) => {
  const navigate = useNavigate();
  const listTopRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openActionMenu, setOpenActionMenu] = useState<{
    issue: Issue;
    canManage: boolean;
    canResolve: boolean;
    canVerify: boolean;
    top: number;
    right: number;
    openUp: boolean;
  } | null>(null);

  useEffect(() => {
    if (!openActionMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-issue-action-menu]') ||
        target?.closest('[data-issue-action-trigger]')
      ) {
        return;
      }
      setOpenActionMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenActionMenu(null);
    };
    const handleScrollOrResize = () => setOpenActionMenu(null);

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [openActionMenu]);

  const handleOpenActionMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    issue: Issue,
    canManage: boolean
  ) => {
    e.stopPropagation();
    if (openActionMenu?.issue.id === issue.id) {
      setOpenActionMenu(null);
      return;
    }
    const canResolve = canMarkResolved ? canMarkResolved(issue) : canManage;
    const canVerify = canVerifyOrReopen ? canVerifyOrReopen(issue) : canManage;
    const rect = e.currentTarget.getBoundingClientRect();
    const estimatedMenuHeight = canManage || canResolve || canVerify ? 236 : 52;
    const openUp = window.innerHeight - rect.bottom < estimatedMenuHeight + 16;
    setOpenActionMenu({
      issue,
      canManage,
      canResolve,
      canVerify,
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      right: Math.max(12, window.innerWidth - rect.right),
      openUp,
    });
  };

  const handlePageSelect = (nextPage: number) => {
    if (!pagination) return;
    pagination.onPageChange(nextPage);
    listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const totalPages = pagination
    ? Math.max(1, Math.ceil(pagination.totalItems / pagination.pageSize))
    : 1;
  const startItem = pagination
    ? pagination.totalItems === 0
      ? 0
      : (pagination.currentPage - 1) * pagination.pageSize + 1
    : 1;
  const endItem = pagination
    ? Math.min(pagination.totalItems, pagination.currentPage * pagination.pageSize)
    : issues.length;

  const handleCopyId = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    void navigator.clipboard?.writeText(id).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1400);
  };

  return (
    <div ref={listTopRef} className="space-y-3 scroll-mt-4">
      {/* High-Density Issue List (Mobile) + Table (sm+) */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        {/* Mobile Compact List (< sm) */}
        <div className="sm:hidden divide-y divide-line">
          {selectable && onToggleSelectAll && (
            <div className="px-3 py-2 bg-surface-subtle/70 border-b border-line flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label="Select all visible issues"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  className="h-3.5 w-3.5 rounded border-line-strong accent-[var(--theme-brand)] cursor-pointer"
                />
                <span>Select all</span>
              </label>
              <span className="tabular-nums">{issues.length} shown</span>
            </div>
          )}

          {issues.map((issue) => {
            const canManage = canManageIssue(issue);
            const attCount = issue.attachments?.length || 0;
            const isSelected = selectable && selectedIds.includes(issue.id);
            const shortId = formatShortIssueId(issue.id);
            const rawTs = issue.updatedAt || issue.createdAt || issue.raisedAt;
            const moduleLabel = issue.subProject?.name || issue.project?.name || '';

            return (
              <div
                key={issue.id}
                id={`issue-item-mobile-${issue.id}`}
                tabIndex={0}
                onClick={() => navigate(`/issues/${issue.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/issues/${issue.id}`);
                  }
                }}
                className={`p-3 space-y-2 hover:bg-surface-hover/70 active:bg-surface-hover transition-colors cursor-pointer ${
                  isSelected ? 'bg-accent-soft/25' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    {selectable && (
                      <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                        <input
                          type="checkbox"
                          aria-label={`Select issue ${issue.title}`}
                          checked={isSelected}
                          onChange={() => onToggleSelect?.(issue.id)}
                          className="h-3.5 w-3.5 rounded border-line-strong accent-[var(--theme-brand)] cursor-pointer align-middle"
                        />
                      </div>
                    )}
                    <span className="font-mono text-[11px] text-muted shrink-0">{shortId}</span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${getIssueSeverityBadgeClasses(
                        issue.severity
                      )}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${getIssueSeverityDotClass(
                          issue.severity
                        )}`}
                      />
                      {issue.severity}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${getIssueStatusBadgeClasses(
                        issue.state
                      )}`}
                    >
                      {getIssueStatusLabel(issue.state)}
                    </span>
                  </div>

                  <button
                    type="button"
                    data-issue-action-trigger
                    aria-label={`Actions for ${issue.title}`}
                    onClick={(e) => handleOpenActionMenu(e, issue, canManage)}
                    className="p-1.5 -mr-1 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer shrink-0"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-[13px] font-semibold text-ink leading-snug line-clamp-2 break-words">
                  {issue.title}
                </p>

                <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                  <div className="flex items-center gap-2 min-w-0 truncate">
                    {showProjectColumn && moduleLabel && (
                      <span className="px-1.5 py-0.5 rounded bg-surface-subtle border border-line truncate max-w-[120px]">
                        {moduleLabel}
                      </span>
                    )}
                    <span className="truncate">{issue.assignee?.name || 'Unassigned'}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {attCount > 0 && (
                      <span className="inline-flex items-center gap-0.5">
                        <Paperclip className="w-3 h-3" />
                        {attCount}
                      </span>
                    )}
                    <span>{formatRelativeTime(rawTs)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop / Tablet High-Density Table (sm+) */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full min-w-[680px] text-left border-collapse table-fixed">
            <thead>
              <tr className="border-b border-line bg-surface-subtle/70 text-[11px] font-semibold uppercase tracking-wider text-muted h-9">
                {selectable && (
                  <th className="w-10 px-3 text-center">
                    {onToggleSelectAll && (
                      <input
                        type="checkbox"
                        aria-label="Select all visible issues"
                        checked={allSelected}
                        onChange={onToggleSelectAll}
                        className="h-3.5 w-3.5 rounded border-line-strong accent-[var(--theme-brand)] cursor-pointer align-middle"
                      />
                    )}
                  </th>
                )}
                <th className="w-24 px-2">ID</th>
                <th className="w-24 px-2">Severity</th>
                <th className="px-3">Title</th>
                {showProjectColumn && <th className="w-32 px-2 hidden lg:table-cell">Project</th>}
                <th className="w-32 px-2">Status</th>
                <th className="w-36 px-2 hidden sm:table-cell">Assignee</th>
                <th className="w-24 px-2 hidden lg:table-cell text-right">Updated</th>
                <th className="w-10 px-2 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-[13px]">
              {issues.map((issue) => {
                const canManage = canManageIssue(issue);
                const attCount = issue.attachments?.length || 0;
                const isSelected = selectable && selectedIds.includes(issue.id);
                const shortId = formatShortIssueId(issue.id);
                const rawTs = issue.updatedAt || issue.createdAt || issue.raisedAt;
                const exactTs = rawTs && !Number.isNaN(new Date(rawTs).getTime())
                  ? new Date(rawTs).toLocaleString()
                  : '';
                const moduleLabel = issue.subProject?.name || issue.project?.name || '';

                return (
                  <tr
                    key={issue.id}
                    id={`issue-item-${issue.id}`}
                    tabIndex={0}
                    onClick={() => navigate(`/issues/${issue.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/issues/${issue.id}`);
                      }
                    }}
                    className={`group h-11 hover:bg-surface-hover/70 focus:outline-none focus:bg-surface-hover/80 transition-colors cursor-pointer ${
                      isSelected ? 'bg-accent-soft/25' : ''
                    }`}
                  >
                    {selectable && (
                      <td
                        className="w-10 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select issue ${issue.title}`}
                          checked={isSelected}
                          onChange={() => onToggleSelect?.(issue.id)}
                          className="h-3.5 w-3.5 rounded border-line-strong accent-[var(--theme-brand)] cursor-pointer align-middle"
                        />
                      </td>
                    )}

                    {/* Issue ID with hover copy */}
                    <td className="w-24 px-2 font-mono text-[11px] text-muted whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <span>{shortId}</span>
                        <button
                          type="button"
                          onClick={(e) => handleCopyId(e, issue.id)}
                          title={copiedId === issue.id ? 'Copied!' : `Copy ID (${issue.id})`}
                          aria-label={`Copy issue ID ${issue.id}`}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded hover:bg-surface-subtle text-muted hover:text-ink cursor-pointer transition-opacity"
                        >
                          {copiedId === issue.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </span>
                    </td>

                    {/* Severity */}
                    <td className="w-24 px-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${getIssueSeverityBadgeClasses(
                          issue.severity
                        )}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${getIssueSeverityDotClass(
                            issue.severity
                          )}`}
                        />
                        {issue.severity}
                      </span>
                    </td>

                    {/* Title + subtle attachment count */}
                    <td className="px-3 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-ink truncate">{issue.title}</span>
                        {attCount > 0 && (
                          <span
                            title={`${attCount} attachment${attCount === 1 ? '' : 's'}`}
                            className="inline-flex items-center gap-0.5 text-[11px] text-muted shrink-0 tabular-nums"
                          >
                            <Paperclip className="w-3 h-3" />
                            {attCount}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Project / Module (hidden below lg) */}
                    {showProjectColumn && (
                      <td className="w-32 px-2 hidden lg:table-cell">
                        {moduleLabel ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onProjectClick?.(issue.projectId);
                            }}
                            title={moduleLabel}
                            className="max-w-full truncate inline-block px-2 py-0.5 rounded-md bg-surface-subtle hover:bg-surface-hover border border-line text-[11px] font-medium text-muted hover:text-ink cursor-pointer transition-colors"
                          >
                            {moduleLabel}
                          </button>
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                    )}

                    {/* Status */}
                    <td className="w-32 px-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${getIssueStatusBadgeClasses(
                          issue.state
                        )}`}
                      >
                        {getIssueStatusLabel(issue.state)}
                      </span>
                    </td>

                    {/* Assignee (hidden below sm) */}
                    <td className="w-36 px-2 hidden sm:table-cell">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-surface-subtle border border-line flex items-center justify-center text-[9px] font-bold text-ink shrink-0">
                          {issue.assignee ? getInitials(issue.assignee.name) : '—'}
                        </span>
                        <span className="text-xs text-ink truncate">
                          {issue.assignee?.name || 'Unassigned'}
                        </span>
                      </div>
                    </td>

                    {/* Relative timestamp (hidden below lg) */}
                    <td
                      className="w-24 px-2 hidden lg:table-cell text-right text-xs text-muted tabular-nums whitespace-nowrap"
                      title={exactTs}
                    >
                      {formatRelativeTime(rawTs)}
                    </td>

                    {/* 3-Dot Action Menu */}
                    <td
                      className="w-10 px-2 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        data-issue-action-trigger
                        aria-label={`Actions for ${issue.title}`}
                        aria-expanded={openActionMenu?.issue.id === issue.id}
                        onClick={(e) => handleOpenActionMenu(e, issue, canManage)}
                        className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer transition-all inline-flex items-center justify-center sm:opacity-40 sm:group-hover:opacity-100 focus:opacity-100"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination Bar (Bottom Only) */}
      {pagination && pagination.totalItems > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Showing{' '}
              <span className="font-semibold text-ink">
                {startItem}–{endItem}
              </span>{' '}
              of <span className="font-semibold text-ink">{pagination.totalItems}</span> issues
            </span>
            <label className="inline-flex items-center gap-1.5">
              <span>Per page</span>
              <select
                aria-label="Issues per page"
                value={pagination.pageSize}
                onChange={(e) => pagination.onPageSizeChange(Number(e.target.value))}
                className="px-2 py-1 rounded-lg bg-surface border border-line text-xs font-semibold text-ink cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand/30"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </label>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center flex-wrap gap-1">
              <button
                type="button"
                disabled={pagination.currentPage <= 1}
                onClick={() => handlePageSelect(pagination.currentPage - 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>

              {getPageNumbers(pagination.currentPage, totalPages).map((item, idx) =>
                item === 'ellipsis' ? (
                  <span key={`ellipsis-${idx}`} className="px-2 py-1 text-muted select-none">
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handlePageSelect(item)}
                    className={`min-w-[30px] px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      item === pagination.currentPage
                        ? 'bg-brand text-[var(--theme-on-brand)] border-brand'
                        : 'bg-surface hover:bg-surface-hover text-ink border-line'
                    }`}
                  >
                    {item}
                  </button>
                )
              )}

              <button
                type="button"
                disabled={pagination.currentPage >= totalPages}
                onClick={() => handlePageSelect(pagination.currentPage + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-hover disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Portal 3-Dot Action Menu */}
      {openActionMenu &&
        createPortal(
          <div
            data-issue-action-menu
            role="menu"
            style={{
              position: 'fixed',
              top: openActionMenu.top,
              right: openActionMenu.right,
              transform: openActionMenu.openUp ? 'translateY(-100%)' : undefined,
            }}
            onClick={(e) => e.stopPropagation()}
            className="z-50 w-48 rounded-xl bg-surface border border-line shadow-xl py-1.5 text-xs animate-in fade-in zoom-in-95 duration-150"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const id = openActionMenu.issue.id;
                setOpenActionMenu(null);
                navigate(`/issues/${id}`);
              }}
              className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-surface-hover cursor-pointer transition-colors"
            >
              <Eye className="w-3.5 h-3.5 text-muted" />
              <span className="font-medium">View Details</span>
            </button>

            {openActionMenu.canManage && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = openActionMenu.issue;
                  setOpenActionMenu(null);
                  onEditIssue(target);
                }}
                className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-surface-hover cursor-pointer transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-muted" />
                <span className="font-medium">Edit Issue</span>
              </button>
            )}

            {openActionMenu.issue.state === 'Closed' ? (
              openActionMenu.canVerify && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const target = openActionMenu.issue;
                    setOpenActionMenu(null);
                    onReopenIssue(target);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-surface-hover cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-muted" />
                  <span className="font-medium">Reopen Issue</span>
                </button>
              )
            ) : openActionMenu.issue.state === 'Pending Verification' ? (
              openActionMenu.canVerify && (
                <>
                  {onVerifyClose && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        const target = openActionMenu.issue;
                        setOpenActionMenu(null);
                        onVerifyClose(target);
                      }}
                      className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-surface-hover cursor-pointer transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      <span className="font-medium">Verify &amp; Close</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const target = openActionMenu.issue;
                      setOpenActionMenu(null);
                      onReopenIssue(target);
                    }}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-surface-hover cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                    <span className="font-medium">Not Resolved / Reassign</span>
                  </button>
                </>
              )
            ) : (
              <>
                {openActionMenu.canResolve && onMarkResolved && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const target = openActionMenu.issue;
                      setOpenActionMenu(null);
                      onMarkResolved(target);
                    }}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-surface-hover cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-brand" />
                    <span className="font-medium">Mark Resolved</span>
                  </button>
                )}
                {openActionMenu.canManage && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const target = openActionMenu.issue;
                      setOpenActionMenu(null);
                      onCloseIssue(target);
                    }}
                    className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-ink hover:bg-surface-hover cursor-pointer transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span className="font-medium">Close Issue</span>
                  </button>
                )}
              </>
            )}

            {openActionMenu.canManage && (
              <>
                <div className="my-1 border-t border-line" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const target = openActionMenu.issue;
                    setOpenActionMenu(null);
                    onDeleteIssue(target);
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="font-medium">Delete Issue</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
