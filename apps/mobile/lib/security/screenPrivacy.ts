import { Platform } from 'react-native';
import * as ScreenCapture from 'expo-screen-capture';

const JOURNAL_CAPTURE_KEY = 'her-private-journal';

/**
 * Enables OS-level screen privacy for the Private Journal:
 * - Android: sets WindowManager.LayoutParams.FLAG_SECURE (blocks screenshots/recording & blanks app switcher preview)
 * - iOS: blocks screenshots/screen recordings and enables app-switcher blur overlay
 * - Web: safe no-op
 */
export async function enableJournalScreenProtection(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await ScreenCapture.preventScreenCaptureAsync(JOURNAL_CAPTURE_KEY);
    if (Platform.OS === 'ios') {
      await ScreenCapture.enableAppSwitcherProtectionAsync(0.85).catch(() => {});
    }
  } catch {
    // Gracefully degrade if native module is unavailable in a given runtime
  }
}

export async function disableJournalScreenProtection(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await ScreenCapture.allowScreenCaptureAsync(JOURNAL_CAPTURE_KEY);
    if (Platform.OS === 'ios') {
      await ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
    }
  } catch {
    // No-op on cleanup
  }
}
