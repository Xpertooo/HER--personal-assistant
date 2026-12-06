import React, { useState } from 'react';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { Button, Input, SettingRow } from '@/components/ui/Controls';
import { deviceTimezone } from '@/lib/utils';

const AVATAR_COLORS = ['#E8A0B4', '#B39AE0', '#9BC4B8', '#E5B366', '#C65E82', '#8FA8D9'];

export function OnboardingScreen() {
  const { colors } = useTheme();
  const { profile, updateProfile, updateUserData } = useAuth();

  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile?.display_name || '');
  const [avatarColor, setAvatarColor] = useState(profile?.avatar_color || AVATAR_COLORS[0]);
  const [cycleEnabled, setCycleEnabled] = useState(true);
  const [notifAccepted, setNotifAccepted] = useState(false);
  const [healthConsent, setHealthConsent] = useState(false);
  const [partnerEmail, setPartnerEmail] = useState('');
  const [partnerConsent, setPartnerConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const askNotifications = async () => {
    if (typeof Notification !== 'undefined' && Notification.requestPermission) {
      try {
        const perm = await Notification.requestPermission();
        setNotifAccepted(perm === 'granted');
        return;
      } catch {
        // fallback to toggle
      }
    }
    setNotifAccepted(true);
  };

  const finish = () => {
    setError(null);
    if (!healthConsent) {
      setError(
        'HER. needs your consent to store health entries (cycle, mood, sleep). Nothing is shared without your permission.'
      );
      return;
    }

    updateUserData((prev) => ({
      ...prev,
      consents: {
        health_tracking: healthConsent,
        notifications: notifAccepted,
        partner_share: partnerConsent && partnerEmail.trim().length > 3,
      },
    }));

    updateProfile({
      display_name: name.trim() || 'Beautiful',
      avatar_color: avatarColor,
      cycle_enabled: cycleEnabled,
      partner_email: partnerConsent && partnerEmail.trim() ? partnerEmail.trim().toLowerCase() : null,
      timezone: deviceTimezone(),
      onboarded: true,
    });
  };

  return (
    <div
      className="min-h-full flex flex-col justify-center p-6 gap-5"
      style={{
        background: `linear-gradient(180deg, ${colors.primarySoft} 0%, ${colors.background} 65%)`,
      }}
    >
      <div className="flex justify-center gap-2 mb-2">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="w-2 h-2 rounded-full transition-colors"
            style={{ backgroundColor: i === step ? colors.primary : colors.borderStrong }}
          />
        ))}
      </div>

      {step === 0 && (
        <div className="flex flex-col gap-4">
          <h1 className="font-heading text-[26px] leading-[34px] font-semibold m-0" style={{ color: colors.text }}>
            Hi, lovely. What shall we call you?
          </h1>
          <Input label="Your name" value={name} onChangeText={setName} placeholder="e.g. Aurora" />
          <label className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
            Pick your color
          </label>
          <div className="flex flex-wrap gap-3">
            {AVATAR_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setAvatarColor(c)}
                className="w-11 h-11 rounded-full cursor-pointer transition-transform active:scale-95"
                style={{
                  backgroundColor: c,
                  border: `3px solid ${avatarColor === c ? colors.text : 'transparent'}`,
                }}
              />
            ))}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-4">
          <h1 className="font-heading text-[26px] leading-[34px] font-semibold m-0" style={{ color: colors.text }}>
            Track your cycle?
          </h1>
          <p className="text-[15px] leading-[23px] m-0" style={{ color: colors.textSecondary }}>
            HER. can log periods, estimate your next cycle and note symptoms. Everything stays private to
            your account, and predictions are always labelled as estimates.
          </p>
          <SettingRow
            title="Enable cycle tracking"
            subtitle="You can change this anytime in Profile."
            value={cycleEnabled}
            onToggle={setCycleEnabled}
          />
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-4">
          <h1 className="font-heading text-[26px] leading-[34px] font-semibold m-0" style={{ color: colors.text }}>
            Gentle reminders
          </h1>
          <p className="text-[15px] leading-[23px] m-0" style={{ color: colors.textSecondary }}>
            HER. can remind you about water, medications, skincare and more. Notifications stay gentle
            and respectful of your quiet hours.
          </p>
          <SettingRow
            title="Notification permission"
            subtitle={notifAccepted ? 'Granted — thank you' : 'Tap to allow reminders'}
            value={notifAccepted}
            onToggle={(v) => (v ? askNotifications() : setNotifAccepted(false))}
          />
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-4">
          <h1 className="font-heading text-[26px] leading-[34px] font-semibold m-0" style={{ color: colors.text }}>
            A little love from you
          </h1>
          <p className="text-[15px] leading-[23px] m-0" style={{ color: colors.textSecondary }}>
            Optionally invite your partner. He will be able to send love notes, Open-When letters and
            memories — never your health data, diary or finances.
          </p>
          <SettingRow
            title="Invite my partner"
            value={partnerConsent}
            onToggle={setPartnerConsent}
          />
          {partnerConsent && (
            <Input
              label="Partner's email"
              type="email"
              value={partnerEmail}
              onChangeText={setPartnerEmail}
              placeholder="him@example.com"
              hint="He can send notes & letters in your Love space."
            />
          )}
          <SettingRow
            title="Health data consent"
            subtitle="Required. HER. stores your entries privately and never shares them."
            value={healthConsent}
            onToggle={setHealthConsent}
          />
        </div>
      )}

      {error ? (
        <p className="text-[13.5px] font-semibold text-center m-0" style={{ color: colors.error }}>
          {error}
        </p>
      ) : null}

      <div className="flex gap-3 mt-2">
        {step > 0 && (
          <Button
            title="Back"
            variant="ghost"
            onClick={() => setStep(step - 1)}
            className="flex-1"
          />
        )}
        {step < 3 ? (
          <Button
            title="Continue"
            onClick={() => setStep(step + 1)}
            className="flex-[2]"
            disabled={step === 0 && !name.trim()}
          />
        ) : (
          <Button title="Begin" onClick={finish} className="flex-[2]" />
        )}
      </div>
    </div>
  );
}
