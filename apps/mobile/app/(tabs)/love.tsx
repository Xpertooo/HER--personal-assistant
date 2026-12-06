import React, { useState, useCallback, useRef } from 'react';
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Heart,
  Mail,
  MailOpen,
  Sparkles,
  CalendarHeart,
  ShieldCheck,
  Trash2,
  Check,
  Pencil,
} from 'lucide-react-native';
import { differenceInCalendarDays } from 'date-fns';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useInFlightLock } from '@/hooks/useInFlightLock';
import { OFFLINE_WRITE_ERROR } from '@/lib/actionGuard';
import { fromDateStr, todayStr, prettyDate } from '@/lib/utils';
import { isValidIsoDate } from '@/lib/wellness';
import {
  addOwnerLoveMessage,
  addOwnerLoveMoment,
  addOwnerOpenWhenLetter,
  deleteOwnerLoveMessage,
  deleteOwnerLoveMoment,
  deleteOwnerOpenWhenLetter,
  getMyActivePartnerLink,
  getOwnerRelationshipInfo,
  invitePartnerWithConsent,
  listOwnerPartnerLinks,
  listPendingInvitesForMe,
  loadLoveSpace,
  markLetterOpened,
  markLoveMessageRead,
  partnerSubmitContent,
  respondToPartnerInvite,
  revokePartnerLink,
  sendOwnerHug,
  setPartnerSharingEnabled,
  unlinkSelfFromPartner,
  upsertRelationshipInfo,
  type LoveSpaceBundle,
} from '@/lib/services';
import type {
  ActivePartnerLinkSummary,
  OpenWhenLetterRow,
  PartnerLinkRow,
  PendingPartnerInvite,
} from '@/lib/database.types';
import { Screen, Card, SectionTitle, Badge, EmptyState, Loading } from '@/components/ui/primitives';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SettingRow } from '@/components/ui/SettingRow';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { ErrorCard, OfflineBanner } from '@/components/ui/StateViews';

export default function LoveScreen() {
  const { colors, radius: r } = useTheme();
  const { user } = useAuth();
  const { isConnected, refresh: refreshNetwork } = useNetworkStatus();
  const inFlight = useInFlightLock();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasRetryAction, setHasRetryAction] = useState(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);

  const [ownerLinks, setOwnerLinks] = useState<PartnerLinkRow[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingPartnerInvite[]>([]);
  const [activePartnerLink, setActivePartnerLink] = useState<ActivePartnerLinkSummary | null>(null);
  const [viewMode, setViewMode] = useState<'mine' | 'partner'>('mine');
  const [loveData, setLoveData] = useState<LoveSpaceBundle | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteConsent, setInviteConsent] = useState(false);
  const [acceptConsent, setAcceptConsent] = useState<Record<string, boolean>>({});
  const [busyAction, setBusyAction] = useState(false);

  const [selectedLetter, setSelectedLetter] = useState<OpenWhenLetterRow | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteForm, setNoteForm] = useState({ title: '', body: '' });
  const [letterOpen, setLetterOpen] = useState(false);
  const [letterForm, setLetterForm] = useState({ triggerLabel: '', body: '' });
  const [momentOpen, setMomentOpen] = useState(false);
  const [momentForm, setMomentForm] = useState({ title: '', description: '', date: todayStr() });
  const [relOpen, setRelOpen] = useState(false);
  const [relForm, setRelForm] = useState({
    anniversaryDate: '',
    nextMeetingDate: '',
    comfortMessage: '',
    comfortName: '',
    comfortPhone: '',
  });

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

  const loadAll = useCallback(async () => {
    setLoading(true);
    clearError();
    const [linksRes, invitesRes, partnerRes] = await Promise.all([
      listOwnerPartnerLinks(),
      listPendingInvitesForMe(),
      getMyActivePartnerLink(),
    ]);

    const firstErr = linksRes.error || invitesRes.error || partnerRes.error;
    if (firstErr) {
      setActionError(firstErr);
      setLoading(false);
      return;
    }

    const activePartner = partnerRes.data ?? null;
    setOwnerLinks(linksRes.data ?? []);
    setPendingInvites(invitesRes.data ?? []);
    setActivePartnerLink(activePartner);

    const targetOwnerId =
      viewMode === 'partner' && activePartner ? activePartner.her_user_id : user?.id;

    if (viewMode === 'partner' && activePartner && !activePartner.share_love_content) {
      setLoveData(null);
      setLoading(false);
      return;
    }

    const spaceRes = await loadLoveSpace(targetOwnerId);
    if (spaceRes.error) {
      setActionError(spaceRes.error);
    } else {
      setLoveData(spaceRes.data);
    }

    // Owner-only private comfort fields — never fetched when viewing partner space
    if (!(viewMode === 'partner' && activePartner)) {
      const relRes = await getOwnerRelationshipInfo();
      if (!relRes.error && relRes.data) {
        setRelForm({
          anniversaryDate: relRes.data.anniversary_date ?? '',
          nextMeetingDate: relRes.data.next_meeting_date ?? '',
          comfortMessage: relRes.data.comfort_message ?? '',
          comfortName: relRes.data.comfort_contact_name ?? '',
          comfortPhone: relRes.data.comfort_contact_phone ?? '',
        });
      }
    }
    setLoading(false);
  }, [user?.id, viewMode, clearError, setActionError]);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  const currentOwnerLink =
    ownerLinks.find((l) => l.status === 'active' || l.status === 'pending') ?? null;
  const isViewingPartner = viewMode === 'partner' && activePartnerLink !== null;

  const handleInvitePartner = async () => {
    await inFlight.run('invite:send', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleInvitePartner);
        return;
      }
      setBusyAction(true);
      const res = await invitePartnerWithConsent(inviteEmail, inviteConsent);
      setBusyAction(false);
      if (res.error) {
        setActionError(res.error, handleInvitePartner);
        return;
      }
      setInviteEmail('');
      setInviteConsent(false);
      setInviteOpen(false);
      await loadAll();
    });
  };

  const handleRespondInvite = async (linkId: string, accept: boolean) => {
    await inFlight.run(`invite:respond:${linkId}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleRespondInvite(linkId, accept));
        return;
      }
      setBusyAction(true);
      const res = await respondToPartnerInvite(linkId, accept, !!acceptConsent[linkId]);
      setBusyAction(false);
      if (res.error) {
        setActionError(res.error, () => handleRespondInvite(linkId, accept));
        return;
      }
      if (accept) setViewMode('partner');
      await loadAll();
    });
  };

  const handleToggleShare = async (link: PartnerLinkRow, enabled: boolean) => {
    await inFlight.run('share:toggle', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleToggleShare(link, enabled));
        return;
      }
      const res = await setPartnerSharingEnabled(link.id, enabled);
      if (res.error || !res.data) {
        setActionError(
          res.error ?? 'Unable to update Love sharing state.',
          () => handleToggleShare(link, enabled)
        );
        return;
      }
      const updatedLink = res.data;
      setOwnerLinks((prev) => prev.map((l) => (l.id === updatedLink.id ? updatedLink : l)));
      await loadAll();
    });
  };

  const handleRevokeLink = async (linkId: string) => {
    await inFlight.run('share:revoke', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleRevokeLink(linkId));
        return;
      }
      const res = await revokePartnerLink(linkId);
      if (res.error) {
        setActionError(res.error, () => handleRevokeLink(linkId));
        return;
      }
      await loadAll();
    });
  };

  const handleUnlinkSelf = async () => {
    await inFlight.run('share:unlink', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleUnlinkSelf);
        return;
      }
      const res = await unlinkSelfFromPartner();
      if (res.error) {
        setActionError(res.error, handleUnlinkSelf);
        return;
      }
      setViewMode('mine');
      await loadAll();
    });
  };

  const handleSendHug = async () => {
    await inFlight.run('hug:send', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleSendHug);
        return;
      }
      const res = isViewingPartner
        ? await partnerSubmitContent('hug', { message: 'Thinking of you' })
        : await sendOwnerHug();
      if (res.error) {
        setActionError(res.error, handleSendHug);
        return;
      }
      await loadAll();
    });
  };

  const handleMarkMessageRead = async (messageId: string) => {
    await inFlight.run(`msg:read:${messageId}`, async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, () => handleMarkMessageRead(messageId));
        return;
      }
      const res = await markLoveMessageRead(messageId);
      if (res.error) {
        setActionError(res.error, () => handleMarkMessageRead(messageId));
        return;
      }
      await loadAll();
    });
  };

  const handleOpenLetter = async (letter: OpenWhenLetterRow) => {
    setSelectedLetter(letter);
    if (!isViewingPartner && !letter.opened) {
      await inFlight.run(`letter:open:${letter.id}`, async () => {
        if (!isConnected) return;
        const res = await markLetterOpened(letter.id);
        if (!res.error) {
          await loadAll();
        }
      });
    }
  };

  const handleAddNote = async () => {
    if (!noteForm.body.trim()) return;
    await inFlight.run('note:add', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleAddNote);
        return;
      }
      setBusyAction(true);
      const res = isViewingPartner
        ? await partnerSubmitContent('message', {
            title: noteForm.title.trim() || undefined,
            body: noteForm.body.trim(),
            scheduled_date: todayStr(),
          })
        : await addOwnerLoveMessage(
            noteForm.title.trim() || 'A little love note',
            noteForm.body.trim(),
            todayStr()
          );
      setBusyAction(false);
      if (res.error) {
        setActionError(res.error, handleAddNote);
        return;
      }
      setNoteForm({ title: '', body: '' });
      setNoteOpen(false);
      await loadAll();
    });
  };

  const handleAddMoment = async () => {
    if (!momentForm.title.trim()) return;
    await inFlight.run('moment:add', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleAddMoment);
        return;
      }
      setBusyAction(true);
      const res = isViewingPartner
        ? await partnerSubmitContent('moment', {
            title: momentForm.title.trim(),
            description: momentForm.description.trim() || undefined,
            moment_date: momentForm.date || todayStr(),
          })
        : await addOwnerLoveMoment(
            momentForm.title.trim(),
            momentForm.description.trim() || null,
            momentForm.date || todayStr()
          );
      setBusyAction(false);
      if (res.error) {
        setActionError(res.error, handleAddMoment);
        return;
      }
      setMomentForm({ title: '', description: '', date: todayStr() });
      setMomentOpen(false);
      await loadAll();
    });
  };

  const handleAddLetter = async () => {
    if (!letterForm.triggerLabel.trim() || !letterForm.body.trim()) return;
    await inFlight.run('letter:add', async () => {
      clearError();
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleAddLetter);
        return;
      }
      setBusyAction(true);
      const res = isViewingPartner
        ? await partnerSubmitContent('letter', {
            trigger_label: letterForm.triggerLabel.trim(),
            body: letterForm.body.trim(),
          })
        : await addOwnerOpenWhenLetter(letterForm.triggerLabel.trim(), letterForm.body.trim());
      setBusyAction(false);
      if (res.error) {
        setActionError(res.error, handleAddLetter);
        return;
      }
      setLetterForm({ triggerLabel: '', body: '' });
      setLetterOpen(false);
      await loadAll();
    });
  };

  const handleSaveRelInfo = async () => {
    clearError();
    const ann = relForm.anniversaryDate.trim();
    const meet = relForm.nextMeetingDate.trim();
    if (ann && !isValidIsoDate(ann)) {
      setActionError('Anniversary date must use YYYY-MM-DD format.');
      return;
    }
    if (meet && !isValidIsoDate(meet)) {
      setActionError('Next meeting date must use YYYY-MM-DD format.');
      return;
    }
    await inFlight.run('rel:save', async () => {
      if (!isConnected) {
        await refreshNetwork().catch(() => {});
        setActionError(OFFLINE_WRITE_ERROR, handleSaveRelInfo);
        return;
      }
      setBusyAction(true);
      const res = await upsertRelationshipInfo({
        anniversary_date: ann || null,
        next_meeting_date: meet || null,
        comfort_message: relForm.comfortMessage.trim() || null,
        comfort_contact_name: relForm.comfortName.trim() || null,
        comfort_contact_phone: relForm.comfortPhone.trim() || null,
      });
      setBusyAction(false);
      if (res.error) {
        setActionError(res.error, handleSaveRelInfo);
        return;
      }
      setRelOpen(false);
      await loadAll();
    });
  };

  const handleOwnerDelete = (label: string, fn: () => Promise<{ error: string | null }>) => {
    if (isViewingPartner) return;
    Alert.alert('Remove item?', `Delete this ${label}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void inFlight.run(`delete:${label}`, async () => {
            clearError();
            if (!isConnected) {
              await refreshNetwork().catch(() => {});
              setActionError(OFFLINE_WRITE_ERROR);
              return;
            }
            const res = await fn();
            if (res.error) setActionError(res.error);
            else await loadAll();
          });
        },
      },
    ]);
  };

  const nextMeetDays = loveData?.relationshipDates?.next_meeting_date
    ? differenceInCalendarDays(fromDateStr(loveData.relationshipDates.next_meeting_date), new Date())
    : null;
  const daysTogether = loveData?.relationshipDates?.anniversary_date
    ? differenceInCalendarDays(new Date(), fromDateStr(loveData.relationshipDates.anniversary_date))
    : null;

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heading }]}>Love</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          {isViewingPartner
            ? `Shared Love space for ${activePartnerLink.her_name}`
            : currentOwnerLink
            ? `Partner ${currentOwnerLink.status}: ${currentOwnerLink.partner_email}`
            : 'Notes, Open-When letters & shared memories'}
        </Text>
      </View>

      {!isConnected ? <OfflineBanner onRetry={refreshNetwork} /> : null}
      {error ? (
        <ErrorCard
          message={error}
          onRetry={() => (retryActionRef.current ? retryActionRef.current() : loadAll())}
          retryLabel={hasRetryAction ? 'Retry action' : 'Try again'}
        />
      ) : null}

      {activePartnerLink ? (
        <View style={styles.modeRow}>
          <Pressable
            onPress={() => setViewMode('mine')}
            style={[
              styles.modeBtn,
              {
                backgroundColor: viewMode === 'mine' ? colors.primary : colors.surface,
                borderColor: colors.border,
                borderRadius: r.md,
              },
            ]}>
            <Text
              style={[
                styles.modeLabel,
                { color: viewMode === 'mine' ? '#FFF' : colors.textSecondary },
              ]}>
              My Love Space
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setViewMode('partner')}
            style={[
              styles.modeBtn,
              {
                backgroundColor: viewMode === 'partner' ? colors.secondary : colors.surface,
                borderColor: colors.border,
                borderRadius: r.md,
              },
            ]}>
            <Text
              style={[
                styles.modeLabel,
                { color: viewMode === 'partner' ? '#FFF' : colors.textSecondary },
              ]}>
              {activePartnerLink.her_name}&apos;s Space
            </Text>
          </Pressable>
        </View>
      ) : null}

      {pendingInvites.map((invite) => (
        <Card key={invite.link_id} style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <SectionTitle>Partner invitation</SectionTitle>
            <Badge text="Pending" tone="primary" />
          </View>
          <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
            {invite.her_name} invited you to her Love space. If you accept, you can send and view
            shared love notes, letters, hugs, and memories — never her private health, diary, or
            finances.
          </Text>
          <SettingRow
            title="Consent to link Love space"
            value={!!acceptConsent[invite.link_id]}
            onToggle={(v) => setAcceptConsent((prev) => ({ ...prev, [invite.link_id]: v }))}
          />
          <View style={styles.rowGap}>
            <Button
              small
              variant="ghost"
              title="Decline"
              onPress={() => handleRespondInvite(invite.link_id, false)}
              disabled={busyAction}
              style={{ flex: 1 }}
            />
            <Button
              small
              title="Accept"
              onPress={() => handleRespondInvite(invite.link_id, true)}
              loading={busyAction}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      ))}

      {loading ? (
        <Loading message="Loading Love space…" />
      ) : isViewingPartner && !activePartnerLink.share_love_content ? (
        <Card style={{ gap: 10 }}>
          <SectionTitle>Sharing paused</SectionTitle>
          <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
            {activePartnerLink.her_name} has temporarily paused Love space sharing.
          </Text>
          <Button small variant="ghost" title="Unlink partner access" onPress={handleUnlinkSelf} />
        </Card>
      ) : (
        <>
          <LinearGradient
            colors={[colors.primarySoft, colors.secondarySoft]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.hugCard, { borderRadius: r.xl, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.hugLabel, { color: colors.primaryDeep }]}>VIRTUAL HUGS</Text>
              <Text style={[styles.hugCount, { color: colors.text, fontFamily: fonts.headingBold }]}>
                {loveData?.hugs.length ?? 0} hugs
              </Text>
            </View>
            <Button
              small
              title="Send a hug"
              onPress={handleSendHug}
              loading={inFlight.isBusy('hug:send')}
              disabled={!isConnected}
            />
          </LinearGradient>

          {(daysTogether !== null || nextMeetDays !== null || !isViewingPartner) ? (
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <SectionTitle>Milestones & dates</SectionTitle>
                {!isViewingPartner ? (
                  <Pressable onPress={() => setRelOpen(true)} style={{ padding: 4 }}>
                    <Pencil size={17} color={colors.primaryDeep} />
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.rowGap}>
                <View style={{ flex: 1, gap: 4 }}>
                  <CalendarHeart size={18} color={colors.primary} />
                  <Text style={[styles.statNum, { color: colors.text, fontFamily: fonts.headingBold }]}>
                    {daysTogether !== null ? `${daysTogether}d` : '—'}
                  </Text>
                  <Text style={[styles.mutedSmall, { color: colors.textMuted }]}>together</Text>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Sparkles size={18} color={colors.secondary} />
                  <Text style={[styles.statNum, { color: colors.text, fontFamily: fonts.headingBold }]}>
                    {nextMeetDays !== null ? (nextMeetDays >= 0 ? `${nextMeetDays}d` : 'Today') : '—'}
                  </Text>
                  <Text style={[styles.mutedSmall, { color: colors.textMuted }]}>
                    until next meeting
                  </Text>
                </View>
              </View>
              {!isViewingPartner && (relForm.comfortMessage || relForm.comfortName) ? (
                <View style={[styles.itemBox, { backgroundColor: colors.surfaceAlt, borderRadius: r.md }]}>
                  <Text style={[styles.mutedSmall, { color: colors.primaryDeep }]}>
                    Private comfort card (never shared with partner)
                  </Text>
                  {relForm.comfortMessage ? (
                    <Text style={[styles.bodyText, { color: colors.text }]}>{relForm.comfortMessage}</Text>
                  ) : null}
                  {relForm.comfortName ? (
                    <Text style={[styles.mutedSmall, { color: colors.textSecondary }]}>
                      {relForm.comfortName}
                      {relForm.comfortPhone ? ` · ${relForm.comfortPhone}` : ''}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </Card>
          ) : null}

          {!isViewingPartner ? (
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={styles.rowIcon}>
                  <ShieldCheck size={18} color={colors.primaryDeep} />
                  <SectionTitle>Partner access</SectionTitle>
                </View>
                {currentOwnerLink ? (
                  <Badge
                    text={currentOwnerLink.status}
                    tone={currentOwnerLink.status === 'active' ? 'success' : 'primary'}
                  />
                ) : null}
              </View>

              {currentOwnerLink ? (
                <>
                  <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
                    {currentOwnerLink.status === 'active'
                      ? `Linked with ${currentOwnerLink.partner_email}. Only Love notes, letters, hugs, and memories are shared.`
                      : `Pending invite sent to ${currentOwnerLink.partner_email}. Waiting for his consent.`}
                  </Text>
                  <SettingRow
                    title="Share Love content"
                    subtitle="Pause anytime without removing your link"
                    value={currentOwnerLink.share_love_content}
                    disabled={inFlight.isBusy('share:toggle')}
                    onToggle={(v) => handleToggleShare(currentOwnerLink, v)}
                  />
                  <Button
                    small
                    variant="ghost"
                    title="Revoke partner access"
                    loading={inFlight.isBusy('share:revoke')}
                    onPress={() => handleRevokeLink(currentOwnerLink.id)}
                  />
                </>
              ) : (
                <>
                  <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
                    Invite your partner with explicit consent. Health, cycle, diary, planner, and
                    finance tables remain strictly private to you.
                  </Text>
                  <Button
                    small
                    variant="outline"
                    title="Invite partner"
                    onPress={() => setInviteOpen(true)}
                  />
                </>
              )}
            </Card>
          ) : (
            <Card style={{ gap: 10 }}>
              <SectionTitle>Partner link</SectionTitle>
              <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
                You have scoped access to {activePartnerLink.her_name}&apos;s Love space only.
              </Text>
              <Button small variant="ghost" title="Unlink from space" onPress={handleUnlinkSelf} />
            </Card>
          )}

          <Card style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <SectionTitle>Love notes</SectionTitle>
              <Button small variant="outline" title="+ Leave note" onPress={() => setNoteOpen(true)} />
            </View>
            {!loveData || loveData.messages.length === 0 ? (
              <EmptyState
                emoji="💌"
                title="No love notes yet"
                subtitle="Notes from your partner or reminders to yourself appear here"
              />
            ) : (
              loveData.messages.map((msg) => (
                <View
                  key={msg.id}
                  style={[styles.itemBox, { backgroundColor: colors.surfaceAlt, borderRadius: r.md }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTitle, { color: colors.primaryDeep, flex: 1 }]}>
                      {msg.title ?? 'For you'}
                    </Text>
                    <Text style={[styles.mutedSmall, { color: colors.textMuted }]}>
                      {prettyDate(msg.scheduled_date)}
                    </Text>
                    {!isViewingPartner && !msg.read ? (
                      <Pressable
                        onPress={() => handleMarkMessageRead(msg.id)}
                        disabled={inFlight.isBusy(`msg:read:${msg.id}`)}
                        style={{ padding: 4 }}>
                        <Check size={15} color={colors.success} />
                      </Pressable>
                    ) : null}
                    {!isViewingPartner ? (
                      <Pressable
                        onPress={() =>
                          handleOwnerDelete('love note', () => deleteOwnerLoveMessage(msg.id))
                        }
                        style={{ padding: 4 }}>
                        <Trash2 size={15} color={colors.error} />
                      </Pressable>
                    ) : null}
                  </View>
                  <Text style={[styles.bodyText, { color: colors.textSecondary }]}>{msg.body}</Text>
                </View>
              ))
            )}
          </Card>

          <Card style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <SectionTitle>Open when…</SectionTitle>
              <Button small variant="outline" title="+ Letter" onPress={() => setLetterOpen(true)} />
            </View>
            {!loveData || loveData.letters.length === 0 ? (
              <EmptyState
                emoji="✉️"
                title="No Open-When letters yet"
                subtitle="Special envelopes for moments you need comfort"
              />
            ) : (
              loveData.letters.map((letter) => (
                <Pressable
                  key={letter.id}
                  onPress={() => handleOpenLetter(letter)}
                  style={[
                    styles.letterRow,
                    { backgroundColor: colors.surfaceAlt, borderRadius: r.md },
                  ]}>
                  {letter.opened ? (
                    <MailOpen size={18} color={colors.textMuted} />
                  ) : (
                    <Mail size={18} color={colors.primary} />
                  )}
                  <Text style={[styles.letterLabel, { color: colors.text }]}>
                    {letter.trigger_label}
                  </Text>
                  <Badge
                    text={letter.opened ? 'opened' : 'sealed'}
                    tone={letter.opened ? 'neutral' : 'primary'}
                  />
                  {!isViewingPartner ? (
                    <Pressable
                      onPress={() =>
                        handleOwnerDelete('letter', () => deleteOwnerOpenWhenLetter(letter.id))
                      }
                      style={{ padding: 4 }}>
                      <Trash2 size={15} color={colors.error} />
                    </Pressable>
                  ) : null}
                </Pressable>
              ))
            )}
          </Card>

          <Card style={{ gap: 10 }}>
            <View style={styles.rowBetween}>
              <SectionTitle>Our moments</SectionTitle>
              <Button small variant="outline" title="+ Memory" onPress={() => setMomentOpen(true)} />
            </View>
            {!loveData || loveData.moments.length === 0 ? (
              <EmptyState emoji="✨" title="No moments saved yet" />
            ) : (
              loveData.moments.map((m) => (
                <View
                  key={m.id}
                  style={[styles.itemBox, { backgroundColor: colors.surfaceAlt, borderRadius: r.md }]}>
                  <View style={styles.rowBetween}>
                    <View style={[styles.rowIcon, { flex: 1 }]}>
                      <Heart size={14} color={colors.primary} fill={colors.primary} />
                      <Text style={[styles.itemTitle, { color: colors.text }]}>{m.title}</Text>
                    </View>
                    <Text style={[styles.mutedSmall, { color: colors.textMuted }]}>
                      {prettyDate(m.moment_date)}
                    </Text>
                    {!isViewingPartner ? (
                      <Pressable
                        onPress={() =>
                          handleOwnerDelete('moment', () => deleteOwnerLoveMoment(m.id))
                        }
                        style={{ padding: 4 }}>
                        <Trash2 size={15} color={colors.error} />
                      </Pressable>
                    ) : null}
                  </View>
                  {m.description ? (
                    <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
                      {m.description}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </Card>
        </>
      )}

      <ModalSheet
        visible={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite partner">
        <View style={{ gap: 12 }}>
          <Input
            label="Partner's email"
            value={inviteEmail}
            onChangeText={setInviteEmail}
            placeholder="him@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <SettingRow
            title="Explicit sharing consent"
            subtitle="Allow your partner to view and send Love content only"
            value={inviteConsent}
            onToggle={setInviteConsent}
          />
          <Button title="Send invitation" onPress={handleInvitePartner} loading={busyAction} />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={selectedLetter !== null}
        onClose={() => setSelectedLetter(null)}
        title={selectedLetter?.trigger_label ?? 'Open when'}>
        <View style={{ gap: 14 }}>
          <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
            {selectedLetter?.body}
          </Text>
          <Button title="Close letter" onPress={() => setSelectedLetter(null)} />
        </View>
      </ModalSheet>

      <ModalSheet visible={noteOpen} onClose={() => setNoteOpen(false)} title="Leave a love note">
        <View style={{ gap: 12 }}>
          <Input
            label="Title"
            value={noteForm.title}
            onChangeText={(v) => setNoteForm({ ...noteForm, title: v })}
            placeholder="e.g. Reminder for today"
          />
          <Input
            label="Message"
            value={noteForm.body}
            onChangeText={(v) => setNoteForm({ ...noteForm, body: v })}
            multiline
            placeholder="Write something warm…"
          />
          <Button title="Save note" onPress={handleAddNote} loading={busyAction} />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={momentOpen}
        onClose={() => setMomentOpen(false)}
        title="Add a memory">
        <View style={{ gap: 12 }}>
          <Input
            label="Title"
            value={momentForm.title}
            onChangeText={(v) => setMomentForm({ ...momentForm, title: v })}
            placeholder="e.g. Rainy coffee walk"
          />
          <Input
            label="Date (YYYY-MM-DD)"
            value={momentForm.date}
            onChangeText={(v) => setMomentForm({ ...momentForm, date: v })}
          />
          <Input
            label="Description"
            value={momentForm.description}
            onChangeText={(v) => setMomentForm({ ...momentForm, description: v })}
            multiline
            placeholder="What made it special?"
          />
          <Button title="Save memory" onPress={handleAddMoment} loading={busyAction} />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={letterOpen}
        onClose={() => setLetterOpen(false)}
        title="Write Open-When letter">
        <View style={{ gap: 12 }}>
          <Input
            label="Open when..."
            value={letterForm.triggerLabel}
            onChangeText={(v) => setLetterForm({ ...letterForm, triggerLabel: v })}
            placeholder="e.g. Open when you need a smile"
          />
          <Input
            label="Letter"
            value={letterForm.body}
            onChangeText={(v) => setLetterForm({ ...letterForm, body: v })}
            multiline
            placeholder="Write something warm and comforting…"
          />
          <Button title="Seal envelope" onPress={handleAddLetter} loading={busyAction} />
        </View>
      </ModalSheet>

      <ModalSheet
        visible={relOpen}
        onClose={() => setRelOpen(false)}
        title="Relationship dates & comfort card">
        <View style={{ gap: 12 }}>
          <Input
            label="Anniversary date (YYYY-MM-DD)"
            value={relForm.anniversaryDate}
            onChangeText={(v) => setRelForm({ ...relForm, anniversaryDate: v })}
            autoCapitalize="none"
          />
          <Input
            label="Next meeting date (YYYY-MM-DD)"
            value={relForm.nextMeetingDate}
            onChangeText={(v) => setRelForm({ ...relForm, nextMeetingDate: v })}
            autoCapitalize="none"
          />
          <Input
            label="Private comfort message (owner-only)"
            value={relForm.comfortMessage}
            onChangeText={(v) => setRelForm({ ...relForm, comfortMessage: v })}
            multiline
            placeholder="A grounding reminder only visible to you"
          />
          <Input
            label="Comfort contact name (owner-only)"
            value={relForm.comfortName}
            onChangeText={(v) => setRelForm({ ...relForm, comfortName: v })}
          />
          <Input
            label="Comfort contact phone (owner-only)"
            value={relForm.comfortPhone}
            onChangeText={(v) => setRelForm({ ...relForm, comfortPhone: v })}
            keyboardType="phone-pad"
          />
          <Button title="Save relationship info" onPress={handleSaveRelInfo} loading={busyAction} />
        </View>
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4, marginTop: 4 },
  title: { fontSize: 28 },
  sub: { fontFamily: fonts.body, fontSize: 14 },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderWidth: 1 },
  modeLabel: { fontFamily: fonts.bodySemi, fontSize: 13.5 },
  hugCard: {
    padding: 20,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  hugLabel: { fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 1 },
  hugCount: { fontSize: 24 },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowGap: { flexDirection: 'row', gap: 10 },
  rowIcon: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statNum: { fontSize: 20 },
  bodyText: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20 },
  mutedSmall: { fontFamily: fonts.body, fontSize: 12 },
  itemBox: { padding: 12, gap: 4 },
  itemTitle: { fontFamily: fonts.bodyBold, fontSize: 14 },
  letterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  letterLabel: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 14 },
});
