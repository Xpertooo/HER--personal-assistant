import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SettingRow } from '@/components/ui/SettingRow';
import { OfflineBanner } from '@/components/ui/StateViews';
import {
  requestNotificationPermission,
  syncAllRemindersFromSupabase,
} from '@/lib/notifications/scheduler';

const AVATAR_COLORS = ['#E8A0B4', '#B39AE0', '#9BC4B8', '#E5B366', '#C65E82', '#8FA8D9'];

export default function OnboardingScreen() {
  const { colors } = useTheme();
  const { profile, completeOnboarding } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();

  const [step, setStep] = useState(0);
  const [name, setName] = useState(
    profile?.display_name && profile.display_name !== 'Beautiful' ? profile.display_name : ''
  );
  const [avatarColor, setAvatarColor] = useState(profile?.avatar_color || AVATAR_COLORS[0]);
  const [cycleEnabled, setCycleEnabled] = useState(profile?.cycle_enabled ?? true);
  const [notifAccepted, setNotifAccepted] = useState(false);
  const [healthConsent, setHealthConsent] = useState(false);
  const [partnerConsent, setPartnerConsent] = useState(false);
  const [partnerEmail, setPartnerEmail] = useState(profile?.partner_email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [notifHint, setNotifHint] = useState<string | null>(null);

  const handleToggleNotifs = async (next: boolean) => {
    setNotifHint(null);
    if (!next) {
      setNotifAccepted(false);
      return;
    }
    const perm = await requestNotificationPermission();
    setNotifAccepted(true);
    if (perm === 'denied') {
      setNotifHint(
        'System notification permission is denied. Your preference is saved, and you can allow alerts later in Settings.'
      );
    } else if (perm === 'unavailable') {
      setNotifHint(
        'Native alerts are unavailable in this runtime, but your reminder preference is saved.'
      );
    }
  };

  const finish = async () => {
    setError(null);
    if (!isConnected) {
      setError('You are currently offline. Connect to the internet to save your setup.');
      return;
    }
    setBusy(true);
    const res = await completeOnboarding({
      displayName: name,
      avatarColor,
      cycleEnabled,
      notificationsGranted: notifAccepted,
      healthConsentGranted: healthConsent,
      partnerInviteEnabled: partnerConsent,
      partnerEmail,
    });
    if (!res.error) {
      await syncAllRemindersFromSupabase(cycleEnabled).catch(() => {});
    }
    setBusy(false);
    if (res.error) {
      setError(res.error);
    }
  };

  return (
    <LinearGradient
      colors={[colors.primarySoft, colors.background]}
      locations={[0, 0.65]}
      style={styles.flex}>
      <SafeAreaView style={styles.flex}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}>
          <ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled">
            <View style={styles.dotsRow}>
              {[0, 1, 2, 3].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.dot,
                    { backgroundColor: i === step ? colors.primary : colors.borderStrong },
                  ]}
                />
              ))}
            </View>

            {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}

            {step === 0 && (
              <View style={styles.stepBox}>
                <Text style={[styles.heading, { color: colors.text, fontFamily: fonts.heading }]}>
                  Hi, lovely. What shall we call you?
                </Text>
                <Input
                  label="Your name"
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Aurora"
                  autoCapitalize="words"
                />
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  Pick your color
                </Text>
                <View style={styles.colorGrid}>
                  {AVATAR_COLORS.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setAvatarColor(c)}
                      style={[
                        styles.colorCircle,
                        {
                          backgroundColor: c,
                          borderColor: avatarColor === c ? colors.text : 'transparent',
                        },
                      ]}
                    />
                  ))}
                </View>
              </View>
            )}

            {step === 1 && (
              <View style={styles.stepBox}>
                <Text style={[styles.heading, { color: colors.text, fontFamily: fonts.heading }]}>
                  Track your cycle?
                </Text>
                <Text style={[styles.body, { color: colors.textSecondary }]}>
                  HER. can log periods, estimate your next cycle and note symptoms. Everything stays
                  private to your account, and predictions are always labelled as estimates.
                </Text>
                <SettingRow
                  title="Enable cycle tracking"
                  subtitle="You can change this anytime in Profile."
                  value={cycleEnabled}
                  onToggle={setCycleEnabled}
                />
              </View>
            )}

            {step === 2 && (
              <View style={styles.stepBox}>
                <Text style={[styles.heading, { color: colors.text, fontFamily: fonts.heading }]}>
                  Gentle reminders
                </Text>
                <Text style={[styles.body, { color: colors.textSecondary }]}>
                  HER. can remind you about water, medications, skincare and more. Notifications stay
                  privacy-protected on your lock screen and respect your quiet hours.
                </Text>
                <SettingRow
                  title="Enable gentle reminders"
                  subtitle={notifAccepted ? 'Enabled — saved to your account' : 'Tap to opt in'}
                  value={notifAccepted}
                  onToggle={handleToggleNotifs}
                />
                {notifHint ? (
                  <Text style={[styles.body, { color: colors.textMuted, fontSize: 13 }]}>
                    {notifHint}
                  </Text>
                ) : null}
              </View>
            )}

            {step === 3 && (
              <View style={styles.stepBox}>
                <Text style={[styles.heading, { color: colors.text, fontFamily: fonts.heading }]}>
                  A little love from you
                </Text>
                <Text style={[styles.body, { color: colors.textSecondary }]}>
                  Optionally invite your partner. He will be able to send love notes, Open-When
                  letters and memories — never your health data, diary or finances.
                </Text>
                <SettingRow
                  title="Invite my partner"
                  value={partnerConsent}
                  onToggle={setPartnerConsent}
                />
                {partnerConsent && (
                  <Input
                    label="Partner's email"
                    value={partnerEmail}
                    onChangeText={setPartnerEmail}
                    placeholder="him@example.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    hint="He will only see Love content once he accepts your invitation."
                  />
                )}
                <SettingRow
                  title="Health data consent"
                  subtitle="Required. HER. stores your entries privately and never shares them."
                  value={healthConsent}
                  onToggle={setHealthConsent}
                />
              </View>
            )}

            {error ? <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text> : null}

            <View style={styles.navRow}>
              {step > 0 ? (
                <Button
                  title="Back"
                  variant="ghost"
                  onPress={() => {
                    setError(null);
                    setStep(step - 1);
                  }}
                  style={{ flex: 1 }}
                />
              ) : null}
              {step < 3 ? (
                <Button
                  title="Continue"
                  onPress={() => {
                    setError(null);
                    setStep(step + 1);
                  }}
                  style={{ flex: 2 }}
                  disabled={step === 0 && !name.trim()}
                />
              ) : (
                <Button
                  title="Begin"
                  onPress={finish}
                  loading={busy}
                  style={{ flex: 2 }}
                />
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 20,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  stepBox: {
    gap: 16,
  },
  heading: {
    fontSize: 26,
    lineHeight: 34,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 23,
  },
  label: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  colorCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
  },
  errorText: {
    fontFamily: fonts.bodySemi,
    fontSize: 13.5,
    textAlign: 'center',
  },
  navRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
});
