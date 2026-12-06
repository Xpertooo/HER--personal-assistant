export type NotificationCategorySlug =
  | 'medications'
  | 'hydration'
  | 'cycle'
  | 'skincare'
  | 'sleep'
  | 'fitness';

export const HER_NOTIF_PREFIX = 'her:';
export const MED_CATEGORY_ID = 'medication_reminder';
export const MED_ACTION_TAKEN = 'MED_TAKEN';
export const MED_ACTION_SKIPPED = 'MED_SKIPPED';
export const MED_ACTION_SNOOZE = 'MED_SNOOZE';
export const DEFAULT_SNOOZE_MINUTES = 15;

export const CHANNEL_IDS = {
  medications: 'her-meds-v1',
  hydration: 'her-hydration-v1',
  cycle: 'her-cycle-v1',
  wellness: 'her-wellness-v1',
} as const;

/**
 * Android caches NotificationChannel lockscreenVisibility immutably per channelId after creation.
 * Scoping channel IDs by privacy mode guarantees toggling privacy immediately uses a channel
 * whose OS lockscreenVisibility matches the user's setting.
 */
export function resolveChannelId(baseChannelId: string, privacyMode: boolean): string {
  return `${baseChannelId}:${privacyMode ? 'priv' : 'pub'}`;
}

export type TriggerSpec =
  | {
      kind: 'daily';
      hour: number;
      minute: number;
      delivery?: 'bestEffort' | 'alarmClock';
    }
  | {
      kind: 'weekly';
      weekday: number; // Expo weekday: 1 = Sunday .. 7 = Saturday
      hour: number;
      minute: number;
      delivery?: 'bestEffort' | 'alarmClock';
    }
  | {
      kind: 'date';
      timestampMs: number;
      delivery?: 'bestEffort' | 'alarmClock';
    };

export interface PlannedNotification {
  identifier: string;
  category: NotificationCategorySlug;
  channelId: string;
  categoryIdentifier?: string;
  title: string;
  subtitle?: string;
  body: string;
  data: Record<string, string>;
  trigger: TriggerSpec;
}
