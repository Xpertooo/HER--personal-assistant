import React from 'react';
import {
  Droplets,
  Pill,
  Heart,
  MoonStar,
  Sparkles,
  Dumbbell,
  Flower2,
  ListTodo,
  Wallet,
  CalendarHeart,
  Brain,
  ChevronRight,
} from 'lucide-react';
import { useTheme } from '@/theme/ThemeProvider';
import { useAuth } from '@/lib/auth';
import { CycleScreen } from './CycleScreen';
import {
  HydrationModule,
  MedicationsModule,
  MoodModule,
  SleepModule,
  SkincareModule,
  FitnessModule,
  MindModule,
  PlannerModule,
  MoneyModule,
  DatesModule,
  AssistantModule,
} from './WellnessModules';

export const WELLNESS_MODULES = [
  { key: 'cycle', title: 'Cycle tracker', desc: 'Periods, symptoms & gentle estimates', icon: Flower2, color: '#DE7E9C' },
  { key: 'hydration', title: 'Hydration', desc: 'Water goal, rings & servings', icon: Droplets, color: '#8FA8D9' },
  { key: 'medications', title: 'Medications', desc: 'Doses, schedules & reminders', icon: Pill, color: '#B39AE0' },
  { key: 'mood', title: 'Mood journal', desc: 'Check-ins, trends & notes', icon: Heart, color: '#E8A0B4' },
  { key: 'sleep', title: 'Sleep', desc: 'Bedtime, quality & insights', icon: MoonStar, color: '#9B7BD1' },
  { key: 'skincare', title: 'Skincare & beauty', desc: 'Routines, products & steps', icon: Sparkles, color: '#E5B366' },
  { key: 'fitness', title: 'Fitness & movement', desc: 'Steps, workouts & goals', icon: Dumbbell, color: '#7FB89B' },
  { key: 'mental', title: 'Mind & calm', desc: 'Affirmations, gratitude & breathing', icon: Brain, color: '#C65E82' },
  { key: 'planner', title: 'Daily planner', desc: 'Tasks, deadlines & schedules', icon: ListTodo, color: '#8FA8D9' },
  { key: 'finance', title: 'Money', desc: 'Expenses, budgets & notes', icon: Wallet, color: '#7FB89B' },
  { key: 'dates', title: 'Important dates', desc: 'Birthdays, anniversaries & countdowns', icon: CalendarHeart, color: '#DE7E9C' },
  { key: 'assistant', title: 'HER. assistant', desc: 'Kind guidance & daily summaries', icon: Sparkles, color: '#B39AE0' },
] as const;

export function WellnessHubScreen({
  activeModule,
  onSelectModule,
}: {
  activeModule: string | null;
  onSelectModule: (key: string | null) => void;
}) {
  const { colors, radius } = useTheme();
  const { profile } = useAuth();

  if (activeModule === 'cycle') return <CycleScreen onBack={() => onSelectModule(null)} />;
  if (activeModule === 'hydration') return <HydrationModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'medications') return <MedicationsModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'mood') return <MoodModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'sleep') return <SleepModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'skincare') return <SkincareModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'fitness') return <FitnessModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'mental') return <MindModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'planner') return <PlannerModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'finance') return <MoneyModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'dates') return <DatesModule onBack={() => onSelectModule(null)} />;
  if (activeModule === 'assistant') return <AssistantModule onBack={() => onSelectModule(null)} />;

  const visible = WELLNESS_MODULES.filter((m) => m.key !== 'cycle' || profile?.cycle_enabled);

  return (
    <div className="flex flex-col gap-3 p-4 pb-6">
      <div className="flex flex-col gap-1 mt-1">
        <h1 className="font-heading text-[28px] font-semibold m-0" style={{ color: colors.text }}>
          Wellness
        </h1>
        <p className="text-[14px] leading-[20px] m-0" style={{ color: colors.textMuted }}>
          Every part of your routine, in one gentle place.
        </p>
      </div>

      <div className="flex flex-col gap-2.5 mt-1">
        {visible.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => onSelectModule(m.key)}
              className="flex items-center gap-3 p-3.5 border text-left cursor-pointer transition-transform active:scale-[0.98]"
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.lg,
              }}
            >
              <div
                className="w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0"
                style={{ backgroundColor: `${m.color}22` }}
              >
                <Icon size={22} color={m.color} strokeWidth={1.8} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[15.5px] font-bold m-0" style={{ color: colors.text }}>
                  {m.title}
                </p>
                <p className="text-[12.5px] m-0 mt-0.5 truncate" style={{ color: colors.textMuted }}>
                  {m.desc}
                </p>
              </div>
              <ChevronRight size={18} color={colors.textFaint} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
