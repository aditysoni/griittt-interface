// Habit history — Day tab: the bunny watering today's plant (Rive), today's plant status,
// this week's days above 70, and a row of seven painted tomato plants (one per day, fuller and fruitier with the score).

import React, { useEffect } from 'react';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Rive, { AutoBind, Fit, useRive, useRiveNumber } from 'rive-react-native';
import type { AppTheme } from './ThemeContext';

// artboard HabitDay, view model HabitDay: growthProgress (0-100, the habit score), habitCompleted (trigger), pointsEarned,
// celebrate (trigger). The score band drives the scene: under 20 the can rests and the bunny is sad; 20-40 a little water,
// neutral face; 40-60 more water, a little happy; 60-80 full pour, happy; 80-100 excited and the plant sways.
const HABIT_DAY_RIV = require('../assets/garden/grittt-habit-day-v11.riv');

// The whole bunny-watering scene spans the full screen width (no side margins), uncropped.
const SCENE_ASPECT = 470 / 390; // artboard height / width

function sceneLabel(score: number | null) {
  if (score == null || score < 20) return 'The bunny sits sadly beside its watering can';
  if (score < 40) return 'The bunny gives the plant a little water';
  if (score < 60) return 'The bunny waters the plant with a small smile';
  if (score < 80) return 'The bunny happily waters the plant';
  return 'The bunny is excited and the plant is thriving';
}

export const BLOOM_SCORE = 70; // a day counts toward the weekly flower when its score is above this

// Painted tomato plants from the design mockup (78 x 106 source px, saved at 3x), smallest to fullest.
const PLANT_ART = {
  soil: require('../assets/garden/plants/plant_soil.png'),
  thu: require('../assets/garden/plants/plant_thu.png'),   // one ripe tomato
  tue: require('../assets/garden/plants/plant_tue.png'),   // ripening fruit
  sat: require('../assets/garden/plants/plant_sat.png'),   // two tomatoes
  mon: require('../assets/garden/plants/plant_mon.png'),   // two ripe tomatoes, staked
  wed: require('../assets/garden/plants/plant_wed.png'),   // tall, two big tomatoes
  fri: require('../assets/garden/plants/plant_fri.png'),   // tallest, three tomatoes
};
const PLANT_ASPECT = 106 / 78;
function plantFor(score: number) {
  if (score >= 90) return PLANT_ART.fri;
  if (score >= 88) return PLANT_ART.wed;
  if (score >= 82) return PLANT_ART.mon;
  if (score >= 75) return PLANT_ART.sat;
  if (score >= 65) return PLANT_ART.tue;
  return PLANT_ART.thu;
}

export type WeekDay = { date: string; label: string; score: number | null; future: boolean };

function plantStatus(score: number | null) {
  if (score == null) return { title: 'Not planted yet', body: 'Complete a habit to plant today' };
  if (score > BLOOM_SCORE) return { title: 'Healthy', body: 'Based on your habit score' };
  if (score >= 40) return { title: 'Growing', body: 'A few more habits to thrive' };
  return { title: 'Thirsty', body: 'Water it with a habit or two' };
}

function bloomLine(week: WeekDay[]) {
  const above = week.filter(d => d.score != null && d.score > BLOOM_SCORE).length;
  const missed = week.some(d => !d.future && (d.score == null || d.score <= BLOOM_SCORE));
  if (above === 7) return 'Your weekly flower bloomed!';
  if (missed) return 'Next week’s flower is waiting for you';
  const left = 7 - above;
  return `${left} day${left === 1 ? '' : 's'} to bloom your weekly flower!`;
}

// One day's plant: a painted tomato plant with fruit, fuller for higher scores; a bare mound when nothing was logged
// (faded for days still to come). Below 50 the smallest plant is drawn a little smaller.
export function PaintedPlant({ score, size, future }: { score: number | null; size: number; future?: boolean }) {
  const h = size * PLANT_ASPECT;
  const small = score != null && score < 50;
  return (
    <View style={{ width: size, height: h, alignItems: 'center', justifyContent: 'flex-end' }} pointerEvents="none">
      <Image source={score == null ? PLANT_ART.soil : plantFor(score)} resizeMode="contain"
             style={{ width: small ? size * 0.82 : size, height: small ? h * 0.82 : h, opacity: future ? 0.45 : 1 }} />
    </View>
  );
}

export function HabitHistoryDay({ score, week, theme }: {
  score: number | null; week: WeekDay[]; theme: AppTheme;
}) {
  const { width: screenW } = useWindowDimensions();
  const sceneH = Math.round(screenW * SCENE_ASPECT);
  const [setSceneRef, sceneRef] = useRive();
  const [, setSceneGrowth] = useRiveNumber(sceneRef, 'growthProgress');
  useEffect(() => { if (sceneRef) setSceneGrowth(score == null ? 0 : Math.max(0, Math.min(100, score))); }, [sceneRef, score, setSceneGrowth]);

  const status = plantStatus(score);
  const above = week.filter(d => d.score != null && d.score > BLOOM_SCORE).length;

  return (
    <View>
      <View style={{ width: screenW, height: sceneH, marginTop: 4 }} pointerEvents="none"
            accessible accessibilityRole="image" accessibilityLabel={`${sceneLabel(score)}. ${status.title}.`}>
        {/* Contain: the whole garden and bunny are always visible */}
        <Rive ref={setSceneRef} source={HABIT_DAY_RIV} artboardName="HabitDay" stateMachineName="State Machine 1"
              dataBinding={AutoBind(true)} fit={Fit.Contain} autoplay style={{ width: '100%', height: '100%' }} />
      </View>

      {/* Today's plant + this week */}
      <View style={[s.card, s.row, { backgroundColor: theme.card, borderColor: theme.border, marginTop: -16 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[s.cardTitle, { color: theme.text }]}>Today’s Plant</Text>
          <View style={[s.row, { gap: 12, marginTop: 10, alignItems: 'center' }]}>
            <Text style={{ fontSize: 34 }} accessible={false}>🍅</Text>
            <View style={{ flex: 1 }}>
              <Text style={[s.statusTitle, { color: theme.text }]}>{status.title}</Text>
              <Text style={[s.muted, { color: theme.textSecondary }]}>{status.body}</Text>
            </View>
          </View>
        </View>
        <View style={[s.divider, { backgroundColor: theme.border }]} />
        <View style={{ flex: 1 }} accessible accessibilityLabel={`This week: ${above} of 7 days above ${BLOOM_SCORE}`}>
          <Text style={[s.cardTitle, { color: theme.text }]}>This Week</Text>
          <View style={[s.row, { gap: 8, marginTop: 10, alignItems: 'center' }]}>
            <Text style={{ fontSize: 22 }}>🌼</Text>
            <Text style={[s.statusTitle, { color: theme.text }]}>{above} / 7 days</Text>
          </View>
          <View style={[s.row, { gap: 4, marginTop: 10 }]}>
            {week.map(d => {
              const hit = d.score != null && d.score > BLOOM_SCORE;
              return hit
                ? <Ionicons key={d.date} name="checkmark-circle" size={18} color="#43A047" />
                : <View key={d.date} style={[s.emptyDot, { borderColor: theme.border }]} />;
            })}
          </View>
        </View>
      </View>

      {/* Your garden this week */}
      <View style={[s.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[s.cardTitle, { color: theme.text }]}>Your Garden <Text style={{ fontFamily: 'Inter_500Medium', color: theme.textSecondary }}>(This Week)</Text></Text>
        <View style={[s.row, { justifyContent: 'space-between', marginTop: 12 }]}>
          {week.map(d => (
            <View key={d.date} style={{ alignItems: 'center', width: 48 }}
                  accessible accessibilityLabel={`${d.label}: ${d.score == null ? (d.future ? 'not yet' : 'no score') : Math.round(d.score)}`}>
              <PaintedPlant score={d.future ? null : d.score} future={d.future} size={51} />
              <Text style={[s.dayLabel, { color: theme.textSecondary }]}>{d.label}</Text>
              <Text style={[s.dayScore, { color: theme.text }]}>{d.score == null ? '—' : Math.round(d.score)}</Text>
            </View>
          ))}
        </View>
        <View style={[s.bloom, { backgroundColor: theme.isDark ? theme.surface : '#FBF3DC' }]}>
          <Text style={{ fontSize: 16 }}>🌼</Text>
          <Text style={[s.bloomText, { color: theme.text }]}>{bloomLine(week)}</Text>
          <Text style={{ fontSize: 16 }}>🌻</Text>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row:         { flexDirection: 'row' },
  card:        { marginHorizontal: 16, marginBottom: 14, padding: 16, borderRadius: 24, borderWidth: 1 },
  cardTitle:   { fontSize: 16, fontFamily: 'Inter_800ExtraBold' },
  statusTitle: { fontSize: 17, fontFamily: 'Inter_800ExtraBold' },
  muted:       { fontSize: 12, lineHeight: 16, fontFamily: 'Inter_500Medium', marginTop: 2 },
  divider:     { width: 1, marginHorizontal: 14 },
  emptyDot:    { width: 16, height: 16, borderRadius: 8, borderWidth: 2, margin: 1 },
  dayLabel:    { fontSize: 11, fontFamily: 'Inter_600SemiBold', marginTop: 2 },
  dayScore:    { fontSize: 13, fontFamily: 'Inter_800ExtraBold' },
  bloom:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 14, marginTop: 14 },
  bloomText:   { fontSize: 14, fontFamily: 'Inter_600SemiBold', flexShrink: 1, textAlign: 'center' },
});
