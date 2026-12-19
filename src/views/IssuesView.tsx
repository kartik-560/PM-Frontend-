import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { useDebounce } from '../lib/useDebounce.ts';
import {
  useIssuesQuery,
  useIssuesSummaryQuery,
  useProjectsMinimalQuery,
  useProjectSubProjectsQuery,
  queryKeys,
  invalidateProjectQueries,
  invalidateIssueQueries,
} from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { Issue, Project, IssueAttachment } from '../types.ts';
import { SeverityBadge } from '../components/StatusBadge.tsx';
import { RaiseIssueModal } from '../components/RaiseIssueModal.tsx';
import { IssueEvidenceViewer } from '../components/IssueEvidenceViewer.tsx';
import { IssueTableList } from '../components/IssueTableList.tsx';
import { SoftSelect } from '../components/SoftSelect.tsx';
import { exportIssuesToExcel } from '../services/issueExportService.ts';
import {
  AlertCircle,
  Plus,
  Filter,
  CheckCircle2,
  Clock,
  AlertOctagon,
  ArrowRight,
  X,
  Search,
  Paperclip,
  FileText,
  FileSpreadsheet,
  FileImage,
  File as FileIcon,
  ChevronDown,
  ChevronUp,
  Trash2,
  Edit2,
  Pencil,
  Eye,
  MoreVertical,
  RotateCcw,
  Loader2,
  UserCheck,
} from 'lucide-react';

interface IssuesViewProps {
  onSelectProject: (projectId: string, initialTab?: string) => void;
}

export const IssuesView: React.FC<IssuesViewProps> = ({ onSelectProject }) => {
  const { currentUser, isCEO, isProjectOwner } = useAuth();

  // Filters
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [stateFilter, setStateFilter] = useState<string>('OPEN');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [selectedSubProjectId, setSelectedSubProjectId] = useState<string>('ALL');
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [datePreset, setDatePreset] = useState<'ALL' | 'TODAY' | '7D' | '30D' | 'CUSTOM'>('ALL');
  const [customDate, setCustomDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);

  const { fromDate, toDate } = React.useMemo(() => {
    const now = new Date();
    const startOfDay = (d: Date) =>
      new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).toISOString();
    const endOfDay = (d: Date) =>
      new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).toISOString();

    if (datePreset === 'TODAY') {
      return { fromDate: startOfDay(now), toDate: endOfDay(now) };
    }
    if (datePreset === '7D') {
      const from = new Date(now);
      from.setDate(from.getDate() - 6);
      return { fromDate: startOfDay(from), toDate: endOfDay(now) };
    }
    if (datePreset === '30D') {
      const from = new Date(now);
      from.setDate(from.getDate() - 29);
      return { fromDate: startOfDay(from), toDate: endOfDay(now) };
    }
    if (datePreset === 'CUSTOM' && /^\d{4}-\d{2}-\d{2}$/.test(customDate)) {
      const [y, m, d] = customDate.split('-').map(Number);
      const picked = new Date(y, m - 1, d);
      return { fromDate: startOfDay(picked), toDate: endOfDay(picked) };
    }
    return { fromDate: undefined, toDate: undefined };
  }, [datePreset, customDate]);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [editingIssue, setEditingIssue] = useState<Issue | null>(null);

  const { data: projectSubProjects = [] } = useProjectSubProjectsQuery(
    selectedProjectId !== 'ALL' ? selectedProjectId : undefined,
    currentUser?.id
  );

  const {
    data: issues = [],
    isLoading: loading,
    error: issuesError,
    refetch: fetchIssues,
  } = useIssuesQuery(currentUser?.id, {
    severity: severityFilter,
    state: stateFilter,
    projectId: selectedProjectId,
    subProjectId: selectedProjectId !== 'ALL' ? selectedSubProjectId : 'ALL',
    assignedToMe,
    search: debouncedSearch,
    fromDate,
    toDate,
  });

  const {
    data: issueSummary,
    isLoading: summaryLoading,
  } = useIssuesSummaryQuery(currentUser?.id, selectedProjectId === 'ALL' ? undefined : selectedProjectId);

  const {
    data: projects = [],
  } = useProjectsMinimalQuery(currentUser?.id);

  const error = issuesError ? (issuesError as Error).message : null;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    setCurrentPage(1);
    setSelectedIds([]);
  }, [debouncedSearch, severityFilter, stateFilter, selectedProjectId, selectedSubProjectId, assignedToMe, datePreset, customDate]);

  const activeMobileFilterCount =
    (stateFilter !== 'OPEN' ? 1 : 0) +
    (severityFilter !== 'ALL' ? 1 : 0) +
    (selectedProjectId !== 'ALL' ? 1 : 0) +
    (assignedToMe ? 1 : 0) +
    (datePreset !== 'ALL' ? 1 : 0);

  // Modals & Toast
  const [showRaiseModal, setShowRaiseModal] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [selectedEvidence, setSelectedEvidence] = useState<{ issueId: string; attachment: IssueAttachment } | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenIssueId, setReopenIssueId] = useState<string | null>(null);
  const [reopenComment, setReopenComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [toastMessage, setToastMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const showToast = (type: 'error' | 'success', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  const handleMarkIssueResolved = async (issue: Issue) => {
    try {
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
    } catch (err: any) {
      showToast('error', err.message || 'Failed to mark issue resolved');
    }
  };

  const handleVerifyCloseIssue = async (issue: Issue) => {
    try {
      const res = await apiFetch(`/api/issues/${issue.id}/verify-close`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to verify and close issue');
      showToast('success', 'Issue verified and closed.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to verify and close issue');
    }
  };

  const handleCloseIssue = async (issueId: string) => {
    try {
      const targetIssue = issues.find((i) => i.id === issueId);
      const res = await apiFetch(`/api/issues/${issueId}/close`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to close issue');
      showToast('success', 'Issue closed.');
      invalidateIssueQueries(queryClient, currentUser?.id, targetIssue?.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, targetIssue?.projectId, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    }
  };

  const handleReopenIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenComment.trim()) {
      showToast('error', 'A comment explaining the reason is strictly required when reopening an issue.');
      return;
    }
    if (submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const targetIssue = issues.find((i) => i.id === reopenIssueId);
      const res = await apiFetch(`/api/issues/${reopenIssueId}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: reopenComment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reopen issue');

      showToast('success', 'Issue reopened.');
      setShowReopenModal(false);
      setReopenComment('');
      setReopenIssueId(null);
      invalidateIssueQueries(queryClient, currentUser?.id, targetIssue?.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, targetIssue?.projectId, { issues: true });
    } catch (err: any) {
      showToast('error', err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const [deletingIssueId, setDeletingIssueId] = useState<string | null>(null);
  const [deleteConfirmIssue, setDeleteConfirmIssue] = useState<Issue | null>(null);

  const handleConfirmDeleteIssue = async () => {
    const issue = deleteConfirmIssue;
    if (!issue) return;

    try {
      setDeletingIssueId(issue.id);
      const res = await apiFetch(`/api/issues/${issue.id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete issue');
      }

      setDeleteConfirmIssue(null);
      showToast('success', 'Issue and evidence files deleted permanently from cloud storage.');
      invalidateIssueQueries(queryClient, currentUser?.id, issue.projectId);
      invalidateProjectQueries(queryClient, currentUser?.id, issue.projectId, { issues: true });
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete issue');
    } finally {
      setDeletingIssueId(null);
    }
  };

  const handleDeleteAttachment = async (issueId: string, attachmentId: string) => {
    try {
      const res = await apiFetch(`/api/issues/${issueId}/attachments/${attachmentId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete attachment');
      }
      setSelectedEvidence(null);
      showToast('success', 'Attachment deleted permanently from cloud storage.');
      invalidateIssueQueries(queryClient, currentUser?.id);
    } catch (err: any) {
      showToast('error', err.message || 'Failed to delete attachment');
    }
  };

  const handleExportExcel = async () => {
    if (isExporting || filteredIssues.length === 0) return;
    try {
      setIsExporting(true);
      if (selectedIds.length > 0) {
        await exportIssuesToExcel({ ids: selectedIds });
      } else {
        await exportIssuesToExcel({
          severity: severityFilter,
          state: stateFilter,
          projectId: selectedProjectId,
          subProjectId: selectedProjectId !== 'ALL' ? selectedSubProjectId : 'ALL',
          assignedToMe,
          search: debouncedSearch,
          fromDate,
          toDate,
        });
      }
      showToast(
        'success',
        selectedIds.length > 0
          ? `Exported ${selectedIds.length} selected issue(s) to Excel (.xlsx).`
          : 'Issues exported to Excel (.xlsx).'
      );
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to export issues to Excel.');
    } finally {
      setIsExporting(false);
    }
  };

  const toggleSelectIssue = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const visibleIds = paginatedIssues.map((i) => i.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  // If server-side filtered, issues already match; ensure client fallback match if needed
  const filteredIssues = issues;
  const totalPages = Math.ceil(filteredIssues.length / pageSize) || 1;
  const paginatedIssues = filteredIssues.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-3 pb-16 max-w-full overflow-hidden sm:overflow-visible">
      {/* Toast */}
      {toastMessage && (
        <div
          className={`fixed top-16 right-4 left-4 sm:left-auto z-50 p-4 rounded-2xl shadow-lg border max-w-md animate-in slide-in-from-top-2 text-xs flex items-center justify-between gap-3 ${
            toastMessage.type === 'error'
              ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]'
              : 'bg-[#EBF2EB] text-[#2D5A34] border-[#C4D9C5]'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMessage.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-[#B3261E] shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#2D5A34] shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compact Top Header */}
      <div className="flex items-center justify-between gap-3 py-1">
        <div className="min-w-0 flex items-baseline gap-2.5 flex-wrap">
          <h1 className="font-display text-lg sm:text-xl font-bold text-ink tracking-tight">
            Issues
          </h1>
          <p className="text-xs text-muted truncate hidden sm:inline">
            Operational defect &amp; response tracker
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            id="export-issues-excel-btn"
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting || loading || filteredIssues.length === 0}
            className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed border bg-surface-subtle hover:bg-surface-hover border-line text-ink"
            title={
              selectedIds.length > 0
                ? `Export ${selectedIds.length} selected issue(s) to Excel (.xlsx)`
                : 'Export filtered issues to Excel (.xlsx)'
            }
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-accent" />
            )}
            <span className="hidden sm:inline">
              {isExporting ? 'Exporting...' : 'Export Excel'}
            </span>
            <span className="sm:hidden">{isExporting ? '...' : 'Export'}</span>
          </button>

          <button
            id="raise-issue-main-btn"
            onClick={() => setShowRaiseModal(true)}
            className="crest-btn-primary shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="sm:hidden">Raise</span>
            <span className="hidden sm:inline">Raise Issue</span>
          </button>
        </div>
      </div>

      {/* Slim Single-Row Clickable KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 bg-surface border border-line rounded-xl overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-line">
        {[
          {
            id: 'total',
            label: 'Total',
            mobileLabel: 'Total',
            value: summaryLoading ? '...' : issueSummary?.total ?? 0,
            active: stateFilter === 'ALL' && severityFilter === 'ALL',
            accentDot: 'bg-brand',
            valueClass: 'text-ink',
            onClick: () => {
              setStateFilter('ALL');
              setSeverityFilter('ALL');
            },
          },
          {
            id: 'open',
            label: 'Active / Open',
            mobileLabel: 'Open',
            value: summaryLoading ? '...' : issueSummary?.openCount ?? 0,
            active: stateFilter === 'OPEN' && severityFilter === 'ALL',
            accentDot: 'bg-amber-500',
            valueClass: 'text-ink',
            onClick: () => {
              setStateFilter('OPEN');
              setSeverityFilter('ALL');
            },
          },
          {
            id: 'critical',
            label: 'Critical',
            mobileLabel: 'Critical',
            value: summaryLoading ? '...' : issueSummary?.criticalCount ?? 0,
            active: severityFilter === 'Critical',
            accentDot: 'bg-red-600',
            valueClass: 'text-red-600 [[data-theme="dark"]_&]:text-red-400',
            onClick: () => {
              setSeverityFilter((prev) => (prev === 'Critical' ? 'ALL' : 'Critical'));
              setStateFilter('OPEN');
            },
          },
          {
            id: 'closed',
            label: 'Resolved / Closed',
            mobileLabel: 'Closed',
            value: summaryLoading ? '...' : issueSummary?.closedCount ?? 0,
            active: stateFilter === 'CLOSED' && severityFilter === 'ALL',
            accentDot: 'bg-emerald-600',
            valueClass: 'text-emerald-700 [[data-theme="dark"]_&]:text-emerald-400',
            onClick: () => {
              setStateFilter('CLOSED');
              setSeverityFilter('ALL');
            },
          },
        ].map((kpi) => (
          <button
            key={kpi.id}
            type="button"
            onClick={kpi.onClick}
            className={`px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
              kpi.active
                ? 'bg-accent-soft/45 ring-1 ring-inset ring-brand/40'
                : 'hover:bg-surface-hover/60'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted uppercase tracking-wider truncate">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${kpi.accentDot}`} />
              <span className="sm:hidden truncate">{kpi.mobileLabel}</span>
              <span className="hidden sm:inline truncate">{kpi.label}</span>
            </span>
            <span className={`text-sm font-bold tabular-nums shrink-0 ${kpi.valueClass}`}>
              {kpi.value}
            </span>
          </button>
        ))}
      </div>

      {/* Unified Single-Row Filter Toolbar */}
      <div className="space-y-2">
        <div className="flex flex-row items-center gap-2 flex-wrap lg:flex-nowrap">
          <div className="relative flex-1 min-w-[140px]">
            <Search className="w-3.5 h-3.5 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="issues-search-input"
              type="text"
              placeholder="Search issues, IDs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-surface border border-line text-xs text-ink placeholder:text-muted focus:outline-none focus:border-brand h-[36px]"
            />
          </div>

          {/* Desktop Unified Controls */}
          <div className="hidden sm:flex items-center gap-2 flex-wrap lg:flex-nowrap shrink-0">
            <SoftSelect
              value={stateFilter}
              onChange={(val) => setStateFilter(val as any)}
              className="w-36 [&>button]:h-[36px] [&>button]:py-1.5"
              aria-label="Filter by status"
              options={[
                { value: 'OPEN', label: 'Active / Open' },
                { value: 'PENDING_VERIFICATION', label: 'Awaiting Verification' },
                { value: 'CLOSED', label: 'Closed' },
                { value: 'ALL', label: 'All Status' },
              ]}
            />

            <SoftSelect
              value={severityFilter}
              onChange={(val) => setSeverityFilter(val)}
              className="w-32 [&>button]:h-[36px] [&>button]:py-1.5"
              aria-label="Filter by severity"
              options={[
                { value: 'ALL', label: 'All Severity' },
                { value: 'Critical', label: 'Critical' },
                { value: 'Major', label: 'Major' },
                { value: 'Minor', label: 'Minor' },
              ]}
            />

            <SoftSelect
              value={selectedProjectId}
              onChange={(val) => {
                setSelectedProjectId(val);
                setSelectedSubProjectId('ALL');
              }}
              className="w-36 [&>button]:h-[36px] [&>button]:py-1.5"
              aria-label="Filter by project"
              options={[
                { value: 'ALL', label: 'All Projects' },
                ...projects.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />

            {selectedProjectId !== 'ALL' && projectSubProjects.length > 0 && (
              <SoftSelect
                value={selectedSubProjectId}
                onChange={(val) => setSelectedSubProjectId(val)}
                className="w-36 [&>button]:h-[36px] [&>button]:py-1.5"
                aria-label="Filter by sub-project"
                options={[
                  { value: 'ALL', label: 'All Sub-Projects' },
                  { value: 'MAIN', label: 'Main Only' },
                  ...projectSubProjects.map((sp) => ({
                    value: sp.id,
                    label: sp.name,
                  })),
                ]}
              />
            )}

            <SoftSelect
              value={datePreset}
              onChange={(val) => {
                setDatePreset(val as 'ALL' | 'TODAY' | '7D' | '30D' | 'CUSTOM');
                if (val !== 'CUSTOM') setCustomDate('');
              }}
              className="w-32 [&>button]:h-[36px] [&>button]:py-1.5"
              aria-label="Filter by date"
              options={[
                { value: 'ALL', label: 'All Dates' },
                { value: 'TODAY', label: 'Today' },
                { value: '7D', label: 'Last 7d' },
                { value: '30D', label: 'Last 30d' },
                { value: 'CUSTOM', label: 'Pick Date' },
              ]}
            />

            {datePreset === 'CUSTOM' && (
              <input
                type="date"
                aria-label="Filter by custom date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="px-2.5 py-1 rounded-xl bg-surface border border-brand/50 text-xs text-ink h-[36px] focus:outline-hidden cursor-pointer"
              />
            )}

            <button
              type="button"
              onClick={() => setAssignedToMe((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors h-[36px] cursor-pointer flex items-center gap-1.5 shrink-0 border whitespace-nowrap ${
                assignedToMe
                  ? 'bg-brand text-[var(--theme-on-brand)] border-brand shadow-2xs'
                  : 'bg-surface hover:bg-surface-hover border-line text-ink'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Assigned to Me
            </button>
          </div>

          {/* FILTERS button — mobile only */}
          <button
            type="button"
            id="issues-mobile-filters-btn"
            onClick={() => setShowMobileFilters((prev) => !prev)}
            className={`sm:hidden shrink-0 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all h-[36px] cursor-pointer flex items-center gap-1.5 ${
              showMobileFilters || activeMobileFilterCount > 0
                ? 'bg-brand text-[var(--theme-on-brand)] border-brand'
                : 'bg-surface text-ink border-line-strong hover:bg-surface-subtle'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeMobileFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-white text-brand text-[10px] font-bold flex items-center justify-center">
                {activeMobileFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Compact Mobile Filter Panel */}
        {showMobileFilters && (
          <div className="sm:hidden p-3 rounded-xl bg-surface border border-line-strong shadow-xs space-y-2.5 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-1.5 border-b border-line">
              <span className="text-[11px] font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-accent" />
                Filter Issues
              </span>
              {activeMobileFilterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStateFilter('OPEN');
                    setSeverityFilter('ALL');
                    setSelectedProjectId('ALL');
                    setSelectedSubProjectId('ALL');
                    setAssignedToMe(false);
                    setDatePreset('ALL');
                    setCustomDate('');
                  }}
                  className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                >
                  Reset all
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <SoftSelect
                value={stateFilter}
                onChange={(val) => setStateFilter(val as any)}
                className="w-full"
                aria-label="Filter by issue status"
                options={[
                  { value: 'OPEN', label: 'Active Issues' },
                  { value: 'PENDING_VERIFICATION', label: 'Pending Verification' },
                  { value: 'CLOSED', label: 'Closed Issues' },
                  { value: 'ALL', label: 'All Status' },
                ]}
              />

              <SoftSelect
                value={severityFilter}
                onChange={(val) => setSeverityFilter(val)}
                className="w-full"
                aria-label="Filter by issue severity"
                options={[
                  { value: 'ALL', label: 'All Severity' },
                  { value: 'Critical', label: 'Critical' },
                  { value: 'Major', label: 'Major' },
                  { value: 'Minor', label: 'Minor' },
                ]}
              />

              <SoftSelect
                value={selectedProjectId}
                onChange={(val) => {
                  setSelectedProjectId(val);
                  setSelectedSubProjectId('ALL');
                }}
                className="w-full"
                aria-label="Filter by project"
                options={[
                  { value: 'ALL', label: 'All Projects' },
                  ...projects.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />

              <SoftSelect
                value={datePreset}
                onChange={(val) => {
                  setDatePreset(val as 'ALL' | 'TODAY' | '7D' | '30D' | 'CUSTOM');
                  if (val !== 'CUSTOM') setCustomDate('');
                }}
                className="w-full"
                aria-label="Filter by date"
                options={[
                  { value: 'ALL', label: 'All Dates' },
                  { value: 'TODAY', label: 'Today' },
                  { value: '7D', label: 'Last 7d' },
                  { value: '30D', label: 'Last 30d' },
                  { value: 'CUSTOM', label: 'Pick Date' },
                ]}
              />
            </div>

            {selectedProjectId !== 'ALL' && projectSubProjects.length > 0 && (
              <SoftSelect
                value={selectedSubProjectId}
                onChange={(val) => setSelectedSubProjectId(val)}
                className="w-full"
                aria-label="Filter by sub-project"
                options={[
                  { value: 'ALL', label: 'All (Main + Sub-Projects)' },
                  { value: 'MAIN', label: 'Main Project Only' },
                  ...projectSubProjects.map((sp) => ({
                    value: sp.id,
                    label: `${sp.name} (${sp.type})`,
                  })),
                ]}
              />
            )}

            {datePreset === 'CUSTOM' && (
              <input
                type="date"
                aria-label="Filter by custom date"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-subtle border border-line text-xs text-ink"
              />
            )}

            <button
              type="button"
              onClick={() => setAssignedToMe((prev) => !prev)}
              className={`w-full px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 border ${
                assignedToMe
                  ? 'bg-brand text-[var(--theme-on-brand)] border-brand'
                  : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Assigned to Me
            </button>
          </div>
        )}
      </div>

      {/* Loading state */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="p-5 rounded-2xl bg-surface/70 border border-line animate-pulse space-y-2.5"
            >
              <div className="h-4 w-1/3 bg-surface-hover rounded-md" />
              <div className="h-3 w-3/4 bg-surface-hover rounded-md" />
            </div>
          ))}
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FEE2E2] border border-[#FECACA] text-[#991B1B] text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => fetchIssues()} className="px-3 py-1 bg-surface rounded-lg text-xs font-semibold">
            Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && filteredIssues.length === 0 && (
        <div className="p-10 rounded-2xl bg-surface border border-line text-center space-y-3">
          <CheckCircle2 className="w-12 h-12 text-[#526E55] mx-auto opacity-80" />
          <h3 className="font-display text-lg font-bold text-ink">No issues found</h3>
          <p className="text-xs text-muted max-w-sm mx-auto">
            {searchQuery || severityFilter !== 'ALL' || stateFilter !== 'OPEN'
              ? 'No issues match your current filters.'
              : 'All systems operational. No active issues recorded.'}
          </p>
        </div>
      )}

      {/* Issues List: High-Density Table */}
      {!loading && !error && filteredIssues.length > 0 && (
        <>
          {selectedIds.length > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-accent-soft/40 border border-brand/35 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink">
                {selectedIds.length} issue{selectedIds.length === 1 ? '' : 's'} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={isExporting}
                  className="px-2.5 py-1 rounded-lg bg-surface border border-line hover:bg-surface-hover font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-accent" />
                  Export Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1 rounded-lg text-muted hover:text-ink hover:bg-surface-hover font-semibold cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          <IssueTableList
            issues={paginatedIssues}
            showProjectColumn={selectedProjectId === 'ALL'}
            onProjectClick={(pid) => onSelectProject(pid, 'issues')}
            selectable={true}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelectIssue}
            onToggleSelectAll={toggleSelectAll}
            allSelected={
              paginatedIssues.length > 0 &&
              paginatedIssues.every((i) => selectedIds.includes(i.id))
            }
            canManageIssue={(issue) =>
              isCEO ||
              (isProjectOwner &&
                (issue.project?.ownerId === currentUser?.id ||
                  issue.raisedBy === currentUser?.id ||
                  issue.ownerId === currentUser?.id)) ||
              issue.raisedBy === currentUser?.id ||
              issue.ownerId === currentUser?.id
            }
            canMarkResolved={(issue) =>
              issue.assigneeId === currentUser?.id ||
              isCEO ||
              isProjectOwner ||
              issue.ownerId === currentUser?.id
            }
            canVerifyOrReopen={(issue) =>
              issue.raisedBy === currentUser?.id ||
              isCEO ||
              isProjectOwner ||
              issue.ownerId === currentUser?.id
            }
            onEditIssue={(issue) => {
              setEditingIssue(issue);
              setShowRaiseModal(true);
            }}
            onMarkResolved={handleMarkIssueResolved}
            onVerifyClose={handleVerifyCloseIssue}
            onCloseIssue={(issue) => handleCloseIssue(issue.id)}
            onReopenIssue={(issue) => {
              setReopenIssueId(issue.id);
              setShowReopenModal(true);
            }}
            onDeleteIssue={(issue) => setDeleteConfirmIssue(issue)}
            pagination={{
              currentPage,
              pageSize,
              totalItems: filteredIssues.length,
              onPageChange: setCurrentPage,
              onPageSizeChange: (size) => {
                setPageSize(size);
                setCurrentPage(1);
              },
            }}
          />
        </>
      )}

      {/* RAISE / EDIT ISSUE MODAL */}
      <RaiseIssueModal
        isOpen={showRaiseModal}
        onClose={() => {
          setShowRaiseModal(false);
          setEditingIssue(null);
        }}
        onSuccess={(savedIssue) => {
          showToast(
            'success',
            editingIssue
              ? `Issue "${savedIssue.title}" updated successfully.`
              : `Issue "${savedIssue.title}" registered successfully.`
          );
          setEditingIssue(null);
          invalidateIssueQueries(queryClient, currentUser?.id, savedIssue.projectId);
          invalidateProjectQueries(queryClient, currentUser?.id, savedIssue.projectId, { issues: true });
        }}
        projects={projects}
        initialProjectId={selectedProjectId !== 'ALL' ? selectedProjectId : undefined}
        editingIssue={editingIssue}
      />

      {/* EVIDENCE VIEWER LIGHTBOX MODAL */}
      {selectedEvidence && (
        <IssueEvidenceViewer
          issueId={selectedEvidence.issueId}
          attachment={selectedEvidence.attachment}
          onClose={() => setSelectedEvidence(null)}
          onDeleteAttachment={handleDeleteAttachment}
        />
      )}

      {/* REOPEN ISSUE MODAL */}
      {showReopenModal && (
        <div 
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setShowReopenModal(false)}
        >
          <div 
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 max-h-[92vh] sm:max-h-[90vh] overflow-y-auto animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1.5 bg-line-strong rounded-full mx-auto sm:hidden" />
            <div className="flex items-center justify-between">
              <h4 className="font-display text-lg font-bold text-ink">Reopen Issue</h4>
              <button 
                onClick={() => setShowReopenModal(false)} 
                className="p-2 text-gray-400 hover:text-black rounded-xl hover:bg-surface-subtle min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-muted">
              A non-empty comment explaining the recurrence or reason is strictly required.
            </p>
            <form onSubmit={handleReopenIssue} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">
                  Reopen Justification <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={reopenComment}
                  onChange={(e) => setReopenComment(e.target.value)}
                  placeholder="Explain why this issue is being reopened..."
                  className="w-full p-2.5 rounded-xl border border-line-strong text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReopenModal(false)}
                  className="px-4 py-2.5 rounded-full text-xs font-semibold bg-surface-subtle hover:bg-surface-hover min-h-[44px] cursor-pointer flex-1 sm:flex-none"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-brand text-white hover:bg-brand-hover min-h-[44px] shadow-xs cursor-pointer active:scale-95 flex-1 sm:flex-none"
                >
                  Confirm Reopen
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE ISSUE CONFIRMATION MODAL */}
      {deleteConfirmIssue && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
          onClick={() => setDeleteConfirmIssue(null)}
        >
          <div
            className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl border-t sm:border border-line space-y-4 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h4 className="font-display text-base font-bold text-ink">Delete Issue Permanently</h4>
              <button
                type="button"
                onClick={() => setDeleteConfirmIssue(null)}
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Are you sure you want to permanently delete{' '}
              <span className="font-semibold text-ink">"{deleteConfirmIssue.title}"</span>
              {(deleteConfirmIssue.attachments?.length || 0) > 0
                ? ` and its ${deleteConfirmIssue.attachments?.length} attachment(s)`
                : ''}
              ? This will permanently remove the issue and its cloud storage files.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteConfirmIssue(null)}
                disabled={deletingIssueId === deleteConfirmIssue.id}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-surface-subtle hover:bg-surface-hover text-ink border border-line cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteIssue}
                disabled={deletingIssueId === deleteConfirmIssue.id}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
              >
                {deletingIssueId === deleteConfirmIssue.id && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                Delete Issue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
