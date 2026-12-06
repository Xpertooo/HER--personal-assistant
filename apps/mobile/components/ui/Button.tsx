import React, { useRef } from 'react';
import {
  Pressable,
  Animated,
  Text,
  StyleSheet,
  ActivityIndicator,
  type ViewStyle,
  type TextStyle,
  type StyleProp,
} from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';

type Variant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'outline';

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  small = false,
}: {
  title: string;
  onPress: () => void;
  variant?: Variant;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const { colors, radius: r } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (toValue: number) => {
    Animated.spring(scale, {
      toValue,
      useNativeDriver: true,
      speed: 35,
      bounciness: 4,
    }).start();
  };

  const bg =
    variant === 'primary'
      ? colors.primary
      : variant === 'secondary'
        ? colors.secondary
        : variant === 'soft'
          ? colors.primarySoft
          : variant === 'danger'
            ? colors.error
            : 'transparent';

  const fg =
    variant === 'primary' || variant === 'secondary' || variant === 'danger'
      ? '#FFFFFF'
      : variant === 'outline' || variant === 'soft'
        ? colors.primaryDeep
        : colors.textSecondary;

  const border = variant === 'outline' ? { borderWidth: 1.5, borderColor: colors.primary } : {};

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => animateTo(0.97)}
        onPressOut={() => animateTo(1)}
        disabled={disabled || loading}
        style={[
          styles.base,
          small ? styles.small : styles.normal,
          { backgroundColor: bg, borderRadius: r.full },
          border,
          (disabled || loading) && styles.disabled,
        ]}>
        {loading ? (
          <ActivityIndicator color={fg} size="small" />
        ) : (
          <Text style={[styles.text, { color: fg }, small && styles.textSmall]}>{title}</Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  normal: { height: 50, paddingHorizontal: 24 },
  small: { height: 38, paddingHorizontal: 16 },
  disabled: { opacity: 0.55 },
  text: { fontFamily: fonts.bodyBold, fontSize: 16 } as TextStyle,
  textSmall: { fontSize: 14 },
});
