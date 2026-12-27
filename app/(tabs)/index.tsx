import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DarkBackground } from '../../components/DarkBackground';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/auth';
import { useReminderSync } from '../../lib/useReminders';
import { ReminderPrompt } from '../../components/ReminderPrompt';
import { HabitReminderSheet } from '../../components/reminders/HabitReminderSheet';
import { clockLabel, useHabitReminders } from '../../lib/habitReminders';
import { BuddyNewsBanner } from '../../components/challenges/BuddyNewsBanner';
import { PlanHomeCard } from '../../components/plans/PlanHomeCard';
import { useOpenPlan } from '../../components/plans/useOpenPlan';
import { FitPlanHomeCard } from '../../components/fitplan/FitPlanHomeCard';
import { useFitPlan } from '../../lib/useFitPlan';
import { artFor } from '../../components/plans/planArt';
import { planEvents } from '../../lib/planEvents';
import { usePlanHabitsMixed } from '../../lib/planPrefs';
import { track, useFeatureFlag } from '../../lib/analytics';
import { celebrateWin } from '../../lib/review';
import { habits, Task, tasks, today, toDateStr, CONTROL_PRESETS, challenges } from '../../lib/api';
import { LoadingScreen } from '../../components/LoadingScreen';
import { ErrorState } from '../../components/ErrorState';
import Svg, { Circle, G } from 'react-native-svg';
import { DaySelector } from '../../components/DaySelector';
import { DateSwipe, useDateNav } from '../../components/DateSwipe';
import { useTheme } from '../../components/ThemeContext';
import { GlyphIcon } from '../../components/art/GlyphIcon';
import { EmptyArt } from '../../components/art/Spot';
import { GlyphName } from '../../components/art/glyphs';

// CONTROL_PRESETS (lib/api) carries emoji; the picker draws kit glyphs instead,
// since emoji render differently on every phone.
const PRESET_GLYPHS: Record<string, GlyphName> = {
  'Cigarettes': 'flame', 'Alcohol': 'glass', 'Masturbation': 'shield',
  'Instagram / Reels': 'phone', 'Gambling': 'chart', 'Junk Food': 'burger',
  'Social Media': 'phone', 'Caffeine': 'bolt',
};
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { DayCompleteCelebration } from '../../components/DayCompleteCelebration';
import { VoiceChat } from '../../components/voice/VoiceChat';
import { isVoiceAvailable } from '../../components/voice/speech';
import Constants, { ExecutionEnvironment } from 'expo-constants';

// Evaluated once: false in every build without GRITTT_VOICE=1 (see app.config.js).
const VOICE = isVoiceAvailable();
// Expo Go has no speech recognizer, but the check-in still works typed — the coach
// talks, you type. Lets the conversation be tested on an iPhone without a dev build.
const TYPED_VOICE_IN_EXPO_GO = __DEV__ && Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

type HabitType = 'build' | 'control';
type TimeSlot  = 'morning' | 'afternoon' | 'evening' | 'night' | 'allday';
type HabitWithStatus = Task & { done: boolean; yFailed: boolean; streak: number; count: number | null };

const TIME_SLOTS: { key: TimeSlot; label: string; color: string }[] = [
  { key: 'morning',   label: 'MORNING',   color: '#F59E0B' },
  { key: 'afternoon', label: 'AFTERNOON', color: '#3B82F6' },
  { key: 'evening',   label: 'EVENING',   color: '#F97316' },
  { key: 'night',     label: 'NIGHT',     color: '#8B5CF6' },
  { key: 'allday',    label: 'ALL DAY',   color: '#EF4444' },
];

function shiftDate(base: string, days: number): string {
  const d = new Date(base + 'T00:00:00'); d.setDate(d.getDate() + days);
  return toDateStr(d);
}

function toughnessColor(score: number, isDark: boolean): string {
  if (score <= 3) return isDark ? '#34C759' : '#16A34A';
  if (score <= 6) return '#F59E0B';
  return '#EF4444';
}

const TOUGHNESS_OPTIONS = [1,2,3,4,5,6,7,8,9,10];

// Discipline score derived purely from the current checklist — mirrors the
// server's /discipline/day formula. Deriving it from habitList (instead of a
// separately-fetched score) means the gauge always matches what's checked and
// can never be clobbered back to 0 by a racing fetch.
function computeOverall(list: HabitWithStatus[]): number {
  const w = (arr: HabitWithStatus[]) => arr.reduce((s, h) => s + Math.max(Number(h.score) || 1, 1), 0);
  const build   = list.filter(h => h.category !== 'control');
  const control = list.filter(h => h.category === 'control');
  const bTotal = w(build);   const bDone = w(build.filter(h => h.done));
  const cTotal = w(control); const cDone = w(control.filter(h => h.done));
  const bScore = bTotal > 0 ? Math.round((bDone / bTotal) * 100) : 0;
  const cScore = cTotal > 0 ? Math.round((cDone / cTotal) * 100) : 0;
  if (control.length === 0) return bScore;
  if (build.length === 0)   return cScore;
  return Math.round(bScore * 0.6 + cScore * 0.4);
}

export default function HabitsScreen() {
  const { token } = useAuth();
  const { theme } = useTheme();
  const [selectedDate, setSelectedDate] = useState(today());
  const { goPrev, goNext, canPrev, canNext } = useDateNav(selectedDate, setSelectedDate);
  const [activeTab, setActiveTab]       = useState<HabitType>('build');
  const [tabContainerW, setTabContainerW] = useState(0);
  const tabAnim = useRef(new Animated.Value(0)).current; // 0 = build (left), 1 = control (right)

  function switchTab(tab: HabitType) {
    setActiveTab(tab);
    Animated.spring(tabAnim, {
      toValue: tab === 'build' ? 0 : 1,
      useNativeDriver: false,
      damping: 18,
      stiffness: 220,
      mass: 0.8,
    }).start();
  }
  const [habitList, setHabitList]       = useState<HabitWithStatus[]>([]);
  const [challengeNames, setChallengeNames] = useState<Set<string>>(new Set());
  const [loading, setLoading]           = useState(true);
  const [loadError, setLoadError]       = useState(false);
  const [refreshing, setRefreshing]     = useState(false);
  const [timeSlot, setTimeSlot]         = useState<TimeSlot>('morning');
  const [showAdd, setShowAdd]           = useState(false);
  const [newName, setNewName]           = useState('');
  const [newType, setNewType]           = useState<HabitType>('build');
  const [newScore, setNewScore]         = useState(5);
  const [newTrackCount, setNewTrackCount] = useState(false);
  const [newUnit, setNewUnit]           = useState('');
  const [newDays, setNewDays]           = useState<number[]>([0,1,2,3,4,5,6]);
  const [adding, setAdding]             = useState(false);
  const [detailHabit, setDetailHabit]   = useState<HabitWithStatus | null>(null);
  const [reminderHabit, setReminderHabit] = useState<HabitWithStatus | null>(null);
  const habitTimes = useHabitReminders();
  // A habit reminder opens Home with ?focus=<habit id> (and &markDone=1 from its button).
  const reminderParams = useLocalSearchParams<{ focus?: string; markDone?: string; at?: string }>();
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const handledReminder = useRef<string | null>(null);
  const [showVoice, setShowVoice]       = useState(false);

  // Control habit Y-pressed tracking (local — lost on refresh, persists during session)
  const [yPressedIds, setYPressedIds]   = useState<Set<string>>(new Set());

  // Count input modal state
  const [countHabit, setCountHabit]     = useState<HabitWithStatus | null>(null);
  const [countInput, setCountInput]     = useState('');
  const [countIsY,   setCountIsY]       = useState(false); // true = Y-press (failed), false = N/build

  const isToday = selectedDate === today();
  // Set by the completion handlers so the day-complete celebration only fires from
  // a user action — never from loading or refreshing an already-complete day.
  const justCompleted = useRef(false);

  async function load(date: string) {
    if (!token) return;
    try {
      const [taskList, statusList] = await Promise.all([
        tasks.list(token),
        habits.allStatus(token, date),
      ]);
      const statusMap = new Map(statusList.map(s => [s.id, s]));
      const merged = taskList
        .filter(t => !t.archived_at)
        .map(t => ({
          ...t,
          done:    statusMap.get(t.id)?.done    ?? false,
          yFailed: statusMap.get(t.id)?.yFailed ?? false,
          streak:  statusMap.get(t.id)?.streak  ?? 0,
          count:   statusMap.get(t.id)?.count   ?? null,
        }));
      setHabitList(merged);
      setLoadError(false);
    } catch (err: any) { setLoadError(true); }

    // Challenges fetched separately so a slow or failing /challenges call
    // can never block the habits screen from rendering. Yellow borders just
    // light up once this resolves.
    challenges.list(token)
      .then(challengeList => {
        const activeChallengeTitles = new Set(
          challengeList
            .filter(c => c.status === 'active')
            .map(c => c.title.trim().toLowerCase())
        );
        setChallengeNames(activeChallengeTitles);
      })
      .catch(() => {});
  }

  useEffect(() => { load(selectedDate).finally(() => setLoading(false)); }, [token, selectedDate]);
  // Plans add, rename and archive habits from their own screens; reload when they do.
  useEffect(() => planEvents.on(() => { load(selectedDate); }), [token, selectedDate]);
  useEffect(() => { setYPressedIds(new Set()); }, [selectedDate]);

  // Refresh whenever we come back to this screen — e.g. after joining a
  // challenge on the GRIND tab, so the new habit shows up immediately.
  useFocusEffect(
    useCallback(() => { load(selectedDate); }, [token, selectedDate])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true); await load(selectedDate); setRefreshing(false);
  }, [token, selectedDate]);

  // Long-press a habit → quick Edit / Delete menu (works for build + control rows).
  function handleHabitMenu(habit: HabitWithStatus) {
    const t = habitTimes[habit.id];
    const reminderItem = { text: t ? `Reminder · ${clockLabel(t)}` : 'Set a reminder', onPress: () => setReminderHabit(habit) };
    // A plan habit is edited and removed through its plan, which keeps its history honest.
    if (habit.plan_id) {
      Alert.alert(habit.name, 'This is part of your plan. Edit or remove it there.', [
        reminderItem,
        { text: 'Open plan', onPress: () => router.push(`/plan/${habit.plan_id}` as any) },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert(habit.name, 'What would you like to do?', [
      reminderItem,
      { text: 'Edit', onPress: () => setDetailHabit(habit) },
      { text: 'Delete', style: 'destructive', onPress: () => confirmDeleteHabit(habit) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  function confirmDeleteHabit(habit: HabitWithStatus) {
    Alert.alert(
      'Delete habit?',
      `"${habit.name}" will be removed from your list. Your past completions are kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            if (!token) return;
            setHabitList(l => l.filter(h => h.id !== habit.id)); // optimistic removal
            try {
              await tasks.delete(token, habit.id);
            } catch (err: any) {
              Alert.alert('Could not delete', err?.message ?? 'Delete failed.');
              load(selectedDate); // restore from server on failure
            }
          },
        },
      ]
    );
  }

  async function toggleHabit(habit: HabitWithStatus) {
    if (!token || !isToday) return;

    // If habit tracks count, open the count modal instead of toggling directly
    if (habit.track_count && !habit.done) {
      setCountHabit(habit);
      setCountInput('');
      return;
    }

    const nowDone = !habit.done;

    // Optimistic UI
    justCompleted.current = true;
    setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: nowDone, count: nowDone ? h.count : null } : h));

    try {
      if (nowDone) {
        await habits.complete(token, habit.name, habit.id, undefined, undefined, selectedDate);
        track('habit_logged', { kind: 'build', in_plan: !!habit.plan_id, today: isToday });
      }
      else await habits.uncomplete(token, habit.name, selectedDate);
      // The gauge derives its score from habitList (updated optimistically above),
      // so there's nothing to refetch here — load() reconciles with the server.
    } catch (err: any) {
      setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: habit.done } : h));
      Alert.alert('Error', err.message);
    }
  }

  async function handleControlN(habit: HabitWithStatus) {
    if (!token || !isToday) return;
    const wasY = yPressedIds.has(habit.id);
    setYPressedIds(prev => { const s = new Set(prev); s.delete(habit.id); return s; });
    if (habit.done) return; // already N-selected

    // Clear count — N means controlled (0 violations), so any Y-entered count is wiped
    justCompleted.current = true;
    setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: true, yFailed: false, count: null } : h));

    try {
      await habits.complete(token, habit.name, habit.id, undefined, undefined, selectedDate);
      // The gauge derives its score from habitList (updated optimistically above),
      // so there's nothing to refetch here — load() reconciles with the server.
    } catch (err: any) {
      setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: false } : h));
      if (wasY) setYPressedIds(prev => new Set([...prev, habit.id]));
      Alert.alert('Error', err.message);
    }
  }

  async function handleControlY(habit: HabitWithStatus) {
    if (!token || !isToday) return;

    // track_count habits → open count modal so the user can log how many
    if (habit.track_count) {
      setCountHabit(habit);
      setCountIsY(true);
      setCountInput('');
      return;
    }

    // Non-count control habits: mark Y locally, uncomplete if was N
    setYPressedIds(prev => new Set([...prev, habit.id]));
    if (!habit.done && !habit.yFailed) return; // already unanswered

    setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: false, yFailed: false } : h));

    try {
      await habits.uncomplete(token, habit.name, selectedDate);
      // The gauge derives its score from habitList (updated optimistically above),
      // so there's nothing to refetch here — load() reconciles with the server.
    } catch (err: any) {
      setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: true, yFailed: false } : h));
      setYPressedIds(prev => { const s = new Set(prev); s.delete(habit.id); return s; });
      Alert.alert('Error', err.message);
    }
  }

  async function submitCount() {
    if (!token || !countHabit) return;
    const raw = countInput.trim();
    const num = raw === '' ? 0 : Number(raw);
    if (Number.isNaN(num) || num < 0) { Alert.alert('Invalid', 'Enter a non-negative number.'); return; }

    const habit  = countHabit;
    const isY    = countIsY;
    setCountHabit(null);
    setCountIsY(false);

    if (isY) {
      // Y path: store count as a "failed" completion — no discipline point
      setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: false, yFailed: true, count: num } : h));
      try {
        await habits.complete(token, habit.name, habit.id, num, true, selectedDate); // failed=true
        // Optimistic score already applied above; skip the refetch (see toggleHabit).
      } catch (err: any) {
        setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: false, yFailed: false, count: null } : h));
        Alert.alert('Error', err.message);
      }
    } else {
      // N / build path: normal completion
      justCompleted.current = true;
      setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: true, yFailed: false, count: num } : h));
      try {
        await habits.complete(token, habit.name, habit.id, num, undefined, selectedDate);
        // Optimistic score already applied above; skip the refetch (see toggleHabit).
      } catch (err: any) {
        setHabitList(l => l.map(h => h.id === habit.id ? { ...h, done: false, count: null } : h));
        Alert.alert('Error', err.message);
      }
    }
  }

  async function addHabit() {
    if (!token || !newName.trim()) return;
    setAdding(true);
    try {
      const isControl = newType === 'control';
      const task = await tasks.create(token, {
        name: newName.trim(),
        category: newType,
        score: newScore,
        days: newDays,
        trackCount: isControl ? true : newTrackCount,
        countUnit: (isControl || newTrackCount) ? (newUnit.trim() || null) : null,
      });
      setHabitList(l => [...l, { ...task, done: false, yFailed: false, streak: 0, count: null }]);
      setShowAdd(false);
      // Land on the tab the habit was actually created in. Without this, picking a
      // type in the sheet that differs from the current tab creates the habit off
      // screen and it reads as if nothing happened.
      switchTab(newType);
      // newType is not reset here — the FAB reseeds it from the active tab on open.
      setNewName(''); setNewScore(5);
      setNewTrackCount(false); setNewUnit(''); setNewDays([0,1,2,3,4,5,6]);
    } catch (err: any) { Alert.alert('Error', err.message); }
    finally { setAdding(false); }
  }

  const buildHabits   = habitList.filter(h => h.category !== 'control');
  const controlHabits = habitList.filter(h => h.category === 'control');
  const isControl     = activeTab === 'control';
  const visibleHabits = isControl ? controlHabits : buildHabits;
  // Plan habits: their own section by default, or mixed in (with a tag) if the user chose that.
  const openPlan = useOpenPlan();
  const fit = useFitPlan();
  // Voice ships in the build but is switched on remotely (PostHog flag 'voice-checkin'),
  // so it can roll out gradually and be turned off without an app update.
  // Development builds always show it, for testing.
  const voiceFlag = useFeatureFlag('voice-checkin', false);
  const voiceOn = (VOICE && (__DEV__ || voiceFlag)) || TYPED_VOICE_IN_EXPO_GO;
  const plansMixed = usePlanHabitsMixed();
  const planArt = artFor(openPlan?.goal_family);
  const planVisible = visibleHabits.filter(h => !!h.plan_id);
  const listed = plansMixed ? visibleHabits : visibleHabits.filter(h => !h.plan_id);
  const slotColor     = TIME_SLOTS.find(t => t.key === timeSlot)?.color ?? '#FFFFFF';

  const overallScore  = useMemo(() => computeOverall(habitList), [habitList]);
  const totalDone     = habitList.filter(h => h.done).length;

  // ── Day-complete celebration ──────────────────────────────────────────────
  // Fires the fanfare + score animation the instant the user's own action
  // completes the day (every task done). Gated on `justCompleted` so it never
  // fires just from loading/refreshing an already-complete day — but it does
  // replay if you re-complete (uncheck, then recheck the last task).
  const allTasksDone  = habitList.length > 0 && habitList.every(h => h.done);
  const [celebrateScore, setCelebrateScore] = useState<number | null>(null);
  useEffect(() => {
    if (isToday && allTasksDone && justCompleted.current) {
      setCelebrateScore(overallScore || 100);
      track('day_completed', { habits: habitList.length });
      celebrateWin('day_completed');
    }
    justCompleted.current = false; // consume the flag every render
  }, [allTasksDone, isToday, overallScore]);

  const router = useRouter();

  // Reminders follow today's habits: logging one cancels today's nudge, and an
  // open streak turns tonight's into a streak alert. Only today's list counts.
  const { resync: resyncReminders } = useReminderSync(habitList, isToday && !loading && !loadError);

  // Opened from a habit reminder: show that habit, glow it, and tick it if they
  // pressed "Mark done". Each tap is handled once (keyed by its timestamp).
  useEffect(() => {
    const id = reminderParams.focus;
    const key = `${id}:${reminderParams.at}`;
    if (!id || loading || !isToday || handledReminder.current === key) return;
    const habit = habitList.find(h => h.id === id);
    if (!habit) return;
    handledReminder.current = key;
    const tab: HabitType = habit.category === 'control' ? 'control' : 'build';
    if (tab !== activeTab) switchTab(tab);
    setHighlightId(id);
    const t = setTimeout(() => setHighlightId(null), 2800);
    if (reminderParams.markDone === '1' && !habit.done && habit.category !== 'control' && !habit.track_count) {
      toggleHabit(habit);
    }
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminderParams.focus, reminderParams.at, loading, isToday, habitList.length]);

  if (loading) return <LoadingScreen />;

  return (
    <DarkBackground><SafeAreaView style={s.safe} edges={['top']}>

      {/* ── Top bar ── */}
      <View style={s.topBar}>
        <View style={{ flex: 1 }}>
          <Text style={[s.modeEyebrow, { color: theme.textTertiary, fontFamily: 'Inter_700Bold' }]}>
            DISCIPLINE MODE
          </Text>
          <Text style={[s.modeTitle, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
            LOCK IN
          </Text>
        </View>
        {/* Lime glyph on a dark card, matching the settings button beside it. This
            was a theme.inverse disc, which in dark mode is lime on cream — about
            1.3:1, so the icon all but vanished. Lime reads cleanly on the card, and
            two matching buttons look deliberate where a cream slab did not. */}
        <TouchableOpacity
          style={[s.sparkleBtn, { backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border }]}
          onPress={() => router.push('/(tabs)/ai')}
          activeOpacity={0.85}
        >
          <Ionicons name="sparkles" size={16} color={theme.accent} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.iconBtn, { backgroundColor: theme.card, borderColor: theme.border }]}
          onPress={() => router.push('/(tabs)/profile')}
          activeOpacity={0.7}
        >
          <Ionicons name="settings-outline" size={16} color={theme.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* ── Top bar row 2: dates ── */}
      <View style={s.datesRow}>
        <DaySelector selectedDate={selectedDate} onSelect={setSelectedDate} />
      </View>

      <DateSwipe onPrev={goPrev} onNext={goNext} canPrev={canPrev} canNext={canNext}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />}
      >
        {/* Gauge + status */}
        <ArcGauge value={overallScore} theme={theme} />
        <View style={s.momentumWrap}>
          <MomentumPill score={overallScore} theme={theme} />
        </View>

        <BuddyNewsBanner theme={theme} />
        <ReminderPrompt theme={theme} onEnabled={resyncReminders} />

        <FitPlanHomeCard theme={theme} state={fit.state} today={fit.today} />
        <PlanHomeCard theme={theme} plan={openPlan} />

        {/* ── The Mirror entry card ── */}
        <Pressable
          onPress={() => router.push('/(tabs)/mirror' as any)}
          style={({ pressed }) => ({
            marginHorizontal: 16,
            marginBottom: 22,
            borderRadius: 24,
            backgroundColor: '#14110D',
            paddingVertical: 20,
            paddingHorizontal: 20,
            overflow: 'hidden',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            borderWidth: 1,
            borderColor: theme.accent + '33',
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="sparkles" size={12} color={theme.accent} />
              <Text style={{ fontFamily: 'SpaceGrotesk_600SemiBold', fontSize: 10, letterSpacing: 2, color: theme.accent }}>THE MIRROR · PREMIUM</Text>
            </View>
            <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22, lineHeight: 26, color: '#F5F2E9', marginTop: 10 }}>See who you’re becoming</Text>
            <Text style={{ fontFamily: 'Inter_500Medium', fontSize: 12.5, color: '#F5F2E9', opacity: 0.6, marginTop: 5 }}>one tap → your reflection</Text>
          </View>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: theme.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="arrow-forward" size={20} color="#14110D" />
          </View>
        </Pressable>

        {/* ── BUILD / CONTROL segmented control ── */}
        <View
          style={[s.segmented, { backgroundColor: theme.surface }]}
          onLayout={e => setTabContainerW(e.nativeEvent.layout.width)}
        >
          {tabContainerW > 0 && (
            <Animated.View
              // cardElevated, not card: the pill sits on top of a `surface` wash,
              // and `card` is darker than that wash on the carbon ground — the
              // active segment read as a hole punched in the track rather than a
              // raised pill. The border carries the edge on dark, where the pill's
              // drop shadow is invisible.
              style={[s.segmentedPill, {
                backgroundColor: theme.cardElevated,
                borderWidth: 1,
                borderColor: theme.border,
                width: (tabContainerW - 8) / 2,
                transform: [{
                  translateX: tabAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, (tabContainerW - 8) / 2],
                  }),
                }],
              }]}
            />
          )}
          <TouchableOpacity style={s.segmentedBtn} onPress={() => switchTab('build')} activeOpacity={0.8}>
            <Text style={[s.segmentedText, {
              color: activeTab === 'build' ? theme.text : theme.textSecondary,
              fontFamily: 'Inter_900Black',
            }]}>BUILD</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.segmentedBtn} onPress={() => switchTab('control')} activeOpacity={0.8}>
            <Text style={[s.segmentedText, {
              color: activeTab === 'control' ? theme.text : theme.textSecondary,
              fontFamily: 'Inter_900Black',
            }]}>CONTROL</Text>
          </TouchableOpacity>
        </View>

        {/* Stats row: X / Y DONE  |  +N SCORE */}
        <View style={s.statRow}>
          <Text style={[s.statLeft, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
            {listed.filter(h => h.done).length} / {listed.length} DONE
          </Text>
          <Text style={[s.statRight, { color: theme.textTertiary, fontFamily: 'Inter_700Bold' }]}>
            +{visibleHabits.filter(h => h.done && !h.plan_id).reduce((a, h) => a + (h.score || 1), 0)} SCORE
          </Text>
        </View>

        {/* Habit list */}
        {loadError && habitList.length === 0 ? (
          <ErrorState
            message="Couldn't load your habits."
            onRetry={() => { setLoading(true); load(selectedDate).finally(() => setLoading(false)); }}
          />
        ) : listed.length === 0 && planVisible.length === 0 ? (
          <EmptyArt
            glyph={isControl ? 'shield' : 'target'}
            color={theme.accent}
            title={isControl ? 'No control habits yet' : 'No build habits yet'}
            body={isControl
              ? "Name one thing you're cutting out. Tap + to add it."
              : "Pick one thing you'll do every day. Tap + to add it."}
            textColor={theme.text}
            subColor={theme.textSecondary}
          />
        ) : (
          <>
            {listed.map(habit => (
            <HabitRow
              key={habit.id}
              habit={habit}
              theme={theme}
              canToggle={isToday}
              isControl={isControl}
              ySelected={isControl ? (habit.yFailed || yPressedIds.has(habit.id)) : false}
              fromChallenge={challengeNames.has(habit.name.trim().toLowerCase())}
              planColor={habit.plan_id ? planArt.color : undefined}
              onToggle={isControl ? undefined : () => toggleHabit(habit)}
              onPressN={isControl ? () => handleControlN(habit) : undefined}
              onPressY={isControl ? () => handleControlY(habit) : undefined}
              onInfo={() => setDetailHabit(habit)}
              onLongPress={() => handleHabitMenu(habit)}
              reminderLabel={habitTimes[habit.id] ? clockLabel(habitTimes[habit.id]) : undefined}
              highlight={highlightId === habit.id}
            />
            ))}
            {!plansMixed && planVisible.length > 0 && (
              <View style={[s.planSection, { borderColor: planArt.color + '55' }]}>
                <Pressable
                  onPress={() => openPlan && router.push(`/plan/${openPlan.id}` as any)}
                  style={s.planSectionHead}
                >
                  <View style={[s.planDot, { backgroundColor: planArt.color }]} />
                  <Text style={[s.planSectionTitle, { color: planArt.color }]} numberOfLines={1}>
                    {(openPlan?.title ?? 'Your plan').toUpperCase()}
                  </Text>
                  <Text style={[s.planSectionCount, { color: theme.textTertiary }]}>
                    {planVisible.filter(h => h.done).length}/{planVisible.length} TODAY
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color={theme.textTertiary} />
                </Pressable>
                {planVisible.map(habit => (
            <HabitRow
              key={habit.id}
              habit={habit}
              theme={theme}
              canToggle={isToday}
              isControl={isControl}
              ySelected={isControl ? (habit.yFailed || yPressedIds.has(habit.id)) : false}
              fromChallenge={challengeNames.has(habit.name.trim().toLowerCase())}
              planColor={habit.plan_id ? planArt.color : undefined}
              onToggle={isControl ? undefined : () => toggleHabit(habit)}
              onPressN={isControl ? () => handleControlN(habit) : undefined}
              onPressY={isControl ? () => handleControlY(habit) : undefined}
              onInfo={() => setDetailHabit(habit)}
              onLongPress={() => handleHabitMenu(habit)}
              reminderLabel={habitTimes[habit.id] ? clockLabel(habitTimes[habit.id]) : undefined}
              highlight={highlightId === habit.id}
            />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
      </DateSwipe>

      <HabitReminderSheet habit={reminderHabit} theme={theme} onClose={() => setReminderHabit(null)} onSaved={resyncReminders} />

      {/* Habit Detail Modal */}
      {detailHabit && (
        <HabitDetailModal
          habit={detailHabit}
          token={token!}
          userId={undefined}
          theme={theme}
          onClose={() => setDetailHabit(null)}
          onChanged={() => { setDetailHabit(null); load(selectedDate); }}
        />
      )}

      {/* Floating + button — lime disc with ink plus. It used to be theme.text with
          a hardcoded #FFFFFF glyph, which in dark mode is a white plus on a cream
          disc. Lime is also the right call on its own terms: this is the screen's
          primary action, and accent is the token for exactly that. */}
      <View style={s.fabRow} pointerEvents="box-none">
        {/* Voice check-in: the coach asks, you answer out loud. Today only —
            logging is disabled on past days everywhere else on this screen too. */}
        {voiceOn && isToday && (
          <TouchableOpacity
            style={[s.fabMic, { backgroundColor: theme.card, borderColor: theme.accent + '66' }]}
            onPress={() => setShowVoice(true)}
            activeOpacity={0.85}
            accessibilityLabel="Start a voice check-in"
          >
            <Ionicons name="mic" size={22} color={theme.accent} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[s.fab, { backgroundColor: theme.accent }]}
          // Default the sheet to the tab being viewed. It used to always open on
          // 'build', so adding from the Control tab silently filed the habit under
          // Build unless you noticed the type picker.
          onPress={() => { setNewType(activeTab); setShowAdd(true); }}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={28} color={theme.accentText} />
        </TouchableOpacity>
      </View>

      {voiceOn && token && (
        <VoiceChat
          visible={showVoice}
          token={token}
          date={selectedDate}
          theme={theme}
          onClose={() => setShowVoice(false)}
          onApplied={() => { justCompleted.current = true; load(selectedDate); }}
        />
      )}

      {/* Add Habit Modal */}
      <Modal visible={showAdd} animationType="slide" presentationStyle="pageSheet">
        <View style={[s.modal, { backgroundColor: theme.bg }]}>
          <View style={[s.modalHandle, { backgroundColor: theme.border }]} />
          <View style={[s.modalHeader, { borderBottomColor: theme.border }]}>
            <Text style={[s.modalTitle, { color: theme.text, fontFamily: 'Inter_900Black' }]}>NEW HABIT</Text>
            <TouchableOpacity onPress={() => { setShowAdd(false); setNewName(''); }}>
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={s.modalBody}>
            {/* Type toggle */}
            <Text style={[s.fieldLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>TYPE</Text>
            <View style={[s.typeToggle, { backgroundColor: theme.surface }]}>
              {(['build', 'control'] as HabitType[]).map(t => (
                <TouchableOpacity
                  key={t}
                  style={[s.typeBtn, newType === t && { backgroundColor: theme.tabActiveBg }]}
                  onPress={() => setNewType(t)}
                >
                  <Text style={[s.typeBtnText, { color: newType === t ? theme.tabActiveText : theme.textSecondary, fontFamily: 'Inter_900Black' }]}>
                    {t.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Control presets — shown only for control type */}
            {newType === 'control' && (
              <>
                <Text style={[s.fieldLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>QUICK PICK</Text>
                <View style={s.presetGrid}>
                  {CONTROL_PRESETS.map(p => {
                    const active = newName.trim().toLowerCase() === p.name.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={p.name}
                        style={[s.presetChip, {
                          borderColor: active ? theme.text : theme.border,
                          backgroundColor: active ? theme.text : 'transparent',
                        }]}
                        onPress={() => { setNewName(p.name); setNewUnit(p.unit); }}
                        activeOpacity={0.7}
                      >
                        <GlyphIcon
                          name={PRESET_GLYPHS[p.name] ?? 'shield'}
                          color="#E84A4A"
                          size={15}
                          inkColor={active ? theme.bg : theme.textSecondary}
                        />
                        <Text style={[s.presetText, {
                          color: active ? theme.bg : theme.textSecondary,
                          fontFamily: 'Inter_700Bold',
                        }]}>{p.name.toUpperCase()}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            <Text style={[s.fieldLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>HABIT NAME</Text>
            <TextInput
              style={[s.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface, fontFamily: 'Inter_500Medium' }]}
              value={newName}
              onChangeText={setNewName}
              placeholder={newType === 'build' ? 'e.g. MORNING RUN' : 'e.g. NO CIGARETTES'}
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="characters"
            />

            {/* Track count: auto-on for control, optional for build */}
            {newType === 'build' && (
              <TouchableOpacity
                style={[s.trackToggle, { borderColor: theme.border }]}
                onPress={() => setNewTrackCount(v => !v)}
                activeOpacity={0.7}
              >
                <View style={[s.trackCheckbox, {
                  backgroundColor: newTrackCount ? theme.text : 'transparent',
                  borderColor: newTrackCount ? theme.text : theme.border,
                }]}>
                  {newTrackCount && <Ionicons name="checkmark" size={11} color={theme.bg} />}
                </View>
                <Text style={[s.trackLabel, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>TRACK COUNT</Text>
                <Text style={[s.trackHint, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
                  e.g. glasses of water, pages read
                </Text>
              </TouchableOpacity>
            )}

            {(newType === 'control' || newTrackCount) && (
              <>
                <Text style={[s.fieldLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>UNIT (OPTIONAL)</Text>
                <TextInput
                  style={[s.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface, fontFamily: 'Inter_500Medium' }]}
                  value={newUnit}
                  onChangeText={setNewUnit}
                  placeholder={newType === 'control' ? 'cigarettes, drinks, minutes...' : 'glasses, pages, reps...'}
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="none"
                />
              </>
            )}

            <Text style={[s.fieldLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>DAYS</Text>
            <View style={s.daysRow}>
              {['M','T','W','T','F','S','S'].map((label, i) => {
                const active = newDays.includes(i);
                return (
                  <TouchableOpacity
                    key={i}
                    style={[s.dayChip, {
                      backgroundColor: active ? theme.text : 'transparent',
                      borderColor: active ? theme.text : theme.border,
                    }]}
                    onPress={() => setNewDays(prev =>
                      prev.includes(i) ? prev.filter(d => d !== i) : [...prev, i]
                    )}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.dayChipText, {
                      color: active ? theme.bg : theme.textSecondary,
                      fontFamily: 'Inter_900Black',
                    }]}>{label}</Text>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                style={[s.dayAllBtn, {
                  backgroundColor: newDays.length === 7 ? theme.text : 'transparent',
                  borderColor: newDays.length === 7 ? theme.text : theme.border,
                }]}
                onPress={() => setNewDays(newDays.length === 7 ? [] : [0,1,2,3,4,5,6])}
                activeOpacity={0.7}
              >
                <Text style={[s.dayChipText, {
                  color: newDays.length === 7 ? theme.bg : theme.textSecondary,
                  fontFamily: 'Inter_900Black',
                }]}>ALL</Text>
              </TouchableOpacity>
            </View>

            <Text style={[s.fieldLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
              TOUGHNESS — <Text style={{ color: toughnessColor(newScore, theme.isDark) }}>{newScore}/10</Text>
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.scoreScroll}>
              {TOUGHNESS_OPTIONS.map(n => {
                const active = newScore === n;
                const col = toughnessColor(n, theme.isDark);
                return (
                  <TouchableOpacity
                    key={n}
                    style={[s.scoreChip, {
                      borderColor: active ? col : theme.border,
                      backgroundColor: active ? col + '20' : theme.surface,
                    }]}
                    onPress={() => setNewScore(n)}
                  >
                    <Text style={[s.scoreChipText, { color: active ? col : theme.textSecondary, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                      {n}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              style={[s.submitBtn, { backgroundColor: theme.tabActiveBg, opacity: (!newName.trim() || adding) ? 0.4 : 1 }]}
              onPress={addHabit}
              disabled={!newName.trim() || adding}
            >
              <Text style={[s.submitBtnText, { color: theme.tabActiveText, fontFamily: 'Inter_900Black' }]}>
                {adding ? 'ADDING...' : 'ADD HABIT'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Count input modal */}
      <Modal visible={!!countHabit} transparent animationType="fade" onRequestClose={() => setCountHabit(null)}>
        <Pressable style={cs.backdrop} onPress={() => setCountHabit(null)}>
          <Pressable style={[cs.card, { backgroundColor: theme.bg, borderColor: theme.border }]} onPress={e => e.stopPropagation()}>
            <Text style={[cs.title, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
              {countIsY ? 'HOW MANY TODAY?' : countHabit?.category === 'control' ? 'HOW MUCH TODAY?' : 'COUNT TODAY'}
            </Text>
            <Text style={[cs.subtitle, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
              {countHabit?.name}
            </Text>

            <View style={cs.inputRow}>
              <TextInput
                style={[cs.input, { color: theme.text, borderColor: theme.border, fontFamily: 'SpaceGrotesk_700Bold' }]}
                value={countInput}
                onChangeText={setCountInput}
                placeholder="0"
                placeholderTextColor={theme.textSecondary}
                keyboardType="number-pad"
                autoFocus
              />
              {!!countHabit?.count_unit && (
                <Text style={[cs.unit, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
                  {countHabit.count_unit}
                </Text>
              )}
            </View>

            <View style={cs.btnRow}>
              <TouchableOpacity
                style={[cs.btnGhost, { borderColor: theme.border }]}
                onPress={() => setCountHabit(null)}
                activeOpacity={0.7}
              >
                <Text style={[cs.btnGhostText, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[cs.btnFill, { backgroundColor: theme.text }]}
                onPress={submitCount}
                activeOpacity={0.7}
              >
                <Text style={[cs.btnFillText, { color: theme.bg, fontFamily: 'Inter_900Black' }]}>SAVE</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <DayCompleteCelebration
        visible={celebrateScore !== null}
        score={celebrateScore ?? 0}
        theme={theme}
        onClose={() => setCelebrateScore(null)}
      />
    </SafeAreaView>
    </DarkBackground>
  );
}

const cs = StyleSheet.create({
  backdrop:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card:        { width: '100%', maxWidth: 360, borderWidth: 1, borderRadius: 16, padding: 22 },
  title:       { fontSize: 13, letterSpacing: 3, textAlign: 'center' },
  subtitle:    { fontSize: 12, letterSpacing: 0.5, textAlign: 'center', marginTop: 6, marginBottom: 18 },
  inputRow:    { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginBottom: 20 },
  input:       { fontSize: 44, minWidth: 100, textAlign: 'center', borderBottomWidth: 1, paddingBottom: 4 },
  unit:        { fontSize: 11, letterSpacing: 2 },
  btnRow:      { flexDirection: 'row', gap: 10 },
  btnGhost:    { flex: 1, paddingVertical: 14, borderWidth: 1, borderRadius: 10, alignItems: 'center' },
  btnGhostText:{ fontSize: 10, letterSpacing: 3 },
  btnFill:     { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  btnFillText: { fontSize: 10, letterSpacing: 3 },
});

// ── Habit Detail Modal ─────────────────────────────────────────────────────────

const DAY_LABELS_SHORT = ['M','T','W','T','F','S','S'];

function HabitDetailModal({ habit, token, theme, onClose, onChanged }: {
  habit: HabitWithStatus; token: string; userId: any; theme: any;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [loading, setLoading]         = useState(true);
  const [doneDates, setDoneDates]       = useState<Set<string>>(new Set());
  const [percentile, setPercentile]     = useState<number | null>(null);
  const [totalUsers, setTotalUsers]     = useState(0);
  const [consistency, setConsistency]   = useState(0);

  // Edit mode
  const [editing, setEditing] = useState(false);
  const [editName, setEditName]   = useState(habit.name);
  const [editScore, setEditScore] = useState(habit.score || 5);
  const [editDays, setEditDays]   = useState<number[]>(
    habit.days && habit.days.length > 0 ? habit.days : [0,1,2,3,4,5,6]
  );
  const [saving, setSaving]       = useState(false);

  function toggleEditDay(i: number) {
    setEditDays(prev =>
      prev.includes(i)
        ? prev.length > 1 ? prev.filter(d => d !== i) : prev  // keep at least 1
        : [...prev, i].sort((a, b) => a - b)
    );
  }

  async function handleSave() {
    if (!editName.trim()) { Alert.alert('Name required', 'Enter a habit name.'); return; }
    setSaving(true);
    try {
      await tasks.update(token, habit.id, { name: editName.trim(), score: editScore, days: editDays });
      onChanged?.();
    } catch (err: any) {
      Alert.alert('Could not save', err?.message ?? 'Update failed.');
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    Alert.alert(
      'Delete habit?',
      `"${habit.name}" will be removed from your list. Past completions are kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: async () => {
            try {
              await tasks.delete(token, habit.id);
              onChanged?.();
            } catch (err: any) {
              Alert.alert('Could not delete', err?.message ?? 'Delete failed.');
            }
          },
        },
      ]
    );
  }

  useEffect(() => {
    habits.stats(token, habit.name)
      .then(res => {
        setDoneDates(new Set(res.doneDates));
        setConsistency(res.consistency);
        setPercentile(res.percentile);
        setTotalUsers(res.totalUsersWithHabit);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [habit.id]);

  // Build 28-day grid (Mon-aligned, 4 rows)
  const cells: string[] = [];
  const baseDate = new Date();
  baseDate.setDate(baseDate.getDate() - 27);
  // align to Monday
  const offset = (baseDate.getDay() + 6) % 7;
  for (let i = 0; i < offset; i++) cells.push('');
  for (let i = 0; i < 28; i++) {
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() + i);
    cells.push(toDateStr(d));
  }
  while (cells.length % 7 !== 0) cells.push('');

  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const consistencyColor = consistency >= 70 ? '#34C759' : consistency >= 40 ? '#F59E0B' : '#EF4444';

  return (
    <Modal visible transparent animationType="fade">
      <Pressable style={[hd.backdrop, { backgroundColor: theme.backdrop }]} onPress={onClose} />
      <ScrollView
        style={hd.centreWrap}
        contentContainerStyle={hd.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[hd.card, { backgroundColor: theme.cardElevated, borderColor: theme.border }]}>
          {/* Header */}
          <View style={hd.header}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[hd.habitName, { color: theme.text, fontFamily: 'Inter_900Black' }]}>
                {editing ? 'EDIT HABIT' : habit.name.toUpperCase()}
              </Text>
              {!editing && !loading && (
                totalUsers <= 1
                  ? <Text style={[hd.percentileLine, { color: '#22A664', fontFamily: 'Inter_600SemiBold' }]}>
                      Only you have this habit — set the standard.
                    </Text>
                  : <Text style={[hd.percentileLine, { color: theme.textSecondary, fontFamily: 'Inter_500Medium' }]}>
                      Doing better than{' '}
                      <Text style={{
                        color: (percentile ?? 0) >= 60 ? '#22A664' : (percentile ?? 0) >= 30 ? '#F0A12E' : '#E84A4A',
                        fontFamily: 'Inter_700Bold',
                      }}>
                        {percentile ?? 0}%
                      </Text>
                      {' '}of people with this habit
                    </Text>
              )}
            </View>
            <TouchableOpacity onPress={onClose} style={hd.closeBtn}>
              <Ionicons name="close" size={18} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>

          {editing ? (
            /* ── Edit mode ─────────────────────────────────────────── */
            <>
              <Text style={[hd.editLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>HABIT NAME</Text>
              <TextInput
                style={[hd.editInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface, fontFamily: 'Inter_700Bold' }]}
                value={editName}
                onChangeText={setEditName}
                placeholder="Habit name"
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="characters"
              />

              <Text style={[hd.editLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>DAYS</Text>
              <View style={hd.scheduleRow}>
                {DAY_LABELS_SHORT.map((d, i) => {
                  const active = editDays.includes(i);
                  return (
                    <TouchableOpacity
                      key={i}
                      style={[hd.scheduleDay, {
                        backgroundColor: active ? theme.inverse : 'transparent',
                        borderColor: active ? theme.inverse : theme.border,
                      }]}
                      onPress={() => toggleEditDay(i)}
                      activeOpacity={0.75}
                    >
                      <Text style={[hd.scheduleDayText, {
                        color: active ? theme.inverseText : theme.textMuted,
                        fontFamily: 'Inter_700Bold',
                      }]}>{d}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={[hd.editLabel, { color: theme.textSecondary, fontFamily: 'Inter_700Bold' }]}>
                TOUGHNESS — <Text style={{ color: toughnessColor(editScore, theme.isDark) }}>{editScore}/10</Text>
              </Text>
              <View style={hd.scoreGrid}>
                {TOUGHNESS_OPTIONS.map(n => {
                  const active = editScore === n;
                  const col = toughnessColor(n, theme.isDark);
                  return (
                    <TouchableOpacity
                      key={n}
                      style={[hd.scoreChip, {
                        borderColor: active ? col : theme.border,
                        backgroundColor: active ? col + '20' : theme.surface,
                      }]}
                      onPress={() => setEditScore(n)}
                    >
                      <Text style={[hd.scoreChipText, { color: active ? col : theme.textSecondary, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                        {n}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={hd.actionRow}>
                <TouchableOpacity
                  style={[hd.actionBtn, hd.actionBtnGhost, { borderColor: theme.border }]}
                  onPress={() => {
                    setEditing(false);
                    setEditName(habit.name);
                    setEditScore(habit.score || 5);
                    setEditDays(habit.days && habit.days.length > 0 ? habit.days : [0,1,2,3,4,5,6]);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[hd.actionBtnText, { color: theme.text, fontFamily: 'Inter_900Black' }]}>CANCEL</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[hd.actionBtn, { backgroundColor: theme.inverse, opacity: (saving || !editName.trim()) ? 0.4 : 1 }]}
                  onPress={handleSave}
                  disabled={saving || !editName.trim()}
                  activeOpacity={0.85}
                >
                  <Text style={[hd.actionBtnText, { color: theme.inverseText, fontFamily: 'Inter_900Black' }]}>
                    {saving ? 'SAVING...' : 'SAVE'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : loading ? (
            <View style={hd.loading}>
              <ActivityIndicator color={theme.text} />
            </View>
          ) : (
            <>
              {/* Stats row — 3 metrics */}
              <View style={hd.statsRow}>
                <View style={hd.statCell}>
                  <Text style={[hd.statVal, { color: consistencyColor, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                    {consistency}%
                  </Text>
                  <Text style={[hd.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>
                    CONSISTENCY
                  </Text>
                </View>
                <View style={[hd.statSep, { backgroundColor: theme.border }]} />
                <View style={hd.statCell}>
                  <Text style={[hd.statVal, { color: theme.text, fontFamily: 'SpaceGrotesk_700Bold' }]}>
                    {doneDates.size}
                  </Text>
                  <Text style={[hd.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>
                    DAYS DONE
                  </Text>
                </View>
                <View style={[hd.statSep, { backgroundColor: theme.border }]} />
                <View style={hd.statCell}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    {habit.streak > 0 && <GlyphIcon name="flame" color="#F59E0B" size={20} inkColor={theme.text} />}
                    <Text style={[hd.statVal, {
                      color: habit.streak > 0 ? '#F59E0B' : theme.textMuted,
                      fontFamily: 'SpaceGrotesk_700Bold',
                    }]}>
                      {habit.streak > 0 ? habit.streak : '—'}
                    </Text>
                  </View>
                  <Text style={[hd.statLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>
                    STREAK
                  </Text>
                </View>
              </View>


              {/* Schedule — which days this habit runs */}
              <View style={hd.scheduleBlock}>
                <Text style={[hd.calLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold', marginBottom: 8 }]}>
                  SCHEDULE
                </Text>
                <View style={hd.scheduleRow}>
                  {DAY_LABELS_SHORT.map((d, i) => {
                    const active = !habit.days || habit.days.length === 0 || habit.days.includes(i);
                    return (
                      <View key={i} style={[hd.scheduleDay, {
                        backgroundColor: active ? theme.inverse : 'transparent',
                        borderColor: active ? theme.inverse : theme.border,
                      }]}>
                        <Text style={[hd.scheduleDayText, {
                          color: active ? theme.inverseText : theme.textMuted,
                          fontFamily: 'Inter_700Bold',
                        }]}>{d}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* 28-day activity heatmap */}
              <View>
                <Text style={[hd.calLabel, { color: theme.textMuted, fontFamily: 'Inter_700Bold', marginBottom: 10 }]}>
                  LAST 28 DAYS
                </Text>
                {/* Day headers */}
                <View style={hd.calRow}>
                  {DAY_LABELS_SHORT.map((d, i) => (
                    <Text key={i} style={[hd.calDayHead, { color: theme.textMuted, fontFamily: 'Inter_700Bold' }]}>{d}</Text>
                  ))}
                </View>
                {/* Weeks */}
                <View style={{ gap: 5, marginTop: 4 }}>
                  {weeks.map((week, wi) => (
                    <View key={wi} style={hd.calRow}>
                      {week.map((dateStr, di) => {
                        if (!dateStr) return <View key={di} style={hd.calCell} />;
                        const isPast   = dateStr <= today();
                        const isDone   = doneDates.has(dateStr);
                        const isToday2 = dateStr === today();
                        const dayNum   = parseInt(dateStr.slice(8), 10);

                        let bg = 'transparent';
                        if (isToday2)     bg = theme.inverse;
                        else if (isDone)  bg = '#22A664';
                        else if (isPast)  bg = theme.surface;

                        return (
                          <View key={di} style={[hd.calCell, {
                            backgroundColor: bg,
                            borderRadius: 7,
                            opacity: !isPast && !isToday2 ? 0.3 : 1,
                          }]}>
                            {isDone && !isToday2 && (
                              <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                            )}
                            {!isDone && isPast && !isToday2 && (
                              <Text style={{ fontSize: 9, color: theme.textMuted, fontFamily: 'Inter_700Bold' }}>
                                {dayNum}
                              </Text>
                            )}
                            {isToday2 && (
                              <Text style={{ fontSize: 9, color: theme.inverseText, fontFamily: 'Inter_900Black' }}>
                                {dayNum}
                              </Text>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>

                {/* Legend */}
                <View style={hd.calLegend}>
                  <View style={hd.legendItem}>
                    <View style={[hd.legendDot, { backgroundColor: '#22A664' }]} />
                    <Text style={[hd.legendText, { color: theme.textMuted, fontFamily: 'Inter_500Medium' }]}>Done</Text>
                  </View>
                  <View style={hd.legendItem}>
                    <View style={[hd.legendDot, { backgroundColor: theme.surface }]} />
                    <Text style={[hd.legendText, { color: theme.textMuted, fontFamily: 'Inter_500Medium' }]}>Missed</Text>
                  </View>
                  <View style={hd.legendItem}>
                    <View style={[hd.legendDot, { backgroundColor: theme.inverse }]} />
                    <Text style={[hd.legendText, { color: theme.textMuted, fontFamily: 'Inter_500Medium' }]}>Today</Text>
                  </View>
                </View>
              </View>

              {/* Edit / Delete actions */}
              <View style={hd.actionRow}>
                <TouchableOpacity
                  style={[hd.actionBtn, hd.actionBtnGhost, { borderColor: '#EF4444' }]}
                  onPress={handleDelete}
                  activeOpacity={0.7}
                >
                  <Ionicons name="trash-outline" size={14} color="#EF4444" />
                  <Text style={[hd.actionBtnText, { color: '#EF4444', fontFamily: 'Inter_900Black' }]}>DELETE</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[hd.actionBtn, { backgroundColor: theme.inverse }]}
                  onPress={() => { setEditing(true); setEditName(habit.name); setEditScore(habit.score || 5); }}
                  activeOpacity={0.85}
                >
                  <Ionicons name="create-outline" size={14} color={theme.inverseText} />
                  <Text style={[hd.actionBtnText, { color: theme.inverseText, fontFamily: 'Inter_900Black' }]}>EDIT</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </Modal>
  );
}

const hd = StyleSheet.create({
  backdrop:       { ...StyleSheet.absoluteFill },
  centreWrap:     { ...StyleSheet.absoluteFill },
  scrollContent:  { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card:           { width: '100%', borderRadius: 20, borderWidth: 1, padding: 20, gap: 16 },
  header:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  habitName:      { fontSize: 20, letterSpacing: 0.5 },
  percentileLine: { fontSize: 12, lineHeight: 17 },
  // Edit mode
  editLabel:      { fontSize: 9, letterSpacing: 3, marginBottom: -8 },
  editInput:      { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, letterSpacing: 1 },
  scoreGrid:      { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scoreChip:      { width: 44, height: 44, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  scoreChipText:  { fontSize: 14 },
  // Action row (Edit / Delete in view mode, Save / Cancel in edit mode)
  actionRow:      { flexDirection: 'row', gap: 10, marginTop: 4 },
  actionBtn:      { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10 },
  actionBtnGhost: { backgroundColor: 'transparent', borderWidth: 1.5 },
  actionBtnText:  { fontSize: 11, letterSpacing: 2.5 },
  closeBtn:  { padding: 4 },
  loading:   { paddingVertical: 32, alignItems: 'center' },
  statsRow:  { flexDirection: 'row', alignItems: 'center' },
  statCell:  { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12 },
  statVal:   { fontSize: 22 },
  statLabel: { fontSize: 7, letterSpacing: 1.5 },
  statSep:   { width: 1, height: 36 },
  // Schedule
  scheduleBlock:   { gap: 0 },
  scheduleRow:     { flexDirection: 'row', gap: 5, justifyContent: 'space-between' },
  scheduleDay:     { flex: 1, aspectRatio: 1, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  scheduleDayText: { fontSize: 9 },
  // Calendar
  calLabel:    { fontSize: 8, letterSpacing: 3 },
  calRow:      { flexDirection: 'row', gap: 5 },
  calCell:     { flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  calDayHead:  { flex: 1, textAlign: 'center', fontSize: 8, paddingBottom: 2 },
  calLegend:   { flexDirection: 'row', gap: 14, marginTop: 10, justifyContent: 'center' },
  legendItem:  { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot:   { width: 10, height: 10, borderRadius: 3 },
  legendText:  { fontSize: 10 },
});

// ── Arc gauge — 220° sweep with score in the centre ────────────────────────
const GAUGE_W = 220;
const GAUGE_H = 150;
const GAUGE_R = 86;
const GAUGE_CX = GAUGE_W / 2;
const GAUGE_CY = 110;
const GAUGE_SWEEP_DEG = 220;
const GAUGE_C = 2 * Math.PI * GAUGE_R;
const GAUGE_ARC_LEN = GAUGE_C * (GAUGE_SWEEP_DEG / 360);
const GAUGE_GAP = GAUGE_C - GAUGE_ARC_LEN;
// Gap (140°) centered at 90° (bottom). Arc starts at 90° + gap/2 = 160°.
const GAUGE_ROTATE = 90 + (360 - GAUGE_SWEEP_DEG) / 2;

function gaugeColor(v: number, theme: any): string {
  if (v <= 33) return theme.danger;
  if (v <= 66) return theme.warning;
  return theme.success;
}

function ArcGauge({ value, theme }: { value: number; theme: any }) {
  const pct = Math.max(0, Math.min(1, value / 100));
  const fill = GAUGE_ARC_LEN * pct;
  const col  = gaugeColor(value, theme);
  return (
    <View style={{ width: GAUGE_W, height: GAUGE_H, alignSelf: 'center' }}>
      <Svg width={GAUGE_W} height={GAUGE_H} viewBox={`0 0 ${GAUGE_W} ${GAUGE_H + 30}`}>
        <G transform={`rotate(${GAUGE_ROTATE}, ${GAUGE_CX}, ${GAUGE_CY})`}>
          <Circle
            cx={GAUGE_CX} cy={GAUGE_CY} r={GAUGE_R}
            fill="none"
            stroke={theme.surface}
            strokeWidth={14}
            strokeLinecap="round"
            strokeDasharray={`${GAUGE_ARC_LEN} ${GAUGE_GAP}`}
          />
          {value > 0 && (
            <Circle
              cx={GAUGE_CX} cy={GAUGE_CY} r={GAUGE_R}
              fill="none"
              stroke={col}
              strokeWidth={14}
              strokeLinecap="round"
              strokeDasharray={`${fill} ${GAUGE_C - fill}`}
            />
          )}
        </G>
      </Svg>
      <View style={s.gaugeLabel} pointerEvents="none">
        <Text style={[s.gaugeNum, { color: theme.text, fontFamily: 'Inter_900Black' }]}>{value}</Text>
        <Text style={[s.gaugeCap, { color: theme.textTertiary, fontFamily: 'Inter_700Bold' }]}>OUT OF 100</Text>
      </View>
    </View>
  );
}

// ── Momentum status pill ──────────────────────────────────────────────────
function MomentumPill({ score, theme }: { score: number; theme: any }) {
  let label: string, bg: string, fg: string, arrow: string;
  if (score >= 75)      { label = 'CRUSHING IT';       bg = '#22A664' + '25'; fg = '#22A664'; arrow = '↑'; }
  else if (score >= 50) { label = 'BUILDING MOMENTUM'; bg = '#F0A12E' + '25'; fg = '#F0A12E'; arrow = '↑'; }
  else if (score >= 25) { label = 'WAVERING';          bg = '#F0A12E' + '20'; fg = '#F0A12E'; arrow = '→'; }
  else if (score > 0)   { label = 'BELOW POTENTIAL';   bg = '#E84A4A' + '20'; fg = '#E84A4A'; arrow = '↓'; }
  else                  { label = 'SHOW UP';           bg = theme.surfaceStrong; fg = theme.textSecondary; arrow = '·'; }

  return (
    <View style={[s.momentumPill, { backgroundColor: bg }]}>
      <Text style={[s.momentumPillText, { color: fg, fontFamily: 'Inter_900Black' }]}>
        {arrow}  {label}
      </Text>
    </View>
  );
}

function HabitRow({ habit, theme, canToggle, isControl, fromChallenge, planColor, ySelected, onToggle, onPressY, onPressN, onInfo, onLongPress, reminderLabel, highlight }: {
  habit: HabitWithStatus; theme: any; canToggle: boolean; isControl: boolean;
  fromChallenge?: boolean;
  /** Set for plan habits: they don't count toward the score, so show a PLAN tag instead. */
  planColor?: string;
  ySelected?: boolean;
  onToggle?: () => void;
  onPressY?: () => void;
  onPressN?: () => void;
  onInfo: () => void;
  onLongPress?: () => void;
  /** "6:00 PM" when the habit has its own reminder. */
  reminderLabel?: string;
  /** Glow briefly: just opened from this habit's reminder. */
  highlight?: boolean;
}) {
  const impact = habit.score || 1;
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!highlight) return;
    glow.setValue(0);
    Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 220, useNativeDriver: false }),
      Animated.timing(glow, { toValue: 0.35, duration: 380, useNativeDriver: false }),
      Animated.timing(glow, { toValue: 1, duration: 380, useNativeDriver: false }),
      Animated.timing(glow, { toValue: 0, duration: 1400, useNativeDriver: false }),
    ]).start();
  }, [highlight]);
  const accentColor = theme.isDark ? '#B8F23A' : '#16A34A';

  const yActive = isControl && !habit.done && ySelected;
  const nActive = isControl && habit.done;

  const nameColor = habit.done
    ? theme.textSecondary
    : yActive ? '#E84A4A'
    : theme.text;

  const scoreColor = nActive ? '#22A664' : yActive ? '#E84A4A' : theme.textTertiary;

  return (
    <TouchableOpacity
      style={[s.habitCard, {
        backgroundColor: theme.card,
        borderColor: fromChallenge ? '#F0A12E' : theme.border,
        borderWidth: fromChallenge ? 1.5 : 1,
      }]}
      onPress={(!isControl && canToggle) ? onToggle : undefined}
      onLongPress={onLongPress}
      delayLongPress={300}
      activeOpacity={(!isControl && canToggle) ? 0.75 : 1}
    >
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        borderRadius: 17, borderWidth: 2, borderColor: '#E9B949', backgroundColor: 'rgba(233,185,73,0.10)', opacity: glow,
      }]} />
      {/* Build habit: lime checkbox on left */}
      {!isControl && (
        <View style={[s.habitCheck, {
          backgroundColor: habit.done ? accentColor : 'transparent',
          borderColor: habit.done ? accentColor : theme.borderStrong,
        }]}>
          {habit.done && <Ionicons name="checkmark" size={13} color={theme.isDark ? '#14110D' : '#FFFFFF'} />}
        </View>
      )}

      {/* Name + meta */}
      <View style={s.habitInfo}>
        <Text style={[s.habitName, {
          color: nameColor,
          textDecorationLine: habit.done ? 'line-through' : 'none',
          textDecorationColor: theme.textTertiary,
          fontFamily: 'SpaceGrotesk_700Bold',
        }]} numberOfLines={1}>
          {habit.name.toUpperCase()}
        </Text>
        <View style={s.habitMetaRow}>
          {planColor ? (
            <Text style={[s.impactText, { color: yActive ? '#E84A4A' : planColor, fontFamily: 'Inter_900Black' }]}>
              {yActive ? 'SLIPPED' : nActive ? 'PLAN · CLEAN' : 'PLAN'}
            </Text>
          ) : (
            <Text style={[s.impactText, {
              color: nActive ? '#22A664' : yActive ? '#E84A4A' : theme.textTertiary,
              fontFamily: 'Inter_700Bold',
            }]}>
              {nActive ? `+${impact}% CONTROLLED` : yActive ? 'FAILED' : `+${impact}% ${isControl ? 'CONTROL' : 'DISCIPLINE'}`}
            </Text>
          )}
          {/* Streak — hide when Y is active (failed = no streak credit) */}
          {habit.streak > 0 && !yActive && (
            <View style={s.streakBadge}>
              <GlyphIcon name="flame" color="#F59E0B" size={12} inkColor={theme.textTertiary} />
              <Text style={[s.streakText, { color: theme.textTertiary, fontFamily: 'Inter_700Bold' }]}>
                {habit.streak}
              </Text>
            </View>
          )}
          {!!reminderLabel && (
            <View style={s.streakBadge} accessibilityLabel={`Reminder at ${reminderLabel}`}>
              <Ionicons name="notifications-outline" size={11} color={theme.textTertiary} />
              <Text style={[s.streakText, { color: theme.textTertiary, fontFamily: 'Inter_700Bold' }]}>{reminderLabel}</Text>
            </View>
          )}
          {/* Count badge — show for Y (red) and N (green), hide when neither selected */}
          {habit.count != null && (yActive || nActive) && (
            <View style={[s.countBadge, { backgroundColor: yActive ? '#E84A4A20' : '#22A66420' }]}>
              <Text style={[s.impactText, { color: yActive ? '#E84A4A' : '#22A664', fontFamily: 'SpaceGrotesk_700Bold' }]}>
                {habit.count}{habit.count_unit ? ` ${habit.count_unit}` : ''}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Control habits: Y | N circles on right (replaces score) */}
      {isControl ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TouchableOpacity
            style={[s.ynCircle, {
              backgroundColor: yActive ? '#E84A4A' : 'transparent',
              borderColor: '#E84A4A',
            }]}
            onPress={canToggle ? onPressY : undefined}
            activeOpacity={0.75}
          >
            <Text style={[s.ynText, { color: yActive ? '#FFFFFF' : '#E84A4A', fontFamily: 'Inter_900Black' }]}>Y</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.ynCircle, {
              backgroundColor: nActive ? '#22A664' : 'transparent',
              borderColor: '#22A664',
            }]}
            onPress={canToggle ? onPressN : undefined}
            activeOpacity={0.75}
          >
            <Text style={[s.ynText, { color: nActive ? '#FFFFFF' : '#22A664', fontFamily: 'Inter_900Black' }]}>N</Text>
          </TouchableOpacity>
        </View>
      ) : (
        /* Build habit: score number */
        <Text style={[s.pointsText, { color: scoreColor, fontFamily: 'SpaceGrotesk_700Bold' }]}>
          +{impact}
        </Text>
      )}

      <TouchableOpacity onPress={onInfo} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={s.infoBtn}>
        <Ionicons name="stats-chart" size={13} color={theme.textTertiary} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  planSection:      { marginHorizontal: 8, marginTop: 10, borderWidth: 1, borderRadius: 22, paddingTop: 2, paddingBottom: 2 },
  planSectionHead:  { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 10 },
  planDot:          { width: 8, height: 8, borderRadius: 4 },
  planSectionTitle: { flex: 1, fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  planSectionCount: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.5 },
  safe:     { flex: 1 },

  // Warm Coach top bar
  topBar:        { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14, gap: 8 },
  modeEyebrow:   { fontSize: 11, letterSpacing: 1.6, marginBottom: 2 },
  modeTitle:     { fontSize: 26, letterSpacing: -0.5, lineHeight: 28 },
  sparkleBtn:    { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  iconBtn:       { width: 40, height: 40, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  // Legacy (still used by other modal styles inline)
  topIcon:       { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  modeLabel:     { fontSize: 10, letterSpacing: 1.5, lineHeight: 15 },

  datesRow:      { paddingHorizontal: 14, paddingBottom: 8 },
  scroll:        { paddingBottom: 140, paddingTop: 0 },
  trackerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 10 },
  trackerTitle:  { fontSize: 20, letterSpacing: -0.5 },

  // Gauge
  gaugeLabel:    { position: 'absolute', bottom: 28, left: 0, right: 0, alignItems: 'center', gap: 4 },
  gaugeNum:      { fontSize: 50, letterSpacing: -2.5, lineHeight: 50 },
  gaugeCap:      { fontSize: 9, letterSpacing: 1.8 },

  // Momentum pill
  momentumWrap:     { alignItems: 'center', marginTop: 8, marginBottom: 18 },
  momentumPill:     { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  momentumPillText: { fontSize: 11, letterSpacing: 1.5 },

  // BUILD / CONTROL segmented control
  segmented:     { flexDirection: 'row', marginHorizontal: 16, marginBottom: 4, padding: 4, borderRadius: 16, height: 48, position: 'relative' },
  segmentedPill: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: 12, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  segmentedBtn:  { flex: 1, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  segmentedText: { fontSize: 12, letterSpacing: 2.5 },

  // Stats row above habit list
  statRow:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 10 },
  statLeft:      { fontSize: 10, letterSpacing: 2 },
  statRight:     { fontSize: 10, letterSpacing: 2 },

  fabRow:        { position: 'absolute', bottom: 20, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14 },
  fabMic:        { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 8 },
  fab:           { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 10 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 24, marginBottom: 12 },
  sectionTitle:  { fontSize: 9, letterSpacing: 3 },
  sectionCount:  { fontSize: 9 },

  // Habit card — Warm Coach style
  habitCard:     {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 13,
    borderWidth: 1, marginBottom: 8, gap: 12, borderRadius: 18,
  },
  habitCheck:    { width: 28, height: 28, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', borderRadius: 9, flexShrink: 0 },
  habitInfo:     { flex: 1, gap: 5, minWidth: 0 },
  habitName:     { fontSize: 13, letterSpacing: 0.3 },
  habitMetaRow:  { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  impactText:    { fontSize: 10, letterSpacing: 0.8 },
  streakBadge:   { flexDirection: 'row', alignItems: 'center', gap: 2 },
  streakText:    { fontSize: 10, letterSpacing: 0.5 },
  countBadge:    { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  dot:           { width: 3, height: 3, borderRadius: 2 },
  pointsText:    { fontSize: 17, letterSpacing: -0.5 },
  // Legacy checkbox style (still referenced by the add-habit modal trackToggle)
  checkbox:      { width: 20, height: 20, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', borderRadius: 0 },
  // Add-habit modal extras
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  presetChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderRadius: 10 },
  presetText: { fontSize: 9, letterSpacing: 1.5 },
  trackToggle: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 12, borderWidth: 1, borderRadius: 10, marginTop: 4, marginBottom: 12 },
  trackCheckbox: { width: 18, height: 18, borderWidth: 1.5, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  trackLabel: { fontSize: 10, letterSpacing: 2 },
  trackHint: { flex: 1, fontSize: 9, letterSpacing: 0.3, fontStyle: 'italic', textAlign: 'right' },
  ynCircle:   { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  ynText:     { fontSize: 11 },
  infoBtn:    { padding: 4, opacity: 0.6 },
  modal:      { flex: 1, paddingTop: 8 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 14, borderBottomWidth: 1 },
  modalTitle:  { fontSize: 16, letterSpacing: 2 },
  modalBody:   { padding: 24, gap: 16, paddingBottom: 48 },
  fieldLabel:  { fontSize: 9, letterSpacing: 3, marginBottom: -4 },
  typeToggle:  { flexDirection: 'row', borderRadius: 8, padding: 4, height: 44 },
  typeBtn:     { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  typeBtnText: { fontSize: 11, letterSpacing: 3 },
  input:       { borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 14, fontSize: 14, letterSpacing: 1 },
  daysRow:     { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dayChip:     { width: 34, height: 34, borderWidth: 1.5, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  dayAllBtn:   { flex: 1, height: 34, borderWidth: 1.5, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  dayChipText: { fontSize: 10, letterSpacing: 1 },
  scoreScroll: { flexDirection: 'row', gap: 10, paddingVertical: 4 },
  scoreChip:   { width: 52, height: 52, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  scoreChipText: { fontSize: 15 },
  submitBtn:   { paddingVertical: 16, alignItems: 'center', borderRadius: 0, marginTop: 8 },
  submitBtnText: { fontSize: 12, letterSpacing: 4 },
});
