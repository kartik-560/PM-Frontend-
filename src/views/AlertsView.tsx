import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { useAlertsQuery, useCalendarTodayQuery, useLeaveRequestsQuery, queryKeys } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import {
  LeaveRequest,
  DashboardProject,
} from '../types.ts';
import { StatusBadge, SeverityBadge } from '../components/StatusBadge.tsx';
import {
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  Clock,
  ShieldAlert,
  ArrowRight,
  Filter,
  CheckSquare,
  Calendar,
  Plane,
  ChevronDown,
  ChevronRight,
  X,
  CheckCheck,
  RotateCcw,
  Ban,
  Users,
  Briefcase,
  Activity,
  IdCard,
  Receipt,
  Award,
} from 'lucide-react';

const leaveStatusStyle = (status: string) => {
  switch (status) {
    case 'Approved':
      return 'bg-success-soft text-success border-success/30';
    case 'Sent back':
      return 'bg-warning-soft text-warning border-warning/30';
    case 'Declined':
      return 'bg-danger-soft text-danger border-danger/30';
    default:
      return 'bg-surface-subtle text-muted border-line';
  }
};

const fmtDate = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

interface AlertsViewProps {
  onSelectProject: (projectId: string, initialTab?: string) => void;
  onSelectIssue?: (issueId: string) => void;
  onShowCalendar?: () => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({ onSelectProject, onShowCalendar }) => {
  const navigate = useNavigate();
  const { currentUser, isCEO, isSuperAdmin } = useAuth();
  const isEmployeeCornerEnabled = Boolean(
    currentUser && !isSuperAdmin && currentUser.company?.employeeCornerEnabled === true
  );
  const {
    data,
    isLoading: loading,
    error: alertsError,
    refetch: fetchAlerts,
  } = useAlertsQuery(currentUser?.id);

  const {
    data: todayEvents = [],
    isLoading: todayEventsLoading,
    refetch: fetchTodayEvents,
  } = useCalendarTodayQuery(currentUser?.id);

  const {
    data: leaveRequests = [],
    isLoading: leaveLoading,
  } = useLeaveRequestsQuery(currentUser?.id);

  const error = alertsError ? (alertsError as Error).message : null;
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'CRITICAL' | 'RISKS' | 'MY_TASKS'>('ALL');

  // Leave requests (CEO / Manager)
  const [showLeaveSection, setShowLeaveSection] = useState(true);
  const [decidingLeave, setDecidingLeave] = useState<LeaveRequest | null>(null);
  const [leaveDecisionAction, setLeaveDecisionAction] = useState<'APPROVE' | 'SEND_BACK' | 'REJECT'>('APPROVE');
  const [leaveReviewNote, setLeaveReviewNote] = useState('');
  const [leaveDeciding, setLeaveDeciding] = useState(false);
  const [leaveToast, setLeaveToast] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const handleLeaveDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decidingLeave) return;
    if (submittingRef.current || leaveDeciding) return;
    submittingRef.current = true;
    setLeaveDeciding(true);

    try {
      const res = await apiFetch(`/api/leave/${decidingLeave.id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: leaveDecisionAction,
          reviewNote: leaveReviewNote.trim(),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to process decision');
      }

      setDecidingLeave(null);
      setLeaveReviewNote('');
      const actionLabel =
        leaveDecisionAction === 'APPROVE'
          ? 'approved'
          : leaveDecisionAction === 'SEND_BACK'
          ? 'sent back'
          : 'declined';
      setLeaveToast(`Leave request ${actionLabel} successfully`);
      setTimeout(() => setLeaveToast(null), 4000);

      queryClient.invalidateQueries({ queryKey: queryKeys.leaveRequests(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.badges(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.workload(currentUser?.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.calendar(currentUser?.id) });
    } catch (err: any) {
      setLeaveToast(err.message || 'Failed to process decision');
      setTimeout(() => setLeaveToast(null), 4000);
    } finally {
      submittingRef.current = false;
      setLeaveDeciding(false);
    }
  };

  const filteredAlerts = (data?.alerts || []).filter((item) => {
    if (activeFilter === 'CRITICAL') return item.category === 'CRITICAL_ISSUE';
    if (activeFilter === 'RISKS') return item.category === 'HIGH_RISK' || item.category === 'RISK_FLAG';
    if (activeFilter === 'MY_TASKS') return item.category === 'TASK' || item.category === 'QUALITY_CHECK';
    return true;
  });

  const isExecutiveDashboard =
    isCEO || (data?.dashboardScope?.isExecutive ?? false) || data?.dashboardScope?.roleRank === 1;
  const isManagerDashboard =
    !isExecutiveDashboard &&
    ((data?.dashboardScope?.roleRank ?? 99) <= 2 ||
      (data?.dashboardScope?.isManager ?? false) ||
      (currentUser?.roleRank !== undefined && currentUser.roleRank <= 2));

  const isLeavePassed = (leave: LeaveRequest) => {
    if (leave.status === 'Pending') return false;
    const end = new Date(leave.endDate);
    end.setHours(23, 59, 59, 999);
    return end.getTime() < Date.now();
  };

  const activeDashboardLeaves = leaveRequests.filter((leave) => !isLeavePassed(leave));

  const canReviewLeaves =
    isExecutiveDashboard ||
    isManagerDashboard ||
    (data?.dashboardScope?.isManager ?? false) ||
    activeDashboardLeaves.some((l) => l.requestedBy !== currentUser?.id);

  const reviewableLeaves = activeDashboardLeaves.filter((l) => l.requestedBy !== currentUser?.id);
  const pendingApprovals = reviewableLeaves.filter((l) => l.status === 'Pending');

  const todayTasks = todayEvents.filter((event: any) => (event.extendedProps?.type || 'task') === 'task');
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const renderProjectCard = (p: DashboardProject) => {
    const internCount = p.members.filter((m) => m.isIntern).length;
    const staffCount = p.members.filter((m) => !m.isIntern).length;

    return (
      <div
        key={p.id}
        onClick={() => onSelectProject(p.id)}
        className="crest-surface p-4 rounded-xl hover:border-brand/50 transition-all cursor-pointer space-y-3 flex flex-col justify-between"
      >
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-bold text-sm text-ink truncate">{p.name}</h4>
                <StatusBadge status={p.status} />
              </div>
              {p.goal && <p className="text-xs text-muted line-clamp-2 mt-1">{p.goal}</p>}
            </div>
            <ArrowRight className="w-4 h-4 text-muted shrink-0 mt-0.5" />
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-muted">
                Progress: <strong className="text-ink">{p.progress}%</strong>
              </span>
              <span className="text-muted">
                Plan: <strong className="text-ink">{p.plan}%</strong>
              </span>
            </div>
            <div className="h-1.5 w-full bg-surface-subtle rounded-full overflow-hidden border border-line">
              <div
                style={{ width: `${Math.min(p.progress, 100)}%` }}
                className={`h-full rounded-full ${
                  p.status === 'ON_TRACK'
                    ? 'bg-emerald-500'
                    : p.status === 'AT_RISK'
                    ? 'bg-[#D49446]'
                    : 'bg-rose-500'
                }`}
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-muted pt-0.5 tabular-nums">
            <span>
              Tasks: <strong className="text-ink">{p.completedTasksCount}/{p.totalTasksCount}</strong>
            </span>
            <span>
              Owner: <strong className="text-ink">{p.owner?.name || 'Unassigned'}</strong>
            </span>
          </div>
        </div>

        <div className="pt-2.5 border-t border-line flex items-center justify-between text-[11px] text-muted">
          <span className="font-semibold flex items-center gap-1">
            <Users className="w-3 h-3 text-accent" />
            {p.members.length} members
          </span>
          <span>
            {internCount > 0 ? `${internCount} intern • ` : ''}
            {staffCount} staff
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-20 sm:pb-24 max-w-full">
      {/* Leave toast */}
      {leaveToast && (
        <div className="fixed top-16 right-4 left-4 sm:left-auto z-50 px-4 py-3 rounded-xl crest-surface border-[#A8245B]/50 text-ink text-xs font-semibold shadow-2xl">
          {leaveToast}
        </div>
      )}

      {/* Row 1: Compact Greeting Header + Single-Line KPI Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              {todayLabel}
            </span>
            <span className="text-muted text-xs">&bull;</span>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent-soft text-brand border border-[#A8245B]/40">
              {isExecutiveDashboard
                ? 'Executive Command'
                : isManagerDashboard
                ? `${currentUser?.role || 'Leadership'} Operations`
                : `${currentUser?.role || 'Workspace'} Pulse`}
            </span>
            {data?.dashboardScope && (
              <span className="text-[11px] text-muted tabular-nums">
                {data.dashboardScope.visibleProjectsCount} Projects
                {data.workloadMetrics?.teamDistribution
                  ? ` • ${data.workloadMetrics.teamDistribution.totalTeam} Members`
                  : ''}
              </span>
            )}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight">
            Welcome back, {currentUser?.name?.split(' ')[0] || 'Team'}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => fetchAlerts()}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface hover:bg-surface-hover border border-line text-muted hover:text-ink transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="crest-btn-primary px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5"
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Projects</span>
          </button>
        </div>
      </div>

      {/* Single-Line KPI Strip */}
      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="crest-surface p-4 rounded-xl h-24 animate-pulse space-y-2"
            >
              <div className="h-3 w-20 bg-surface-hover rounded" />
              <div className="h-6 w-12 bg-surface-hover rounded" />
            </div>
          ))}
        </div>
      ) : (
        data?.summary && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="crest-surface p-4 rounded-xl border-t-2 border-t-rose-500/80 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted truncate">
                  Critical Issues
                </span>
                <div className="w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  <AlertOctagon className="w-3.5 h-3.5 text-rose-400" />
                </div>
              </div>
              <div className="mt-2 text-2xl font-bold text-ink tabular-nums tracking-tight">
                {data.summary.criticalIssuesCount}
              </div>
              <span className="text-[11px] text-muted mt-0.5 truncate">Affects project health</span>
            </div>

            {isCEO || String(currentUser?.role || '').trim().toUpperCase() === 'CEO' ? (
              <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#D49446]/90 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted truncate">
                    Active Tasks
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                    <CheckSquare className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                </div>
                <div className="mt-2 text-2xl font-bold text-ink tabular-nums tracking-tight">
                  {data.summary.activeTasks?.total ?? 0}
                </div>
                <span className="text-[11px] text-muted mt-0.5 truncate">
                  {data.summary.activeTasks?.projectTasks ?? 0} project &bull;{' '}
                  {data.summary.activeTasks?.generalTasks ?? 0} general
                </span>
              </div>
            ) : (
              <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#D49446]/90 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted truncate">
                    High Risks
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                </div>
                <div className="mt-2 text-2xl font-bold text-ink tabular-nums tracking-tight">
                  {data.summary.highRisksCount}
                </div>
                <span className="text-[11px] text-muted mt-0.5 truncate">Requires mitigation</span>
              </div>
            )}

            <div className="crest-surface p-4 rounded-xl border-t-2 border-t-[#A8245B]/90 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted truncate">
                  Blocked Tasks
                </span>
                <div className="w-7 h-7 rounded-lg bg-accent-soft border border-[#A8245B]/40 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-3.5 h-3.5 text-brand" />
                </div>
              </div>
              <div className="mt-2 text-2xl font-bold text-ink tabular-nums tracking-tight">
                {data.summary.blockedTasksCount}
              </div>
              <span className="text-[11px] text-muted mt-0.5 truncate">Work stoppage</span>
            </div>

            <div className="crest-surface p-4 rounded-xl border-t-2 border-t-emerald-500/80 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted truncate">
                  {isExecutiveDashboard ? 'Org Projects' : isManagerDashboard ? 'Team Tasks' : 'Active Tasks'}
                </span>
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                </div>
              </div>
              <div className="mt-2 text-2xl font-bold text-ink tabular-nums tracking-tight">
                {isExecutiveDashboard
                  ? data.summary.totalProjectsCount
                  : isManagerDashboard
                  ? data.taskDistribution?.total ?? data.summary.myTasksCount
                  : data.summary.myTasksCount}
              </div>
              <span className="text-[11px] text-muted mt-0.5 truncate">
                {isExecutiveDashboard
                  ? `${data.summary.onTrackCount} on track`
                  : isManagerDashboard
                  ? 'Authorized team scope'
                  : 'Assigned to you'}
              </span>
            </div>
          </div>
        )
      )}

      {/* Row 2: 8/4 Asymmetric Bento Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Primary Stream (8 cols) */}
        <div className="lg:col-span-8 space-y-6 min-w-0">
          {/* 1. Priority Alerts & Blockers Feed */}
          <div className="crest-surface rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-accent" />
                <h2 className="text-sm font-bold text-ink tracking-tight">
                  Priority Alerts &amp; Blockers
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-surface-subtle border border-line text-[11px] font-semibold text-muted tabular-nums">
                  {filteredAlerts.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <Filter className="w-3.5 h-3.5 text-muted shrink-0 mr-0.5" />
                {[
                  { key: 'ALL', label: 'All' },
                  { key: 'CRITICAL', label: 'Critical' },
                  { key: 'RISKS', label: 'Risks' },
                  { key: 'MY_TASKS', label: 'My Work' },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setActiveFilter(f.key as any)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      activeFilter === f.key
                        ? 'bg-accent-soft text-ink border border-[#A8245B]/50'
                        : 'text-muted hover:text-ink hover:bg-surface-subtle border border-transparent'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-14 rounded-xl bg-surface-subtle animate-pulse" />
                ))}
              </div>
            ) : error ? (
              <div className="p-5 flex items-center justify-between gap-3 text-xs text-rose-300 bg-rose-500/10">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => fetchAlerts()}
                  className="px-3 py-1.5 rounded-lg bg-surface border border-line text-ink font-semibold cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : filteredAlerts.length === 0 ? (
              <div className="p-8 text-center space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                <p className="text-sm font-semibold text-ink">All clear! No pending alerts</p>
                <p className="text-xs text-muted">
                  No open critical issues, unmitigated risks, or blocked tasks match this filter.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {filteredAlerts.map((item) => {
                  const severityBar =
                    item.severity === 'Critical' || item.category === 'BLOCKED'
                      ? 'bg-rose-500'
                      : item.severity === 'High'
                      ? 'bg-[#D49446]'
                      : 'bg-[#A8245B]';

                  return (
                    <div
                      key={item.id}
                      id={`alert-card-${item.id}`}
                      onClick={() => {
                        if (!item.projectId) {
                          navigate('/general-tasks');
                          return;
                        }
                        if (item.category === 'CRITICAL_ISSUE') {
                          onSelectProject(item.projectId, 'issues');
                        } else if (item.category === 'HIGH_RISK') {
                          onSelectProject(item.projectId, 'risks');
                        } else {
                          onSelectProject(item.projectId, 'tasks');
                        }
                      }}
                      className="px-5 py-3.5 hover:bg-surface-hover/50 transition-colors cursor-pointer group flex items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <span className={`w-1.5 h-9 rounded-full shrink-0 mt-0.5 ${severityBar}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-ink group-hover:text-accent transition-colors truncate">
                              {item.title}
                            </span>
                            {item.severity === 'Critical' && <SeverityBadge severity="Critical" />}
                            {item.severity === 'High' && <SeverityBadge severity="High" />}
                            {item.category === 'BLOCKED' && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                BLOCKED
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted truncate mt-0.5">
                            <span className="text-ink/80 font-medium">{item.projectName}</span>
                            {item.subtitle ? ` — ${item.subtitle}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs font-semibold text-muted group-hover:text-ink shrink-0">
                        <span className="hidden sm:inline">Inspect</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 2. Pending Leave / Actionable Approvals Queue */}
          {canReviewLeaves && (
            <div className="crest-surface rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowLeaveSection(!showLeaveSection)}
                className="w-full flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-surface-hover/40 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Plane className="w-4 h-4 text-accent" />
                  <span className="font-bold text-sm text-ink">
                    {isExecutiveDashboard ? 'Organization Leave Approvals' : 'Team Leave Approvals'}
                  </span>
                  {pendingApprovals.length > 0 && (
                    <span className="text-[10px] font-bold bg-brand text-white px-2 py-0.5 rounded-full tabular-nums">
                      {pendingApprovals.length} pending
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-muted transition-transform duration-200 ${
                    showLeaveSection ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showLeaveSection && (
                <div className="border-t border-line divide-y divide-line">
                  {leaveLoading ? (
                    <div className="p-5 space-y-2">
                      {[1, 2].map((i) => (
                        <div key={i} className="h-14 bg-surface-subtle rounded-xl animate-pulse" />
                      ))}
                    </div>
                  ) : activeDashboardLeaves.length === 0 ? (
                    <div className="p-6 text-center space-y-1">
                      <Plane className="w-6 h-6 text-muted mx-auto" />
                      <p className="text-xs text-muted">No active leave requests within your scope.</p>
                    </div>
                  ) : (
                    activeDashboardLeaves.map((leave) => {
                      const isSelf = leave.requestedBy === currentUser?.id;
                      return (
                        <div key={leave.id} className="px-5 py-4 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={
                                  leave.requester?.avatarUrl ||
                                  `https://api.dicebear.com/7.x/initials/svg?seed=${leave.requester?.name || 'User'}`
                                }
                                alt={leave.requester?.name}
                                className="w-8 h-8 rounded-full border border-line shrink-0"
                                referrerPolicy="no-referrer"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-bold text-ink truncate">
                                    {leave.requester?.name}
                                  </span>
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-subtle border border-line text-muted">
                                    {leave.requester?.roleDefinition?.name || leave.requester?.role}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${leaveStatusStyle(
                                      leave.status
                                    )}`}
                                  >
                                    {leave.status}
                                  </span>
                                </div>
                                <div className="text-[11px] text-muted mt-0.5 tabular-nums">
                                  {leave.leaveType} &middot; {leave.dayType} &middot; {fmtDate(leave.startDate)}
                                  {leave.startDate !== leave.endDate ? ` – ${fmtDate(leave.endDate)}` : ''}
                                </div>
                              </div>
                            </div>

                            {leave.status === 'Pending' && !isSelf && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  id={`leave-approve-${leave.id}`}
                                  onClick={() => {
                                    setDecidingLeave(leave);
                                    setLeaveDecisionAction('APPROVE');
                                    setLeaveReviewNote('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold cursor-pointer"
                                >
                                  <CheckCheck className="w-3.5 h-3.5" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  id={`leave-sendback-${leave.id}`}
                                  onClick={() => {
                                    setDecidingLeave(leave);
                                    setLeaveDecisionAction('SEND_BACK');
                                    setLeaveReviewNote('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-subtle hover:bg-surface-hover text-muted hover:text-ink border border-line text-[11px] font-semibold cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  Send Back
                                </button>
                                <button
                                  type="button"
                                  id={`leave-reject-${leave.id}`}
                                  onClick={() => {
                                    setDecidingLeave(leave);
                                    setLeaveDecisionAction('REJECT');
                                    setLeaveReviewNote('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-semibold cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  Decline
                                </button>
                              </div>
                            )}

                            {leave.status === 'Pending' && isSelf && (
                              <span className="text-[11px] italic text-muted bg-surface-subtle px-2.5 py-1 rounded-lg border border-line shrink-0">
                                Awaiting supervisor review
                              </span>
                            )}
                          </div>

                          {leave.reason && (
                            <p className="text-[11px] text-muted italic pl-11 line-clamp-2">
                              "{leave.reason}"
                            </p>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3. Task Status Distribution & Workload Metrics */}
          {data && (
            <div className="space-y-4">
              {data.taskDistribution && (
                <div className="crest-surface p-5 rounded-xl space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <CheckSquare className="w-4 h-4 text-accent" />
                      <h3 className="text-sm font-bold text-ink">
                        {isExecutiveDashboard
                          ? 'Organization Task Status Distribution'
                          : isManagerDashboard
                          ? 'Team Task Status Distribution'
                          : 'Your Assigned Task Distribution'}
                      </h3>
                    </div>
                    <span className="text-xs font-semibold text-muted tabular-nums">
                      {data.taskDistribution.total} Total Tasks
                    </span>
                  </div>

                  <div className="h-2.5 w-full bg-surface-subtle rounded-full overflow-hidden flex border border-line">
                    {data.taskDistribution.completed > 0 && (
                      <div
                        style={{
                          width: `${(data.taskDistribution.completed / Math.max(data.taskDistribution.total, 1)) * 100}%`,
                        }}
                        className="bg-emerald-500 transition-all"
                      />
                    )}
                    {data.taskDistribution.inProgress > 0 && (
                      <div
                        style={{
                          width: `${(data.taskDistribution.inProgress / Math.max(data.taskDistribution.total, 1)) * 100}%`,
                        }}
                        className="bg-[#D49446] transition-all"
                      />
                    )}
                    {data.taskDistribution.blocked > 0 && (
                      <div
                        style={{
                          width: `${(data.taskDistribution.blocked / Math.max(data.taskDistribution.total, 1)) * 100}%`,
                        }}
                        className="bg-rose-500 transition-all"
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span className="text-muted">Completed:</span>
                      <strong className="text-ink">{data.taskDistribution.completed}</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#D49446] shrink-0" />
                      <span className="text-muted">In Progress:</span>
                      <strong className="text-ink">{data.taskDistribution.inProgress}</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                      <span className="text-muted">Blocked:</span>
                      <strong className="text-ink">{data.taskDistribution.blocked}</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-muted/50 shrink-0" />
                      <span className="text-muted">Not Started:</span>
                      <strong className="text-ink">{data.taskDistribution.notStarted}</strong>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.workloadMetrics?.teamDistribution && (
                  <div className="crest-surface p-5 rounded-xl space-y-3 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-accent" />
                        <h3 className="text-sm font-bold text-ink">
                          {isExecutiveDashboard ? 'Org Workload' : 'Team Workload'}
                        </h3>
                      </div>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-subtle text-muted border border-line tabular-nums">
                        {data.workloadMetrics.teamDistribution.totalTeam} Members
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 tabular-nums">
                      <div className="p-2.5 rounded-xl bg-danger-soft border border-danger/25 text-center">
                        <div className="text-[10px] font-bold text-danger uppercase">Over</div>
                        <div className="text-lg font-bold text-danger">
                          {data.workloadMetrics.teamDistribution.overallocatedCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-warning-soft border border-warning/25 text-center">
                        <div className="text-[10px] font-bold text-warning uppercase">Balanced</div>
                        <div className="text-lg font-bold text-warning">
                          {data.workloadMetrics.teamDistribution.balancedCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-success-soft border border-success/25 text-center">
                        <div className="text-[10px] font-bold text-success uppercase">Available</div>
                        <div className="text-lg font-bold text-success">
                          {data.workloadMetrics.teamDistribution.availableCount}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate('/workload')}
                      className="text-[11px] text-accent font-semibold hover:underline flex items-center justify-end gap-1 pt-1 border-t border-line cursor-pointer"
                    >
                      View Workload Details <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {data.workloadMetrics?.myWorkload && (
                  <div className="crest-surface p-5 rounded-xl space-y-3 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Activity className="w-4 h-4 text-accent" />
                        <h3 className="text-sm font-bold text-ink">Your Capacity</h3>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                          data.workloadMetrics.myWorkload.status === 'OVER'
                            ? 'bg-danger-soft text-danger border-danger/30'
                            : data.workloadMetrics.myWorkload.status === 'BALANCED'
                            ? 'bg-warning-soft text-warning border-warning/30'
                            : 'bg-success-soft text-success border-success/30'
                        }`}
                      >
                        {data.workloadMetrics.myWorkload.statusLabel}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs tabular-nums">
                        <span className="text-muted">Allocated:</span>
                        <span className="font-bold text-ink">
                          {data.workloadMetrics.myWorkload.allocatedHours} hrs / 37 hrs
                        </span>
                      </div>
                      <div className="h-2 w-full bg-surface-subtle rounded-full overflow-hidden border border-line">
                        <div
                          style={{
                            width: `${Math.min(data.workloadMetrics.myWorkload.percentage, 100)}%`,
                          }}
                          className={`h-full transition-all ${
                            data.workloadMetrics.myWorkload.status === 'OVER'
                              ? 'bg-rose-500'
                              : data.workloadMetrics.myWorkload.status === 'BALANCED'
                              ? 'bg-[#D49446]'
                              : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                      <div className="text-[11px] text-muted text-right tabular-nums">
                        {data.workloadMetrics.myWorkload.percentage}% load
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. Authorized Projects Preview */}
          {data?.dashboardProjects && data.dashboardProjects.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-bold text-ink">
                    Authorized Projects ({data.dashboardProjects.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/projects')}
                  className="text-xs font-semibold text-accent hover:underline flex items-center gap-1 cursor-pointer"
                >
                  View All <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.dashboardProjects.slice(0, 4).map((p) => renderProjectCard(p))}
              </div>
            </div>
          )}

          {/* 5. Open Tasks / Subordinate Work Stream */}
          {data?.myTasks && data.myTasks.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-accent" />
                Your Open Tasks
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.myTasks.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => onSelectProject(t.phase.project.id, 'tasks')}
                    className="crest-surface p-3.5 rounded-xl hover:border-brand/50 transition-all cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs text-muted">
                      <span className="font-medium truncate">{t.phase.project.name}</span>
                      <span className="tabular-nums shrink-0">{t.plannedHours}h</span>
                    </div>
                    <div className="font-semibold text-sm text-ink line-clamp-1">{t.title}</div>
                    <div className="flex items-center justify-between text-[11px] text-muted tabular-nums">
                      <span>
                        Due:{' '}
                        {new Date(t.plannedEnd).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-surface-subtle border border-line text-[10px]">
                        {t.state}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Sticky Utility Rail (4 cols) */}
        <div className="lg:col-span-4 lg:sticky lg:top-6 space-y-6">
          {/* Today's Calendar Events Mini-Timeline */}
          <div className="crest-surface rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-line flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-bold text-ink">Today&apos;s Schedule</h3>
                {todayTasks.length > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-accent-soft text-brand border border-[#A8245B]/40 tabular-nums">
                    {todayTasks.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => fetchTodayEvents()}
                className="text-[11px] text-muted hover:text-ink flex items-center gap-1 cursor-pointer"
              >
                <Clock className="w-3 h-3" />
                Refresh
              </button>
            </div>

            <div className="p-4 space-y-3">
              {todayEventsLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="h-11 bg-surface-subtle rounded-xl animate-pulse" />
                  ))}
                </div>
              ) : todayTasks.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted">
                  No tasks scheduled for today
                </div>
              ) : (
                <div className="space-y-2.5">
                  {todayTasks.slice(0, 6).map((event: any) => {
                    const { extendedProps } = event;
                    const timeSource =
                      extendedProps?.type === 'task'
                        ? extendedProps?.createdAt || (!event.allDay ? event.start : null)
                        : !event.allDay
                          ? event.start
                          : null;
                    const timeText = timeSource
                      ? new Date(timeSource).toLocaleTimeString('en-US', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })
                      : 'All Day';

                    return (
                      <div
                        key={event.id}
                        onClick={() => {
                          if (extendedProps?.projectId) {
                            onSelectProject(extendedProps.projectId, 'tasks');
                          } else {
                            navigate('/general-tasks');
                          }
                        }}
                        className="flex items-stretch gap-3 group cursor-pointer"
                      >
                        <div className="w-14 shrink-0 pt-2 text-right">
                          <span className="text-[10px] font-semibold text-muted tabular-nums">
                            {timeText}
                          </span>
                        </div>
                        <div className="relative flex-1 pl-3 border-l border-line">
                          <span className="absolute -left-[4.5px] top-2.5 w-2 h-2 rounded-full bg-[#A8245B] ring-2 ring-surface" />
                          <div className="p-2.5 rounded-xl bg-surface-subtle border border-line group-hover:border-brand/50 transition-colors">
                            <div className="text-xs font-semibold text-ink truncate">
                              {event.title}
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-muted mt-0.5">
                              <span className="truncate">{extendedProps?.projectName || 'Task'}</span>
                              {extendedProps?.state && (
                                <span className="shrink-0 ml-2">{extendedProps.state}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (onShowCalendar) {
                    onShowCalendar();
                  } else {
                    navigate('/calendar');
                  }
                }}
                className="w-full py-2 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-muted hover:text-ink text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-accent" />
                View Full Calendar
              </button>
            </div>
          </div>

          {/* Employee Corner Quick-Launch Card (2x2 Grid + .bg-crest-hero header) */}
          {isEmployeeCornerEnabled && (
            <div className="crest-surface rounded-xl overflow-hidden">
              <div className="bg-crest-hero px-4 py-3.5 border-b border-line flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-surface/80 border border-line flex items-center justify-center">
                    <IdCard className="w-4 h-4 text-accent" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-ink">Employee Corner</h3>
                    <p className="text-[11px] text-muted">HR &amp; Self-Service</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/employee-corner')}
                  className="text-xs font-semibold text-ink hover:text-accent flex items-center gap-1 cursor-pointer"
                >
                  Open <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-3.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate('/employee-corner?tab=profile')}
                  className="p-3 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-left transition-colors cursor-pointer space-y-1.5"
                >
                  <IdCard className="w-4 h-4 text-accent" />
                  <div className="text-xs font-semibold text-ink">Profile</div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/employee-corner?tab=attendance')}
                  className="p-3 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-left transition-colors cursor-pointer space-y-1.5"
                >
                  <Calendar className="w-4 h-4 text-accent" />
                  <div className="text-xs font-semibold text-ink">Attendance</div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/employee-corner?tab=salary-slips')}
                  className="p-3 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-left transition-colors cursor-pointer space-y-1.5"
                >
                  <Receipt className="w-4 h-4 text-accent" />
                  <div className="text-xs font-semibold text-ink">Salary Slips</div>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/employee-corner?tab=experience-letter')}
                  className="p-3 rounded-xl bg-surface-subtle hover:bg-surface-hover border border-line text-left transition-colors cursor-pointer space-y-1.5"
                >
                  <Award className="w-4 h-4 text-accent" />
                  <div className="text-xs font-semibold text-ink">Experience</div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* CEO / Manager Leave Decision Modal */}
      {decidingLeave && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDecidingLeave(null)}
        >
          <div
            className="w-full max-w-md crest-surface rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-bold text-base sm:text-lg text-ink">
                  {leaveDecisionAction === 'APPROVE'
                    ? 'Approve Leave Request'
                    : leaveDecisionAction === 'SEND_BACK'
                    ? 'Send Back for Clarification'
                    : 'Decline Leave Request'}
                </h3>
                <p className="text-xs text-muted mt-0.5">
                  {decidingLeave.requester?.name} &middot; {decidingLeave.leaveType} &middot;{' '}
                  {decidingLeave.dayType}
                </p>
                <p className="text-[11px] text-muted mt-0.5 tabular-nums">
                  {fmtDate(decidingLeave.startDate)}
                  {decidingLeave.startDate !== decidingLeave.endDate
                    ? ` – ${fmtDate(decidingLeave.endDate)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDecidingLeave(null)}
                className="p-1.5 text-muted hover:text-ink rounded-lg hover:bg-surface-hover cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleLeaveDecision} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">
                  {leaveDecisionAction === 'APPROVE' ? 'Note (optional)' : 'Note (required) *'}
                </label>
                <textarea
                  rows={3}
                  required={leaveDecisionAction !== 'APPROVE'}
                  value={leaveReviewNote}
                  onChange={(e) => setLeaveReviewNote(e.target.value)}
                  placeholder={
                    leaveDecisionAction === 'APPROVE'
                      ? 'Any notes for the employee...'
                      : leaveDecisionAction === 'SEND_BACK'
                      ? 'Specify what clarification or change is needed...'
                      : 'Reason for declining this leave request...'
                  }
                  className="w-full bg-surface-subtle border border-line rounded-xl px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand resize-none"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDecidingLeave(null)}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl border border-line bg-surface-subtle hover:bg-surface-hover text-xs font-semibold text-muted hover:text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={leaveDeciding}
                  className={`w-full sm:w-auto px-5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                    leaveDecisionAction === 'APPROVE'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : leaveDecisionAction === 'SEND_BACK'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {leaveDeciding
                    ? 'Processing...'
                    : leaveDecisionAction === 'APPROVE'
                    ? 'Confirm Approval'
                    : leaveDecisionAction === 'SEND_BACK'
                    ? 'Send Back'
                    : 'Decline Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
