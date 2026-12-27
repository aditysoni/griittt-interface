import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../../components/DarkBackground';
import { AppTheme, useTheme } from '../../components/ThemeContext';
import { Spot } from '../../components/art/Spot';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';
import { useAuth } from '../../lib/auth';
import { fitplan, FitPlanData, FitProfile } from '../../lib/api';
import { fitEvents } from '../../lib/fitEvents';
import { track } from '../../lib/analytics';

/**
 * "Get my fitness plan": three short screens of taps (about you, your training,
 * your food), then the plan built from exactly those answers. Nothing is saved
 * until "Start my plan". The server does the maths (src/fitplan/build.ts).
 */

type Step = 'about' | 'training' | 'food' | 'building' | 'reveal';
type Draft = Partial<FitProfile> & { injuries: FitProfile['injuries']; days: number[] };

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STEPS: Step[] = ['about', 'training', 'food'];

type Opt<T> = { v: T; label: string; sub?: string };
const GOALS: Opt<FitProfile['goal']>[] = [
  { v: 'lose', label: 'Lose fat', sub: 'Get leaner and lighter' },
  { v: 'muscle', label: 'Build muscle', sub: 'Get bigger and stronger' },
  { v: 'both', label: 'Both', sub: 'Lose fat and build muscle' },
  { v: 'fit', label: 'Get fit', sub: 'More energy, healthier' },
];
const SEX: Opt<FitProfile['sex']>[] = [{ v: 'male', label: 'Male' }, { v: 'female', label: 'Female' }, { v: 'unsaid', label: 'Prefer not to say' }];
const ACTIVITY: Opt<FitProfile['activity']>[] = [
  { v: 'desk', label: 'Desk / sitting' }, { v: 'feet', label: 'On my feet' }, { v: 'physical', label: 'Physical work' },
];
const JOINTS: Opt<FitProfile['injuries'][number]>[] = [{ v: 'knees', label: 'Knees' }, { v: 'back', label: 'Back' }, { v: 'shoulders', label: 'Shoulders' }];
const EXPERIENCE: Opt<FitProfile['experience']>[] = [
  { v: 'never', label: 'Never trained' }, { v: 'past', label: 'Used to, stopped' }, { v: 'regular', label: 'I train now' },
];
const PLACE: Opt<FitProfile['place']>[] = [
  { v: 'home', label: 'Home, no equipment' }, { v: 'home_db', label: 'Home with dumbbells' }, { v: 'gym', label: 'Gym' },
];
const MINUTES: Opt<FitProfile['minutes']>[] = [20, 30, 45, 60].map(m => ({ v: m as FitProfile['minutes'], label: `${m} min` }));
const TIME: Opt<FitProfile['time']>[] = [{ v: 'morning', label: 'Morning' }, { v: 'evening', label: 'Evening' }];
const DIET: Opt<FitProfile['diet']>[] = [
  { v: 'veg', label: 'Vegetarian' }, { v: 'egg', label: 'Veg + eggs' }, { v: 'nonveg', label: 'Non-veg' }, { v: 'vegan', label: 'Vegan' },
];
const BLOCKER: Opt<FitProfile['blocker']>[] = [
  { v: 'know_how', label: "I don't know what to do" }, { v: 'time', label: 'No time' },
  { v: 'motivation', label: 'I lose motivation' }, { v: 'cravings', label: 'Cravings and food' },
];

const num = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

function complete(d: Draft, step: Step): boolean {
  if (step === 'about') {
    return !!(d.goal && d.sex && d.age && d.age >= 16 && d.age <= 90 && d.heightCm && d.heightCm >= 120 && d.heightCm <= 230
      && d.weightKg && d.weightKg >= 30 && d.weightKg <= 300 && d.activity);
  }
  if (step === 'training') return !!(d.experience && d.place && d.days.length && d.minutes && d.time);
  if (step === 'food') return !!(d.diet && d.blocker);
  return true;
}

export default function FitSetup() {
  const router = useRouter();
  const { theme } = useTheme();
  const { token, user } = useAuth();
  const params = useLocalSearchParams<{ from?: string; edit?: string }>();
  const [step, setStep] = useState<Step>('about');
  const [d, setD] = useState<Draft>({
    age: user?.age ?? undefined,
    heightCm: user?.heightCm ? Math.round(Number(user.heightCm)) : undefined,
    weightKg: user?.weightKg ? Math.round(Number(user.weightKg) * 10) / 10 : undefined,
    targetKg: null, injuries: [], days: [],
  });
  const [plan, setPlan] = useState<FitPlanData | null>(null);
  const [saving, setSaving] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  // Changing an existing plan starts from its answers.
  useEffect(() => {
    if (!token || params.edit !== '1') return;
    fitplan.get(token).then(s => { if (s) setD({ ...s.profile }); }).catch(() => {});
  }, [token, params.edit]);

  useEffect(() => { track('fitplan_setup_opened', { from: params.from ?? 'app' }); }, []);

  const set = (patch: Partial<Draft>) => setD(prev => ({ ...prev, ...patch }));
  const idx = STEPS.indexOf(step);

  async function next() {
    if (!complete(d, step)) return;
    if (step !== 'food') {
      setStep(STEPS[idx + 1]);
      scroll.current?.scrollTo({ y: 0, animated: false });
      return;
    }
    if (!token) return;
    setStep('building');
    const started = Date.now();
    try {
      const r = await fitplan.preview(token, d as FitProfile);
      // A short beat so "building" registers as work being done for them.
      await new Promise(res => setTimeout(res, Math.max(0, 1600 - (Date.now() - started))));
      setPlan(r.plan);
      setStep('reveal');
      track('fitplan_previewed', { goal: d.goal!, place: d.place!, days: d.days.length, minutes: d.minutes!, injuries: d.injuries.length });
    } catch (e: any) {
      setStep('food');
      Alert.alert("Couldn't build your plan", e?.message ?? 'Check your connection and try again.');
    }
  }

  async function start() {
    if (!token || saving) return;
    setSaving(true);
    try {
      await fitplan.save(token, d as FitProfile);
      fitEvents.emit();
      track('fitplan_started', { goal: d.goal!, place: d.place!, days: d.days.length, minutes: d.minutes! });
      router.replace('/fit' as any);
    } catch (e: any) {
      setSaving(false);
      Alert.alert("Couldn't start your plan", e?.message ?? 'Try again.');
    }
  }

  const back = () => {
    if (step === 'about') router.back();
    else if (step === 'reveal') setStep('food');
    else if (step !== 'building') setStep(STEPS[idx - 1]);
  };

  const ready = complete(d, step);
  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={back} hitSlop={12} disabled={step === 'building'}>
            <Ionicons name={step === 'about' ? 'close' : 'chevron-back'} size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={[st.topTitle, { color: theme.text }]}>{step === 'reveal' ? 'YOUR PLAN' : 'FITNESS PLAN'}</Text>
          <Text style={[st.stepCount, { color: theme.textTertiary }]}>{idx >= 0 ? `${idx + 1}/3` : ''}</Text>
        </View>
        {idx >= 0 && (
          <View style={[st.progress, { backgroundColor: theme.border }]}>
            <View style={[st.progressFill, { backgroundColor: theme.accent, width: `${((idx + 1) / 3) * 100}%` }]} />
          </View>
        )}

        {step === 'building' ? <Building theme={theme} /> : step === 'reveal' && plan ? (
          <Reveal theme={theme} plan={plan} profile={d as FitProfile} saving={saving} onStart={start} onEdit={() => setStep('about')} />
        ) : (
          <KeyboardAvoider style={{ flex: 1 }}>
            <ScrollView ref={scroll} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
              {step === 'about' && <About theme={theme} d={d} set={set} />}
              {step === 'training' && <Training theme={theme} d={d} set={set} />}
              {step === 'food' && <Food theme={theme} d={d} set={set} />}
              <TouchableOpacity onPress={next} disabled={!ready} activeOpacity={0.85}
                style={[st.primary, { backgroundColor: theme.inverse, opacity: ready ? 1 : 0.35 }]}>
                <Text style={[st.primaryText, { color: theme.inverseText }]}>{step === 'food' ? 'BUILD MY PLAN' : 'NEXT'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </KeyboardAvoider>
        )}
      </SafeAreaView>
    </DarkBackground>
  );
}

// ── Building blocks ──────────────────────────────────────────────────────────

function Q({ theme, title, hint, children }: { theme: AppTheme; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={st.question}>
      <Text style={[st.qText, { color: theme.text }]}>{title}</Text>
      {hint && <Text style={[st.qHint, { color: theme.textTertiary }]}>{hint}</Text>}
      {children}
    </View>
  );
}

function Chips<T>({ theme, opts, value, onPick, multi }: {
  theme: AppTheme; opts: Opt<T>[]; value: T | T[] | undefined | null; onPick: (v: T) => void; multi?: boolean;
}) {
  return (
    <View style={st.chips}>
      {opts.map(o => {
        const on = multi ? (value as T[] | undefined)?.includes(o.v) : value === o.v;
        return (
          <TouchableOpacity key={String(o.v)} onPress={() => onPick(o.v)} activeOpacity={0.8}
            style={[st.chip, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}>
            <Text style={[st.chipText, { color: on ? theme.bg : theme.textSecondary }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function Cards<T>({ theme, opts, value, onPick }: { theme: AppTheme; opts: Opt<T>[]; value: T | undefined; onPick: (v: T) => void }) {
  return (
    <View style={st.cards}>
      {opts.map(o => {
        const on = value === o.v;
        return (
          <TouchableOpacity key={String(o.v)} onPress={() => onPick(o.v)} activeOpacity={0.85}
            style={[st.card, { borderColor: on ? theme.accent : theme.border, backgroundColor: on ? theme.surfaceStrong : theme.surface }]}>
            <Text style={[st.cardTitle, { color: theme.text }]}>{o.label}</Text>
            {o.sub && <Text style={[st.cardSub, { color: theme.textSecondary }]}>{o.sub}</Text>}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

function NumField({ theme, label, unit, value, onChange }: {
  theme: AppTheme; label: string; unit: string; value: number | null | undefined; onChange: (n: number | undefined) => void;
}) {
  const [text, setText] = useState(value ? String(value) : '');
  useEffect(() => { if (value && Number(text) !== value) setText(String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1 }}>
      <Text style={[st.fieldLabel, { color: theme.textTertiary }]}>{label}</Text>
      <View style={[st.field, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        <TextInput value={text} onChangeText={t => { setText(t); onChange(num(t)); }} keyboardType="decimal-pad"
          style={[st.fieldInput, { color: theme.text }]} placeholder="–" placeholderTextColor={theme.textTertiary} maxLength={5} />
        <Text style={[st.fieldUnit, { color: theme.textTertiary }]}>{unit}</Text>
      </View>
    </View>
  );
}

// ── Screens ─────────────────────────────────────────────────────────────────

function About({ theme, d, set }: { theme: AppTheme; d: Draft; set: (p: Partial<Draft>) => void }) {
  const wantsTarget = d.goal && d.goal !== 'fit';
  return (
    <>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>ABOUT YOU</Text>
      <Text style={[st.h1, { color: theme.text }]}>What do you want to change?</Text>
      <Text style={[st.sub, { color: theme.textSecondary }]}>Every answer changes your plan. About two minutes.</Text>
      <Cards theme={theme} opts={GOALS} value={d.goal} onPick={v => set({ goal: v })} />
      <Q theme={theme} title="Your body" hint="Used for your calories. Never shown to anyone.">
        <View style={st.row}>
          <NumField theme={theme} label="AGE" unit="yrs" value={d.age} onChange={n => set({ age: n ? Math.round(n) : undefined })} />
          <NumField theme={theme} label="HEIGHT" unit="cm" value={d.heightCm} onChange={n => set({ heightCm: n })} />
          <NumField theme={theme} label="WEIGHT" unit="kg" value={d.weightKg} onChange={n => set({ weightKg: n })} />
        </View>
      </Q>
      {wantsTarget && (
        <Q theme={theme} title="Target weight" hint="Optional. We'll tell you honestly how long it takes.">
          <View style={[st.row, { maxWidth: 160 }]}>
            <NumField theme={theme} label="TARGET" unit="kg" value={d.targetKg} onChange={n => set({ targetKg: n ?? null })} />
          </View>
        </Q>
      )}
      <Q theme={theme} title="Sex" hint="Men and women burn different amounts at rest.">
        <Chips theme={theme} opts={SEX} value={d.sex} onPick={v => set({ sex: v })} />
      </Q>
      <Q theme={theme} title="A normal day for you">
        <Chips theme={theme} opts={ACTIVITY} value={d.activity} onPick={v => set({ activity: v })} />
      </Q>
      <Q theme={theme} title="Any pain or injuries?" hint="We'll leave out moves that could make it worse.">
        <View style={st.chips}>
          <Chips theme={theme} multi opts={JOINTS} value={d.injuries}
            onPick={v => set({ injuries: d.injuries.includes(v) ? d.injuries.filter(j => j !== v) : [...d.injuries, v] })} />
          <TouchableOpacity onPress={() => set({ injuries: [] })} activeOpacity={0.8}
            style={[st.chip, { borderColor: !d.injuries.length ? theme.text : theme.border, backgroundColor: !d.injuries.length ? theme.text : 'transparent' }]}>
            <Text style={[st.chipText, { color: !d.injuries.length ? theme.bg : theme.textSecondary }]}>None</Text>
          </TouchableOpacity>
        </View>
      </Q>
    </>
  );
}

function Training({ theme, d, set }: { theme: AppTheme; d: Draft; set: (p: Partial<Draft>) => void }) {
  const toggleDay = (i: number) => set({ days: d.days.includes(i) ? d.days.filter(x => x !== i) : [...d.days, i].sort() });
  return (
    <>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>YOUR TRAINING</Text>
      <Text style={[st.h1, { color: theme.text }]}>Fit it into your week</Text>
      <Q theme={theme} title="Have you worked out before?">
        <Chips theme={theme} opts={EXPERIENCE} value={d.experience} onPick={v => set({ experience: v })} />
      </Q>
      <Q theme={theme} title="Where will you work out?">
        <Chips theme={theme} opts={PLACE} value={d.place} onPick={v => set({ place: v })} />
      </Q>
      <Q theme={theme} title="Which days can you train?" hint="Pick the days you can really do. 3 is a great start.">
        <View style={st.days}>
          {DAY.map((n, i) => {
            const on = d.days.includes(i);
            return (
              <TouchableOpacity key={n} onPress={() => toggleDay(i)} activeOpacity={0.8}
                style={[st.day, { borderColor: on ? theme.accent : theme.border, backgroundColor: on ? theme.accent : 'transparent' }]}>
                <Text style={[st.dayText, { color: on ? '#111' : theme.textSecondary }]}>{n.slice(0, 2)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {d.days.length >= 5 && d.experience === 'never' && (
          <Text style={[st.qHint, { color: theme.textTertiary }]}>Days after the 4th become easy walk + core days, so you recover.</Text>
        )}
      </Q>
      <Q theme={theme} title="How long per workout?">
        <Chips theme={theme} opts={MINUTES} value={d.minutes} onPick={v => set({ minutes: v })} />
      </Q>
      <Q theme={theme} title="Best time for you?">
        <Chips theme={theme} opts={TIME} value={d.time} onPick={v => set({ time: v })} />
      </Q>
    </>
  );
}

function Food({ theme, d, set }: { theme: AppTheme; d: Draft; set: (p: Partial<Draft>) => void }) {
  return (
    <>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>YOUR FOOD</Text>
      <Text style={[st.h1, { color: theme.text }]}>Last two, then your plan</Text>
      <Q theme={theme} title="What do you eat?">
        <Chips theme={theme} opts={DIET} value={d.diet} onPick={v => set({ diet: v })} />
      </Q>
      <Q theme={theme} title="What usually stops you?" hint="Your plan leans on what helps with this.">
        <Chips theme={theme} opts={BLOCKER} value={d.blocker} onPick={v => set({ blocker: v })} />
      </Q>
    </>
  );
}

const BUILD_LINES = ['Working out your calories…', 'Choosing moves that suit your body…', 'Fitting workouts into your days…', 'Setting an honest finish line…'];

function Building({ theme }: { theme: AppTheme }) {
  const [line, setLine] = useState(0);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const t = setInterval(() => setLine(l => Math.min(l + 1, BUILD_LINES.length - 1)), 450);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 600, useNativeDriver: true }),
    ]));
    loop.start();
    return () => { clearInterval(t); loop.stop(); };
  }, []);
  return (
    <View style={st.center}>
      <Animated.View style={{ transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }}>
        <Spot glyph="dumbbell" color={theme.accent} size={130} />
      </Animated.View>
      <Text style={[st.h2, { color: theme.text, marginTop: 24 }]}>Building your plan</Text>
      <Text style={[st.sub, { color: theme.textSecondary, textAlign: 'center' }]}>{BUILD_LINES[line]}</Text>
      <ActivityIndicator color={theme.textSecondary} style={{ marginTop: 18 }} />
    </View>
  );
}

// ── The reveal ───────────────────────────────────────────────────────────────

const LONG_DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** "Your first workout is today" or the next training day, so a Sunday sign-up isn't told to train now. */
function firstWorkoutLine(week: string[]) {
  const wd = (new Date().getDay() + 6) % 7;
  for (let i = 0; i < 7; i++) {
    if (week[(wd + i) % 7] === 'rest') continue;
    if (i === 0) return 'Your first workout is today.';
    if (i === 1) return 'Your first workout is tomorrow.';
    return `Your first workout is ${LONG_DAY[(wd + i) % 7]}.`;
  }
  return '';
}

export function goalDate(weeks: number) {
  const dt = new Date();
  dt.setDate(dt.getDate() + weeks * 7);
  return dt.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

function Reveal({ theme, plan, profile, saving, onStart, onEdit }: {
  theme: AppTheme; plan: FitPlanData; profile: FitProfile; saving: boolean; onStart: () => void; onEdit: () => void;
}) {
  const first = plan.workouts[0];
  const titles = useMemo(() => Object.fromEntries(plan.workouts.map(w => [w.key, w.title])), [plan]);
  return (
    <ScrollView contentContainerStyle={st.body}>
      <Text style={[st.eyebrow, { color: theme.accent }]}>BUILT FROM YOUR ANSWERS</Text>
      <Text style={[st.h1, { color: theme.text }]}>
        {plan.kgPerWeek && profile.targetKg ? `${profile.targetKg} kg by ${goalDate(plan.goalWeeks)}` : `Your ${plan.weeks}-week plan`}
      </Text>
      <Text style={[st.sub, { color: theme.textSecondary }]}>{plan.milestone}. {firstWorkoutLine(plan.week)}</Text>

      <View style={st.stats}>
        <Stat theme={theme} big={plan.calories.toLocaleString()} label="KCAL A DAY" />
        <Stat theme={theme} big={`${plan.protein} g`} label="PROTEIN" />
        <Stat theme={theme} big={`${profile.days.length} × ${profile.minutes}′`} label="WORKOUTS A WEEK" />
      </View>

      <Text style={[st.section, { color: theme.textSecondary }]}>YOUR WEEK</Text>
      <WeekStrip theme={theme} week={plan.week} titles={titles} />

      <Text style={[st.section, { color: theme.textSecondary }]}>WHY THIS IS YOUR PLAN</Text>
      {plan.why.map(line => (
        <View key={line} style={st.why}>
          <Ionicons name="checkmark-circle" size={18} color={theme.accent} style={{ marginTop: 1 }} />
          <Text style={[st.whyText, { color: theme.text }]}>{line}</Text>
        </View>
      ))}

      <Text style={[st.section, { color: theme.textSecondary }]}>FIRST WORKOUT · {first.title.toUpperCase()}</Text>
      <View style={[st.box, { borderColor: theme.border, backgroundColor: theme.surface }]}>
        {first.moves.map((m, i) => (
          <View key={m.id} style={[st.moveRow, i > 0 && { borderTopWidth: 1, borderTopColor: theme.border }]}>
            <Text style={[st.moveName, { color: theme.text }]}>{m.name}</Text>
            <Text style={[st.moveDose, { color: theme.textSecondary }]}>{m.sets} × {m.reps ?? `${m.seconds}s`}</Text>
          </View>
        ))}
      </View>

      <Text style={[st.section, { color: theme.textSecondary }]}>PROTEIN THAT FITS YOUR DIET</Text>
      <Text style={[st.body2, { color: theme.text }]}>{plan.proteinFoods.join(' · ')}</Text>

      <View style={[st.support, { borderColor: theme.border }]}>
        <Ionicons name="sparkles-outline" size={18} color={theme.text} />
        <Text style={[st.body2, { color: theme.text, flex: 1 }]}>{plan.support}</Text>
      </View>

      <TouchableOpacity onPress={onStart} disabled={saving} activeOpacity={0.85}
        style={[st.primary, { backgroundColor: theme.accent, opacity: saving ? 0.6 : 1 }]}>
        <Text style={[st.primaryText, { color: '#111' }]}>{saving ? 'STARTING…' : 'START MY PLAN'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onEdit} style={{ alignSelf: 'center', marginTop: 10 }}>
        <Text style={[st.link, { color: theme.textSecondary }]}>Change my answers</Text>
      </TouchableOpacity>
      <Text style={[st.disclaimer, { color: theme.textTertiary }]}>
        General fitness guidance, not medical advice. If you have a health condition or are pregnant, check with a doctor first.
      </Text>
    </ScrollView>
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

export function WeekStrip({ theme, week, titles, today }: { theme: AppTheme; week: string[]; titles: Record<string, string>; today?: number }) {
  return (
    <View style={st.week}>
      {week.map((k, i) => {
        const rest = k === 'rest';
        const now = today === i;
        return (
          <View key={i} style={[st.weekDay, {
            borderColor: now ? theme.accent : theme.border,
            backgroundColor: rest ? 'transparent' : theme.surfaceStrong,
          }]}>
            <Text style={[st.weekName, { color: now ? theme.accent : theme.textTertiary }]}>{DAY[i].slice(0, 2).toUpperCase()}</Text>
            <Text style={[st.weekKey, { color: rest ? theme.textTertiary : theme.text }]}>{rest ? '·' : k}</Text>
            <Text numberOfLines={1} style={[st.weekTitle, { color: theme.textTertiary }]}>
              {rest ? 'Rest' : (titles[k] ?? '').replace('Full body ', 'Full ').replace(' body', '').replace('Cardio + core', 'Cardio')}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  stepCount: { fontFamily: 'Inter_700Bold', fontSize: 12, width: 24, textAlign: 'right' },
  progress: { height: 3 },
  progressFill: { height: 3 },
  body: { padding: 20, paddingBottom: 48, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 6 },
  h1: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 28, lineHeight: 32, marginTop: 4 },
  h2: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22 },
  sub: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.5 },
  question: { gap: 8, marginTop: 12 },
  qText: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  qHint: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16, marginTop: -4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  card: { width: '48%', flexGrow: 1, borderWidth: 1.5, borderRadius: 16, padding: 14, gap: 4 },
  cardTitle: { fontFamily: 'Inter_800ExtraBold', fontSize: 16 },
  cardSub: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 16 },
  row: { flexDirection: 'row', gap: 10 },
  fieldLabel: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1.5, marginBottom: 4 },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  fieldInput: { flex: 1, minWidth: 0, width: '100%', fontFamily: 'Inter_700Bold', fontSize: 17, paddingVertical: 11 },
  fieldUnit: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, aspectRatio: 1, maxWidth: 48, borderWidth: 1.5, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: 'Inter_800ExtraBold', fontSize: 13 },
  primary: { borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 18, alignSelf: 'stretch' },
  primaryText: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  link: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  stats: { flexDirection: 'row', gap: 8, marginTop: 8 },
  stat: { flex: 1, borderWidth: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center', gap: 2 },
  statBig: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22 },
  statLabel: { fontFamily: 'Inter_900Black', fontSize: 8.5, letterSpacing: 1.2 },
  section: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.5, marginTop: 16 },
  week: { flexDirection: 'row', gap: 5 },
  weekDay: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 8, alignItems: 'center', gap: 2 },
  weekName: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 1 },
  weekKey: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 18 },
  weekTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 8.5 },
  why: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  whyText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  box: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 14 },
  moveRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  moveName: { fontFamily: 'Inter_700Bold', fontSize: 14, flex: 1 },
  moveDose: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  body2: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  support: { flexDirection: 'row', gap: 10, borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, padding: 14, marginTop: 14, alignItems: 'flex-start' },
  disclaimer: { fontFamily: 'Inter_500Medium', fontSize: 11, lineHeight: 15, textAlign: 'center', marginTop: 16 },
});
