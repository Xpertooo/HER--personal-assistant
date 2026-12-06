import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { ConfigNoticeBanner, ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

export default function ForgotPasswordScreen() {
  const { colors, radius } = useTheme();
  const {
    configured,
    configError,
    inPasswordRecovery,
    deepLinkError,
    deepLinkNotice,
    clearDeepLinkFeedback,
    clearPasswordRecovery,
    sendPasswordRecovery,
    verifyRecoveryToken,
    updatePassword,
  } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSendReset = async () => {
    clearDeepLinkFeedback();
    setError(null);
    setInfo(null);
    setBusy(true);
    const res = await sendPasswordRecovery(email);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setInfo(
      'If an account exists for that email, a recovery link and code have been sent.'
    );
    setStep('verify');
  };

  const handleVerifyAndUpdate = async () => {
    clearDeepLinkFeedback();
    setError(null);
    setBusy(true);
    const res = inPasswordRecovery
      ? await updatePassword(newPassword)
      : await verifyRecoveryToken(email, token, newPassword);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setInfo('Your password has been updated.');
    clearPasswordRecovery();
    router.replace('/(auth)/sign-in' as Href);
  };

  return (
    <LinearGradient
      colors={[colors.primarySoft, colors.background]}
      locations={[0, 0.55]}
      style={styles.flex}>
      <SafeAreaView style={styles.flex}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled">
            <ModuleHeader
              title="Password recovery"
              subtitle="Reset access to your private HER. space"
              onBack={() => {
                clearDeepLinkFeedback();
                clearPasswordRecovery();
                router.replace('/(auth)/sign-in' as Href);
              }}
            />

            {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
            {!configured && configError ? <ConfigNoticeBanner message={configError} /> : null}
            {deepLinkError ? (
              <ErrorCard
                title="Recovery link issue"
                message={deepLinkError}
                onRetry={clearDeepLinkFeedback}
                retryLabel="Dismiss"
              />
            ) : null}
            {deepLinkNotice ? (
              <Text style={[styles.infoText, { color: colors.success }]}>{deepLinkNotice}</Text>
            ) : null}

            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                },
              ]}>
              {inPasswordRecovery ? (
                <>
                  <Text style={[styles.body, { color: colors.textSecondary }]}>
                    Choose a new password for your account.
                  </Text>
                  <Input
                    label="New password"
                    value={newPassword}
                    onChangeText={setNewPassword}
                    placeholder="At least 8 characters"
                    secureTextEntry
                    autoCapitalize="none"
                  />
                  {error ? (
                    <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                  ) : null}
                  {info ? (
                    <Text style={[styles.infoText, { color: colors.success }]}>{info}</Text>
                  ) : null}
                  <Button
                    title="Update password"
                    onPress={handleVerifyAndUpdate}
                    loading={busy}
                    disabled={!configured || !isConnected}
                  />
                </>
              ) : step === 'request' ? (
                <>
                  <Text style={[styles.body, { color: colors.textSecondary }]}>
                    Enter your account email. We will send a recovery code and link to restore
                    access.
                  </Text>
                  <Input
                    label="Email"
                    value={email}
                    onChangeText={setEmail}
                    placeholder="you@example.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {error ? (
                    <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                  ) : null}
                  <Button
                    title="Send recovery email"
                    onPress={handleSendReset}
                    loading={busy}
                    disabled={!configured || !isConnected}
                  />
                </>
              ) : (
                <>
                  {info ? (
                    <Text style={[styles.infoText, { color: colors.success }]}>{info}</Text>
                  ) : null}
                  <Input
                    label="Recovery code from email"
                    value={token}
                    onChangeText={setToken}
                    placeholder="Enter 6-digit code"
                    autoCapitalize="none"
                  />
                  <Input
                    label="New password"
                    value={newPassword}
                    onChangeText={setNewPassword}
                    placeholder="At least 8 characters"
                    secureTextEntry
                    autoCapitalize="none"
                  />
                  {error ? (
                    <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                  ) : null}
                  <Button
                    title="Reset password"
                    onPress={handleVerifyAndUpdate}
                    loading={busy}
                    disabled={!configured || !isConnected}
                  />
                  <Button
                    variant="ghost"
                    title="Use another email"
                    onPress={() => {
                      setStep('request');
                      setError(null);
                      setInfo(null);
                    }}
                  />
                </>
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
  scrollContent: {
    flexGrow: 1,
    padding: 20,
    gap: 16,
  },
  card: {
    padding: 22,
    borderWidth: 1,
    gap: 14,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
  },
  errorText: {
    fontFamily: fonts.bodySemi,
    fontSize: 13.5,
    textAlign: 'center',
  },
  infoText: {
    fontFamily: fonts.bodySemi,
    fontSize: 13.5,
    textAlign: 'center',
  },
});
