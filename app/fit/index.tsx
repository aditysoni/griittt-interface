import React, { useMemo } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../../components/DarkBackground';
import { AppTheme, useTheme } from '../../components/ThemeContext';
import { useAuth } from '../../lib/auth';
import { fitplan, FitWorkout } from '../../lib/api';
import { useFitPlan } from '../../lib/useFitPlan';
import { fitEvents } from '../../lib/fitEvents';
import { track } from '../../lib/analytics';
import { goalDate, WeekStrip } from './setup';

/** The fitness plan at a glance: today, this week, the food numbers, and why it's built this way. */
export default function FitPlanScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const { token } = useAuth();
  const { state, today } = useFitPlan();
  const titles = useMemo(() => Object.fromEntries((state?.plan.workouts ?? []).map(w => [w.key, w.title])), [state]);

  if (state === undefined) {
    return <DarkBackground><View style={st.center}><ActivityIndicator color={theme.textSecondary} /></View></DarkBackground>;
  }
  if (!state || !today) {
    return (
      <DarkBackground>
        <SafeAreaView style={st.center}>
          <Text style={[st.h1, { color: theme.text, textAlign: 'center' }]}>No fitness plan yet</Text>
          <TouchableOpacity onPress={() => router.replace('/fit/setup' as any)} style={[st.primary, { backgroundColor: theme.accent }]}>
            <Text style={[st.primaryText, { color: '#111' }]}>GET MY PLAN</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </DarkBackground>
    );
  }

  const { plan, profile } = state;
  const stop = () => Alert.alert('Stop your fitness plan?', 'Your logged workouts stay. You can build a new plan any time.', [
    { text: 'Keep it', style: 'cancel' },
    {
      text: 'Stop plan', style: 'destructive', onPress: async () => {
        if (!token) return;
        try {
          await fitplan.stop(token);
          track('fitplan_stopped', { day: today.day });
          fitEvents.emit();
          router.back();
        } catch (e: any) { Alert.alert("Couldn't stop the plan", e?.message ?? 'Try again.'); }
      },
    },
  ]);

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={[st.topTitle, { color: theme.text }]}>FITNESS PLAN</Text>
          <View style={{ width: 24 }} />
        </View>
        <ScrollView contentContainerStyle={st.body}>
          <Text style={[st.eyebrow, { color: theme.accent }]}>DAY {today.day} · WEEK {today.week} OF {plan.goalWeeks}</Text>
          <Text style={[st.h1, { color: theme.text }]}>
            {plan.kgPerWeek && profile.targetKg ? `${profile.targetKg} kg by ${goalDate(plan.goalWeeks - (today.week - 1))}` : plan.milestone}
          </Text>

          <TodayBox theme={theme} workout={today.workout} done={today.doneToday} restSteps={plan.restDay.steps}
            stretch={plan.restDay.stretchMin} onStart={() => router.push(`/fit/workout?key=${today.workout?.key}` as any)} />

          <Text style={[st.section, { color: theme.textSecondary }]}>THIS WEEK</Text>
          <WeekStrip theme={theme} week={plan.week} titles={titles} today={today.weekday} />
          <Text style={[st.small, { color: theme.textTertiary }]}>
            {today.done >= today.planned
              ? `${today.done} workout${today.done === 1 ? '' : 's'} done so far${today.done ? '. Keep it going.' : ''}`
              : `${today.done} of ${today.planned} planned workouts done so far`}
          </Text>

          <Text style={[st.section, { color: theme.textSecondary }]}>YOUR FOOD, EVERY DAY</Text>
          <View style={st.stats}>
            <Stat theme={theme} big={plan.calories.toLocaleString()} label="KCAL" />
            <Stat theme={theme} big={`${plan.protein}g`} label="PROTEIN" />
            <Stat theme={theme} big={`${plan.carbs}g`} label="CARBS" />
            <Stat theme={theme} big={`${plan.fat}g`} label="FAT" />
          </View>
          <Text style={[st.small, { color: theme.textSecondary }]}>Good protein for you: {plan.proteinFoods.join(', ')}.</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/fuel' as any)} style={st.inlineLink}>
            <Text style={[st.link, { color: theme.text }]}>Track today's food in Fuel</Text>
            <Ionicons name="arrow-forward" size={16} color={theme.text} />
          </TouchableOpacity>

          <Text style={[st.section, { color: theme.textSecondary }]}>YOUR WORKOUTS</Text>
          {plan.workouts.map(w => (
            <WorkoutRow key={w.key} theme={theme} w={w} onPress={() => router.push(`/fit/workout?key=${w.key}` as any)} />
          ))}

          <Text style={[st.section, { color: theme.textSecondary }]}>WHY IT'S BUILT THIS WAY</Text>
          {plan.why.map(line => (
            <View key={line} style={st.why}>
              <Ionicons name="checkmark-circle" size={17} color={theme.accent} style={{ marginTop: 1 }} />
              <Text style={[st.whyText, { color: theme.text }]}>{line}</Text>
            </View>
          ))}

          <TouchableOpacity onPress={() => router.push('/fit/setup?edit=1' as any)} style={[st.ghost, { borderColor: theme.border }]}>
            <Text style={[st.ghostText, { color: theme.text }]}>Change my answers</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={stop} style={{ alignSelf: 'center', marginTop: 6 }}>
            <Text style={[st.link, { color: theme.textTertiary }]}>Stop plan</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </DarkBackground>
  );
}

function TodayBox({ theme, workout, done, restSteps, stretch, onStart }: {
  theme: AppTheme; workout: FitWorkout | null; done: boolean; restSteps: number; stretch: number; onStart: () => void;
}) {
  if (!workout) {
    return (
      <View style={[st.today, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        <Text style={[st.todayEyebrow, { color: theme.textSecondary }]}>TODAY · REST DAY</Text>
        <Text style={[st.todayTitle, { color: theme.text }]}>Recover and keep moving</Text>
        <Text style={[st.small, { color: theme.textSecondary }]}>
          Walk {restSteps.toLocaleString()} steps and stretch for {stretch} minutes. Muscles grow on rest days.
        </Text>
      </View>
    );
  }
  return (
    <View style={[st.today, { borderColor: done ? theme.border : theme.accent, backgroundColor: theme.surface }]}>
      <Text style={[st.todayEyebrow, { color: done ? theme.textSecondary : theme.accent }]}>
        TODAY · {workout.minutes} MIN · {workout.moves.length} MOVES
      </Text>
      <Text style={[st.todayTitle, { color: theme.text }]}>{workout.title}</Text>
      <Text style={[st.small, { color: theme.textSecondary }]}>{workout.moves.map(m => m.name).join(' · ')}</Text>
      {done ? (
        <View style={st.doneRow}>
          <Ionicons name="checkmark-circle" size={20} color={theme.accent} />
          <Text style={[st.link, { color: theme.text }]}>Done today. See you next session.</Text>
        </View>
      ) : (
        <TouchableOpacity onPress={onStart} activeOpacity={0.85} style={[st.primary, { backgroundColor: theme.accent }]}>
          <Text style={[st.primaryText, { color: '#111' }]}>START WORKOUT</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function WorkoutRow({ theme, w, onPress }: { theme: AppTheme; w: FitWorkout; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={[st.row, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={[st.key, { backgroundColor: theme.surfaceStrong }]}><Text style={[st.keyText, { color: theme.text }]}>{w.key}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={[st.rowTitle, { color: theme.text }]}>{w.title}</Text>
        <Text style={[st.small, { color: theme.textSecondary }]} numberOfLines={2}>
          {w.moves.map(m => `${m.name} ${m.sets}×${m.reps ?? `${m.seconds}s`}`).join(' · ') || w.focus}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textTertiary} />
    </TouchableOpacity>
  );
}

function Stat({ theme, big, label }: { theme: AppTheme; big: string; label: string }) {
  return (
    <View style={[st.stat, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <Text style={[st.statBig, { color: theme.text }]}>{big}</Text>
      <Text style={[st.statLabel, { color: theme.textTertiary }]}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 56, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.5 },
  h1: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 26, lineHeight: 30 },
  section: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.5, marginTop: 18 },
  small: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 18 },
  link: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  inlineLink: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  today: { borderWidth: 1.5, borderRadius: 20, padding: 16, gap: 6, marginTop: 8 },
  todayEyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  todayTitle: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 24 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  primary: { borderRadius: 14, paddingVertical: 15, alignItems: 'center', marginTop: 10, alignSelf: 'stretch' },
  primaryText: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  stats: { flexDirection: 'row', gap: 6 },
  stat: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 10, alignItems: 'center' },
  statBig: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 19 },
  statLabel: { fontFamily: 'Inter_900Black', fontSize: 8.5, letterSpacing: 1.2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12 },
  key: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 18 },
  rowTitle: { fontFamily: 'Inter_800ExtraBold', fontSize: 15 },
  why: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  whyText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13.5, lineHeight: 19 },
  ghost: { borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 22 },
  ghostText: { fontFamily: 'Inter_700Bold', fontSize: 14 },
});
