import React, { useState, useRef } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Pencil,
  Trash2,
  CheckCircle2,
  RotateCcw,
  FolderKanban,
  Calendar,
  Clock,
  Paperclip,
  Download,
  Eye,
  FileText,
  FileSpreadsheet,
  FileImage,
  File as FileIcon,
  Video,
  AlertCircle,
  AlertTriangle,
  Loader2,
  X,
  Layers,
  History,
  Plus,
  UserCheck,
  ArrowRight,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiUrl } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  useIssueDetailQuery,
  useProjectsMinimalQuery,
  useProjectAssignableMembersQuery,
  invalidateIssueQueries,
  invalidateProjectQueries,
} from '../lib/queries.ts';
import { IssueAttachment, IssueActivityLog } from '../types.ts';
import {
  getIssueSeverityBadgeClasses,
  getIssueStatusBadgeClasses,
  getIssueStatusLabel,
} from '../utils/issueBadges.ts';
import { RaiseIssueModal } from '../components/RaiseIssueModal.tsx';
import { IssueEvidenceViewer } from '../components/IssueEvidenceViewer.tsx';

function formatShortDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getInitials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const UserChip: React.FC<{
  user?: { id: string; name: string; email?: string; avatarUrl?: string | null } | null;
  fallbackText?: string;
}> = ({ user, fallbackText = 'Unassigned' }) => {
  if (!user) {
    return (
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-full bg-surface-subtle border border-line flex items-center justify-center text-xs font-semibold text-muted shrink-0">
          —
        </div>
        <span className="text-sm text-muted">{fallbackText}</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      {user.avatarUrl ? (
        <img
          src={user.avatarUrl}
          alt={user.name}
          className="w-8 h-8 rounded-full object-cover border border-line shrink-0"
        />
      ) : (
        <div className="w-8 h-8 rounded-full bg-brand/15 text-brand border border-brand/25 flex items-center justify-center text-xs font-bold shrink-0">
          {getInitials(user.name)}
        </div>
      )}
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink truncate">{user.name}</p>
        {user.email && <p className="text-xs text-muted truncate">{user.email}</p>}
      </div>
    </div>
  );
};

export const IssueDetailView: React.FC = () => {
  const { issueId } = useParams<{ issueId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { currentUser, isCEO, isProjectOwner } = useAuth();

  const {
    data: issue,
    isLoading,
    error,
    refetch,
  } = useIssueDetailQuery(currentUser?.id, issueId);

  const { data: projects = [] } = useProjectsMinimalQuery(currentUser?.id);
  const { data: assignableMembers = [] } = useProjectAssignableMembersQuery(
    issue?.projectId,
    currentUser?.id
  );

  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenComment, setReopenComment] = useState('');
  const [reopenAssigneeId, setReopenAssigneeId] = useState('');
  const [selectedEvidence, setSelectedEvidence] = useState<IssueAttachment | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<'issue' | 'activity'>('issue');
  const [actionLoading, setActionLoading] = useState<'status' | 'delete' | 'reopen' | null>(null);
  const submittingRef = useRef(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const handleSmartBack = () => {
    if (window.history.length > 1 && location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/issues');
    }
  };

  const canManageIssue = Boolean(
    issue &&
      (isCEO ||
        (isProjectOwner &&
          (issue.project?.ownerId === currentUser?.id ||
            issue.raisedBy === currentUser?.id ||
            issue.ownerId === currentUser?.id ||
            issue.assigneeId === currentUser?.id)) ||
        issue.raisedBy === currentUser?.id ||
        issue.ownerId === currentUser?.id)
  );

  const isReporter = Boolean(issue && issue.raisedBy === currentUser?.id);
  const isAssignee = Boolean(issue && issue.assigneeId === currentUser?.id);

  const handleMarkIssueResolved = async () => {
    if (!issue || actionLoading) return;
    try {
      setActionLoading('status');
      const res = await apiFetch(`/api/issues/${issue.id}/mark-resolved`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to mark issue resolved');
      showToast('success', 'Issue marked resolved and sent to reporter for verification.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to mark issue resolved');
    } finally {
      setActionLoading(null);
    }
  };

  const handleVerifyCloseIssue = async () => {
    if (!issue || actionLoading) return;
    try {
      setActionLoading('status');
      const res = await apiFetch(`/api/issues/${issue.id}/verify-close`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to verify and close issue');
      showToast('success', 'Issue verified and closed.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to verify and close issue');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCloseIssue = async () => {
    if (!issue || actionLoading) return;
    try {
      setActionLoading('status');
      const res = await apiFetch(`/api/issues/${issue.id}/close`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to close issue');
      showToast('success', 'Issue closed.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to close issue');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReopenIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issue || !reopenComment.trim()) {
      showToast('error', 'Please enter a reason for reopening this issue.');
      return;
    }
    if (submittingRef.current || actionLoading) return;
    submittingRef.current = true;
    setActionLoading('reopen');

    try {
      const res = await apiFetch(`/api/issues/${issue.id}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          comment: reopenComment.trim(),
          reason: reopenComment.trim(),
          assigneeId: reopenAssigneeId || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to reopen issue');

      showToast('success', 'Issue reopened and reassigned.');
      setShowReopenModal(false);
      setReopenComment('');
      setReopenAssigneeId('');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to reopen issue');
    } finally {
      submittingRef.current = false;
      setActionLoading(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!issue || actionLoading) return;
    try {
      setActionLoading('delete');
      const res = await apiFetch(`/api/issues/${issue.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete issue');

      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
      navigate('/issues', { replace: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete issue');
      setShowDeleteModal(false);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeleteAttachment = async (targetIssueId: string, attachmentId: string) => {
    try {
      const res = await apiFetch(`/api/issues/${targetIssueId}/attachments/${attachmentId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete attachment');
      }
      showToast('success', 'Attachment deleted permanently.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue?.projectId);
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete attachment');
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex items-center justify-center min-h-[320px]">
          <div className="flex items-center gap-3 text-muted">
            <Loader2 className="w-5 h-5 animate-spin text-brand" />
            <span className="text-sm font-medium">Loading issue details...</span>
          </div>
        </div>
      </div>
    );
  }

  if (error || !issue) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <button
          type="button"
          onClick={handleSmartBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-ink mb-6 cursor-pointer transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Issues
        </button>

        <div className="bg-surface border border-line rounded-xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-ink">Unable to load issue</h2>
            <p className="text-sm text-muted">
              {(error as Error)?.message || 'This issue may have been deleted or you may not have access to view it.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/issues')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-[var(--theme-on-brand)] hover:opacity-95 cursor-pointer transition-opacity"
          >
            Go to Issues Log
          </button>
        </div>
      </div>
    );
  }

  const isClosed = issue.state === 'Closed';
  const isPendingVerification = issue.state === 'Pending Verification';
  const attachments = issue.attachments ?? [];

  const rawLogs = issue.activityLogs ?? [];
  const hasCreatedLog = rawLogs.some((l) => l.action === 'CREATED');
  const timelineLogs: IssueActivityLog[] = hasCreatedLog
    ? rawLogs
    : [
        ...rawLogs,
        {
          id: `legacy-created-${issue.id}`,
          issueId: issue.id,
          actorId: issue.raisedBy,
          action: 'CREATED',
          summary: `Raised issue "${issue.title}"`,
          createdAt: issue.createdAt || issue.raisedAt,
          actor: issue.raiser
            ? {
                id: issue.raiser.id,
                name: issue.raiser.name,
                avatarUrl: issue.raiser.avatarUrl,
              }
            : null,
        },
      ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Toast Banner */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border shadow-lg text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200 ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Navigation & Header Bar */}
      <div className="bg-surface border border-line rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleSmartBack}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-muted hover:text-ink cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Issues</span>
          </button>

          {(canManageIssue || isReporter || isAssignee) && (
            <div className="flex items-center flex-wrap gap-2">
              {isClosed && (isReporter || canManageIssue) && (
                <button
                  type="button"
                  onClick={() => {
                    setReopenAssigneeId(issue.assigneeId || '');
                    setReopenComment('');
                    setShowReopenModal(true);
                  }}
                  disabled={actionLoading !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reopen Issue
                </button>
              )}

              {isPendingVerification && (isReporter || canManageIssue) && (
                <>
                  <button
                    type="button"
                    onClick={handleVerifyCloseIssue}
                    disabled={actionLoading !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 [[data-theme='light']_&]:bg-emerald-100 [[data-theme='light']_&]:hover:bg-emerald-200/80 [[data-theme='light']_&]:text-emerald-800 [[data-theme='light']_&]:border-emerald-300 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {actionLoading === 'status' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Verify &amp; Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReopenAssigneeId(issue.assigneeId || '');
                      setReopenComment('');
                      setShowReopenModal(true);
                    }}
                    disabled={actionLoading !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 [[data-theme='light']_&]:bg-amber-100 [[data-theme='light']_&]:hover:bg-amber-200/80 [[data-theme='light']_&]:text-amber-900 [[data-theme='light']_&]:border-amber-300 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Not Resolved / Reassign
                  </button>
                </>
              )}

              {!isClosed && !isPendingVerification && (
                <>
                  {(isAssignee || canManageIssue) && (
                    <button
                      type="button"
                      onClick={handleMarkIssueResolved}
                      disabled={actionLoading !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {actionLoading === 'status' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Mark Resolved
                    </button>
                  )}
                  {((isReporter && (!issue.assigneeId || issue.assigneeId === currentUser?.id)) ||
                    canManageIssue) && (
                    <button
                      type="button"
                      onClick={handleCloseIssue}
                      disabled={actionLoading !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 [[data-theme='light']_&]:bg-emerald-100 [[data-theme='light']_&]:hover:bg-emerald-200/80 [[data-theme='light']_&]:text-emerald-800 [[data-theme='light']_&]:border-emerald-300 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      {actionLoading === 'status' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Close Issue
                    </button>
                  )}
                </>
              )}

              {canManageIssue && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowEditModal(true)}
                    disabled={actionLoading !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(true)}
                    disabled={actionLoading !== null}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/25 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          <h1 className="text-xl font-bold text-ink leading-snug break-words">{issue.title}</h1>
          <div className="flex items-center flex-wrap gap-2">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getIssueSeverityBadgeClasses(
                issue.severity
              )}`}
            >
              {issue.severity}
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getIssueStatusBadgeClasses(
                issue.state
              )}`}
            >
              {getIssueStatusLabel(issue.state)}
            </span>
            {issue.subProject && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-surface-subtle text-muted border border-line">
                <Layers className="w-3 h-3" />
                {issue.subProject.name} ({issue.subProject.type})
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-xs text-muted ml-1">
              <Calendar className="w-3.5 h-3.5" />
              <span>Raised on {formatShortDate(issue.createdAt || issue.raisedAt)}</span>
            </span>
          </div>
        </div>
      </div>

      {/* View Switcher: Issue View vs Activity Trail */}
      <div className="inline-flex items-center p-1 rounded-xl bg-surface border border-line gap-1">
        <button
          type="button"
          onClick={() => setActiveDetailTab('issue')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            activeDetailTab === 'issue'
              ? 'bg-brand text-[var(--theme-on-brand)] shadow-xs'
              : 'text-muted hover:text-ink hover:bg-surface-hover'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Issue View</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveDetailTab('activity')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            activeDetailTab === 'activity'
              ? 'bg-brand text-[var(--theme-on-brand)] shadow-xs'
              : 'text-muted hover:text-ink hover:bg-surface-hover'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Activity Trail</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
              activeDetailTab === 'activity'
                ? 'bg-white/20 text-[var(--theme-on-brand)]'
                : 'bg-surface-subtle text-muted border border-line'
            }`}
          >
            {timelineLogs.length}
          </span>
        </button>
      </div>

      {activeDetailTab === 'activity' ? (
        <section className="bg-surface border border-line rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              Activity Trail ({timelineLogs.length})
            </h2>
          </div>

          <div className="relative pl-6 space-y-6 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-line">
            {timelineLogs.map((log) => {
              const isStatusClosed =
                log.action === 'STATUS_CHANGED' &&
                (log.toValue === 'Closed' || log.toValue === 'Resolved');
              const isStatus = log.action === 'STATUS_CHANGED';
              const isAssignee = log.action === 'ASSIGNEE_CHANGED';
              const isSeverity = log.action === 'SEVERITY_CHANGED';
              const isAttachment =
                log.action === 'ATTACHMENT_ADDED' || log.action === 'ATTACHMENT_REMOVED';
              const isCreated = log.action === 'CREATED';

              let dotClasses = 'bg-amber-500/15 text-amber-400 border-amber-500/40 [[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-700 [[data-theme="light"]_&]:border-amber-300';
              let IconComp = Pencil;

              if (isCreated) {
                dotClasses = 'bg-brand/15 text-brand border-brand/40';
                IconComp = Plus;
              } else if (isStatusClosed) {
                dotClasses = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 [[data-theme="light"]_&]:bg-emerald-100 [[data-theme="light"]_&]:text-emerald-700 [[data-theme="light"]_&]:border-emerald-300';
                IconComp = CheckCircle2;
              } else if (isStatus) {
                dotClasses = 'bg-amber-500/15 text-amber-400 border-amber-500/40 [[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-700 [[data-theme="light"]_&]:border-amber-300';
                IconComp = RotateCcw;
              } else if (isAssignee) {
                dotClasses = 'bg-sky-500/15 text-sky-400 border-sky-500/40 [[data-theme="light"]_&]:bg-sky-100 [[data-theme="light"]_&]:text-sky-700 [[data-theme="light"]_&]:border-sky-300';
                IconComp = UserCheck;
              } else if (isSeverity) {
                dotClasses = 'bg-red-500/15 text-red-400 border-red-500/40 [[data-theme="light"]_&]:bg-red-100 [[data-theme="light"]_&]:text-red-700 [[data-theme="light"]_&]:border-red-300';
                IconComp = AlertTriangle;
              } else if (isAttachment) {
                dotClasses = 'bg-surface-subtle text-muted border-line';
                IconComp = Paperclip;
              }

              return (
                <div key={log.id} className="relative flex items-start justify-between gap-4 flex-wrap sm:flex-nowrap">
                  <span
                    className={`absolute -left-6 top-0.5 w-6 h-6 rounded-full border flex items-center justify-center ${dotClasses}`}
                  >
                    <IconComp className="w-3 h-3" />
                  </span>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center flex-wrap gap-2">
                      {log.actor?.avatarUrl ? (
                        <img
                          src={log.actor.avatarUrl}
                          alt={log.actor.name}
                          className="w-5 h-5 rounded-full object-cover border border-line shrink-0"
                        />
                      ) : (
                        <span className="w-5 h-5 rounded-full bg-brand/15 text-brand border border-brand/25 flex items-center justify-center text-[10px] font-bold shrink-0">
                          {getInitials(log.actor?.name)}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-ink">
                        {log.actor?.name || 'System'}
                      </span>
                      <span className="text-xs text-muted">{log.summary}</span>
                    </div>

                    {log.fromValue && log.toValue && (
                      <div className="inline-flex items-center gap-1.5 flex-wrap text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-muted font-medium">
                          {log.fromValue}
                        </span>
                        <ArrowRight className="w-3 h-3 text-muted shrink-0" />
                        <span className="px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-ink font-semibold">
                          {log.toValue}
                        </span>
                      </div>
                    )}
                  </div>

                  <span className="text-[11px] text-muted tabular-nums whitespace-nowrap shrink-0">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        /* 2-Column Main Content + Metadata Sidebar */
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Main Column (below metadata on mobile, left 2 cols on desktop) */}
        <div className="order-2 lg:order-1 lg:col-span-2 space-y-5">
          {/* Description Card */}
          <section className="bg-surface border border-line rounded-xl p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Description
            </h2>
            {issue.detail?.trim() ? (
              <p className="text-sm whitespace-pre-wrap leading-relaxed text-ink">
                {issue.detail}
              </p>
            ) : (
              <p className="text-sm text-muted italic">No description provided.</p>
            )}

            {issue.resolutionNote?.trim() && (
              <div className="mt-4 bg-surface-subtle border border-line rounded-xl p-3.5 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Resolution Note
                </p>
                <p className="text-sm whitespace-pre-wrap text-ink">{issue.resolutionNote}</p>
              </div>
            )}

            {issue.reopenComment?.trim() && (
              <div className="mt-3 bg-surface-subtle border border-line rounded-xl p-3.5 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Reopen Reason
                </p>
                <p className="text-sm whitespace-pre-wrap text-ink">{issue.reopenComment}</p>
              </div>
            )}
          </section>

          {/* Steps to Reproduce Card (hidden when empty/null) */}
          {issue.stepsToReproduce?.trim() && (
            <section className="bg-surface-subtle border border-line rounded-xl p-4 sm:p-5 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Steps to Reproduce
              </h2>
              <p className="text-sm whitespace-pre-wrap leading-relaxed text-ink">
                {issue.stepsToReproduce}
              </p>
            </section>
          )}

          {/* Proof / Evidence Attachments Card */}
          <section className="bg-surface border border-line rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" />
                Proof / Evidence Attachments ({attachments.length})
              </h2>
            </div>

            {attachments.length === 0 ? (
              <div className="bg-surface-subtle border border-dashed border-line rounded-xl p-6 text-center">
                <p className="text-xs text-muted">No evidence attachments uploaded for this issue.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {attachments.map((att) => {
                  const isVideo = att.fileType === 'VIDEO' || att.mimeType.startsWith('video/');
                  const isImage = !isVideo && (att.fileType === 'IMAGE' || att.mimeType.startsWith('image/'));
                  const isPdf =
                    att.mimeType === 'application/pdf' ||
                    att.fileName.toLowerCase().endsWith('.pdf');
                  const isSheet =
                    att.fileName.toLowerCase().endsWith('.xls') ||
                    att.fileName.toLowerCase().endsWith('.xlsx');
                  const previewUrl = apiUrl(`/api/issues/${issue.id}/attachments/${att.id}`);
                  const downloadUrl = apiUrl(
                    `/api/issues/${issue.id}/attachments/${att.id}?download=true`
                  );

                  return (
                    <div
                      key={att.id}
                      className="group bg-surface-subtle border border-line rounded-xl overflow-hidden flex flex-col"
                    >
                      {isVideo ? (
                        <div className="bg-black border-b border-line">
                          <video
                            src={previewUrl}
                            controls
                            preload="metadata"
                            className="w-full max-h-80 rounded-t-lg bg-black"
                          />
                        </div>
                      ) : isImage ? (
                        <button
                          type="button"
                          onClick={() => setSelectedEvidence(att)}
                          className="relative h-36 w-full bg-canvas overflow-hidden cursor-pointer border-b border-line"
                        >
                          <img
                            src={previewUrl}
                            alt={att.fileName}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                            <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-medium">
                              <Eye className="w-3 h-3" />
                              Preview
                            </span>
                          </div>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedEvidence(att)}
                          className="h-24 w-full bg-canvas/60 border-b border-line flex items-center justify-center gap-2 cursor-pointer hover:bg-surface-hover transition-colors"
                        >
                          {isPdf ? (
                            <FileText className="w-7 h-7 text-rose-500" />
                          ) : isSheet ? (
                            <FileSpreadsheet className="w-7 h-7 text-emerald-500" />
                          ) : (
                            <FileIcon className="w-7 h-7 text-muted" />
                          )}
                          <span className="text-xs font-medium text-muted">Click to preview</span>
                        </button>
                      )}

                      <div className="p-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {isVideo ? (
                            <Video className="w-4 h-4 text-accent shrink-0" />
                          ) : isImage ? (
                            <FileImage className="w-4 h-4 text-brand shrink-0" />
                          ) : isPdf ? (
                            <FileText className="w-4 h-4 text-rose-500 shrink-0" />
                          ) : (
                            <FileIcon className="w-4 h-4 text-muted shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink truncate" title={att.fileName}>
                              {att.fileName}
                            </p>
                            <p className="text-[11px] text-muted">{formatFileSize(att.fileSize)}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setSelectedEvidence(att)}
                            title="Preview"
                            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover cursor-pointer transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={downloadUrl}
                            download={att.fileName}
                            title="Download"
                            className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-hover transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Metadata Sidebar (top on mobile, right sidebar on desktop) */}
        <aside className="order-1 lg:order-2 lg:col-span-1">
          <div className="bg-surface border border-line rounded-xl p-5 space-y-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Issue Details
            </h2>

            {/* Dates (at top of metadata card) */}
            <div className="space-y-3 pb-3 border-b border-line">
              <div className="flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-muted shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-medium text-muted">Created On</p>
                  <p className="text-xs font-semibold text-ink mt-0.5">
                    {formatDateTime(issue.createdAt || issue.raisedAt)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-muted shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-medium text-muted">Last Updated</p>
                  <p className="text-xs font-semibold text-ink mt-0.5">
                    {formatDateTime(issue.updatedAt || issue.raisedAt)}
                  </p>
                </div>
              </div>

              {issue.closedAt && (
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-medium text-muted">Closed On</p>
                    <p className="text-xs font-semibold text-ink mt-0.5">
                      {formatDateTime(issue.closedAt)}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Project */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted">Project</p>
              {issue.project ? (
                <Link
                  to={`/projects/${issue.project.id}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink transition-colors max-w-full"
                >
                  <FolderKanban className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span className="truncate">{issue.project.name}</span>
                </Link>
              ) : (
                <span className="text-sm text-muted">—</span>
              )}
            </div>

            {/* Status & Severity */}
            <div className="grid grid-cols-2 gap-3 pt-1 border-t border-line">
              <div className="space-y-1.5 pt-2">
                <p className="text-xs font-medium text-muted">Status</p>
                <div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getIssueStatusBadgeClasses(
                      issue.state
                    )}`}
                  >
                    {getIssueStatusLabel(issue.state)}
                  </span>
                </div>
              </div>
              <div className="space-y-1.5 pt-2">
                <p className="text-xs font-medium text-muted">Severity</p>
                <div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getIssueSeverityBadgeClasses(
                      issue.severity
                    )}`}
                  >
                    {issue.severity}
                  </span>
                </div>
              </div>
            </div>

            {/* Assigned To */}
            <div className="space-y-2 pt-3 border-t border-line">
              <p className="text-xs font-medium text-muted">Assigned To</p>
              <UserChip user={issue.assignee} fallbackText="Unassigned" />
            </div>

            {/* Raised By */}
            <div className="space-y-2 pt-3 border-t border-line">
              <p className="text-xs font-medium text-muted">Raised By</p>
              <UserChip user={issue.raiser} fallbackText="Unknown" />
            </div>
          </div>
        </aside>
      </div>
      )}

      {/* Edit Issue Modal (reuses existing RaiseIssueModal in edit mode) */}
      <RaiseIssueModal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        onSuccess={async (savedIssue) => {
          setShowEditModal(false);
          showToast('success', `Issue "${savedIssue.title}" updated.`);
          invalidateIssueQueries(queryClient, currentUser?.id, savedIssue.projectId);
          invalidateProjectQueries(queryClient, currentUser?.id, savedIssue.projectId, {
            issues: true,
          });
          await refetch();
        }}
        projects={projects}
        editingIssue={issue}
      />

      {/* Evidence Lightbox Modal */}
      {selectedEvidence && (
        <IssueEvidenceViewer
          issueId={issue.id}
          attachment={selectedEvidence}
          attachments={attachments}
          onClose={() => setSelectedEvidence(null)}
          onDeleteAttachment={canManageIssue ? handleDeleteAttachment : undefined}
        />
      )}

      {/* Reopen Issue Modal */}
      {showReopenModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowReopenModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">
                {isPendingVerification ? 'Not Resolved / Reassign' : 'Reopen Issue'}
              </h3>
              <button
                type="button"
                onClick={() => setShowReopenModal(false)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-muted">
              Provide a brief reason explaining why this issue is not resolved or is being reopened.
            </p>
            <form onSubmit={handleReopenIssue} className="space-y-4">
              {assignableMembers.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">
                    Reassign To (Optional)
                  </label>
                  <select
                    value={reopenAssigneeId}
                    onChange={(e) => setReopenAssigneeId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand/30"
                  >
                    <option value="">Keep current / Unassigned</option>
                    {assignableMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <textarea
                required
                rows={3}
                value={reopenComment}
                onChange={(e) => setReopenComment(e.target.value)}
                placeholder="Explain why this issue is being reopened..."
                className="w-full p-3 rounded-xl bg-surface-subtle border border-line text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/30"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReopenModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading === 'reopen'}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-brand text-[var(--theme-on-brand)] hover:opacity-95 disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                >
                  {actionLoading === 'reopen' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Confirm Reopen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowDeleteModal(false)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Delete Issue Permanently</h3>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-ink">"{issue.title}"</span>
              {attachments.length > 0
                ? ` and its ${attachments.length} attachment(s)`
                : ''}
              ? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                disabled={actionLoading === 'delete'}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={actionLoading === 'delete'}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
              >
                {actionLoading === 'delete' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Delete Issue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
