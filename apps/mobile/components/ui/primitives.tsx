import React from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Pressable,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';

export function Screen({
  children,
  style,
  scroll = true,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scroll?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  if (!scroll) {
    return (
      <View
        style={[
          styles.screen,
          { backgroundColor: colors.background, paddingTop: insets.top },
          style,
        ]}>
        {children}
      </View>
    );
  }
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingTop: Math.max(16, insets.top + 8) },
        style,
      ]}
      showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  );
}

export function Card({
  children,
  style,
  onPress,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  const { colors, radius: r } = useTheme();
  const cardStyle: StyleProp<ViewStyle> = [
    styles.card,
    { backgroundColor: colors.surface, borderRadius: r.lg, borderColor: colors.border },
    style,
  ];
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [cardStyle, pressed && { opacity: 0.92 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={cardStyle}>{children}</View>;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.heading }]}>
      {children}
    </Text>
  );
}

export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View style={style}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{children}</Text>
    </View>
  );
}

export function Loading({ message }: { message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      {message ? (
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>{message}</Text>
      ) : null}
    </View>
  );
}

export function EmptyState({
  emoji,
  title,
  subtitle,
}: {
  emoji: string;
  title: string;
  subtitle?: string;
}) {
  const { colors, radius: r } = useTheme();
  return (
    <View style={[styles.empty, { backgroundColor: colors.surfaceAlt, borderRadius: r.lg }]}>
      <Text style={styles.emoji}>{emoji}</Text>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

export function Badge({
  text,
  tone = 'primary',
}: {
  text: string;
  tone?: 'primary' | 'success' | 'warning' | 'error' | 'info' | 'neutral';
}) {
  const { colors, radius: r } = useTheme();
  const bg =
    tone === 'primary'
      ? colors.primarySoft
      : tone === 'success'
        ? colors.successSoft
        : tone === 'warning'
          ? colors.warningSoft
          : tone === 'error'
            ? colors.errorSoft
            : tone === 'info'
              ? colors.infoSoft
              : colors.surfaceAlt;
  const fg =
    tone === 'primary'
      ? colors.primaryDeep
      : tone === 'success'
        ? colors.success
        : tone === 'warning'
          ? colors.warning
          : tone === 'error'
            ? colors.error
            : tone === 'info'
              ? colors.info
              : colors.textMuted;
  return (
    <View style={[styles.badge, { backgroundColor: bg, borderRadius: r.full }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.border }]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40, gap: 12 },
  card: {
    padding: 16,
    borderWidth: 1,
  },
  sectionTitle: { fontSize: 20, letterSpacing: 0.2 },
  label: { fontFamily: fonts.bodySemi, fontSize: 13 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 32 },
  empty: { padding: 28, alignItems: 'center', gap: 8, marginTop: 8 },
  emoji: { fontSize: 40 },
  emptyTitle: { fontFamily: fonts.bodyBold, fontSize: 16, textAlign: 'center' },
  emptyText: { fontFamily: fonts.body, fontSize: 14, textAlign: 'center', lineHeight: 21 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  badgeText: { fontFamily: fonts.bodySemi, fontSize: 12 },
  divider: { height: 1, marginVertical: 8 },
});
