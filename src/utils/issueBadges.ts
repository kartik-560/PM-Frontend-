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
      'bg-slate-500/20 text-slate-300 border-slate-500/35',
      '[[data-theme="light"]_&]:bg-slate-200/80 [[data-theme="light"]_&]:text-slate-700 [[data-theme="light"]_&]:border-slate-300',
    ].join(' ');
  }

  if (
    normalized === 'in progress' ||
    normalized === 'pending verification' ||
    normalized === 'awaiting verification'
  ) {
    return [
      'border',
      'bg-amber-500/15 text-amber-300 border-amber-500/30',
      '[[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-800 [[data-theme="light"]_&]:border-amber-300',
    ].join(' ');
  }

  // Default: Open
  return [
    'border',
    'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    '[[data-theme="light"]_&]:bg-emerald-100 [[data-theme="light"]_&]:text-emerald-800 [[data-theme="light"]_&]:border-emerald-300',
  ].join(' ');
}

export function getIssueSeverityBadgeClasses(severity?: string | null): string {
  const normalized = (severity || 'Minor').trim().toLowerCase();

  if (normalized === 'critical' || normalized === 'blocker') {
    return [
      'border',
      'bg-red-500/15 text-red-300 border-red-500/35',
      '[[data-theme="light"]_&]:bg-red-100 [[data-theme="light"]_&]:text-red-800 [[data-theme="light"]_&]:border-red-300',
    ].join(' ');
  }

  if (normalized === 'major' || normalized === 'medium' || normalized === 'high') {
    return [
      'border',
      'bg-amber-500/15 text-amber-300 border-amber-500/30',
      '[[data-theme="light"]_&]:bg-amber-100 [[data-theme="light"]_&]:text-amber-900 [[data-theme="light"]_&]:border-amber-300',
    ].join(' ');
  }

  // Default: Minor / Low
  return [
    'border',
    'bg-sky-500/15 text-sky-300 border-sky-500/30',
    '[[data-theme="light"]_&]:bg-sky-100 [[data-theme="light"]_&]:text-sky-800 [[data-theme="light"]_&]:border-sky-300',
  ].join(' ');
}
