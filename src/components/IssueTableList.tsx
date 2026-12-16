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
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Issue } from '../types.ts';
import {
  getIssueSeverityBadgeClasses,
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

function formatCardDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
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
  onToggleSelect?: (issueId: string) => void;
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
  onToggleSelect,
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

  return (
    <div ref={listTopRef} className="space-y-3 scroll-mt-4">
      {/* Pagination Bar (Top) */}
      {pagination && pagination.totalItems > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3 pb-3 border-b border-line text-xs text-muted">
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
                    className={`min-w-[32px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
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

      {/* Compact Vertical Card List (Desktop & Mobile) */}
      <div className="space-y-3">
        {issues.map((issue) => {
          const canManage = canManageIssue(issue);
          const attCount = issue.attachments?.length || 0;
          const isSelected = selectable && selectedIds.includes(issue.id);

          return (
            <div
              key={issue.id}
              id={`issue-item-${issue.id}`}
              onClick={() => navigate(`/issues/${issue.id}`)}
              className={`group bg-surface border rounded-xl p-4 hover:border-brand/40 hover:shadow-sm transition-all cursor-pointer ${
                isSelected ? 'border-brand/60 bg-accent-soft/20' : 'border-line'
              }`}
            >
              {/* Top Row: Title + Pills on left, Severity + Status + 3-dot on right */}
              <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {selectable && (
                    <input
                      type="checkbox"
                      aria-label={`Select issue ${issue.title}`}
                      checked={isSelected}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleSelect?.(issue.id)}
                      className="mt-1 h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center flex-wrap gap-2">
                      <h4 className="font-semibold text-ink text-[15px] leading-snug break-words">
                        {issue.title}
                      </h4>
                      {attCount > 0 && (
                        <span
                          title={`${attCount} attachment${attCount === 1 ? '' : 's'}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-subtle border border-line text-[11px] font-semibold text-muted shrink-0"
                        >
                          <Paperclip className="w-3 h-3" />
                          {attCount}
                        </span>
                      )}
                      {showProjectColumn && issue.project?.name && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onProjectClick?.(issue.projectId);
                          }}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-subtle hover:bg-surface-hover border border-line text-[11px] font-medium text-muted hover:text-ink cursor-pointer transition-colors"
                        >
                          {issue.project.name}
                        </button>
                      )}
                      {issue.subProject && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-[11px] font-medium text-brand">
                          {issue.subProject.name}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Badges + 3-Dot Action Button */}
                <div
                  className="flex items-center gap-2 shrink-0 ml-auto"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getIssueSeverityBadgeClasses(
                      issue.severity
                    )}`}
                  >
                    {issue.severity}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getIssueStatusBadgeClasses(
                      issue.state
                    )}`}
                  >
                    {getIssueStatusLabel(issue.state)}
                  </span>
                  <button
                    type="button"
                    data-issue-action-trigger
                    aria-label={`Actions for ${issue.title}`}
                    aria-expanded={openActionMenu?.issue.id === issue.id}
                    onClick={(e) => handleOpenActionMenu(e, issue, canManage)}
                    className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer transition-colors inline-flex items-center justify-center"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Middle Row: 1-2 line clamped description preview */}
              {issue.detail?.trim() && (
                <p className="line-clamp-2 text-sm text-muted mt-1.5 leading-relaxed">
                  {issue.detail}
                </p>
              )}

              {/* Bottom Metadata Strip */}
              <div className="mt-3 pt-2.5 border-t border-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
                  {/* Assignee */}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-surface-subtle border border-line flex items-center justify-center text-[10px] font-bold text-ink shrink-0">
                      {issue.assignee ? getInitials(issue.assignee.name) : '—'}
                    </span>
                    <span className="text-ink font-medium truncate max-w-[140px]">
                      {issue.assignee?.name || 'Unassigned'}
                    </span>
                  </span>

                  <span aria-hidden="true" className="text-line-strong">
                    &bull;
                  </span>

                  {/* Raised By */}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-muted">Raised by</span>
                    <span className="w-5 h-5 rounded-full bg-brand/15 text-brand border border-brand/25 flex items-center justify-center text-[10px] font-bold shrink-0">
                      {getInitials(issue.raiser?.name)}
                    </span>
                    <span className="text-ink font-medium truncate max-w-[140px]">
                      {issue.raiser?.name || 'Unknown'}
                    </span>
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0 ml-auto">
                  <span className="tabular-nums whitespace-nowrap">
                    {formatCardDateTime(issue.createdAt || issue.raisedAt)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-brand font-semibold whitespace-nowrap group-hover:translate-x-0.5 transition-transform">
                    <span>View details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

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
