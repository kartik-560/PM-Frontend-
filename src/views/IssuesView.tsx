import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch, apiUrl } from '../lib/api.ts';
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

  const handleDeleteIssue = async (issue: Issue) => {
    const attCount = issue.attachments?.length || 0;
    const confirmMsg =
      attCount > 0
        ? `Are you sure you want to permanently delete this issue and its ${attCount} image/document attachment(s)?\n\nThis will also permanently delete the files from Cloudinary storage.`
        : `Are you sure you want to permanently delete this issue?`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    try {
      setDeletingIssueId(issue.id);
      const res = await apiFetch(`/api/issues/${issue.id}`, {
        method: 'DELETE',
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to delete issue');
      }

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
    const visibleIds = filteredIssues.map((i) => i.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : visibleIds);
  };

  // If server-side filtered, issues already match; ensure client fallback match if needed
  const filteredIssues = issues;
  const totalPages = Math.ceil(filteredIssues.length / pageSize) || 1;
  const paginatedIssues = filteredIssues.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-5 sm:space-y-6 pb-20 sm:pb-24 max-w-full overflow-hidden sm:overflow-visible">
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

      {/* Header — title + action */}
      <div className="flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-ink tracking-tight">
            Issues
          </h1>
          <p className="text-xs lg:text-sm text-muted mt-0.5 break-words">
            Events that have already occurred and require operational response.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-2 rounded-xl text-xs font-medium text-muted hover:text-ink hover:bg-surface-hover border border-line transition-colors cursor-pointer"
            >
              Clear ({selectedIds.length})
            </button>
          )}
          <button
            id="export-issues-excel-btn"
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting || loading || filteredIssues.length === 0}
            className={`shrink-0 px-3 py-2 sm:px-3.5 rounded-xl text-xs lg:text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed border ${
              selectedIds.length > 0
                ? 'bg-accent-soft border-brand/50 text-brand hover:bg-surface-hover'
                : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
            }`}
            title={
              selectedIds.length > 0
                ? `Export ${selectedIds.length} selected issue(s) to Excel (.xlsx)`
                : 'Export filtered issues to Excel (.xlsx)'
            }
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-accent" />
            )}
            <span className="hidden sm:inline">
              {isExporting
                ? 'Exporting...'
                : selectedIds.length > 0
                  ? `Export Selected (${selectedIds.length})`
                  : 'Export Excel'}
            </span>
            <span className="sm:hidden">
              {isExporting
                ? '...'
                : selectedIds.length > 0
                  ? `Export (${selectedIds.length})`
                  : 'Export'}
            </span>
          </button>

          <button
            id="raise-issue-main-btn"
            onClick={() => setShowRaiseModal(true)}
            className="crest-btn-primary shrink-0 px-3.5 py-2 sm:px-4 rounded-xl text-xs lg:text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="sm:hidden">Raise</span>
            <span className="hidden sm:inline">Raise Issue</span>
          </button>
        </div>
      </div>

      {/* Decoupled Issue Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#A8245B]">
          <div className="text-[11px] font-semibold text-muted uppercase tracking-wider">Total Issues</div>
          <div className="text-xl sm:text-2xl font-bold text-ink mt-1 tabular-nums">
            {summaryLoading ? '...' : issueSummary?.total ?? 0}
          </div>
        </div>
        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#D49446]">
          <div className="text-[11px] font-semibold text-[#D49446] uppercase tracking-wider flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D49446]" /> Active / Open
          </div>
          <div className="text-xl sm:text-2xl font-bold text-ink mt-1 tabular-nums">
            {summaryLoading ? '...' : issueSummary?.openCount ?? 0}
          </div>
        </div>
        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-rose-500/80">
          <div className="text-[11px] font-semibold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
            <AlertOctagon className="w-3.5 h-3.5 text-rose-400" /> Critical Severity
          </div>
          <div className="text-xl sm:text-2xl font-bold text-rose-300 mt-1 tabular-nums">
            {summaryLoading ? '...' : issueSummary?.criticalCount ?? 0}
          </div>
        </div>
        <div className="crest-surface p-4 rounded-xl border-t-2 border-t-emerald-500/80">
          <div className="text-[11px] font-semibold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Resolved / Closed
          </div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-300 mt-1 tabular-nums">
            {summaryLoading ? '...' : issueSummary?.closedCount ?? 0}
          </div>
        </div>
      </div>

      {/* Filters & Controls */}
      <div className="space-y-2.5 sm:space-y-3">
        {/* Row 1: Search input + FILTERS button on mobile */}
        <div className="flex flex-row items-center gap-2 sm:gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-muted absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="issues-search-input"
              type="text"
              placeholder="Search issues, summaries..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 sm:pl-10 pr-3 sm:pr-4 py-2 sm:py-2.5 rounded-xl bg-surface border border-line text-xs sm:text-sm text-ink placeholder:text-muted focus:outline-none focus:border-brand min-h-[36px] sm:min-h-[44px]"
            />
          </div>

          {/* FILTERS button — mobile only */}
          <button
            type="button"
            id="issues-mobile-filters-btn"
            onClick={() => setShowMobileFilters((prev) => !prev)}
            className={`sm:hidden shrink-0 px-3.5 py-2 rounded-full border text-xs font-bold transition-all min-h-[36px] cursor-pointer flex items-center gap-1.5 shadow-2xs ${
              showMobileFilters || activeMobileFilterCount > 0
                ? 'bg-accent text-white border-accent'
                : 'bg-surface text-ink border-line-strong hover:bg-surface-subtle'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>FILTERS</span>
            {activeMobileFilterCount > 0 && (
              <span className="w-4 h-4 rounded-full bg-white text-accent text-[10px] font-bold flex items-center justify-center -mr-0.5">
                {activeMobileFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Compact Mobile Filter Panel */}
        {showMobileFilters && (
          <div className="sm:hidden p-3.5 rounded-2xl bg-surface border border-line-strong shadow-xs space-y-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <span className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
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

            <div className="space-y-2.5">
              {/* Status Filter */}
              <div>
                <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                  Status
                </label>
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
              </div>

              {/* Severity Filter */}
              <div>
                <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                  Severity
                </label>
                <SoftSelect
                  value={severityFilter}
                  onChange={(val) => setSeverityFilter(val)}
                  className="w-full"
                  aria-label="Filter by issue severity"
                  options={[
                    { value: 'ALL', label: 'All Severity Levels' },
                    { value: 'Critical', label: 'Critical' },
                    { value: 'Major', label: 'Major' },
                    { value: 'Minor', label: 'Minor' },
                  ]}
                />
              </div>

              {/* Project Filter */}
              <div>
                <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                  Project
                </label>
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
              </div>

              {selectedProjectId !== 'ALL' && projectSubProjects.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase tracking-wider mb-1">
                    Sub-Project
                  </label>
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
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setAssignedToMe((prev) => !prev)}
                  className={`w-full px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center gap-1.5 border ${
                    assignedToMe
                      ? 'bg-brand text-[var(--theme-on-brand)] border-brand shadow-2xs'
                      : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Assigned to Me
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Desktop: pill chips */}
        <div className="hidden sm:flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {/* State */}
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-full border border-line shrink-0">
            <button
              onClick={() => setStateFilter('OPEN')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                stateFilter === 'OPEN' ? 'bg-accent text-white shadow-2xs' : 'text-muted'
              }`}
            >
              Active
            </button>
            <button
              onClick={() => setStateFilter('PENDING_VERIFICATION')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center whitespace-nowrap ${
                stateFilter === 'PENDING_VERIFICATION' ? 'bg-accent text-white shadow-2xs' : 'text-muted'
              }`}
            >
              Pending Verification
            </button>
            <button
              onClick={() => setStateFilter('CLOSED')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                stateFilter === 'CLOSED' ? 'bg-accent text-white shadow-2xs' : 'text-muted'
              }`}
            >
              Closed
            </button>
            <button
              onClick={() => setStateFilter('ALL')}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                stateFilter === 'ALL' ? 'bg-accent text-white shadow-2xs' : 'text-muted'
              }`}
            >
              All
            </button>
          </div>

          {/* Severity */}
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-full border border-line shrink-0">
            {['ALL', 'Critical', 'Major', 'Minor'].map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center ${
                  severityFilter === sev ? 'bg-accent text-white shadow-2xs' : 'text-muted'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          <div className="h-6 w-px bg-line shrink-0" />

          <button
            type="button"
            onClick={() => setAssignedToMe((prev) => !prev)}
            className={`px-3.5 py-2 rounded-full text-xs font-semibold transition-colors min-h-[44px] cursor-pointer flex items-center justify-center gap-1.5 shrink-0 border ${
              assignedToMe
                ? 'bg-brand text-[var(--theme-on-brand)] border-brand shadow-2xs'
                : 'bg-surface-subtle hover:bg-surface-hover border-line text-ink'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Assigned to Me
          </button>

          {/* Project dropdown */}
          <SoftSelect
            value={selectedProjectId}
            onChange={(val) => {
              setSelectedProjectId(val);
              setSelectedSubProjectId('ALL');
            }}
            aria-label="Filter by project"
            options={[
              { value: 'ALL', label: 'All Projects' },
              ...projects.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />

          {/* Sub-Project dropdown when a project is selected */}
          {selectedProjectId !== 'ALL' && projectSubProjects.length > 0 && (
            <SoftSelect
              value={selectedSubProjectId}
              onChange={(val) => setSelectedSubProjectId(val)}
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

          {/* Page size dropdown */}
          <SoftSelect
            value={String(pageSize)}
            onChange={(val) => {
              setPageSize(Number(val));
              setCurrentPage(1);
            }}
            aria-label="Issues per page"
            className="ml-auto"
            options={[
              { value: '10', label: '10 / page' },
              { value: '20', label: '20 / page' },
              { value: '50', label: '50 / page' },
            ]}
          />
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-line/60">
          <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-full border border-line overflow-x-auto no-scrollbar">
            {[
              { id: 'ALL', label: 'All Dates' },
              { id: 'TODAY', label: 'Today' },
              { id: '7D', label: 'Last 7d' },
              { id: '30D', label: 'Last 30d' },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setDatePreset(preset.id as 'ALL' | 'TODAY' | '7D' | '30D');
                  setCustomDate('');
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                  datePreset === preset.id
                    ? 'bg-brand text-white shadow-2xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <input
            type="date"
            aria-label="Filter by custom date"
            value={customDate}
            onChange={(e) => {
              const val = e.target.value;
              setCustomDate(val);
              setDatePreset(val ? 'CUSTOM' : 'ALL');
            }}
            className={`px-3 py-1.5 rounded-xl bg-surface-subtle border text-xs text-ink focus:outline-hidden transition-colors cursor-pointer ${
              datePreset === 'CUSTOM' && customDate
                ? 'border-brand ring-2 ring-brand/25'
                : 'border-line hover:border-line-strong'
            }`}
          />
        </div>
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

      {/* Issues List: Dense Table (md+) & Stacked Cards (< md) */}
      {!loading && !error && filteredIssues.length > 0 && (
        <>
          <div className="hidden md:block crest-surface rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="crest-table-header">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all filtered issues"
                      checked={
                        filteredIssues.length > 0 &&
                        filteredIssues.every((i) => selectedIds.includes(i.id))
                      }
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">Issue &amp; Project</th>
                  <th className="py-3 px-4">Severity</th>
                  <th className="py-3 px-4">State</th>
                  <th className="py-3 px-4">Assignee</th>
                  <th className="py-3 px-4">Raised</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {paginatedIssues.map((issue) => {
                  const isClosed = issue.state === 'Closed';
                  const canManageIssue =
                    isCEO ||
                    (isProjectOwner &&
                      (issue.project?.ownerId === currentUser?.id ||
                        issue.raisedBy === currentUser?.id ||
                        issue.ownerId === currentUser?.id)) ||
                    issue.raisedBy === currentUser?.id ||
                    issue.ownerId === currentUser?.id;
                  return (
                    <tr
                      key={issue.id}
                      id={`issue-item-${issue.id}`}
                      className={`hover:bg-surface-hover/50 transition-colors ${
                        selectedIds.includes(issue.id) ? 'bg-accent-soft/40' : ''
                      }`}
                    >
                      <td className="py-3 pl-4 pr-2 w-10 align-top">
                        <input
                          type="checkbox"
                          aria-label={`Select issue ${issue.title}`}
                          checked={selectedIds.includes(issue.id)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSelectIssue(issue.id)}
                          className="mt-1 h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <div className="font-semibold text-sm text-ink truncate">{issue.title}</div>
                        <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-muted">
                          <button
                            type="button"
                            onClick={() => onSelectProject(issue.projectId, 'issues')}
                            className="hover:text-accent cursor-pointer truncate"
                          >
                            {issue.project?.name}
                          </button>
                          {issue.subProject && (
                            <>
                              <span>&bull;</span>
                              <span className="text-accent truncate">{issue.subProject.name}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <SeverityBadge severity={issue.severity} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isClosed
                              ? 'bg-surface-subtle text-muted border-line'
                              : issue.state === 'Pending Verification'
                                ? 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
                                : 'bg-accent-soft text-brand border-[#A8245B]/40'
                          }`}
                        >
                          {issue.state === 'Pending Verification' ? 'Awaiting Verification' : issue.state}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {issue.assignee ? (
                          <span className="inline-flex items-center gap-1.5 text-ink">
                            <img
                              src={
                                issue.assignee.avatarUrl ||
                                `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(issue.assignee.name)}`
                              }
                              alt={issue.assignee.name}
                              className="w-5 h-5 rounded-full border border-line"
                            />
                            <span className="truncate max-w-[110px]">{issue.assignee.name}</span>
                          </span>
                        ) : (
                          <span className="text-muted">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-muted tabular-nums whitespace-nowrap">
                        {new Date(issue.raisedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {canManageIssue && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingIssue(issue);
                                setShowRaiseModal(true);
                              }}
                              className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
                              title="Edit issue"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isClosed && canManageIssue ? (
                            <button
                              onClick={() => {
                                setReopenIssueId(issue.id);
                                setShowReopenModal(true);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-surface-subtle hover:bg-surface-hover border border-line text-[11px] font-semibold text-ink cursor-pointer"
                            >
                              Reopen
                            </button>
                          ) : !isClosed && canManageIssue ? (
                            <button
                              onClick={() => handleCloseIssue(issue.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 cursor-pointer"
                            >
                              Close
                            </button>
                          ) : null}
                          {canManageIssue && (
                            <button
                              onClick={() => handleDeleteIssue(issue)}
                              disabled={deletingIssueId === issue.id}
                              className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer disabled:opacity-50"
                              title="Delete issue"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => onSelectProject(issue.projectId, 'issues')}
                            className="p-1.5 rounded-lg text-muted hover:text-accent hover:bg-surface-subtle cursor-pointer"
                            title="View in project"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden space-y-3">
            <div className="flex items-center justify-between px-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={
                    filteredIssues.length > 0 &&
                    filteredIssues.every((i) => selectedIds.includes(i.id))
                  }
                  onChange={toggleSelectAll}
                  className="h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer"
                />
                <span>Select All ({filteredIssues.length})</span>
              </label>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs font-semibold text-brand cursor-pointer"
                >
                  Clear ({selectedIds.length})
                </button>
              )}
            </div>
            {paginatedIssues.map((issue) => {
              const isClosed = issue.state === 'Closed';
              const canManageIssue =
                isCEO ||
                (isProjectOwner &&
                  (issue.project?.ownerId === currentUser?.id ||
                    issue.raisedBy === currentUser?.id ||
                    issue.ownerId === currentUser?.id)) ||
                issue.raisedBy === currentUser?.id ||
                issue.ownerId === currentUser?.id;
              return (
                <div
                  key={issue.id}
                  className="crest-surface p-4 rounded-xl space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Select issue ${issue.title}`}
                        checked={selectedIds.includes(issue.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelectIssue(issue.id)}
                        className="mt-1 h-4 w-4 rounded border-line-strong accent-[#A8245B] cursor-pointer shrink-0"
                      />
                      <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <SeverityBadge severity={issue.severity} />
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                            isClosed
                              ? 'bg-surface-subtle text-muted border-line'
                              : issue.state === 'Pending Verification'
                                ? 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
                                : 'bg-accent-soft text-brand border-transparent'
                          }`}
                        >
                          {issue.state === 'Pending Verification' ? 'Awaiting Verification' : issue.state}
                        </span>
                      </div>
                      <h4 className="font-bold text-sm text-ink leading-snug">{issue.title}</h4>
                      <p className="text-xs text-muted line-clamp-2">{issue.detail}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted pt-2 border-t border-line">
                    <span className="truncate">{issue.project?.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      {!isClosed && canManageIssue && (
                        <button
                          onClick={() => handleCloseIssue(issue.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                        >
                          Close
                        </button>
                      )}
                      <button
                        onClick={() => onSelectProject(issue.projectId, 'issues')}
                        className="text-accent font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        View <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {filteredIssues.length > pageSize && (
        <div className="flex items-center justify-between pt-4 border-t border-line text-xs text-muted">
          <div>
            Page <span className="font-semibold text-ink">{currentPage}</span> of{' '}
            <span className="font-semibold text-ink">{totalPages}</span> ({filteredIssues.length} total)
          </div>
          <div className="flex items-center gap-2">
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-3.5 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
            >
              Previous
            </button>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-3.5 py-1.5 rounded-lg border border-line-strong bg-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed font-medium text-ink cursor-pointer transition-colors"
            >
              Next
            </button>
          </div>
        </div>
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
    </div>
  );
};
