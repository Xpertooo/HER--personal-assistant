import { subDays } from 'date-fns';
import { predictNextCycle, type PeriodRecord } from '@/lib/cycle';
import { fromDateStr, toDateStr } from '@/lib/dates';
import type {
  FitnessSettingsRow,
  HydrationSettingsRow,
  MedicationRow,
  NotificationPrefRow,
  SkincareRoutineRow,
  SleepSettingsRow,
} from '@/lib/database.types';
import {
  CHANNEL_IDS,
  HER_NOTIF_PREFIX,
  MED_CATEGORY_ID,
  type NotificationCategorySlug,
  type PlannedNotification,
} from './types';

export function resolveScheduledDoseDate(params: {
  explicitScheduledDate?: unknown;
  scheduledTime: string;
  notificationDate?: number | null;
  now?: Date;
}): string {
  const { explicitScheduledDate, scheduledTime, notificationDate, now = new Date() } = params;

  if (
    typeof explicitScheduledDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(explicitScheduledDate)
  ) {
    const parsed = fromDateStr(explicitScheduledDate);
    if (!Number.isNaN(parsed.getTime()) && toDateStr(parsed) === explicitScheduledDate) {
      return explicitScheduledDate;
    }
  }

  const today = toDateStr(now);

  if (
    typeof notificationDate === 'number' &&
    Number.isFinite(notificationDate) &&
    notificationDate > 0
  ) {
    // iOS UNNotification.date can arrive in epoch seconds; Android uses epoch ms
    const ms = notificationDate < 1e11 ? notificationDate * 1000 : notificationDate;
    const delivered = new Date(ms);
    if (!Number.isNaN(delivered.getTime())) {
      const deliveredStr = toDateStr(delivered);
      if (deliveredStr <= today) {
        // If delivered on an earlier calendar day (within 2 days), attribute to delivery day
        const parsedSched = parseHhMm(scheduledTime);
        if (deliveredStr < today) {
          return deliveredStr;
        }
        if (parsedSched) {
          const schedMin = parsedSched.hour * 60 + parsedSched.minute;
          const nowMin = now.getHours() * 60 + now.getMinutes();
          if (schedMin - nowMin > 720) {
            return toDateStr(subDays(now, 1));
          }
        }
        return today;
      }
    }
  }

  const parsedSched = parseHhMm(scheduledTime);
  if (parsedSched) {
    const schedMin = parsedSched.hour * 60 + parsedSched.minute;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (schedMin - nowMin > 720) {
      return toDateStr(subDays(now, 1));
    }
  }

  return today;
}

export function parseHhMm(raw: string | null | undefined): { hour: number; minute: number } | null {
  if (!raw) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

export function hhMmToMin(raw: string): number | null {
  const parsed = parseHhMm(raw);
  if (!parsed) return null;
  return parsed.hour * 60 + parsed.minute;
}

export function minToHhMm(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Checks whether a minute-of-day [0..1439] lies inside [quietStart, quietEnd).
 * Supports overnight windows (e.g. 22:00 -> 07:00) and same-day windows (13:00 -> 15:00).
 * When quietStart === quietEnd, quiet hours are effectively disabled (returns false).
 */
export function isWithinQuietHours(
  minuteOfDay: number,
  quietStart: string,
  quietEnd: string
): boolean {
  const start = hhMmToMin(quietStart);
  const end = hhMmToMin(quietEnd);
  if (start === null || end === null || start === end) return false;
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  if (start < end) {
    return m >= start && m < end;
  }
  return m >= start || m < end;
}

/** Converts JS Date.getDay() (0=Sun..6=Sat) to Expo WEEKLY weekday (1=Sun..7=Sat). */
export function toExpoWeekday(jsDay: number): number {
  const normalized = ((jsDay % 7) + 7) % 7;
  return normalized + 1;
}

/**
 * Never exposes sensitive medical details (medication names, dosages, cycle phase, or symptoms)
 * on lock screens when privacyMode is enabled (default true).
 */
export function buildPrivacySafeCopy(
  category: NotificationCategorySlug,
  privacyMode: boolean,
  detailed: { title: string; subtitle?: string; body: string }
): { title: string; subtitle?: string; body: string } {
  if (!privacyMode) {
    return detailed;
  }

  switch (category) {
    case 'medications':
      return {
        title: 'HER. Reminder',
        subtitle: 'Daily check-in',
        body: 'Open HER. or respond below to log your scheduled item.',
      };
    case 'cycle':
      return {
        title: 'HER. Care Note',
        subtitle: 'Calendar update',
        body: 'You have an upcoming personal note in HER.',
      };
    case 'hydration':
      return {
        title: 'HER. Hydration',
        body: 'Time for a gentle sip of water.',
      };
    case 'skincare':
      return {
        title: 'HER. Self-Care',
        body: 'Time for your scheduled routine.',
      };
    case 'sleep':
      return {
        title: 'HER. Wind-Down',
        body: 'Time to prepare for restful sleep.',
      };
    case 'fitness':
      return {
        title: 'HER. Movement',
        body: 'A gentle nudge to move or stretch.',
      };
  }
}

export function isCategoryEnabled(
  prefs: NotificationPrefRow[],
  category: NotificationCategorySlug,
  defaultValue = true
): boolean {
  const found = prefs.find((p) => p.category === category);
  return found ? found.enabled : defaultValue;
}

export function buildMedicationSpecs(
  medications: MedicationRow[],
  categoryEnabled: boolean,
  privacyMode: boolean
): PlannedNotification[] {
  if (!categoryEnabled) return [];
  const specs: PlannedNotification[] = [];

  for (const med of medications) {
    if (!med.active) continue;
    const uniqueTimes = Array.from(new Set(med.times)).filter((t) => parseHhMm(t) !== null);
    const uniqueDays = Array.from(new Set(med.days_of_week)).filter((d) => d >= 0 && d <= 6);

    for (const timeStr of uniqueTimes) {
      const parsed = parseHhMm(timeStr);
      if (!parsed) continue;
      const copy = buildPrivacySafeCopy('medications', privacyMode, {
        title: `Medication: ${med.name}`,
        subtitle: med.dosage ?? undefined,
        body: med.instructions
          ? `${med.instructions} (${timeStr})`
          : `Scheduled for ${timeStr}. Tap Taken, Skip, or Snooze.`,
      });

      const baseData = {
        category: 'medications',
        medicationId: med.id,
        medicationName: privacyMode ? 'Scheduled item' : med.name,
        scheduledTime: timeStr,
      };

      if (med.schedule_type === 'daily' || uniqueDays.length === 7) {
        specs.push({
          identifier: `${HER_NOTIF_PREFIX}med:${med.id}:daily:${timeStr}`,
          category: 'medications',
          channelId: CHANNEL_IDS.medications,
          categoryIdentifier: MED_CATEGORY_ID,
          title: copy.title,
          subtitle: copy.subtitle,
          body: copy.body,
          data: baseData,
          trigger: {
            kind: 'daily',
            hour: parsed.hour,
            minute: parsed.minute,
            delivery: 'alarmClock',
          },
        });
      } else {
        for (const day of uniqueDays) {
          specs.push({
            identifier: `${HER_NOTIF_PREFIX}med:${med.id}:d${day}:${timeStr}`,
            category: 'medications',
            channelId: CHANNEL_IDS.medications,
            categoryIdentifier: MED_CATEGORY_ID,
            title: copy.title,
            subtitle: copy.subtitle,
            body: copy.body,
            data: baseData,
            trigger: {
              kind: 'weekly',
              weekday: toExpoWeekday(day),
              hour: parsed.hour,
              minute: parsed.minute,
              delivery: 'alarmClock',
            },
          });
        }
      }
    }
  }

  return specs;
}

export function buildHydrationSpecs(
  settings: HydrationSettingsRow | null,
  categoryEnabled: boolean,
  privacyMode: boolean
): PlannedNotification[] {
  if (!categoryEnabled || !settings || !settings.reminder_enabled) return [];

  const interval = Math.max(30, Math.min(360, settings.reminder_interval_minutes || 90));
  const quietStart = settings.quiet_start || '22:00';
  const quietEnd = settings.quiet_end || '07:00';

  const startAnchor = hhMmToMin(quietEnd) ?? 8 * 60;
  const specs: PlannedNotification[] = [];
  const maxSlots = 12;

  for (let offset = 0; offset < 1440 && specs.length < maxSlots; offset += interval) {
    const candidateMin = (startAnchor + offset) % 1440;
    if (isWithinQuietHours(candidateMin, quietStart, quietEnd)) {
      continue;
    }
    const hhMm = minToHhMm(candidateMin);
    const parsed = parseHhMm(hhMm);
    if (!parsed) continue;

    const copy = buildPrivacySafeCopy('hydration', privacyMode, {
      title: 'Hydration check-in',
      body: `Sip ${settings.serving_ml}ml toward your ${settings.daily_goal_ml}ml daily goal.`,
    });

    specs.push({
      identifier: `${HER_NOTIF_PREFIX}hydration:${hhMm}`,
      category: 'hydration',
      channelId: CHANNEL_IDS.hydration,
      title: copy.title,
      body: copy.body,
      data: { category: 'hydration', time: hhMm },
      trigger: {
        kind: 'daily',
        hour: parsed.hour,
        minute: parsed.minute,
        delivery: 'bestEffort',
      },
    });
  }

  return specs;
}

export function buildCyclePrepSpecs(
  periods: PeriodRecord[],
  cycleEnabled: boolean,
  categoryEnabled: boolean,
  privacyMode: boolean,
  now: Date = new Date()
): PlannedNotification[] {
  if (!cycleEnabled || !categoryEnabled || periods.length === 0) return [];
  const insights = predictNextCycle(periods, now);
  if (!insights.nextPeriodStart) return [];

  const nextStart = fromDateStr(insights.nextPeriodStart);
  const twoDaysBefore = subDays(nextStart, 2);
  const specs: PlannedNotification[] = [];

  const prepFire = new Date(
    twoDaysBefore.getFullYear(),
    twoDaysBefore.getMonth(),
    twoDaysBefore.getDate(),
    9,
    0,
    0,
    0
  );
  if (prepFire.getTime() > now.getTime() + 60_000) {
    const prepStr = toDateStr(twoDaysBefore);
    const copy = buildPrivacySafeCopy('cycle', privacyMode, {
      title: 'Cycle preparation',
      body: `Your period is estimated to start around ${insights.nextPeriodStart} (in ~2 days).`,
    });
    specs.push({
      identifier: `${HER_NOTIF_PREFIX}cycle:prep:${prepStr}`,
      category: 'cycle',
      channelId: CHANNEL_IDS.cycle,
      title: copy.title,
      subtitle: copy.subtitle,
      body: copy.body,
      data: { category: 'cycle', targetDate: prepStr },
      trigger: {
        kind: 'date',
        timestampMs: prepFire.getTime(),
        delivery: 'bestEffort',
      },
    });
  }

  const startFire = new Date(
    nextStart.getFullYear(),
    nextStart.getMonth(),
    nextStart.getDate(),
    9,
    0,
    0,
    0
  );
  if (startFire.getTime() > now.getTime() + 60_000) {
    const copy = buildPrivacySafeCopy('cycle', privacyMode, {
      title: 'Cycle check-in',
      body: 'Your period is estimated to begin today. Log when ready.',
    });
    specs.push({
      identifier: `${HER_NOTIF_PREFIX}cycle:start:${insights.nextPeriodStart}`,
      category: 'cycle',
      channelId: CHANNEL_IDS.cycle,
      title: copy.title,
      subtitle: copy.subtitle,
      body: copy.body,
      data: { category: 'cycle', targetDate: insights.nextPeriodStart },
      trigger: {
        kind: 'date',
        timestampMs: startFire.getTime(),
        delivery: 'bestEffort',
      },
    });
  }

  return specs;
}

export function buildSkincareSpecs(
  routines: SkincareRoutineRow[],
  categoryEnabled: boolean,
  privacyMode: boolean
): PlannedNotification[] {
  if (!categoryEnabled) return [];
  const specs: PlannedNotification[] = [];

  for (const r of routines) {
    if (!r.active) continue;
    const parsed = parseHhMm(r.time_of_day);
    if (!parsed) continue;
    const uniqueDays = Array.from(new Set(r.days_of_week)).filter((d) => d >= 0 && d <= 6);
    const copy = buildPrivacySafeCopy('skincare', privacyMode, {
      title: `${r.routine_type === 'night' ? 'Evening' : 'Skincare'} routine: ${r.name}`,
      body: `Scheduled for ${r.time_of_day}.`,
    });

    if (uniqueDays.length === 7) {
      specs.push({
        identifier: `${HER_NOTIF_PREFIX}skincare:${r.id}:daily:${r.time_of_day}`,
        category: 'skincare',
        channelId: CHANNEL_IDS.wellness,
        title: copy.title,
        body: copy.body,
        data: { category: 'skincare', routineId: r.id },
        trigger: {
          kind: 'daily',
          hour: parsed.hour,
          minute: parsed.minute,
          delivery: 'bestEffort',
        },
      });
    } else {
      for (const day of uniqueDays) {
        specs.push({
          identifier: `${HER_NOTIF_PREFIX}skincare:${r.id}:d${day}:${r.time_of_day}`,
          category: 'skincare',
          channelId: CHANNEL_IDS.wellness,
          title: copy.title,
          body: copy.body,
          data: { category: 'skincare', routineId: r.id },
          trigger: {
            kind: 'weekly',
            weekday: toExpoWeekday(day),
            hour: parsed.hour,
            minute: parsed.minute,
            delivery: 'bestEffort',
          },
        });
      }
    }
  }

  return specs;
}

export function buildSleepSpecs(
  sleepSettings: SleepSettingsRow | null,
  categoryEnabled: boolean,
  privacyMode: boolean
): PlannedNotification[] {
  if (!categoryEnabled || !sleepSettings || !sleepSettings.reminder_enabled) return [];
  const parsed = parseHhMm(sleepSettings.bedtime_reminder);
  if (!parsed) return [];

  const copy = buildPrivacySafeCopy('sleep', privacyMode, {
    title: 'Bedtime wind-down',
    body: `Your target bedtime (${sleepSettings.bedtime_reminder}) is coming up.`,
  });

  return [
    {
      identifier: `${HER_NOTIF_PREFIX}sleep:bedtime`,
      category: 'sleep',
      channelId: CHANNEL_IDS.wellness,
      title: copy.title,
      body: copy.body,
      data: { category: 'sleep' },
      trigger: {
        kind: 'daily',
        hour: parsed.hour,
        minute: parsed.minute,
        delivery: 'bestEffort',
      },
    },
  ];
}

export function buildFitnessSpecs(
  fitnessSettings: FitnessSettingsRow | null,
  categoryEnabled: boolean,
  privacyMode: boolean,
  quietStart = '22:00',
  quietEnd = '07:00'
): PlannedNotification[] {
  if (!categoryEnabled || !fitnessSettings) return [];
  const specs: PlannedNotification[] = [];
  const workoutTime = parseHhMm(fitnessSettings.workout_reminder_time);

  if (workoutTime && fitnessSettings.workout_reminder_days.length > 0) {
    const uniqueDays = Array.from(new Set(fitnessSettings.workout_reminder_days)).filter(
      (d) => d >= 0 && d <= 6
    );
    const copy = buildPrivacySafeCopy('fitness', privacyMode, {
      title: 'Movement & workout reminder',
      body: `Goal: ${fitnessSettings.daily_step_goal.toLocaleString()} steps or a mindful workout today.`,
    });

    for (const day of uniqueDays) {
      specs.push({
        identifier: `${HER_NOTIF_PREFIX}fitness:workout:d${day}`,
        category: 'fitness',
        channelId: CHANNEL_IDS.wellness,
        title: copy.title,
        body: copy.body,
        data: { category: 'fitness', kind: 'workout' },
        trigger: {
          kind: 'weekly',
          weekday: toExpoWeekday(day),
          hour: workoutTime.hour,
          minute: workoutTime.minute,
          delivery: 'bestEffort',
        },
      });
    }
  }

  if (fitnessSettings.stretching_reminder) {
    const intervalMin = Math.max(60, Math.min(360, (fitnessSettings.stretching_interval_hours || 3) * 60));
    const stretchCopy = buildPrivacySafeCopy('fitness', privacyMode, {
      title: 'Gentle stretch break',
      body: 'Stand up, roll your shoulders, and take a slow breath.',
    });
    for (let m = 9 * 60; m <= 19 * 60; m += intervalMin) {
      if (isWithinQuietHours(m, quietStart, quietEnd)) continue;
      const hhMm = minToHhMm(m);
      const p = parseHhMm(hhMm);
      if (!p) continue;
      specs.push({
        identifier: `${HER_NOTIF_PREFIX}fitness:stretch:${hhMm}`,
        category: 'fitness',
        channelId: CHANNEL_IDS.wellness,
        title: stretchCopy.title,
        body: stretchCopy.body,
        data: { category: 'fitness', kind: 'stretch' },
        trigger: {
          kind: 'daily',
          hour: p.hour,
          minute: p.minute,
          delivery: 'bestEffort',
        },
      });
    }
  }

  return specs;
}

export function dedupePlannedNotifications(specs: PlannedNotification[]): PlannedNotification[] {
  const seen = new Map<string, PlannedNotification>();
  for (const item of specs) {
    if (!seen.has(item.identifier)) {
      seen.set(item.identifier, item);
    }
  }
  return Array.from(seen.values());
}

export interface FullNotificationPlanInput {
  prefs: NotificationPrefRow[];
  privacyMode: boolean;
  cycleEnabled: boolean;
  medications: MedicationRow[];
  hydrationSettings: HydrationSettingsRow | null;
  periods: PeriodRecord[];
  skincareRoutines: SkincareRoutineRow[];
  sleepSettings: SleepSettingsRow | null;
  fitnessSettings: FitnessSettingsRow | null;
  now?: Date;
}

export function buildFullNotificationPlan(input: FullNotificationPlanInput): PlannedNotification[] {
  const { prefs, privacyMode } = input;
  const hydrationPref = prefs.find((p) => p.category === 'hydration');
  const quietStart = hydrationPref?.quiet_start ?? input.hydrationSettings?.quiet_start ?? '22:00';
  const quietEnd = hydrationPref?.quiet_end ?? input.hydrationSettings?.quiet_end ?? '07:00';

  const all: PlannedNotification[] = [
    ...buildMedicationSpecs(
      input.medications,
      isCategoryEnabled(prefs, 'medications', true),
      privacyMode
    ),
    ...buildHydrationSpecs(
      input.hydrationSettings,
      isCategoryEnabled(prefs, 'hydration', true),
      privacyMode
    ),
    ...buildCyclePrepSpecs(
      input.periods,
      input.cycleEnabled,
      isCategoryEnabled(prefs, 'cycle', true),
      privacyMode,
      input.now
    ),
    ...buildSkincareSpecs(
      input.skincareRoutines,
      isCategoryEnabled(prefs, 'skincare', true),
      privacyMode
    ),
    ...buildSleepSpecs(
      input.sleepSettings,
      isCategoryEnabled(prefs, 'sleep', true),
      privacyMode
    ),
    ...buildFitnessSpecs(
      input.fitnessSettings,
      isCategoryEnabled(prefs, 'fitness', true),
      privacyMode,
      quietStart,
      quietEnd
    ),
  ];

  // Keep total scheduled requests safely within iOS 64-notification OS cap
  return dedupePlannedNotifications(all).slice(0, 60);
}
