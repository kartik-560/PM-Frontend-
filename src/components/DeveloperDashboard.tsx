import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FolderKanban,
  IdCard,
  ListChecks,
  Loader2,
  Plane,
  RefreshCw,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { invalidateTaskQueries, queryKeys } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { StatusBadge, PriorityBadge, SeverityBadge } from './StatusBadge.tsx';

interface DeveloperDashboardProps {
  currentUserId?: string;
  currentUserName?: string;
  isEmployeeCornerEnabled: boolean;
  data: any;
  onRefresh: () => void;
  onSelectProject: (projectId: string, initialTab?: string) => void;
  onShowCalendar?: () => void;
}

type WorkQueueTab = 'IN_PROGRESS' | 'OVERDUE' | 'ISSUES' | 'ALL_OPEN';

const TASK_STATES = ['Not started', 'In progress', 'Blocked', 'Completed'] as const;

export const DeveloperDashboard: React.FC<DeveloperDashboardProps> = ({
  currentUserId,
  currentUserName,
  isEmployeeCornerEnabled,
  data,
  onRefresh,
  onSelectProject,
  onShowCalendar,
}) => {
  const navigate = useNavigate();
  const [queueTab, setQueueTab] = useState<WorkQueueTab>('IN_PROGRESS');
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [optimisticStates, setOptimisticStates] = useState<Record<string, string>>({});
  const [actionToast, setActionToast] = useState<string | null>(null);

  const dev = data?.developerExecution || {};
  const myKpis = dev.myKpis || {
    myOpenTasks: 0,
    myInProgressTasks: 0,
    myNotStartedTasks: 0,
    myOverdueTasks: 0,
    myAssignedIssues: 0,
    myCriticalHighIssues: 0,
    myActiveProjectsCount: 0,
    completedThisWeekCount: 0,
  };

  const rawTasks: any[] = dev.myWorkQueue?.tasks || [];
  const rawIssues: any[] = dev.myWorkQueue?.issues || [];
  const upcomingDeadlines: any[] = dev.myUpcomingDeadlines || [];
  const myProjects: any[] = dev.myProjects || [];

  const tasksWithOptimistic = useMemo(
    () =>
      rawTasks
        .map((t) => ({
          ...t,
          state: optimisticStates[t.id] ?? t.state,
        }))
        .filter((t) => t.state !== 'Completed'),
    [optimisticStates, rawTasks]
  );

  const inProgressTasks = useMemo(
    () => tasksWithOptimistic.filter((t) => t.state === 'In progress'),
    [tasksWithOptimistic]
  );
  const overdueTasks = useMemo(
    () => tasksWithOptimistic.filter((t) => Boolean(t.isOverdue)),
    [tasksWithOptimistic]
  );

  const activeTaskList =
    queueTab === 'IN_PROGRESS'
      ? inProgressTasks
      : queueTab === 'OVERDUE'
        ? overdueTasks
        : tasksWithOptimistic;

  const handleTaskStateChange = async (taskId: string, nextState: string) => {
    setUpdatingTaskId(taskId);
    setOptimisticStates((prev) => ({ ...prev, [taskId]: nextState }));
    try {
      const res = await apiFetch(`/api/tasks/${taskId}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: nextState }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to update task status');
      }
      setActionToast(`Task marked "${nextState}"`);
      setTimeout(() => setActionToast(null), 3000);
      invalidateTaskQueries(queryClient, currentUserId);
      queryClient.invalidateQueries({ queryKey: queryKeys.alerts(currentUserId) });
    } catch (err: any) {
      setOptimisticStates((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
      setActionToast(err?.message || 'Failed to update task status');
      setTimeout(() => setActionToast(null), 4000);
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const allocatedHours = data?.workloadMetrics?.myWorkload?.allocatedHours ?? 0;
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="space-y-5">
      {actionToast && (
        <div className="fixed top-16 right-4 z-50 px-4 py-2.5 rounded-xl bg-surface border border-line shadow-xl text-xs font-semibold text-ink">
          {actionToast}
        </div>
      )}

      {/* Header + Compact Quick-Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted flex-wrap">
            <span className="uppercase tracking-wider font-semibold">{todayLabel}</span>
            <span>&bull;</span>
            {allocatedHours > 0 ? (
              <span>Allocated: {allocatedHours} hrs / 37 hrs</span>
            ) : (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {myKpis.completedThisWeekCount} Completed This Week
              </span>
            )}
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-ink mt-1">
            Welcome back, {currentUserName?.split(' ')[0] || 'Engineer'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEmployeeCornerEnabled && (
            <>
              <button
                type="button"
                onClick={() => navigate('/employee-corner')}
                className="px-3 py-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-brand" />
                <span>Attendance</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/workload')}
                className="px-3 py-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plane className="w-3.5 h-3.5 text-brand" />
                <span>Apply Leave</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/employee-corner')}
                className="px-3 py-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <IdCard className="w-3.5 h-3.5 text-muted" />
                <span>Employee Corner &rarr;</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-2 rounded-xl border border-line bg-surface hover:bg-surface-hover text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Top 4 Personal KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setQueueTab('ALL_OPEN')}
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>My Open Tasks</span>
            <ListChecks className="w-4 h-4 text-brand" />
          </div>
          <div className="text-2xl font-bold text-ink tabular-nums">
            {tasksWithOptimistic.length}
          </div>
          <div className="text-xs text-muted tabular-nums">
            {inProgressTasks.length} In Progress &middot; {myKpis.myNotStartedTasks} Not Started
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQueueTab('OVERDUE')}
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>My Overdue Tasks</span>
            <Clock
              className={`w-4 h-4 ${overdueTasks.length > 0 ? 'text-rose-500' : 'text-emerald-500'}`}
            />
          </div>
          <div
            className={`text-2xl font-bold tabular-nums ${
              overdueTasks.length > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-ink'
            }`}
          >
            {overdueTasks.length}
          </div>
          <div className="text-xs text-muted">
            {overdueTasks.length > 0 ? 'Click to view overdue' : 'All deadlines on track'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setQueueTab('ISSUES')}
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>My Assigned Issues</span>
            <AlertOctagon
              className={`w-4 h-4 ${myKpis.myCriticalHighIssues > 0 ? 'text-rose-500' : 'text-amber-500'}`}
            />
          </div>
          <div className="text-2xl font-bold text-ink tabular-nums">
            {rawIssues.length}
          </div>
          <div className="text-xs text-muted tabular-nums">
            {myKpis.myCriticalHighIssues > 0 ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                {myKpis.myCriticalHighIssues} Critical / Major
              </span>
            ) : (
              'Click to view issues'
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            document.getElementById('my-projects-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          className="crest-surface rounded-2xl p-4 text-left hover:border-brand/40 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
            <span>My Active Projects</span>
            <FolderKanban className="w-4 h-4 text-brand" />
          </div>
          <div className="text-2xl font-bold text-ink tabular-nums">
            {myProjects.length}
          </div>
          <div className="text-xs text-muted">Assigned workspaces</div>
        </button>
      </div>

      {/* Hero Section: My Work Queue + Up Next & Deadlines */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left 2 Columns: My Work Queue */}
        <div className="lg:col-span-2 crest-surface rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-line bg-surface-subtle/60 flex flex-wrap items-center justify-between gap-2.5">
            <h2 className="font-display text-sm font-bold text-ink">My Work Queue</h2>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { key: 'IN_PROGRESS', label: `In Progress (${inProgressTasks.length})` },
                  { key: 'OVERDUE', label: `Overdue (${overdueTasks.length})` },
                  { key: 'ISSUES', label: `Assigned Issues (${rawIssues.length})` },
                  { key: 'ALL_OPEN', label: `All Open (${tasksWithOptimistic.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setQueueTab(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    queueTab === tab.key
                      ? 'bg-brand text-[var(--theme-on-brand)]'
                      : 'bg-surface border border-line text-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-line flex-1">
            {queueTab === 'ISSUES' ? (
              rawIssues.length === 0 ? (
                <div className="p-10 text-center text-xs text-muted">
                  No open issues are currently assigned to you.
                </div>
              ) : (
                rawIssues.map((iss) => (
                  <div
                    key={iss.id}
                    className="px-4 py-3 hover:bg-surface-hover/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-[10px] font-semibold text-muted">
                          {iss.projectName}
                          {iss.subProjectName ? ` · ${iss.subProjectName}` : ''}
                        </span>
                        <SeverityBadge severity={iss.severity} />
                        <span className="text-[11px] font-medium text-muted">{iss.state}</span>
                      </div>
                      <p className="text-sm font-semibold text-ink truncate">{iss.title}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/issues/${iss.id}`)}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-brand hover:text-[var(--theme-on-brand)] border border-line text-xs font-semibold text-ink inline-flex items-center gap-1 cursor-pointer transition-colors self-start sm:self-auto"
                    >
                      <span>Open Issue</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )
            ) : activeTaskList.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-xs text-muted">
                  {queueTab === 'IN_PROGRESS'
                    ? 'No tasks currently marked In Progress.'
                    : queueTab === 'OVERDUE'
                      ? 'No overdue tasks — great work!'
                      : 'No open tasks assigned to you right now.'}
                </p>
                {queueTab === 'IN_PROGRESS' && tasksWithOptimistic.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQueueTab('ALL_OPEN')}
                    className="text-xs font-semibold text-brand hover:underline cursor-pointer"
                  >
                    View all {tasksWithOptimistic.length} open tasks &rarr;
                  </button>
                )}
              </div>
            ) : (
              activeTaskList.map((task) => {
                const isUpdating = updatingTaskId === task.id;
                return (
                  <div
                    key={task.id}
                    className="px-4 py-3 hover:bg-surface-hover/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors"
                  >
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-[10px] font-semibold text-muted">
                          {task.projectName}
                        </span>
                        <PriorityBadge priority={task.priority} />
                        {task.plannedEnd && (
                          <span
                            className={`text-[11px] tabular-nums ${
                              task.isOverdue
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-muted'
                            }`}
                          >
                            Due {new Date(task.plannedEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                            {task.isOverdue ? ' (Overdue)' : ''}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          task.projectId
                            ? onSelectProject(task.projectId, 'phases')
                            : navigate('/general-tasks')
                        }
                        className="text-sm font-semibold text-ink hover:text-brand text-left truncate block max-w-full cursor-pointer"
                      >
                        {task.title}
                      </button>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                      {isUpdating && <Loader2 className="w-3.5 h-3.5 animate-spin text-muted" />}
                      <select
                        value={task.state}
                        disabled={isUpdating}
                        onChange={(e) => void handleTaskStateChange(task.id, e.target.value)}
                        aria-label={`Update status for ${task.title}`}
                        className="px-2.5 py-1.5 rounded-lg border border-line bg-surface-subtle text-xs font-semibold text-ink cursor-pointer focus:outline-hidden focus:border-brand disabled:opacity-50"
                      >
                        {TASK_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Up Next & Deadlines */}
        <div className="crest-surface rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-line bg-surface-subtle/60 flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-ink flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-brand" />
              <span>Up Next &amp; Deadlines</span>
            </h2>
            {onShowCalendar && (
              <button
                type="button"
                onClick={onShowCalendar}
                className="text-[11px] font-semibold text-brand hover:underline cursor-pointer"
              >
                Calendar &rarr;
              </button>
            )}
          </div>

          <div className="divide-y divide-line flex-1">
            {upcomingDeadlines.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted">
                No upcoming task or milestone deadlines.
              </div>
            ) : (
              upcomingDeadlines.map((item) => (
                <div
                  key={item.id}
                  onClick={() =>
                    item.projectId
                      ? onSelectProject(item.projectId, item.kind === 'milestone' ? 'milestones' : 'phases')
                      : navigate('/general-tasks')
                  }
                  className="px-4 py-3 hover:bg-surface-hover/50 cursor-pointer space-y-1 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold uppercase tracking-wider text-muted truncate">
                      {item.projectName} &middot; {item.kind === 'milestone' ? 'Milestone' : 'Task'}
                    </span>
                    <span
                      className={`font-semibold tabular-nums shrink-0 ${
                        item.isOverdue ? 'text-rose-600 dark:text-rose-400' : 'text-muted'
                      }`}
                    >
                      {new Date(item.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-ink truncate">{item.title}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* My Projects Grid */}
      <div id="my-projects-section" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-bold text-ink">
            My Projects ({myProjects.length})
          </h2>
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="text-xs font-semibold text-brand hover:underline cursor-pointer"
          >
            All Projects &rarr;
          </button>
        </div>

        {myProjects.length === 0 ? (
          <div className="crest-surface rounded-2xl p-6 text-center text-xs text-muted">
            You are not assigned to any active projects yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {myProjects.map((proj) => (
              <div
                key={proj.id}
                onClick={() => onSelectProject(proj.id)}
                className="crest-surface rounded-2xl p-4 hover:border-brand/40 cursor-pointer space-y-3 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-sm text-ink truncate">{proj.name}</h3>
                  <StatusBadge status={proj.status} size="sm" />
                </div>

                <div className="flex items-center justify-between text-xs text-muted tabular-nums">
                  <span>
                    <strong className="text-ink">{proj.myOpenTasksCount}</strong> my open tasks &bull;{' '}
                    <strong className="text-ink">{proj.myOpenIssuesCount}</strong> my open issues
                  </span>
                  <span className="font-semibold text-brand inline-flex items-center gap-1">
                    Open Workspace <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
