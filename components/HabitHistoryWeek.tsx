// Habit history — Week tab, built on the painted scene from the design mockup: the bunny in its sun hat beside a long
// raised bed. Over it: the weekly score gauge, one painted tomato plant per day (fuller with that day's score) and a
// badge per day. Below: weekly progress (days above 70), the weekly flower reward and weekly insights.
// Weeks run Monday to Sunday, like the Day tab. Computed here from /habits/discipline/range.

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AppTheme } from './ThemeContext';
import { habits, shiftDate, today } from '../lib/api';
import { GaugeArc, gaugeArcBox } from './ScoreGauge';
import { BLOOM_SCORE, PaintedPlant } from './HabitHistoryDay';

// Scene art: 622 x 490 source px (saved at 2x), the painted gauge and plants removed.
const SCENE = require('../assets/garden/week/week-scene.jpg');
const REWARD = require('../assets/garden/week/reward-sprout.png');  // 432 x 342
const FLOWER = require('../assets/garden/month/flower_yellow.png');
const ART_W = 622, ART_H = 490;
const PLANT_X = [168, 232, 296, 360, 424, 488, 552];   // day columns on the bed (source px)
const BED_Y = 378, BADGE_Y = 405;                        // plant base and badge top (source px)
const ARC = { cx: 310, cy: 175, r: 149 };                // where the painted gauge was (source px, stroke centre)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmt = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
function mondayOf(date: string) {
  const d = new Date(date + 'T12:00:00');
  return shiftDate(date, -((d.getDay() + 6) % 7));
}

type Row = { score: number | null; done: number };

export function HabitHistoryWeek({ token, initialDate, theme }: { token: string | null; initialDate: string; theme: AppTheme }) {
  const { width: screenW } = useWindowDimensions();
  const todayStr = today();
  const [monday, setMonday] = useState(() => mondayOf(initialDate));
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [loading, setLoading] = useState(true);
  const isCurrent = monday === mondayOf(todayStr);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    const end = shiftDate(monday, 6);
    habits.disciplineRange(token, shiftDate(monday, -7), end < todayStr ? end : todayStr)   // this week + last week
      .then(rs => { if (!cancelled) setRows(Object.fromEntries(rs.map(r => {
        const done = r.buildDone + r.controlDone;
        return [r.date, { score: done > 0 ? r.overallScore : null, done }];
      }))); })
      .catch(() => { if (!cancelled) setRows({}); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, monday]); // eslint-disable-line react-hooks/exhaustive-deps

  const week = useMemo(() => DAY_LABELS.map((label, i) => {
    const date = shiftDate(monday, i);
    const future = date > todayStr;
    return { date, label, future, score: future ? null : rows[date]?.score ?? null, done: future ? 0 : rows[date]?.done ?? 0 };
  }), [monday, rows, todayStr]);
  const stats = useMemo(() => {
    const scored = week.filter(d => d.score != null).map(d => d.score as number);
    const last = DAY_LABELS.map((_, i) => rows[shiftDate(monday, i - 7)]?.score ?? null).filter((v): v is number => v != null);
    const score = avg(scored), lastScore = avg(last);
    const elapsed = week.filter(d => !d.future).length;
    const above = week.filter(d => d.score != null && d.score > BLOOM_SCORE).length;
    const missed = week.some(d => !d.future && (d.score == null || d.score <= BLOOM_SCORE));
    return {
      score, above, missed, elapsed,
      delta: score != null && lastScore != null ? Math.round(score) - Math.round(lastScore) : null,
      consistency: elapsed ? Math.round(100 * week.filter(d => !d.future && d.done > 0).length / elapsed) : null,
      completed: week.reduce((n, d) => n + d.done, 0),
    };
  }, [week, rows, monday]);

  const k = screenW / ART_W;
  const sceneH = ART_H * k;
  // our gauge sits exactly over the painted one; its cream track hides what is left of it
  const scale = (ARC.r * k / 86) * (180 / 150);
  const box = gaugeArcBox(scale);
  const gaugeLeft = ARC.cx * k - box.cx, gaugeTop = ARC.cy * k - box.cy;
  const trackTheme = { ...theme, surface: '#F2E3CB' };
  const reward = stats.above === 7 ? { title: 'Your weekly flower bloomed!', body: 'All 7 days above 70. Beautiful work.' }
    : stats.missed ? { title: 'Next week’s flower is waiting', body: 'Score above 70 every day next week to bloom it.' }
    : { title: 'Weekly Reward', body: `Complete ${7 - stats.above} more day${7 - stats.above === 1 ? '' : 's'} above 70 to bloom your weekly flower!` };

  return (
    <View>
      {/* week picker */}
      <View style={s.picker}>
        <Pressable onPress={() => setMonday(shiftDate(monday, -7))} style={[s.round, { backgroundColor: theme.card }]} accessibilityRole="button" accessibilityLabel="Previous week">
          <Ionicons name="chevron-back" size={20} color={theme.text} />
        </Pressable>
        <View style={[s.rangePill, { backgroundColor: theme.card }]}>
          <Text style={[s.rangeText, { color: theme.text }]} accessibilityRole="header">{fmt(monday)} – {fmt(shiftDate(monday, 6))}</Text>
        </View>
        <Pressable onPress={() => !isCurrent && setMonday(shiftDate(monday, 7))} disabled={isCurrent}
                   style={[s.round, { backgroundColor: theme.card, opacity: isCurrent ? 0.35 : 1 }]}
                   accessibilityRole="button" accessibilityLabel="Next week" accessibilityState={{ disabled: isCurrent }}>
          <Ionicons name="chevron-forward" size={20} color={theme.text} />
        </Pressable>
      </View>

      {/* painted scene with the live gauge, plants and day badges */}
      <View style={{ width: screenW, height: sceneH }}>
        <Image source={SCENE} style={{ width: screenW, height: sceneH }} accessibilityIgnoresInvertColors />
        <View style={{ position: 'absolute', left: gaugeLeft, top: gaugeTop, width: box.width, height: box.height }}
              accessible accessibilityLabel={stats.score == null ? 'Weekly habit score: none yet' : `Weekly habit score ${Math.round(stats.score)} out of 100`}>
          <GaugeArc score={stats.score} theme={trackTheme} scale={scale} />
          <View style={[s.gaugeText, { top: box.cy - 50 * k - 22 }]} pointerEvents="none">
            <Text style={s.big}>{stats.score == null ? '—' : Math.round(stats.score)}<Text style={s.bigOf}> / 100</Text></Text>
            <Text style={s.cap}>WEEKLY HABIT SCORE</Text>
            {stats.delta != null && (
              <View style={[s.deltaPill, { backgroundColor: stats.delta >= 0 ? 'rgba(221,240,200,0.92)' : 'rgba(248,221,214,0.92)' }]}>
                <Ionicons name={stats.delta >= 0 ? 'arrow-up' : 'arrow-down'} size={13} color={stats.delta >= 0 ? '#2E7D32' : '#C0392B'} />
                <Text style={[s.deltaText, { color: stats.delta >= 0 ? '#2E7D32' : '#C0392B' }]}>{stats.delta >= 0 ? '+' : ''}{stats.delta} from last week</Text>
              </View>
            )}
          </View>
        </View>
        {week.map((d, i) => {
          const pw = 64 * k;
          return (
            <View key={d.date} style={{ position: 'absolute', left: PLANT_X[i] * k - pw / 2, top: BED_Y * k - pw * (106 / 78) }} pointerEvents="none">
              <PaintedPlant score={d.score} future={d.future} size={pw} />
            </View>
          );
        })}
        {week.map((d, i) => (
          <View key={`b${d.date}`} style={[s.dayBadge, { left: PLANT_X[i] * k - 21, top: BADGE_Y * k - 1 }]}
                accessible accessibilityLabel={`${d.label}: ${d.score == null ? (d.future ? 'not yet' : 'no score') : Math.round(d.score)}`}>
            <Text style={[s.dayLabel, d.future && s.muted]}>{d.label}</Text>
            <Text style={[s.dayScore, d.future && s.muted]}>{d.score == null ? '—' : Math.round(d.score)}</Text>
          </View>
        ))}
        {loading && <ActivityIndicator style={{ position: 'absolute', top: 8, right: 14 }} color="#7A6A4A" />}
      </View>

      {/* weekly progress: days above 70 */}
      <View style={[s.card, { backgroundColor: theme.card, borderColor: theme.border, marginTop: -16 }]}
            accessible accessibilityLabel={`Weekly progress: ${stats.above} of 7 days above ${BLOOM_SCORE}`}>
        <View style={[s.row, { justifyContent: 'space-between', alignItems: 'center' }]}>
          <Text style={[s.cardTitle, { color: theme.text }]}>Weekly Progress</Text>
          <Text style={[s.daysText, { color: theme.textSecondary }]}><Text style={{ color: '#2E7D32' }}>{stats.above}</Text> / 7 days</Text>
        </View>
        <View style={[s.row, s.checks, { backgroundColor: theme.isDark ? theme.surface : '#F7F1E6' }]}>
          {week.map(d => (d.score != null && d.score > BLOOM_SCORE
            ? <Ionicons key={d.date} name="checkmark-circle" size={30} color="#43A047" />
            : <View key={d.date} style={[s.emptyDot, { borderColor: theme.border }]} />))}
        </View>
      </View>

      {/* weekly reward */}
      <View style={[s.reward, { backgroundColor: theme.isDark ? theme.surface : '#F3F2D6', borderColor: theme.isDark ? theme.border : '#E6E6B8' }]}>
        <Image source={FLOWER} style={s.rewardFlower} />
        <View style={{ flex: 1 }}>
          <Text style={[s.rewardTitle, { color: theme.text }]}>{reward.title}</Text>
          <Text style={[s.rewardBody, { color: theme.textSecondary }]}>{reward.body}</Text>
        </View>
        <Image source={REWARD} style={{ width: 96, height: 76 }} accessibilityIgnoresInvertColors />
      </View>

      {/* weekly insights */}
      <View style={[s.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={[s.row, { alignItems: 'center', gap: 10 }]}>
          <Ionicons name="stats-chart" size={22} color="#43A047" />
          <Text style={[s.cardTitle, { color: theme.text, fontSize: 17 }]}>Weekly Insights</Text>
        </View>
        <View style={[s.row, { marginTop: 14 }]}>
          {[
            [stats.delta == null ? '—' : `${stats.delta >= 0 ? '+' : ''}${stats.delta}`, 'vs. last week'],
            [stats.consistency == null ? '—' : `${stats.consistency}%`, 'consistency'],
            [String(stats.completed), 'habits completed'],
          ].map(([v, k2], i) => (
            <View key={k2} style={[s.insight, i > 0 && { borderLeftWidth: 1, borderLeftColor: theme.border }]} accessible accessibilityLabel={`${v} ${k2}`}>
              <Text style={s.insightVal}>{v}</Text>
              <Text style={[s.insightKey, { color: theme.textSecondary }]}>{k2}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row:          { flexDirection: 'row' },
  picker:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, marginTop: 4, marginBottom: 10 },
  round:        { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rangePill:    { paddingHorizontal: 22, paddingVertical: 9, borderRadius: 999 },
  rangeText:    { fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  gaugeText:    { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  big:          { fontSize: 40, lineHeight: 46, color: '#2F3A1A', fontFamily: 'Inter_900Black', letterSpacing: -1 },
  bigOf:        { fontSize: 22, color: '#2F3A1A', fontFamily: 'Inter_700Bold', letterSpacing: 0 },
  cap:          { fontSize: 11, letterSpacing: 1.6, color: '#6E6656', fontFamily: 'Inter_700Bold', marginTop: 2 },
  deltaPill:    { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, marginTop: 8 },
  deltaText:    { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  dayBadge:     { position: 'absolute', width: 42, height: 40, borderRadius: 10, backgroundColor: '#F8EBCF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E8D3A6' },
  dayLabel:     { fontSize: 10, color: '#5A4A30', fontFamily: 'Inter_600SemiBold' },
  dayScore:     { fontSize: 14, lineHeight: 17, color: '#3A2E1C', fontFamily: 'Inter_800ExtraBold' },
  muted:        { color: '#B3A385' },
  card:         { marginHorizontal: 16, marginTop: 14, padding: 16, borderRadius: 24, borderWidth: 1 },
  cardTitle:    { fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  daysText:     { fontSize: 15, fontFamily: 'Inter_700Bold' },
  checks:       { justifyContent: 'space-around', alignItems: 'center', borderRadius: 999, paddingVertical: 8, marginTop: 12 },
  emptyDot:     { width: 26, height: 26, borderRadius: 13, borderWidth: 2.5, margin: 2 },
  reward:       { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 14, paddingLeft: 14, paddingRight: 6, paddingVertical: 10, borderRadius: 24, borderWidth: 1 },
  rewardFlower: { width: 48, height: 48, borderRadius: 24 },
  rewardTitle:  { fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  rewardBody:   { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_500Medium', marginTop: 2 },
  insight:      { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  insightVal:   { fontSize: 26, color: '#2E7D32', fontFamily: 'Inter_800ExtraBold' },
  insightKey:   { fontSize: 13, fontFamily: 'Inter_500Medium', marginTop: 2, textAlign: 'center' },
});
