import React, { useState } from 'react';
import { Heart, Mail, MailOpen, Sparkles, CalendarHeart } from 'lucide-react';
import { differenceInCalendarDays } from 'date-fns';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { uid } from '@/lib/store';
import { prettyDate, fromDateStr, todayStr } from '@/lib/utils';
import { Card, SectionTitle, Badge, EmptyState } from '@/components/ui/primitives';
import { Button, Input, ModalSheet } from '@/components/ui/Controls';

export function LoveScreen() {
  const { colors, radius } = useTheme();
  const { profile, userData, updateUserData } = useAuth();
  const [selectedLetterId, setSelectedLetterId] = useState<string | null>(null);
  const [newMomentOpen, setNewMomentOpen] = useState(false);
  const [momentForm, setMomentForm] = useState({ title: '', description: '', date: todayStr() });
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteForm, setNoteForm] = useState({ title: '', body: '' });

  if (!userData) return null;

  const selectedLetter = userData.open_when_letters.find((l) => l.id === selectedLetterId) ?? null;

  const sendHug = () => {
    updateUserData((prev) => ({
      ...prev,
      hug_count: prev.hug_count + 1,
    }));
  };

  const openLetter = (id: string) => {
    updateUserData((prev) => ({
      ...prev,
      open_when_letters: prev.open_when_letters.map((l) =>
        l.id === id ? { ...l, opened: true, opened_at: l.opened_at ?? todayStr() } : l
      ),
    }));
    setSelectedLetterId(id);
  };

  const addMoment = () => {
    if (!momentForm.title.trim()) return;
    updateUserData((prev) => ({
      ...prev,
      love_moments: [
        {
          id: uid(),
          title: momentForm.title.trim(),
          description: momentForm.description.trim(),
          moment_date: momentForm.date || todayStr(),
        },
        ...prev.love_moments,
      ],
    }));
    setMomentForm({ title: '', description: '', date: todayStr() });
    setNewMomentOpen(false);
  };

  const addLoveNote = () => {
    if (!noteForm.body.trim()) return;
    updateUserData((prev) => ({
      ...prev,
      love_messages: [
        {
          id: uid(),
          title: noteForm.title.trim() || 'A little love note',
          body: noteForm.body.trim(),
          scheduled_date: todayStr(),
          read: false,
        },
        ...prev.love_messages,
      ],
    }));
    setNoteForm({ title: '', body: '' });
    setNoteOpen(false);
  };

  const nextMeetDays = userData.next_meeting_date
    ? differenceInCalendarDays(fromDateStr(userData.next_meeting_date), new Date())
    : null;

  const daysTogether = userData.anniversary_date
    ? differenceInCalendarDays(new Date(), fromDateStr(userData.anniversary_date))
    : null;

  return (
    <div className="flex flex-col gap-3 p-4 pb-6">
      <div className="flex flex-col gap-1 mt-1">
        <h1 className="font-heading text-[28px] font-semibold m-0" style={{ color: colors.text }}>
          Love
        </h1>
        <p className="text-[14px] m-0" style={{ color: colors.textMuted }}>
          {profile?.partner_email
            ? `Linked space with ${profile.partner_email}`
            : 'Notes, Open-When letters & shared memories'}
        </p>
      </div>

      <div
        className="p-5 flex items-center justify-between gap-3"
        style={{
          background: `linear-gradient(135deg, ${colors.primarySoft}, ${colors.secondarySoft})`,
          borderRadius: radius.xl,
          border: `1px solid ${colors.border}`,
        }}
      >
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-wider m-0" style={{ color: colors.primaryDeep }}>
            Virtual hugs
          </p>
          <p className="font-heading text-[26px] font-bold m-0" style={{ color: colors.text }}>
            {userData.hug_count} hugs
          </p>
        </div>
        <Button small title="Send a hug 🤍" onClick={sendHug} />
      </div>

      {(daysTogether !== null || nextMeetDays !== null) && (
        <div className="grid grid-cols-2 gap-3">
          <Card className="flex flex-col gap-1">
            <CalendarHeart size={18} color={colors.primary} />
            <p className="font-heading text-[20px] font-bold m-0" style={{ color: colors.text }}>
              {daysTogether !== null ? `${daysTogether}d` : '—'}
            </p>
            <span className="text-[12px]" style={{ color: colors.textMuted }}>
              together
            </span>
          </Card>
          <Card className="flex flex-col gap-1">
            <Sparkles size={18} color={colors.secondary} />
            <p className="font-heading text-[20px] font-bold m-0" style={{ color: colors.text }}>
              {nextMeetDays !== null ? (nextMeetDays >= 0 ? `${nextMeetDays}d` : 'Today') : '—'}
            </p>
            <span className="text-[12px]" style={{ color: colors.textMuted }}>
              until next meeting
            </span>
          </Card>
        </div>
      )}

      <Card className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <SectionTitle>Love notes</SectionTitle>
          <Button small variant="outline" title="+ Leave note" onClick={() => setNoteOpen(true)} />
        </div>
        {userData.love_messages.length === 0 ? (
          <EmptyState
            emoji="💌"
            title="No love notes yet"
            subtitle="Notes from your partner or reminders to yourself appear here"
          />
        ) : (
          userData.love_messages.map((msg) => (
            <div
              key={msg.id}
              className="p-3.5 flex flex-col gap-1"
              style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-bold" style={{ color: colors.primaryDeep }}>
                  {msg.title ?? 'For you'}
                </span>
                <span className="text-[11.5px]" style={{ color: colors.textMuted }}>
                  {prettyDate(msg.scheduled_date)}
                </span>
              </div>
              <p className="text-[13.5px] leading-[20px] m-0" style={{ color: colors.textSecondary }}>
                {msg.body}
              </p>
            </div>
          ))
        )}
      </Card>

      <Card className="flex flex-col gap-2.5">
        <SectionTitle>Open when…</SectionTitle>
        {userData.open_when_letters.length === 0 ? (
          <EmptyState
            emoji="✉️"
            title="No Open-When letters yet"
            subtitle="Special envelopes for moments you need comfort"
          />
        ) : (
          userData.open_when_letters.map((letter) => (
            <button
              key={letter.id}
              type="button"
              onClick={() => openLetter(letter.id)}
              className="flex items-center gap-3 p-3 text-left cursor-pointer w-full"
              style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
            >
              {letter.opened ? (
                <MailOpen size={18} color={colors.textMuted} />
              ) : (
                <Mail size={18} color={colors.primary} />
              )}
              <span className="text-[14px] font-semibold flex-1" style={{ color: colors.text }}>
                {letter.trigger_label}
              </span>
              <Badge
                text={letter.opened ? 'opened' : 'sealed'}
                tone={letter.opened ? 'neutral' : 'primary'}
              />
            </button>
          ))
        )}
      </Card>

      <Card className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <SectionTitle>Our moments</SectionTitle>
          <Button small variant="outline" title="+ Memory" onClick={() => setNewMomentOpen(true)} />
        </div>
        {userData.love_moments.length === 0 ? (
          <EmptyState emoji="✨" title="No moments saved yet" />
        ) : (
          userData.love_moments.map((m) => (
            <div
              key={m.id}
              className="p-3 flex flex-col gap-1"
              style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Heart size={14} color={colors.primary} fill={colors.primary} />
                  <span className="text-[14px] font-bold" style={{ color: colors.text }}>
                    {m.title}
                  </span>
                </div>
                <span className="text-[11.5px]" style={{ color: colors.textMuted }}>
                  {prettyDate(m.moment_date)}
                </span>
              </div>
              {m.description ? (
                <p className="text-[13px] m-0" style={{ color: colors.textSecondary }}>
                  {m.description}
                </p>
              ) : null}
            </div>
          ))
        )}
      </Card>

      <ModalSheet
        visible={selectedLetter !== null}
        onClose={() => setSelectedLetterId(null)}
        title={selectedLetter?.trigger_label ?? 'Open when'}
      >
        <div className="flex flex-col gap-4">
          <p className="text-[15px] leading-[24px] m-0" style={{ color: colors.textSecondary }}>
            {selectedLetter?.body}
          </p>
          <Button title="Close letter" onClick={() => setSelectedLetterId(null)} />
        </div>
      </ModalSheet>

      <ModalSheet
        visible={newMomentOpen}
        onClose={() => setNewMomentOpen(false)}
        title="Add a memory"
      >
        <div className="flex flex-col gap-3">
          <Input label="Title" value={momentForm.title} onChangeText={(v) => setMomentForm({ ...momentForm, title: v })} placeholder="e.g. Rainy coffee walk" />
          <Input label="Date" type="date" value={momentForm.date} onChangeText={(v) => setMomentForm({ ...momentForm, date: v })} />
          <Input label="Description" value={momentForm.description} onChangeText={(v) => setMomentForm({ ...momentForm, description: v })} multiline placeholder="What made it special?" />
          <Button title="Save memory" onClick={addMoment} />
        </div>
      </ModalSheet>

      <ModalSheet
        visible={noteOpen}
        onClose={() => setNoteOpen(false)}
        title="Leave a love note"
      >
        <div className="flex flex-col gap-3">
          <Input label="Title" value={noteForm.title} onChangeText={(v) => setNoteForm({ ...noteForm, title: v })} placeholder="e.g. Reminder for today" />
          <Input label="Message" value={noteForm.body} onChangeText={(v) => setNoteForm({ ...noteForm, body: v })} multiline placeholder="Write something warm…" />
          <Button title="Save note" onClick={addLoveNote} />
        </div>
      </ModalSheet>
    </div>
  );
}
