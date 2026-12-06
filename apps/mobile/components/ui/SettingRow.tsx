import React from 'react';
import { View, Text, Pressable, Switch, StyleSheet } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';

export function SettingRow({
  title,
  subtitle,
  value,
  onToggle,
  right,
  onPress,
  danger,
  disabled,
}: {
  title: string;
  subtitle?: string;
  value?: boolean;
  onToggle?: (v: boolean) => void;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const { colors, radius: r } = useTheme();
  const body = (
    <>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.title, { color: danger ? colors.error : colors.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>
      {value !== undefined && onToggle ? (
        <Switch
          value={value}
          onValueChange={onToggle}
          disabled={disabled}
          trackColor={{ false: colors.borderStrong, true: colors.primary }}
          thumbColor="#FFFFFF"
        />
      ) : (
        right
      )}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: r.md },
          (pressed || disabled) && { opacity: disabled ? 0.6 : 0.85 },
        ]}>
        {body}
      </Pressable>
    );
  }
  return (
    <View
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: r.md },
      ]}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
    borderWidth: 1,
  },
  title: { fontFamily: fonts.bodySemi, fontSize: 15 },
  subtitle: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 17 },
});
