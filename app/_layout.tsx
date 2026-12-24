import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, usePathname, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  Inter_900Black,
} from '@expo-google-fonts/inter';
import {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from '@expo-google-fonts/space-grotesk';
import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
} from '@expo-google-fonts/bricolage-grotesque';
import { AuthProvider, useAuth } from '../lib/auth';
import { ThemeProvider, useTheme } from '../components/ThemeContext';
import { BootAnimation } from '../components/BootAnimation';
import { cancelAll as cancelReminders, onReminderTap } from '../lib/reminders';
import { identify, screen, track } from '../lib/analytics';
import { initMonitoring, setMonitoringUser } from '../lib/monitoring';
import { markFirstSeen } from '../lib/review';
import { checkInstallReferrer, setPendingInvite, takePendingInvite } from '../lib/invites';

// Before anything renders: crash reporting and the first-seen date for review timing.
initMonitoring();
markFirstSeen();

function InitialLayout() {
  const { user, isLoading } = useAuth();
  const { theme } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const [introPlayed, setIntroPlayed] = useState(false);

  // Analytics and crash reports are tied to the account id only (never name or email).
  useEffect(() => {
    if (isLoading) return;
    if (user) { identify(user.id, { onboarded: !!user.onboardingDone }); setMonitoringUser(user.id); }
    else setMonitoringUser(null);
  }, [user?.id, user?.onboardingDone, isLoading]);

  // One screen view per route change: which screens people actually use.
  const pathname = usePathname();
  useEffect(() => { if (pathname) screen(pathname); }, [pathname]);

  // Signed out: drop this account's reminders so the next person on this phone
  // doesn't get them. (Home schedules them again after the next sign-in.)
  useEffect(() => {
    if (!isLoading && !user) cancelReminders();
  }, [user, isLoading]);

  // Installed from an invite link? The Play Store hands the code over once.
  useEffect(() => { checkInstallReferrer(); }, []);

  // A waiting invite (from a link opened while signed out, or from the install) is
  // shown as soon as the person is signed in and onboarded.
  useEffect(() => {
    if (isLoading || !introPlayed || !user?.onboardingDone || segments[0] === 'c') return;
    takePendingInvite().then(code => { if (code) router.push(`/c/${code}` as any); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, introPlayed, user?.onboardingDone]);

  // Tapping a reminder opens Home on today's habits; a habit reminder highlights
  // that habit, and its "Mark done" button ticks it.
  useEffect(() => {
    if (isLoading || !user?.onboardingDone) return;
    return onReminderTap(tap => {
      track('reminder_opened', { habit: !!tap.focus, mark_done: tap.markDone });
      router.navigate({
        pathname: '/(tabs)',
        params: tap.focus ? { focus: tap.focus, markDone: tap.markDone ? '1' : '0', at: String(Date.now()) } : {},
      } as any);
    });
  }, [isLoading, user?.onboardingDone]);

  useEffect(() => {
    if (isLoading) return;
    const inAuth = segments[0] === '(auth)';
    const onOnboarding = segments[1] === 'onboarding';

    // An invite link opened before the person can accept it (signed out, or still
    // onboarding): keep the code, and bring them back to it once they're in.
    if (segments[0] === 'c' && (!user || !user.onboardingDone) && segments[1]) setPendingInvite(String(segments[1]));

    if (!user) {
      // Not logged in — land on the LOGIN screen. Returning users (the common
      // case after logout) see sign-in first; new users reach the guided
      // onboarding via the "New to Grittt? Get started" CTA on that screen.
      // Allow them to stay on any auth screen they navigated to manually.
      if (!inAuth) router.replace('/(auth)/login' as any);
      return;
    }

    // Logged in but onboarding not finished → force them through it.
    if (!user.onboardingDone) {
      if (!onOnboarding) router.replace('/(auth)/onboarding' as any);
      return;
    }

    // Logged in and onboarded → bounce out of any auth screen into the app.
    if (inAuth) router.replace('/(tabs)');
  }, [user, isLoading, segments]);

  // Hold the launch sequence until it has played AND auth has hydrated. Gating on
  // both means a cold start never flashes a spinner: if hydration is slower than
  // the animation the mark simply stays up, and if it's faster the animation
  // still gets to finish instead of being cut off mid-rise.
  if (!introPlayed || isLoading) {
    return <BootAnimation onDone={() => setIntroPlayed(true)} />;
  }
  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      {/* A stack, not a Slot: pushed screens (exercises, workout, coach, plans…)
          keep a history, so Back returns to the screen you came from instead of
          dropping to the first tab. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.bg } }} />
    </>
  );
}

function CountdownSplash({ daysLeft, onDone }: { daysLeft: number; onDone: () => void }) {
  const scale   = useRef(new Animated.Value(0.5)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, damping: 10, stiffness: 140 }),
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 350, useNativeDriver: true }),
        Animated.delay(1300),
        Animated.timing(opacity, { toValue: 0, duration: 350, useNativeDriver: true }),
      ]),
    ]).start(() => onDone());
  }, []);

  return (
    <View style={sp.root}>
      <Animated.View style={[sp.content, { opacity, transform: [{ scale }] }]}>
        <Text style={sp.number}>{daysLeft}</Text>
        <Text style={sp.label}>DAYS LEFT</Text>
      </Animated.View>
    </View>
  );
}

const sp = StyleSheet.create({
  root:    { flex: 1, backgroundColor: '#0D0D0D', alignItems: 'center', justifyContent: 'center' },
  content: { alignItems: 'center', gap: 14 },
  number:  { fontSize: 110, color: '#FFFFFF', fontFamily: 'Inter_900Black', letterSpacing: -6, lineHeight: 110 },
  label:   { fontSize: 11, color: 'rgba(255,255,255,0.45)', letterSpacing: 5, fontFamily: 'Inter_700Bold' },
});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Inter_900Black,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
  });

  // ready = fonts loaded + AsyncStorage checked
  const [ready, setReady]       = useState(false);
  const [daysLeft, setDaysLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!fontsLoaded) return;
    AsyncStorage.getItem('grittt_hawkeye_countdown')
      .then(raw => {
        if (raw) {
          try {
            const { end } = JSON.parse(raw) as { start: string; end: string };
            const endDate = new Date(end + 'T00:00:00');
            const now = new Date(); now.setHours(0, 0, 0, 0);
            const left = Math.round((endDate.getTime() - now.getTime()) / 86400000) + 1;
            if (left >= 1) setDaysLeft(left);
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, [fontsLoaded]);

  // Show nothing until both fonts and storage check are done
  if (!fontsLoaded || !ready) return null;

  // Countdown found — show splash, dismiss into app when done
  if (daysLeft !== null) {
    return <CountdownSplash daysLeft={daysLeft} onDone={() => setDaysLeft(null)} />;
  }

  return (
    <ThemeProvider>
      <AuthProvider>
        <InitialLayout />
      </AuthProvider>
    </ThemeProvider>
  );
}
