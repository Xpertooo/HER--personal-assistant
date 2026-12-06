import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRouter, useSegments, type Href } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    session,
    profile,
    loading,
    profileLoading,
    profileError,
    configured,
    inPasswordRecovery,
    refreshProfile,
    signOut,
  } = useAuth();
  const { colors } = useTheme();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const segments = useSegments() as readonly string[];
  const router = useRouter();

  const topSegment = segments[0] ?? '';
  const childSegment = segments[1] ?? '';
  const inAuthGroup = topSegment === '(auth)';
  const inForgotPassword = inAuthGroup && childSegment === 'forgot-password';
  const inOnboarding = topSegment === 'onboarding';

  useEffect(() => {
    if (loading) return;

    if (!configured || !session) {
      if (!inAuthGroup) {
        router.replace('/(auth)/sign-in' as Href);
      }
      return;
    }

    if (inPasswordRecovery) {
      if (!inForgotPassword) {
        router.replace('/(auth)/forgot-password' as Href);
      }
      return;
    }

    if (profileLoading || profileError || !profile) {
      return;
    }

    if (!profile.onboarded) {
      if (!inOnboarding) {
        router.replace('/onboarding' as Href);
      }
      return;
    }

    if (inAuthGroup || inOnboarding) {
      router.replace('/(tabs)' as Href);
    }
  }, [
    loading,
    configured,
    session,
    inPasswordRecovery,
    profileLoading,
    profileError,
    profile,
    inAuthGroup,
    inForgotPassword,
    inOnboarding,
    router,
  ]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Loading message="Restoring your private HER. space…" />
      </View>
    );
  }

  // While authenticated and fetching or recovering from a profile load error
  if (session && !inAuthGroup && (profileLoading || profileError || !profile)) {
    if (profileLoading) {
      return (
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <Loading message="Loading your profile…" />
        </View>
      );
    }
    return (
      <View style={[styles.errorScreen, { backgroundColor: colors.background }]}>
        <Text style={[styles.brand, { color: colors.primaryDeep, fontFamily: fonts.headingBold }]}>
          HER.
        </Text>
        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        <ErrorCard
          title="Could not load your profile"
          message={
            profileError ??
            'Your account is signed in, but your profile could not be retrieved yet.'
          }
          onRetry={refreshProfile}
        />
        <Button variant="ghost" title="Sign out" onPress={signOut} />
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorScreen: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  brand: {
    fontSize: 28,
    letterSpacing: 4,
    textAlign: 'center',
    marginBottom: 8,
  },
});
