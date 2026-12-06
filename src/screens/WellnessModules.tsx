import React, { useEffect, useState } from 'react';
import {
  Check,
  Droplets,
  Heart,
  Pill,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { differenceInCalendarDays } from 'date-fns';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { uid } from '@/lib/store';
import { todayStr, prettyDate, prettyTime, fromDateStr } from '@/lib/utils';
import { Card, Badge, EmptyState, SectionTitle } from '@/components/ui/primitives';
import { Button, Input, ModuleHeader, ModalSheet } from '@/components/ui/Controls';
import { WaterRing } from '@/components/home/HomeWidgets';
import { AFFIRMATIONS } from './HomeScreen';

/* ---------------- HYDRATION ---------------- */
export function HydrationModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [goalInput, setGoalInput] = useState(String(userData?.hydration_goal_ml ?? 2000));
  if (!userData) return null;

  const today = todayStr();
  const todayLogs = userData.water_logs.filter((w) => w.date === today);
  const total = todayLogs.reduce((s, w) => s + w.amount_ml, 0);

  const addWater = (amount_ml: number, drink_type = 'water') => {
    updateUserData((prev) => ({
      ...prev,
      water_logs: [
        { id: uid(), date: today, amount_ml, drink_type, created_at: new Date().toISOString() },
        ...prev.water_logs,
      ],
    }));
  };

  const saveGoal = () => {
    const val = parseInt(goalInput, 10);
    if (Number.isFinite(val) && val >= 500 && val <= 5000) {
      updateUserData((prev) => ({ ...prev, hydration_goal_ml: val }));
    }
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Hydration" subtitle="Gentle sips through the day" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col items-center gap-3 py-6">
          <WaterRing current={total} goal={userData.hydration_goal_ml} />
          <p className="text-[14px] m-0" style={{ color: colors.textMuted }}>
            {total} ml of {userData.hydration_goal_ml} ml goal
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-1">
            {[150, 250, 350, 500].map((ml) => (
              <Button
                key={ml}
                small
                title={`+ ${ml} ml`}
                onClick={() => addWater(ml)}
              />
            ))}
          </div>
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Daily goal (ml)</SectionTitle>
          <div className="flex gap-2 items-center mt-1">
            <Input
              value={goalInput}
              onChangeText={setGoalInput}
              type="number"
              className="flex-1"
            />
            <Button small title="Update" onClick={saveGoal} />
          </div>
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Today&apos;s logs</SectionTitle>
          {todayLogs.length === 0 ? (
            <EmptyState emoji="💧" title="No drinks logged yet" subtitle="Tap a quick amount above" />
          ) : (
            todayLogs.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between p-2.5"
                style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
              >
                <div className="flex items-center gap-2">
                  <Droplets size={16} color={colors.info} />
                  <span className="text-[14px] font-semibold" style={{ color: colors.text }}>
                    {w.amount_ml} ml · {w.drink_type}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateUserData((prev) => ({
                      ...prev,
                      water_logs: prev.water_logs.filter((x) => x.id !== w.id),
                    }))
                  }
                  className="p-1 cursor-pointer"
                  style={{ color: colors.textFaint }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- MEDICATIONS ---------------- */
export function MedicationsModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', dosage: '', instructions: '', time: '09:00' });
  if (!userData) return null;

  const today = todayStr();
  const getStatus = (medId: string, time: string) =>
    userData.medication_logs.find(
      (l) => l.medication_id === medId && l.scheduled_date === today && l.scheduled_time === time
    )?.status ?? 'pending';

  const setStatus = (
    medId: string,
    time: string,
    status: 'pending' | 'taken' | 'skipped'
  ) => {
    updateUserData((prev) => {
      const rest = prev.medication_logs.filter(
        (l) => !(l.medication_id === medId && l.scheduled_date === today && l.scheduled_time === time)
      );
      return {
        ...prev,
        medication_logs: [
          ...rest,
          { medication_id: medId, scheduled_date: today, scheduled_time: time, status },
        ],
      };
    });
  };

  const addMed = () => {
    if (!form.name.trim()) return;
    updateUserData((prev) => ({
      ...prev,
      medications: [
        ...prev.medications,
        {
          id: uid(),
          name: form.name.trim(),
          dosage: form.dosage.trim(),
          instructions: form.instructions.trim(),
          times: [form.time || '09:00'],
          active: true,
        },
      ],
    }));
    setForm({ name: '', dosage: '', instructions: '', time: '09:00' });
    setOpen(false);
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader
        title="Medications"
        subtitle="Doses & daily schedule"
        onBack={onBack}
        right={
          <Button small title="+ Add" onClick={() => setOpen(true)} />
        }
      />
      <div className="flex flex-col gap-3 p-4 pb-8">
        {userData.medications.length === 0 ? (
          <EmptyState
            emoji="💊"
            title="No medications yet"
            subtitle="Add vitamins, supplements, or prescriptions"
          />
        ) : (
          userData.medications.map((m) => (
            <Card key={m.id} className="flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Pill size={18} color={colors.secondary} />
                  <div>
                    <p className="text-[15.5px] font-bold m-0" style={{ color: colors.text }}>
                      {m.name} {m.dosage ? `· ${m.dosage}` : ''}
                    </p>
                    {m.instructions ? (
                      <p className="text-[12.5px] m-0" style={{ color: colors.textMuted }}>
                        {m.instructions}
                      </p>
                    ) : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateUserData((prev) => ({
                      ...prev,
                      medications: prev.medications.filter((x) => x.id !== m.id),
                    }))
                  }
                  className="p-1 cursor-pointer"
                  style={{ color: colors.textFaint }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {m.times.map((t) => {
                  const status = getStatus(m.id, t);
                  return (
                    <div
                      key={t}
                      className="flex items-center justify-between gap-2 p-2.5"
                      style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
                    >
                      <span className="text-[13.5px] font-semibold" style={{ color: colors.text }}>
                        {prettyTime(t)}
                      </span>
                      <div className="flex gap-1.5">
                        {(['taken', 'skipped', 'pending'] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setStatus(m.id, t, s)}
                            className="px-2.5 py-1 text-[12px] font-semibold capitalize cursor-pointer"
                            style={{
                              backgroundColor:
                                status === s
                                  ? s === 'taken'
                                    ? colors.success
                                    : s === 'skipped'
                                      ? colors.error
                                      : colors.primary
                                  : colors.surface,
                              color: status === s ? '#FFF' : colors.textMuted,
                              borderRadius: radius.full,
                            }}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))
        )}
      </div>

      <ModalSheet visible={open} onClose={() => setOpen(false)} title="Add medication">
        <div className="flex flex-col gap-3">
          <Input label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder="e.g. Vitamin D3" />
          <Input label="Dosage" value={form.dosage} onChangeText={(v) => setForm({ ...form, dosage: v })} placeholder="e.g. 2000 IU" />
          <Input label="Instructions" value={form.instructions} onChangeText={(v) => setForm({ ...form, instructions: v })} placeholder="e.g. With breakfast" />
          <Input label="Time" type="time" value={form.time} onChangeText={(v) => setForm({ ...form, time: v })} />
          <Button title="Save" onClick={addMed} />
        </div>
      </ModalSheet>
    </div>
  );
}

/* ---------------- MOOD JOURNAL ---------------- */
export function MoodModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [mood, setMood] = useState('calm');
  const [intensity, setIntensity] = useState(4);
  const [note, setNote] = useState('');
  if (!userData) return null;

  const today = todayStr();

  const saveMood = () => {
    updateUserData((prev) => {
      const rest = prev.moods.filter((m) => m.date !== today);
      return {
        ...prev,
        moods: [{ date: today, mood, intensity, note: note.trim() || null }, ...rest],
      };
    });
    setNote('');
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Mood journal" subtitle="Check in gently with yourself" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col gap-3">
          <SectionTitle>Today&apos;s check-in</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {['happy', 'calm', 'excited', 'loving', 'tired', 'stressed', 'sad', 'anxious'].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMood(m)}
                className="px-3.5 py-1.5 text-[13px] font-semibold cursor-pointer capitalize"
                style={{
                  backgroundColor: mood === m ? colors.primary : colors.surfaceAlt,
                  color: mood === m ? '#FFF' : colors.textSecondary,
                  borderRadius: radius.full,
                }}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
              Intensity:
            </span>
            {[1, 2, 3, 4, 5].map((i) => (
              <button key={i} type="button" onClick={() => setIntensity(i)} className="cursor-pointer">
                <Heart
                  size={22}
                  color={i <= intensity ? colors.primary : colors.border}
                  fill={i <= intensity ? colors.primary : 'transparent'}
                />
              </button>
            ))}
          </div>
          <Input
            value={note}
            onChangeText={setNote}
            placeholder="What's on your heart today?"
            multiline
          />
          <Button title="Save today's mood" onClick={saveMood} />
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Recent moods</SectionTitle>
          {userData.moods.length === 0 ? (
            <EmptyState emoji="💗" title="No mood check-ins yet" />
          ) : (
            userData.moods.map((m) => (
              <div
                key={m.date}
                className="p-3 flex flex-col gap-1"
                style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-bold capitalize" style={{ color: colors.text }}>
                    {m.mood} · {m.intensity}/5
                  </span>
                  <span className="text-[12px]" style={{ color: colors.textMuted }}>
                    {prettyDate(m.date)}
                  </span>
                </div>
                {m.note ? (
                  <p className="text-[13px] m-0" style={{ color: colors.textSecondary }}>
                    {m.note}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- SLEEP ---------------- */
export function SleepModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [bedtime, setBedtime] = useState('22:45');
  const [wakeTime, setWakeTime] = useState('06:50');
  const [quality, setQuality] = useState(4);
  const [note, setNote] = useState('');
  if (!userData) return null;

  const logSleep = () => {
    const [bh, bm] = bedtime.split(':').map(Number);
    const [wh, wm] = wakeTime.split(':').map(Number);
    let mins = wh * 60 + wm - (bh * 60 + bm);
    if (mins <= 0) mins += 24 * 60;

    const today = todayStr();
    updateUserData((prev) => ({
      ...prev,
      sleep_logs: [
        {
          id: uid(),
          date: today,
          bedtime,
          wake_time: wakeTime,
          duration_minutes: mins,
          quality,
          note: note.trim() || null,
        },
        ...prev.sleep_logs.filter((s) => s.date !== today),
      ],
    }));
    setNote('');
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Sleep" subtitle="Rest & nightly recovery" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col gap-3">
          <SectionTitle>Log last night</SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            <Input label="Bedtime" type="time" value={bedtime} onChangeText={setBedtime} />
            <Input label="Wake time" type="time" value={wakeTime} onChangeText={setWakeTime} />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
              Quality:
            </span>
            {[1, 2, 3, 4, 5].map((i) => (
              <button key={i} type="button" onClick={() => setQuality(i)} className="cursor-pointer">
                <Star
                  size={22}
                  color={i <= quality ? colors.warning : colors.border}
                  fill={i <= quality ? colors.warning : 'transparent'}
                />
              </button>
            ))}
          </div>
          <Input value={note} onChangeText={setNote} placeholder="Sleep notes (optional)" />
          <Button title="Save sleep log" onClick={logSleep} />
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Sleep history</SectionTitle>
          {userData.sleep_logs.length === 0 ? (
            <EmptyState emoji="🌙" title="No sleep logs yet" />
          ) : (
            userData.sleep_logs.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between p-2.5"
                style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
              >
                <div>
                  <p className="text-[14px] font-bold m-0" style={{ color: colors.text }}>
                    {Math.floor(s.duration_minutes / 60)}h {s.duration_minutes % 60}m
                  </p>
                  <span className="text-[12px]" style={{ color: colors.textMuted }}>
                    {prettyDate(s.date)} · {s.bedtime} → {s.wake_time}
                  </span>
                </div>
                <Badge text={`${s.quality}/5 ★`} tone="info" />
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- SKINCARE ---------------- */
export function SkincareModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [newName, setNewName] = useState('');
  const [newProd, setNewProd] = useState('');
  const [routineType, setRoutineType] = useState<'morning' | 'night'>('morning');
  if (!userData) return null;

  const today = todayStr();
  const doneIds = userData.skincare_completed[today] ?? [];

  const toggleStep = (id: string) => {
    updateUserData((prev) => {
      const cur = prev.skincare_completed[today] ?? [];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      return {
        ...prev,
        skincare_completed: { ...prev.skincare_completed, [today]: next },
      };
    });
  };

  const addStep = () => {
    if (!newName.trim()) return;
    updateUserData((prev) => ({
      ...prev,
      skincare_steps: [
        ...prev.skincare_steps,
        {
          id: uid(),
          name: newName.trim(),
          product_name: newProd.trim() || 'Favorite product',
          routine_type: routineType,
          time_of_day: routineType === 'morning' ? '08:00' : '22:00',
          active: true,
        },
      ],
    }));
    setNewName('');
    setNewProd('');
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Skincare & beauty" subtitle="Morning & evening rituals" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        {(['morning', 'night'] as const).map((rt) => {
          const steps = userData.skincare_steps.filter((s) => s.routine_type === rt);
          return (
            <Card key={rt} className="flex flex-col gap-2">
              <SectionTitle>{rt === 'morning' ? '☀️ Morning routine' : '🌙 Night routine'}</SectionTitle>
              {steps.map((s) => {
                const checked = doneIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleStep(s.id)}
                    className="flex items-center gap-3 p-2.5 text-left cursor-pointer"
                    style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
                  >
                    <span
                      className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: checked ? colors.success : 'transparent',
                        borderColor: checked ? colors.success : colors.borderStrong,
                      }}
                    >
                      {checked ? <Check size={13} color="#FFF" /> : null}
                    </span>
                    <div className="flex-1">
                      <p
                        className={`text-[14px] font-semibold m-0 ${checked ? 'line-through' : ''}`}
                        style={{ color: checked ? colors.textFaint : colors.text }}
                      >
                        {s.name}
                      </p>
                      <span className="text-[12px]" style={{ color: colors.textMuted }}>
                        {s.product_name}
                      </span>
                    </div>
                  </button>
                );
              })}
            </Card>
          );
        })}

        <Card className="flex flex-col gap-3">
          <SectionTitle>Add routine step</SectionTitle>
          <div className="flex gap-2">
            {(['morning', 'night'] as const).map((rt) => (
              <button
                key={rt}
                type="button"
                onClick={() => setRoutineType(rt)}
                className="px-3.5 py-1.5 text-[13px] font-semibold capitalize cursor-pointer"
                style={{
                  backgroundColor: routineType === rt ? colors.primary : colors.surfaceAlt,
                  color: routineType === rt ? '#FFF' : colors.textSecondary,
                  borderRadius: radius.full,
                }}
              >
                {rt}
              </button>
            ))}
          </div>
          <Input value={newName} onChangeText={setNewName} placeholder="Step name (e.g. Eye cream)" />
          <Input value={newProd} onChangeText={setNewProd} placeholder="Product name" />
          <Button title="Add step" onClick={addStep} />
        </Card>
      </div>
    </div>
  );
}

/* ---------------- FITNESS ---------------- */
export function FitnessModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [type, setType] = useState('Pilates');
  const [mins, setMins] = useState('30');
  const [steps, setSteps] = useState('2500');
  if (!userData) return null;

  const today = todayStr();
  const todaySteps = userData.activities
    .filter((a) => a.date === today)
    .reduce((s, a) => s + (a.steps ?? 0), 0);
  const pct = Math.min(100, Math.round((todaySteps / userData.step_goal) * 100));

  const addActivity = () => {
    const duration_minutes = parseInt(mins, 10) || 20;
    const stepCount = parseInt(steps, 10) || 0;
    updateUserData((prev) => ({
      ...prev,
      activities: [
        {
          id: uid(),
          date: today,
          type: type.trim() || 'Movement',
          duration_minutes,
          intensity: 'moderate',
          steps: stepCount,
        },
        ...prev.activities,
      ],
    }));
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Fitness & movement" subtitle="Joyful movement & daily steps" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <SectionTitle>Steps today</SectionTitle>
            <Badge text={`${pct}%`} tone="success" />
          </div>
          <p className="text-[14px] m-0" style={{ color: colors.textMuted }}>
            {todaySteps.toLocaleString()} / {userData.step_goal.toLocaleString()} steps
          </p>
          <div className="w-full h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: colors.surfaceAlt }}>
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${pct}%`, backgroundColor: colors.success }}
            />
          </div>
        </Card>

        <Card className="flex flex-col gap-3">
          <SectionTitle>Log movement</SectionTitle>
          <Input label="Activity" value={type} onChangeText={setType} placeholder="Walking, Pilates, Yoga…" />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Minutes" type="number" value={mins} onChangeText={setMins} />
            <Input label="Steps (opt.)" type="number" value={steps} onChangeText={setSteps} />
          </div>
          <Button title="Log workout" onClick={addActivity} />
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Recent movement</SectionTitle>
          {userData.activities.map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between p-2.5"
              style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
            >
              <div>
                <p className="text-[14px] font-bold m-0" style={{ color: colors.text }}>
                  {a.type} · {a.duration_minutes}m
                </p>
                <span className="text-[12px]" style={{ color: colors.textMuted }}>
                  {prettyDate(a.date)} {a.steps ? `· ${a.steps.toLocaleString()} steps` : ''}
                </span>
              </div>
              <Badge text={a.intensity} tone="success" />
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- MIND & CALM ---------------- */
export function MindModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [affIdx, setAffIdx] = useState(0);
  const [breathing, setBreathing] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [g1, setG1] = useState('');
  const [g2, setG2] = useState('');
  const [jTitle, setJTitle] = useState('');
  const [jBody, setJBody] = useState('');

  useEffect(() => {
    if (!breathing) return;
    const id = setInterval(() => setPhaseIdx((p) => (p + 1) % 3), 4000);
    return () => clearInterval(id);
  }, [breathing]);

  if (!userData) return null;
  const phases = ['Breathe in gently… (4s)', 'Hold softly… (4s)', 'Exhale slowly… (4s)'];

  const saveGratitude = () => {
    if (!g1.trim()) return;
    const today = todayStr();
    updateUserData((prev) => ({
      ...prev,
      gratitude_entries: [
        { date: today, item_1: g1.trim(), item_2: g2.trim(), item_3: '' },
        ...prev.gratitude_entries.filter((g) => g.date !== today),
      ],
    }));
    setG1('');
    setG2('');
  };

  const saveJournal = () => {
    if (!jBody.trim()) return;
    updateUserData((prev) => ({
      ...prev,
      journal_entries: [
        { id: uid(), date: todayStr(), title: jTitle.trim() || 'Private note', body: jBody.trim() },
        ...prev.journal_entries,
      ],
    }));
    setJTitle('');
    setJBody('');
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Mind & calm" subtitle="Affirmations, breathing & private diary" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col items-center gap-3 text-center">
          <p className="font-heading italic text-[18px] m-0" style={{ color: colors.primaryDeep }}>
            “{AFFIRMATIONS[affIdx % AFFIRMATIONS.length]}”
          </p>
          <Button small variant="outline" title="Another affirmation" onClick={() => setAffIdx((i) => i + 1)} />
        </Card>

        <Card className="flex flex-col items-center gap-3 text-center">
          <SectionTitle>4-4-4 Calm breathing</SectionTitle>
          <div
            className="w-28 h-28 rounded-full flex items-center justify-center transition-transform duration-1000"
            style={{
              backgroundColor: colors.secondarySoft,
              transform: breathing && phaseIdx === 0 ? 'scale(1.12)' : 'scale(0.96)',
            }}
          >
            <span className="text-[12.5px] font-bold px-3 text-center" style={{ color: colors.secondary }}>
              {breathing ? phases[phaseIdx] : 'Tap start'}
            </span>
          </div>
          <Button
            small
            variant={breathing ? 'ghost' : 'secondary'}
            title={breathing ? 'Pause' : 'Start breathing'}
            onClick={() => setBreathing((b) => !b)}
          />
        </Card>

        <Card className="flex flex-col gap-2.5">
          <SectionTitle>Daily gratitude</SectionTitle>
          <Input value={g1} onChangeText={setG1} placeholder="One small thing you're grateful for…" />
          <Input value={g2} onChangeText={setG2} placeholder="Another gentle moment…" />
          <Button small title="Save gratitude" onClick={saveGratitude} />
          {userData.gratitude_entries.slice(0, 2).map((g) => (
            <div key={g.date} className="p-2.5 text-[13px]" style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md, color: colors.textSecondary }}>
              <strong>{prettyDate(g.date)}:</strong> {g.item_1}{g.item_2 ? ` · ${g.item_2}` : ''}
            </div>
          ))}
        </Card>

        <Card className="flex flex-col gap-2.5">
          <SectionTitle>Private diary</SectionTitle>
          <Input value={jTitle} onChangeText={setJTitle} placeholder="Entry title" />
          <Input value={jBody} onChangeText={setJBody} placeholder="Write freely — only you can see this…" multiline />
          <Button small title="Save entry" onClick={saveJournal} />
          {userData.journal_entries.map((j) => (
            <div key={j.id} className="p-3" style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}>
              <div className="flex justify-between items-center">
                <span className="text-[14px] font-bold" style={{ color: colors.text }}>{j.title}</span>
                <span className="text-[11.5px]" style={{ color: colors.textMuted }}>{prettyDate(j.date)}</span>
              </div>
              <p className="text-[13px] mt-1 mb-0" style={{ color: colors.textSecondary }}>{j.body}</p>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- PLANNER ---------------- */
export function PlannerModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(todayStr());
  const [dueTime, setDueTime] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  if (!userData) return null;

  const addTask = () => {
    if (!title.trim()) return;
    updateUserData((prev) => ({
      ...prev,
      tasks: [
        {
          id: uid(),
          title: title.trim(),
          notes: null,
          priority,
          category: 'todo',
          due_date: dueDate || null,
          due_time: dueTime || null,
          completed: false,
        },
        ...prev.tasks,
      ],
    }));
    setTitle('');
    setDueTime('');
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Daily planner" subtitle="Tasks & gentle schedules" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col gap-2.5">
          <Input value={title} onChangeText={setTitle} placeholder="What would you like to get done?" />
          <div className="grid grid-cols-2 gap-2">
            <Input label="Due date" type="date" value={dueDate} onChangeText={setDueDate} />
            <Input label="Time (opt.)" type="time" value={dueTime} onChangeText={setDueTime} />
          </div>
          <div className="flex gap-2">
            {(['low', 'medium', 'high'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPriority(p)}
                className="px-3 py-1.5 text-[12.5px] font-semibold capitalize cursor-pointer"
                style={{
                  backgroundColor: priority === p ? colors.primary : colors.surfaceAlt,
                  color: priority === p ? '#FFF' : colors.textSecondary,
                  borderRadius: radius.full,
                }}
              >
                {p}
              </button>
            ))}
          </div>
          <Button title="+ Add task" onClick={addTask} />
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Your tasks</SectionTitle>
          {userData.tasks.length === 0 ? (
            <EmptyState emoji="🌱" title="No tasks yet" />
          ) : (
            userData.tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center gap-2.5 p-2.5"
                style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
              >
                <button
                  type="button"
                  onClick={() =>
                    updateUserData((prev) => ({
                      ...prev,
                      tasks: prev.tasks.map((x) =>
                        x.id === t.id ? { ...x, completed: !x.completed } : x
                      ),
                    }))
                  }
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 border cursor-pointer"
                  style={{
                    backgroundColor: t.completed ? colors.success : 'transparent',
                    borderColor: t.completed ? colors.success : colors.borderStrong,
                  }}
                >
                  {t.completed ? <Check size={12} color="#FFF" /> : null}
                </button>
                <div className="flex-1 min-w-0">
                  <p
                    className={`text-[14px] font-semibold m-0 ${t.completed ? 'line-through' : ''}`}
                    style={{ color: t.completed ? colors.textFaint : colors.text }}
                  >
                    {t.title}
                  </p>
                  {t.due_date ? (
                    <span className="text-[11.5px]" style={{ color: colors.textMuted }}>
                      {prettyDate(t.due_date)} {t.due_time ? `· ${prettyTime(t.due_time)}` : ''}
                    </span>
                  ) : null}
                </div>
                <Badge
                  text={t.priority}
                  tone={t.priority === 'high' ? 'error' : t.priority === 'medium' ? 'warning' : 'neutral'}
                />
                <button
                  type="button"
                  onClick={() =>
                    updateUserData((prev) => ({
                      ...prev,
                      tasks: prev.tasks.filter((x) => x.id !== t.id),
                    }))
                  }
                  className="p-1 cursor-pointer"
                  style={{ color: colors.textFaint }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- MONEY ---------------- */
export function MoneyModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Self-care');
  const [note, setNote] = useState('');
  if (!userData) return null;

  const spent = userData.expenses.reduce((s, e) => s + e.amount, 0);
  const pct = Math.min(100, Math.round((spent / userData.monthly_budget) * 100));

  const addExpense = () => {
    const val = parseFloat(amount);
    if (!Number.isFinite(val) || val <= 0) return;
    updateUserData((prev) => ({
      ...prev,
      expenses: [
        { id: uid(), date: todayStr(), amount: val, category, note: note.trim() || category },
        ...prev.expenses,
      ],
    }));
    setAmount('');
    setNote('');
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Money" subtitle="Calm, mindful spending" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col gap-2">
          <div className="flex justify-between items-center">
            <SectionTitle>Monthly budget</SectionTitle>
            <Badge text={`${pct}% used`} tone={pct > 85 ? 'warning' : 'success'} />
          </div>
          <p className="text-[14px] m-0" style={{ color: colors.textMuted }}>
            ${spent.toFixed(2)} spent of ${userData.monthly_budget.toFixed(0)}
          </p>
          <div className="w-full h-2.5 rounded-full overflow-hidden" style={{ backgroundColor: colors.surfaceAlt }}>
            <div
              className="h-full rounded-full"
              style={{
                width: `${pct}%`,
                backgroundColor: pct > 85 ? colors.warning : colors.success,
              }}
            />
          </div>
        </Card>

        <Card className="flex flex-col gap-2.5">
          <SectionTitle>Log expense</SectionTitle>
          <Input label="Amount ($)" type="number" value={amount} onChangeText={setAmount} placeholder="12.50" />
          <div className="flex flex-wrap gap-1.5">
            {['Self-care', 'Food & Drink', 'Wellness', 'Gifts', 'Other'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategory(c)}
                className="px-3 py-1.5 text-[12.5px] font-semibold cursor-pointer"
                style={{
                  backgroundColor: category === c ? colors.primary : colors.surfaceAlt,
                  color: category === c ? '#FFF' : colors.textSecondary,
                  borderRadius: radius.full,
                }}
              >
                {c}
              </button>
            ))}
          </div>
          <Input value={note} onChangeText={setNote} placeholder="Note (e.g. Matcha latte)" />
          <Button title="Add expense" onClick={addExpense} />
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Recent expenses</SectionTitle>
          {userData.expenses.map((ex) => (
            <div
              key={ex.id}
              className="flex items-center justify-between p-2.5"
              style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
            >
              <div>
                <p className="text-[14px] font-bold m-0" style={{ color: colors.text }}>
                  {ex.note}
                </p>
                <span className="text-[12px]" style={{ color: colors.textMuted }}>
                  {prettyDate(ex.date)} · {ex.category}
                </span>
              </div>
              <span className="text-[14px] font-bold" style={{ color: colors.text }}>
                ${ex.amount.toFixed(2)}
              </span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- IMPORTANT DATES ---------------- */
export function DatesModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { userData, updateUserData } = useAuth();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr());
  const [type, setType] = useState<'birthday' | 'anniversary' | 'appointment' | 'special'>('birthday');
  if (!userData) return null;

  const sorted = [...userData.events].sort((a, b) => a.date.localeCompare(b.date));

  const addDate = () => {
    if (!title.trim() || !date) return;
    updateUserData((prev) => ({
      ...prev,
      events: [...prev.events, { id: uid(), title: title.trim(), date, time: null, type }],
    }));
    setTitle('');
  };

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="Important dates" subtitle="Birthdays, appointments & countdowns" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col gap-2.5">
          <SectionTitle>Add a date</SectionTitle>
          <Input value={title} onChangeText={setTitle} placeholder="e.g. Mom's Birthday" />
          <Input label="Date" type="date" value={date} onChangeText={setDate} />
          <div className="flex flex-wrap gap-1.5">
            {(['birthday', 'anniversary', 'appointment', 'special'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className="px-3 py-1.5 text-[12.5px] font-semibold capitalize cursor-pointer"
                style={{
                  backgroundColor: type === t ? colors.primary : colors.surfaceAlt,
                  color: type === t ? '#FFF' : colors.textSecondary,
                  borderRadius: radius.full,
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <Button title="+ Add date" onClick={addDate} />
        </Card>

        <Card className="flex flex-col gap-2">
          <SectionTitle>Countdowns</SectionTitle>
          {sorted.map((ev) => {
            const daysAway = differenceInCalendarDays(fromDateStr(ev.date), new Date());
            return (
              <div
                key={ev.id}
                className="flex items-center justify-between p-2.5"
                style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md }}
              >
                <div>
                  <p className="text-[14px] font-bold m-0" style={{ color: colors.text }}>
                    {ev.title}
                  </p>
                  <span className="text-[12px]" style={{ color: colors.textMuted }}>
                    {prettyDate(ev.date)} · {ev.type}
                  </span>
                </div>
                <Badge
                  text={
                    daysAway === 0
                      ? 'Today!'
                      : daysAway > 0
                        ? `in ${daysAway}d`
                        : `${Math.abs(daysAway)}d ago`
                  }
                  tone={daysAway >= 0 && daysAway <= 7 ? 'primary' : 'neutral'}
                />
              </div>
            );
          })}
        </Card>
      </div>
    </div>
  );
}

/* ---------------- HER. ASSISTANT ---------------- */
export function AssistantModule({ onBack }: { onBack: () => void }) {
  const { colors, radius } = useTheme();
  const { profile, userData } = useAuth();
  if (!userData) return null;

  const today = todayStr();
  const water = userData.water_logs
    .filter((w) => w.date === today)
    .reduce((s, w) => s + w.amount_ml, 0);
  const waterRemaining = Math.max(0, userData.hydration_goal_ml - water);
  const openTasks = userData.tasks.filter((t) => !t.completed).length;
  const moodToday = userData.moods.find((m) => m.date === today);

  return (
    <div className="flex flex-col min-h-full" style={{ backgroundColor: colors.background }}>
      <ModuleHeader title="HER. assistant" subtitle="Kind guidance & daily summary" onBack={onBack} />
      <div className="flex flex-col gap-3 p-4 pb-8">
        <Card className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Sparkles size={20} color={colors.secondary} />
            <SectionTitle>Your gentle check-in, {profile?.display_name ?? 'lovely'}</SectionTitle>
          </div>
          <p className="text-[14.5px] leading-[22px] m-0" style={{ color: colors.textSecondary }}>
            {waterRemaining > 0
              ? `You've had ${(water / 1000).toFixed(1)} L of water today — just ${(waterRemaining / 1000).toFixed(1)} L left to reach your gentle goal.`
              : `Beautiful job! You've met your hydration goal of ${(userData.hydration_goal_ml / 1000).toFixed(1)} L today.`}
          </p>
          <p className="text-[14.5px] leading-[22px] m-0" style={{ color: colors.textSecondary }}>
            {moodToday
              ? `Earlier you checked in feeling ${moodToday.mood}. Be kind to yourself and honor whatever pace your energy wants today.`
              : `You haven't checked in on your mood today yet. Taking 10 seconds to name how you feel can bring calm clarity.`}
          </p>
          <div
            className="p-3 text-[13.5px]"
            style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, color: colors.primaryDeep }}
          >
            You have <strong>{openTasks}</strong> open task{openTasks === 1 ? '' : 's'} remaining. Pick just one small thing that matters most, and let the rest wait peacefully.
          </div>
        </Card>
      </div>
    </div>
  );
}
