import { addDays, differenceInCalendarDays } from 'date-fns';
import { computeCycleStats, predictNextCycle } from './cycle';
import { fromDateStr, toDateStr } from './dates';
import type {
  ActivityGoalRow,
  BudgetRow,
  ConsentRow,
  ExpenseRow,
  MedicationLogRow,
  MedicationRow,
  MoodRow,
  PeriodRow,
  SleepLogRow,
  TaskRow,
} from './database.types';

export const DAILY_AFFIRMATIONS = [
  'You are allowed to rest and still be worthy.',
  'Small steps today still count as moving forward.',
  'You are doing better than you think.',
  'Your softness is a strength, not a weakness.',
  'This feeling is temporary; you are not.',
  'Be as gentle with yourself as you would be with a friend.',
  'You deserve the same care you give to everyone else.',
  'One breath at a time is enough for today.',
  'You are growing quietly and beautifully.',
  'Progress is not a straight line, and that is okay.',
] as const;

export function getDailyAffirmation(dateStr: string): string {
  const seed = dateStr.split('-').reduce((sum, part) => sum + (Number(part) || 0), 0);
  return DAILY_AFFIRMATIONS[seed % DAILY_AFFIRMATIONS.length];
}

export function isValidIsoDate(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1);
  return dt.getFullYear() === y && dt.getMonth() === (m ?? 1) - 1 && dt.getDate() === d;
}

export function isValidHhMm(raw: string): boolean {
  const trimmed = raw.trim();
  if (!/^\d{2}:\d{2}$/.test(trimmed)) return false;
  const [h, m] = trimmed.split(':').map(Number);
  return Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

/**
 * Builds valid ISO timestamps for `sleep_logs` (satisfying DB constraints
 * `wake_time > bedtime` and `duration_minutes <= 1440`).
 */
export function buildSleepTimestamps(
  wakeDateStr: string,
  bedtimeHhMm: string,
  wakeHhMm: string
): { bedtimeIso: string; wakeTimeIso: string; durationMinutes: number } | null {
  if (!isValidIsoDate(wakeDateStr) || !isValidHhMm(bedtimeHhMm) || !isValidHhMm(wakeHhMm)) {
    return null;
  }

  const [wy, wm, wd] = wakeDateStr.split('-').map(Number);
  const [bh, bm] = bedtimeHhMm.split(':').map(Number);
  const [wh, wmMin] = wakeHhMm.split(':').map(Number);

  const wakeLocal = new Date(wy, wm - 1, wd, wh, wmMin, 0, 0);
  let bedLocal = new Date(wy, wm - 1, wd, bh, bm, 0, 0);

  // Typical overnight sleep: bedtime falls on previous calendar day
  if (bedLocal.getTime() >= wakeLocal.getTime()) {
    bedLocal = addDays(bedLocal, -1);
  }

  const durationMinutes = Math.round((wakeLocal.getTime() - bedLocal.getTime()) / 60000);
  if (durationMinutes <= 0 || durationMinutes > 1440) {
    return null;
  }

  return {
    bedtimeIso: bedLocal.toISOString(),
    wakeTimeIso: wakeLocal.toISOString(),
    durationMinutes,
  };
}

export function formatIsoTimeHhMm(isoOrTime: string): string {
  if (/^\d{2}:\d{2}/.test(isoOrTime)) return isoOrTime.slice(0, 5);
  const d = new Date(isoOrTime);
  if (Number.isNaN(d.getTime())) return '—';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface FinanceSummary {
  month: string;
  monthSpent: number;
  totalBudgetLimit: number;
  budgetPct: number;
  remainingBudget: number;
  categoryBreakdown: Array<{
    category: string;
    spent: number;
    limit: number | null;
    pct: number | null;
  }>;
  totalSaved: number;
  totalSavingsTarget: number;
}

function toCents(n: number): number {
  return Math.round((Number(n) || 0) * 100);
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function computeFinanceSummary(
  expenses: ExpenseRow[],
  budgets: BudgetRow[],
  goals: Array<{ target_amount: number; saved_amount: number }>,
  month: string
): FinanceSummary {
  const monthExpenses = expenses.filter((e) => e.date.startsWith(month));
  const monthBudgets = budgets.filter((b) => b.month === month);

  const spentByCategory = new Map<string, number>();
  let monthSpentCents = 0;

  for (const exp of monthExpenses) {
    const cents = toCents(exp.amount);
    monthSpentCents += cents;
    spentByCategory.set(exp.category, (spentByCategory.get(exp.category) ?? 0) + cents);
  }

  const limitByCategory = new Map<string, number>();
  let totalLimitCents = 0;
  for (const b of monthBudgets) {
    const cents = toCents(b.limit_amount);
    totalLimitCents += cents;
    limitByCategory.set(b.category, cents);
  }

  const allCategories = new Set<string>([
    ...spentByCategory.keys(),
    ...limitByCategory.keys(),
  ]);

  const categoryBreakdown = Array.from(allCategories)
    .map((category) => {
      const spentCents = spentByCategory.get(category) ?? 0;
      const limitCents = limitByCategory.get(category) ?? null;
      const pct =
        limitCents !== null && limitCents > 0
          ? Math.min(999, Math.round((spentCents / limitCents) * 100))
          : null;
      return {
        category,
        spent: fromCents(spentCents),
        limit: limitCents !== null ? fromCents(limitCents) : null,
        pct,
      };
    })
    .sort((a, b) => b.spent - a.spent);

  const budgetPct =
    totalLimitCents > 0 ? Math.min(999, Math.round((monthSpentCents / totalLimitCents) * 100)) : 0;

  let savedCents = 0;
  let targetCents = 0;
  for (const g of goals) {
    savedCents += toCents(g.saved_amount);
    targetCents += toCents(g.target_amount);
  }

  return {
    month,
    monthSpent: fromCents(monthSpentCents),
    totalBudgetLimit: fromCents(totalLimitCents),
    budgetPct,
    remainingBudget: fromCents(Math.max(0, totalLimitCents - monthSpentCents)),
    categoryBreakdown,
    totalSaved: fromCents(savedCents),
    totalSavingsTarget: fromCents(targetCents),
  };
}

export function computeNextRecurringDate(
  currentDate: string | null,
  recurrence: TaskRow['recurrence']
): string | null {
  if (!currentDate || !isValidIsoDate(currentDate) || recurrence === 'none') return null;
  const base = fromDateStr(currentDate);
  if (recurrence === 'daily') return toDateStr(addDays(base, 1));
  if (recurrence === 'weekly') return toDateStr(addDays(base, 7));
  // monthly
  const next = new Date(base.getFullYear(), base.getMonth() + 1, base.getDate());
  return toDateStr(next);
}

export interface MedicationAdherenceSummary {
  takenCount: number;
  skippedCount: number;
  snoozedCount: number;
  totalLogged: number;
  takenRatePct: number;
}

export function computeMedicationAdherence(
  logs: MedicationLogRow[],
  todayDateStr: string,
  daysBack = 7
): MedicationAdherenceSummary {
  const cutoff = toDateStr(addDays(fromDateStr(todayDateStr), -(daysBack - 1)));
  const recent = logs.filter((l) => l.scheduled_date >= cutoff && l.scheduled_date <= todayDateStr);
  const takenCount = recent.filter((l) => l.status === 'taken').length;
  const skippedCount = recent.filter((l) => l.status === 'skipped').length;
  const snoozedCount = recent.filter((l) => l.status === 'snoozed').length;
  const totalLogged = takenCount + skippedCount + snoozedCount;
  const takenRatePct = totalLogged > 0 ? Math.round((takenCount / totalLogged) * 100) : 0;
  return { takenCount, skippedCount, snoozedCount, totalLogged, takenRatePct };
}

export interface AssistantSummaryInput {
  displayName: string;
  today: string;
  waterMl: number;
  waterGoalMl: number;
  moodToday: MoodRow | null;
  lastSleep: SleepLogRow | null;
  openTasksCount: number;
  medsPendingCount: number;
  cycleEnabled: boolean;
  periods: PeriodRow[];
}

export interface DailyAssistantSummary {
  greeting: string;
  hydrationMessage: string;
  moodMessage: string;
  sleepMessage: string | null;
  tasksMessage: string;
  medsMessage: string | null;
  cycleMessage: string | null;
}

export function buildDailyAssistantSummary(input: AssistantSummaryInput): DailyAssistantSummary {
  const remainingMl = Math.max(0, input.waterGoalMl - input.waterMl);
  const hydrationMessage =
    remainingMl > 0
      ? `You have logged ${(input.waterMl / 1000).toFixed(1)} L of water today — ${(remainingMl / 1000).toFixed(1)} L left toward your ${(input.waterGoalMl / 1000).toFixed(1)} L goal.`
      : `Lovely work! You met today's hydration goal of ${(input.waterGoalMl / 1000).toFixed(1)} L.`;

  const moodMessage = input.moodToday
    ? `Earlier today you checked in feeling ${input.moodToday.mood} (${input.moodToday.intensity}/5). Honor the pace your energy wants today.`
    : `You have not logged a mood check-in today yet. Taking 10 seconds to name how you feel can bring gentle clarity.`;

  const sleepMessage = input.lastSleep
    ? `Your latest sleep log was ${Math.floor(input.lastSleep.duration_minutes / 60)}h ${input.lastSleep.duration_minutes % 60}m (quality ${input.lastSleep.quality}/5).`
    : null;

  const tasksMessage =
    input.openTasksCount === 0
      ? 'Your task list is clear right now — enjoy the breathing room.'
      : `You have ${input.openTasksCount} open task${input.openTasksCount === 1 ? '' : 's'}. Pick one small priority that matters most right now.`;

  const medsMessage =
    input.medsPendingCount > 0
      ? `You still have ${input.medsPendingCount} medication dose${input.medsPendingCount === 1 ? '' : 's'} remaining on today's schedule.`
      : null;

  let cycleMessage: string | null = null;
  if (input.cycleEnabled && input.periods.length > 0) {
    const stats = computeCycleStats(input.periods);
    if (stats.lastPeriodStart) {
      const pred = predictNextCycle(input.periods, fromDateStr(input.today));
      if (pred.daysUntilNextPeriod !== null && pred.daysUntilNextPeriod >= 0 && pred.daysUntilNextPeriod <= 5) {
        cycleMessage = `Estimated next period is in about ${pred.daysUntilNextPeriod} day${pred.daysUntilNextPeriod === 1 ? '' : 's'} (estimate only).`;
      }
    }
  }

  return {
    greeting: `Your gentle check-in, ${input.displayName || 'Beautiful'}`,
    hydrationMessage,
    moodMessage,
    sleepMessage,
    tasksMessage,
    medsMessage,
    cycleMessage,
  };
}

export interface AiConsentScopes {
  includeHydrationAndTasks: boolean;
  includeMood: boolean;
  // Private journal, cycle, medications, and partner/relationship details are NEVER auto-shared
  includeCycleSummary: boolean;
}

/**
 * Guards any future server-side AI proxy request so no data leaves the device unless
 * explicit `ai_assistant` consent is granted AND strictly strips private journal,
 * medication, finance, and partner data.
 */
export function sanitizeAiAssistantPayload(
  input: AssistantSummaryInput,
  consents: ConsentRow[],
  scopes: AiConsentScopes
): { allowed: boolean; reason: string | null; payload: Record<string, unknown> | null } {
  const aiConsent = consents.find((c) => c.kind === 'ai_assistant')?.granted === true;
  if (!aiConsent) {
    return {
      allowed: false,
      reason: 'Explicit AI assistant consent is required before sending any summary to a backend service.',
      payload: null,
    };
  }

  const payload: Record<string, unknown> = {
    today: input.today,
  };

  if (scopes.includeHydrationAndTasks) {
    payload.waterMl = input.waterMl;
    payload.waterGoalMl = input.waterGoalMl;
    payload.openTasksCount = input.openTasksCount;
  }

  if (scopes.includeMood && input.moodToday) {
    // Strip free-text personal mood note to prevent PII leakage
    payload.mood = input.moodToday.mood;
    payload.moodIntensity = input.moodToday.intensity;
  }

  if (scopes.includeCycleSummary && input.cycleEnabled && input.periods.length > 0) {
    const pred = predictNextCycle(input.periods, fromDateStr(input.today));
    payload.daysUntilNextPeriodEstimate = pred.daysUntilNextPeriod;
  }

  return {
    allowed: true,
    reason: null,
    payload,
  };
}

export function computeStepProgressPct(
  activities: Array<{ date: string; steps: number | null }>,
  dateStr: string,
  goalSteps: number
): { stepsToday: number; pct: number } {
  const stepsToday = activities
    .filter((a) => a.date === dateStr)
    .reduce((sum, a) => sum + (a.steps ?? 0), 0);
  const safeGoal = Math.max(1, goalSteps);
  return {
    stepsToday,
    pct: Math.min(100, Math.round((stepsToday / safeGoal) * 100)),
  };
}

export function countGoalStats(goals: ActivityGoalRow[]): {
  activeCount: number;
  completedCount: number;
} {
  let activeCount = 0;
  let completedCount = 0;
  for (const g of goals) {
    if (g.completed) completedCount += 1;
    else activeCount += 1;
  }
  return { activeCount, completedCount };
}

export function daysBetweenLabel(targetDate: string, todayStrValue: string): {
  days: number;
  label: string;
  isUpcomingSoon: boolean;
} {
  const days = differenceInCalendarDays(fromDateStr(targetDate), fromDateStr(todayStrValue));
  if (days === 0) return { days, label: 'Today!', isUpcomingSoon: true };
  if (days > 0) return { days, label: `in ${days}d`, isUpcomingSoon: days <= 7 };
  return { days, label: `${Math.abs(days)}d ago`, isUpcomingSoon: false };
}
