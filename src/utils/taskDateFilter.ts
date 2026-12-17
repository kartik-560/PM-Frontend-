import { Task } from '../types.ts';

export type TaskDateFilterPreset = 'TODAY' | 'WEEK' | 'QUARTER' | 'DAILY_ONLY' | 'OVERDUE' | 'ALL';

/**
 * Formats a Date or date string into a local calendar day string (`YYYY-MM-DD`).
 */
export function toLocalDayString(input?: string | Date | null): string | null {
  if (!input) return null;
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const dt = input instanceof Date ? input : new Date(input);
  if (isNaN(dt.getTime())) return null;
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalTodayString(): string {
  return toLocalDayString(new Date())!;
}

export function addDaysToDayString(dayStr: string, days: number): string {
  const [y, m, d] = dayStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return toLocalDayString(dt)!;
}

export function normalizeTaskFrequencyLabel(freq?: string | null): 'ONCE' | 'DAILY' | 'WEEKLY' {
  if (freq === 'DAILY') return 'DAILY';
  if (freq === 'WEEKLY') return 'WEEKLY';
  return 'ONCE';
}

export function matchesTaskDateFilter(
  task: Task,
  preset: TaskDateFilterPreset,
  customDate?: string
): boolean {
  if (preset === 'ALL' && !customDate) {
    return true;
  }

  const freq = normalizeTaskFrequencyLabel(task.frequency);
  if (preset === 'DAILY_ONLY' && !customDate) {
    return freq === 'DAILY';
  }

  const today = getLocalTodayString();
  const startDay = toLocalDayString((task as any).startDate ?? task.plannedStart);
  const endDay = toLocalDayString((task as any).endDate ?? task.plannedEnd);
  const createdDay = toLocalDayString((task as any).createdAt);
  const isCompleted = task.state === 'Completed';

  if (preset === 'OVERDUE' && !customDate) {
    return !isCompleted && Boolean(endDay && endDay < today);
  }

  // Single-Day View (Today or custom selected date D)
  if (customDate || preset === 'TODAY') {
    const D = customDate || today;
    const isViewingToday = !customDate && preset === 'TODAY';

    if (freq === 'DAILY') {
      return (!startDay || D >= startDay) && (!endDay || D <= endDay);
    }

    if (freq === 'WEEKLY') {
      const effectiveStart = startDay || createdDay;
      if (!effectiveStart) return !endDay || D <= endDay;
      const weekEnd = addDaysToDayString(effectiveStart, 6);
      return D >= effectiveStart && D <= weekEnd && (!endDay || D <= endDay);
    }

    // ONCE (or legacy ONE_TIME)
    const matchesDay =
      endDay === D ||
      startDay === D ||
      Boolean(startDay && endDay && D >= startDay && D <= endDay);
    if (matchesDay) return true;

    // Overdue safety for Today view only
    if (isViewingToday && !isCompleted && endDay && endDay < today) {
      return true;
    }

    return false;
  }

  // Range Views: This Week (7d) or 3 Months (90d)
  const rangeStart = today;
  const rangeEnd =
    preset === 'WEEK' ? addDaysToDayString(today, 6) : addDaysToDayString(today, 90);

  if (freq === 'DAILY') {
    return (!startDay || startDay <= rangeEnd) && (!endDay || endDay >= rangeStart);
  }

  if (freq === 'WEEKLY') {
    const effectiveStart = startDay || createdDay;
    if (!effectiveStart) return !endDay || endDay >= rangeStart;
    const sevenDayEnd = addDaysToDayString(effectiveStart, 6);
    const effectiveEnd = endDay && endDay < sevenDayEnd ? endDay : sevenDayEnd;
    return effectiveStart <= rangeEnd && effectiveEnd >= rangeStart;
  }

  // ONCE
  if (startDay && startDay >= rangeStart && startDay <= rangeEnd) return true;
  if (endDay && endDay >= rangeStart && endDay <= rangeEnd) return true;
  if (startDay && endDay && startDay <= rangeStart && endDay >= rangeEnd) return true;
  if (!isCompleted && endDay && endDay < today) return true;

  return false;
}
