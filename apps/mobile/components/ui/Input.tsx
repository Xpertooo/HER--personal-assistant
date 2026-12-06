import React, { useState } from 'react';
import {
  TextInput,
  View,
  Text,
  StyleSheet,
  type TextInputProps,
  type ViewStyle,
  type StyleProp,
} from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';

export function Input({
  label,
  error,
  hint,
  style,
  multiline,
  ...rest
}: TextInputProps & {
  label?: string;
  error?: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  multiline?: boolean;
}) {
  const { colors, radius: r } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={[style, multiline && { minHeight: 100 }]}>
      {label ? <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text> : null}
      <TextInput
        {...rest}
        multiline={multiline}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        placeholderTextColor={colors.textFaint}
        style={[
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.error : focused ? colors.primary : colors.border,
            color: colors.text,
            borderRadius: r.md,
          },
          multiline && styles.multiline,
        ]}
      />
      {error ? (
        <Text style={[styles.hint, { color: colors.error }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: fonts.bodySemi, fontSize: 13, marginBottom: 6 },
  input: {
    borderWidth: 1.5,
    paddingHorizontal: 14,
    height: 50,
    fontSize: 15,
    fontFamily: fonts.body,
  },
  multiline: {
    height: 'auto',
    minHeight: 100,
    paddingTop: 12,
    paddingBottom: 12,
    textAlignVertical: 'top',
  },
  hint: { fontFamily: fonts.body, fontSize: 12, marginTop: 4 },
});
