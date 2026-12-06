import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { WifiOff, AlertTriangle, ShieldAlert } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { Button } from './Button';

export function OfflineBanner({ onRetry }: { onRetry?: () => void }) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.warningSoft,
          borderColor: colors.warning,
          borderRadius: radius.md,
        },
      ]}>
      <WifiOff size={18} color={colors.warning} />
      <View style={styles.bannerBody}>
        <Text style={[styles.bannerTitle, { color: colors.text }]}>You appear to be offline</Text>
        <Text style={[styles.bannerText, { color: colors.textSecondary }]}>
          Check your connection to sync changes with your private account.
        </Text>
      </View>
      {onRetry ? <Button small variant="outline" title="Retry" onPress={onRetry} /> : null}
    </View>
  );
}

export function ConfigNoticeBanner({ message }: { message: string }) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.infoSoft,
          borderColor: colors.info,
          borderRadius: radius.md,
        },
      ]}>
      <ShieldAlert size={18} color={colors.info} />
      <View style={styles.bannerBody}>
        <Text style={[styles.bannerTitle, { color: colors.text }]}>
          Supabase connection required
        </Text>
        <Text style={[styles.bannerText, { color: colors.textSecondary }]}>{message}</Text>
      </View>
    </View>
  );
}

export function ErrorCard({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const { colors, radius } = useTheme();
  return (
    <View
      style={[
        styles.errorCard,
        {
          backgroundColor: colors.errorSoft,
          borderColor: colors.error,
          borderRadius: radius.lg,
        },
      ]}>
      <View style={styles.errorHeader}>
        <AlertTriangle size={18} color={colors.error} />
        <Text style={[styles.bannerTitle, { color: colors.error }]}>{title}</Text>
      </View>
      <Text style={[styles.bannerText, { color: colors.text }]}>{message}</Text>
      {onRetry ? (
        <Button small variant="outline" title={retryLabel} onPress={onRetry} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderWidth: 1,
  },
  bannerBody: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontFamily: fonts.bodyBold,
    fontSize: 13.5,
  },
  bannerText: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    lineHeight: 18,
  },
  errorCard: {
    padding: 14,
    borderWidth: 1,
    gap: 8,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
