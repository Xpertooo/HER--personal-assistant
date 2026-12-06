import React, { useState } from 'react';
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
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import {
  computeCycleStats,
  predictNextCycle,
  SYMPTOM_OPTIONS,
  MOOD_TAG_OPTIONS,
} from '@/lib/cycle';
import { toDateStr, fromDateStr, todayStr, prettyDate } from '@/lib/utils';
import { uid } from '@/lib/store';
import { Card, Badge, EmptyState } from '@/components/ui/primitives';
import { Button, Input, ModalSheet, ModuleHeader } from '@/components/ui/Controls';

export function CycleScreen({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [month, setMonth] = useState(startOfMonth(new Date()));
  const [selected, setSelected] = useState<string | null>(todayStr());
  const [logOpen, setLogOpen] = useState(false);
  const [form, setForm] = useState({ start: todayStr(), end: '', flow: 'medium', notes: '' });

  if (!userData) return null;

  const periods = [...userData.periods].sort((a, b) =>
    b.start_date.localeCompare(a.start_date)
  );
  const symptoms = userData.cycle_symptoms;

  const stats = computeCycleStats(periods);
  const pred = predictNextCycle(periods, new Date());

  const savePeriod = () => {
    if (!form.start) return;
    updateUserData((prev) => ({
      ...prev,
      periods: [
        {
          id: uid(),
          start_date: form.start,
          end_date: form.end || null,
          flow: form.flow,
          is_irregular: false,
          notes: form.notes || null,
        },
        ...prev.periods,
      ],
    }));
    setLogOpen(false);
    setForm({ start: todayStr(), end: '', flow: 'medium', notes: '' });
  };

  const toggleSymptom = (date: string, list: 'symptoms' | 'moods', tag: string) => {
    updateUserData((prev) => {
      const current = prev.cycle_symptoms[date] ?? { symptoms: [], moods: [] };
      const updated = {
        ...current,
        [list]: current[list].includes(tag)
          ? current[list].filter((x) => x !== tag)
          : [...current[list], tag],
      };
      return {
        ...prev,
        cycle_symptoms: { ...prev.cycle_symptoms, [date]: updated },
      };
    });
  };

  const days = eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) });
  const blanks = Array.from({ length: getDay(startOfMonth(month)) });

  const periodDays = new Set<string>();
  for (const p of periods) {
    if (p.end_date) {
      let cur = p.start_date;
      let guard = 0;
      while (cur <= p.end_date && guard < 15) {
        periodDays.add(cur);
        cur = toDateStr(new Date(fromDateStr(cur).getTime() + 86400000));
        guard++;
      }
    } else {
      periodDays.add(p.start_date);
    }
  }

  const fertileDays = new Set<string>();
  if (pred.fertileWindowStart && pred.fertileWindowEnd) {
    let cur = pred.fertileWindowStart;
    let guard = 0;
    while (cur <= pred.fertileWindowEnd && guard < 14) {
      fertileDays.add(cur);
      cur = toDateStr(new Date(fromDateStr(cur).getTime() + 86400000));
      guard++;
    }
  }

  const selectedSymptoms = selected ? (symptoms[selected] ?? { symptoms: [], moods: [] }) : null;

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader
        title="Cycle tracker"
        subtitle="Estimates only — not medical advice"
        onBack={onBack}
      />

      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card>
          <div className="flex items-center justify-between mb-2">
            <button
              type="button"
              onClick={() => setMonth(subMonths(month, 1))}
              className="p-1.5 cursor-pointer"
              style={{ color: colors.textSecondary }}
            >
              <ChevronLeft size={22} />
            </button>
            <h2 className="font-heading text-[20px] font-semibold m-0" style={{ color: colors.text }}>
              {format(month, 'MMMM yyyy')}
            </h2>
            <button
              type="button"
              onClick={() => setMonth(addMonths(month, 1))}
              className="p-1.5 cursor-pointer"
              style={{ color: colors.textSecondary }}
            >
              <ChevronRight size={22} />
            </button>
          </div>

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
              const isPeriod = periodDays.has(ds);
              const isFertile = fertileDays.has(ds);
              const isToday = isSameDay(d, new Date());
              const hasSymptoms =
                !!symptoms[ds] &&
                (symptoms[ds].symptoms.length > 0 || symptoms[ds].moods.length > 0);
              const isSel = selected === ds;

              return (
                <button
                  key={ds}
                  type="button"
                  onClick={() => setSelected(isSel ? null : ds)}
                  className="flex flex-col items-center py-1 cursor-pointer"
                >
                  <span
                    className="w-[34px] h-[34px] rounded-full flex items-center justify-center text-[14px]"
                    style={{
                      backgroundColor: isPeriod
                        ? colors.error
                        : isFertile
                          ? colors.secondarySoft
                          : 'transparent',
                      border: isSel
                        ? `2px solid ${colors.primary}`
                        : isToday
                          ? `1.5px solid ${colors.primary}`
                          : 'none',
                      color: isPeriod
                        ? '#FFF'
                        : isToday || isSel
                          ? colors.primaryDeep
                          : colors.text,
                      fontWeight: hasSymptoms ? 700 : 600,
                    }}
                  >
                    {format(d, 'd')}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex gap-4 mt-3">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: colors.error }} />
              <span className="text-[12px]" style={{ color: colors.textMuted }}>
                Period
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full border"
                style={{ backgroundColor: colors.secondarySoft, borderColor: colors.secondary }}
              />
              <span className="text-[12px]" style={{ color: colors.textMuted }}>
                Fertile window (est.)
              </span>
            </div>
          </div>
        </Card>

        <Card className="flex flex-col gap-2">
          <span className="text-[12px] font-semibold" style={{ color: colors.textMuted }}>
            Your cycle at a glance
          </span>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <p className="font-heading text-[22px] font-bold m-0" style={{ color: colors.text }}>
                {stats.avgCycleLength ?? '—'}
              </p>
              <span className="text-[12px]" style={{ color: colors.textMuted }}>
                avg cycle days
              </span>
            </div>
            <div>
              <p className="font-heading text-[22px] font-bold m-0" style={{ color: colors.text }}>
                {stats.avgPeriodLength ?? '—'}
              </p>
              <span className="text-[12px]" style={{ color: colors.textMuted }}>
                avg period days
              </span>
            </div>
            <div>
              <p className="font-heading text-[22px] font-bold m-0" style={{ color: colors.text }}>
                {pred.daysUntilNextPeriod ?? '—'}
              </p>
              <span className="text-[12px]" style={{ color: colors.textMuted }}>
                days to next (est.)
              </span>
            </div>
          </div>
          {pred.nextPeriodStart ? (
            <p className="text-[12px] mt-1 mb-0" style={{ color: colors.textFaint }}>
              Next period expected around {prettyDate(pred.nextPeriodStart)}. This is an estimate
              based on your logged history — cycles vary naturally.
            </p>
          ) : (
            <p className="text-[12px] mt-1 mb-0" style={{ color: colors.textFaint }}>
              Log your first period below to see gentle estimates.
            </p>
          )}
        </Card>

        {selected && (
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-[18px] font-semibold m-0" style={{ color: colors.text }}>
                {prettyDate(selected)}
              </h3>
              <Badge
                text={periodDays.has(selected) ? 'period day' : 'cycle day'}
                tone={periodDays.has(selected) ? 'error' : 'neutral'}
              />
            </div>

            <div>
              <p className="text-[13px] font-semibold mb-2 mt-0" style={{ color: colors.textSecondary }}>
                Symptoms
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SYMPTOM_OPTIONS.map((s) => {
                  const on = selectedSymptoms?.symptoms.includes(s) ?? false;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => toggleSymptom(selected, 'symptoms', s)}
                      className="px-3 py-1.5 text-[12.5px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: on ? colors.primary : colors.surfaceAlt,
                        color: on ? '#FFF' : colors.textSecondary,
                        borderRadius: radius.full,
                      }}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-[13px] font-semibold mb-2 mt-0" style={{ color: colors.textSecondary }}>
                Mood
              </p>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_TAG_OPTIONS.map((s) => {
                  const on = selectedSymptoms?.moods.includes(s) ?? false;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => toggleSymptom(selected, 'moods', s)}
                      className="px-3 py-1.5 text-[12.5px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: on ? colors.secondary : colors.surfaceAlt,
                        color: on ? '#FFF' : colors.textSecondary,
                        borderRadius: radius.full,
                      }}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>
        )}

        <Button title="+ Log period" onClick={() => setLogOpen(true)} />

        {periods.length === 0 ? (
          <EmptyState
            emoji="🌸"
            title="No periods logged yet"
            subtitle="Log your first period to unlock estimates"
          />
        ) : (
          <Card className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
              History
            </span>
            {periods.slice(0, 8).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between p-2.5"
                style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
              >
                <span className="text-[14px] font-semibold" style={{ color: colors.text }}>
                  {prettyDate(p.start_date)}
                </span>
                <span className="text-[12.5px]" style={{ color: colors.textMuted }}>
                  {p.end_date ? `→ ${format(fromDateStr(p.end_date), 'MMM d')}` : 'ongoing'}
                  {p.flow ? ` · ${p.flow}` : ''}
                </span>
              </div>
            ))}
          </Card>
        )}
      </div>

      <ModalSheet visible={logOpen} onClose={() => setLogOpen(false)} title="Log a period">
        <div className="flex flex-col gap-3">
          <Input
            label="Start date"
            type="date"
            value={form.start}
            onChangeText={(v) => setForm({ ...form, start: v })}
          />
          <Input
            label="End date — optional"
            type="date"
            value={form.end}
            onChangeText={(v) => setForm({ ...form, end: v })}
          />
          <label className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
            Flow
          </label>
          <div className="flex gap-2">
            {['light', 'medium', 'heavy'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setForm({ ...form, flow: f })}
                className="px-4 py-2 text-[13px] font-semibold capitalize cursor-pointer"
                style={{
                  backgroundColor: form.flow === f ? colors.primary : colors.surfaceAlt,
                  color: form.flow === f ? '#FFF' : colors.textSecondary,
                  borderRadius: radius.full,
                }}
              >
                {f}
              </button>
            ))}
          </div>
          <Input
            label="Notes"
            value={form.notes}
            onChangeText={(v) => setForm({ ...form, notes: v })}
            multiline
            placeholder="Anything you noticed…"
          />
          <Button title="Save" onClick={savePeriod} />
        </div>
      </ModalSheet>
    </div>
  );
}
