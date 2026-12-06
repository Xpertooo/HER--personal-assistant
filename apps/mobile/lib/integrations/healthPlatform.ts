import { NativeModules, Platform } from 'react-native';
import type { ConsentRow, UserSettingRow } from '@/lib/database.types';

export type HealthPlatformId = 'apple_health' | 'health_connect' | 'unsupported';
export type HealthIntegrationAvailability =
  | 'ready'
  | 'requires_dev_build'
  | 'unsupported_platform';

export type HealthMetricKind = 'steps' | 'sleep' | 'workouts';

export interface HealthPlatformStatus {
  platformId: HealthPlatformId;
  title: string;
  availability: HealthIntegrationAvailability;
  supportedMetrics: HealthMetricKind[];
  summary: string;
}

/**
 * Enforces explicit `health_sync` consent AND per-metric user opt-in before any
 * HealthKit / Health Connect read or upload is permitted.
 */
export function canSyncHealthMetric(
  consents: ConsentRow[],
  settings: UserSettingRow[],
  metric: HealthMetricKind
): boolean {
  const granted = consents.find((c) => c.kind === 'health_sync')?.granted === true;
  if (!granted) return false;

  const key =
    metric === 'steps'
      ? 'health_sync_steps'
      : metric === 'sleep'
        ? 'health_sync_sleep'
        : 'health_sync_workouts';

  const setting = settings.find((s) => s.key === key);
  return setting ? setting.value !== 'false' : true;
}

/**
 * Inspects whether a native HealthKit (iOS) or Health Connect (Android) bridge
 * is compiled into the current binary. Never fakes or simulates health sync data.
 */
export function inspectHealthPlatformSupport(): HealthPlatformStatus {
  if (Platform.OS === 'ios') {
    const hasNativeHealthKit = Boolean(
      (NativeModules as Record<string, unknown>).AppleHealthKit ||
        (NativeModules as Record<string, unknown>).RCTAppleHealthKit
    );
    return {
      platformId: 'apple_health',
      title: 'Apple Health (HealthKit)',
      availability: hasNativeHealthKit ? 'ready' : 'requires_dev_build',
      supportedMetrics: ['steps', 'sleep', 'workouts'],
      summary: hasNativeHealthKit
        ? 'HealthKit native bridge detected. Ready for metric permissions.'
        : 'Info.plist usage descriptions are configured. Requires an EAS custom dev/production build with HealthKit entitlement & native module.',
    };
  }

  if (Platform.OS === 'android') {
    const hasNativeHealthConnect = Boolean(
      (NativeModules as Record<string, unknown>).HealthConnect ||
        (NativeModules as Record<string, unknown>).RNHealthConnect
    );
    return {
      platformId: 'health_connect',
      title: 'Android Health Connect',
      availability: hasNativeHealthConnect ? 'ready' : 'requires_dev_build',
      supportedMetrics: ['steps', 'sleep', 'workouts'],
      summary: hasNativeHealthConnect
        ? 'Health Connect native bridge detected. Ready for permission prompts.'
        : 'Requires an EAS custom dev/production build with Health Connect SDK, Android 14+ permissions, and Play Console health declaration.',
    };
  }

  return {
    platformId: 'unsupported',
    title: 'Health Platform Sync',
    availability: 'unsupported_platform',
    supportedMetrics: [],
    summary: 'Apple Health and Health Connect are available only on iOS and Android devices.',
  };
}
