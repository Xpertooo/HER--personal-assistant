import React, { useState } from 'react';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { Button, Input } from '@/components/ui/Controls';
import { DEMO_EMAIL } from '@/lib/store';

export function AuthScreens() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');

  if (mode === 'sign-up') {
    return <SignUpView onSwitch={() => setMode('sign-in')} />;
  }
  return <SignInView onSwitch={() => setMode('sign-up')} />;
}

function SignInView({ onSwitch }: { onSwitch: () => void }) {
  const { colors, radius } = useTheme();
  const { signIn, signInDemo } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (res.error) setError(res.error);
  };

  return (
    <div
      className="min-h-full flex flex-col justify-center p-6 gap-6"
      style={{
        background: `linear-gradient(180deg, ${colors.primarySoft} 0%, ${colors.background} 60%)`,
      }}
    >
      <div className="flex flex-col items-center gap-1.5">
        <div
          className="w-[72px] h-[72px] flex items-center justify-center mb-2 shadow-md"
          style={{
            background: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary})`,
            borderRadius: radius.xl,
          }}
        >
          <span className="font-heading text-[34px] font-bold text-white">H</span>
        </div>
        <h1
          className="font-heading text-[32px] font-bold tracking-[4px] m-0"
          style={{ color: colors.primaryDeep }}
        >
          HER.
        </h1>
        <p className="text-[14px] italic m-0" style={{ color: colors.textMuted }}>
          your gentle daily companion
        </p>
      </div>

      <form
        onSubmit={handleSignIn}
        className="p-6 border flex flex-col gap-4 shadow-sm"
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.xl,
        }}
      >
        <h2
          className="font-heading text-[24px] font-semibold text-center m-0"
          style={{ color: colors.text }}
        >
          Welcome back
        </h2>

        <Input
          label="Email"
          type="email"
          value={email}
          onChangeText={setEmail}
          placeholder={DEMO_EMAIL}
        />
        <Input
          label="Password"
          type="password"
          value={password}
          onChangeText={setPassword}
          placeholder="••••••••"
        />

        {error ? (
          <p className="text-[13.5px] font-semibold text-center m-0" style={{ color: colors.error }}>
            {error}
          </p>
        ) : null}

        <Button type="submit" title="Sign in" loading={busy} />
        <Button
          type="button"
          variant="outline"
          title="Try Demo (Aurora)"
          onClick={signInDemo}
        />

        <div className="flex justify-center items-center gap-1 mt-1 text-[14px]">
          <span style={{ color: colors.textMuted }}>New here?</span>
          <button
            type="button"
            onClick={onSwitch}
            className="font-bold cursor-pointer bg-transparent border-0 p-0"
            style={{ color: colors.primaryDeep }}
          >
            Create your account
          </button>
        </div>
      </form>
    </div>
  );
}

function SignUpView({ onSwitch }: { onSwitch: () => void }) {
  const { colors, radius } = useTheme();
  const { signUp } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await signUp(name, email, password);
    setBusy(false);
    if (res.error) setError(res.error);
  };

  return (
    <div
      className="min-h-full flex flex-col justify-center p-6 gap-6"
      style={{
        background: `linear-gradient(180deg, ${colors.secondarySoft} 0%, ${colors.background} 60%)`,
      }}
    >
      <div className="flex flex-col items-center gap-1.5 text-center">
        <h1
          className="font-heading text-[28px] font-bold m-0"
          style={{ color: colors.secondary }}
        >
          Create your HER.
        </h1>
        <p className="text-[14px] m-0" style={{ color: colors.textMuted }}>
          Everything here is private and only yours.
        </p>
      </div>

      <form
        onSubmit={handleSignUp}
        className="p-6 border flex flex-col gap-4 shadow-sm"
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.xl,
        }}
      >
        <Input
          label="Your name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Aurora"
        />
        <Input
          label="Email"
          type="email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
        />
        <Input
          label="Password"
          type="password"
          value={password}
          onChangeText={setPassword}
          placeholder="At least 6 characters"
          hint="Use something you do not use anywhere else."
        />

        {error ? (
          <p className="text-[13.5px] font-semibold text-center m-0" style={{ color: colors.error }}>
            {error}
          </p>
        ) : null}

        <Button type="submit" title="Create account" loading={busy} />

        <div className="flex justify-center items-center gap-1 mt-1 text-[14px]">
          <span style={{ color: colors.textMuted }}>Already have an account?</span>
          <button
            type="button"
            onClick={onSwitch}
            className="font-bold cursor-pointer bg-transparent border-0 p-0"
            style={{ color: colors.primaryDeep }}
          >
            Sign in
          </button>
        </div>
      </form>
    </div>
  );
}
