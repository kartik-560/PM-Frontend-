import React, { useState, useRef } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiFetch } from '../lib/api.ts';
import { useAlertsQuery, useLeaveRequestsQuery, queryKeys } from '../lib/queries.ts';
import { queryClient } from '../lib/queryClient.ts';
import { LeaveRequest } from '../types.ts';
import { isLeadershipViewer } from '../utils/roleHelpers.ts';
import { LeadershipDashboard } from '../components/LeadershipDashboard.tsx';
import { DeveloperDashboard } from '../components/DeveloperDashboard.tsx';
import { AlertCircle, X } from 'lucide-react';

const fmtDate = (date: string) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

interface AlertsViewProps {
  onSelectProject: (projectId: string, initialTab?: string) => void;
  onSelectIssue?: (issueId: string) => void;
  onShowCalendar?: () => void;
}

export const AlertsView: React.FC<AlertsViewProps> = ({ onSelectProject, onShowCalendar }) => {
  const { currentUser, isSuperAdmin } = useAuth();
  const isEmployeeCornerEnabled = Boolean(
    currentUser && !isSuperAdmin && currentUser.company?.employeeCornerEnabled === true
  );
  const {
    data,
    isLoading: loading,
    error: alertsError,
    refetch: fetchAlerts,
  } = useAlertsQuery(currentUser?.id);

  const { data: leaveRequests = [] } = useLeaveRequestsQuery(currentUser?.id);

  const error = alertsError ? (alertsError as Error).message : null;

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

  const isLeavePassed = (leave: LeaveRequest) => {
    if (leave.status === 'Pending') return false;
    const end = new Date(leave.endDate);
    end.setHours(23, 59, 59, 999);
    return end.getTime() < Date.now();
  };

  const pendingApprovals = leaveRequests
    .filter((leave) => !isLeavePassed(leave))
    .filter((l) => l.requestedBy !== currentUser?.id && l.status === 'Pending');

  const leadershipMode =
    isLeadershipViewer(currentUser) ||
    data?.dashboardScope?.isExecutive === true ||
    data?.dashboardScope?.roleRank === 1;

  if (loading && !data) {
    return (
      <div className="space-y-5 pb-20 sm:pb-24 max-w-full animate-pulse" aria-label="Loading dashboard">
        {/* Header Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="h-3.5 w-44 rounded-full bg-surface-subtle border border-line" />
            <div className="h-7 w-64 rounded-xl bg-surface-subtle border border-line" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-24 rounded-xl bg-surface-subtle border border-line" />
            <div className="h-9 w-28 rounded-xl bg-surface-subtle border border-line" />
          </div>
        </div>

        {/* Top 4 KPI Cards Skeleton */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="crest-surface rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="h-3 w-28 rounded bg-surface-subtle" />
                <div className="h-4 w-4 rounded bg-surface-subtle" />
              </div>
              <div className="h-7 w-24 rounded-lg bg-surface-subtle" />
              <div className="h-3 w-36 rounded bg-surface-subtle" />
            </div>
          ))}
        </div>

        {/* Compact Status / Strip Skeleton */}
        <div className="crest-surface rounded-xl px-4 py-3 flex items-center justify-between">
          <div className="h-3.5 w-60 rounded bg-surface-subtle" />
          <div className="h-3 w-40 rounded bg-surface-subtle hidden sm:block" />
        </div>

        {/* Main Content Skeleton (Table / Work Queue) */}
        {leadershipMode ? (
          <>
            <div className="crest-surface rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-line bg-surface-subtle/60 flex items-center justify-between">
                <div className="h-4 w-48 rounded bg-surface-subtle" />
                <div className="h-7 w-32 rounded-lg bg-surface-subtle" />
              </div>
              <div className="divide-y divide-line">
                {[0, 1, 2, 3, 4].map((row) => (
                  <div key={row} className="px-4 py-3.5 flex items-center justify-between gap-4">
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-48 rounded bg-surface-subtle" />
                      <div className="h-2.5 w-28 rounded bg-surface-subtle" />
                    </div>
                    <div className="h-5 w-20 rounded-full bg-surface-subtle" />
                    <div className="h-3 w-32 rounded bg-surface-subtle hidden sm:block" />
                    <div className="h-3 w-14 rounded bg-surface-subtle hidden md:block" />
                    <div className="h-3 w-12 rounded bg-surface-subtle" />
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {[0, 1].map((panel) => (
                <div key={panel} className="crest-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
                  <div className="h-4 w-52 rounded bg-surface-subtle" />
                  <div className="h-3 w-full rounded-full bg-surface-subtle" />
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[0, 1, 2, 3].map((cell) => (
                      <div key={cell} className="h-14 rounded-xl bg-surface-subtle border border-line" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 crest-surface rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-line bg-surface-subtle/60 flex items-center justify-between">
                <div className="h-4 w-32 rounded bg-surface-subtle" />
                <div className="h-7 w-56 rounded-lg bg-surface-subtle" />
              </div>
              <div className="divide-y divide-line">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="px-4 py-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3 w-32 rounded bg-surface-subtle" />
                      <div className="h-4 w-64 rounded bg-surface-subtle" />
                    </div>
                    <div className="h-8 w-28 rounded-lg bg-surface-subtle" />
                  </div>
                ))}
              </div>
            </div>
            <div className="crest-surface rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-line bg-surface-subtle/60">
                <div className="h-4 w-36 rounded bg-surface-subtle" />
              </div>
              <div className="divide-y divide-line">
                {[0, 1, 2, 3].map((row) => (
                  <div key={row} className="px-4 py-3 space-y-1.5">
                    <div className="h-2.5 w-28 rounded bg-surface-subtle" />
                    <div className="h-3.5 w-48 rounded bg-surface-subtle" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="p-6 rounded-2xl crest-surface border border-danger/40 text-center space-y-2">
        <AlertCircle className="w-6 h-6 text-danger mx-auto" />
        <p className="text-xs font-semibold text-ink">{error}</p>
        <button
          type="button"
          onClick={() => void fetchAlerts()}
          className="px-4 py-2 rounded-xl bg-brand text-[var(--theme-on-brand)] text-xs font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="pb-20 sm:pb-24 max-w-full">
      {leaveToast && (
        <div className="fixed top-16 right-4 left-4 sm:left-auto z-50 px-4 py-3 rounded-xl crest-surface border-[#A8245B]/50 text-ink text-xs font-semibold shadow-2xl">
          {leaveToast}
        </div>
      )}

      {leadershipMode ? (
        <LeadershipDashboard
          currentUserName={currentUser?.name}
          data={data}
          pendingLeaves={pendingApprovals}
          onRefresh={() => void fetchAlerts()}
          onSelectProject={onSelectProject}
          onLeaveDecision={(leave, action) => {
            setDecidingLeave(leave);
            setLeaveDecisionAction(action);
            setLeaveReviewNote('');
          }}
        />
      ) : (
        <DeveloperDashboard
          currentUserId={currentUser?.id}
          currentUserName={currentUser?.name}
          isEmployeeCornerEnabled={isEmployeeCornerEnabled}
          data={data}
          onRefresh={() => void fetchAlerts()}
          onSelectProject={onSelectProject}
          onShowCalendar={onShowCalendar}
        />
      )}

      {/* Leave Decision Modal */}
      {decidingLeave && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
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
