import React, { useMemo, useState } from 'react';
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  isSameDay,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { predictNextCycle } from '@/lib/cycle';
import { toDateStr, prettyDate } from '@/lib/utils';
import { uid } from '@/lib/store';
import { Card, SectionTitle, Badge } from '@/components/ui/primitives';
import { Button, Input, ModalSheet } from '@/components/ui/Controls';

type CalEvent = {
  id: string;
  kind: 'period' | 'predicted-period' | 'fertile' | 'event' | 'task' | 'birthday';
  title: string;
  date: string;
  time?: string | null;
  completed?: boolean;
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'period', label: 'Cycle' },
  { key: 'event', label: 'Events' },
  { key: 'task', label: 'Tasks' },
  { key: 'birthday', label: 'Birthdays' },
] as const;

export function CalendarScreen() {
  const { colors, radius } = useTheme();
  const { profile, userData, updateUserData } = useAuth();
  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');
  const [selected, setSelected] = useState<string | null>(toDateStr(new Date()));
  const [addOpen, setAddOpen] = useState(false);
  const [evForm, setEvForm] = useState({
    title: '',
    date: toDateStr(new Date()),
    time: '',
    type: 'special' as 'appointment' | 'birthday' | 'special',
  });

  const events = useMemo(() => {
    if (!userData) return [];
    const out: CalEvent[] = [];

    for (const p of userData.periods) {
      out.push({ id: `p-${p.id}`, kind: 'period', title: 'Period started', date: p.start_date });
      if (p.end_date) {
        out.push({ id: `pe-${p.id}`, kind: 'period', title: 'Period ended', date: p.end_date });
      }
    }

    if (profile?.cycle_enabled && userData.periods.length > 0) {
      const pred = predictNextCycle(userData.periods, new Date());
      if (pred.nextPeriodStart) {
        out.push({
          id: 'pred-pp',
          kind: 'predicted-period',
          title: 'Period expected (estimate)',
          date: pred.nextPeriodStart,
        });
      }
      if (pred.fertileWindowStart) {
        out.push({
          id: 'pred-fw',
          kind: 'fertile',
          title: 'Fertile window starts (estimate)',
          date: pred.fertileWindowStart,
        });
      }
    }

    for (const e of userData.events) {
      const kind: CalEvent['kind'] = e.type === 'birthday' ? 'birthday' : 'event';
      out.push({ id: `e-${e.id}`, kind, title: e.title, date: e.date, time: e.time });
    }

    for (const t of userData.tasks) {
      if (t.due_date) {
        out.push({
          id: `t-${t.id}`,
          kind: 'task',
          title: t.title,
          date: t.due_date,
          time: t.due_time,
          completed: t.completed,
        });
      }
    }

    return out;
  }, [userData, profile?.cycle_enabled]);

  const days = eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) });
  const blanks = Array.from({ length: getDay(startOfMonth(month)) });

  const dotsFor = (d: Date) => {
    const ds = toDateStr(d);
    const dayEvents = events.filter((e) => e.date === ds);
    if (filter !== 'all') {
      const allowed =
        filter === 'period' ? ['period', 'predicted-period', 'fertile'] : [filter];
      return dayEvents.filter((e) => allowed.includes(e.kind));
    }
    return dayEvents;
  };

  const dotColor: Record<CalEvent['kind'], string> = {
    period: colors.error,
    'predicted-period': colors.error,
    fertile: colors.secondary,
    event: colors.info,
    task: colors.warning,
    birthday: colors.primary,
  };

  const selectedEvents = selected ? events.filter((e) => e.date === selected) : [];

  const handleAddEvent = () => {
    if (!evForm.title.trim()) return;
    updateUserData((prev) => ({
      ...prev,
      events: [
        ...prev.events,
        {
          id: uid(),
          title: evForm.title.trim(),
          date: evForm.date,
          time: evForm.time || null,
          type: evForm.type,
        },
      ],
    }));
    setAddOpen(false);
    setEvForm({ title: '', date: selected ?? toDateStr(new Date()), time: '', type: 'special' });
  };

  return (
    <div className="flex flex-col gap-3 p-4 pb-6">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => setMonth(subMonths(month, 1))}
          className="p-2 cursor-pointer"
          style={{ color: colors.textSecondary }}
        >
          <ChevronLeft size={22} />
        </button>
        <h1 className="font-heading text-[20px] font-semibold m-0" style={{ color: colors.text }}>
          {format(month, 'MMMM yyyy')}
        </h1>
        <button
          type="button"
          onClick={() => setMonth(addMonths(month, 1))}
          className="p-2 cursor-pointer"
          style={{ color: colors.textSecondary }}
        >
          <ChevronRight size={22} />
        </button>
      </div>

      <div className="flex gap-2 overflow-x-auto py-1">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className="px-3.5 py-1.5 border text-[13px] font-semibold cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: filter === f.key ? colors.primary : colors.surface,
              color: filter === f.key ? '#FFF' : colors.textSecondary,
              borderColor: colors.border,
              borderRadius: radius.full,
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      <Card>
        <div className="grid grid-cols-7 mb-1">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <span
              key={i}
              className="text-center text-[12px] font-semibold py-1"
              style={{ color: colors.textFaint }}
            >
              {d}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {blanks.map((_, i) => (
            <div key={`b${i}`} className="py-1" />
          ))}
          {days.map((d) => {
            const ds = toDateStr(d);
            const dayDots = dotsFor(d).slice(0, 3);
            const isToday = isSameDay(d, new Date());
            const isSelected = selected === ds;
            return (
              <button
                key={ds}
                type="button"
                onClick={() => setSelected(isSelected ? null : ds)}
                className="flex flex-col items-center py-1 cursor-pointer"
              >
                <span
                  className="w-[34px] h-[34px] rounded-full flex items-center justify-center text-[14px] font-semibold"
                  style={{
                    backgroundColor: isSelected
                      ? colors.primary
                      : isToday
                        ? colors.primarySoft
                        : 'transparent',
                    color: isSelected
                      ? '#FFF'
                      : isToday
                        ? colors.primaryDeep
                        : colors.text,
                  }}
                >
                  {format(d, 'd')}
                </span>
                <div className="flex gap-0.5 h-1.5 mt-0.5">
                  {dayDots.map((ev) => (
                    <span
                      key={ev.id}
                      className="w-[5px] h-[5px] rounded-full"
                      style={{ backgroundColor: dotColor[ev.kind] }}
                    />
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-2.5 mt-3">
          {(
            [
              ['Period', colors.error],
              ['Fertile', colors.secondary],
              ['Event', colors.info],
              ['Task', colors.warning],
              ['Birthday', colors.primary],
            ] as [string, string][]
          ).map(([label, c]) => (
            <div key={label} className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c }} />
              <span className="text-[11.5px]" style={{ color: colors.textMuted }}>
                {label}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {selected && (
        <Card>
          <div className="flex items-center justify-between">
            <SectionTitle>{prettyDate(selected)}</SectionTitle>
            <button
              type="button"
              onClick={() => {
                setEvForm({ title: '', date: selected, time: '', type: 'special' });
                setAddOpen(true);
              }}
              className="inline-flex items-center gap-1 text-[13px] font-bold px-3 py-1.5 cursor-pointer"
              style={{
                backgroundColor: colors.primarySoft,
                color: colors.primaryDeep,
                borderRadius: radius.full,
              }}
            >
              <Plus size={14} /> Add event
            </button>
          </div>

          {selectedEvents.length === 0 ? (
            <p className="text-[14px] mt-2 mb-0" style={{ color: colors.textMuted }}>
              Nothing logged this day.
            </p>
          ) : (
            <div className="flex flex-col gap-2 mt-3">
              {selectedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center gap-2 p-2.5"
                  style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: dotColor[ev.kind] }}
                  />
                  <span className="text-[14px] font-semibold flex-1" style={{ color: colors.text }}>
                    {ev.title}
                  </span>
                  {ev.time ? (
                    <span className="text-[12px]" style={{ color: colors.textMuted }}>
                      {ev.time}
                    </span>
                  ) : null}
                  {ev.completed === false ? <Badge text="open" tone="warning" /> : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <ModalSheet visible={addOpen} onClose={() => setAddOpen(false)} title="Add calendar event">
        <div className="flex flex-col gap-3">
          <Input
            label="Title"
            value={evForm.title}
            onChangeText={(v) => setEvForm({ ...evForm, title: v })}
            placeholder="e.g. Brunch with friends"
          />
          <Input
            label="Date"
            type="date"
            value={evForm.date}
            onChangeText={(v) => setEvForm({ ...evForm, date: v })}
          />
          <Input
            label="Time (optional)"
            type="time"
            value={evForm.time}
            onChangeText={(v) => setEvForm({ ...evForm, time: v })}
          />
          <div className="flex gap-2">
            {(['special', 'appointment', 'birthday'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setEvForm({ ...evForm, type: t })}
                className="px-3.5 py-2 text-[13px] font-semibold capitalize cursor-pointer"
                style={{
                  backgroundColor: evForm.type === t ? colors.primary : colors.surfaceAlt,
                  color: evForm.type === t ? '#FFF' : colors.textSecondary,
                  borderRadius: radius.full,
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <Button title="Save event" onClick={handleAddEvent} />
        </div>
      </ModalSheet>
    </div>
  );
}
