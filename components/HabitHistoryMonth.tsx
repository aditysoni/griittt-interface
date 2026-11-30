// Habit history — Month tab, built on the painted garden from the design mockup (no Rive in the garden).
// A month has four 7-day weeks (days 1-7, 8-14, 15-21, 22-28), one bed slot each. A full bed appears once its week is
// done; a finished week with no logs is just bricks and soil; the week in progress is only the bed's outline, dimming
// and glowing like a loader (nothing coloured until the week is done); future weeks are open meadow.
// Tap a bed: that week's seven plants in a line, plus the week's flower if it earned one.
// Tap the flower: a bottom sheet (70% of the screen) with the week's details and the flower's quality.
// Everything is computed here from the daily scores (/habits/discipline/range); a backend summary can replace it later.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { AppTheme } from './ThemeContext';
import { habits, today } from '../lib/api';
import { BLOOM_SCORE, PaintedPlant } from './HabitHistoryDay';

// Painted art cut from the mockup (552 x 470 source px, saved at 2x): an empty meadow, the four beds, the four flowers.
const MEADOW = require('../assets/garden/month/meadow.jpg');
const BED_ART = [
  require('../assets/garden/month/bed1.png'), require('../assets/garden/month/bed2.png'),
  require('../assets/garden/month/bed3.png'), require('../assets/garden/month/bed4.png'),
];
const BED_EMPTY = [
  require('../assets/garden/month/bed1_empty.png'), require('../assets/garden/month/bed2_empty.png'),
  require('../assets/garden/month/bed3_empty.png'), require('../assets/garden/month/bed4_empty.png'),
];
const FLOWER_ART = {
  white: require('../assets/garden/month/flower_white.png'),
  white2: require('../assets/garden/month/flower_white2.png'),
  yellow: require('../assets/garden/month/flower_yellow.png'),
  pink: require('../assets/garden/month/flower_pink.png'),
};
const ART_W = 552, ART_H = 470;
// Per slot, in source px: the bed sprite box, the flower box and the badge centre.
const SLOTS = [
  { bed: [24, 40, 246, 176], flower: [184, 92, 68, 70], badge: [145, 181] },
  { bed: [280, 40, 248, 176], flower: [439, 92, 72, 70], badge: [403, 181] },
  { bed: [24, 222, 246, 184], flower: [182, 275, 68, 70], badge: [145, 364] },
  { bed: [280, 222, 248, 184], flower: [442, 275, 72, 70], badge: [403, 364] },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Day = { date: string; label: string; score: number | null; future: boolean };
type WeekStatus = 'done' | 'building' | 'future';
type Week = { index: number; days: Day[]; status: WeekStatus; score: number | null; flower: boolean; hasScores: boolean };

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const fmtDay = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;

// Flower quality = the week's average score; the flower's colour shows the tier.
function flowerTier(quality: number) {
  if (quality >= 90) return { name: 'Golden', art: 'yellow' as const, note: 'A near-perfect week. Your best kind of bloom.' };
  if (quality >= 80) return { name: 'Blush', art: 'pink' as const, note: 'A strong week. Reach 90 on average for a golden bloom.' };
  return { name: 'Fresh', art: 'white' as const, note: 'Every day above 70. Reach 80 on average for a blush bloom.' };
}
const flowerArt = (slot: number, quality: number) => {
  const a = flowerTier(quality).art;
  return FLOWER_ART[a === 'white' && slot === 3 ? 'white2' : a]; // each white flower was painted for its own bed
};

function buildWeeks(y: number, m: number, scores: Record<string, number | null>, todayStr: string): Week[] {
  return [1, 8, 15, 22].map((start, i) => {
    const days: Day[] = Array.from({ length: 7 }, (_, k) => {
      const date = ymd(y, m, start + k);
      return { date, label: WEEKDAY[new Date(date + 'T12:00:00').getDay()], score: date > todayStr ? null : scores[date] ?? null, future: date > todayStr };
    });
    const status: WeekStatus = days[0].date > todayStr ? 'future' : days[6].date >= todayStr ? 'building' : 'done';
    const scored = days.filter(x => x.score != null).map(x => x.score as number);
    const flower = status === 'done' && days.every(x => x.score != null && x.score > BLOOM_SCORE);
    return { index: i + 1, days, status, score: avg(scored), flower, hasScores: scored.length > 0 };
  });
}

// ── the week being logged: the bed's outline, dimming and glowing like a loader ──
// Line drawing of a painted bed (brick ring, soil, three tomato plants) in a 246 x 180 box, each part in the colour of
// its painted piece. `glow` draws the wide, lighter halo behind the lines.
const LINE = { brick: '#A8692F', joint: '#7E4D22', soil: '#6E4527', stem: '#3F8A2C', leaf: '#4E9A30', tomato: '#E0452E' };
const GLOW = { brick: '#F7D6A2', joint: '#EBC08C', soil: '#B8875C', stem: '#9AD46E', leaf: '#A6DC78', tomato: '#FF9C86' };
function BedLines({ width, glow }: { width: number; glow?: boolean }) {
  const c = glow ? GLOW : LINE;
  const p = (stroke: string) => ({ stroke, strokeWidth: width, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const });
  return (
    <G>
      {/* brick ring: outer edge, inner edge, brick joints */}
      <Rect x={8} y={70} width={230} height={92} rx={24} {...p(c.brick)} />
      <Rect x={24} y={80} width={198} height={52} rx={14} {...p(c.brick)} />
      {[50, 84, 118, 152, 186].map(x => <Path key={`f${x}`} d={`M${x + 8},136 L${x + 10},160`} {...p(c.joint)} />)}
      {[46, 76, 106, 136, 166, 196].map(x => <Path key={`b${x}`} d={`M${x + 6},71 L${x + 6},80`} {...p(c.joint)} />)}
      <Path d="M10,112 L24,110 M236,112 L222,110" {...p(c.joint)} />
      {/* soil mounds */}
      <Path d="M44,124 Q66,114 88,124 M100,126 Q122,116 144,126 M156,124 Q178,114 200,124" {...p(c.soil)} />
      {/* three tomato plants */}
      {[66, 122, 178].map((x, i) => (
        <G key={x}>
          <Path d={`M${x},122 C${x - 4},96 ${x + 4},70 ${x},${34 + i * 4}`} {...p(c.stem)} />
          <Ellipse cx={x - 14} cy={96} rx={12} ry={6} transform={`rotate(-30 ${x - 14} 96)`} {...p(c.leaf)} />
          <Ellipse cx={x + 14} cy={82} rx={12} ry={6} transform={`rotate(30 ${x + 14} 82)`} {...p(c.leaf)} />
          <Ellipse cx={x - 12} cy={60} rx={11} ry={5.5} transform={`rotate(-35 ${x - 12} 60)`} {...p(c.leaf)} />
          <Ellipse cx={x + 11} cy={50 + i * 3} rx={10} ry={5} transform={`rotate(35 ${x + 11} ${50 + i * 3})`} {...p(c.leaf)} />
          <Circle cx={x - 8} cy={108} r={7} {...p(c.tomato)} />
          <Circle cx={x + 9} cy={70} r={6.5} {...p(c.tomato)} />
        </G>
      ))}
    </G>
  );
}

function BuildingBed({ left, top, width, height }: { left: number; top: number; width: number; height: number }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(false);
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => {
      setStill(reduce);
      if (reduce) return;
      loop = Animated.loop(Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]));
      loop.start();
    });
    return () => loop?.stop();
  }, [pulse]);
  const glow = still ? 0.5 : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.05, 0.75] });
  const line = still ? 0.8 : pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] });
  const layer = { position: 'absolute' as const, left: 0, top: 0, width, height };
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, top, width, height }}>
      <Animated.View style={[layer, { opacity: glow }]}>
        <Svg width={width} height={height} viewBox="0 0 246 180"><BedLines width={7} glow /></Svg>
      </Animated.View>
      <Animated.View style={[layer, { opacity: line }]}>
        <Svg width={width} height={height} viewBox="0 0 246 180"><BedLines width={3} /></Svg>
      </Animated.View>
    </View>
  );
}

// ── bottom sheet: one week's details and its flower ─────────────────────────
function WeekSheet({ week, onClose, theme }: { week: Week | null; onClose: () => void; theme: AppTheme }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!week) return null;
  const q = Math.round(week.score ?? 0);
  const tier = flowerTier(q);
  const scored = week.days.filter(d => d.score != null) as (Day & { score: number })[];
  const best = scored.reduce<(Day & { score: number }) | null>((b, d) => (!b || d.score > b.score ? d : b), null);
  const low = scored.reduce<(Day & { score: number }) | null>((b, d) => (!b || d.score < b.score ? d : b), null);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close week details" />
      <View style={[s.sheet, { height: height * 0.7, backgroundColor: theme.isDark ? theme.cardElevated : '#FFF9EE', paddingBottom: insets.bottom + 12 }]}
            accessibilityViewIsModal>
        <View style={[s.handle, { backgroundColor: theme.border }]} />
        <View style={[s.row, { justifyContent: 'space-between', alignItems: 'center' }]}>
          <Text style={[s.sheetTitle, { color: theme.text }]} accessibilityRole="header">Week {week.index}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={theme.textSecondary} />
          </Pressable>
        </View>
        <Text style={[s.muted, { color: theme.textSecondary }]}>{fmtDay(week.days[0].date)} – {fmtDay(week.days[6].date)}</Text>
        <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          {/* the flower and its quality */}
          <View style={[s.qualityCard, { backgroundColor: theme.isDark ? theme.surface : '#FBF0D6' }]}
                accessible accessibilityLabel={`${tier.name} flower, quality ${q} percent`}>
            <Image source={flowerArt(week.index - 1, q)} style={s.sheetFlower} />
            <View style={{ flex: 1 }}>
              <Text style={[s.tierName, { color: theme.text }]}>{tier.name} flower</Text>
              <Text style={[s.quality, { color: theme.text }]}>{q}%<Text style={[s.qualityCap, { color: theme.textSecondary }]}> quality</Text></Text>
              <View style={[s.bar, { backgroundColor: theme.isDark ? theme.border : '#EADFC4' }]}>
                <View style={[s.barFill, { width: `${q}%` }]} />
              </View>
            </View>
          </View>
          <Text style={[s.note, { color: theme.textSecondary }]}>{tier.note}</Text>

          {/* week numbers */}
          <View style={[s.row, { gap: 10, marginTop: 16 }]}>
            {[
              ['Week score', week.score == null ? '—' : String(Math.round(week.score))],
              ['Days above 70', `${scored.filter(d => d.score > BLOOM_SCORE).length} / 7`],
              ['Best day', best ? `${best.label} ${Math.round(best.score)}` : '—'],
            ].map(([k, v]) => (
              <View key={k} style={[s.stat, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={[s.statVal, { color: theme.text }]}>{v}</Text>
                <Text style={[s.statKey, { color: theme.textSecondary }]}>{k}</Text>
              </View>
            ))}
          </View>

          {/* day by day */}
          <Text style={[s.cardTitle, { color: theme.text, marginTop: 18 }]}>Day by day</Text>
          <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-end', height: 120, marginTop: 10 }]}>
            {week.days.map(d => {
              const v = d.score ?? 0;
              return (
                <View key={d.date} style={{ alignItems: 'center', flex: 1 }} accessible accessibilityLabel={`${d.label}: ${d.score == null ? 'no score' : Math.round(v)}`}>
                  <Text style={[s.barVal, { color: theme.text }]}>{d.score == null ? '—' : Math.round(v)}</Text>
                  <View style={[s.dayBar, { height: Math.max(4, v * 0.8), backgroundColor: v > BLOOM_SCORE ? '#5FA83A' : '#D9C79A' }]} />
                  <Text style={[s.dayLabel, { color: theme.textSecondary }]}>{d.label}</Text>
                </View>
              );
            })}
          </View>
          {low && best && low.date !== best.date && (
            <Text style={[s.note, { color: theme.textSecondary, marginTop: 14 }]}>
              Lowest day was {low.label} ({Math.round(low.score)}). Keep that day above 70 to protect next week’s flower.
            </Text>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ── month tab ─────────────────────────────────────────────────────────────────
export function HabitHistoryMonth({ token, initialDate, theme }: { token: string | null; initialDate: string; theme: AppTheme }) {
  const { width: screenW } = useWindowDimensions();
  const todayStr = today();
  const [ym, setYm] = useState(() => ({ y: Number(initialDate.slice(0, 4)), m: Number(initialDate.slice(5, 7)) - 1 }));
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [sheet, setSheet] = useState<number | null>(null);

  const isCurrentMonth = ym.y === Number(todayStr.slice(0, 4)) && ym.m === Number(todayStr.slice(5, 7)) - 1;
  const prev = ym.m === 0 ? { y: ym.y - 1, m: 11 } : { y: ym.y, m: ym.m - 1 };
  const next = ym.m === 11 ? { y: ym.y + 1, m: 0 } : { y: ym.y, m: ym.m + 1 };

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    setSelected(null);
    // previous month (for the comparison) through the end of this month, capped at today
    const from = ymd(prev.y, prev.m, 1);
    const end = ymd(ym.y, ym.m, daysIn(ym.y, ym.m));
    habits.disciplineRange(token, from, end < todayStr ? end : todayStr)
      .then(rows => { if (!cancelled) setScores(Object.fromEntries(rows.map(r => [r.date, r.buildDone + r.controlDone > 0 ? r.overallScore : null]))); })
      .catch(() => { if (!cancelled) setScores({}); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, ym.y, ym.m]); // eslint-disable-line react-hooks/exhaustive-deps

  const weeks = useMemo(() => buildWeeks(ym.y, ym.m, scores, todayStr), [ym, scores, todayStr]);

  const stats = useMemo(() => {
    const monthDays = Array.from({ length: daysIn(ym.y, ym.m) }, (_, i) => ymd(ym.y, ym.m, i + 1)).filter(d => d <= todayStr);
    const vals = monthDays.map(d => scores[d] ?? null);
    const scored = vals.filter((v): v is number => v != null);
    const prevVals = Array.from({ length: daysIn(prev.y, prev.m) }, (_, i) => scores[ymd(prev.y, prev.m, i + 1)] ?? null).filter((v): v is number => v != null);
    let streak = 0, best = 0;
    for (const v of vals) { streak = v != null && v > BLOOM_SCORE ? streak + 1 : 0; best = Math.max(best, streak); }
    const score = avg(scored), prevScore = avg(prevVals);
    return {
      score, elapsed: monthDays.length, above: scored.filter(v => v > BLOOM_SCORE).length, best,
      delta: score != null && prevScore != null ? Math.round(score) - Math.round(prevScore) : null,
    };
  }, [ym, scores, todayStr]); // eslint-disable-line react-hooks/exhaustive-deps

  const doneWeeks = weeks.filter(w => w.status === 'done').length;
  const flowers = weeks.filter(w => w.flower).length;
  const building = weeks.find(w => w.status === 'building');
  const k = screenW / ART_W;
  const gardenH = ART_H * k;
  const sel = selected != null ? weeks[selected - 1] : null;

  return (
    <View>
      {/* month picker */}
      <View style={s.picker}>
        <Pressable onPress={() => setYm(prev)} style={[s.round, { backgroundColor: theme.card }]} accessibilityRole="button" accessibilityLabel="Previous month">
          <Ionicons name="chevron-back" size={20} color={theme.text} />
        </Pressable>
        <View style={[s.monthPill, { backgroundColor: theme.card }]}>
          <Text style={[s.monthText, { color: theme.text }]} accessibilityRole="header">{MONTHS[ym.m]} {ym.y}</Text>
        </View>
        <Pressable onPress={() => !isCurrentMonth && setYm(next)} disabled={isCurrentMonth}
                   style={[s.round, { backgroundColor: theme.card, opacity: isCurrentMonth ? 0.35 : 1 }]}
                   accessibilityRole="button" accessibilityLabel="Next month" accessibilityState={{ disabled: isCurrentMonth }}>
          <Ionicons name="chevron-forward" size={20} color={theme.text} />
        </Pressable>
      </View>

      {/* the painted meadow; a bed appears for each finished week */}
      <View style={{ width: screenW, height: gardenH }}>
        <Image source={MEADOW} style={{ width: screenW, height: gardenH }} resizeMode="cover" accessibilityIgnoresInvertColors />
        {weeks.map((w, i) => {
          const slot = SLOTS[i];
          const [bx, by, bw, bh] = slot.bed;
          const [fx, fy, fw, fh] = slot.flower;
          const active = selected === w.index;
          if (w.status === 'future') return null;
          const box = { position: 'absolute' as const, left: bx * k, top: by * k, width: bw * k, height: bh * k };
          const tap = (
            <Pressable onPress={() => setSelected(active ? null : w.index)} style={box}
                       accessibilityRole="button" accessibilityState={{ selected: active }}
                       accessibilityLabel={w.status === 'building'
                         ? `Week ${w.index} is still being built${w.score == null ? '' : `, score so far ${Math.round(w.score)}`}. Show its plants so far`
                         : w.hasScores ? `Week ${w.index}: score ${Math.round(w.score ?? 0)}${w.flower ? ', flower earned' : ''}. Show its plants`
                         : `Week ${w.index}: no logs, empty bed`} />
          );
          const badge = (label: string | number, small?: boolean, note?: string) => (
            <View pointerEvents="none" style={[s.badge, active && s.badgeActive, { left: slot.badge[0] * k - 40, top: slot.badge[1] * k - 28 }, note ? { height: 64 } : null]}>
              <Text style={s.badgeWeek}>Week {w.index}</Text>
              <Text style={[s.badgeScore, small && { fontSize: 14 }]}>{label}</Text>
              {note && <Text style={s.badgeNote}>{note}</Text>}
            </View>
          );
          if (w.status === 'building') {
            // being logged: nothing coloured yet, just the bed's outline dimming and glowing
            return (
              <React.Fragment key={w.index}>
                <BuildingBed left={bx * k} top={by * k} width={bw * k} height={bh * k} />
                {tap}
                <View pointerEvents="none" style={[s.badge, s.badgeLoading, active && s.badgeActive, { left: slot.badge[0] * k - 50, top: slot.badge[1] * k - 28 }]}>
                  <Text style={s.badgeWeek}>Week {w.index}</Text>
                  <View style={[s.row, { alignItems: 'center', gap: 5 }]}>
                    <ActivityIndicator size="small" color="#FFFFFF" style={{ transform: [{ scale: 0.7 }] }} />
                    <Text style={s.badgeLoadingText}>Growing</Text>
                  </View>
                </View>
              </React.Fragment>
            );
          }
          if (!w.hasScores) {
            // the week is over but nothing was logged: just the bricks
            return (
              <React.Fragment key={w.index}>
                <Image source={BED_EMPTY[i]} style={box} />
                {tap}
                {badge('No logs', true)}
              </React.Fragment>
            );
          }
          return (
            <React.Fragment key={w.index}>
              <Image source={BED_ART[i]} style={box} />
              {tap}
              {w.flower && w.score != null && (
                <Pressable onPress={() => setSheet(w.index)} style={{ position: 'absolute', left: fx * k, top: fy * k, width: fw * k, height: fh * k }}
                           accessibilityRole="button" accessibilityLabel={`Week ${w.index} flower. Show its quality`}>
                  <Image source={flowerArt(i, w.score)} style={{ width: '100%', height: '100%' }} />
                </Pressable>
              )}
              {badge(Math.round(w.score ?? 0))}
            </React.Fragment>
          );
        })}
        {doneWeeks === 0 && (
          <View style={s.banner} pointerEvents="none">
            <Text style={{ fontSize: 14 }}>🌱</Text>
            <Text style={s.bannerText}>
              {building ? 'Your garden is getting built. Each bed finishes when its week is done.' : 'No garden this month yet.'}
            </Text>
          </View>
        )}
        {loading && <ActivityIndicator style={{ position: 'absolute', top: 10, right: 14 }} color="#FFFFFF" />}
      </View>

      {/* tapped week: its seven plants, then its flower */}
      {sel && (
        <View style={[s.card, { backgroundColor: theme.card, borderColor: theme.border, marginTop: -18 }]}>
          <View style={[s.row, { justifyContent: 'space-between', alignItems: 'center' }]}>
            <Text style={[s.cardTitle, { color: theme.text }]}>
              Week {sel.index} <Text style={{ fontFamily: 'Inter_500Medium', color: theme.textSecondary }}>({fmtDay(sel.days[0].date)} – {fmtDay(sel.days[6].date)})</Text>
            </Text>
            <Pressable onPress={() => setSelected(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close week">
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>
          {sel.status === 'building' && (
            <Text style={[s.muted, { color: theme.textSecondary, marginTop: 4 }]}>
              Your garden is getting built. {sel.days.filter(d => d.future).length} day{sel.days.filter(d => d.future).length === 1 ? '' : 's'} to go this week.
            </Text>
          )}
          <View style={[s.row, { justifyContent: 'space-between', marginTop: 12 }]}>
            {sel.days.map(d => (
              <View key={d.date} style={{ alignItems: 'center', width: 44 }}
                    accessible accessibilityLabel={`${d.label} ${fmtDay(d.date)}: ${d.score == null ? (d.future ? 'not yet' : 'no score') : Math.round(d.score)}`}>
                <PaintedPlant score={d.future ? null : d.score} future={d.future} size={46} />
                <Text style={[s.dayLabel, { color: theme.textSecondary }]}>{d.label}</Text>
                <Text style={[s.dayScore, { color: theme.text }]}>{d.score == null ? '—' : Math.round(d.score)}</Text>
              </View>
            ))}
          </View>
          {sel.status === 'done' && (
            sel.flower && sel.score != null ? (
              <Pressable onPress={() => setSheet(sel.index)} style={[s.flowerRow, { backgroundColor: theme.isDark ? theme.surface : '#FBF3DC' }]}
                         accessibilityRole="button" accessibilityLabel={`Week ${sel.index} flower. Show its quality`}>
                <Image source={flowerArt(sel.index - 1, sel.score)} style={s.flowerIconSm} />
                <Text style={[s.flowerText, { color: theme.text }]}>This week bloomed a {flowerTier(sel.score).name.toLowerCase()} flower</Text>
                <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
              </Pressable>
            ) : (
              <View style={[s.flowerRow, { backgroundColor: theme.isDark ? theme.surface : '#FBF3DC' }]}>
                <Text style={[s.flowerText, { color: theme.text }]}>No flower this week: every day needs to score above 70</Text>
              </View>
            )
          )}
        </View>
      )}

      {/* monthly score + flowers earned */}
      <View style={[s.card, s.row, { backgroundColor: theme.card, borderColor: theme.border }, !sel && { marginTop: -18 }]}>
        <View style={{ flex: 1.3 }} accessible accessibilityLabel={`Monthly habit score ${stats.score == null ? 'none yet' : Math.round(stats.score)} out of 100`}>
          <Text style={[s.cardTitle, { color: theme.text }]}>Monthly Habit Score</Text>
          <Text style={[s.big, { color: theme.text }]}>{stats.score == null ? '—' : Math.round(stats.score)}<Text style={[s.bigOf, { color: theme.text }]}> / 100</Text></Text>
          {stats.delta != null && (
            <View style={[s.deltaPill, { backgroundColor: stats.delta >= 0 ? '#DDF0C8' : '#F8DDD6' }]}>
              <Ionicons name={stats.delta >= 0 ? 'arrow-up' : 'arrow-down'} size={13} color={stats.delta >= 0 ? '#2E7D32' : '#C0392B'} />
              <Text style={[s.deltaText, { color: stats.delta >= 0 ? '#2E7D32' : '#C0392B' }]}>{stats.delta >= 0 ? '+' : ''}{stats.delta} from {MONTHS[prev.m]}</Text>
            </View>
          )}
        </View>
        <View style={[s.divider, { backgroundColor: theme.border }]} />
        <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`Flowers earned: ${flowers} of ${weeks.length}`}>
          <Text style={[s.cardTitle, { color: theme.text }]}>Flowers Earned</Text>
          <View style={[s.row, { alignItems: 'center', gap: 8, marginTop: 14 }]}>
            <Image source={FLOWER_ART.yellow} style={s.flowerIcon} />
            <Text style={[s.flowers, { color: theme.text }]}>{flowers}<Text style={{ color: theme.textSecondary, fontFamily: 'Inter_600SemiBold' }}> / {weeks.length}</Text></Text>
          </View>
        </View>
      </View>

      {/* monthly insights */}
      <View style={[s.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={[s.row, { alignItems: 'center', gap: 10 }]}>
          <Ionicons name="stats-chart" size={22} color="#43A047" />
          <Text style={[s.cardTitle, { color: theme.text, fontSize: 17 }]}>Monthly Insights</Text>
        </View>
        {[
          `${stats.above} / ${stats.elapsed} days above ${BLOOM_SCORE}`,
          `${stats.best} day streak (best this month)`,
          stats.delta == null ? `No ${MONTHS[prev.m]} score to compare yet`
            : stats.delta >= 0 ? `+${stats.delta} improvement from last month` : `${stats.delta} from last month, keep watering`,
        ].map(line => (
          <View key={line} style={[s.row, { alignItems: 'center', gap: 12, marginTop: 14 }]}>
            <Ionicons name="checkmark-circle" size={22} color="#43A047" />
            <Text style={[s.insight, { color: theme.text }]}>{line}</Text>
          </View>
        ))}
      </View>

      <WeekSheet week={sheet != null ? weeks[sheet - 1] : null} onClose={() => setSheet(null)} theme={theme} />
    </View>
  );
}

const s = StyleSheet.create({
  row:          { flexDirection: 'row' },
  picker:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, marginTop: 4, marginBottom: 10 },
  round:        { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  monthPill:    { paddingHorizontal: 22, paddingVertical: 9, borderRadius: 999 },
  monthText:    { fontSize: 18, fontFamily: 'Inter_800ExtraBold' },
  badge:        { position: 'absolute', width: 80, height: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: '#5C6A2A', borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.45)' },
  badgeActive:  { borderColor: '#FFFFFF', borderWidth: 2.5 },
  badgeWeek:    { color: '#FFFFFF', fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  badgeLoading: { width: 100, backgroundColor: '#8C8C84', borderColor: 'rgba(255,255,255,0.6)' },
  badgeLoadingText: { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_700Bold' },
  badgeNote:    { color: '#E4F1C8', fontSize: 10, lineHeight: 12, fontFamily: 'Inter_600SemiBold' },
  badgeScore:   { color: '#FFFFFF', fontSize: 21, lineHeight: 25, fontFamily: 'Inter_800ExtraBold' },
  banner:       { position: 'absolute', top: 8, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(58,72,24,0.82)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, maxWidth: '92%' },
  bannerText:   { color: '#FFFFFF', fontSize: 13, fontFamily: 'Inter_600SemiBold', flexShrink: 1 },
  card:         { marginHorizontal: 16, marginTop: 14, padding: 16, borderRadius: 24, borderWidth: 1 },
  cardTitle:    { fontSize: 16, fontFamily: 'Inter_800ExtraBold' },
  muted:        { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_500Medium' },
  dayLabel:     { fontSize: 11, fontFamily: 'Inter_600SemiBold', marginTop: 4 },
  dayScore:     { fontSize: 13, fontFamily: 'Inter_800ExtraBold' },
  flowerRow:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 999, minHeight: 44, paddingVertical: 6, paddingHorizontal: 14, marginTop: 14 },
  flowerText:   { fontSize: 14, fontFamily: 'Inter_600SemiBold', flexShrink: 1, textAlign: 'center' },
  flowerIcon:   { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: '#F3E6C4' },
  flowerIconSm: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: '#F3E6C4' },
  big:          { fontSize: 40, lineHeight: 46, fontFamily: 'Inter_900Black', letterSpacing: -1, marginTop: 8 },
  bigOf:        { fontSize: 22, fontFamily: 'Inter_600SemiBold', letterSpacing: 0 },
  deltaPill:    { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, marginTop: 6 },
  deltaText:    { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  divider:      { width: 1, marginHorizontal: 14 },
  flowers:      { fontSize: 26, fontFamily: 'Inter_800ExtraBold' },
  insight:      { fontSize: 15, fontFamily: 'Inter_500Medium', flexShrink: 1 },
  // bottom sheet
  backdrop:     { flex: 1, backgroundColor: 'rgba(20,16,8,0.45)' },
  sheet:        { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 10 },
  handle:       { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginBottom: 12 },
  sheetTitle:   { fontSize: 24, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  qualityCard:  { flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: 22, padding: 16, marginTop: 16 },
  sheetFlower:  { width: 92, height: 92, borderRadius: 46, borderWidth: 3, borderColor: '#F3E6C4' },
  tierName:     { fontSize: 18, fontFamily: 'Inter_800ExtraBold' },
  quality:      { fontSize: 34, lineHeight: 40, fontFamily: 'Inter_900Black', marginTop: 2 },
  qualityCap:   { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  bar:          { height: 10, borderRadius: 5, marginTop: 8, overflow: 'hidden' },
  barFill:      { height: '100%', borderRadius: 5, backgroundColor: '#5FA83A' },
  note:         { fontSize: 14, lineHeight: 20, fontFamily: 'Inter_500Medium', marginTop: 12 },
  stat:         { flex: 1, borderRadius: 16, borderWidth: 1, paddingVertical: 12, alignItems: 'center' },
  statVal:      { fontSize: 18, fontFamily: 'Inter_800ExtraBold' },
  statKey:      { fontSize: 11, fontFamily: 'Inter_600SemiBold', marginTop: 2, textAlign: 'center' },
  barVal:       { fontSize: 11, fontFamily: 'Inter_700Bold', marginBottom: 4 },
  dayBar:       { width: 18, borderRadius: 6 },
});
