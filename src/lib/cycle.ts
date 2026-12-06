import {
  differenceInCalendarDays,
  addDays,
  startOfDay,
  isValid,
} from 'date-fns';
import { fromDateStr, toDateStr } from './dates';

export type PeriodRecord = {
  id: string;
  start_date: string;
  end_date: string | null;
  flow: string | null;
  is_irregular: boolean;
  notes: string | null;
};

export type CycleStats = {
  avgCycleLength: number | null;
  avgPeriodLength: number | null;
  lastPeriodStart: string | null;
  cyclesCounted: number;
};

export type CyclePrediction = {
  nextPeriodStart: string | null;
  nextPeriodEnd: string | null;
  fertileWindowStart: string | null;
  fertileWindowEnd: string | null;
  ovulationEstimate: string | null;
  daysUntilNextPeriod: number | null;
  isEstimate: true;
};

export const DEFAULT_CYCLE_LENGTH = 28;
export const DEFAULT_PERIOD_LENGTH = 5;
export const MIN_VALID_CYCLE = 15;
export const MAX_VALID_CYCLE = 60;

/**
 * Computes average cycle length from completed periods (start-to-start).
 * Excludes outliers outside MIN/MAX range.
 */
export function computeCycleStats(periods: PeriodRecord[]): CycleStats {
  const sorted = [...periods]
    .filter((p) => isValid(fromDateStr(p.start_date)))
    .sort((a, b) => (a.start_date < b.start_date ? 1 : -1));

  const lastPeriodStart = sorted[0]?.start_date ?? null;

  const gaps: number[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const newer = fromDateStr(sorted[i].start_date);
    const older = fromDateStr(sorted[i + 1].start_date);
    const gap = differenceInCalendarDays(newer, older);
    if (gap >= MIN_VALID_CYCLE && gap <= MAX_VALID_CYCLE) {
      gaps.push(gap);
    }
  }

  const periodLengths = sorted
    .filter((p) => p.end_date)
    .map((p) => differenceInCalendarDays(fromDateStr(p.end_date as string), fromDateStr(p.start_date)) + 1)
    .filter((len) => len >= 1 && len <= 14);

  const avg = (arr: number[]) =>
    arr.length === 0 ? null : Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);

  return {
    avgCycleLength: avg(gaps),
    avgPeriodLength: avg(periodLengths),
    lastPeriodStart,
    cyclesCounted: gaps.length,
  };
}

/**
 * Predicts the next period and fertile window. ALWAYS an estimate — safe to display
 * with the disclaimer "predictions are estimates".
 */
export function predictNextCycle(
  periods: PeriodRecord[],
  today: Date = new Date(),
  userCycleLengthOverride?: number
): CyclePrediction {
  const stats = computeCycleStats(periods);
  if (!stats.lastPeriodStart) {
    return {
      nextPeriodStart: null,
      nextPeriodEnd: null,
      fertileWindowStart: null,
      fertileWindowEnd: null,
      ovulationEstimate: null,
      daysUntilNextPeriod: null,
      isEstimate: true,
    };
  }
  const cycleLen = userCycleLengthOverride ?? stats.avgCycleLength ?? DEFAULT_CYCLE_LENGTH;
  const periodLen = stats.avgPeriodLength ?? DEFAULT_PERIOD_LENGTH;
  const last = fromDateStr(stats.lastPeriodStart);
  let next = addDays(last, cycleLen);

  // Roll forward until prediction is in the future.
  while (differenceInCalendarDays(today, next) > cycleLen) {
    next = addDays(next, cycleLen);
  }
  if (differenceInCalendarDays(next, today) < 0) {
    next = addDays(next, cycleLen);
  }

  const ovulation = addDays(next, -14);
  const fertileStart = addDays(ovulation, -4);
  const fertileEnd = addDays(ovulation, 1);

  return {
    nextPeriodStart: toDateStr(next),
    nextPeriodEnd: toDateStr(addDays(next, periodLen - 1)),
    fertileWindowStart: toDateStr(fertileStart),
    fertileWindowEnd: toDateStr(fertileEnd),
    ovulationEstimate: toDateStr(ovulation),
    daysUntilNextPeriod: differenceInCalendarDays(next, startOfDay(today)),
    isEstimate: true,
  };
}

export const SYMPTOM_OPTIONS = [
  'cramps',
  'headache',
  'bloating',
  'acne',
  'fatigue',
  'back pain',
  'breast tenderness',
  'nausea',
  'cravings',
  'insomnia',
] as const;

export const MOOD_TAG_OPTIONS = [
  'happy',
  'sad',
  'anxious',
  'excited',
  'tired',
  'stressed',
  'calm',
  'irritable',
  'loving',
] as const;
