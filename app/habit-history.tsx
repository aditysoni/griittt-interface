// Habit history. Opened by tapping the score arc on the Habits tab.
// Day: today's score with the bunny watering today's plant, plus this week's garden.
// Week: the bunny's bed of seven daily plants with the weekly score, progress, reward and insights.
// Month: one raised bed per week (score, flower), monthly score, flowers earned and insights.

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../components/ThemeContext';
import { useAuth } from '../lib/auth';
import { habits, shiftDate, today } from '../lib/api';
import { HabitHistoryDay, type WeekDay } from '../components/HabitHistoryDay';
import { HabitHistoryMonth } from '../components/HabitHistoryMonth';
import { HabitHistoryWeek } from '../components/HabitHistoryWeek';

type Tab = 'day' | 'week' | 'month';
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// Monday of the week containing `date` (YYYY-MM-DD).
function mondayOf(date: string) {
  const d = new Date(date + 'T12:00:00');
  return shiftDate(date, -((d.getDay() + 6) % 7));
}

export default function HabitHistoryScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ score?: string; date?: string; tab?: string }>();
  const date = params.date || today();
  const liveScore = params.score != null && params.score !== '' ? Number(params.score) : null;

  const [tab, setTab] = useState<Tab>(params.tab === 'month' ? 'month' : params.tab === 'week' ? 'week' : 'day');
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(true);

  const monday = mondayOf(date);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    // This week plus the day before Monday (for "from yesterday" on Mondays).
    habits.disciplineRange(token, shiftDate(monday, -1), shiftDate(monday, 6))
      .then(rows => { if (!cancelled) setScores(Object.fromEntries(rows.map(r => [r.date, r.buildDone + r.controlDone > 0 ? r.overallScore : null]))); })
      .catch(() => { if (!cancelled) setScores({}); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, monday]);

  // The live score from the Habits screen wins for the selected day (the server may not have caught up yet).
  const scoreFor = (d: string) => (d === date && liveScore != null ? liveScore : scores[d] ?? null);
  const todayStr = today();
  const week: WeekDay[] = useMemo(() => DAY_LABELS.map((label, i) => {
    const d = shiftDate(monday, i);
    return { date: d, label, score: scoreFor(d), future: d > todayStr };
  }), [monday, scores, liveScore, date, todayStr]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.isDark ? theme.bg : '#FCE9D6' }}>
      <View style={s.header}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as any))} style={[s.iconBtn, { backgroundColor: theme.card }]} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={22} color={theme.text} />
        </Pressable>
        <Text style={[s.title, { color: theme.text }]} accessibilityRole="header">Habits</Text>
        <Pressable
          onPress={() => Alert.alert('Your habit garden', 'Every day your habit score waters a tomato plant: the higher the score, the more it grows. Score above 70 on all 7 days of a week to bloom that week’s flower.')}
          style={s.iconBtn} accessibilityRole="button" accessibilityLabel="About the habit garden">
          <Ionicons name="information-circle-outline" size={26} color={theme.text} />
        </Pressable>
      </View>

      <View style={[s.tabs, { backgroundColor: theme.card, borderColor: theme.border }]} accessibilityRole="tablist">
        {(['day', 'week', 'month'] as const).map(t => {
          const active = tab === t;
          return (
            <Pressable key={t} onPress={() => setTab(t)} hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }} style={[s.tab, active && { backgroundColor: theme.isDark ? theme.text : '#2B2A1E' }]}
                       accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={t === 'day' ? 'Day' : t === 'week' ? 'Week' : 'Month'}>
              <Text style={[s.tabText, { color: active ? (theme.isDark ? theme.bg : '#FFFFFF') : theme.text }]}>{t === 'day' ? 'Day' : t === 'week' ? 'Week' : 'Month'}</Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {tab === 'day' ? (
          <>
            <HabitHistoryDay score={scoreFor(date)} week={week} theme={theme} />
            {loading && <ActivityIndicator style={{ marginTop: 4 }} color={theme.textSecondary} />}
          </>
        ) : tab === 'week' ? (
          <HabitHistoryWeek token={token} initialDate={date} theme={theme} />
        ) : (
          <HabitHistoryMonth token={token} initialDate={date} theme={theme} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  header:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10 },
  iconBtn:   { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  title:     { fontSize: 26, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  // Half the old size (was full width minus 80, 48 tall); hitSlop keeps them easy to tap.
  tabs:      { flexDirection: 'row', alignSelf: 'center', width: '58%', padding: 2, borderRadius: 999, borderWidth: 1, marginBottom: 8 },
  tab:       { flex: 1, minHeight: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  tabText:   { fontSize: 11, fontFamily: 'Inter_600SemiBold' },
});
