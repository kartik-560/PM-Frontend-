import { Task } from '../types.ts';

export type TaskDateFilterPreset = 'TODAY' | 'WEEK' | 'QUARTER' | 'DAILY_ONLY' | 'OVERDUE' | 'ALL';
export type TaskDateFilterField = 'dueDate' | 'createdAt';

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

export const toLocalDateKey = toLocalDayString;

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
  customDate?: string,
  dateField: TaskDateFilterField = 'dueDate'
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

  // Single-Day View (Today or Pick Date): Today uses exact same logic as Pick Date = today
  if (customDate || preset === 'TODAY') {
    const targetKey = customDate || today;

    if (dateField === 'createdAt') {
      return createdDay === targetKey;
    }

    if (freq === 'DAILY') {
      return (
        !isCompleted &&
        (!startDay || startDay <= targetKey) &&
        (!endDay || endDay >= targetKey)
      );
    }

    // ONE_TIME / WEEKLY: strictly match due date
    return endDay === targetKey;
  }

  // Range Views: This Week (7d) or Next 90d
  if (dateField === 'createdAt') {
    const rangeStart =
      preset === 'WEEK' ? addDaysToDayString(today, -6) : addDaysToDayString(today, -90);
    return Boolean(createdDay && createdDay >= rangeStart && createdDay <= today);
  }

  const rangeStart = today;
  const rangeEnd =
    preset === 'WEEK' ? addDaysToDayString(today, 6) : addDaysToDayString(today, 90);

  if (freq === 'DAILY') {
    return (
      !isCompleted &&
      (!startDay || startDay <= rangeEnd) &&
      (!endDay || endDay >= rangeStart)
    );
  }

  return Boolean(endDay && endDay >= rangeStart && endDay <= rangeEnd);
}
