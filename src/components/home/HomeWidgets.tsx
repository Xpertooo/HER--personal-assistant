import React, { useState } from 'react';
import { Droplets, Heart } from 'lucide-react';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { uid } from '@/lib/store';
import { todayStr } from '@/lib/utils';
import { Button, ModalSheet } from '@/components/ui/Controls';

export function QuickAction({
  icon,
  label,
  onClick,
  tone = 'primary',
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  tone?: 'primary' | 'secondary' | 'success' | 'warning';
}) {
  const { colors, radius } = useTheme();
  const bg =
    tone === 'primary'
      ? colors.primarySoft
      : tone === 'secondary'
        ? colors.secondarySoft
        : tone === 'success'
          ? colors.successSoft
          : colors.warningSoft;

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex-1 flex flex-col items-center justify-center gap-1.5 py-3.5 cursor-pointer transition-transform active:scale-95"
      style={{ backgroundColor: bg, borderRadius: radius.lg }}
    >
      {icon}
      <span className="text-[12px] font-semibold" style={{ color: colors.textSecondary }}>
        {label}
      </span>
    </button>
  );
}

export function WaterRing({ current, goal }: { current: number; goal: number }) {
  const { colors } = useTheme();
  const pct = Math.min(1, goal > 0 ? current / goal : 0);
  const r = 30;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - pct);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-[76px] h-[76px] flex items-center justify-center">
        <svg width="76" height="76" className="-rotate-90">
          <circle
            cx="38"
            cy="38"
            r={r}
            fill="none"
            stroke={colors.border}
            strokeWidth="6"
          />
          <circle
            cx="38"
            cy="38"
            r={r}
            fill="none"
            stroke={colors.primary}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 0.35s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <Droplets size={15} color={colors.primary} />
          <span className="text-[13px] font-bold leading-tight" style={{ color: colors.text }}>
            {Math.round(pct * 100)}%
          </span>
        </div>
      </div>
      <span className="text-[11px] font-semibold" style={{ color: colors.textMuted }}>
        {(current / 1000).toFixed(1)} / {(goal / 1000).toFixed(1)} L
      </span>
    </div>
  );
}

export function GreetingCard({
  name,
  message,
}: {
  name: string;
  message: { title: string | null; body: string } | null;
}) {
  const { colors, radius } = useTheme();
  const hour = new Date().getHours();
  const daypart = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div
      className="p-5 flex flex-col gap-2 shadow-sm"
      style={{
        background: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary})`,
        borderRadius: radius.xl,
      }}
    >
      <p className="text-[12px] font-semibold text-white/80 m-0 uppercase tracking-wider">
        {daypart}
      </p>
      <h1 className="font-heading text-[24px] font-semibold text-white m-0">
        Hello, {name}
      </h1>
      {message ? (
        <div className="bg-white/18 rounded-[14px] p-3 mt-1 flex flex-col gap-0.5">
          <span className="text-[13px] font-bold text-white">
            {message.title ?? 'A little love from you'}
          </span>
          <p className="text-[13px] leading-[19px] text-white/95 m-0 line-clamp-3">
            {message.body}
          </p>
        </div>
      ) : null}
    </div>
  );
}

export function QuickLogModals({
  which,
  onClose,
}: {
  which: 'water' | 'mood' | 'activity' | null;
  onClose: () => void;
}) {
  const { colors, radius } = useTheme();
  const { updateUserData } = useAuth();
  const [amount, setAmount] = useState('250');
  const [mood, setMood] = useState('calm');
  const [moodIntensity, setMoodIntensity] = useState(3);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    setError(null);
    const today = todayStr();

    if (which === 'water') {
      const ml = parseInt(amount, 10);
      if (!Number.isFinite(ml) || ml <= 0 || ml > 2000) {
        setError('Enter a valid amount between 1 and 2000 ml.');
        return;
      }
      updateUserData((prev) => ({
        ...prev,
        water_logs: [
          ...prev.water_logs,
          { id: uid(), date: today, amount_ml: ml, drink_type: 'water', created_at: new Date().toISOString() },
        ],
      }));
    } else if (which === 'mood') {
      updateUserData((prev) => {
        const rest = prev.moods.filter((m) => m.date !== today);
        return {
          ...prev,
          moods: [{ date: today, mood, intensity: moodIntensity, note: note.trim() || null }, ...rest],
        };
      });
    } else if (which === 'activity') {
      updateUserData((prev) => ({
        ...prev,
        activities: [
          {
            id: uid(),
            date: today,
            type: 'Walking',
            duration_minutes: 15,
            intensity: 'light',
            steps: 1600,
            note: 'Gentle walk',
          },
          ...prev.activities,
        ],
      }));
    }
    onClose();
  };

  const title =
    which === 'water'
      ? 'Log water'
      : which === 'mood'
        ? 'How are you feeling?'
        : 'Log a walk';

  return (
    <ModalSheet visible={which !== null} onClose={onClose} title={title}>
      <div className="flex flex-col gap-3.5">
        {which === 'water' && (
          <>
            <label className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
              Amount (ml)
            </label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="border-[1.5px] rounded-[12px] px-3.5 h-[46px] text-[15px] outline-none"
              style={{
                color: colors.text,
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
              }}
            />
            <div className="flex flex-wrap gap-2">
              {['150', '250', '330', '500'].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmount(v)}
                  className="px-3.5 py-2 text-[13px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: amount === v ? colors.primary : colors.surfaceAlt,
                    color: amount === v ? '#FFF' : colors.textSecondary,
                    borderRadius: radius.full,
                  }}
                >
                  {v} ml
                </button>
              ))}
            </div>
          </>
        )}

        {which === 'mood' && (
          <>
            <div className="flex flex-wrap gap-2">
              {['happy', 'calm', 'tired', 'stressed', 'sad', 'anxious'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className="px-3.5 py-2 text-[13px] font-semibold cursor-pointer"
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
            <span className="text-[13px] font-semibold" style={{ color: colors.textSecondary }}>
              Intensity: {moodIntensity}/5
            </span>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setMoodIntensity(i)}
                  className="cursor-pointer p-0.5"
                >
                  <Heart
                    size={28}
                    color={i <= moodIntensity ? colors.primary : colors.border}
                    fill={i <= moodIntensity ? colors.primary : 'transparent'}
                  />
                </button>
              ))}
            </div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="A note, if you like"
              className="border-[1.5px] rounded-[12px] px-3.5 h-[46px] text-[15px] outline-none"
              style={{
                color: colors.text,
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
              }}
            />
          </>
        )}

        {which === 'activity' && (
          <p className="text-[14px] m-0" style={{ color: colors.textSecondary }}>
            Logs a 15 minute gentle walk (~1,600 steps) for today.
          </p>
        )}

        {error ? (
          <p className="text-[13px] font-semibold m-0" style={{ color: colors.error }}>
            {error}
          </p>
        ) : null}

        <Button title="Save" onClick={save} />
      </div>
    </ModalSheet>
  );
}
