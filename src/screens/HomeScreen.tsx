import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Droplets,
  Heart,
  Pill,
  Sun,
  MoonStar,
  CalendarHeart,
} from 'lucide-react';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { computeCycleStats, predictNextCycle } from '@/lib/cycle';
import { todayStr, prettyTime, prettyDate } from '@/lib/utils';
import { Card, SectionTitle, EmptyState, Badge } from '@/components/ui/primitives';
import { GreetingCard, QuickAction, WaterRing, QuickLogModals } from '@/components/home/HomeWidgets';

export const AFFIRMATIONS = [
  'You are allowed to rest and still be worthy.',
  'Small steps today still count as moving forward.',
  'You are doing better than you think.',
  'Your softness is a strength, not a weakness.',
  'This feeling is temporary; you are not.',
  'Be as gentle with yourself as you would be with a friend.',
  'You deserve the same care you give to everyone else.',
  'One breath at a time is enough for today.',
  'You are growing quietly and beautifully.',
  'Progress is not a straight line, and that is okay.',
];

export function HomeScreen({
  onOpenCalendar,
  onOpenWellnessModule,
}: {
  onOpenCalendar: () => void;
  onOpenWellnessModule: (moduleKey: string) => void;
}) {
  const { colors, radius } = useTheme();
  const { profile, userData, updateUserData } = useAuth();
  const [logModal, setLogModal] = useState<'water' | 'mood' | 'activity' | null>(null);

  const today = todayStr();

  const summary = useMemo(() => {
    if (!userData) return null;

    const waterToday = userData.water_logs
      .filter((w) => w.date === today)
      .reduce((s, w) => s + w.amount_ml, 0);

    const medMap = new Map<string, 'pending' | 'taken' | 'skipped' | 'snoozed'>();
    for (const l of userData.medication_logs) {
      if (l.scheduled_date === today) {
        medMap.set(`${l.medication_id}|${l.scheduled_time}`, l.status);
      }
    }

    const medsDue: { id: string; name: string; time: string; status: 'pending' | 'taken' | 'skipped' | 'snoozed' }[] = [];
    for (const m of userData.medications) {
      if (!m.active) continue;
      for (const t of m.times) {
        medsDue.push({
          id: m.id,
          name: m.name,
          time: t,
          status: medMap.get(`${m.id}|${t}`) ?? 'pending',
        });
      }
    }
    medsDue.sort((a, b) => a.time.localeCompare(b.time));

    const moodToday = userData.moods.find((m) => m.date === today) ?? null;
    const sleepLast = [...userData.sleep_logs].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;

    const tasksToday = userData.tasks
      .filter((t) => !t.due_date || t.due_date === today)
      .slice(0, 6);

    const eventsSoon = [...userData.events]
      .filter((e) => e.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 5);

    const loveMessageToday =
      [...userData.love_messages]
        .filter((lm) => lm.scheduled_date <= today)
        .sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date))[0] ?? null;

    let cycle: { phase: string; nextPeriodStart: string | null; daysUntil: number | null } | null = null;
    if (profile?.cycle_enabled) {
      const stats = computeCycleStats(userData.periods);
      if (stats.lastPeriodStart) {
        const pred = predictNextCycle(userData.periods, new Date());
        const sortedPeriods = [...userData.periods].sort((a, b) =>
          b.start_date.localeCompare(a.start_date)
        );
        const lastPeriod = sortedPeriods[0];
        const onPeriod =
          !!lastPeriod &&
          (!lastPeriod.end_date || today <= lastPeriod.end_date) &&
          today >= lastPeriod.start_date;
        let phase = 'Follicular phase';
        if (onPeriod) phase = 'Period days';
        else if (
          pred.fertileWindowStart &&
          pred.fertileWindowEnd &&
          today >= pred.fertileWindowStart &&
          today <= pred.fertileWindowEnd
        ) {
          phase = 'Fertile window';
        } else if (pred.daysUntilNextPeriod !== null && pred.daysUntilNextPeriod <= 3) {
          phase = 'Period soon';
        }
        cycle = {
          phase,
          nextPeriodStart: pred.nextPeriodStart,
          daysUntil: pred.daysUntilNextPeriod,
        };
      }
    }

    const seed = today.split('-').reduce((a, b) => a + Number(b), 0);
    const affirmation = AFFIRMATIONS[seed % AFFIRMATIONS.length];

    return {
      waterToday,
      waterGoal: userData.hydration_goal_ml,
      medsDue,
      moodToday,
      sleepLast,
      tasksToday,
      eventsSoon,
      loveMessageToday,
      cycle,
      affirmation,
    };
  }, [userData, profile?.cycle_enabled, today]);

  if (!summary) return null;

  const toggleTask = (taskId: string) => {
    updateUserData((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t)),
    }));
  };

  const cycleMedStatus = (medId: string, time: string, cur: string) => {
    const nextStatus = cur === 'taken' ? 'pending' : 'taken';
    updateUserData((prev) => {
      const rest = prev.medication_logs.filter(
        (l) => !(l.medication_id === medId && l.scheduled_date === today && l.scheduled_time === time)
      );
      return {
        ...prev,
        medication_logs: [
          ...rest,
          { medication_id: medId, scheduled_date: today, scheduled_time: time, status: nextStatus },
        ],
      };
    });
  };

  return (
    <div className="flex flex-col gap-3 p-4 pb-6">
      <GreetingCard
        name={profile?.display_name ?? 'Beautiful'}
        message={summary.loveMessageToday}
      />

      <Card>
        <p
          className="font-heading italic text-[18px] leading-[27px] text-center m-0"
          style={{ color: colors.primaryDeep }}
        >
          “{summary.affirmation}”
        </p>
        <p className="text-[12px] text-center mt-1.5 mb-0" style={{ color: colors.textMuted }}>
          today&apos;s affirmation
        </p>
      </Card>

      <div className="flex gap-2.5">
        <QuickAction
          tone="primary"
          icon={<Droplets size={22} color={colors.primary} />}
          label="Water"
          onClick={() => setLogModal('water')}
        />
        <QuickAction
          tone="secondary"
          icon={<Heart size={22} color={colors.secondary} />}
          label="Mood"
          onClick={() => setLogModal('mood')}
        />
        <QuickAction
          tone="success"
          icon={<Pill size={22} color={colors.success} />}
          label="Meds"
          onClick={() => onOpenWellnessModule('medications')}
        />
        <QuickAction
          tone="warning"
          icon={<Sun size={22} color={colors.warning} />}
          label="Move"
          onClick={() => setLogModal('activity')}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Card
          className="flex flex-col items-center justify-between gap-2"
          onClick={() => onOpenWellnessModule('hydration')}
        >
          <WaterRing current={summary.waterToday} goal={summary.waterGoal} />
          <span className="text-[15px] font-bold" style={{ color: colors.text }}>
            Hydration
          </span>
        </Card>

        <Card
          className="flex flex-col justify-between gap-2"
          onClick={() => onOpenWellnessModule('sleep')}
        >
          <div className="flex items-center justify-between gap-2">
            <MoonStar size={20} color={colors.secondary} />
            {summary.sleepLast ? (
              <Badge
                text={`${Math.floor(summary.sleepLast.duration_minutes / 60)}h ${summary.sleepLast.duration_minutes % 60}m`}
                tone="info"
              />
            ) : (
              <Badge text="no log" tone="neutral" />
            )}
          </div>
          <div>
            <p className="text-[15px] font-bold m-0" style={{ color: colors.text }}>
              Last sleep
            </p>
            {summary.moodToday ? (
              <p className="text-[13px] m-0 mt-1" style={{ color: colors.textMuted }}>
                Mood: {summary.moodToday.mood}
              </p>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLogModal('mood');
                }}
                className="text-[13px] font-bold mt-1 cursor-pointer bg-transparent border-0 p-0"
                style={{ color: colors.primaryDeep }}
              >
                + Mood check-in
              </button>
            )}
          </div>
        </Card>
      </div>

      {summary.cycle && (
        <Card onClick={() => onOpenWellnessModule('cycle')}>
          <div className="flex items-center justify-between">
            <SectionTitle>Your cycle</SectionTitle>
            <Badge text="estimate" tone="info" />
          </div>
          <p className="font-heading text-[20px] font-semibold mt-1 mb-0" style={{ color: colors.text }}>
            {summary.cycle.phase}
          </p>
          {summary.cycle.daysUntil !== null && summary.cycle.daysUntil > 0 ? (
            <p className="text-[13px] mt-0.5 mb-0" style={{ color: colors.textMuted }}>
              Next period in about {summary.cycle.daysUntil} day
              {summary.cycle.daysUntil === 1 ? '' : 's'} ·{' '}
              {summary.cycle.nextPeriodStart ? prettyDate(summary.cycle.nextPeriodStart) : ''}
            </p>
          ) : null}
          <p className="text-[11.5px] mt-2 mb-0" style={{ color: colors.textFaint }}>
            Predictions are estimates, not medical certainties.
          </p>
        </Card>
      )}

      <Card>
        <div className="flex items-center justify-between mb-2">
          <SectionTitle>Today&apos;s meds</SectionTitle>
          <button
            type="button"
            onClick={() => onOpenWellnessModule('medications')}
            className="cursor-pointer p-1"
            style={{ color: colors.textMuted }}
          >
            <ChevronRight size={20} />
          </button>
        </div>
        {summary.medsDue.length === 0 ? (
          <EmptyState
            emoji="💊"
            title="No medications yet"
            subtitle="Add one in Wellness → Medications"
          />
        ) : (
          <div className="flex flex-col gap-2">
            {summary.medsDue.slice(0, 4).map((m) => (
              <button
                key={`${m.id}-${m.time}`}
                type="button"
                onClick={() => cycleMedStatus(m.id, m.time, m.status)}
                className="flex items-center gap-2.5 p-2.5 text-left cursor-pointer w-full"
                style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
              >
                <Pill size={16} color={colors.primary} />
                <span className="text-[14px] font-semibold flex-1" style={{ color: colors.text }}>
                  {m.name}
                </span>
                <span className="text-[12px]" style={{ color: colors.textMuted }}>
                  {prettyTime(m.time)}
                </span>
                <Badge
                  text={m.status}
                  tone={
                    m.status === 'taken'
                      ? 'success'
                      : m.status === 'skipped'
                        ? 'error'
                        : 'neutral'
                  }
                />
              </button>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-2">
          <SectionTitle>Tasks today</SectionTitle>
          <button
            type="button"
            onClick={() => onOpenWellnessModule('planner')}
            className="cursor-pointer p-1"
            style={{ color: colors.textMuted }}
          >
            <ChevronRight size={20} />
          </button>
        </div>
        {summary.tasksToday.length === 0 ? (
          <EmptyState
            emoji="🌱"
            title="Nothing due today"
            subtitle="Enjoy the calm, or plan something lovely"
          />
        ) : (
          <div className="flex flex-col gap-1">
            {summary.tasksToday.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTask(t.id)}
                className="flex items-center gap-2.5 py-1.5 text-left cursor-pointer w-full"
              >
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{
                    backgroundColor: t.completed ? colors.success : colors.borderStrong,
                  }}
                />
                <span
                  className={`text-[14.5px] font-semibold flex-1 ${t.completed ? 'line-through' : ''}`}
                  style={{ color: t.completed ? colors.textFaint : colors.text }}
                >
                  {t.title}
                </span>
                {t.due_time ? (
                  <span className="text-[12px]" style={{ color: colors.textMuted }}>
                    {prettyTime(t.due_time)}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between mb-2">
          <SectionTitle>Coming up</SectionTitle>
          <button
            type="button"
            onClick={onOpenCalendar}
            className="cursor-pointer p-1"
            style={{ color: colors.textMuted }}
          >
            <ChevronRight size={20} />
          </button>
        </div>
        {summary.eventsSoon.length === 0 ? (
          <EmptyState
            emoji="🗓️"
            title="No upcoming events"
            subtitle="Birthdays, appointments and dates appear here"
          />
        ) : (
          <div className="flex flex-col gap-2">
            {summary.eventsSoon.map((ev) => (
              <div key={ev.id} className="flex items-center gap-2.5 py-1">
                <CalendarHeart size={16} color={colors.secondary} />
                <span className="text-[14.5px] font-semibold flex-1" style={{ color: colors.text }}>
                  {ev.title}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <QuickLogModals which={logModal} onClose={() => setLogModal(null)} />
    </div>
  );
}
