import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  ListChecks,
  Plane,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Table2,
  Users,
  XCircle,
} from 'lucide-react';
import { LeaveRequest } from '../types.ts';
import { StatusBadge } from './StatusBadge.tsx';

interface LeadershipDashboardProps {
  currentUserName?: string;
  data: any;
  pendingLeaves: LeaveRequest[];
  onRefresh: () => void;
  onSelectProject: (projectId: string, initialTab?: string) => void;
  onLeaveDecision: (leave: LeaveRequest, action: 'APPROVE' | 'SEND_BACK' | 'REJECT') => void;
}

const fmtDate = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export const LeadershipDashboard: React.FC<LeadershipDashboardProps> = ({
  currentUserName,
  data,
  pendingLeaves,
  onRefresh,
  onSelectProject,
  onLeaveDecision,
}) => {
  const navigate = useNavigate();
  const [portfolioViewMode, setPortfolioViewMode] = useState<'table' | 'cards'>('table');
  const [portfolioFilter, setPortfolioFilter] = useState<'ALL' | 'NEEDS_ATTENTION' | 'ON_TRACK'>('ALL');
  const [alertFilter, setAlertFilter] = useState<'ALL' | 'CRITICAL' | 'RISKS'>('ALL');
  const [alertsExpanded, setAlertsExpanded] = useState(true);
  const [leavesExpanded, setLeavesExpanded] = useState(true);

  const summary = data?.summary || {};
  const taskDist = data?.taskDistribution || {
    total: 0,
    completed: 0,
    inProgress: 0,
    blocked: 0,
    notStarted: 0,
    overdue: 0,
  };
  const leadershipHealth = data?.leadershipHealth || {};
  const projects: any[] = data?.dashboardProjects || [];
  const alerts: any[] = data?.alerts || [];

  const totalProjects = projects.length;
  const onTrackCount = summary.onTrackCount ?? projects.filter((p) => p.status === 'ON_TRACK').length;
  const offTrackOrRiskCount = projects.filter(
    (p) => p.status === 'OFF_TRACK' || p.status === 'AT_RISK'
  ).length;
  const needsAttentionCount = projects.filter(
    (p) => p.status === 'OFF_TRACK' || p.status === 'AT_RISK' || p.isStalled
  ).length;

  const activeTasksTotal =
    (taskDist.inProgress || 0) + (taskDist.blocked || 0) + (taskDist.notStarted || 0);
  const openIssuesCount = leadershipHealth.openIssuesCount ?? 0;
  const criticalHighIssuesCount = leadershipHealth.criticalHighIssuesCount ?? summary.criticalIssuesCount ?? 0;
  const openRisksCount = leadershipHealth.openRisksCount ?? summary.highRisksCount ?? 0;
  const actionRequiredCount = leadershipHealth.actionRequiredCount ?? 0;

  const sortedProjects = useMemo(() => {
    const statusWeight = (st: string) =>
      st === 'OFF_TRACK' ? 0 : st === 'AT_RISK' ? 1 : 2;
    return [...projects].sort((a, b) => {
      const sw = statusWeight(a.status) - statusWeight(b.status);
      if (sw !== 0) return sw;
      if (Boolean(a.isStalled) !== Boolean(b.isStalled)) return a.isStalled ? -1 : 1;
      const varA = typeof a.variance === 'number' ? a.variance : (a.progress || 0) - (a.plan || 0);
      const varB = typeof b.variance === 'number' ? b.variance : (b.progress || 0) - (b.plan || 0);
      if (varA !== varB) return varA - varB;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [projects]);

  const filteredProjects = useMemo(() => {
    if (portfolioFilter === 'NEEDS_ATTENTION') {
      return sortedProjects.filter(
        (p) => p.status === 'OFF_TRACK' || p.status === 'AT_RISK' || p.isStalled
      );
    }
    if (portfolioFilter === 'ON_TRACK') {
      return sortedProjects.filter((p) => p.status === 'ON_TRACK' && !p.isStalled);
    }
    return sortedProjects;
  }, [portfolioFilter, sortedProjects]);

  const filteredAlerts = useMemo(() => {
    if (alertFilter === 'CRITICAL') {
      return alerts.filter(
        (a) => a.severity === 'Critical' || a.category === 'CRITICAL_ISSUE' || a.category === 'BLOCKED'
      );
    }
    if (alertFilter === 'RISKS') {
      return alerts.filter(
        (a) =>
          a.category === 'HIGH_RISK' ||
          a.category === 'RISK_FLAG' ||
          a.category === 'PROJECT_RISK' ||
          a.category === 'APPROVAL'
      );
    }
    return alerts;
  }, [alertFilter, alerts]);

  const bothClear = alerts.length === 0 && pendingLeaves.length === 0;
  const totalAllocatedHours = leadershipHealth.totalAllocatedHours ?? data?.workloadMetrics?.teamDistribution?.totalAllocatedHours ?? 0;
  const activeLoadByMember: Array<{
    id: string;
    name: string;
    role: string;
    openTasks: number;
    openIssues: number;
  }> = leadershipHealth.activeLoadByMember || [];

  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span className="uppercase tracking-wider font-semibold">{todayLabel}</span>
            <span>&bull;</span>
            <span className="px-2 py-0.5 rounded-full bg-brand/10 text-brand font-semibold border border-brand/20">
              Executive Command
            </span>
            <span>&bull;</span>
            <span>{totalProjects} Projects</span>
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-ink mt-1">
            Welcome back, {currentUserName?.split(' ')[0] || 'Leader'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-[var(--theme-on-brand)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <FolderKanban className="w-3.5 h-3.5" />
            <span>Projects</span>
          </button>
        </div>
      </div>

      {/* Top 4 High-Signal KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* 1. Portfolio Health */}
        <button
          type="button"
          onClick={() => {
            setPortfolioFilter(offTrackOrRiskCount > 0 ? 'NEEDS_ATTENTION' : 'ALL');
            document.getElementById('leadership-portfolio-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>Portfolio Health</span>
            <FolderKanban className="w-4 h-4 text-brand" />
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-bold text-ink tabular-nums">
              {onTrackCount} / {totalProjects} On Track
            </span>
          </div>
          <div className="text-xs text-muted tabular-nums flex items-center gap-2 flex-wrap">
            {offTrackOrRiskCount > 0 ? (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                {offTrackOrRiskCount} At Risk / Off Track
              </span>
            ) : (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                All projects on schedule
              </span>
            )}
          </div>
        </button>

        {/* 2. Action Required */}
        <button
          type="button"
          onClick={() => {
            setPortfolioFilter('NEEDS_ATTENTION');
            setAlertsExpanded(true);
            const alertsEl = document.getElementById('leadership-alerts-section');
            if (alertsEl) {
              alertsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
              document.getElementById('leadership-portfolio-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }}
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>Action Required</span>
            <AlertTriangle
              className={`w-4 h-4 ${actionRequiredCount > 0 ? 'text-amber-500' : 'text-emerald-500'}`}
            />
          </div>
          <div
            className={`text-2xl font-bold tabular-nums ${
              actionRequiredCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-ink'
            }`}
          >
            {actionRequiredCount}
          </div>
          <div className="text-xs text-muted tabular-nums">
            {offTrackOrRiskCount} flagged proj &middot; {taskDist.overdue || 0} overdue &middot;{' '}
            {leadershipHealth.pendingApprovalsCount || 0} approvals
          </div>
        </button>

        {/* 3. Open Issues & Quality */}
        <button
          type="button"
          onClick={() => navigate('/issues')}
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>Open Issues &amp; Quality</span>
            <AlertOctagon
              className={`w-4 h-4 ${criticalHighIssuesCount > 0 ? 'text-rose-500' : 'text-muted'}`}
            />
          </div>
          <div className="text-2xl font-bold text-ink tabular-nums">
            {openIssuesCount} Open Issues
          </div>
          <div className="text-xs text-muted tabular-nums">
            {criticalHighIssuesCount > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {criticalHighIssuesCount} Critical / Major
              </span>
            ) : (
              <span>0 Critical / Major</span>
            )}{' '}
            &middot; {openRisksCount} Open {openRisksCount === 1 ? 'Risk' : 'Risks'}
          </div>
        </button>

        {/* 4. Task Delivery (100% Reconciled with Task Distribution) */}
        <button
          type="button"
          onClick={() =>
            document.getElementById('org-task-distribution')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>Task Delivery</span>
            <ListChecks className="w-4 h-4 text-brand" />
          </div>
          <div className="text-2xl font-bold text-ink tabular-nums">
            {activeTasksTotal} Active
          </div>
          <div className="text-xs text-muted tabular-nums">
            {taskDist.inProgress || 0} In Progress &middot; {taskDist.notStarted || 0} Not Started
            {(taskDist.overdue || 0) > 0 && (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {' '}&middot; {taskDist.overdue} Overdue
              </span>
            )}
          </div>
        </button>
      </div>

      {/* Auto-Collapsing Priority Alerts & Leave Approvals Strip */}
      {bothClear ? (
        <div className="crest-surface rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>0 Priority Alerts &middot; 0 Pending Leave Approvals</span>
          </div>
          <span className="text-[11px] text-muted hidden sm:inline">
            No red flags or pending decisions across the organization
          </span>
        </div>
      ) : (
        <div id="leadership-alerts-section" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Priority Alerts & Red Flags */}
          <div className="crest-surface rounded-2xl overflow-hidden">
            <div
              onClick={() => setAlertsExpanded((v) => !v)}
              className="px-4 py-3 border-b border-line bg-surface-subtle/60 flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                {alertsExpanded ? (
                  <ChevronDown className="w-4 h-4 text-muted" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-muted" />
                )}
                <ShieldAlert className="w-4 h-4 text-brand" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                  Priority Alerts &amp; Blockers ({alerts.length})
                </h2>
              </div>

              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                {(['ALL', 'CRITICAL', 'RISKS'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setAlertFilter(f)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      alertFilter === f
                        ? 'bg-brand text-[var(--theme-on-brand)]'
                        : 'bg-surface border border-line text-muted hover:text-ink'
                    }`}
                  >
                    {f === 'ALL' ? 'All' : f === 'CRITICAL' ? 'Critical' : 'Risks'}
                  </button>
                ))}
              </div>
            </div>

            {alertsExpanded && (
              <div className="max-h-72 overflow-y-auto divide-y divide-line">
                {filteredAlerts.length === 0 ? (
                  <div className="p-5 text-center text-xs text-muted">
                    No alerts match this filter.
                  </div>
                ) : (
                  filteredAlerts.slice(0, 12).map((alert) => (
                    <div
                      key={alert.id}
                      onClick={() =>
                        alert.linkUrl ? navigate(alert.linkUrl) : alert.projectId && onSelectProject(alert.projectId)
                      }
                      className="px-4 py-3 hover:bg-surface-hover/60 cursor-pointer flex items-start justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              alert.severity === 'Critical' ? 'bg-rose-500' : 'bg-amber-500'
                            }`}
                          />
                          <span className="text-xs font-semibold text-ink truncate">
                            {alert.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted mt-0.5 line-clamp-1">
                          {alert.projectName} &middot; {alert.subtitle}
                        </p>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-muted shrink-0 mt-1" />
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Pending Leave Approvals */}
          <div className="crest-surface rounded-2xl overflow-hidden">
            <div
              onClick={() => setLeavesExpanded((v) => !v)}
              className="px-4 py-3 border-b border-line bg-surface-subtle/60 flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="flex items-center gap-2">
                {leavesExpanded ? (
                  <ChevronDown className="w-4 h-4 text-muted" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-muted" />
                )}
                <Plane className="w-4 h-4 text-brand" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                  Organization Leave Approvals ({pendingLeaves.length})
                </h2>
              </div>
            </div>

            {leavesExpanded && (
              <div className="max-h-72 overflow-y-auto divide-y divide-line">
                {pendingLeaves.length === 0 ? (
                  <div className="p-5 text-center text-xs text-muted">
                    No pending leave approvals.
                  </div>
                ) : (
                  pendingLeaves.map((leave) => (
                    <div
                      key={leave.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink truncate">
                          {leave.requester?.name || 'Team Member'} &middot; {leave.leaveType}
                        </p>
                        <p className="text-[11px] text-muted">
                          {fmtDate(leave.startDate)} – {fmtDate(leave.endDate)}
                          {leave.reason ? ` · "${leave.reason}"` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onLeaveDecision(leave, 'APPROVE')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="w-3 h-3" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => onLeaveDecision(leave, 'SEND_BACK')}
                          className="px-2 py-1 rounded-lg border border-line bg-surface-subtle hover:bg-surface-hover text-[11px] font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Send Back
                        </button>
                        <button
                          type="button"
                          onClick={() => onLeaveDecision(leave, 'REJECT')}
                          className="px-2 py-1 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3 h-3" />
                          Decline
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Above-the-Fold Portfolio & Engineering Health Table */}
      <div id="leadership-portfolio-section" className="crest-surface rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-line bg-surface-subtle/60 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-sm font-bold text-ink">
              Portfolio &amp; Engineering Health
            </h2>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { key: 'ALL', label: `All (${totalProjects})` },
                  { key: 'NEEDS_ATTENTION', label: `Needs Attention (${needsAttentionCount})` },
                  { key: 'ON_TRACK', label: `On Track (${totalProjects - needsAttentionCount})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setPortfolioFilter(pill.key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    portfolioFilter === pill.key
                      ? 'bg-brand text-[var(--theme-on-brand)]'
                      : 'bg-surface border border-line text-muted hover:text-ink'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1 bg-surface border border-line rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setPortfolioViewMode('table')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                portfolioViewMode === 'table'
                  ? 'bg-brand text-[var(--theme-on-brand)]'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setPortfolioViewMode('cards')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                portfolioViewMode === 'cards'
                  ? 'bg-brand text-[var(--theme-on-brand)]'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
          </div>
        </div>

        {filteredProjects.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted">
            No projects match the selected portfolio filter.
          </div>
        ) : portfolioViewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-surface-subtle/40 text-[11px] font-bold uppercase tracking-wider text-muted">
                  <th className="py-2.5 px-4">Project &amp; Owner</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Progress vs. Plan</th>
                  <th className="py-2.5 px-3">Tasks</th>
                  <th className="py-2.5 px-3">Open Issues</th>
                  <th className="py-2.5 px-3">Team</th>
                  <th className="py-2.5 px-4 text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {filteredProjects.map((p) => {
                  const delta = typeof p.variance === 'number' ? p.variance : (p.progress || 0) - (p.plan || 0);
                  return (
                    <tr
                      key={p.id}
                      onClick={() => onSelectProject(p.id)}
                      className="hover:bg-surface-hover/60 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-ink flex items-center gap-1.5">
                          <span>{p.name}</span>
                          {p.isStalled && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                              0 Tasks Planned
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted">
                          Owner: {p.owner?.name || 'Unassigned'}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <StatusBadge status={p.status} isOverridden={p.isOverridden} size="sm" />
                      </td>
                      <td className="py-3 px-3 min-w-[160px]">
                        <div className="flex items-center justify-between text-[11px] tabular-nums mb-1">
                          <span className="font-semibold text-ink">{p.progress}%</span>
                          <span
                            className={`font-semibold ${
                              delta < -10
                                ? 'text-rose-600 dark:text-rose-400'
                                : delta < 0
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {delta >= 0 ? `+${delta}%` : `${delta}%`} vs {p.plan}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-surface-subtle border border-line overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(0, p.progress || 0))}%`,
                              background:
                                p.status === 'OFF_TRACK'
                                  ? '#DC2626'
                                  : p.status === 'AT_RISK'
                                    ? '#D97706'
                                    : '#10B981',
                            }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-ink">
                          {p.completedTasksCount}/{p.totalTasksCount}
                        </div>
                        {(p.overdueTasks || 0) > 0 && (
                          <div className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                            {p.overdueTasks} overdue
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                        <span className="font-semibold text-ink">{p.openIssues ?? 0}</span>
                        {(p.criticalHighIssues || 0) > 0 && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                            {p.criticalHighIssues} Crit/Maj
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[11px] text-muted tabular-nums">
                        {p.staffCount ?? 0} staff / {p.internCount ?? 0} intern
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                          Open <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredProjects.map((p) => (
              <div
                key={p.id}
                onClick={() => onSelectProject(p.id)}
                className="p-4 rounded-xl bg-surface-subtle/40 border border-line hover:border-brand/40 cursor-pointer space-y-2.5 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-ink truncate">{p.name}</h4>
                    <p className="text-[11px] text-muted">Owner: {p.owner?.name || 'Unassigned'}</p>
                  </div>
                  <StatusBadge status={p.status} isOverridden={p.isOverridden} size="sm" />
                </div>
                <div className="flex items-center justify-between text-xs tabular-nums text-muted">
                  <span>
                    Progress: <strong className="text-ink">{p.progress}%</strong> (Plan {p.plan}%)
                  </span>
                  <span>
                    Tasks: <strong className="text-ink">{p.completedTasksCount}/{p.totalTasksCount}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Row: Reconciled Task Distribution + Honest Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Organization Task Status Distribution */}
        <div id="org-task-distribution" className="crest-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-ink">
                Organization Task Status Distribution
              </h3>
              <p className="text-[11px] text-muted">
                Reconciled across all visible project &amp; general tasks
              </p>
            </div>
            <span className="text-xs font-bold text-ink tabular-nums">
              {taskDist.total} Total Tasks
            </span>
          </div>

          {taskDist.total > 0 && (
            <div className="h-3 w-full rounded-full bg-surface-subtle border border-line overflow-hidden flex">
              <div
                style={{ width: `${(taskDist.completed / taskDist.total) * 100}%` }}
                className="bg-emerald-500"
                title={`Completed: ${taskDist.completed}`}
              />
              <div
                style={{ width: `${(taskDist.inProgress / taskDist.total) * 100}%` }}
                className="bg-sky-500"
                title={`In Progress: ${taskDist.inProgress}`}
              />
              <div
                style={{ width: `${(taskDist.blocked / taskDist.total) * 100}%` }}
                className="bg-rose-500"
                title={`Blocked: ${taskDist.blocked}`}
              />
              <div
                style={{ width: `${(taskDist.notStarted / taskDist.total) * 100}%` }}
                className="bg-slate-400"
                title={`Not Started: ${taskDist.notStarted}`}
              />
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
            <div className="p-2.5 rounded-xl bg-surface-subtle border border-line">
              <div className="text-[11px] text-muted">Completed</div>
              <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                {taskDist.completed}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-subtle border border-line">
              <div className="text-[11px] text-muted">In Progress</div>
              <div className="text-base font-bold text-sky-600 dark:text-sky-400">
                {taskDist.inProgress}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-subtle border border-line">
              <div className="text-[11px] text-muted">Blocked</div>
              <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                {taskDist.blocked}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-surface-subtle border border-line">
              <div className="text-[11px] text-muted">Not Started</div>
              <div className="text-base font-bold text-ink">{taskDist.notStarted}</div>
            </div>
          </div>
        </div>

        {/* Honest Org Workload / Active Load by Member */}
        <div className="crest-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-ink">
                {totalAllocatedHours > 0 ? 'Org Workload' : 'Active Load by Member'}
              </h3>
              <p className="text-[11px] text-muted">
                {totalAllocatedHours > 0
                  ? 'Weekly hour allocation across team members'
                  : 'Showing active task/issue load (weekly hour allocations not configured)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/workload')}
              className="text-xs font-semibold text-brand hover:underline cursor-pointer shrink-0"
            >
              Workload &rarr;
            </button>
          </div>

          {totalAllocatedHours > 0 && data?.workloadMetrics?.teamDistribution ? (
            <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25">
                <div className="text-lg font-bold text-rose-600 dark:text-rose-400">
                  {data.workloadMetrics.teamDistribution.overallocatedCount}
                </div>
                <div className="text-[11px] text-muted font-medium">Overallocated</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                <div className="text-lg font-bold text-amber-600 dark:text-amber-400">
                  {data.workloadMetrics.teamDistribution.balancedCount}
                </div>
                <div className="text-[11px] text-muted font-medium">Balanced</div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {data.workloadMetrics.teamDistribution.availableCount}
                </div>
                <div className="text-[11px] text-muted font-medium">Available</div>
              </div>
            </div>
          ) : activeLoadByMember.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted">
              No active tasks or open issues currently assigned to team members.
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {activeLoadByMember.map((m) => (
                <div
                  key={m.id}
                  className="px-3 py-2 rounded-xl bg-surface-subtle border border-line flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-ink truncate block">{m.name}</span>
                    <span className="text-[10px] text-muted">{m.role}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="px-2 py-0.5 rounded-full bg-surface border border-line text-[11px] font-semibold text-ink">
                      {m.openTasks} {m.openTasks === 1 ? 'task' : 'tasks'}
                    </span>
                    {m.openIssues > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {m.openIssues} {m.openIssues === 1 ? 'issue' : 'issues'}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
