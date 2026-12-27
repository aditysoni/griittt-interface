import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { DarkBackground } from '../../components/DarkBackground';
import { AppTheme, useTheme } from '../../components/ThemeContext';
import { useAuth } from '../../lib/auth';
import { ExerciseEntry, FitMove, fitplan, strength, today } from '../../lib/api';
import { getExercise, imageUrl, strengthPartOf } from '../../lib/exercises';
import { EFFORTS, EffortKey } from '../../lib/effort';
import { fmtKg, loadStats, recordWorkout, StatsMap } from '../../lib/exerciseStats';
import { fitToday, useFitPlan } from '../../lib/useFitPlan';
import { fitEvents } from '../../lib/fitEvents';
import { track } from '../../lib/analytics';

/**
 * Today's planned workout, one move at a time: photos of the move, the sets and
 * reps already filled in from the plan, a rest timer between sets, and the
 * weight used last time. No choosing from 897 exercises: just press the button.
 * Saved like any other workout (strength score, personal bests), and marks the
 * plan's day done.
 */

type Phase = 'move' | 'timing' | 'rest' | 'finish' | 'saved';
type Logged = Record<string, { reps: number; weight: number }[]>;

/** Beginners do one set fewer in weeks 1–2 while they learn the moves (same rule as the server). */
const setsFor = (planned: number, week: number, experience: string) =>
  experience === 'never' && week <= 2 ? Math.max(1, planned - 1) : planned;
const firstNumber = (reps: string | null) => Number((reps ?? '').match(/\d+/)?.[0] ?? 10);
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export default function FitWorkout() {
  const router = useRouter();
  const { theme } = useTheme();
  const { token } = useAuth();
  const params = useLocalSearchParams<{ key?: string }>();
  const { state } = useFitPlan();

  const info = state ? fitToday(state) : null;
  const workout = state?.plan.workouts.find(w => w.key === (params.key ?? info?.workout?.key)) ?? null;
  const moves: FitMove[] = useMemo(() => {
    if (!workout || !state || !info) return [];
    return [workout.warmup, ...workout.moves.map(m => ({ ...m, sets: setsFor(m.sets, info.week, state.profile.experience) }))];
  }, [workout?.key, state?.startDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const [i, setI] = useState(0);
  const [set, setSet] = useState(1);
  const [phase, setPhase] = useState<Phase>('move');
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [reps, setReps] = useState(10);
  const [kg, setKg] = useState(0);
  const [logged, setLogged] = useState<Logged>({});
  const [stats, setStats] = useState<StatsMap>({});
  const [effort, setEffort] = useState<EffortKey>('good');
  const [saving, setSaving] = useState(false);
  const startedAt = useRef(Date.now());

  const move = moves[i];
  const ex = move ? getExercise(move.id) : undefined;
  const weighted = !!ex && !['body only', 'other'].includes(ex.equipment) && !move?.seconds;
  const isWarmup = i === 0;

  useEffect(() => { loadStats(token, m => setStats(m)).then(setStats).catch(() => {}); }, [token]);
  useEffect(() => { if (workout) track('fitplan_workout_started', { key: workout.key, week: info?.week ?? 1 }); }, [workout?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each new move starts from the plan's reps and the weight used last time.
  useEffect(() => {
    if (!move) return;
    setReps(firstNumber(move.reps));
    setKg(stats[move.id]?.bestWeight ?? 0);
  }, [i, move?.id, stats[move?.id ?? '']?.bestWeight]); // eslint-disable-line react-hooks/exhaustive-deps

  // One clock for the hold timer and the rest timer.
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [until]);
  const left = until ? Math.ceil((until - now) / 1000) : 0;
  useEffect(() => {
    if (until && left <= 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (phase === 'timing') finishSet(move!.seconds ?? 0);
      else if (phase === 'rest') { setUntil(null); setPhase('move'); }
    }
  }, [left <= 0, until]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === undefined) {
    return <DarkBackground><View style={st.center}><ActivityIndicator color={theme.textSecondary} /></View></DarkBackground>;
  }
  if (!state || !workout || !move) {
    return (
      <DarkBackground>
        <SafeAreaView style={st.center}>
          <Text style={[st.h2, { color: theme.text }]}>No workout planned today</Text>
          <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 16 }}>
            <Text style={[st.link, { color: theme.textSecondary }]}>Go back</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </DarkBackground>
    );
  }

  function finishSet(doneReps: number) {
    setUntil(null);
    if (!isWarmup) {
      setLogged(prev => ({ ...prev, [move.id]: [...(prev[move.id] ?? []), { reps: doneReps, weight: weighted ? kg : 0 }] }));
    }
    const lastSet = set >= move.sets;
    const lastMove = i >= moves.length - 1;
    if (lastSet && lastMove) { setPhase('finish'); return; }
    if (lastSet) { setI(i + 1); setSet(1); } else { setSet(set + 1); }
    if (isWarmup || !move.restSec) { setPhase('move'); return; }
    setPhase('rest');
    setUntil(Date.now() + move.restSec * 1000);
    setNow(Date.now());
  }

  function startHold() {
    setPhase('timing');
    setUntil(Date.now() + (move.seconds ?? 30) * 1000);
    setNow(Date.now());
  }

  function close() {
    if (phase === 'saved') { router.back(); return; }
    Alert.alert('Stop this workout?', "What you've done so far won't be saved.", [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Stop', style: 'destructive', onPress: () => router.back() },
    ]);
  }

  async function save() {
    if (!token || saving) return;
    setSaving(true);
    const entries: ExerciseEntry[] = workout!.moves
      .filter(m => logged[m.id]?.length)
      .map(m => ({ name: m.name, exerciseId: m.id, sets: logged[m.id] }));
    try {
      const date = today();
      if (entries.length) {
        const parts = entries.map(e => getExercise(e.exerciseId!)).filter(Boolean).map(e => strengthPartOf(e!));
        const counts = parts.reduce<Record<string, number>>((m, p) => ({ ...m, [p]: (m[p] ?? 0) + 1 }), {});
        const part = (Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'legs') as any;
        await strength.log(token, {
          mode: 'detailed', date, category: 'strength', bodyPart: part,
          activity: workout!.title.toLowerCase(),
          durationMins: Math.max(1, Math.round((Date.now() - startedAt.current) / 60000)),
          intensity: EFFORTS.find(x => x.key === effort)!.intensity,
          exercises: entries, streak: 0,
        });
        await recordWorkout(date, entries, stats).catch(() => []);
      }
      await fitplan.complete(token, workout!.key);
      fitEvents.emit();
      track('fitplan_workout_done', { key: workout!.key, week: info?.week ?? 1, effort });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setPhase('saved');
    } catch (e: any) {
      Alert.alert("Couldn't save", e?.message ?? 'Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  const total = moves.length - 1;
  const last = stats[move.id];

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={close} hitSlop={12}>
            <Ionicons name="close" size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={[st.topTitle, { color: theme.text }]}>{workout.title.toUpperCase()}</Text>
          <Text style={[st.count, { color: theme.textTertiary }]}>{phase === 'saved' || phase === 'finish' ? '' : isWarmup ? 'WARM-UP' : `${i}/${total}`}</Text>
        </View>
        <View style={[st.progress, { backgroundColor: theme.border }]}>
          <View style={[st.progressFill, { backgroundColor: theme.accent, width: `${phase === 'finish' || phase === 'saved' ? 100 : (i / moves.length) * 100}%` }]} />
        </View>

        {phase === 'saved' ? (
          <Saved theme={theme} day={info?.day ?? 1} onDone={() => router.back()} />
        ) : phase === 'finish' ? (
          <Finish theme={theme} effort={effort} setEffort={setEffort} saving={saving} onSave={save}
            moves={Object.keys(logged).length} sets={Object.values(logged).reduce((n, s) => n + s.length, 0)}
            mins={Math.max(1, Math.round((Date.now() - startedAt.current) / 60000))} />
        ) : phase === 'rest' ? (
          <Rest theme={theme} left={left} next={moves[i]} nextSet={set}
            onSkip={() => { setUntil(null); setPhase('move'); }} onAdd={() => setUntil(u => (u ?? Date.now()) + 15000)} />
        ) : (
          <ScrollView contentContainerStyle={st.body}>
            <MovePhotos theme={theme} images={ex?.images ?? []} />
            <Text style={[st.eyebrow, { color: theme.accent }]}>
              {isWarmup ? 'WARM-UP' : `SET ${set} OF ${move.sets}`}{move.restSec && !isWarmup ? ` · ${move.restSec}s REST` : ''}
            </Text>
            <Text style={[st.h1, { color: theme.text }]}>{move.name}</Text>
            <Text style={[st.dose, { color: theme.textSecondary }]}>
              {move.seconds ? `Hold for ${move.seconds >= 120 ? mmss(move.seconds) : `${move.seconds} seconds`}` : `${move.reps} reps`}
            </Text>
            <View style={[st.tip, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Ionicons name="bulb-outline" size={18} color={theme.accent} />
              <Text style={[st.tipText, { color: theme.text }]}>{move.tip}</Text>
            </View>

            {!move.seconds && !isWarmup && (
              <View style={st.steppers}>
                <Stepper theme={theme} label="REPS" value={String(reps)} onMinus={() => setReps(r => Math.max(1, r - 1))} onPlus={() => setReps(r => r + 1)} />
                {weighted && (
                  <Stepper theme={theme} label="KG" value={fmtKg(kg)} onMinus={() => setKg(k => Math.max(0, k - 2.5))} onPlus={() => setKg(k => k + 2.5)} />
                )}
              </View>
            )}
            {!isWarmup && last && last.lastSets.length > 0 && (
              <Text style={[st.small, { color: theme.textTertiary }]}>
                Last time: {last.lastSets.map(s => (s.weight ? `${fmtKg(s.weight)} kg × ${s.reps}` : `${s.reps} reps`)).join(', ')}
              </Text>
            )}

            {phase === 'timing' ? (
              <View style={[st.timerBox, { borderColor: theme.accent }]}>
                <Text style={[st.timer, { color: theme.text }]}>{mmss(left)}</Text>
                <TouchableOpacity onPress={() => finishSet(move.seconds ?? 0)}>
                  <Text style={[st.link, { color: theme.textSecondary }]}>Done early</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity activeOpacity={0.85} onPress={move.seconds ? startHold : () => finishSet(reps)}
                style={[st.primary, { backgroundColor: theme.accent }]}>
                <Text style={[st.primaryText, { color: '#111' }]}>
                  {move.seconds ? `START ${move.seconds >= 120 ? mmss(move.seconds) : `${move.seconds}s`}` : isWarmup ? 'DONE, START WORKOUT' : 'SET DONE'}
                </Text>
              </TouchableOpacity>
            )}

            {ex && ex.steps.length > 0 && <HowTo theme={theme} steps={ex.steps} />}
            {phase !== 'timing' && (
              <TouchableOpacity onPress={() => { setUntil(null); if (i < moves.length - 1) { setI(i + 1); setSet(1); } else setPhase('finish'); }}
                style={{ alignSelf: 'center', marginTop: 4 }}>
                <Text style={[st.link, { color: theme.textTertiary }]}>{isWarmup ? 'Skip warm-up' : 'Skip this move'}</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}
      </SafeAreaView>
    </DarkBackground>
  );
}

/** Start and end positions, alternating, so the move reads like a short animation. */
function MovePhotos({ theme, images }: { theme: AppTheme; images: string[] }) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (images.length < 2) return;
    const t = setInterval(() => setFrame(f => (f + 1) % images.length), 1100);
    return () => clearInterval(t);
  }, [images.join()]);
  if (!images.length) return null;
  return (
    <View style={[st.photo, { backgroundColor: '#fff', borderColor: theme.border }]}>
      {images.map((img, n) => (
        <Image key={img} source={{ uri: imageUrl(img) }} contentFit="contain" transition={250}
          style={[StyleSheet.absoluteFill, { opacity: n === frame ? 1 : 0 }]} cachePolicy="memory-disk" />
      ))}
    </View>
  );
}

function HowTo({ theme, steps }: { theme: AppTheme; steps: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginTop: 8 }}>
      <TouchableOpacity onPress={() => setOpen(!open)} style={st.howHead}>
        <Text style={[st.howTitle, { color: theme.text }]}>How to do it</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
      </TouchableOpacity>
      {open && steps.map((s, n) => (
        <Text key={n} style={[st.howStep, { color: theme.textSecondary }]}>{n + 1}. {s}</Text>
      ))}
    </View>
  );
}

function Stepper({ theme, label, value, onMinus, onPlus }: { theme: AppTheme; label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={[st.stepper, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <TouchableOpacity onPress={onMinus} hitSlop={8}><Ionicons name="remove" size={22} color={theme.text} /></TouchableOpacity>
      <View style={{ alignItems: 'center', minWidth: 54 }}>
        <Text style={[st.stepValue, { color: theme.text }]}>{value}</Text>
        <Text style={[st.stepLabel, { color: theme.textTertiary }]}>{label}</Text>
      </View>
      <TouchableOpacity onPress={onPlus} hitSlop={8}><Ionicons name="add" size={22} color={theme.text} /></TouchableOpacity>
    </View>
  );
}

function Rest({ theme, left, next, nextSet, onSkip, onAdd }: {
  theme: AppTheme; left: number; next: FitMove; nextSet: number; onSkip: () => void; onAdd: () => void;
}) {
  return (
    <View style={st.center}>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>REST</Text>
      <Text style={[st.restTimer, { color: theme.text }]}>{mmss(left)}</Text>
      <Text style={[st.sub, { color: theme.textSecondary, textAlign: 'center' }]}>
        Next: {next.name}{next.sets > 1 ? ` · set ${nextSet} of ${next.sets}` : ''}
      </Text>
      <View style={st.restRow}>
        <TouchableOpacity onPress={onAdd} style={[st.ghost, { borderColor: theme.border }]}>
          <Text style={[st.ghostText, { color: theme.text }]}>+15s</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onSkip} style={[st.ghost, { borderColor: theme.border }]}>
          <Text style={[st.ghostText, { color: theme.text }]}>Skip rest</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Finish({ theme, effort, setEffort, saving, onSave, moves, sets, mins }: {
  theme: AppTheme; effort: EffortKey; setEffort: (e: EffortKey) => void; saving: boolean; onSave: () => void;
  moves: number; sets: number; mins: number;
}) {
  return (
    <ScrollView contentContainerStyle={[st.body, { alignItems: 'stretch', paddingTop: 36 }]}>
      <Text style={[st.eyebrow, { color: theme.accent, textAlign: 'center' }]}>WORKOUT COMPLETE</Text>
      <Text style={[st.h1, { color: theme.text, textAlign: 'center' }]}>That's the hard part done</Text>
      <Text style={[st.sub, { color: theme.textSecondary, textAlign: 'center' }]}>{moves} moves · {sets} sets · {mins} min</Text>
      <Text style={[st.qText, { color: theme.text, marginTop: 20, textAlign: 'center' }]}>How hard did it feel?</Text>
      <View style={st.efforts}>
        {EFFORTS.map(e => {
          const on = e.key === effort;
          return (
            <TouchableOpacity key={e.key} onPress={() => setEffort(e.key)}
              style={[st.effort, { borderColor: on ? theme.accent : theme.border, backgroundColor: on ? theme.surfaceStrong : 'transparent' }]}>
              <Text style={{ fontSize: 22 }}>{e.emoji}</Text>
              <Text style={[st.effortText, { color: theme.text }]}>{e.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <TouchableOpacity onPress={onSave} disabled={saving} style={[st.primary, { backgroundColor: theme.accent, opacity: saving ? 0.6 : 1 }]}>
        <Text style={[st.primaryText, { color: '#111' }]}>{saving ? 'SAVING…' : 'SAVE WORKOUT'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function Saved({ theme, day, onDone }: { theme: AppTheme; day: number; onDone: () => void }) {
  return (
    <View style={st.center}>
      <View style={[st.doneIcon, { backgroundColor: theme.accent }]}><Ionicons name="checkmark" size={40} color="#111" /></View>
      <Text style={[st.h1, { color: theme.text, textAlign: 'center' }]}>Day {day} done</Text>
      <Text style={[st.sub, { color: theme.textSecondary, textAlign: 'center' }]}>Saved to your strength score. Eat your protein and sleep well: that's when muscle is built.</Text>
      <TouchableOpacity onPress={onDone} style={[st.primary, { backgroundColor: theme.inverse }]}>
        <Text style={[st.primaryText, { color: theme.inverseText }]}>DONE</Text>
      </TouchableOpacity>
    </View>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  count: { fontFamily: 'Inter_800ExtraBold', fontSize: 11, letterSpacing: 1, minWidth: 24, textAlign: 'right' },
  progress: { height: 3 },
  progressFill: { height: 3 },
  body: { padding: 20, paddingBottom: 48, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 8 },
  photo: { width: '100%', aspectRatio: 1.35, borderRadius: 18, overflow: 'hidden', borderWidth: 1, marginBottom: 6 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.5 },
  h1: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 28, lineHeight: 32 },
  h2: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22 },
  sub: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  dose: { fontFamily: 'Inter_700Bold', fontSize: 18 },
  tip: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: 14, padding: 12, alignItems: 'flex-start' },
  tipText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  steppers: { flexDirection: 'row', gap: 10, marginTop: 4 },
  stepper: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  stepValue: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 24 },
  stepLabel: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1.5 },
  small: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 17 },
  primary: { borderRadius: 14, paddingVertical: 17, alignItems: 'center', marginTop: 12, alignSelf: 'stretch' },
  primaryText: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  link: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  timerBox: { borderWidth: 2, borderRadius: 18, paddingVertical: 18, alignItems: 'center', gap: 6, marginTop: 12 },
  timer: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 56 },
  howHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
  howTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  howStep: { fontFamily: 'Inter_500Medium', fontSize: 13.5, lineHeight: 20, marginTop: 4 },
  restTimer: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 88 },
  restRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  ghost: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 11 },
  ghostText: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  qText: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  efforts: { flexDirection: 'row', gap: 8, marginTop: 6 },
  effort: { flex: 1, borderWidth: 1.5, borderRadius: 14, paddingVertical: 12, alignItems: 'center', gap: 4 },
  effortText: { fontFamily: 'Inter_700Bold', fontSize: 12 },
  doneIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
});
