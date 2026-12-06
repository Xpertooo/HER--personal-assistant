import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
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
  Bell,
  Lock,
  ChevronRight,
  Bot,
} from 'lucide-react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/fonts';
import { useAuth } from '@/lib/auth';
import { Screen, Badge } from '@/components/ui/primitives';

type WellnessRoute =
  | '/(tabs)/wellness/cycle'
  | '/(tabs)/wellness/medications'
  | '/(tabs)/wellness/hydration'
  | '/(tabs)/wellness/mood'
  | '/(tabs)/wellness/sleep'
  | '/(tabs)/wellness/skincare'
  | '/(tabs)/wellness/fitness'
  | '/(tabs)/wellness/mind'
  | '/(tabs)/wellness/journal'
  | '/(tabs)/wellness/planner'
  | '/(tabs)/wellness/dates'
  | '/(tabs)/wellness/finance'
  | '/(tabs)/wellness/assistant'
  | '/(tabs)/wellness/reminders';

interface WellnessModuleItem {
  key: string;
  title: string;
  desc: string;
  icon: typeof Flower2;
  color: string;
  route: WellnessRoute;
  badgeText: string;
  badgeTone: 'success' | 'primary' | 'info' | 'neutral';
}

const MODULES: WellnessModuleItem[] = [
  {
    key: 'cycle',
    title: 'Cycle & Period',
    desc: 'Period logs, symptoms & gentle cycle estimates',
    icon: Flower2,
    color: '#DE7E9C',
    route: '/(tabs)/wellness/cycle',
    badgeText: 'Private',
    badgeTone: 'primary',
  },
  {
    key: 'medications',
    title: 'Medications',
    desc: 'Doses, Taken/Skip/Snooze actions & adherence',
    icon: Pill,
    color: '#B39AE0',
    route: '/(tabs)/wellness/medications',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'hydration',
    title: 'Hydration',
    desc: 'Water goal, drink logs, intervals & quiet hours',
    icon: Droplets,
    color: '#8FA8D9',
    route: '/(tabs)/wellness/hydration',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'mood',
    title: 'Mood Tracker',
    desc: 'Daily emotional check-ins, intensity & trends',
    icon: Heart,
    color: '#E8A0B4',
    route: '/(tabs)/wellness/mood',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'sleep',
    title: 'Sleep & Rest',
    desc: 'Bedtime, wake time, rest quality & wind-down alert',
    icon: MoonStar,
    color: '#9B7BD1',
    route: '/(tabs)/wellness/sleep',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'skincare',
    title: 'Skincare & Rituals',
    desc: 'Morning/night checklists, routines & product shelf',
    icon: Sparkles,
    color: '#E5B366',
    route: '/(tabs)/wellness/skincare',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'fitness',
    title: 'Fitness & Movement',
    desc: 'Steps, workouts, personal goals & stretch alerts',
    icon: Dumbbell,
    color: '#7FB89B',
    route: '/(tabs)/wellness/fitness',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'mental',
    title: 'Mind & Calm',
    desc: 'Affirmations, 4-4-4 breathing & daily gratitude',
    icon: Brain,
    color: '#C65E82',
    route: '/(tabs)/wellness/mind',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'journal',
    title: 'Private Journal',
    desc: 'Face ID / Fingerprint protected personal reflections',
    icon: Lock,
    color: '#C65E82',
    route: '/(tabs)/wellness/journal',
    badgeText: 'Biometric',
    badgeTone: 'info',
  },
  {
    key: 'planner',
    title: 'Planner & Tasks',
    desc: 'To-dos, study & work tasks with recurring schedules',
    icon: ListTodo,
    color: '#8FA8D9',
    route: '/(tabs)/wellness/planner',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'dates',
    title: 'Important Dates',
    desc: 'Birthdays, appointments & event countdowns',
    icon: CalendarHeart,
    color: '#DE7E9C',
    route: '/(tabs)/wellness/dates',
    badgeText: 'Live',
    badgeTone: 'success',
  },
  {
    key: 'finance',
    title: 'Money & Budgets',
    desc: 'Expenses, monthly budgets, savings goals & wishlist',
    icon: Wallet,
    color: '#7FB89B',
    route: '/(tabs)/wellness/finance',
    badgeText: 'Private',
    badgeTone: 'primary',
  },
  {
    key: 'assistant',
    title: 'Daily Guide',
    desc: 'On-device daily summary & explicit AI privacy controls',
    icon: Bot,
    color: '#B39AE0',
    route: '/(tabs)/wellness/assistant',
    badgeText: 'On-Device',
    badgeTone: 'info',
  },
  {
    key: 'reminders',
    title: 'Reminders & Health Sync',
    desc: 'Lock-screen privacy, channels & HealthKit/Connect status',
    icon: Bell,
    color: '#DE7E9C',
    route: '/(tabs)/wellness/reminders',
    badgeText: 'Settings',
    badgeTone: 'primary',
  },
];

export default function WellnessHub() {
  const { colors, radius: r } = useTheme();
  const { profile } = useAuth();
  const router = useRouter();

  const cycleEnabled = profile?.cycle_enabled ?? true;
  const visibleModules = cycleEnabled ? MODULES : MODULES.filter((m) => m.key !== 'cycle');

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heading }]}>
          Wellness
        </Text>
        <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.body }]}>
          Every part of your routine, in one gentle place.
        </Text>
      </View>

      <View style={styles.grid}>
        {visibleModules.map((m) => (
          <Pressable
            key={m.key}
            onPress={() => router.push(m.route)}
            style={({ pressed }) => [
              styles.tile,
              {
                backgroundColor: colors.surface,
                borderRadius: r.lg,
                borderColor: colors.border,
              },
              pressed && { opacity: 0.86 },
            ]}>
            <View style={[styles.tileIcon, { backgroundColor: `${m.color}22` }]}>
              <m.icon size={22} color={m.color} strokeWidth={1.8} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.tileTitle, { color: colors.text }]}>{m.title}</Text>
              <Text style={[styles.tileDesc, { color: colors.textMuted }]} numberOfLines={2}>
                {m.desc}
              </Text>
            </View>
            <Badge text={m.badgeText} tone={m.badgeTone} />
            <ChevronRight size={18} color={colors.textFaint} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 4, marginTop: 4 },
  title: { fontSize: 28 },
  sub: { fontSize: 14, lineHeight: 20 },
  grid: { gap: 10, marginTop: 4 },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
  },
  tileIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: { fontFamily: fonts.bodyBold, fontSize: 15.5 },
  tileDesc: { fontFamily: fonts.body, fontSize: 12.5, marginTop: 2 },
});
