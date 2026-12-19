import React, { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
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
  Copy,
  Check,
  MoreHorizontal,
  Play,
  Send,
  MessageSquare,
  Upload,
  Link2,
  ChevronDown,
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
import { SoftSelect } from '../components/SoftSelect.tsx';

function getSeveritySelectClasses(severity: string): string {
  if (severity === 'Critical') {
    return '[&>button]:!bg-red-50 [&>button]:!text-red-700 [&>button]:!border-red-200 [[data-theme="dark"]_&]:[&>button]:!bg-red-500/15 [[data-theme="dark"]_&]:[&>button]:!text-red-300 [[data-theme="dark"]_&]:[&>button]:!border-red-500/30';
  }
  if (severity === 'Major') {
    return '[&>button]:!bg-amber-50 [&>button]:!text-amber-700 [&>button]:!border-amber-200 [[data-theme="dark"]_&]:[&>button]:!bg-amber-500/15 [[data-theme="dark"]_&]:[&>button]:!text-amber-300 [[data-theme="dark"]_&]:[&>button]:!border-amber-500/30';
  }
  return '[&>button]:!bg-slate-100 [&>button]:!text-slate-700 [&>button]:!border-slate-200 [[data-theme="dark"]_&]:[&>button]:!bg-slate-500/15 [[data-theme="dark"]_&]:[&>button]:!text-slate-300 [[data-theme="dark"]_&]:[&>button]:!border-slate-500/30';
}

function getSeverityDotClass(severity: string): string {
  if (severity === 'Critical') return 'bg-red-600';
  if (severity === 'Major') return 'bg-amber-500';
  return 'bg-slate-500';
}

function getStatusSelectClasses(state: string): string {
  if (state === 'Closed' || state === 'Resolved') {
    return '[&>button]:!bg-zinc-100 [&>button]:!text-zinc-600 [&>button]:!border-zinc-200 [[data-theme="dark"]_&]:[&>button]:!bg-zinc-500/15 [[data-theme="dark"]_&]:[&>button]:!text-zinc-300 [[data-theme="dark"]_&]:[&>button]:!border-zinc-500/30';
  }
  if (state === 'Pending Verification') {
    return '[&>button]:!bg-blue-50 [&>button]:!text-blue-700 [&>button]:!border-blue-200 [[data-theme="dark"]_&]:[&>button]:!bg-blue-500/15 [[data-theme="dark"]_&]:[&>button]:!text-blue-300 [[data-theme="dark"]_&]:[&>button]:!border-blue-500/30';
  }
  return '[&>button]:!bg-emerald-50 [&>button]:!text-emerald-700 [&>button]:!border-emerald-200 [[data-theme="dark"]_&]:[&>button]:!bg-emerald-500/15 [[data-theme="dark"]_&]:[&>button]:!text-emerald-300 [[data-theme="dark"]_&]:[&>button]:!border-emerald-500/30';
}

const MarkdownContent: React.FC<{ content: string; className?: string }> = ({
  content,
  className = '',
}) => (
  <div className={`text-sm leading-relaxed text-ink space-y-2 break-words ${className}`}>
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        h1: ({ children }) => <h3 className="text-base font-bold text-ink mt-3 mb-1">{children}</h3>,
        h2: ({ children }) => <h4 className="text-sm font-bold text-ink mt-2.5 mb-1">{children}</h4>,
        h3: ({ children }) => <h5 className="text-sm font-semibold text-ink mt-2 mb-1">{children}</h5>,
        p: ({ children }) => <p className="leading-relaxed text-ink/95">{children}</p>,
        ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 text-ink/95">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1.5 text-ink/95">{children}</ol>,
        li: ({ children }) => <li className="leading-relaxed">{children}</li>,
        strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
        blockquote: ({ children }) => (
          <blockquote className="border-l-2 border-brand/50 pl-3 italic text-muted my-2">
            {children}
          </blockquote>
        ),
        code: ({ className: codeClass, children }) => {
          const isBlock = Boolean(codeClass && codeClass.includes('language-'));
          if (isBlock) {
            return (
              <code className="block bg-surface-subtle border border-line rounded-lg p-3 text-xs font-mono text-ink overflow-x-auto my-2">
                {children}
              </code>
            );
          }
          return (
            <code className="px-1.5 py-0.5 rounded bg-surface-subtle border border-line text-xs font-mono text-ink">
              {children}
            </code>
          );
        },
        pre: ({ children }) => <pre className="my-2 overflow-x-auto">{children}</pre>,
        a: ({ href, children }) => (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand underline underline-offset-2 hover:opacity-80"
          >
            {children}
          </a>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  </div>
);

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
  const [actionLoading, setActionLoading] = useState<'status' | 'delete' | 'reopen' | null>(null);
  const [copiedType, setCopiedType] = useState<'id' | 'link' | null>(null);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const [activityFilter, setActivityFilter] = useState<'all' | 'comments' | 'history'>('all');
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [inlineUpdating, setInlineUpdating] = useState<'state' | 'severity' | 'assignee' | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaUploadProgress, setMediaUploadProgress] = useState<number | null>(null);
  const [dragOverMedia, setDragOverMedia] = useState(false);
  const [showMobileDetails, setShowMobileDetails] = useState(false);
  const overflowMenuRef = useRef<HTMLDivElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!showOverflowMenu) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(event.target as Node)) {
        setShowOverflowMenu(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowOverflowMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showOverflowMenu]);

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

  const handleCopy = async (text: string, type: 'id' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      showToast('success', type === 'id' ? 'Issue ID copied' : 'Issue link copied');
      setTimeout(() => setCopiedType((prev) => (prev === type ? null : prev)), 2000);
    } catch {
      showToast('error', 'Failed to copy to clipboard');
    }
  };

  const handleInlineUpdate = async (
    field: 'state' | 'severity' | 'assignee',
    patch: { state?: string; severity?: string; assigneeId?: string | null }
  ) => {
    if (!issue || inlineUpdating) return;
    try {
      setInlineUpdating(field);
      const res = await apiFetch(`/api/issues/${issue.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update issue');
      showToast(
        'success',
        field === 'state'
          ? 'Status updated.'
          : field === 'severity'
          ? 'Severity updated.'
          : 'Assignee updated.'
      );
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to update issue');
    } finally {
      setInlineUpdating(null);
    }
  };

  const handlePostComment = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = commentText.trim();
    if (!issue || !trimmed || postingComment) return;
    try {
      setPostingComment(true);
      const res = await apiFetch(`/api/issues/${issue.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to post comment');
      setCommentText('');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to post comment');
    } finally {
      setPostingComment(false);
    }
  };

  const handleDirectMediaFiles = async (fileList: FileList | File[]) => {
    if (!issue || uploadingMedia) return;
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const existingVideos = (issue.attachments ?? []).filter(
      (a) => a.fileType === 'VIDEO' || a.mimeType.startsWith('video/')
    ).length;
    const existingFiles = (issue.attachments ?? []).length - existingVideos;

    const allowedVideoTypes = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
    const videoFiles: File[] = [];
    const regularFiles: File[] = [];

    for (const file of incoming) {
      const lower = file.name.toLowerCase();
      const isVid =
        file.type.startsWith('video/') ||
        lower.endsWith('.mp4') ||
        lower.endsWith('.webm') ||
        lower.endsWith('.mov');
      if (isVid) {
        if (!allowedVideoTypes.has(file.type) && !/\.(mp4|webm|mov)$/i.test(lower)) {
          showToast('error', `${file.name}: Only MP4, WEBM, or MOV videos are supported.`);
          return;
        }
        if (file.size > 20 * 1024 * 1024) {
          showToast('error', `${file.name}: Video exceeds 20 MB limit.`);
          return;
        }
        videoFiles.push(file);
      } else {
        if (file.size > 5 * 1024 * 1024) {
          showToast('error', `${file.name}: File exceeds 5 MB limit.`);
          return;
        }
        regularFiles.push(file);
      }
    }

    if (existingVideos + videoFiles.length > 2) {
      showToast('error', 'Maximum 2 proof videos allowed per issue.');
      return;
    }
    if (existingFiles + regularFiles.length > 5) {
      showToast('error', 'Maximum 5 proof images/files allowed per issue.');
      return;
    }

    try {
      setUploadingMedia(true);
      setMediaUploadProgress(videoFiles.length > 0 ? 0 : null);

      const uploadedVideos: Array<{
        publicId: string;
        secureUrl: string;
        fileName: string;
        mimeType: string;
        fileSize: number;
      }> = [];

      for (let i = 0; i < videoFiles.length; i++) {
        const vid = videoFiles[i];
        const mime =
          vid.type ||
          (vid.name.toLowerCase().endsWith('.webm')
            ? 'video/webm'
            : vid.name.toLowerCase().endsWith('.mov')
            ? 'video/quicktime'
            : 'video/mp4');
        const sigRes = await apiFetch('/api/issues/video-upload-signature', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: issue.projectId,
            fileSize: vid.size,
            mimeType: mime,
          }),
        });
        const sig = await sigRes.json().catch(() => ({}));
        if (!sigRes.ok) throw new Error(sig.error || 'Failed to get video upload signature');

        const formData = new FormData();
        formData.append('file', vid);
        formData.append('api_key', sig.apiKey);
        formData.append('timestamp', String(sig.timestamp));
        formData.append('signature', sig.signature);
        formData.append('folder', sig.folder);

        const cloudData = await new Promise<{ public_id: string; secure_url: string }>(
          (resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', `https://api.cloudinary.com/v1_1/${sig.cloudName}/video/upload`);
            xhr.upload.onprogress = (ev) => {
              if (ev.lengthComputable) {
                const overall = Math.round(((i + ev.loaded / ev.total) / videoFiles.length) * 100);
                setMediaUploadProgress(overall);
              }
            };
            xhr.onload = () => {
              try {
                const parsed = JSON.parse(xhr.responseText);
                if (xhr.status >= 200 && xhr.status < 300 && parsed.secure_url) {
                  resolve(parsed);
                } else {
                  reject(new Error(parsed?.error?.message || 'Cloudinary video upload failed'));
                }
              } catch {
                reject(new Error('Invalid upload response'));
              }
            };
            xhr.onerror = () => reject(new Error('Network error during video upload'));
            xhr.send(formData);
          }
        );

        uploadedVideos.push({
          publicId: cloudData.public_id,
          secureUrl: cloudData.secure_url,
          fileName: vid.name,
          mimeType: mime,
          fileSize: vid.size,
        });
      }

      const attachBody = new FormData();
      regularFiles.forEach((f) => attachBody.append('evidence', f));
      if (uploadedVideos.length > 0) {
        attachBody.append('videos', JSON.stringify(uploadedVideos));
      }

      const attachRes = await apiFetch(`/api/issues/${issue.id}/attachments`, {
        method: 'POST',
        body: attachBody,
      });
      const attachData = await attachRes.json().catch(() => ({}));
      if (!attachRes.ok) throw new Error(attachData.error || 'Failed to attach media');

      showToast('success', 'Media attached to issue.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      await refetch();
    } catch (err: any) {
      showToast('error', err.message || 'Failed to upload media');
    } finally {
      setUploadingMedia(false);
      setMediaUploadProgress(null);
      if (mediaInputRef.current) mediaInputRef.current.value = '';
    }
  };

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading issue details"
        className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-pulse"
      >
        {/* Top bar skeleton */}
        <div className="flex items-center justify-between gap-3">
          <div className="h-9 w-36 rounded-xl bg-surface-subtle border border-line" />
          <div className="flex items-center gap-2">
            <div className="h-9 w-24 rounded-xl bg-surface-subtle border border-line" />
            <div className="h-9 w-20 rounded-xl bg-surface-subtle border border-line" />
            <div className="h-9 w-20 rounded-xl bg-surface-subtle border border-line" />
          </div>
        </div>

        {/* Title & pills skeleton */}
        <div className="bg-surface border border-line rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="space-y-2.5 flex-1 min-w-[220px]">
              <div className="flex items-center gap-2">
                <div className="h-5 w-16 rounded-full bg-surface-subtle" />
                <div className="h-5 w-20 rounded-full bg-surface-subtle" />
              </div>
              <div className="h-7 w-2/3 rounded-lg bg-surface-subtle" />
            </div>
            <div className="h-9 w-52 rounded-xl bg-surface-subtle border border-line" />
          </div>

          {/* Metadata strip skeleton */}
          <div className="pt-3 border-t border-line grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-1.5">
                <div className="h-3 w-16 rounded bg-surface-subtle" />
                <div className="h-4 w-28 rounded bg-surface-subtle" />
              </div>
            ))}
          </div>
        </div>

        {/* 2-Column Content Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            <div className="bg-surface border border-line rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="h-4 w-28 rounded bg-surface-subtle" />
              <div className="space-y-2">
                <div className="h-3.5 w-full rounded bg-surface-subtle" />
                <div className="h-3.5 w-11/12 rounded bg-surface-subtle" />
                <div className="h-3.5 w-3/4 rounded bg-surface-subtle" />
              </div>
            </div>
            <div className="bg-surface border border-line rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="h-4 w-40 rounded bg-surface-subtle" />
              <div className="h-24 w-full rounded-xl bg-surface-subtle border border-line" />
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="bg-surface border border-line rounded-2xl p-5 space-y-4">
              <div className="h-4 w-28 rounded bg-surface-subtle" />
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center justify-between gap-2">
                  <div className="h-3 w-20 rounded bg-surface-subtle" />
                  <div className="h-4 w-28 rounded bg-surface-subtle" />
                </div>
              ))}
            </div>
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
    <div className="max-w-6xl mx-auto px-3 py-3 md:px-6 md:py-6 pb-24 lg:pb-8 space-y-4 md:space-y-6">
      {/* Toast Banner */}
      {toast && (
        <div
          className={`fixed bottom-20 lg:bottom-5 right-4 sm:right-5 z-50 px-4 py-3 rounded-xl border shadow-lg text-xs font-semibold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200 ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span>{toast.text}</span>
        </div>
      )}

      {/* Top Navigation & Header Bar */}
      <div className="bg-surface border border-line rounded-xl p-4 md:p-5 flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap order-1">
            <button
              type="button"
              onClick={handleSmartBack}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-muted hover:text-ink cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Issues</span>
            </button>
            <span className="text-line">/</span>
            <button
              type="button"
              onClick={() => handleCopy(issue.id, 'id')}
              title="Click to copy full Issue ID"
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface-subtle hover:bg-surface-hover border border-line font-mono text-xs font-semibold text-muted hover:text-ink cursor-pointer transition-colors"
            >
              <span>#ISS-{issue.id.slice(-4).toUpperCase()}</span>
              {copiedType === 'id' ? (
                <Check className="w-3 h-3 text-emerald-500" />
              ) : (
                <Copy className="w-3 h-3 opacity-70" />
              )}
            </button>
          </div>

          <h1 className="text-lg sm:text-xl font-bold text-ink leading-snug break-words order-2 lg:hidden">
            {issue.title}
          </h1>

          <div className="flex items-center flex-wrap gap-2 order-3 lg:order-2">
            {/* Single Primary State Transition CTA */}
            {isClosed && (isReporter || canManageIssue) && (
              <button
                type="button"
                onClick={() => {
                  setReopenAssigneeId(issue.assigneeId || '');
                  setReopenComment('');
                  setShowReopenModal(true);
                }}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reopen Issue
              </button>
            )}

            {isPendingVerification && (isReporter || canManageIssue) && (
              <button
                type="button"
                onClick={handleVerifyCloseIssue}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50 transition-colors"
              >
                {actionLoading === 'status' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                Verify &amp; Close
              </button>
            )}

            {!isClosed && !isPendingVerification && (isAssignee || canManageIssue) && (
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

            {!isClosed &&
              !isPendingVerification &&
              !(isAssignee || canManageIssue) &&
              isReporter &&
              !issue.assigneeId && (
                <button
                  type="button"
                  onClick={handleCloseIssue}
                  disabled={actionLoading !== null}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Close Issue
                </button>
              )}

            {canManageIssue && (
              <button
                type="button"
                onClick={() => setShowEditModal(true)}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </button>
            )}

            {/* Overflow Menu */}
            <div className="relative" ref={overflowMenuRef}>
              <button
                type="button"
                onClick={() => setShowOverflowMenu((prev) => !prev)}
                aria-label="More issue actions"
                className="p-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover text-muted hover:text-ink border border-line cursor-pointer transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {showOverflowMenu && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-surface border border-line shadow-xl py-1.5 z-40">
                  <button
                    type="button"
                    onClick={() => {
                      handleCopy(window.location.href, 'link');
                      setShowOverflowMenu(false);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-muted" />
                    <span>Copy Link</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleCopy(issue.id, 'id');
                      setShowOverflowMenu(false);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-muted" />
                    <span>Copy Issue ID</span>
                  </button>

                  {isPendingVerification && (isReporter || canManageIssue) && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowOverflowMenu(false);
                        setReopenAssigneeId(issue.assigneeId || '');
                        setReopenComment('');
                        setShowReopenModal(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-amber-500 [[data-theme='light']_&]:text-amber-700 hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Not Resolved / Reassign</span>
                    </button>
                  )}

                  {!isClosed &&
                    !isPendingVerification &&
                    ((isReporter && (!issue.assigneeId || issue.assigneeId === currentUser?.id)) ||
                      canManageIssue) && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowOverflowMenu(false);
                          handleCloseIssue();
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-hover flex items-center gap-2 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Close Issue</span>
                      </button>
                    )}

                  {canManageIssue && (
                    <>
                      <div className="my-1 border-t border-line" />
                      <button
                        type="button"
                        onClick={() => {
                          setShowOverflowMenu(false);
                          setShowDeleteModal(true);
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-500 [[data-theme='light']_&]:text-rose-600 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Issue</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <h1 className="hidden lg:block text-xl font-bold text-ink leading-snug break-words">
          {issue.title}
        </h1>
      </div>

      {/* Mobile Compact Triage Bar (lg:hidden) */}
      <div className="lg:hidden bg-surface border border-line rounded-xl p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted block">
            Status
          </span>
          {canManageIssue || isReporter || isAssignee ? (
            <SoftSelect
              value={issue.state}
              disabled={inlineUpdating === 'state'}
              className={`[&>button]:py-1.5 [&>button]:px-2.5 [&>button]:text-[11px] ${getStatusSelectClasses(
                issue.state
              )}`}
              onChange={(nextState) => {
                if (nextState !== issue.state) {
                  handleInlineUpdate('state', { state: nextState });
                }
              }}
              options={[
                { value: 'Open', label: 'Open' },
                { value: 'In progress', label: 'In Progress' },
                { value: 'Pending Verification', label: 'Pending Verification' },
                { value: 'Closed', label: 'Closed' },
              ]}
            />
          ) : (
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold ${getIssueStatusBadgeClasses(
                issue.state
              )}`}
            >
              {getIssueStatusLabel(issue.state)}
            </span>
          )}
        </div>

        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getSeverityDotClass(issue.severity)}`} />
            Severity
          </span>
          {canManageIssue ? (
            <SoftSelect
              value={issue.severity}
              disabled={inlineUpdating === 'severity'}
              className={`[&>button]:py-1.5 [&>button]:px-2.5 [&>button]:text-[11px] ${getSeveritySelectClasses(
                issue.severity
              )}`}
              onChange={(nextSeverity) => {
                if (nextSeverity !== issue.severity) {
                  handleInlineUpdate('severity', { severity: nextSeverity });
                }
              }}
              options={[
                { value: 'Critical', label: 'Critical' },
                { value: 'Major', label: 'Major' },
                { value: 'Minor', label: 'Minor' },
              ]}
            />
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${getIssueSeverityBadgeClasses(
                issue.severity
              )}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${getSeverityDotClass(issue.severity)}`} />
              {issue.severity}
            </span>
          )}
        </div>

        <div className="space-y-1 col-span-2 sm:col-span-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted block">
            Assignee
          </span>
          {canManageIssue ? (
            <SoftSelect
              value={issue.assigneeId || ''}
              disabled={inlineUpdating === 'assignee'}
              searchable={assignableMembers.length > 6}
              searchPlaceholder="Search member..."
              className="[&>button]:py-1.5 [&>button]:px-2.5 [&>button]:text-[11px]"
              onChange={(nextAssigneeId) => {
                const normalized = nextAssigneeId || null;
                if (normalized !== (issue.assigneeId || null)) {
                  handleInlineUpdate('assignee', { assigneeId: normalized });
                }
              }}
              options={[
                { value: '', label: 'Unassigned' },
                ...assignableMembers.map((m) => ({
                  value: m.id,
                  label: m.name,
                })),
              ]}
            />
          ) : (
            <div className="text-xs font-medium text-ink truncate py-1">
              {issue.assignee?.name || 'Unassigned'}
            </div>
          )}
        </div>
      </div>

      {/* 2-Column Main Content + Sticky Metadata Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6 items-start">
        {/* Left Main Column */}
        <div className="lg:col-span-2 space-y-4 md:space-y-5">
          {/* Description Card */}
          <section className="bg-surface border border-line rounded-xl p-4 md:p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Description
            </h2>
            {issue.detail?.trim() ? (
              <MarkdownContent content={issue.detail} />
            ) : (
              <p className="text-sm text-muted italic">No description provided.</p>
            )}

            {issue.resolutionNote?.trim() && (
              <div className="mt-4 bg-surface-subtle border border-line rounded-xl p-3.5 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Resolution Note
                </p>
                <MarkdownContent content={issue.resolutionNote} />
              </div>
            )}

            {issue.reopenComment?.trim() && (
              <div className="mt-3 bg-surface-subtle border border-line rounded-xl p-3.5 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Reopen Reason
                </p>
                <MarkdownContent content={issue.reopenComment} />
              </div>
            )}
          </section>

          {/* Steps to Reproduce Card (hidden when empty/null) */}
          {issue.stepsToReproduce?.trim() && (
            <section className="bg-amber-500/[0.04] [[data-theme='light']_&]:bg-amber-50/70 border border-line border-l-4 border-l-amber-500/70 rounded-xl p-4 sm:p-5 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Steps to Reproduce
              </h2>
              <MarkdownContent content={issue.stepsToReproduce} />
            </section>
          )}

          {/* Media & Evidence Card */}
          <section
            onDragOver={(e) => {
              if (!(canManageIssue || isReporter || isAssignee)) return;
              e.preventDefault();
              setDragOverMedia(true);
            }}
            onDragLeave={() => setDragOverMedia(false)}
            onDrop={(e) => {
              if (!(canManageIssue || isReporter || isAssignee)) return;
              e.preventDefault();
              setDragOverMedia(false);
              if (e.dataTransfer.files?.length) {
                handleDirectMediaFiles(e.dataTransfer.files);
              }
            }}
            className={`bg-surface border rounded-xl p-4 md:p-5 space-y-4 transition-colors ${
              dragOverMedia ? 'border-brand ring-2 ring-brand/20' : 'border-line'
            }`}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5" />
                Media &amp; Evidence ({attachments.length})
              </h2>

              {(canManageIssue || isReporter || isAssignee) && (
                <>
                  <input
                    ref={mediaInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/mp4,video/webm,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx,.txt"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        handleDirectMediaFiles(e.target.files);
                      }
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    disabled={uploadingMedia}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {uploadingMedia ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-brand" />
                    )}
                    <span>
                      {uploadingMedia
                        ? mediaUploadProgress !== null
                          ? `Uploading ${mediaUploadProgress}%`
                          : 'Uploading...'
                        : '+ Add Media'}
                    </span>
                  </button>
                </>
              )}
            </div>

            {uploadingMedia && mediaUploadProgress !== null && (
              <div className="w-full h-1.5 rounded-full bg-surface-subtle overflow-hidden">
                <div
                  className="h-full bg-brand transition-all duration-150"
                  style={{ width: `${mediaUploadProgress}%` }}
                />
              </div>
            )}

            {attachments.length === 0 ? (
              <div
                onClick={() => {
                  if (canManageIssue || isReporter || isAssignee) {
                    mediaInputRef.current?.click();
                  }
                }}
                className={`bg-surface-subtle border border-dashed border-line rounded-xl p-6 text-center ${
                  canManageIssue || isReporter || isAssignee ? 'cursor-pointer hover:border-brand/50' : ''
                }`}
              >
                <p className="text-xs text-muted">
                  No media or evidence attached yet.
                  {(canManageIssue || isReporter || isAssignee) &&
                    ' Drag & drop screenshots or .mp4/.webm recordings here, or click + Add Media.'}
                </p>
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
                        <button
                          type="button"
                          onClick={() => setSelectedEvidence(att)}
                          className="relative h-40 w-full bg-black overflow-hidden cursor-pointer border-b border-line"
                        >
                          <video
                            src={previewUrl}
                            preload="metadata"
                            muted
                            playsInline
                            className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                          />
                          <div className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                            <span className="w-11 h-11 rounded-full bg-white/90 text-black shadow-lg flex items-center justify-center group-hover:scale-105 transition-transform">
                              <Play className="w-5 h-5 fill-current ml-0.5" />
                            </span>
                          </div>
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold uppercase tracking-wider">
                            Video
                          </span>
                        </button>
                      ) : isImage ? (
                        <button
                          type="button"
                          onClick={() => setSelectedEvidence(att)}
                          className="relative h-48 w-full bg-neutral-900/5 overflow-hidden cursor-pointer border-b border-line"
                        >
                          <img
                            src={previewUrl}
                            alt={att.fileName}
                            className="w-full h-full object-contain group-hover:scale-[1.02] transition-transform duration-200"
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

          {/* Mobile Collapsible Additional Details Accordion (lg:hidden) */}
          <section className="lg:hidden bg-surface border border-line rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMobileDetails((prev) => !prev)}
              aria-expanded={showMobileDetails}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-surface-hover/60 cursor-pointer transition-colors"
            >
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Issue Details
              </span>
              <ChevronDown
                className={`w-4 h-4 text-muted transition-transform duration-200 ${
                  showMobileDetails ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showMobileDetails && (
              <div className="px-4 pb-4 pt-2 border-t border-line space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-muted">Created On</p>
                    <p className="text-xs font-semibold text-ink mt-0.5">
                      {formatDateTime(issue.createdAt || issue.raisedAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-muted">Last Updated</p>
                    <p className="text-xs font-semibold text-ink mt-0.5">
                      {formatDateTime(issue.updatedAt || issue.raisedAt)}
                    </p>
                  </div>
                  {issue.closedAt && (
                    <div className="col-span-2">
                      <p className="text-[11px] font-medium text-muted">Closed On</p>
                      <p className="text-xs font-semibold text-ink mt-0.5">
                        {formatDateTime(issue.closedAt)}
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 pt-3 border-t border-line">
                  <p className="text-[11px] font-medium text-muted">Project</p>
                  {issue.project ? (
                    <Link
                      to={`/projects/${issue.project.id}`}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink transition-colors max-w-full"
                    >
                      <FolderKanban className="w-3.5 h-3.5 text-brand shrink-0" />
                      <span className="truncate">
                        {issue.project.name}
                        {issue.subProject ? ` · ${issue.subProject.name}` : ''}
                      </span>
                    </Link>
                  ) : (
                    <span className="text-xs text-muted">—</span>
                  )}
                </div>

                <div className="space-y-1.5 pt-3 border-t border-line">
                  <p className="text-[11px] font-medium text-muted">Raised By</p>
                  <UserChip user={issue.raiser} fallbackText="Unknown" />
                </div>
              </div>
            )}
          </section>

          {/* Inline Activity & Discussion Section */}
          <section className="bg-surface border border-line rounded-xl p-4 md:p-5 space-y-5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                Activity &amp; Discussion ({timelineLogs.length})
              </h2>

              <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-subtle border border-line">
                {(['all', 'comments', 'history'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActivityFilter(tab)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer transition-colors ${
                      activityFilter === tab
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            {(() => {
              const filteredLogs = timelineLogs.filter((log) => {
                if (activityFilter === 'comments') return log.action === 'COMMENT';
                if (activityFilter === 'history') return log.action !== 'COMMENT';
                return true;
              });

              if (filteredLogs.length === 0) {
                return (
                  <p className="text-xs text-muted py-3 text-center">
                    {activityFilter === 'comments'
                      ? 'No comments yet. Start the discussion below.'
                      : 'No activity events recorded.'}
                  </p>
                );
              }

              return (
                <div className="relative sm:pl-6 space-y-4 sm:space-y-5 sm:before:content-[''] sm:before:absolute sm:before:left-[11px] sm:before:top-2 sm:before:bottom-2 sm:before:w-px sm:before:bg-line">
                  {filteredLogs.map((log) => {
                    const isComment = log.action === 'COMMENT';
                    const isStatusClosed =
                      log.action === 'STATUS_CHANGED' &&
                      (log.toValue === 'Closed' || log.toValue === 'Resolved');
                    const isStatus = log.action === 'STATUS_CHANGED';
                    const isAssignee = log.action === 'ASSIGNEE_CHANGED';
                    const isSeverity = log.action === 'SEVERITY_CHANGED';
                    const isAttachment =
                      log.action === 'ATTACHMENT_ADDED' || log.action === 'ATTACHMENT_REMOVED';
                    const isCreated = log.action === 'CREATED';

                    let dotClasses =
                      'bg-amber-500/15 text-amber-400 border-amber-500/40 [[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-700 [[data-theme="light"]_&]:border-amber-300';
                    let IconComp = Pencil;

                    if (isComment) {
                      dotClasses = 'bg-brand/15 text-brand border-brand/40';
                      IconComp = MessageSquare;
                    } else if (isCreated) {
                      dotClasses = 'bg-brand/15 text-brand border-brand/40';
                      IconComp = Plus;
                    } else if (isStatusClosed) {
                      dotClasses =
                        'bg-emerald-500/15 text-emerald-400 border-emerald-500/40 [[data-theme="light"]_&]:bg-emerald-100 [[data-theme="light"]_&]:text-emerald-700 [[data-theme="light"]_&]:border-emerald-300';
                      IconComp = CheckCircle2;
                    } else if (isStatus) {
                      dotClasses =
                        'bg-amber-500/15 text-amber-400 border-amber-500/40 [[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-700 [[data-theme="light"]_&]:border-amber-300';
                      IconComp = RotateCcw;
                    } else if (isAssignee) {
                      dotClasses =
                        'bg-sky-500/15 text-sky-400 border-sky-500/40 [[data-theme="light"]_&]:bg-sky-100 [[data-theme="light"]_&]:text-sky-700 [[data-theme="light"]_&]:border-sky-300';
                      IconComp = UserCheck;
                    } else if (isSeverity) {
                      dotClasses =
                        'bg-red-500/15 text-red-400 border-red-500/40 [[data-theme="light"]_&]:bg-red-100 [[data-theme="light"]_&]:text-red-700 [[data-theme="light"]_&]:border-red-300';
                      IconComp = AlertTriangle;
                    } else if (isAttachment) {
                      dotClasses = 'bg-surface-subtle text-muted border-line';
                      IconComp = Paperclip;
                    }

                    if (isComment) {
                      return (
                        <div key={log.id} className="relative">
                          <span
                            className={`hidden sm:flex absolute -left-6 top-1 w-6 h-6 rounded-full border items-center justify-center ${dotClasses}`}
                          >
                            <IconComp className="w-3 h-3" />
                          </span>

                          <div className="bg-surface-subtle border border-line rounded-xl p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`sm:hidden w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${dotClasses}`}
                                >
                                  <IconComp className="w-2.5 h-2.5" />
                                </span>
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
                                <span className="text-xs font-semibold text-ink truncate">
                                  {log.actor?.name || 'User'}
                                </span>
                              </div>
                              <span className="text-[11px] text-muted tabular-nums shrink-0">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>
                            <MarkdownContent content={log.summary} />
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div key={log.id} className="relative space-y-1.5">
                        <span
                          className={`hidden sm:flex absolute -left-6 top-0.5 w-6 h-6 rounded-full border items-center justify-center ${dotClasses}`}
                        >
                          <IconComp className="w-3 h-3" />
                        </span>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`sm:hidden w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${dotClasses}`}
                            >
                              <IconComp className="w-2.5 h-2.5" />
                            </span>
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
                            <span className="text-xs font-semibold text-ink truncate">
                              {log.actor?.name || 'System'}
                            </span>
                          </div>
                          <span className="text-[11px] text-muted tabular-nums whitespace-nowrap shrink-0">
                            {formatDateTime(log.createdAt)}
                          </span>
                        </div>

                        <div className="pl-0 space-y-1.5">
                          <p className="text-xs text-muted leading-relaxed break-words">
                            {log.summary}
                          </p>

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
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* Comment Composer */}
            <form onSubmit={handlePostComment} className="pt-3 border-t border-line space-y-2.5">
              <textarea
                rows={3}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handlePostComment();
                  }
                }}
                placeholder="Write a comment... (Markdown supported, Ctrl/Cmd + Enter to post)"
                className="w-full rounded-xl bg-surface-subtle border border-line px-3.5 py-2.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:border-brand resize-y"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted">Supports **bold**, `code`, and lists</span>
                <button
                  type="submit"
                  disabled={!commentText.trim() || postingComment}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {postingComment ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Comment</span>
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Desktop Sticky Metadata & Inline Triage Sidebar (lg+) */}
        <aside className="hidden lg:block lg:col-span-1 lg:sticky lg:top-6 self-start">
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

            {/* Project & Module */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted">Project</p>
              {issue.project ? (
                <Link
                  to={`/projects/${issue.project.id}`}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-xs font-semibold text-ink transition-colors max-w-full"
                >
                  <FolderKanban className="w-3.5 h-3.5 text-brand shrink-0" />
                  <span className="truncate">
                    {issue.project.name}
                    {issue.subProject ? ` · ${issue.subProject.name}` : ''}
                  </span>
                </Link>
              ) : (
                <span className="text-sm text-muted">—</span>
              )}
            </div>

            {/* Inline Triage: Status & Severity */}
            <div className="grid grid-cols-1 gap-3 pt-3 border-t border-line">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted">Status</p>
                {canManageIssue || isReporter || isAssignee ? (
                  <SoftSelect
                    value={issue.state}
                    disabled={inlineUpdating === 'state'}
                    className={getStatusSelectClasses(issue.state)}
                    onChange={(nextState) => {
                      if (nextState !== issue.state) {
                        handleInlineUpdate('state', { state: nextState });
                      }
                    }}
                    options={[
                      { value: 'Open', label: 'Open' },
                      { value: 'In progress', label: 'In Progress' },
                      { value: 'Pending Verification', label: 'Pending Verification' },
                      { value: 'Closed', label: 'Closed' },
                    ]}
                  />
                ) : (
                  <div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getIssueStatusBadgeClasses(
                        issue.state
                      )}`}
                    >
                      {getIssueStatusLabel(issue.state)}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${getSeverityDotClass(issue.severity)}`} />
                  Severity
                </p>
                {canManageIssue ? (
                  <SoftSelect
                    value={issue.severity}
                    disabled={inlineUpdating === 'severity'}
                    className={getSeveritySelectClasses(issue.severity)}
                    onChange={(nextSeverity) => {
                      if (nextSeverity !== issue.severity) {
                        handleInlineUpdate('severity', { severity: nextSeverity });
                      }
                    }}
                    options={[
                      { value: 'Critical', label: 'Critical' },
                      { value: 'Major', label: 'Major' },
                      { value: 'Minor', label: 'Minor' },
                    ]}
                  />
                ) : (
                  <div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getIssueSeverityBadgeClasses(
                        issue.severity
                      )}`}
                    >
                      {issue.severity}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Inline Triage: Assigned To */}
            <div className="space-y-2 pt-3 border-t border-line">
              <p className="text-xs font-medium text-muted">Assigned To</p>
              {canManageIssue ? (
                <SoftSelect
                  value={issue.assigneeId || ''}
                  disabled={inlineUpdating === 'assignee'}
                  searchable={assignableMembers.length > 6}
                  searchPlaceholder="Search member..."
                  onChange={(nextAssigneeId) => {
                    const normalized = nextAssigneeId || null;
                    if (normalized !== (issue.assigneeId || null)) {
                      handleInlineUpdate('assignee', { assigneeId: normalized });
                    }
                  }}
                  options={[
                    { value: '', label: 'Unassigned' },
                    ...assignableMembers.map((m) => ({
                      value: m.id,
                      label: m.name,
                    })),
                  ]}
                />
              ) : (
                <UserChip user={issue.assignee} fallbackText="Unassigned" />
              )}
            </div>

            {/* Raised By */}
            <div className="space-y-2 pt-3 border-t border-line">
              <p className="text-xs font-medium text-muted">Raised By</p>
              <UserChip user={issue.raiser} fallbackText="Unknown" />
            </div>
          </div>
        </aside>
      </div>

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
