import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  type AppStateStatus,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Fingerprint, Lock, Pencil, ShieldAlert, Trash2 } from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { todayStr } from '@/lib/dates';
import type { JournalEntryRow } from '@/lib/database.types';
import {
  createJournalEntry,
  deleteJournalEntry,
  listJournalEntries,
  listMyConsents,
  setMyConsent,
  updateJournalEntry,
} from '@/lib/services';
import {
  authenticatePrivateJournal,
  getBiometricStatus,
  resolveJournalLockEnabled,
  type BiometricStatus,
} from '@/lib/security/biometrics';
import {
  disableJournalScreenProtection,
  enableJournalScreenProtection,
} from '@/lib/security/screenPrivacy';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ModuleHeader } from '@/components/ui/ModuleHeader';
import { SettingRow } from '@/components/ui/SettingRow';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

export default function PrivateJournalScreen() {
  const { colors } = useTheme();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();

  const [loading, setLoading] = useState(true);
  const [biometricStatus, setBiometricStatus] = useState<BiometricStatus | null>(null);
  const [lockEnabled, setLockEnabled] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  const [entries, setEntries] = useState<JournalEntryRow[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer / edit modal
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<JournalEntryRow | null>(null);
  const [moodFilter, setMoodFilter] = useState<string>('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [moodTag, setMoodTag] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  const lockAndScrub = useCallback(() => {
    setUnlocked(false);
    setEntries([]);
    setComposerOpen(false);
    setEditingEntry(null);
    setMoodFilter('all');
    setTitle('');
    setBody('');
    setMoodTag('');
  }, []);

  const loadEntries = useCallback(async () => {
    setEntriesLoading(true);
    const res = await listJournalEntries();
    setEntriesLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setEntries(res.data ?? []);
  }, []);

  const initialize = useCallback(async () => {
    setError(null);
    setLoading(true);
    const [bio, consentsRes] = await Promise.all([getBiometricStatus(), listMyConsents()]);
    setBiometricStatus(bio);
    setLoading(false);

    if (consentsRes.error) {
      setError(consentsRes.error);
      return;
    }

    const shouldLock = resolveJournalLockEnabled(consentsRes.data ?? [], bio);
    setLockEnabled(shouldLock);

    if (!shouldLock) {
      setUnlocked(true);
      await loadEntries();
    } else {
      lockAndScrub();
    }
  }, [loadEntries, lockAndScrub]);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  // Auto-lock and scrub decrypted entries from memory whenever app leaves active state (prevents OS switcher snapshot leaks)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const isNowActive = nextState === 'active';
      setAppActive(isNowActive);
      if (lockEnabled && !isNowActive) {
        lockAndScrub();
      }
    });
    return () => {
      sub.remove();
    };
  }, [lockEnabled, lockAndScrub]);

  // Auto-lock, scrub entries/drafts, and toggle Android FLAG_SECURE / iOS app-switcher blur on focus
  useFocusEffect(
    useCallback(() => {
      if (lockEnabled) {
        void enableJournalScreenProtection();
      } else {
        void disableJournalScreenProtection();
      }
      return () => {
        void disableJournalScreenProtection();
        if (lockEnabled) {
          lockAndScrub();
        }
      };
    }, [lockEnabled, lockAndScrub])
  );

  const handleUnlock = async () => {
    setAuthMessage(null);
    setAuthLoading(true);
    const outcome = await authenticatePrivateJournal('Unlock your private HER. journal');
    setAuthLoading(false);

    if (outcome.success) {
      setUnlocked(true);
      await loadEntries();
    } else {
      lockAndScrub();
      if (outcome.message) {
        setAuthMessage(outcome.message);
      }
    }
  };

  const handleToggleBiometricLock = async (next: boolean) => {
    setError(null);
    setAuthMessage(null);

    if (next) {
      if (!biometricStatus?.supportedOnPlatform) {
        setAuthMessage('Biometric protection requires an iOS or Android device.');
        return;
      }
      if (!biometricStatus.hasHardware && !biometricStatus.isEnrolled) {
        setAuthMessage('Set up Face ID, Fingerprint, or a device passcode in OS settings first.');
        return;
      }
    } else if (lockEnabled) {
      if (!biometricStatus?.supportedOnPlatform) {
        setAuthMessage(
          'Biometric lock can only be disabled after verifying identity on your iOS or Android device.'
        );
        return;
      }
      const check = await authenticatePrivateJournal('Confirm identity to turn off journal lock');
      if (!check.success) {
        lockAndScrub();
        setAuthMessage(check.message ?? 'Identity verification required to disable lock.');
        return;
      }
    }

    const res = await setMyConsent('biometric_lock', next);
    if (res.error) {
      setError(res.error);
      return;
    }

    setLockEnabled(next);
    if (!next) {
      setUnlocked(true);
      await loadEntries();
    } else {
      lockAndScrub();
    }
  };

  const openCreateModal = () => {
    setEditingEntry(null);
    setTitle('');
    setMoodTag('');
    setBody('');
    setComposerOpen(true);
  };

  const openEditModal = (entry: JournalEntryRow) => {
    setEditingEntry(entry);
    setTitle(entry.title ?? '');
    setMoodTag(entry.mood_tag ?? '');
    setBody(entry.body);
    setComposerOpen(true);
  };

  const handleSaveEntry = async () => {
    setError(null);
    if (lockEnabled && (!unlocked || !appActive)) {
      setAuthMessage('Unlock your journal before saving a private entry.');
      return;
    }
    if (!body.trim()) {
      setError('Write a few thoughts before saving.');
      return;
    }
    setSavingEntry(true);
    const res = editingEntry
      ? await updateJournalEntry(editingEntry.id, {
          title: title.trim() || null,
          body: body.trim(),
          mood_tag: moodTag.trim() || null,
        })
      : await createJournalEntry({
          date: todayStr(),
          title: title.trim() || null,
          body: body.trim(),
          mood_tag: moodTag.trim() || null,
        });
    setSavingEntry(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (res.data) {
      const saved = res.data;
      setEntries((prev) =>
        editingEntry
          ? prev.map((e) => (e.id === saved.id ? saved : e))
          : [saved, ...prev]
      );
      setComposerOpen(false);
      setEditingEntry(null);
      setTitle('');
      setBody('');
      setMoodTag('');
    }
  };

  const handleDeleteEntry = (entry: JournalEntryRow) => {
    if (lockEnabled && (!unlocked || !appActive)) {
      setAuthMessage('Unlock your journal before modifying private entries.');
      return;
    }
    Alert.alert('Delete private entry?', 'This reflection will be permanently removed.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const res = await deleteJournalEntry(entry.id);
          if (res.error) {
            setError(res.error);
            return;
          }
          setEntries((prev) => prev.filter((e) => e.id !== entry.id));
        },
      },
    ]);
  };

  const moodTags = useMemo(() => {
    const tags = new Set<string>();
    for (const e of entries) {
      if (e.mood_tag?.trim()) tags.add(e.mood_tag.trim());
    }
    return ['all', ...Array.from(tags)];
  }, [entries]);

  const visibleEntries = useMemo(
    () =>
      moodFilter === 'all'
        ? entries
        : entries.filter((e) => (e.mood_tag?.trim() ?? '') === moodFilter),
    [entries, moodFilter]
  );

  const showLockedView = lockEnabled && (!unlocked || !appActive);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ModuleHeader title="Private Journal" subtitle="Protected thoughts & biometric lock" />
      <Screen style={{ paddingTop: 14 }}>
        {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
        {error ? <ErrorCard message={error} onRetry={initialize} /> : null}

        {loading ? (
          <Loading message="Checking device security…" />
        ) : (
          <>
            <SettingRow
              title="Biometric journal lock"
              subtitle={
                biometricStatus
                  ? `${biometricStatus.label}${
                      biometricStatus.supportedOnPlatform && !biometricStatus.isEnrolled
                        ? ' · Fallback to device passcode'
                        : ''
                    }`
                  : 'Device authentication'
              }
              value={lockEnabled}
              onToggle={handleToggleBiometricLock}
            />

            {authMessage ? (
              <Card style={{ backgroundColor: colors.warningSoft, borderColor: colors.warning }}>
                <View style={styles.rowGap}>
                  <ShieldAlert size={17} color={colors.warning} />
                  <Text style={[styles.helperText, { color: colors.text, flex: 1 }]}>
                    {authMessage}
                  </Text>
                </View>
              </Card>
            ) : null}

            {showLockedView ? (
              <Card style={styles.lockCard}>
                <View style={[styles.lockCircle, { backgroundColor: colors.primarySoft }]}>
                  <Lock size={28} color={colors.primaryDeep} />
                </View>
                <Text style={[styles.lockTitle, { color: colors.text, fontFamily: fonts.heading }]}>
                  Your journal is locked
                </Text>
                <Text style={[styles.helperText, { color: colors.textMuted, textAlign: 'center' }]}>
                  {biometricStatus?.supportedOnPlatform
                    ? `Authenticate with ${biometricStatus.label} to read or write private entries. Auto-locks and clears entries when you leave this screen or background HER.`
                    : 'This journal is protected by biometric lock. Open HER. on your iOS or Android device to unlock.'}
                </Text>
                {biometricStatus?.supportedOnPlatform ? (
                  <Button
                    title={`Unlock with ${biometricStatus.label}`}
                    onPress={handleUnlock}
                    loading={authLoading}
                  />
                ) : null}
              </Card>
            ) : (
              <>
                <View style={styles.headerRow}>
                  <View style={styles.rowGap}>
                    <Fingerprint size={18} color={colors.success} />
                    <SectionTitle>Entries ({entries.length})</SectionTitle>
                  </View>
                  <View style={styles.rowGap}>
                    {lockEnabled ? (
                      <Button small variant="outline" title="Lock" onPress={lockAndScrub} />
                    ) : null}
                    <Button small title="New entry" onPress={openCreateModal} />
                  </View>
                </View>

                {moodTags.length > 1 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterRow}>
                    {moodTags.map((tag) => {
                      const active = moodFilter === tag;
                      return (
                        <Pressable
                          key={tag}
                          onPress={() => setMoodFilter(tag)}
                          style={[
                            styles.filterChip,
                            {
                              backgroundColor: active ? colors.primary : colors.surface,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}>
                          <Text
                            style={[
                              styles.filterTxt,
                              { color: active ? '#FFF' : colors.textSecondary },
                            ]}>
                            {tag}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : null}

                {entriesLoading ? (
                  <Loading message="Loading private entries…" />
                ) : visibleEntries.length === 0 ? (
                  <EmptyState
                    emoji="🗝️"
                    title="Your private space awaits"
                    subtitle="Entries stay private to your account via Supabase Row Level Security and biometric device lock."
                  />
                ) : (
                  visibleEntries.map((entry) => (
                    <Card key={entry.id} style={{ gap: 6 }}>
                      <View style={styles.entryTop}>
                        <Text style={[styles.entryTitle, { color: colors.text }]}>
                          {entry.title || 'Journal reflection'}
                        </Text>
                        <Badge text={entry.date} tone="neutral" />
                        <Pressable onPress={() => openEditModal(entry)} style={{ padding: 4 }}>
                          <Pencil size={15} color={colors.textSecondary} />
                        </Pressable>
                        <Pressable onPress={() => handleDeleteEntry(entry)} style={{ padding: 4 }}>
                          <Trash2 size={15} color={colors.error} />
                        </Pressable>
                      </View>
                      {entry.mood_tag ? (
                        <Badge text={entry.mood_tag} tone="primary" />
                      ) : null}
                      <Text style={[styles.entryBody, { color: colors.textSecondary }]}>
                        {entry.body}
                      </Text>
                    </Card>
                  ))
                )}
              </>
            )}
          </>
        )}
      </Screen>

      <ModalSheet
        visible={composerOpen && !showLockedView}
        onClose={() => {
          setComposerOpen(false);
          setEditingEntry(null);
        }}
        title={editingEntry ? 'Edit private entry' : 'New private entry'}>
        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          <Input
            label="Title (optional)"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Evening check-in"
          />
          <Input
            label="Mood tag (optional)"
            value={moodTag}
            onChangeText={setMoodTag}
            placeholder="e.g. calm, reflective, grateful"
          />
          <Input
            label="Private note"
            value={body}
            onChangeText={setBody}
            placeholder="Write freely…"
            multiline
          />
          <Button
            title={editingEntry ? 'Save changes' : 'Save entry'}
            onPress={handleSaveEntry}
            loading={savingEntry}
            disabled={!isConnected}
          />
        </ScrollView>
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  helperText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  lockCard: { alignItems: 'center', gap: 14, paddingVertical: 28 },
  lockCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockTitle: { fontSize: 22 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  entryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  entryTitle: { fontFamily: fonts.bodyBold, fontSize: 15.5, flex: 1 },
  entryBody: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  modalBody: { paddingHorizontal: 20, paddingBottom: 28, gap: 12 },
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  filterTxt: { fontFamily: fonts.bodySemi, fontSize: 12, textTransform: 'capitalize' },
});
