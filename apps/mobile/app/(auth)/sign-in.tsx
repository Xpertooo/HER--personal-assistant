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
import { Link, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfigNoticeBanner, ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

export default function SignInScreen() {
  const { colors, radius } = useTheme();
  const {
    signIn,
    resendConfirmation,
    configured,
    configError,
    deepLinkError,
    deepLinkNotice,
    clearDeepLinkFeedback,
  } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    clearDeepLinkFeedback();
    setError(null);
    setNotice(null);
    setNeedsConfirm(false);
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (res.needsEmailConfirmation) setNeedsConfirm(true);
    if (res.error) setError(res.error);
  };

  const handleResend = async () => {
    clearDeepLinkFeedback();
    setError(null);
    setNotice(null);
    setResending(true);
    const res = await resendConfirmation(email);
    setResending(false);
    if (res.error) {
      setError(res.error);
    } else {
      setNotice('Verification link sent! Please check your inbox and spam folder.');
    }
  };

  return (
    <LinearGradient
      colors={[colors.primarySoft, colors.background]}
      locations={[0, 0.6]}
      style={styles.flex}>
      <SafeAreaView style={styles.flex}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}>
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled">
            <View style={styles.brandBlock}>
              <LinearGradient
                colors={[colors.primary, colors.secondary]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.logoBox, { borderRadius: radius.xl }]}>
                <Text style={[styles.logoLetter, { fontFamily: fonts.headingBold }]}>H</Text>
              </LinearGradient>
              <Text
                style={[
                  styles.brandTitle,
                  { color: colors.primaryDeep, fontFamily: fonts.headingBold },
                ]}>
                HER.
              </Text>
              <Text style={[styles.brandSub, { color: colors.textMuted }]}>
                your gentle daily companion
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
              <Text style={[styles.cardTitle, { color: colors.text, fontFamily: fonts.heading }]}>
                Welcome back
              </Text>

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
                placeholder="••••••••"
                secureTextEntry
                autoCapitalize="none"
                autoComplete="password"
              />

              <Link href={'/(auth)/forgot-password' as Href} asChild>
                <Pressable style={styles.forgotLink}>
                  <Text style={[styles.linkText, { color: colors.primaryDeep }]}>
                    Forgot your password?
                  </Text>
                </Pressable>
              </Link>

              {error ? (
                <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
              ) : null}
              {notice ? (
                <Text style={[styles.errorText, { color: colors.success }]}>{notice}</Text>
              ) : null}

              {needsConfirm ? (
                <Button
                  title="Resend verification email"
                  variant="soft"
                  onPress={handleResend}
                  loading={resending}
                  disabled={!configured || !isConnected}
                />
              ) : null}

              <Button
                title="Sign in"
                onPress={handleSignIn}
                loading={busy}
                disabled={!configured || !isConnected}
              />

              <View style={styles.switchRow}>
                <Text style={[styles.switchMuted, { color: colors.textMuted }]}>New here?</Text>
                <Link href={'/(auth)/sign-up' as Href} asChild>
                  <Pressable>
                    <Text style={[styles.linkTextBold, { color: colors.primaryDeep }]}>
                      Create your account
                    </Text>
                  </Pressable>
                </Link>
              </View>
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
  brandBlock: {
    alignItems: 'center',
    gap: 6,
  },
  logoBox: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  logoLetter: {
    fontSize: 34,
    color: '#FFF',
  },
  brandTitle: {
    fontSize: 32,
    letterSpacing: 4,
  },
  brandSub: {
    fontFamily: fonts.body,
    fontSize: 14,
    fontStyle: 'italic',
  },
  card: {
    padding: 22,
    borderWidth: 1,
    gap: 14,
  },
  cardTitle: {
    fontSize: 24,
    textAlign: 'center',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    paddingVertical: 2,
  },
  linkText: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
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
