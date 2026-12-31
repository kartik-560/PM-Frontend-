import React, { useState } from 'react';
import { History, Filter, ArrowRight, UserCheck, Clock, ShieldCheck, Tag } from 'lucide-react';
import { ChangeLogItem } from '../types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useProjectChangeLogQuery } from '../lib/queries.ts';

interface ProjectChangeLogTabProps {
  projectId: string;
  projectName: string;
}

export const ProjectChangeLogTab: React.FC<ProjectChangeLogTabProps> = ({ projectId, projectName }) => {
  const { currentUser } = useAuth();
  const {
    data,
    isLoading: loading,
    error: changelogErr,
  } = useProjectChangeLogQuery(projectId, currentUser?.id);
  const error = changelogErr ? (changelogErr as Error).message : null;
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const entries: ChangeLogItem[] = React.useMemo(() => {
    if (!data) return [];
    if (Array.isArray(data)) return data;
    if (Array.isArray((data as any).changeLogs)) {
      const logs = (data as any).changeLogs || [];
      const statusOverrides = ((data as any).statusOverrides || []).map((s: any) => ({
        id: s.id,
        projectId: s.projectId,
        what: 'Status Override',
        fromValue: s.fromStatus,
        toValue: s.toStatus,
        actorId: s.user?.name || s.overriddenBy,
        at: s.createdAt,
        sourceType: 'STATUS',
        sourceId: s.id,
        action: 'STATUS_OVERRIDE',
        details: s.reason,
        changedBy: s.user?.name || s.overriddenBy,
      }));
      return [...logs, ...statusOverrides].sort(
        (a, b) => new Date(b.at || (b as any).createdAt).getTime() - new Date(a.at || (a as any).createdAt).getTime()
      );
    }
    return [];
  }, [data]);

  const filteredEntries = entries.filter((item) => {
    if (categoryFilter === 'ALL') return true;
    const src = (item.sourceType || item.action || '').toUpperCase();
    return src.includes(categoryFilter);
  });

  const getSourceBadgeStyle = (src?: string | null) => {
    const s = (src || '').toUpperCase();
    if (s.includes('STATUS')) return 'bg-[#FEF6F3] text-brand-hover border-accent-border';
    if (s.includes('TASK')) return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
    return 'bg-surface-subtle text-muted border-line';
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-line">
        <div className="min-w-0">
          <h3 className="font-display font-bold text-sm sm:text-base text-ink">Governance Change Log</h3>
          <p className="text-xs text-muted">
            Immutable chronological audit log of status overrides, charter adjustments, and task changes
          </p>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {[
            { id: 'ALL', label: 'All Events' },
            { id: 'STATUS', label: 'Status' },
            { id: 'TASK', label: 'Tasks' },
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => setCategoryFilter(pill.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all active:scale-95 shrink-0 cursor-pointer min-h-[40px] flex items-center justify-center ${
                categoryFilter === pill.id
                  ? 'bg-brand text-white border-brand shadow-xs'
                  : 'bg-surface text-muted border-line-strong hover:text-ink hover:bg-surface-subtle'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-20 text-center text-xs text-muted">Loading project audit entries...</div>
      ) : error ? (
        <div className="p-6 rounded-xl bg-[#FDF2F2] border border-[#F8D7D7] text-xs text-[#991B1B] text-center">
          {error}
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="p-8 sm:p-12 rounded-2xl bg-surface border border-line text-center space-y-2">
          <History className="w-10 h-10 text-line-strong mx-auto" />
          <h4 className="font-display font-bold text-sm text-ink">No audit events found</h4>
          <p className="text-xs text-muted">
            Audit records will appear automatically when governance actions or charter updates occur.
          </p>
        </div>
      ) : (
        <div className="relative pl-5 sm:pl-6 border-l-2 border-line space-y-4 sm:space-y-6 ml-2 sm:ml-3 my-4">
          {filteredEntries.map((item) => {
            const timeStr = item.at || (item as any).createdAt;
            const actor = item.actorId || item.changedBy || 'System';
            const actionText = item.what || item.action || 'Project Modification';
            const detailsText = item.toValue || item.details;

            return (
              <div key={item.id} className="relative group">
                {/* Timeline node */}
                <span className="absolute -left-[27px] sm:-left-[31px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-white bg-accent shadow-xs" />

                <div className="p-3.5 sm:p-4 rounded-2xl bg-surface border border-line shadow-2xs space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <span
                        className={`text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full border ${getSourceBadgeStyle(
                          item.sourceType || item.action
                        )}`}
                      >
                        {item.sourceType || 'CHANGE'}
                      </span>
                      <h4 className="font-display font-bold text-xs sm:text-sm text-ink">{actionText}</h4>
                    </div>

                    <span className="text-[10px] sm:text-[11px] text-muted">
                      {timeStr ? new Date(timeStr).toLocaleString() : ''}
                    </span>
                  </div>

                  {item.fromValue && item.toValue && (
                    <div className="flex items-center gap-2 text-xs bg-canvas p-2 rounded-xl border border-line">
                      <span className="text-[#991B1B] font-mono text-[11px]">{item.fromValue}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-muted shrink-0" />
                      <span className="text-[#2D5A34] font-mono text-[11px] font-bold">
                        {item.toValue}
                      </span>
                    </div>
                  )}

                  {detailsText && !item.fromValue && (
                    <p className="text-xs text-muted leading-relaxed break-words">{detailsText}</p>
                  )}

                  <div className="pt-2 border-t border-line flex items-center justify-between text-[10px] sm:text-[11px] text-muted">
                    <span className="flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#526E55]" />
                      Recorded by: <strong className="text-ink">{actor}</strong>
                    </span>

                    {item.sourceId && (
                      <span className="text-[10px] text-muted">Ref: {item.sourceId.slice(0, 8)}</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
