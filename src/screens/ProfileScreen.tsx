import React, { useState } from 'react';
import { useTheme, type ThemeMode } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { Card, SectionTitle, Badge } from '@/components/ui/primitives';
import { Button, Input, SettingRow } from '@/components/ui/Controls';

export function ProfileScreen() {
  const { colors, radius, mode, setMode } = useTheme();
  const {
    profile,
    userData,
    updateProfile,
    updateUserData,
    signOut,
    resetDemoData,
    deleteAccount,
  } = useAuth();
  const [nameInput, setNameInput] = useState(profile?.display_name ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!profile || !userData) return null;

  const initial = (profile.display_name || 'H').charAt(0).toUpperCase();

  return (
    <div className="flex flex-col gap-3 p-4 pb-6">
      <div className="flex flex-col gap-1 mt-1">
        <h1 className="font-heading text-[28px] font-semibold m-0" style={{ color: colors.text }}>
          Profile
        </h1>
        <p className="text-[14px] m-0" style={{ color: colors.textMuted }}>
          Your personal space & preferences
        </p>
      </div>

      <Card className="flex items-center gap-4">
        <div
          className="w-16 h-16 rounded-full flex items-center justify-center text-white font-heading text-[26px] font-bold shrink-0"
          style={{ backgroundColor: profile.avatar_color }}
        >
          {initial}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-heading text-[20px] font-semibold m-0 truncate" style={{ color: colors.text }}>
            {profile.display_name}
          </p>
          <p className="text-[13px] m-0 truncate" style={{ color: colors.textMuted }}>
            {profile.email}
          </p>
          <div className="mt-1.5">
            <Badge text={profile.timezone} tone="neutral" />
          </div>
        </div>
      </Card>

      <Card className="flex flex-col gap-2.5">
        <SectionTitle>Display name</SectionTitle>
        <div className="flex gap-2 items-center">
          <Input value={nameInput} onChangeText={setNameInput} className="flex-1" />
          <Button
            small
            title="Save"
            onClick={() => updateProfile({ display_name: nameInput.trim() || 'Beautiful' })}
          />
        </div>
      </Card>

      <Card className="flex flex-col gap-2.5">
        <SectionTitle>Appearance</SectionTitle>
        <div className="grid grid-cols-3 gap-2">
          {(['light', 'dark', 'auto'] as ThemeMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                updateProfile({ theme: m });
              }}
              className="py-2.5 text-[13.5px] font-semibold capitalize cursor-pointer border"
              style={{
                backgroundColor: mode === m ? colors.primary : colors.surfaceAlt,
                color: mode === m ? '#FFF' : colors.textSecondary,
                borderColor: colors.border,
                borderRadius: radius.md,
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </Card>

      <div className="flex flex-col gap-2">
        <SettingRow
          title="Cycle tracking"
          subtitle="Show cycle insights on Home, Calendar, and Wellness"
          value={profile.cycle_enabled}
          onToggle={(v) => updateProfile({ cycle_enabled: v })}
        />
        <SettingRow
          title="Health data privacy"
          subtitle="Stored locally in your browser; never shared automatically"
          value={userData.consents.health_tracking}
          onToggle={(v) =>
            updateUserData((prev) => ({
              ...prev,
              consents: { ...prev.consents, health_tracking: v },
            }))
          }
        />
        <SettingRow
          title="Notifications consent"
          subtitle="Gentle reminders for water, meds, and skincare"
          value={userData.consents.notifications}
          onToggle={(v) =>
            updateUserData((prev) => ({
              ...prev,
              consents: { ...prev.consents, notifications: v },
            }))
          }
        />
        <SettingRow
          title="Replay onboarding"
          subtitle="Walk through initial setup preferences again"
          onClick={() => updateProfile({ onboarded: false })}
          right={<Badge text="Setup" tone="primary" />}
        />
        <SettingRow
          title="Restore sample data"
          subtitle="Reset wellness logs to fresh demo examples"
          onClick={resetDemoData}
          right={<Badge text="Reset" tone="info" />}
        />
      </div>

      <div className="flex flex-col gap-2 mt-2">
        <Button variant="outline" title="Sign out" onClick={signOut} />
        {!confirmDelete ? (
          <Button
            variant="ghost"
            title="Delete account"
            onClick={() => setConfirmDelete(true)}
          />
        ) : (
          <Card className="flex flex-col gap-2.5">
            <p className="text-[13.5px] font-semibold m-0" style={{ color: colors.error }}>
              Delete your account and all local data? This cannot be undone.
            </p>
            <div className="flex gap-2">
              <Button
                small
                variant="ghost"
                title="Cancel"
                onClick={() => setConfirmDelete(false)}
                className="flex-1"
              />
              <Button
                small
                variant="danger"
                title="Confirm delete"
                onClick={deleteAccount}
                className="flex-1"
              />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
