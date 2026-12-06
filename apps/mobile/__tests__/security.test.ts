import { beforeEach, describe, expect, it, vi } from 'vitest';

let mockOS: 'ios' | 'android' | 'web' = 'ios';
let mockHasHardware = true;
let mockIsEnrolled = true;
let mockTypes = [2]; // FACIAL_RECOGNITION
let mockAuthResult: { success: boolean; error?: string; warning?: string } = { success: true };

const preventCaptureCalls: string[] = [];
const allowCaptureCalls: string[] = [];
const appSwitcherEnableCalls: number[] = [];
let appSwitcherDisableCalls = 0;

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockOS;
    },
  },
  NativeModules: {},
}));

vi.mock('expo-local-authentication', () => ({
  AuthenticationType: {
    FINGERPRINT: 1,
    FACIAL_RECOGNITION: 2,
    IRIS: 3,
  },
  hasHardwareAsync: vi.fn(async () => mockHasHardware),
  isEnrolledAsync: vi.fn(async () => mockIsEnrolled),
  supportedAuthenticationTypesAsync: vi.fn(async () => mockTypes),
  authenticateAsync: vi.fn(async () => mockAuthResult),
}));

vi.mock('expo-screen-capture', () => ({
  preventScreenCaptureAsync: vi.fn(async (key: string) => {
    preventCaptureCalls.push(key);
  }),
  allowScreenCaptureAsync: vi.fn(async (key: string) => {
    allowCaptureCalls.push(key);
  }),
  enableAppSwitcherProtectionAsync: vi.fn(async (intensity: number) => {
    appSwitcherEnableCalls.push(intensity);
  }),
  disableAppSwitcherProtectionAsync: vi.fn(async () => {
    appSwitcherDisableCalls += 1;
  }),
}));

import {
  authenticatePrivateJournal,
  getBiometricStatus,
  resolveJournalLockEnabled,
  verifyJournalExportAccess,
} from '@/lib/security/biometrics';
import {
  disableJournalScreenProtection,
  enableJournalScreenProtection,
} from '@/lib/security/screenPrivacy';
import {
  canSyncHealthMetric,
  inspectHealthPlatformSupport,
} from '@/lib/integrations/healthPlatform';

describe('biometric journal security wrapper', () => {
  beforeEach(() => {
    mockOS = 'ios';
    mockHasHardware = true;
    mockIsEnrolled = true;
    mockTypes = [2];
    mockAuthResult = { success: true };
    preventCaptureCalls.length = 0;
    allowCaptureCalls.length = 0;
    appSwitcherEnableCalls.length = 0;
    appSwitcherDisableCalls = 0;
  });

  it('reports Face ID on iOS and Fingerprint on Android', async () => {
    const iosStatus = await getBiometricStatus();
    expect(iosStatus).toEqual({
      supportedOnPlatform: true,
      hasHardware: true,
      isEnrolled: true,
      label: 'Face ID',
    });

    mockOS = 'android';
    mockTypes = [1];
    const androidStatus = await getBiometricStatus();
    expect(androidStatus.label).toBe('Fingerprint');
  });

  it('fails closed on web or when no hardware/enrollment exists', async () => {
    mockOS = 'web';
    const webRes = await authenticatePrivateJournal();
    expect(webRes.success).toBe(false);

    mockOS = 'ios';
    mockHasHardware = false;
    mockIsEnrolled = false;
    const noBioRes = await authenticatePrivateJournal();
    expect(noBioRes.success).toBe(false);
  });

  it('distinguishes user cancellation from authentication failure and succeeds when verified', async () => {
    mockAuthResult = { success: false, error: 'user_cancel' };
    const cancelled = await authenticatePrivateJournal();
    expect(cancelled).toEqual({
      success: false,
      cancelled: true,
      message: 'Authentication cancelled.',
    });

    mockAuthResult = { success: false, error: 'authentication_failed', warning: 'Face mismatch' };
    const failed = await authenticatePrivateJournal();
    expect(failed).toEqual({
      success: false,
      cancelled: false,
      message: 'Face mismatch',
    });

    mockAuthResult = { success: true };
    const ok = await authenticatePrivateJournal();
    expect(ok).toEqual({ success: true, cancelled: false, message: null });
  });

  it('activates Android FLAG_SECURE and iOS app-switcher blur via expo-screen-capture when enabled', async () => {
    mockOS = 'android';
    await enableJournalScreenProtection();
    expect(preventCaptureCalls).toEqual(['her-private-journal']);
    await disableJournalScreenProtection();
    expect(allowCaptureCalls).toEqual(['her-private-journal']);

    mockOS = 'ios';
    await enableJournalScreenProtection();
    expect(appSwitcherEnableCalls).toHaveLength(1);
    await disableJournalScreenProtection();
    expect(appSwitcherDisableCalls).toBe(1);

    mockOS = 'web';
    await enableJournalScreenProtection();
    expect(preventCaptureCalls).toHaveLength(2); // unchanged on web
  });

  it('fails closed on journal lock and Profile export when biometric_lock consent row is missing on mobile', async () => {
    mockOS = 'ios';
    mockHasHardware = true;
    mockIsEnrolled = true;

    const status = await getBiometricStatus();
    expect(resolveJournalLockEnabled([], status)).toBe(true);
    expect(resolveJournalLockEnabled([{ kind: 'biometric_lock', granted: false }], status)).toBe(
      false
    );

    mockAuthResult = { success: false, error: 'user_cancel' };
    const blocked = await verifyJournalExportAccess(true, []);
    expect(blocked.allowed).toBe(false);
    expect(blocked.error).toContain('cancelled');

    mockAuthResult = { success: true };
    const verified = await verifyJournalExportAccess(true, []);
    expect(verified).toEqual({ allowed: true, error: null });
  });

  it('fails closed on web export when biometric_lock consent is true, and skips prompt when journal excluded or explicitly unlocked', async () => {
    mockOS = 'web';
    const webBlocked = await verifyJournalExportAccess(true, [
      { kind: 'biometric_lock', granted: true },
    ]);
    expect(webBlocked.allowed).toBe(false);

    mockOS = 'android';
    const skippedWhenExcluded = await verifyJournalExportAccess(false, [
      { kind: 'biometric_lock', granted: true },
    ]);
    expect(skippedWhenExcluded).toEqual({ allowed: true, error: null });

    const skippedWhenUnlocked = await verifyJournalExportAccess(true, [
      { kind: 'biometric_lock', granted: false },
    ]);
    expect(skippedWhenUnlocked).toEqual({ allowed: true, error: null });
  });
});

describe('health sync consent enforcement', () => {
  it('blocks all health metrics unless explicit health_sync consent is granted', () => {
    expect(canSyncHealthMetric([], [], 'steps')).toBe(false);
    expect(
      canSyncHealthMetric(
        [{ id: '1', user_id: 'u1', kind: 'health_sync', granted: false, granted_at: '', updated_at: '' }],
        [],
        'sleep'
      )
    ).toBe(false);
  });

  it('enforces per-metric opt-out even when health_sync consent is granted', () => {
    const consents = [
      { id: '1', user_id: 'u1', kind: 'health_sync', granted: true, granted_at: '', updated_at: '' },
    ];
    const settings = [
      { id: 's1', user_id: 'u1', key: 'health_sync_steps', value: 'true', updated_at: '' },
      { id: 's2', user_id: 'u1', key: 'health_sync_sleep', value: 'false', updated_at: '' },
    ];
    expect(canSyncHealthMetric(consents, settings, 'steps')).toBe(true);
    expect(canSyncHealthMetric(consents, settings, 'sleep')).toBe(false);
    expect(canSyncHealthMetric(consents, settings, 'workouts')).toBe(true);
  });

  it('accurately reports requires_dev_build when native HealthKit/Health Connect bridges are absent', () => {
    mockOS = 'ios';
    expect(inspectHealthPlatformSupport().availability).toBe('requires_dev_build');
    mockOS = 'android';
    expect(inspectHealthPlatformSupport().availability).toBe('requires_dev_build');
    mockOS = 'web';
    expect(inspectHealthPlatformSupport().availability).toBe('unsupported_platform');
  });
});
