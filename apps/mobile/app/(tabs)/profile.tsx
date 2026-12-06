import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Share } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Download } from 'lucide-react-native';
import { useTheme, type ThemeMode } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import {
  exportMyDataBundle,
  listMyConsents,
  listOwnerPartnerLinks,
  setMyConsent,
  syncPartnerSharingConsent,
} from '@/lib/services';
import { verifyJournalExportAccess } from '@/lib/security/biometrics';
import type { ConsentRow, PartnerLinkRow, Units } from '@/lib/database.types';
import { Screen, Card, SectionTitle, Badge, Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SettingRow } from '@/components/ui/SettingRow';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

const AVATAR_COLORS = ['#E8A0B4', '#B39AE0', '#9BC4B8', '#E5B366', '#C65E82', '#8FA8D9'];

export default function ProfileScreen() {
  const { colors, radius: r, mode, setMode } = useTheme();
  const router = useRouter();
  const { profile, user, updateProfile, signOut, deleteAccount } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();

  const [nameInput, setNameInput] = useState(profile?.display_name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [ownerLinks, setOwnerLinks] = useState<PartnerLinkRow[]>([]);
  const [loadingConsents, setLoadingConsents] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [includeJournalExport, setIncludeJournalExport] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (profile?.display_name) {
      setNameInput(profile.display_name);
    }
  }, [profile?.display_name]);

  const setActionError = useCallback((message: string, retry?: () => Promise<void>) => {
    retryActionRef.current = retry ?? null;
    setHasRetryAction(Boolean(retry));
    setError(message);
  }, []);

  const clearError = useCallback(() => {
    retryActionRef.current = null;
    setHasRetryAction(false);
    setError(null);
  }, []);

  const loadConsents = useCallback(async () => {
    setLoadingConsents(true);
    clearError();
    const [consentsRes, linksRes] = await Promise.all([
      listMyConsents(),
      listOwnerPartnerLinks(),
    ]);
    setLoadingConsents(false);
    const firstErr = consentsRes.error || linksRes.error;
    if (firstErr) {
      setActionError(firstErr);
      return;
    }
    setConsents(consentsRes.data ?? []);
    setOwnerLinks(linksRes.data ?? []);
  }, [clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      loadConsents();
    }, [loadConsents])
  );

  if (!profile) {
    return (
      <Screen>
        <Loading message="Loading profile…" />
      </Screen>
    );
  }

  const initial = (profile.display_name || 'H').charAt(0).toUpperCase();
  const consentGranted = (kind: string) =>
    consents.find((c) => c.kind === kind)?.granted ?? false;
  const activeOrPendingLinks = ownerLinks.filter(
    (l) => l.status === 'active' || l.status === 'pending'
  );
  const partnerShareGranted =
    activeOrPendingLinks.length > 0
      ? consentGranted('partner_share') && activeOrPendingLinks.some((l) => l.share_love_content)
      : consentGranted('partner_share');

  const handleSaveName = async () => {
    clearError();
    if (!isConnected) {
      await refreshNetwork().catch(() => {});
      setActionError(OFFLINE_WRITE_ERROR, handleSaveName);
      return;
    }
    setSavingName(true);
    const res = await updateProfile({ display_name: nameInput.trim() || 'Beautiful' });
    setSavingName(false);
    if (res.error) setActionError(res.error, handleSaveName);
  };

  const handleThemeChange = async (nextMode: ThemeMode) => {
    clearError();
    if (!isConnected) {
      await refreshNetwork().catch(() => {});
      setActionError(OFFLINE_WRITE_ERROR, () => handleThemeChange(nextMode));
      return;
    }
    const prevMode = mode;
    setMode(nextMode);
    const res = await updateProfile({ theme: nextMode });
    if (res.error) {
      setMode(prevMode);
      setActionError(res.error);
    }
  };

  const handleUnitsChange = async (nextUnits: Units) => {
    clearError();
    if (!isConnected) {
      await refreshNetwork().catch(() => {});
      setActionError(OFFLINE_WRITE_ERROR, () => handleUnitsChange(nextUnits));
      return;
    }
    const res = await updateProfile({ units: nextUnits });
    if (res.error) setActionError(res.error);
  };

  const handleAvatarColorChange = async (color: string) => {
    clearError();
    if (!isConnected) {
      await refreshNetwork().catch(() => {});
      setActionError(OFFLINE_WRITE_ERROR, () => handleAvatarColorChange(color));
      return;
    }
    const res = await updateProfile({ avatar_color: color });
    if (res.error) setActionError(res.error);
  };

  const handleToggleConsent = async (kind: string, granted: boolean) => {
    await inFlight.run(`consent:${kind}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleConsent(kind, granted));
        return;
      }

      if (kind === 'partner_share') {
        const res = await syncPartnerSharingConsent(granted);
        if (res.error || !res.data) {
          setActionError(
            res.error ?? 'Unable to update partner sharing consent.',
            () => handleToggleConsent(kind, granted)
          );
          return;
        }
        const { consent: updatedConsent, updatedLinks } = res.data;
        setConsents((prev) => {
          const idx = prev.findIndex((c) => c.kind === 'partner_share');
          if (idx >= 0) return prev.map((c) => (c.kind === 'partner_share' ? updatedConsent : c));
          return [...prev, updatedConsent];
        });
        if (updatedLinks.length > 0) {
          const byId = new Map(updatedLinks.map((l) => [l.id, l]));
          setOwnerLinks((prev) => prev.map((l) => byId.get(l.id) ?? l));
        }
        return;
      }

      const res = await setMyConsent(kind, granted);
      if (res.error) {
        setActionError(res.error, () => handleToggleConsent(kind, granted));
        return;
      }
      if (res.data) {
        const updated = res.data;
        setConsents((prev) => {
          const idx = prev.findIndex((c) => c.kind === kind);
          if (idx >= 0) {
            return prev.map((c) => (c.kind === kind ? updated : c));
          }
          return [...prev, updated];
        });
      }
    });
  };

  const handleExportData = async () => {
    clearError();
    setExportNotice(null);

    if (!isConnected) {
      await refreshNetwork().catch(() => {});
      setActionError(OFFLINE_WRITE_ERROR, handleExportData);
      return;
    }

    if (includeJournalExport) {
      const latestConsentsRes = await listMyConsents();
      if (latestConsentsRes.error) {
        setActionError(latestConsentsRes.error, handleExportData);
        return;
      }
      const gate = await verifyJournalExportAccess(true, latestConsentsRes.data ?? []);
      if (!gate.allowed) {
        setActionError(
          gate.error ?? 'Biometric verification is required to include journal entries.'
        );
        return;
      }
    }

    setExporting(true);
    const res = await exportMyDataBundle({ includeJournal: includeJournalExport });
    setExporting(false);

    if (res.error || !res.data) {
      setActionError(res.error ?? 'Unable to export data.');
      return;
    }

    const json = JSON.stringify(res.data, null, 2);
    await Share.share({
      title: 'HER. Personal Data Export',
      message: json,
    }).catch(() => {});

    setExportNotice(
      `Prepared JSON export (${json.length.toLocaleString()} bytes${
        includeJournalExport ? ', including private journal' : ', excluding private journal'
      }).`
    );
  };

  const handleDeleteAccount = async () => {
    clearError();
    setDeleting(true);
    const res = await deleteAccount();
    setDeleting(false);
    if (res.error) {
      setActionError(res.error);
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heading }]}>
          Profile
        </Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Your personal space & preferences
        </Text>
      </View>

      {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
      {error ? (
        <ErrorCard
          message={error}
          onRetry={() => (retryActionRef.current ? retryActionRef.current() : loadConsents())}
          retryLabel={hasRetryAction ? 'Retry action' : 'Try again'}
        />
      ) : null}

      <Card style={styles.profileCard}>
        <View style={[styles.avatar, { backgroundColor: profile.avatar_color }]}>
          <Text style={[styles.avatarText, { fontFamily: fonts.headingBold }]}>{initial}</Text>
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text
            style={[styles.name, { color: colors.text, fontFamily: fonts.heading }]}
            numberOfLines={1}>
            {profile.display_name}
          </Text>
          <Text style={[styles.sub, { color: colors.textMuted }]} numberOfLines={1}>
            {user?.email ?? 'Signed in'}
          </Text>
          <View style={styles.badgeRow}>
            <Badge text={profile.timezone} tone="neutral" />
            <Badge text={profile.units} tone="primary" />
          </View>
        </View>
      </Card>

      <Card style={{ gap: 10 }}>
        <SectionTitle>Display name & color</SectionTitle>
        <View style={styles.nameRow}>
          <View style={{ flex: 1 }}>
            <Input value={nameInput} onChangeText={setNameInput} placeholder="Your name" />
          </View>
          <Button
            small
            title="Save"
            onPress={handleSaveName}
            loading={savingName}
            disabled={!isConnected}
          />
        </View>
        <View style={styles.colorGrid}>
          {AVATAR_COLORS.map((c) => (
            <Pressable
              key={c}
              onPress={() => handleAvatarColorChange(c)}
              style={[
                styles.colorCircle,
                {
                  backgroundColor: c,
                  borderColor: profile.avatar_color === c ? colors.text : 'transparent',
                },
              ]}
            />
          ))}
        </View>
      </Card>

      <Card style={{ gap: 10 }}>
        <SectionTitle>Appearance & units</SectionTitle>
        <View style={styles.themeRow}>
          {(['light', 'dark', 'auto'] as ThemeMode[]).map((m) => (
            <Pressable
              key={m}
              onPress={() => handleThemeChange(m)}
              style={[
                styles.themeBtn,
                {
                  backgroundColor: mode === m ? colors.primary : colors.surfaceAlt,
                  borderColor: colors.border,
                  borderRadius: r.md,
                },
              ]}>
              <Text
                style={[
                  styles.themeLabel,
                  { color: mode === m ? '#FFF' : colors.textSecondary },
                ]}>
                {m}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.themeRow}>
          {(['metric', 'imperial'] as Units[]).map((u) => (
            <Pressable
              key={u}
              onPress={() => handleUnitsChange(u)}
              style={[
                styles.themeBtn,
                {
                  backgroundColor: profile.units === u ? colors.secondary : colors.surfaceAlt,
                  borderColor: colors.border,
                  borderRadius: r.md,
                },
              ]}>
              <Text
                style={[
                  styles.themeLabel,
                  { color: profile.units === u ? '#FFF' : colors.textSecondary },
                ]}>
                {u}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <SettingRow
        title="Cycle tracking"
        subtitle="Show cycle insights on Home, Calendar, and Wellness"
        value={profile.cycle_enabled}
        onToggle={async (v) => {
          clearError();
          if (!isConnected) {
            await refreshNetwork().catch(() => {});
            setActionError(OFFLINE_WRITE_ERROR);
            return;
          }
          const res = await updateProfile({ cycle_enabled: v });
          if (res.error) setActionError(res.error);
        }}
      />

      {loadingConsents ? (
        <Loading message="Syncing privacy consents…" />
      ) : (
        <Card style={{ gap: 8 }}>
          <SectionTitle>Privacy & consents</SectionTitle>
          <SettingRow
            title="Health data privacy consent"
            subtitle="Private to your account via Row Level Security"
            value={consentGranted('health_tracking')}
            disabled={inFlight.isBusy('consent:health_tracking')}
            onToggle={(v) => handleToggleConsent('health_tracking', v)}
          />
          <SettingRow
            title="Notifications consent"
            subtitle="Gentle reminders for water, meds, and skincare"
            value={consentGranted('notifications')}
            disabled={inFlight.isBusy('consent:notifications')}
            onToggle={(v) => handleToggleConsent('notifications', v)}
          />
          <SettingRow
            title="Partner Love space sharing"
            subtitle="Immediately updates partner Love space access"
            value={partnerShareGranted}
            disabled={inFlight.isBusy('consent:partner_share')}
            onToggle={(v) => handleToggleConsent('partner_share', v)}
          />
          <SettingRow
            title="Health platform sync consent"
            subtitle="Apple Health / Health Connect permission state"
            value={consentGranted('health_sync')}
            disabled={inFlight.isBusy('consent:health_sync')}
            onToggle={(v) => handleToggleConsent('health_sync', v)}
          />
          <SettingRow
            title="AI assistant proxy consent"
            subtitle="Off by default — controls optional backend AI coaching"
            value={consentGranted('ai_assistant')}
            disabled={inFlight.isBusy('consent:ai_assistant')}
            onToggle={(v) => handleToggleConsent('ai_assistant', v)}
          />
        </Card>
      )}

      <Card style={{ gap: 10 }}>
        <View style={styles.nameRow}>
          <Download size={18} color={colors.primaryDeep} />
          <SectionTitle>Export my data</SectionTitle>
        </View>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Export your HER. wellness, planner, finance, and Love entries as JSON.
        </Text>
        <SettingRow
          title="Include private journal entries"
          subtitle="Requires biometric verification when lock is active"
          value={includeJournalExport}
          onToggle={setIncludeJournalExport}
        />
        {exportNotice ? (
          <Text style={[styles.sub, { color: colors.success }]}>{exportNotice}</Text>
        ) : null}
        <Button
          variant="soft"
          title="Export JSON data"
          onPress={handleExportData}
          loading={exporting}
          disabled={!isConnected}
        />
      </Card>

      <SettingRow
        title="Replay onboarding"
        subtitle="Walk through initial setup preferences again"
        onPress={async () => {
          clearError();
          if (!isConnected) {
            await refreshNetwork().catch(() => {});
            setActionError(OFFLINE_WRITE_ERROR);
            return;
          }
          const res = await updateProfile({ onboarded: false });
          if (res.error) setActionError(res.error);
        }}
        right={<Badge text="Setup" tone="primary" />}
      />

      <SettingRow
        title="Reminders & Lock-Screen Privacy"
        subtitle="Medications, hydration quiet hours, cycle, skincare, sleep & fitness"
        onPress={() => router.push('/(tabs)/wellness/reminders')}
        right={<Badge text="Configure" tone="primary" />}
      />

      <SettingRow
        title="Private Journal Biometric Lock"
        subtitle="Protect personal reflections with Face ID, Fingerprint, or Passcode"
        onPress={() => router.push('/(tabs)/wellness/journal')}
        right={<Badge text="Biometrics" tone="info" />}
      />

      <View style={styles.actions}>
        <Button variant="outline" title="Sign out" onPress={signOut} />

        {!confirmDelete ? (
          <Button
            variant="ghost"
            title="Delete account"
            onPress={() => setConfirmDelete(true)}
          />
        ) : (
          <Card style={{ gap: 12 }}>
            <Text style={[styles.deleteWarn, { color: colors.error }]}>
              Permanently delete your account and all health, journal, finance, and relationship
              data? This cannot be undone.
            </Text>
            <View style={styles.confirmRow}>
              <Button
                small
                variant="ghost"
                title="Cancel"
                onPress={() => setConfirmDelete(false)}
                style={{ flex: 1 }}
              />
              <Button
                small
                variant="danger"
                title="Confirm delete"
                loading={deleting}
                onPress={handleDeleteAccount}
                disabled={!isConnected}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4, marginTop: 4 },
  title: { fontSize: 28 },
  sub: { fontFamily: fonts.body, fontSize: 13.5 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#FFF', fontSize: 24 },
  name: { fontSize: 20 },
  badgeRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  colorCircle: { width: 34, height: 34, borderRadius: 17, borderWidth: 2.5 },
  themeRow: { flexDirection: 'row', gap: 8 },
  themeBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderWidth: 1 },
  themeLabel: { fontFamily: fonts.bodySemi, fontSize: 13.5, textTransform: 'capitalize' },
  actions: { gap: 10, marginTop: 6 },
  deleteWarn: { fontFamily: fonts.bodySemi, fontSize: 13.5, lineHeight: 20 },
  confirmRow: { flexDirection: 'row', gap: 10 },
});
