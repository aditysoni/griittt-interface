// Log a run, walk or ride: quick picks instead of typing, live pace, effort,
// this week's total against a goal, personal bests, and Apple Health /
// Health Connect import. Replaces the Strength tab's inline cardio form.

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DarkBackground } from '../components/DarkBackground';
import { useTheme, AppTheme } from '../components/ThemeContext';
import { useAuth } from '../lib/auth';
import { CardioKind, CardioKindStats, WorkoutLog, shiftDate, strength, today } from '../lib/api';
import { EFFORTS, EffortKey } from '../lib/effort';
import {
  cachedStepsToday, connectHealth, healthName, healthSupport, isHealthConnected, syncHealth,
} from '../lib/health';

type Styles = ReturnType<typeof makeStyles>;

const KINDS: { key: CardioKind; label: string; noun: string; icon: keyof typeof Ionicons.glyphMap; activity: string }[] = [
  { key: 'running', label: 'Run', noun: 'run', icon: 'walk', activity: 'Running' },
  { key: 'walking', label: 'Walk', noun: 'walk', icon: 'footsteps', activity: 'Walking' },
  { key: 'cycling', label: 'Cycle', noun: 'ride', icon: 'bicycle', activity: 'Cycling' },
];
const KM_PICKS: Record<CardioKind, number[]> = { running: [1, 3, 5, 10], walking: [1, 2, 3, 5], cycling: [5, 10, 20, 30] };
const MIN_PICKS: Record<CardioKind, number[]> = { running: [15, 30, 45, 60], walking: [15, 30, 45, 60], cycling: [30, 45, 60, 90] };
const KM_STEP: Record<CardioKind, number> = { running: 0.5, walking: 0.5, cycling: 1 };
const DEFAULT_GOAL: Record<CardioKind, number> = { running: 15, walking: 20, cycling: 50 };
const GOAL_KEY = 'grittt.cardio.weeklyGoals';

const num = (s: string) => { const n = parseFloat(s.replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0; };
const fmtNum = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''));
const fmtPace = (secPerKm: number) => `${Math.floor(secPerKm / 60)}:${String(Math.round(secPerKm % 60)).padStart(2, '0')}`;

/** Monday of the current week, local time. */
function weekStartOf(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  const back = (d.getDay() + 6) % 7;
  return shiftDate(date, -back);
}

function kindOf(log: WorkoutLog): CardioKind | null {
  const a = (log.activity ?? '').toLowerCase();
  if (/run|jog/.test(a)) return 'running';
  if (/walk|hik/.test(a)) return 'walking';
  if (/cycl|bik/.test(a)) return 'cycling';
  return null;
}

const emptyStats = (): CardioKindStats => ({ week: { km: 0, mins: 0, count: 0 }, bests: { longestKm: 0, longestMins: 0, fastestPace: null } });

export default function CardioScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const { theme } = useTheme();
  const st = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  const [kind, setKind] = useState<CardioKind>('running');
  const [date, setDate] = useState(today());
  const [km, setKm] = useState('');
  const [mins, setMins] = useState('');
  const [effort, setEffort] = useState<EffortKey>('good');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ wins: string[]; weekKm: number } | null>(null);

  const [stats, setStats] = useState<Record<CardioKind, CardioKindStats> | null>(null);
  const [bestsKnown, setBestsKnown] = useState(false);
  const [goals, setGoals] = useState<Record<CardioKind, number>>(DEFAULT_GOAL);
  const [editGoal, setEditGoal] = useState(false);

  const k = KINDS.find(x => x.key === kind)!;
  const s = stats?.[kind] ?? emptyStats();
  const kmN = num(km), minN = num(mins);
  const pace = kmN > 0 && minN > 0 ? (minN * 60) / kmN : null;

  const loadStats = useCallback(async () => {
    if (!token) return;
    const weekStart = weekStartOf(today());
    try {
      setStats(await strength.cardioStats(token, weekStart));
      setBestsKnown(true);
    } catch {
      // Server without /cardio-stats yet: work out this week from the daily logs.
      const days: string[] = [];
      for (let d = weekStart; d <= today(); d = shiftDate(d, 1)) days.push(d);
      const logs = (await Promise.all(days.map(d => strength.logs(token, d).catch(() => [] as WorkoutLog[])))).flat();
      const out = { running: emptyStats(), walking: emptyStats(), cycling: emptyStats() };
      logs.filter(l => l.mode === 'detailed' && l.category === 'cardio').forEach(l => {
        const kk = kindOf(l);
        if (!kk) return;
        out[kk].week.km += l.distanceKm ?? 0; out[kk].week.mins += l.durationMins ?? 0; out[kk].week.count += 1;
      });
      setStats(out);
      setBestsKnown(false);
    }
  }, [token]);

  useEffect(() => {
    loadStats();
    AsyncStorage.getItem(GOAL_KEY).then(raw => { if (raw) setGoals({ ...DEFAULT_GOAL, ...JSON.parse(raw) }); }).catch(() => {});
  }, [loadStats]);

  const saveGoal = (g: number) => {
    const next = { ...goals, [kind]: Math.max(1, g) };
    setGoals(next);
    AsyncStorage.setItem(GOAL_KEY, JSON.stringify(next)).catch(() => {});
  };

  const nudge = (setter: (v: string) => void, value: string, d: number) => {
    const n = Math.max(0, Math.round((num(value) + d) * 100) / 100);
    setter(n ? fmtNum(n) : '');
    Haptics.selectionAsync().catch(() => {});
  };

  // Typo guard: the same limits the server uses for bests.
  const implausible = pace != null && pace < (kind === 'cycling' ? 60 : 150);
  const canSave = (kmN > 0 || minN > 0) && !implausible && !saving;

  async function save() {
    if (!token || !canSave) return;
    setSaving(true);
    try {
      await strength.log(token, {
        mode: 'detailed',
        date,
        category: 'cardio',
        activity: k.activity,
        activityKind: kind,
        distanceKm: kmN || undefined,
        durationMins: Math.round(minN) || undefined,
        intensity: EFFORTS.find(e => e.key === effort)!.intensity,
        streak: 0,
      });
      const wins: string[] = [];
      if (bestsKnown && s.bests.longestKm > 0 && kmN > s.bests.longestKm) wins.push(`Longest ${k.noun} yet: ${fmtNum(kmN)} km`);
      if (bestsKnown && pace != null && kmN >= 1 && s.bests.fastestPace != null && pace < s.bests.fastestPace) {
        wins.push(kind === 'cycling' ? `Fastest ride yet: ${(3600 / pace).toFixed(1)} km/h` : `Fastest pace yet: ${fmtPace(pace)} per km`);
      }
      const inWeek = date >= weekStartOf(today());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSaved({ wins, weekKm: Math.round((s.week.km + (inWeek ? kmN : 0)) * 10) / 10 });
    } catch (err: any) {
      Alert.alert("Couldn't save", err?.message ?? 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  if (saved) {
    const goal = goals[kind];
    return (
      <DarkBackground>
        <SafeAreaView style={[st.flex, st.doneWrap]}>
          <View style={st.doneIcon}><Ionicons name="checkmark" size={40} color={theme.bg} /></View>
          <Text style={st.doneTitle}>{k.label} saved</Text>
          <Text style={st.doneSub}>
            {[kmN ? `${fmtNum(kmN)} km` : '', minN ? `${Math.round(minN)} min` : '', pace && kind !== 'cycling' ? `${fmtPace(pace)} /km` : ''].filter(Boolean).join(' · ')}
          </Text>
          {saved.wins.length > 0 && (
            <View style={st.recordBox}>
              <Text style={st.recordHead}>🏆 NEW BEST{saved.wins.length > 1 ? 'S' : ''}</Text>
              {saved.wins.map(w => <Text key={w} style={st.recordName}>{w}</Text>)}
            </View>
          )}
          <View style={[st.recordBox, { gap: 8 }]}>
            <Text style={st.weekText}>This week: {fmtNum(saved.weekKm)} / {goal} km</Text>
            <ProgressBar value={saved.weekKm / goal} st={st} theme={theme} />
            {saved.weekKm >= goal && <Text style={[st.weekSub, { color: theme.success }]}>Weekly goal reached 🎉</Text>}
          </View>
          <TouchableOpacity style={[st.primaryBtn, { alignSelf: 'stretch' }]} onPress={() => router.back()} activeOpacity={0.85}>
            <Text style={st.primaryText}>Done</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </DarkBackground>
    );
  }

  const dates = [0, 1, 2, 3, 4, 5, 6].map(i => shiftDate(today(), -i));
  const dateLabel = (d: string, i: number) => (i === 0 ? 'Today' : i === 1 ? 'Yesterday'
    : new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }));

  return (
    <DarkBackground>
      <SafeAreaView style={st.flex} edges={['top']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={() => router.back()} hitSlop={10} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={st.topTitle}>RUN / WALK</Text>
          <View style={{ width: 24 }} />
        </View>

        <KeyboardAvoidingView style={st.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={st.flex} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {/* Activity */}
            <View style={st.seg}>
              {KINDS.map(x => {
                const on = x.key === kind;
                return (
                  <TouchableOpacity key={x.key} onPress={() => { setKind(x.key); setEditGoal(false); }}
                    style={[st.segBtn, on && { backgroundColor: theme.text }]} accessibilityState={{ selected: on }}>
                    <Ionicons name={x.icon} size={18} color={on ? theme.bg : theme.textSecondary} />
                    <Text style={[st.segText, { color: on ? theme.bg : theme.textSecondary }]}>{x.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* This week */}
            <View style={st.card}>
              <View style={st.rowBetween}>
                <Text style={st.weekText}>
                  This week · {s.week.count} {k.noun}{s.week.count === 1 ? '' : 's'}
                </Text>
                <TouchableOpacity onPress={() => setEditGoal(v => !v)} hitSlop={8}>
                  <Text style={st.link}>{editGoal ? 'Done' : 'Edit goal'}</Text>
                </TouchableOpacity>
              </View>
              <Text style={st.weekBig}>
                {fmtNum(Math.round(s.week.km * 10) / 10)}<Text style={st.weekOf}> / {goals[kind]} km</Text>
              </Text>
              <ProgressBar value={s.week.km / goals[kind]} st={st} theme={theme} />
              {editGoal && (
                <View style={[st.rowBetween, { marginTop: 12 }]}>
                  <Text style={st.weekSub}>Weekly goal</Text>
                  <View style={st.miniStepper}>
                    <TouchableOpacity onPress={() => saveGoal(goals[kind] - (kind === 'cycling' ? 10 : 5))} style={st.stepBtn}><Ionicons name="remove" size={16} color={theme.text} /></TouchableOpacity>
                    <Text style={st.miniValue}>{goals[kind]} km</Text>
                    <TouchableOpacity onPress={() => saveGoal(goals[kind] + (kind === 'cycling' ? 10 : 5))} style={st.stepBtn}><Ionicons name="add" size={16} color={theme.text} /></TouchableOpacity>
                  </View>
                </View>
              )}
              {bestsKnown && (s.bests.longestKm > 0 || s.bests.fastestPace) && (
                <Text style={[st.weekSub, { marginTop: 10 }]}>
                  🏆 {[
                    s.bests.longestKm > 0 ? `Longest ${fmtNum(s.bests.longestKm)} km` : '',
                    s.bests.fastestPace ? (kind === 'cycling' ? `Fastest ${(3600 / s.bests.fastestPace).toFixed(1)} km/h` : `Fastest ${fmtPace(s.bests.fastestPace)} /km`) : '',
                  ].filter(Boolean).join(' · ')}
                </Text>
              )}
            </View>

            <HealthCard token={token} st={st} theme={theme} onImported={loadStats} />

            {/* When */}
            <Text style={st.label}>WHEN</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips} style={st.chipRow}>
              {dates.map((d, i) => (
                <Chip key={d} label={dateLabel(d, i)} on={d === date} onPress={() => setDate(d)} st={st} theme={theme} />
              ))}
            </ScrollView>

            {/* Distance */}
            <Text style={st.label}>DISTANCE</Text>
            <BigStepper value={km} unit="km" decimal onChange={setKm}
              onMinus={() => nudge(setKm, km, -KM_STEP[kind])} onPlus={() => nudge(setKm, km, KM_STEP[kind])} st={st} theme={theme} />
            <View style={st.picks}>
              {KM_PICKS[kind].map(v => (
                <Chip key={v} label={`${v} km`} on={kmN === v} onPress={() => setKm(String(v))} st={st} theme={theme} grow />
              ))}
            </View>

            {/* Time */}
            <Text style={st.label}>TIME</Text>
            <BigStepper value={mins} unit="min" onChange={setMins}
              onMinus={() => nudge(setMins, mins, -5)} onPlus={() => nudge(setMins, mins, 5)} st={st} theme={theme} />
            <View style={st.picks}>
              {MIN_PICKS[kind].map(v => (
                <Chip key={v} label={v >= 60 && v % 60 === 0 ? `${v / 60} h` : `${v} min`} on={minN === v} onPress={() => setMins(String(v))} st={st} theme={theme} grow />
              ))}
            </View>

            {/* Pace, worked out as you go */}
            <View style={st.paceBox}>
              {pace == null ? (
                <Text style={st.weekSub}>Add distance and time to see your {kind === 'cycling' ? 'speed' : 'pace'}.</Text>
              ) : implausible ? (
                <Text style={[st.weekSub, { color: theme.danger }]}>That's faster than humanly possible. Check the distance and time.</Text>
              ) : (
                <>
                  <Text style={st.paceBig}>{kind === 'cycling' ? `${(3600 / pace).toFixed(1)} km/h` : `${fmtPace(pace)} per km`}</Text>
                  {bestsKnown && s.bests.fastestPace != null && kmN >= 1 && pace < s.bests.fastestPace && (
                    <Text style={[st.weekSub, { color: theme.warning }]}>🏆 Faster than your best</Text>
                  )}
                </>
              )}
            </View>

            {/* Effort */}
            <Text style={st.label}>HOW HARD WAS IT?</Text>
            <View style={st.effortRow}>
              {EFFORTS.map(x => {
                const on = x.key === effort;
                return (
                  <TouchableOpacity key={x.key} onPress={() => { setEffort(x.key); Haptics.selectionAsync().catch(() => {}); }}
                    style={[st.effort, on ? { backgroundColor: theme.text, borderColor: theme.text } : { borderColor: theme.border }]}
                    accessibilityState={{ selected: on }} accessibilityLabel={`Effort: ${x.label}`}>
                    <Text style={st.effortEmoji}>{x.emoji}</Text>
                    <Text numberOfLines={1} style={[st.effortLabel, { color: on ? theme.bg : theme.textSecondary }]}>{x.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <View style={[st.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <TouchableOpacity style={[st.primaryBtn, { opacity: canSave ? 1 : 0.4 }]} onPress={save} disabled={!canSave} activeOpacity={0.85}>
              <Text style={st.primaryText}>
                {saving ? 'Saving…' : canSave
                  ? `Save ${k.noun}${kmN ? ` · ${fmtNum(kmN)} km` : ''}${minN ? ` · ${Math.round(minN)} min` : ''}`
                  : 'Add distance or time'}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </DarkBackground>
  );
}

/** Connect / sync Apple Health or Health Connect. */
function HealthCard({ token, st, theme, onImported }: { token: string | null; st: Styles; theme: AppTheme; onImported: () => void }) {
  const support = healthSupport();
  const [connected, setConnected] = useState(false);
  const [steps, setSteps] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const runSync = useCallback(async (force: boolean) => {
    if (!token) return;
    setBusy(true);
    try {
      const r = await syncHealth(token, { force });
      if (r) {
        if (r.stepsToday != null) setSteps(r.stepsToday);
        setNote(r.logged ? `Added ${r.logged} session${r.logged === 1 ? '' : 's'} from ${healthName()}` : 'Up to date');
        if (r.logged) onImported();
      }
    } catch {
      setNote("Couldn't sync right now");
    } finally {
      setBusy(false);
    }
  }, [token, onImported]);

  useEffect(() => {
    if (support !== 'ok') return;
    isHealthConnected().then(c => {
      setConnected(c);
      if (c) { cachedStepsToday().then(setSteps); runSync(false); }
    });
  }, [support, runSync]);

  if (support === 'unsupported') return null;

  if (support === 'expo-go') {
    return (
      <View style={[st.card, st.healthRow]}>
        <Ionicons name="heart-circle-outline" size={26} color={theme.textSecondary} />
        <Text style={[st.weekSub, st.flex]}>
          {healthName()} import works in the installed app, not in Expo Go.
        </Text>
      </View>
    );
  }

  if (!connected) {
    return (
      <TouchableOpacity
        style={[st.card, st.healthRow]}
        activeOpacity={0.8}
        onPress={async () => {
          setBusy(true);
          const ok = await connectHealth();
          setBusy(false);
          if (!ok) {
            Alert.alert(`${healthName()} not connected`, Platform.OS === 'android'
              ? 'Install or update Health Connect from the Play Store, then try again.'
              : 'You can allow access any time in the Health app under Sharing → Apps → Grittt.');
            return;
          }
          setConnected(true);
          runSync(true);
        }}
      >
        <Ionicons name="heart-circle" size={28} color="#FF375F" />
        <View style={st.flex}>
          <Text style={st.healthTitle}>Connect {healthName()}</Text>
          <Text style={st.weekSub}>Runs and walks from your watch, Strava or phone log themselves.</Text>
        </View>
        {busy ? <ActivityIndicator color={theme.text} /> : <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />}
      </TouchableOpacity>
    );
  }

  return (
    <View style={[st.card, st.healthRow]}>
      <Ionicons name="heart-circle" size={28} color="#FF375F" />
      <View style={st.flex}>
        <Text style={st.healthTitle}>{steps != null ? `${steps.toLocaleString()} steps today` : `Connected to ${healthName()}`}</Text>
        <Text style={st.weekSub}>{note || `Runs and walks from ${healthName()} are added automatically.`}</Text>
      </View>
      <TouchableOpacity onPress={() => runSync(true)} disabled={busy} hitSlop={8} accessibilityLabel="Sync now">
        {busy ? <ActivityIndicator color={theme.text} /> : <Ionicons name="refresh" size={20} color={theme.text} />}
      </TouchableOpacity>
    </View>
  );
}

function BigStepper({ value, unit, decimal, onChange, onMinus, onPlus, st, theme }: {
  value: string; unit: string; decimal?: boolean; onChange: (v: string) => void;
  onMinus: () => void; onPlus: () => void; st: Styles; theme: AppTheme;
}) {
  return (
    <View style={st.big}>
      <TouchableOpacity onPress={onMinus} style={st.bigBtn} accessibilityLabel="Less"><Ionicons name="remove" size={22} color={theme.text} /></TouchableOpacity>
      <View style={st.bigMid}>
        <TextInput
          value={value}
          onChangeText={t => onChange(t.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, ''))}
          placeholder="0"
          placeholderTextColor={theme.textTertiary}
          keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
          selectTextOnFocus
          maxLength={6}
          style={st.bigInput}
        />
        <Text style={st.bigUnit}>{unit}</Text>
      </View>
      <TouchableOpacity onPress={onPlus} style={st.bigBtn} accessibilityLabel="More"><Ionicons name="add" size={22} color={theme.text} /></TouchableOpacity>
    </View>
  );
}

function Chip({ label, on, onPress, st, theme, grow }: { label: string; on: boolean; onPress: () => void; st: Styles; theme: AppTheme; grow?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress}
      style={[st.chip, grow && st.flex, on ? { backgroundColor: theme.text, borderColor: theme.text } : { borderColor: theme.border }]}
      accessibilityState={{ selected: on }}>
      <Text numberOfLines={1} style={[st.chipText, { color: on ? theme.bg : theme.textSecondary }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ProgressBar({ value, st, theme }: { value: number; st: Styles; theme: AppTheme }) {
  const pct = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={st.bar}>
      <View style={[st.barFill, { width: `${pct * 100}%`, backgroundColor: pct >= 1 ? theme.success : theme.text }]} />
    </View>
  );
}

const makeStyles = (t: AppTheme) => StyleSheet.create({
  flex: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1 },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 14, letterSpacing: 2, color: t.text, fontFamily: 'Inter_900Black' },
  body: { padding: 16, paddingBottom: 32 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { fontSize: 13, color: t.text, fontFamily: 'Inter_700Bold', textDecorationLine: 'underline' },

  seg: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 16, backgroundColor: t.card, borderWidth: 1, borderColor: t.border },
  segBtn: { flex: 1, height: 42, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  segText: { fontSize: 14, fontFamily: 'Inter_800ExtraBold' },

  card: { backgroundColor: t.card, borderRadius: 18, borderWidth: 1, borderColor: t.border, padding: 14, marginTop: 12 },
  weekText: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_700Bold' },
  weekBig: { fontSize: 30, color: t.text, fontFamily: 'SpaceGrotesk_700Bold', marginTop: 4 },
  weekOf: { fontSize: 16, color: t.textTertiary, fontFamily: 'SpaceGrotesk_500Medium' },
  weekSub: { fontSize: 12, color: t.textSecondary, fontFamily: 'Inter_500Medium', lineHeight: 17 },
  bar: { height: 8, borderRadius: 4, backgroundColor: t.overlayMid, overflow: 'hidden', marginTop: 8 },
  barFill: { height: 8, borderRadius: 4 },
  miniStepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, backgroundColor: t.overlayMid },
  miniValue: { minWidth: 64, textAlign: 'center', fontSize: 15, color: t.text, fontFamily: 'SpaceGrotesk_700Bold' },
  stepBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },

  healthRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  healthTitle: { fontSize: 14, color: t.text, fontFamily: 'Inter_800ExtraBold', marginBottom: 2 },

  label: { fontSize: 11, letterSpacing: 2, color: t.textTertiary, fontFamily: 'Inter_700Bold', marginTop: 22, marginBottom: 10 },
  chipRow: { flexGrow: 0, flexShrink: 0, marginHorizontal: -16 },
  chips: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: {
    flexShrink: 0, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  chipText: { fontSize: 13, fontFamily: 'Inter_700Bold' },
  picks: { flexDirection: 'row', gap: 8, marginTop: 10 },

  big: { flexDirection: 'row', alignItems: 'center', height: 72, borderRadius: 18, backgroundColor: t.card, borderWidth: 1, borderColor: t.border },
  bigBtn: { width: 64, height: 72, alignItems: 'center', justifyContent: 'center' },
  bigMid: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6 },
  bigInput: { minWidth: 60, textAlign: 'center', fontSize: 34, color: t.text, fontFamily: 'SpaceGrotesk_700Bold', paddingVertical: 0 },
  bigUnit: { fontSize: 15, color: t.textTertiary, fontFamily: 'Inter_700Bold' },

  paceBox: { marginTop: 16, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 4 },
  paceBig: { fontSize: 22, color: t.text, fontFamily: 'SpaceGrotesk_700Bold' },

  effortRow: { flexDirection: 'row', gap: 8 },
  effort: { flex: 1, height: 56, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  effortEmoji: { fontSize: 18 },
  effortLabel: { fontSize: 11, fontFamily: 'Inter_700Bold' },

  footer: { paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border, backgroundColor: t.bg },
  primaryBtn: { height: 54, borderRadius: 16, backgroundColor: t.text, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, color: t.bg, fontFamily: 'Inter_800ExtraBold' },

  doneWrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 10 },
  doneIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: t.success, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  doneTitle: { fontSize: 28, color: t.text, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  doneSub: { fontSize: 15, color: t.textSecondary, fontFamily: 'Inter_500Medium', marginBottom: 8 },
  recordBox: { alignSelf: 'stretch', padding: 16, borderRadius: 16, backgroundColor: t.card, gap: 4, marginBottom: 4 },
  recordHead: { fontSize: 11, letterSpacing: 2, color: t.warning, fontFamily: 'Inter_800ExtraBold', marginBottom: 4 },
  recordName: { fontSize: 15, color: t.text, fontFamily: 'Inter_700Bold' },
});
