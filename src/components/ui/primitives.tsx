import React from 'react';
import { useTheme } from '@/theme/ThemeProvider';

export function Card({
  children,
  className = '',
  style,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
}) {
  const { colors, radius } = useTheme();
  return (
    <div
      onClick={onClick}
      className={`p-4 border transition-colors ${onClick ? 'cursor-pointer' : ''} ${className}`}
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: radius.lg,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <h2
      className="font-heading text-[20px] font-semibold tracking-[0.2px] m-0"
      style={{ color: colors.text }}
    >
      {children}
    </h2>
  );
}

export function Loading({ message }: { message?: string }) {
  const { colors } = useTheme();
  return (
    <div className="flex flex-col items-center justify-center gap-3 p-8">
      <div
        className="w-8 h-8 rounded-full border-3 border-t-transparent animate-spin"
        style={{ borderColor: `${colors.primary} transparent ${colors.primary} ${colors.primary}` }}
      />
      {message ? (
        <p className="text-sm text-center m-0" style={{ color: colors.textMuted }}>
          {message}
        </p>
      ) : null}
    </div>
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
  const { colors, radius } = useTheme();
  return (
    <div
      className="flex flex-col items-center text-center gap-2 p-7 mt-2"
      style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.lg }}
    >
      <span className="text-[36px] leading-none">{emoji}</span>
      <p className="text-[16px] font-bold m-0" style={{ color: colors.text }}>
        {title}
      </p>
      {subtitle ? (
        <p className="text-[13.5px] leading-relaxed m-0" style={{ color: colors.textMuted }}>
          {subtitle}
        </p>
      ) : null}
    </div>
  );
}

export function Badge({
  text,
  tone = 'primary',
}: {
  text: string;
  tone?: 'primary' | 'success' | 'warning' | 'error' | 'info' | 'neutral';
}) {
  const { colors, radius } = useTheme();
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
    <span
      className="inline-flex items-center px-2.5 py-1 text-[12px] font-semibold leading-none whitespace-nowrap"
      style={{ backgroundColor: bg, color: fg, borderRadius: radius.full }}
    >
      {text}
    </span>
  );
}
