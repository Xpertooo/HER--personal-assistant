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
import { Link, useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfigNoticeBanner, ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

export default function SignUpScreen() {
  const { colors, radius } = useTheme();
  const {
    signUp,
    resendConfirmation,
    configured,
    configError,
    deepLinkError,
    deepLinkNotice,
    clearDeepLinkFeedback,
  } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [resentNote, setResentNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const handleSignUp = async () => {
    clearDeepLinkFeedback();
    setError(null);
    setResentNote(null);
    setBusy(true);
    const res = await signUp(name, email, password);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.needsEmailConfirmation) {
      setConfirmationSent(true);
    }
  };

  const handleResend = async () => {
    clearDeepLinkFeedback();
    setError(null);
    setResentNote(null);
    setResending(true);
    const res = await resendConfirmation(email);
    setResending(false);
    if (res.error) {
      setError(res.error);
    } else {
      setResentNote('A fresh verification link has been sent to your email.');
    }
  };

  return (
    <LinearGradient
      colors={[colors.secondarySoft, colors.background]}
      locations={[0, 0.6]}
      style={styles.flex}>
      <SafeAreaView style={styles.flex}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled">
            <View style={styles.headerBlock}>
              <Text style={[styles.title, { color: colors.secondary, fontFamily: fonts.headingBold }]}>
                Create your HER.
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted }]}>
                Everything here is private and only yours.
              </Text>
            </View>

            {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
            {!configured && configError ? <ConfigNoticeBanner message={configError} /> : null}
            {deepLinkError ? (
              <ErrorCard
                title="Verification link issue"
                message={deepLinkError}
                onRetry={clearDeepLinkFeedback}
                retryLabel="Dismiss"
              />
            ) : null}
            {deepLinkNotice ? (
              <Text style={[styles.errorText, { color: colors.success }]}>{deepLinkNotice}</Text>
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
              {confirmationSent ? (
                <View style={styles.confirmBox}>
                  <Text style={[styles.confirmTitle, { color: colors.text, fontFamily: fonts.heading }]}>
                    Check your inbox
                  </Text>
                  <Text style={[styles.confirmBody, { color: colors.textSecondary }]}>
                    We sent a verification link to {email.trim().toLowerCase()}. Open the link to
                    activate your account, then return here to sign in.
                  </Text>
                  {error ? (
                    <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                  ) : null}
                  {resentNote ? (
                    <Text style={[styles.errorText, { color: colors.success }]}>{resentNote}</Text>
                  ) : null}
                  <Button
                    title="Resend verification email"
                    variant="soft"
                    onPress={handleResend}
                    loading={resending}
                    disabled={!configured || !isConnected}
                  />
                  <Button
                    title="Back to sign in"
                    onPress={() => router.replace('/(auth)/sign-in' as Href)}
                  />
                </View>
              ) : (
                <>
                  <Input
                    label="Your name"
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. Aurora"
                    autoCapitalize="words"
                  />
                  <Input
                    label="Email"
                    value={email}
                    onChangeText={setEmail}
                    placeholder="you@example.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                  />
                  <Input
                    label="Password"
                    value={password}
                    onChangeText={setPassword}
                    placeholder="At least 8 characters"
                    secureTextEntry
                    autoCapitalize="none"
                    hint="Use a unique password you do not use anywhere else."
                  />

                  {error ? (
                    <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
                  ) : null}

                  <Button
                    title="Create account"
                    onPress={handleSignUp}
                    loading={busy}
                    disabled={!configured || !isConnected}
                  />

                  <View style={styles.switchRow}>
                    <Text style={[styles.switchMuted, { color: colors.textMuted }]}>
                      Already have an account?
                    </Text>
                    <Link href={'/(auth)/sign-in' as Href} asChild>
                      <Pressable>
                        <Text style={[styles.linkTextBold, { color: colors.primaryDeep }]}>
                          Sign in
                        </Text>
                      </Pressable>
                    </Link>
                  </View>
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
    justifyContent: 'center',
    padding: 24,
    gap: 20,
  },
  headerBlock: {
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 28,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    textAlign: 'center',
  },
  card: {
    padding: 22,
    borderWidth: 1,
    gap: 14,
  },
  confirmBox: {
    gap: 14,
    paddingVertical: 6,
  },
  confirmTitle: {
    fontSize: 22,
    textAlign: 'center',
  },
  confirmBody: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  errorText: {
    fontFamily: fonts.bodySemi,
    fontSize: 13.5,
    textAlign: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  switchMuted: {
    fontFamily: fonts.body,
    fontSize: 14,
  },
  linkTextBold: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
  },
});
