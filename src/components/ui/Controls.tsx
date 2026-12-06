import React, { useState } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { useTheme } from '@/theme/ThemeProvider';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';

export function Button({
  title,
  onClick,
  variant = 'primary',
  loading = false,
  disabled = false,
  small = false,
  className = '',
  type = 'button',
}: {
  title: string;
  onClick?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  small?: boolean;
  className?: string;
  type?: 'button' | 'submit';
}) {
  const { colors, radius } = useTheme();

  const bg =
    variant === 'primary'
      ? colors.primary
      : variant === 'secondary'
        ? colors.secondary
        : variant === 'danger'
          ? colors.error
          : 'transparent';

  const fg =
    variant === 'primary' || variant === 'secondary' || variant === 'danger'
      ? '#FFFFFF'
      : variant === 'outline'
        ? colors.primaryDeep
        : colors.textSecondary;

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-bold transition-all cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed active:scale-[0.98] ${
        small ? 'h-[38px] px-4 text-[14px]' : 'h-[48px] px-6 text-[15.5px]'
      } ${className}`}
      style={{
        backgroundColor: bg,
        color: fg,
        borderRadius: radius.full,
        border: variant === 'outline' ? `1.5px solid ${colors.primary}` : 'none',
      }}
    >
      {loading ? (
        <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
      ) : (
        title
      )}
    </button>
  );
}

export function Input({
  label,
  value,
  onChangeText,
  placeholder,
  type = 'text',
  multiline = false,
  hint,
  error,
  className = '',
}: {
  label?: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
  hint?: string;
  error?: string;
  className?: string;
}) {
  const { colors, radius } = useTheme();
  const [focused, setFocused] = useState(false);

  const sharedStyle: React.CSSProperties = {
    backgroundColor: colors.surface,
    borderColor: error ? colors.error : focused ? colors.primary : colors.border,
    color: colors.text,
    borderRadius: radius.md,
  };

  return (
    <div className={`flex flex-col ${className}`}>
      {label ? (
        <label className="text-[13px] font-semibold mb-1.5" style={{ color: colors.textSecondary }}>
          {label}
        </label>
      ) : null}
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChangeText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          rows={3}
          className="w-full border-[1.5px] px-3.5 py-3 text-[15px] outline-none resize-y min-h-[96px]"
          style={sharedStyle}
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChangeText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          className="w-full border-[1.5px] px-3.5 h-[48px] text-[15px] outline-none"
          style={sharedStyle}
        />
      )}
      {error ? (
        <span className="text-[12px] mt-1" style={{ color: colors.error }}>
          {error}
        </span>
      ) : hint ? (
        <span className="text-[12px] mt-1" style={{ color: colors.textMuted }}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function SettingRow({
  title,
  subtitle,
  value,
  onToggle,
  right,
  onClick,
  danger,
}: {
  title: string;
  subtitle?: string;
  value?: boolean;
  onToggle?: (v: boolean) => void;
  right?: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  const { colors, radius } = useTheme();

  const content = (
    <div
      className="flex items-center justify-between gap-3 p-3.5 border"
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: radius.md,
      }}
    >
      <div className="flex-1 min-w-0">
        <p
          className="text-[15px] font-semibold m-0"
          style={{ color: danger ? colors.error : colors.text }}
        >
          {title}
        </p>
        {subtitle ? (
          <p className="text-[12.5px] leading-[17px] m-0 mt-0.5" style={{ color: colors.textMuted }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {value !== undefined && onToggle ? (
        <button
          type="button"
          role="switch"
          aria-checked={value}
          onClick={(e) => {
            e.stopPropagation();
            onToggle(!value);
          }}
          className="w-12 h-7 rounded-full p-0.5 transition-colors cursor-pointer shrink-0"
          style={{ backgroundColor: value ? colors.primary : colors.borderStrong }}
        >
          <div
            className="w-6 h-6 rounded-full bg-white shadow transition-transform"
            style={{ transform: value ? 'translateX(20px)' : 'translateX(0)' }}
          />
        </button>
      ) : (
        right
      )}
    </div>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="w-full text-left cursor-pointer">
        {content}
      </button>
    );
  }
  return content;
}

export function ModuleHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  right?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <div
      className="sticky top-0 z-20 px-4 pt-4 pb-2.5 flex items-center gap-2 border-b"
      style={{ backgroundColor: colors.background, borderColor: colors.border }}
    >
      <button
        type="button"
        onClick={onBack}
        aria-label="Go back"
        className="w-10 h-10 -ml-2 flex items-center justify-center rounded-full cursor-pointer hover:opacity-75"
        style={{ color: colors.textSecondary }}
      >
        <ChevronLeft size={24} />
      </button>
      <div className="flex-1 min-w-0">
        <h1 className="font-heading text-[22px] font-semibold m-0 truncate" style={{ color: colors.text }}>
          {title}
        </h1>
        {subtitle ? (
          <p className="text-[12.5px] m-0 truncate" style={{ color: colors.textMuted }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      {right}
    </div>
  );
}

export function ModalSheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const { colors, radius } = useTheme();
  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: colors.overlay }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] max-h-[88vh] overflow-y-auto pb-6 shadow-2xl"
        style={{
          backgroundColor: colors.background,
          borderTopLeftRadius: radius.xl,
          borderTopRightRadius: radius.xl,
          borderBottomLeftRadius: radius.xl,
          borderBottomRightRadius: radius.xl,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5">
          <div className="w-11 h-1.5 rounded-full" style={{ backgroundColor: colors.borderStrong }} />
        </div>
        <div className="flex items-center justify-between px-5 py-3">
          <h3 className="font-heading text-[21px] font-semibold m-0" style={{ color: colors.text }}>
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full cursor-pointer"
            style={{ color: colors.textSecondary }}
          >
            <X size={21} />
          </button>
        </div>
        <div className="px-5">{children}</div>
      </div>
    </div>
  );
}
