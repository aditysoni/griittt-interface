import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Spot } from '../art/Spot';
import type { AppTheme } from '../ThemeContext';
import type { FitToday } from '../../lib/useFitPlan';

/**
 * Home entry for the fitness plan: "Get your fitness plan" when there isn't one,
 * otherwise today: the workout with a Start button, done, or a rest day.
 * `state` comes from useFitPlan (undefined while loading).
 */
export function FitPlanHomeCard({ theme, state, today }: { theme: AppTheme; state: unknown; today: FitToday | null }) {
  const router = useRouter();
  if (state === undefined) return null; // loading: don't flash the wrong card

  if (!today) {
    return (
      <Pressable onPress={() => router.push('/fit/setup?from=home' as any)}
        style={({ pressed }) => [st.card, { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.9 : 1 }]}>
        <Spot glyph="dumbbell" color={theme.accent} size={60} />
        <View style={{ flex: 1 }}>
          <Text style={[st.eyebrow, { color: theme.textSecondary }]}>FITNESS PLAN</Text>
          <Text style={[st.title, { color: theme.text }]}>Get in shape, step by step</Text>
          <Text style={[st.sub, { color: theme.textSecondary }]}>Workouts and food built for your body, your days and your gym (or home).</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={theme.textTertiary} />
      </Pressable>
    );
  }

  const w = today.workout;
  const head = `FITNESS · DAY ${today.day}`;
  if (!w || today.doneToday) {
    return (
      <Pressable onPress={() => router.push('/fit' as any)}
        style={({ pressed }) => [st.card, { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.9 : 1 }]}>
        <Spot glyph={w ? 'check' : 'moon'} color={theme.accent} size={60} />
        <View style={{ flex: 1 }}>
          <Text style={[st.eyebrow, { color: theme.textSecondary }]}>{head} · {w ? 'DONE' : 'REST DAY'}</Text>
          <Text style={[st.title, { color: theme.text }]}>{w ? `${w.title} done` : 'Recover today'}</Text>
          <Text style={[st.sub, { color: theme.textSecondary }]}>
            {w ? `Hit ${today.state.plan.protein} g protein today.` : `Walk ${today.state.plan.restDay.steps.toLocaleString()} steps and stretch ${today.state.plan.restDay.stretchMin} min.`}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={theme.textTertiary} />
      </Pressable>
    );
  }

  return (
    <View style={[st.card, st.col, { backgroundColor: theme.card, borderColor: theme.accent + '88' }]}>
      <Pressable onPress={() => router.push('/fit' as any)} style={st.row}>
        <Spot glyph="dumbbell" color={theme.accent} size={60} />
        <View style={{ flex: 1 }}>
          <Text style={[st.eyebrow, { color: theme.accent }]}>{head} · {w.minutes} MIN</Text>
          <Text style={[st.title, { color: theme.text }]}>{w.title}</Text>
          <Text style={[st.sub, { color: theme.textSecondary }]} numberOfLines={1}>{w.moves.map(m => m.name).join(' · ')}</Text>
        </View>
      </Pressable>
      <Pressable onPress={() => router.push(`/fit/workout?key=${w.key}` as any)}
        style={({ pressed }) => [st.start, { backgroundColor: theme.accent, opacity: pressed ? 0.85 : 1 }]}>
        <Ionicons name="play" size={14} color="#111" />
        <Text style={st.startText}>START TODAY'S WORKOUT</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 16, marginBottom: 14, padding: 14, borderRadius: 20, borderWidth: 1 },
  col: { flexDirection: 'column', alignItems: 'stretch', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  title: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 18, marginTop: 4 },
  sub: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 17, marginTop: 3 },
  start: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingVertical: 12 },
  startText: { fontFamily: 'Inter_900Black', fontSize: 12, letterSpacing: 2.5, color: '#111' },
});
