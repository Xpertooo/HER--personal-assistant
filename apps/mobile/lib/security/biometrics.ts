import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

export interface BiometricStatus {
  supportedOnPlatform: boolean;
  hasHardware: boolean;
  isEnrolled: boolean;
  label: string;
}

export interface BiometricAuthOutcome {
  success: boolean;
  cancelled: boolean;
  message: string | null;
}

export async function getBiometricStatus(): Promise<BiometricStatus> {
  if (Platform.OS === 'web') {
    return {
      supportedOnPlatform: false,
      hasHardware: false,
      isEnrolled: false,
      label: 'Web browser (device biometrics unavailable)',
    };
  }

  try {
    const [hasHardware, isEnrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);

    let label = 'Device Passcode';
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
      label = Platform.OS === 'ios' ? 'Face ID' : 'Face Unlock';
    } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
      label = Platform.OS === 'ios' ? 'Touch ID' : 'Fingerprint';
    } else if (types.includes(LocalAuthentication.AuthenticationType.IRIS)) {
      label = 'Iris Unlock';
    }

    return {
      supportedOnPlatform: true,
      hasHardware,
      isEnrolled,
      label,
    };
  } catch {
    return {
      supportedOnPlatform: false,
      hasHardware: false,
      isEnrolled: false,
      label: 'Unavailable',
    };
  }
}

export async function authenticatePrivateJournal(
  promptMessage = 'Unlock your private HER. journal'
): Promise<BiometricAuthOutcome> {
  if (Platform.OS === 'web') {
    return {
      success: false,
      cancelled: false,
      message: 'Device biometric authentication is only available on iOS and Android.',
    };
  }

  const status = await getBiometricStatus();
  if (!status.hasHardware && !status.isEnrolled) {
    return {
      success: false,
      cancelled: false,
      message: 'No biometric hardware or device passcode is enrolled on this device.',
    };
  }

  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      fallbackLabel: 'Use Passcode',
      disableDeviceFallback: false,
    });

    if (res.success) {
      return { success: true, cancelled: false, message: null };
    }

    const cancelled =
      res.error === 'user_cancel' ||
      res.error === 'system_cancel' ||
      res.error === 'app_cancel';

    return {
      success: false,
      cancelled,
      message: cancelled
        ? 'Authentication cancelled.'
        : res.warning ?? `Could not verify identity (${res.error}).`,
    };
  } catch (err) {
    return {
      success: false,
      cancelled: false,
      message: err instanceof Error ? err.message : 'Biometric authentication failed.',
    };
  }
}

/**
 * Shared fail-closed journal lock policy:
 * - If an explicit `biometric_lock` consent row exists, honour its boolean value.
 * - If no row exists yet, default to locked on iOS/Android devices with biometric or passcode support.
 */
export function resolveJournalLockEnabled(
  consents: ReadonlyArray<{ kind: string; granted: boolean }>,
  status: Pick<BiometricStatus, 'supportedOnPlatform' | 'hasHardware' | 'isEnrolled'>
): boolean {
  const bioConsent = consents.find((c) => c.kind === 'biometric_lock');
  if (bioConsent) {
    return bioConsent.granted;
  }
  return status.supportedOnPlatform && (status.hasHardware || status.isEnrolled);
}

/**
 * Enforces biometric verification before exporting private journal entries whenever
 * the shared fail-closed lock policy treats the journal as protected.
 */
export async function verifyJournalExportAccess(
  includeJournal: boolean,
  consents: ReadonlyArray<{ kind: string; granted: boolean }>
): Promise<{ allowed: boolean; error: string | null }> {
  if (!includeJournal) {
    return { allowed: true, error: null };
  }
  const status = await getBiometricStatus();
  if (!resolveJournalLockEnabled(consents, status)) {
    return { allowed: true, error: null };
  }
  const auth = await authenticatePrivateJournal(
    'Verify identity to export private journal entries'
  );
  if (!auth.success) {
    return {
      allowed: false,
      error: auth.message ?? 'Biometric verification is required to include journal entries.',
    };
  }
  return { allowed: true, error: null };
}
