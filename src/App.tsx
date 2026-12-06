import React, { useState } from 'react';
import { Home, CalendarDays, Sparkles, Heart, User } from 'lucide-react';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { AuthProvider, useAuth } from '@/lib/auth';
import { Loading } from '@/components/ui/primitives';
import { AuthScreens } from '@/screens/AuthScreens';
import { OnboardingScreen } from '@/screens/OnboardingScreen';
import { HomeScreen } from '@/screens/HomeScreen';
import { CalendarScreen } from '@/screens/CalendarScreen';
import { WellnessHubScreen } from '@/screens/WellnessHubScreen';
import { LoveScreen } from '@/screens/LoveScreen';
import { ProfileScreen } from '@/screens/ProfileScreen';

type TabKey = 'home' | 'calendar' | 'wellness' | 'love' | 'profile';

function AppShell() {
  const { colors, radius } = useTheme();
  const { profile, loading } = useAuth();
  const [tab, setTab] = useState<TabKey>('home');
  const [wellnessModule, setWellnessModule] = useState<string | null>(null);

  const openWellnessModule = (moduleKey: string) => {
    setWellnessModule(moduleKey);
    setTab('wellness');
  };

  const renderContent = () => {
    if (loading) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-7 p-8">
          <div className="flex flex-col items-center gap-3.5">
            <div
              className="w-[84px] h-[84px] flex items-center justify-center shadow-md"
              style={{
                background: `linear-gradient(135deg, ${colors.primary}, ${colors.secondary})`,
                borderRadius: radius.xl,
              }}
            >
              <span className="font-heading text-[40px] font-bold text-white">H</span>
            </div>
            <span
              className="font-heading text-[30px] font-bold tracking-[3px]"
              style={{ color: colors.primaryDeep }}
            >
              HER.
            </span>
          </div>
          <Loading />
        </div>
      );
    }

    if (!profile) {
      return <AuthScreens />;
    }

    if (!profile.onboarded) {
      return <OnboardingScreen />;
    }

    return (
      <>
        <main className="flex-1 overflow-y-auto">
          {tab === 'home' && (
            <HomeScreen
              onOpenCalendar={() => setTab('calendar')}
              onOpenWellnessModule={openWellnessModule}
            />
          )}
          {tab === 'calendar' && <CalendarScreen />}
          {tab === 'wellness' && (
            <WellnessHubScreen
              activeModule={wellnessModule}
              onSelectModule={setWellnessModule}
            />
          )}
          {tab === 'love' && <LoveScreen />}
          {tab === 'profile' && <ProfileScreen />}
        </main>

        <nav
          className="shrink-0 border-t px-2 pt-2 pb-3 grid grid-cols-5"
          style={{
            backgroundColor: colors.tabBar,
            borderColor: colors.border,
          }}
        >
          {(
            [
              { key: 'home', label: 'Home', Icon: Home },
              { key: 'calendar', label: 'Calendar', Icon: CalendarDays },
              { key: 'wellness', label: 'Wellness', Icon: Sparkles },
              { key: 'love', label: 'Love', Icon: Heart },
              { key: 'profile', label: 'Profile', Icon: User },
            ] as const
          ).map(({ key, label, Icon }) => {
            const active = tab === key;
            const color = active ? colors.primaryDeep : colors.textFaint;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key !== 'wellness') setWellnessModule(null);
                  else if (tab === 'wellness') setWellnessModule(null);
                  setTab(key);
                }}
                className="flex flex-col items-center justify-center gap-1 py-1 cursor-pointer bg-transparent border-0"
              >
                <Icon size={21} color={color} strokeWidth={1.85} />
                <span className="text-[11px] font-semibold" style={{ color }}>
                  {label}
                </span>
              </button>
            );
          })}
        </nav>
      </>
    );
  };

  return (
    <div
      className="min-h-full w-full flex justify-center sm:py-4 sm:px-4"
      style={{ backgroundColor: colors.backgroundAlt }}
    >
      <div
        className="w-full max-w-[460px] h-dvh sm:h-[calc(100dvh-2rem)] flex flex-col overflow-hidden sm:border sm:shadow-xl sm:rounded-[28px]"
        style={{
          backgroundColor: colors.background,
          borderColor: colors.border,
        }}
      >
        {renderContent()}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </ThemeProvider>
  );
}
