// Food Inventory — after the bunny opens the storeroom door:
//   FoodShelves:   a lamp-lit shelf unit, one carrot crate per week with its date tag and weekly food quality.
//   FoodWeek:      one week's quality (big number + carrot bunch) and a row per day with a quality bar.
//   FoodDay:       one day: its quality, what was eaten (by meal, with totals), the check-in answers and any note.
// Weeks run Monday to Sunday. Scores are each day's check-in score from /fuel/questions/score, the same number the
// Food tab's bunny gauge shows (days with nothing answered are missing).
// Art (lamp, crate, carrots, carrot icon) is cut from the design mockup.

import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { fuel, fuelQuestions, shiftDate, today, FoodItem, FuelQuestionAnswer, MealTime } from '../lib/api';
import { foodIntakeStorage, INTAKE_OPTIONS, IntakeEntry } from '../lib/foodIntake';
import { FoodCheckIn, FoodFeel, foodStorage } from '../lib/storage';
import { FoodDetail, FoodDetailMap, foodDetailStorage, summarizeNutrition } from '../lib/foodDetails';

const LAMP = require('../assets/food/lamp.png');           // 450 x 234
const CRATE = require('../assets/food/crate.png');         // 288 x 282
const CARROTS = require('../assets/food/carrots.png');     // 480 x 348
const CARROT_ICON = require('../assets/food/carrot-icon.png'); // 174 x 150, soft dark-brown backing (blends on C.row)
const CARROT_CUT = require('../assets/food/carrot-icon-cut.png'); // the same carrot with that backing keyed out, for other colours

export const INVENTORY_BG = '#1E150F';
const C = { cream: '#F3E6D3', muted: '#BFAE98', faint: '#8E7D68', card: '#2A1F17', cardLine: '#3A2C20', row: '#241A13',
  plank: '#3A2A1E', plankTop: '#54402C', tag: '#E9CFA5', tagText: '#3A2A1C', badge: '#3F4A22', badgeLine: '#5E6B33', badgeText: '#E7F0C8' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKS_BACK = 12;

const fmt = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export function mondayOf(date: string) {
  const d = new Date(date + 'T12:00:00');
  return shiftDate(date, -((d.getDay() + 6) % 7));
}
const barColor = (v: number) => (v >= 70 ? '#9CC75A' : v >= 50 ? '#E8C45A' : '#E07A4A');

function useFoodScores(token: string | null, from: string, to: string) {
  const [scores, setScores] = useState<Record<string, number | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setLoading(true); setError(false);
    fuelQuestions.scoreRange(token, from, to)
      .then(r => {
        if (cancelled) return;
        // a one-day range comes back as a single day object instead of { days }
        const days: Array<{ date: string; checklistScore: number | null }> = r?.days ?? (r ? [r as any] : []);
        setScores(Object.fromEntries(days.map(d => [d.date, d.checklistScore])));
      })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, from, to]);
  return { scores, loading, error };
}

function Header({ onBack }: { onBack: () => void }) {
  return (
    <View style={s.header}>
      <Pressable onPress={onBack} style={s.back} accessibilityRole="button" accessibilityLabel="Go back">
        <Ionicons name="arrow-back" size={22} color={C.cream} />
      </Pressable>
    </View>
  );
}

// ── shelves: one crate per week ──────────────────────────────────────────────
export function FoodShelves({ token }: { token: string | null }) {
  const router = useRouter();
  const todayStr = today();
  const thisMonday = mondayOf(todayStr);
  const from = shiftDate(thisMonday, -7 * (WEEKS_BACK - 1));
  const { scores, loading, error } = useFoodScores(token, from, todayStr);
  const weeks = useMemo(() => Array.from({ length: WEEKS_BACK }, (_, i) => shiftDate(thisMonday, -7 * i)).map(monday => {
    const vals = Array.from({ length: 7 }, (_, d) => scores[shiftDate(monday, d)]).filter((v): v is number => v != null);
    return { monday, score: avg(vals), current: monday === thisMonday };
  }).filter(w => w.score != null), [scores, thisMonday]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: INVENTORY_BG }}>
      <Header onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/fuel' as any))} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <Image source={LAMP} style={s.lamp} accessible={false} />
        <Text style={s.title} accessibilityRole="header">Food Inventory</Text>
        <Text style={[s.subtitle, { marginBottom: 12 }]}>Your food quality, stored over time</Text>

        <View style={s.unit}>
          <View style={[s.post, { left: 0 }]} /><View style={[s.post, { right: 0 }]} />
          {loading && <ActivityIndicator color={C.muted} style={{ marginVertical: 40 }} />}
          {!loading && error && <Text style={s.empty}>Couldn’t open the storeroom. Pull back and try again.</Text>}
          {!loading && !error && weeks.length === 0 && (
            <Text style={s.empty}>The shelves are empty. Log your food and your first crate will be stored here.</Text>
          )}
          {!loading && weeks.map(w => (
            <Pressable key={w.monday} onPress={() => router.push({ pathname: '/food-inventory-week', params: { monday: w.monday } } as any)}
                       style={({ pressed }) => [s.shelfRow, pressed && { opacity: 0.85 }]}
                       accessibilityRole="button"
                       accessibilityLabel={`${fmt(w.monday)} to ${fmt(shiftDate(w.monday, 6))}${w.current ? ', this week so far' : ''}: food quality ${Math.round(w.score ?? 0)}. Show the week`}>
              <View style={s.rowInner}>
                <Image source={CRATE} style={s.crate} />
                <View style={s.tagWrap}>
                  <View style={s.tagHole} />
                  <View style={s.tag}>
                    <Text style={s.tagText}>{fmt(w.monday)} – {fmt(shiftDate(w.monday, 6))}</Text>
                    {w.current && <Text style={s.tagNote}>this week so far</Text>}
                  </View>
                  <View style={s.badge}><Text style={s.badgeText}>{Math.round(w.score ?? 0)}</Text></View>
                </View>
              </View>
              <View style={s.plank}><View style={s.plankTop} /></View>
            </Pressable>
          ))}
          {/* bare planks for the weeks still to come, so the unit keeps its shape */}
          {!loading && !error && Array.from({ length: Math.max(0, MIN_SHELVES - weeks.length) }, (_, i) => (
            <View key={`bare-${i}`} style={s.shelfRow}>
              <View style={s.rowInner} />
              <View style={s.plank}><View style={s.plankTop} /></View>
            </View>
          ))}
        </View>
      </ScrollView>
      <MonthChart scores={scores} loading={loading} error={error} todayStr={todayStr}
                  onOpenDay={date => router.push({ pathname: '/food-inventory-day', params: { date } } as any)} />
    </SafeAreaView>
  );
}

// ── this month, pinned under the shelves: one column per day ─────────────────
// One series, one colour: the inventory lime stepped into the dark-mode lightness band (dataviz palette validator:
// all checks pass on C.row). Touch or drag across the plot to read a day; the header swaps the month average for
// that day's score and links to the day. Screen readers get the same as an adjustable control.
const MIN_SHELVES = 4;           // bare planks fill the unit up to this many levels
const SERIES = '#7BA435';
const SERIES_LIFT = '#A6CF62';   // the selected day's column
const PLOT_H = 116;
const X_TICKS = [1, 8, 15, 22, 29];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shortDay = (date: string) => `${WEEKDAY[new Date(date + 'T12:00:00').getDay()]}, ${fmt(date)}`;

function MonthChart({ scores, loading, error, todayStr, onOpenDay }: {
  scores: Record<string, number | null>; loading: boolean; error: boolean; todayStr: string; onOpenDay: (date: string) => void;
}) {
  const [plotW, setPlotW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const month = Number(todayStr.slice(5, 7));
  const monthStart = `${todayStr.slice(0, 8)}01`;
  const nDays = new Date(Number(todayStr.slice(0, 4)), month, 0).getDate();
  const lastIdx = Number(todayStr.slice(8, 10)) - 1;   // today; later days can't be picked
  const days = Array.from({ length: nDays }, (_, i) => {
    const date = shiftDate(monthStart, i);
    return { date, future: i > lastIdx, score: scores[date] ?? null };
  });
  const logged = days.filter(d => d.score != null).length;
  const monthAvg = avg(days.flatMap(d => (d.score == null ? [] : [d.score])));
  const slotW = plotW ? plotW / nDays : 0;
  const indexAt = (x: number) => Math.max(0, Math.min(lastIdx, Math.floor(x / slotW)));
  const picked = sel == null ? null : days[sel];
  const describe = (d: { date: string; score: number | null }) =>
    `${shortDay(d.date)}: ${d.score == null ? 'nothing logged' : `${Math.round(d.score)} out of 100`}`;

  return (
    <View style={mc.card}>
      <View style={mc.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={mc.title}>{picked ? shortDay(picked.date) : MONTHS_LONG[month - 1]}</Text>
          {picked
            ? <Pressable onPress={() => onOpenDay(picked.date)} hitSlop={10} accessibilityRole="button"
                         accessibilityLabel={`See what you had on ${shortDay(picked.date)}`}>
                <Text style={mc.link}>See what you had ›</Text>
              </Pressable>
            : <Text style={mc.sub}>Daily food quality · {logged} of {lastIdx + 1} days logged</Text>}
        </View>
        <View style={mc.stat}>
          <Text style={mc.statValue}>
            {picked ? (picked.score == null ? '—' : Math.round(picked.score)) : monthAvg == null ? '—' : Math.round(monthAvg)}
          </Text>
          <Text style={mc.statLabel}>{picked ? 'score' : 'avg'}</Text>
        </View>
      </View>

      {loading || error ? (
        <View style={mc.placeholder}>
          {loading ? <ActivityIndicator color={C.muted} /> : <Text style={mc.sub}>Couldn’t load this month.</Text>}
        </View>
      ) : (
        <View style={mc.body}>
          <View style={mc.yAxis}>
            {[100, 50, 0].map(v => <Text key={v} style={[mc.yTick, { bottom: (v / 100) * PLOT_H - 6 }]}>{v}</Text>)}
          </View>
          <View style={{ flex: 1 }}>
            <View style={mc.plot} pointerEvents="box-only" onLayout={e => setPlotW(e.nativeEvent.layout.width)}
                  onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
                  onResponderTerminationRequest={() => false}
                  onResponderGrant={e => { if (!slotW) return; const i = indexAt(e.nativeEvent.locationX); setSel(cur => (cur === i ? null : i)); }}
                  onResponderMove={e => { if (slotW) setSel(indexAt(e.nativeEvent.locationX)); }}
                  accessible accessibilityRole="adjustable"
                  accessibilityLabel={`Daily food quality for ${MONTHS_LONG[month - 1]}`}
                  accessibilityHint="Swipe up or down to move between days. Double tap to see the day."
                  accessibilityValue={{ text: picked ? describe(picked)
                    : `Average ${monthAvg == null ? 'not available' : Math.round(monthAvg)}, ${logged} days logged` }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
                  onAccessibilityAction={e => {
                    const action = e.nativeEvent.actionName;
                    if (action === 'increment') setSel(cur => (cur == null ? 0 : Math.min(lastIdx, cur + 1)));
                    else if (action === 'decrement') setSel(cur => (cur == null ? lastIdx : Math.max(0, cur - 1)));
                    else if (action === 'activate' && picked) onOpenDay(picked.date);
                  }}>
              {[0, 0.5, 1].map(f => <View key={f} style={[mc.grid, { bottom: f * PLOT_H }]} />)}
              <View style={mc.columns}>
                {days.map((d, i) => (
                  <View key={d.date} style={[mc.slot, sel === i && mc.slotPicked]}>
                    {d.score != null
                      ? <View style={[mc.bar, { height: Math.max(3, (Math.min(100, d.score) / 100) * PLOT_H), backgroundColor: sel === i ? SERIES_LIFT : SERIES }]} />
                      : !d.future && <View style={[mc.noLog, sel === i && { backgroundColor: C.cream }]} />}
                  </View>
                ))}
              </View>
            </View>
            <View style={mc.xAxis}>
              {!!slotW && X_TICKS.filter(t => t <= nDays).map(t => (
                <Text key={t} style={[mc.xTick, { left: (t - 0.5) * slotW - 12 }]}>{t}</Text>
              ))}
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const mc = StyleSheet.create({
  card:        { marginHorizontal: 16, marginTop: 6, marginBottom: 8, backgroundColor: C.row, borderRadius: 20, borderWidth: 1, borderColor: C.cardLine, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  head:        { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 40 },
  title:       { fontSize: 16, lineHeight: 21, color: C.cream, fontFamily: 'Inter_700Bold' },
  sub:         { fontSize: 12, lineHeight: 17, color: C.muted, fontFamily: 'Inter_500Medium', marginTop: 2 },
  link:        { fontSize: 12, lineHeight: 17, color: C.cream, fontFamily: 'Inter_700Bold', textDecorationLine: 'underline', marginTop: 2 },
  stat:        { alignItems: 'flex-end' },
  statValue:   { fontSize: 24, lineHeight: 28, color: C.cream, fontFamily: 'Inter_800ExtraBold' },
  statLabel:   { fontSize: 11, color: C.muted, fontFamily: 'Inter_600SemiBold' },
  placeholder: { height: PLOT_H + 30, alignItems: 'center', justifyContent: 'center' },
  body:        { flexDirection: 'row', marginTop: 12 },
  yAxis:       { width: 24, height: PLOT_H, marginRight: 6 },
  yTick:       { position: 'absolute', right: 0, fontSize: 10, lineHeight: 12, color: C.faint, fontFamily: 'Inter_500Medium', fontVariant: ['tabular-nums'] },
  plot:        { height: PLOT_H },
  grid:        { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: C.cardLine },
  columns:     { ...StyleSheet.absoluteFillObject, flexDirection: 'row', alignItems: 'flex-end' },
  slot:        { flex: 1, height: '100%', paddingHorizontal: 1, justifyContent: 'flex-end' },
  slotPicked:  { backgroundColor: 'rgba(243,230,211,0.07)', borderRadius: 3 },
  bar:         { borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  noLog:       { width: 4, height: 4, borderRadius: 2, backgroundColor: C.faint, opacity: 0.6, alignSelf: 'center', marginBottom: 2 },
  xAxis:       { height: 18 },
  xTick:       { position: 'absolute', top: 4, width: 24, textAlign: 'center', fontSize: 10, color: C.faint, fontFamily: 'Inter_500Medium', fontVariant: ['tabular-nums'] },
});

// ── one week: quality card + a row per day ───────────────────────────────────
export function FoodWeek({ token, monday }: { token: string | null; monday: string }) {
  const router = useRouter();
  const todayStr = today();
  const end = shiftDate(monday, 6);
  const { scores, loading, error } = useFoodScores(token, monday, end < todayStr ? end : todayStr);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(monday, i);
    return { date, future: date > todayStr, score: scores[date] ?? null };
  });
  const weekScore = avg(days.map(d => d.score).filter((v): v is number => v != null));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: INVENTORY_BG }}>
      <Header onBack={() => (router.canGoBack() ? router.back() : router.replace('/food-inventory-shelves' as any))} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={[s.title, { marginTop: 0 }]} accessibilityRole="header">{fmt(monday)} – {fmt(end)}</Text>
        <Text style={s.subtitle}>Your food collection for the week</Text>

        <View style={s.qualityCard} accessible accessibilityLabel={`Weekly food quality ${weekScore == null ? 'not logged yet' : Math.round(weekScore)} out of 100`}>
          <View style={{ flex: 1 }}>
            <Text style={s.qualityLabel}>Weekly Food Quality</Text>
            <Text style={s.qualityBig}>{weekScore == null ? '—' : Math.round(weekScore)}<Text style={s.qualityOf}> / 100</Text></Text>
          </View>
          <Image source={CARROTS} style={s.carrots} />
        </View>

        {loading && <ActivityIndicator color={C.muted} style={{ marginTop: 24 }} />}
        {!loading && error && <Text style={s.empty}>Couldn’t load this week. Go back and try again.</Text>}
        {!loading && !error && days.map(d => {
          const label = `${WEEKDAY[new Date(d.date + 'T12:00:00').getDay()]}, ${fmt(d.date)}`;
          return (
            <Pressable key={d.date} disabled={d.future}
                       onPress={() => router.push({ pathname: '/food-inventory-day', params: { date: d.date } } as any)}
                       style={({ pressed }) => [s.dayRow, d.future && { opacity: 0.45 }, pressed && { opacity: 0.8 }]}
                       accessibilityRole="button" accessibilityState={{ disabled: d.future }}
                       accessibilityLabel={`${label}: ${d.score == null ? (d.future ? 'not yet' : 'nothing logged') : Math.round(d.score)}${d.future ? '' : '. Show the day'}`}>
              <Image source={CARROT_ICON} style={s.dayIcon} />
              <View style={{ flex: 1 }}>
                <Text style={s.dayLabel}>{label}</Text>
                <View style={s.track}>
                  {d.score != null && <View style={[s.fill, { width: `${Math.max(3, Math.min(100, d.score))}%`, backgroundColor: barColor(d.score) }]} />}
                </View>
              </View>
              <Text style={s.dayScore}>{d.score == null ? '—' : Math.round(d.score)}</Text>
              {/* kept (transparent) on future days so every score lines up */}
              <Ionicons name="chevron-forward" size={16} color={d.future ? 'transparent' : C.faint} style={{ marginLeft: -6 }} />
            </Pressable>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

// ── one day: quality, what was eaten, check-in answers, note ─────────────────
// Server: the day's score, check-in answers and food items. This device: the intake answer, the old quick check-in
// (feel + note) and per-item photos / portion notes, the same stores the Food tab uses.
type IoniconName = React.ComponentProps<typeof Ionicons>['name'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MEALS: { key: MealTime; label: string; icon: IoniconName }[] = [
  { key: 'morning', label: 'Morning', icon: 'sunny-outline' },
  { key: 'brunch',  label: 'Brunch',  icon: 'cafe-outline' },
  { key: 'lunch',   label: 'Lunch',   icon: 'restaurant-outline' },
  { key: 'evening', label: 'Evening', icon: 'partly-sunny-outline' },
  { key: 'dinner',  label: 'Dinner',  icon: 'moon-outline' },
  { key: 'snacks',  label: 'Snacks',  icon: 'nutrition-outline' },
];
const FEEL: Record<FoodFeel, { label: string; icon: IoniconName }> = {
  difficult: { label: 'Difficult', icon: 'cloudy-outline' },
  mixed:     { label: 'Mixed',     icon: 'partly-sunny-outline' },
  well:      { label: 'Went well', icon: 'sunny-outline' },
};
const num = (v: number) => Math.round(v).toLocaleString('en-US');

type DayData = {
  score: number | null; answeredCount: number; scoreFailed: boolean;
  answers: FuelQuestionAnswer[] | null;   // null: could not be loaded
  items: FoodItem[] | null;               // null: could not be loaded
  intake: IntakeEntry | null; checkIn: FoodCheckIn | null; details: FoodDetailMap;
};

function useFoodDay(token: string | null, userKey: string, date: string, version: number) {
  const [data, setData] = useState<DayData | null>(null);
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    setData(null);
    Promise.allSettled([
      fuelQuestions.getScore(token, date), fuelQuestions.getResponses(token, date), fuel.items(token, date),
      foodIntakeStorage.getAll(userKey), foodStorage.getAll(userKey), foodDetailStorage.getAll(userKey),
    ]).then(([score, responses, items, intake, checkIns, details]) => {
      if (cancelled) return;
      setData({
        score:         score.status === 'fulfilled' ? score.value.checklistScore : null,
        answeredCount: score.status === 'fulfilled' ? score.value.answeredCount : 0,
        scoreFailed:   score.status === 'rejected',
        answers:       responses.status === 'fulfilled' ? responses.value.answers ?? [] : null,
        items:         items.status === 'fulfilled' ? items.value : null,
        intake:        intake.status === 'fulfilled' ? intake.value[date] ?? null : null,
        checkIn:       checkIns.status === 'fulfilled' ? checkIns.value[date] ?? null : null,
        details:       details.status === 'fulfilled' ? details.value : {},
      });
    });
    return () => { cancelled = true; };
  }, [token, userKey, date, version]);
  return data;
}

export function FoodDay({ token, userKey, date }: { token: string | null; userKey: string; date: string }) {
  const router = useRouter();
  const [version, setVersion] = useState(0);
  const data = useFoodDay(token, userKey, date, version);
  const retry = () => setVersion(v => v + 1);
  const todayStr = today();
  const title = `${WEEKDAY_LONG[new Date(date + 'T12:00:00').getDay()]}, ${fmt(date)}`;

  const items = data?.items ?? [];
  // the food-quality question leads, as on the Food tab
  const answers = [...(data?.answers ?? [])].sort((a, b) => Number(/quality/i.test(b.prompt ?? '')) - Number(/quality/i.test(a.prompt ?? '')));
  const intakeLabel = data?.intake ? INTAKE_OPTIONS.find(o => o.key === data.intake?.answer)?.label : undefined;
  const known = new Set<string>(MEALS.map(m => m.key));
  const meals = [
    ...MEALS.map(m => ({ key: m.key as string, label: m.label, icon: m.icon, items: items.filter(i => i.mealTime === m.key) })),
    { key: 'other', label: 'Other', icon: 'ellipse-outline' as IoniconName, items: items.filter(i => !known.has(i.mealTime)) },
  ].filter(m => m.items.length);
  const totals = summarizeNutrition(items).filter(t => t.value != null);
  const partialTotals = totals.some(t => t.recorded < t.total);

  const failedAll = !!data && data.scoreFailed && data.answers === null && data.items === null;
  const empty = !!data && data.items !== null && data.answers !== null
    && !items.length && !answers.length && !data.intake && !data.checkIn;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: INVENTORY_BG }}>
      <Header onBack={() => (router.canGoBack() ? router.back()
        : router.replace({ pathname: '/food-inventory-week', params: { monday: mondayOf(date) } } as any))} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={[s.title, { marginTop: 0 }]} accessibilityRole="header">{title}</Text>
        <Text style={s.subtitle}>What went into your day</Text>

        {!data && <ActivityIndicator color={C.muted} style={{ marginTop: 24 }} />}
        {failedAll && <View style={ds.card}><Retry text="Couldn’t open this day." onRetry={retry} /></View>}

        {empty && (
          <View style={ds.empty}>
            <Image source={CARROT_CUT} style={ds.emptyIcon} accessible={false} />
            <Text style={ds.emptyTitle}>
              {date > todayStr ? 'This day hasn’t happened yet' : date === todayStr ? 'Nothing logged yet today' : 'Nothing was stored this day'}
            </Text>
            <Text style={ds.emptyBody}>
              {date >= todayStr ? 'Answer the check-in or log a meal on the Food tab and it will be stored here.' : 'This is an absence of records, not a bad day.'}
            </Text>
          </View>
        )}

        {data && !failedAll && !empty && <>
          <View style={s.qualityCard} accessible
                accessibilityLabel={`Food quality for ${title}: ${data.score == null ? 'no score' : `${Math.round(data.score)} out of 100`}`}>
            <View style={{ flex: 1 }}>
              <Text style={s.qualityLabel}>Day’s Food Quality</Text>
              <Text style={[s.qualityBig, data.score != null && { color: barColor(data.score) }]}>
                {data.score == null ? '—' : Math.round(data.score)}<Text style={s.qualityOf}> / 100</Text>
              </Text>
              <Text style={ds.scoreNote}>
                {data.scoreFailed ? 'The score couldn’t be loaded'
                  : data.answeredCount ? `From ${data.answeredCount} check-in answer${data.answeredCount === 1 ? '' : 's'}` : 'No check-in answered'}
              </Text>
            </View>
            <Image source={CARROT_CUT} style={ds.carrot} />
          </View>

          <SectionHead title="What you ate" right={items.length ? `${items.length} item${items.length === 1 ? '' : 's'}` : undefined} />
          <View style={ds.card}>
            {data.items === null ? <Retry text="Food entries couldn’t be loaded." onRetry={retry} />
              : !items.length ? <Text style={ds.cardEmpty}>No meals were logged this day.</Text>
              : <>
                  {meals.map(m => (
                    <View key={m.key}>
                      <View style={ds.mealHead}>
                        <Ionicons name={m.icon} size={14} color={C.muted} />
                        <Text style={ds.mealLabel}>{m.label}</Text>
                      </View>
                      {m.items.map(item => <FoodLine key={item.id} item={item} detail={data.details[item.id]} />)}
                    </View>
                  ))}
                  {!!totals.length && (
                    <View style={ds.totals}>
                      <Text style={ds.mealLabel}>Day total</Text>
                      <View style={ds.chips}>
                        {totals.map(t => (
                          <View key={t.key} style={ds.chip}>
                            <Text style={ds.chipValue}>{num(t.value ?? 0)}<Text style={ds.chipUnit}>{t.unit === 'kcal' ? ' kcal' : ` g ${t.label.toLowerCase()}`}</Text></Text>
                          </View>
                        ))}
                      </View>
                      {partialTotals && <Text style={ds.footnote}>Some items have no nutrition entered, so these totals are partial.</Text>}
                    </View>
                  )}
                </>}
          </View>

          <SectionHead title="Your check-in" />
          <View style={ds.card}>
            {!!intakeLabel && <AnswerLine prompt="How was your food intake?" answer={intakeLabel} first />}
            {data.answers === null ? <Retry text="Check-in answers couldn’t be loaded." onRetry={retry} />
              : answers.map((a, i) => (
                  <AnswerLine key={a.questionId} prompt={a.prompt ?? 'Question'} answer={a.optionLabel ?? `Option ${a.optionIndex + 1}`}
                              score={a.score} first={!intakeLabel && i === 0} />
                ))}
            {!intakeLabel && data.answers !== null && !answers.length && <Text style={ds.cardEmpty}>No check-in was answered this day.</Text>}
          </View>

          {data.checkIn && <>
            <SectionHead title="Your note" />
            <View style={[ds.card, ds.note]}>
              <Ionicons name={FEEL[data.checkIn.feel]?.icon ?? 'chatbubble-ellipses-outline'} size={18} color={C.muted} style={{ marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={ds.noteFeel}>{FEEL[data.checkIn.feel]?.label ?? 'Check-in'}</Text>
                <Text style={ds.noteText}>{data.checkIn.note || 'No note'}</Text>
              </View>
            </View>
          </>}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

function SectionHead({ title, right }: { title: string; right?: string }) {
  return (
    <View style={ds.sectionHead}>
      <Text style={ds.sectionTitle} accessibilityRole="header">{title.toUpperCase()}</Text>
      {!!right && <Text style={ds.sectionRight}>{right}</Text>}
    </View>
  );
}

function FoodLine({ item, detail }: { item: FoodItem; detail?: FoodDetail }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const facts = [detail?.portion, item.protein != null ? `${num(item.protein)} g protein` : null].filter(Boolean).join(' · ');
  return (
    <View style={ds.foodLine} accessible
          accessibilityLabel={`${item.name}${detail?.portion ? `, ${detail.portion}` : ''}${item.calories != null ? `, ${num(item.calories)} calories` : ''}`}>
      {!!detail?.photoUri && !photoFailed && (
        <Image source={{ uri: detail.photoUri }} style={ds.thumb} onError={() => setPhotoFailed(true)} />
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={ds.foodName}>{item.name}</Text>
        {!!facts && <Text style={ds.foodFacts}>{facts}</Text>}
      </View>
      {item.calories != null && <Text style={ds.foodKcal}>{num(item.calories)} kcal</Text>}
    </View>
  );
}

function AnswerLine({ prompt, answer, score, first }: { prompt: string; answer: string; score?: number | null; first?: boolean }) {
  return (
    <View style={[ds.answer, !first && ds.divider]} accessible
          accessibilityLabel={`${prompt} ${answer}${score != null ? `, scored ${Math.round(score)} out of 100` : ''}`}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={ds.answerPrompt}>{prompt}</Text>
        <Text style={ds.answerText}>{answer}</Text>
      </View>
      {score != null && (
        <View style={[ds.answerScore, { borderColor: barColor(score) + '66', backgroundColor: barColor(score) + '1F' }]}>
          <Text style={[ds.answerScoreText, { color: barColor(score) }]}>{Math.round(score)}</Text>
        </View>
      )}
    </View>
  );
}

function Retry({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <View>
      <Text style={ds.cardEmpty}>{text}</Text>
      <Pressable onPress={onRetry} style={ds.retry} accessibilityRole="button" accessibilityLabel={`${text} Try again`}>
        <Text style={ds.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const ds = StyleSheet.create({
  scoreNote:    { fontSize: 12, color: C.faint, fontFamily: 'Inter_500Medium', marginTop: 2 },
  carrot:       { width: 92, height: 79, marginRight: 16 },
  sectionHead:  { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 20, marginBottom: 8, marginHorizontal: 6 },
  sectionTitle: { fontSize: 12, letterSpacing: 1.6, color: C.faint, fontFamily: 'Inter_800ExtraBold' },
  sectionRight: { fontSize: 12, color: C.faint, fontFamily: 'Inter_600SemiBold' },
  card:         { backgroundColor: C.row, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 6 },
  cardEmpty:    { fontSize: 14, lineHeight: 20, color: C.muted, fontFamily: 'Inter_500Medium', paddingVertical: 12 },
  mealHead:     { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 12, paddingBottom: 2 },
  mealLabel:    { fontSize: 12, letterSpacing: 0.8, color: C.muted, fontFamily: 'Inter_700Bold', textTransform: 'uppercase' },
  foodLine:     { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  thumb:        { width: 44, height: 44, borderRadius: 10, backgroundColor: C.card },
  foodName:     { fontSize: 15, lineHeight: 20, color: C.cream, fontFamily: 'Inter_600SemiBold' },
  foodFacts:    { fontSize: 12, lineHeight: 17, color: C.muted, fontFamily: 'Inter_500Medium', marginTop: 2 },
  foodKcal:     { fontSize: 14, color: C.cream, fontFamily: 'Inter_700Bold' },
  totals:       { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardLine, marginTop: 8, paddingTop: 12, paddingBottom: 8, gap: 8 },
  chips:        { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip:         { backgroundColor: C.card, borderColor: C.cardLine, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  chipValue:    { fontSize: 14, color: C.cream, fontFamily: 'Inter_700Bold' },
  chipUnit:     { fontSize: 12, color: C.muted, fontFamily: 'Inter_500Medium' },
  footnote:     { fontSize: 11, lineHeight: 16, color: C.faint, fontFamily: 'Inter_500Medium' },
  answer:       { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  divider:      { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.cardLine },
  answerPrompt: { fontSize: 13, lineHeight: 18, color: C.muted, fontFamily: 'Inter_500Medium' },
  answerText:   { fontSize: 15, lineHeight: 20, color: C.cream, fontFamily: 'Inter_600SemiBold', marginTop: 3 },
  answerScore:  { minWidth: 44, height: 32, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  answerScoreText: { fontSize: 15, fontFamily: 'Inter_800ExtraBold' },
  note:         { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
  noteFeel:     { fontSize: 15, color: C.cream, fontFamily: 'Inter_600SemiBold' },
  noteText:     { fontSize: 14, lineHeight: 20, color: C.muted, fontFamily: 'Inter_500Medium', marginTop: 3 },
  retry:        { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginTop: -6 },
  retryText:    { fontSize: 14, color: C.cream, fontFamily: 'Inter_700Bold', textDecorationLine: 'underline' },
  empty:        { alignItems: 'center', paddingHorizontal: 24, marginTop: 36 },
  emptyIcon:    { width: 87, height: 75, opacity: 0.4 },
  emptyTitle:   { fontSize: 18, color: C.cream, fontFamily: 'Inter_700Bold', marginTop: 16, textAlign: 'center' },
  emptyBody:    { fontSize: 14, lineHeight: 21, color: C.muted, fontFamily: 'Inter_500Medium', marginTop: 6, textAlign: 'center' },
});

const s = StyleSheet.create({
  header:      { height: 52, justifyContent: 'center', paddingHorizontal: 16 },
  back:        { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  lamp:        { width: 124, height: 64, alignSelf: 'center', marginTop: -30 },
  title:       { fontSize: 30, lineHeight: 36, color: C.cream, fontFamily: 'BricolageGrotesque_800ExtraBold', textAlign: 'center', marginTop: 2 },
  subtitle:    { fontSize: 15, color: C.muted, fontFamily: 'Inter_500Medium', textAlign: 'center', marginTop: 4, marginBottom: 18 },
  unit:        { marginHorizontal: 18, paddingHorizontal: 14, paddingTop: 4 },
  post:        { position: 'absolute', top: 0, bottom: 0, width: 10, backgroundColor: C.plank, borderRadius: 3 },
  shelfRow:    { marginBottom: 4 },
  rowInner:    { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 6, minHeight: 70 },
  crate:       { width: 72, height: 71, marginBottom: -3 },
  tagWrap:     { flex: 1, flexDirection: 'row', alignItems: 'center', marginLeft: -12, marginBottom: 9, gap: 6 },
  tagHole:     { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#8A6A44', marginRight: -10, zIndex: 1 },
  tag:         { flex: 1, backgroundColor: C.tag, borderRadius: 7, paddingVertical: 5, paddingHorizontal: 10, minHeight: 32, justifyContent: 'center' },
  tagText:     { fontSize: 13, color: C.tagText, fontFamily: 'Inter_700Bold' },
  tagNote:     { fontSize: 10, color: '#6E5638', fontFamily: 'Inter_600SemiBold' },
  badge:       { minWidth: 40, height: 32, borderRadius: 9, backgroundColor: C.badge, borderWidth: 1.5, borderColor: C.badgeLine, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  badgeText:   { fontSize: 16, color: C.badgeText, fontFamily: 'Inter_800ExtraBold' },
  plank:       { height: 9, backgroundColor: C.plank, borderRadius: 3, overflow: 'hidden' },
  plankTop:    { height: 2, backgroundColor: C.plankTop },
  empty:       { color: C.muted, fontSize: 15, lineHeight: 22, fontFamily: 'Inter_500Medium', textAlign: 'center', marginVertical: 32, paddingHorizontal: 16 },
  qualityCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderColor: C.cardLine, borderWidth: 1, borderRadius: 22, paddingLeft: 20, paddingVertical: 12, marginBottom: 14 },
  qualityLabel:{ fontSize: 15, color: '#E8DCCB', fontFamily: 'Inter_600SemiBold' },
  qualityBig:  { fontSize: 46, lineHeight: 54, color: '#A6CF62', fontFamily: 'Inter_900Black', letterSpacing: -1, marginTop: 4 },
  qualityOf:   { fontSize: 22, color: C.faint, fontFamily: 'Inter_600SemiBold', letterSpacing: 0 },
  carrots:     { width: 150, height: 109 },
  dayRow:      { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.row, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10 },
  dayIcon:     { width: 40, height: 34 },
  dayLabel:    { fontSize: 14, color: C.cream, fontFamily: 'Inter_600SemiBold' },
  track:       { height: 8, borderRadius: 4, backgroundColor: C.cardLine, marginTop: 8, overflow: 'hidden' },
  fill:        { height: '100%', borderRadius: 4 },
  dayScore:    { width: 40, textAlign: 'right', fontSize: 20, color: C.cream, fontFamily: 'Inter_800ExtraBold' },
});
