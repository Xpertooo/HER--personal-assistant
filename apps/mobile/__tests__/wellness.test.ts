import { describe, expect, it } from 'vitest';
import {
  buildDailyAssistantSummary,
  buildSleepTimestamps,
  computeFinanceSummary,
  computeMedicationAdherence,
  computeNextRecurringDate,
  computeStepProgressPct,
  daysBetweenLabel,
  getDailyAffirmation,
  isValidHhMm,
  isValidIsoDate,
  sanitizeAiAssistantPayload,
} from '@/lib/wellness';
import type { ConsentRow, ExpenseRow, BudgetRow, MedicationLogRow } from '@/lib/database.types';

describe('date & sleep timestamp builders', () => {
  it('validates ISO dates and 24-hour times', () => {
    expect(isValidIsoDate('2026-04-15')).toBe(true);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('04/15/2026')).toBe(false);
    expect(isValidHhMm('23:59')).toBe(true);
    expect(isValidHhMm('24:00')).toBe(false);
  });

  it('builds overnight and same-day sleep ISO timestamps satisfying DB constraints', () => {
    const overnight = buildSleepTimestamps('2026-04-15', '22:30', '06:30');
    expect(overnight).not.toBeNull();
    expect(overnight!.durationMinutes).toBe(480);
    expect(new Date(overnight!.wakeTimeIso).getTime()).toBeGreaterThan(
      new Date(overnight!.bedtimeIso).getTime()
    );

    const nap = buildSleepTimestamps('2026-04-15', '13:00', '14:15');
    expect(nap).not.toBeNull();
    expect(nap!.durationMinutes).toBe(75);

    // Equal bedtime and wake time -> rolled back 24h = 1440 min (valid <= 1440 boundary)
    const fullDay = buildSleepTimestamps('2026-04-15', '07:00', '07:00');
    expect(fullDay?.durationMinutes).toBe(1440);

    // Invalid inputs return null
    expect(buildSleepTimestamps('bad-date', '22:00', '06:00')).toBeNull();
    expect(buildSleepTimestamps('2026-04-15', '99:00', '06:00')).toBeNull();
  });
});

describe('finance & recurrence helpers', () => {
  it('computes monthly finance summary with integer-cent accuracy', () => {
    const expenses: ExpenseRow[] = [
      { id: '1', user_id: 'u1', date: '2026-04-02', amount: 0.1, category: 'food', note: null, created_at: '' },
      { id: '2', user_id: 'u1', date: '2026-04-05', amount: 0.2, category: 'food', note: null, created_at: '' },
      { id: '3', user_id: 'u1', date: '2026-04-10', amount: 50, category: 'wellness', note: null, created_at: '' },
      { id: '4', user_id: 'u1', date: '2026-03-28', amount: 99, category: 'food', note: null, created_at: '' },
    ];
    const budgets: BudgetRow[] = [
      { id: 'b1', user_id: 'u1', month: '2026-04', category: 'food', limit_amount: 100, created_at: '' },
      { id: 'b2', user_id: 'u1', month: '2026-04', category: 'wellness', limit_amount: 100, created_at: '' },
    ];
    const goals = [
      { target_amount: 1000, saved_amount: 250.5 },
      { target_amount: 500, saved_amount: 49.5 },
    ];

    const summary = computeFinanceSummary(expenses, budgets, goals, '2026-04');
    expect(summary.monthSpent).toBe(50.3);
    expect(summary.totalBudgetLimit).toBe(200);
    expect(summary.remainingBudget).toBe(149.7);
    expect(summary.budgetPct).toBe(25);
    expect(summary.totalSaved).toBe(300);
    expect(summary.totalSavingsTarget).toBe(1500);
    expect(summary.categoryBreakdown[0]).toEqual({
      category: 'wellness',
      spent: 50,
      limit: 100,
      pct: 50,
    });
    expect(summary.categoryBreakdown[1]).toEqual({
      category: 'food',
      spent: 0.3,
      limit: 100,
      pct: 0,
    });
  });

  it('computes recurring task dates cleanly', () => {
    expect(computeNextRecurringDate('2026-04-15', 'daily')).toBe('2026-04-16');
    expect(computeNextRecurringDate('2026-04-15', 'weekly')).toBe('2026-04-22');
    expect(computeNextRecurringDate('2026-04-15', 'monthly')).toBe('2026-05-15');
    expect(computeNextRecurringDate('2026-04-15', 'none')).toBeNull();
  });

  it('computes 7-day medication adherence rates', () => {
    const logs: MedicationLogRow[] = [
      { id: '1', user_id: 'u1', medication_id: 'm1', scheduled_date: '2026-04-15', scheduled_time: '09:00', status: 'taken', acted_at: null, created_at: '' },
      { id: '2', user_id: 'u1', medication_id: 'm1', scheduled_date: '2026-04-14', scheduled_time: '09:00', status: 'taken', acted_at: null, created_at: '' },
      { id: '3', user_id: 'u1', medication_id: 'm1', scheduled_date: '2026-04-13', scheduled_time: '09:00', status: 'skipped', acted_at: null, created_at: '' },
      { id: '4', user_id: 'u1', medication_id: 'm1', scheduled_date: '2026-04-12', scheduled_time: '09:00', status: 'snoozed', acted_at: null, created_at: '' },
      { id: 'old', user_id: 'u1', medication_id: 'm1', scheduled_date: '2026-04-01', scheduled_time: '09:00', status: 'skipped', acted_at: null, created_at: '' },
    ];
    const adh = computeMedicationAdherence(logs, '2026-04-15', 7);
    expect(adh).toEqual({
      takenCount: 2,
      skippedCount: 1,
      snoozedCount: 1,
      totalLogged: 4,
      takenRatePct: 50,
    });
  });
});

describe('on-device assistant summary & AI consent sanitization', () => {
  const baseInput = {
    displayName: 'Aurora',
    today: '2026-04-15',
    waterMl: 1200,
    waterGoalMl: 2000,
    moodToday: {
      id: 'm1',
      user_id: 'u1',
      date: '2026-04-15',
      mood: 'calm',
      intensity: 4,
      note: 'Very private personal diary detail',
      activities: ['rest'],
      created_at: '',
    },
    lastSleep: null,
    openTasksCount: 2,
    medsPendingCount: 1,
    cycleEnabled: true,
    periods: [],
  };

  it('builds deterministic daily summary without external calls', () => {
    const out = buildDailyAssistantSummary(baseInput);
    expect(out.greeting).toContain('Aurora');
    expect(out.hydrationMessage).toContain('1.2 L');
    expect(out.moodMessage).toContain('calm');
    expect(out.tasksMessage).toContain('2 open tasks');
    expect(out.medsMessage).toContain('1 medication dose');
    expect(getDailyAffirmation('2026-04-15')).toBeTruthy();
  });

  it('blocks outbound AI payload unless explicit ai_assistant consent is granted and strips private notes', () => {
    const noConsent = sanitizeAiAssistantPayload(baseInput, [], {
      includeHydrationAndTasks: true,
      includeMood: true,
      includeCycleSummary: true,
    });
    expect(noConsent.allowed).toBe(false);
    expect(noConsent.payload).toBeNull();

    const grantedConsents: ConsentRow[] = [
      { id: 'c1', user_id: 'u1', kind: 'ai_assistant', granted: true, granted_at: '', updated_at: '' },
    ];
    const allowed = sanitizeAiAssistantPayload(baseInput, grantedConsents, {
      includeHydrationAndTasks: true,
      includeMood: true,
      includeCycleSummary: false,
    });
    expect(allowed.allowed).toBe(true);
    expect(allowed.payload).toEqual({
      today: '2026-04-15',
      waterMl: 1200,
      waterGoalMl: 2000,
      openTasksCount: 2,
      mood: 'calm',
      moodIntensity: 4,
    });
    // Free-text mood note and sensitive data must never be present
    expect(JSON.stringify(allowed.payload)).not.toContain('Very private personal diary detail');
  });

  it('computes step progress and event day countdowns', () => {
    expect(
      computeStepProgressPct(
        [
          { date: '2026-04-15', steps: 3000 },
          { date: '2026-04-15', steps: 2000 },
        ],
        '2026-04-15',
        10000
      )
    ).toEqual({ stepsToday: 5000, pct: 50 });

    expect(daysBetweenLabel('2026-04-15', '2026-04-15')).toEqual({
      days: 0,
      label: 'Today!',
      isUpcomingSoon: true,
    });
    expect(daysBetweenLabel('2026-04-20', '2026-04-15')).toEqual({
      days: 5,
      label: 'in 5d',
      isUpcomingSoon: true,
    });
  });
});
