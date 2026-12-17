import React, { useState, useRef, useEffect } from 'react';
import { ProjectStatus, TaskPriority, IssueSeverity, RiskSeverity } from '../types.ts';

export interface StatusOverrideInfo {
  fromStatus: string;
  toStatus: string;
  reason: string;
  userName?: string | null;
  createdAt: string;
}

export const StatusBadge: React.FC<{
  status: ProjectStatus | string;
  isOverridden?: boolean;
  overrideInfo?: StatusOverrideInfo | null;
  size?: 'sm' | 'md';
}> = ({ status, isOverridden, overrideInfo, size = 'md' }) => {
  const [showPopover, setShowPopover] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!showPopover) return;
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setShowPopover(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPopover(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [showPopover]);
  let bg = 'bg-[#F3F0E6] text-muted border-line-strong';
  let label = status;
  let dotColor = 'bg-muted';

  if (status === 'ON_TRACK') {
    bg = 'bg-[#EBF2EB] text-[#2D5A34] border-[#C4D9C5]';
    label = 'On Track';
    dotColor = 'bg-[#407B4A]';
  } else if (status === 'AT_RISK') {
    bg = 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]';
    label = 'At Risk';
    dotColor = 'bg-[#D97706]';
  } else if (status === 'OFF_TRACK') {
    bg = 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]';
    label = 'Off Track';
    dotColor = 'bg-[#DC2626]';
  }

  const padding = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-xs font-medium';

  const formatStatusLabel = (s: string) =>
    s === 'ON_TRACK' ? 'On Track' : s === 'AT_RISK' ? 'At Risk' : s === 'OFF_TRACK' ? 'Off Track' : s;

  return (
    <span ref={wrapperRef} className="relative inline-flex items-center">
      <span
        id={`status-badge-${status.toLowerCase()}`}
        className={`inline-flex items-center gap-1.5 rounded-full border ${padding} ${bg} font-medium tracking-wide shadow-xs`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
        <span>{label}</span>
        {isOverridden && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowPopover((prev) => !prev);
            }}
            title={
              overrideInfo
                ? `${formatStatusLabel(overrideInfo.fromStatus)} → ${formatStatusLabel(overrideInfo.toStatus)}: ${overrideInfo.reason}`
                : 'Manual status override active'
            }
            className="text-[10px] opacity-85 hover:opacity-100 underline decoration-dotted font-semibold ml-0.5 cursor-pointer"
          >
            (Override)
          </button>
        )}
      </span>

      {isOverridden && showPopover && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-0 top-full mt-1.5 z-50 w-72 rounded-xl bg-surface border border-line shadow-xl p-3 text-left space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted">
              Status Override
            </span>
            {overrideInfo?.createdAt && (
              <span className="text-[10px] text-muted tabular-nums">
                {new Date(overrideInfo.createdAt).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            )}
          </div>
          {overrideInfo ? (
            <>
              <div className="text-xs font-semibold text-ink">
                {formatStatusLabel(overrideInfo.fromStatus)} &rarr; {formatStatusLabel(overrideInfo.toStatus)}
              </div>
              <p className="text-xs text-muted leading-relaxed break-words">
                &ldquo;{overrideInfo.reason}&rdquo;
              </p>
              {overrideInfo.userName && (
                <div className="text-[11px] text-muted pt-1 border-t border-line">
                  By: <span className="font-semibold text-ink">{overrideInfo.userName}</span>
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-muted">Manual status override is currently active.</p>
          )}
        </div>
      )}
    </span>
  );
};

export const PriorityBadge: React.FC<{ priority: TaskPriority | string }> = ({ priority }) => {
  let style = 'bg-[#F1EFE8] text-[#5F584F]';
  if (priority === 'High') {
    style = 'bg-[#FDE8E8] text-[#9B1C1C]';
  } else if (priority === 'Normal') {
    style = 'bg-[#EBF2EB] text-[#2B5731]';
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style}`}>
      {priority}
    </span>
  );
};

export const SeverityBadge: React.FC<{ severity: IssueSeverity | RiskSeverity | string }> = ({ severity }) => {
  let style = 'bg-[#F1EFE8] text-[#5F584F]';
  if (severity === 'Critical') {
    style = 'bg-[#991B1B] text-white font-semibold';
  } else if (severity === 'Major' || severity === 'High') {
    style = 'bg-[#FEE2E2] text-[#991B1B] font-medium';
  } else if (severity === 'Medium') {
    style = 'bg-[#FEF3C7] text-[#92400E] font-medium';
  } else {
    style = 'bg-[#EBF2EB] text-[#2B5731] font-medium';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs ${style}`}>
      {severity}
    </span>
  );
};

export const TaskStateBadge: React.FC<{ state: string }> = ({ state }) => {
  let style = 'bg-surface-hover text-[#60584F]';
  if (state === 'Completed') {
    style = 'bg-[#EBF2EB] text-[#2D5A34]';
  } else if (state === 'In progress') {
    style = 'bg-accent-soft text-[#A64E24] font-medium';
  } else if (state === 'Blocked') {
    style = 'bg-[#FEE2E2] text-[#991B1B] font-medium';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs ${style}`}>
      {state}
    </span>
  );
};
