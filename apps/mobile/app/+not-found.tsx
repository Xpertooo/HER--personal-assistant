import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { Screen } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';

export default function NotFoundScreen() {
  const { colors } = useTheme();
  const router = useRouter();

  return (
    <Screen scroll={false} style={styles.center}>
      <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heading }]}>
        Page not found
      </Text>
      <Text style={[styles.sub, { color: colors.textMuted }]}>
        Let&apos;s bring you gently back home.
      </Text>
      <Button title="Go home" onPress={() => router.replace('/(tabs)')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 24 },
  sub: { fontFamily: fonts.body, fontSize: 14, marginBottom: 8 },
});
