/**
 * Shared high-contrast Light & Dark theme badge helpers for Issue Status and Severity.
 * Works deterministically with both `[data-theme="light"]` and `[data-theme="dark"]` (default `:root`).
 */

export function getIssueStatusLabel(state?: string | null): string {
  if (!state) return 'Open';
  if (state === 'Pending Verification') return 'Awaiting Verification';
  return state;
}

export function getIssueStatusBadgeClasses(state?: string | null): string {
  const normalized = (state || 'Open').trim().toLowerCase();

  if (normalized === 'closed' || normalized === 'resolved') {
    return [
      'border',
      'bg-slate-500/15 text-slate-300 border-slate-500/30',
      '[[data-theme="light"]_&]:bg-slate-100/80 [[data-theme="light"]_&]:text-slate-600 [[data-theme="light"]_&]:border-slate-200',
    ].join(' ');
  }

  if (
    normalized === 'in progress' ||
    normalized === 'pending verification' ||
    normalized === 'awaiting verification'
  ) {
    return [
      'border',
      'bg-amber-500/10 text-amber-300 border-amber-500/25',
      '[[data-theme="light"]_&]:bg-amber-50/70 [[data-theme="light"]_&]:text-amber-700 [[data-theme="light"]_&]:border-amber-200',
    ].join(' ');
  }

  // Default: Open (muted operational pill so severity stands out first)
  return [
    'border',
    'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    '[[data-theme="light"]_&]:bg-emerald-50/70 [[data-theme="light"]_&]:text-emerald-700 [[data-theme="light"]_&]:border-emerald-200',
  ].join(' ');
}

export function getIssueSeverityBadgeClasses(severity?: string | null): string {
  const normalized = (severity || 'Minor').trim().toLowerCase();

  if (normalized === 'critical' || normalized === 'blocker') {
    return [
      'border',
      'bg-red-500/15 text-red-300 border-red-500/35',
      '[[data-theme="light"]_&]:bg-red-50 [[data-theme="light"]_&]:text-red-700 [[data-theme="light"]_&]:border-red-200',
    ].join(' ');
  }

  if (normalized === 'major' || normalized === 'medium' || normalized === 'high') {
    return [
      'border',
      'bg-amber-500/15 text-amber-300 border-amber-500/30',
      '[[data-theme="light"]_&]:bg-amber-50 [[data-theme="light"]_&]:text-amber-700 [[data-theme="light"]_&]:border-amber-200',
    ].join(' ');
  }

  // Default: Minor / Low (neutral slate/gray so it doesn't compete with Open or Critical)
  return [
    'border',
    'bg-slate-500/15 text-slate-300 border-slate-500/30',
    '[[data-theme="light"]_&]:bg-slate-100 [[data-theme="light"]_&]:text-slate-600 [[data-theme="light"]_&]:border-slate-200',
  ].join(' ');
}

export function getIssueSeverityDotClass(severity?: string | null): string {
  const normalized = (severity || 'Minor').trim().toLowerCase();
  if (normalized === 'critical' || normalized === 'blocker') return 'bg-red-600';
  if (normalized === 'major' || normalized === 'medium' || normalized === 'high') return 'bg-amber-500';
  return 'bg-slate-400';
}
