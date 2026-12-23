import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Platform, ScrollView,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { DarkBackground } from '../../components/DarkBackground';
import { useTheme, AppTheme } from '../../components/ThemeContext';
import { Spot } from '../../components/art/Spot';
import { artFor } from '../../components/plans/planArt';
import { useAuth } from '../../lib/auth';
import { plans, PlanDraft, PlanDraftAction, PlanIntake } from '../../lib/api';
import { planEvents } from '../../lib/planEvents';
import { track } from '../../lib/analytics';
import { KeyboardAvoider } from '../../components/KeyboardAvoider';

/**
 * Create a plan: say the goal (or paste advice from another AI app) → a few
 * one-tap questions → the AI drafts a plan → the user edits it → start.
 * Nothing is saved until "Start plan". Spec: docs/plans-spec.md §6.2–6.3.
 */

type Step = 'goal' | 'questions' | 'building' | 'review' | 'stop';

const EXAMPLES = ['Hair fall', 'Better sleep', 'Clear skin', 'Lose weight', 'Bloating', 'Focus while studying'];
const BUILDING_LINES = [
  'Looking at what is most likely behind it…',
  'Picking the 3 actions that matter most…',
  'Fitting them into your day…',
  'Setting an honest timeline…',
];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function NewPlan() {
  const router = useRouter();
  const { theme } = useTheme();
  const { token } = useAuth();
  // Opened from the coach chat ("Make this a plan"): its goal and advice come along.
  const params = useLocalSearchParams<{ goal?: string; advice?: string; from?: string }>();
  const fromCoach = params.from === 'coach' && !!params.advice;

  const [step, setStep] = useState<Step>(fromCoach ? 'building' : 'goal');
  const [goal, setGoal] = useState(String(params.goal ?? ''));
  const [pasteMode, setPasteMode] = useState(fromCoach);
  const [pasted, setPasted] = useState(String(params.advice ?? ''));
  const [busy, setBusy] = useState(false);
  const [intake, setIntake] = useState<PlanIntake | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [starting, setStarting] = useState(false);

  const source = fromCoach ? 'coach' : pasteMode && pasted.trim() ? 'pasted' : 'goal';
  const goalText = goal.trim() || (source === 'pasted' ? 'Follow this advice' : '');

  // From the coach, skip the goal step: the conversation already said what it is.
  useEffect(() => {
    if (fromCoach && token) toQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // ── step: goal → questions ────────────────────────────────────────────────
  async function toQuestions() {
    if (!token || busy) return;
    if (goal.trim().length < 3 && !(pasteMode && pasted.trim())) {
      Alert.alert('Tell us your goal', 'A few words is enough, like "hair fall" or "better sleep".');
      return;
    }
    setBusy(true);
    try {
      track('plan_intake_started', { source });
      const r = await plans.intake(token, goalText, source !== 'goal' ? pasted.trim() : null);
      setIntake(r);
      setAnswers({});
      setStep(r.concern === 'none' ? 'questions' : 'stop');
    } catch (e: any) {
      setStep('goal');
      Alert.alert("Couldn't start", e?.message ?? 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  // ── step: questions → building → review ──────────────────────────────────
  async function buildPlan() {
    if (!token || !intake) return;
    setStep('building');
    try {
      const d = await plans.draft(token, {
        goalText, sourceText: source !== 'goal' ? pasted.trim() : null, family: intake.family, intake: answers,
      });
      setDraft(d);
      setStep('review');
      track('plan_draft_built', { family: d.goalFamily, actions: d.actions.length, dropped: d.dropped.length });
    } catch (e: any) {
      setStep('questions');
      Alert.alert("Couldn't build the plan", e?.message ?? 'Try again in a moment.');
    }
  }

  // ── step: review → start ─────────────────────────────────────────────────
  async function start(replaceExisting = false) {
    if (!token || !draft || !intake || starting) return;
    setStarting(true);
    try {
      await plans.create(token, {
        title: draft.title, goalText, source, sourceText: source !== 'goal' ? pasted.trim() : null,
        goalFamily: draft.goalFamily, intake: answers, causes: draft.causes, timeline: draft.timeline,
        redFlags: draft.redFlags, signal: draft.signal, durationDays: draft.durationDays,
        actions: draft.actions, replaceExisting,
      });
      planEvents.emit(); // home reloads its habits and plan card
      track('plan_started', { family: draft.goalFamily, days: draft.durationDays, source, replaced: replaceExisting });
      router.replace('/(tabs)' as any);
    } catch (e: any) {
      setStarting(false);
      if (e?.status === 409 && !replaceExisting) {
        // One plan at a time: say so plainly, and only replace on an explicit yes.
        Alert.alert(
          'You already have a plan running',
          'Focus is the point, so Grittt runs one plan at a time. End the current one and start this?',
          [{ text: 'Keep current', style: 'cancel' }, { text: 'End it and start', style: 'destructive', onPress: () => start(true) }],
        );
        return;
      }
      Alert.alert("Couldn't start the plan", e?.message ?? 'Try again.');
    }
  }

  const back = () => {
    if (step === 'questions' || step === 'stop') setStep('goal');
    else if (step === 'review') setStep('questions');
    else router.back();
  };

  return (
    <DarkBackground>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
        <View style={[st.topBar, { borderBottomColor: theme.border }]}>
          <TouchableOpacity onPress={back} hitSlop={12} disabled={step === 'building'}>
            <Ionicons name={step === 'goal' ? 'close' : 'chevron-back'} size={24} color={theme.text} />
          </TouchableOpacity>
          <Text style={[st.topTitle, { color: theme.text }]}>NEW PLAN</Text>
          <View style={{ width: 24 }} />
        </View>

        <KeyboardAvoider style={{ flex: 1 }}>
          {step === 'goal' && (
            <GoalStep theme={theme} goal={goal} setGoal={setGoal} pasteMode={pasteMode} setPasteMode={setPasteMode}
              pasted={pasted} setPasted={setPasted} busy={busy} onNext={toQuestions} />
          )}
          {step === 'questions' && intake && (
            <QuestionsStep theme={theme} intake={intake} answers={answers} setAnswers={setAnswers} onNext={buildPlan} />
          )}
          {step === 'stop' && intake && (
            <StopStep theme={theme} intake={intake} onBack={() => setStep('goal')}
              onContinue={intake.concern === 'see_doctor' ? () => setStep('questions') : undefined} />
          )}
          {step === 'building' && <BuildingStep theme={theme} family={intake?.family} />}
          {step === 'review' && draft && (
            <ReviewStep theme={theme} draft={draft} setDraft={setDraft} starting={starting} onStart={() => start()} />
          )}
        </KeyboardAvoider>
      </SafeAreaView>
    </DarkBackground>
  );
}

// ── Goal ─────────────────────────────────────────────────────────────────────

function GoalStep({ theme, goal, setGoal, pasteMode, setPasteMode, pasted, setPasted, busy, onNext }: {
  theme: AppTheme; goal: string; setGoal: (s: string) => void; pasteMode: boolean; setPasteMode: (b: boolean) => void;
  pasted: string; setPasted: (s: string) => void; busy: boolean; onNext: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
      <View style={{ alignItems: 'center', marginBottom: 6 }}>
        <Spot glyph="target" color={theme.accent} size={96} />
      </View>
      <Text style={[st.h1, { color: theme.text }]}>What do you want to fix?</Text>
      <Text style={[st.sub, { color: theme.textSecondary }]}>
        Stop re-reading advice. Grittt turns it into 3 small daily actions you'll actually follow.
      </Text>

      <TextInput
        style={[st.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
        value={goal}
        onChangeText={setGoal}
        placeholder="e.g. hair fall and early greying"
        placeholderTextColor={theme.textTertiary}
        maxLength={300}
        multiline
      />
      <View style={st.chips}>
        {EXAMPLES.map(x => (
          <TouchableOpacity key={x} onPress={() => setGoal(x)} style={[st.chip, { borderColor: theme.border }]}>
            <Text style={[st.chipText, { color: theme.textSecondary }]}>{x}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity onPress={() => setPasteMode(!pasteMode)} style={st.pasteToggle} activeOpacity={0.8}>
        <Ionicons name={pasteMode ? 'remove-circle-outline' : 'add-circle-outline'} size={18} color={theme.text} />
        <Text style={[st.pasteToggleText, { color: theme.text }]}>
          {pasteMode ? 'Remove pasted advice' : 'I already have advice from ChatGPT or Gemini'}
        </Text>
      </TouchableOpacity>
      {pasteMode && (
        <>
          <TextInput
            style={[st.input, st.paste, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
            value={pasted}
            onChangeText={setPasted}
            placeholder="Paste the answer here. We keep what's safe and useful, and tell you what we left out."
            placeholderTextColor={theme.textTertiary}
            maxLength={8000}
            multiline
            textAlignVertical="top"
          />
          <Text style={[st.hint, { color: theme.textTertiary }]}>{pasted.length.toLocaleString()} / 8,000</Text>
        </>
      )}

      <PrimaryButton theme={theme} label={busy ? 'ONE SEC…' : 'CONTINUE'} onPress={onNext} disabled={busy} />
    </ScrollView>
  );
}

// ── Questions ────────────────────────────────────────────────────────────────

function QuestionsStep({ theme, intake, answers, setAnswers, onNext }: {
  theme: AppTheme; intake: PlanIntake; answers: Record<string, string>;
  setAnswers: (a: Record<string, string>) => void; onNext: () => void;
}) {
  const answered = Object.keys(answers).length;
  return (
    <ScrollView contentContainerStyle={st.body}>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>{intake.title.toUpperCase()} · QUICK QUESTIONS</Text>
      <Text style={[st.h1, { color: theme.text }]}>A few taps so it fits you</Text>
      <Text style={[st.sub, { color: theme.textSecondary }]}>Skip anything you're not sure about.</Text>
      {intake.questions.map(q => (
        <View key={q.id} style={st.question}>
          <Text style={[st.qText, { color: theme.text }]}>{q.text}</Text>
          <View style={st.chips}>
            {q.options.map(o => {
              const on = answers[q.id] === o;
              return (
                <TouchableOpacity
                  key={o}
                  onPress={() => {
                    const next = { ...answers };
                    if (on) delete next[q.id]; else next[q.id] = o;
                    setAnswers(next);
                  }}
                  style={[st.chip, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}
                >
                  <Text style={[st.chipText, { color: on ? theme.bg : theme.textSecondary }]}>{o}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
      <PrimaryButton theme={theme} label={answered ? 'BUILD MY PLAN' : 'SKIP AND BUILD'} onPress={onNext} />
    </ScrollView>
  );
}

// ── Stop (crisis / see a doctor) ─────────────────────────────────────────────

function StopStep({ theme, intake, onBack, onContinue }: {
  theme: AppTheme; intake: PlanIntake; onBack: () => void; onContinue?: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={[st.body, { alignItems: 'center', paddingTop: 40 }]}>
      <Spot glyph={intake.concern === 'crisis' ? 'heart' : 'shield'} color={theme.warning} size={110} />
      <Text style={[st.h1, { color: theme.text, textAlign: 'center' }]}>
        {intake.concern === 'crisis' ? "You're not alone" : 'Check with a doctor first'}
      </Text>
      <Text style={[st.sub, { color: theme.textSecondary, textAlign: 'center' }]}>{intake.reply}</Text>
      {onContinue && (
        <PrimaryButton theme={theme} label="I UNDERSTAND, CONTINUE" onPress={onContinue} />
      )}
      <TouchableOpacity onPress={onBack} style={{ marginTop: 16 }}>
        <Text style={[st.link, { color: theme.textSecondary }]}>Go back</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

// ── Building ─────────────────────────────────────────────────────────────────

function BuildingStep({ theme, family }: { theme: AppTheme; family?: string }) {
  const art = artFor(family);
  const [line, setLine] = useState(0);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const t = setInterval(() => setLine(l => Math.min(l + 1, BUILDING_LINES.length - 1)), 1800);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: true }),
    ]));
    loop.start();
    return () => { clearInterval(t); loop.stop(); };
  }, []);
  return (
    <View style={st.center}>
      <Animated.View style={{ transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }}>
        <Spot glyph={art.glyph} color={art.color} size={130} />
      </Animated.View>
      <Text style={[st.h2, { color: theme.text, marginTop: 24 }]}>Building your plan</Text>
      <Text style={[st.sub, { color: theme.textSecondary, textAlign: 'center' }]}>{BUILDING_LINES[line]}</Text>
      <ActivityIndicator color={theme.textSecondary} style={{ marginTop: 18 }} />
    </View>
  );
}

// ── Review ───────────────────────────────────────────────────────────────────

function ReviewStep({ theme, draft, setDraft, starting, onStart }: {
  theme: AppTheme; draft: PlanDraft; setDraft: (d: PlanDraft) => void; starting: boolean; onStart: () => void;
}) {
  const art = artFor(draft.goalFamily);
  const routine = draft.actions.filter(a => a.kind !== 'once');
  const now = routine.filter(a => a.level === 1);
  const later = routine.filter(a => a.level > 1);
  const once = draft.actions.filter(a => a.kind === 'once');

  const update = (target: PlanDraftAction, patch: Partial<PlanDraftAction>) =>
    setDraft({ ...draft, actions: draft.actions.map(a => (a === target ? { ...a, ...patch } : a)) });
  const remove = (target: PlanDraftAction) => {
    if (target.level === 1 && target.kind !== 'once' && now.length <= 1) {
      Alert.alert('Keep at least one', 'A plan needs at least one action to start with.');
      return;
    }
    setDraft({ ...draft, actions: draft.actions.filter(a => a !== target) });
  };
  // Pull a later action forward, if there's room at the start (max 3).
  const promote = (target: PlanDraftAction) => {
    if (now.length >= 3) { Alert.alert('Three is the limit', 'Remove one first. Fewer, done every day, beats many done never.'); return; }
    update(target, { level: 1 });
  };

  return (
    <ScrollView contentContainerStyle={st.body}>
      <View style={st.reviewHead}>
        <Spot glyph={art.glyph} color={art.color} size={72} />
        <View style={{ flex: 1 }}>
          <TextInput
            style={[st.titleInput, { color: theme.text }]}
            value={draft.title}
            onChangeText={title => setDraft({ ...draft, title })}
            maxLength={30}
          />
          <View style={st.durations}>
            {([30, 60, 90] as const).map(d => {
              const on = draft.durationDays === d;
              return (
                <TouchableOpacity key={d} onPress={() => setDraft({ ...draft, durationDays: d })}
                  style={[st.durChip, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}>
                  <Text style={[st.durText, { color: on ? theme.bg : theme.textSecondary }]}>{d} DAYS</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>

      {!!draft.causes.length && (
        <Section theme={theme} title="WHAT'S LIKELY BEHIND IT">
          {draft.causes.map(c => (
            <View key={c.label} style={st.causeRow}>
              <View style={[st.dot, { backgroundColor: art.color }]} />
              <Text style={[st.body2, { color: theme.text }]}>
                <Text style={{ fontFamily: 'Inter_700Bold' }}>{c.label}. </Text>
                <Text style={{ color: theme.textSecondary }}>{c.why}</Text>
              </Text>
            </View>
          ))}
        </Section>
      )}

      <Section theme={theme} title="START WITH THESE" note="Tap a name or time to edit it.">
        {now.map((a, i) => (
          <ActionCard key={`now-${i}`} theme={theme} a={a} color={art.color} onChange={p => update(a, p)} onRemove={() => remove(a)} />
        ))}
      </Section>

      {!!later.length && (
        <Section theme={theme} title="UNLOCKS LATER" note="Each level opens after 2 good weeks (80%+).">
          {later.map((a, i) => (
            <View key={`later-${i}`} style={[st.laterRow, { borderColor: theme.border }]}>
              <Text style={[st.levelTag, { color: theme.textTertiary }]}>L{a.level}</Text>
              <Text style={[st.body2, { color: theme.textSecondary, flex: 1 }]}>{a.name}</Text>
              <TouchableOpacity onPress={() => promote(a)} hitSlop={8}>
                <Text style={[st.link, { color: theme.text }]}>Use now</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => remove(a)} hitSlop={8}>
                <Ionicons name="close" size={18} color={theme.textTertiary} />
              </TouchableOpacity>
            </View>
          ))}
        </Section>
      )}

      {!!once.length && (
        <Section theme={theme} title="DO ONCE">
          {once.map((a, i) => (
            <View key={`once-${i}`} style={st.onceRow}>
              <Ionicons name="square-outline" size={18} color={theme.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[st.body2, { color: theme.text }]}>{a.name}</Text>
                <Text style={[st.small, { color: theme.textSecondary }]}>{a.why}</Text>
              </View>
            </View>
          ))}
        </Section>
      )}

      <Section theme={theme} title="WHAT TO EXPECT">
        {draft.timeline.map((t, i) => (
          <View key={i} style={st.timeRow}>
            <Text style={[st.weeks, { color: art.color }]}>WEEKS {Math.max(t.fromWeek, 1)}–{t.toWeek}</Text>
            <Text style={[st.body2, { color: theme.textSecondary }]}>{t.text}</Text>
          </View>
        ))}
        {draft.signal && (
          <View style={[st.signal, { backgroundColor: theme.surface }]}>
            <Text style={[st.small, { color: theme.textSecondary }]}>WE'LL TRACK</Text>
            <Text style={[st.body2, { color: theme.text, fontFamily: 'Inter_700Bold' }]}>{draft.signal.label}</Text>
            <Text style={[st.small, { color: theme.textSecondary }]}>{draft.signal.howTo}</Text>
          </View>
        )}
        <Text style={[st.small, { color: theme.textSecondary, marginTop: 10 }]}>
          Judge results at your day-30 photo check-in, not in the mirror every morning.
        </Text>
      </Section>

      {!!draft.dropped.length && (
        <Section theme={theme} title="WE LEFT OUT">
          {draft.dropped.map((d, i) => (
            <View key={i} style={st.causeRow}>
              <Ionicons name="remove-circle-outline" size={16} color={theme.warning} />
              <Text style={[st.body2, { color: theme.textSecondary, flex: 1 }]}>
                <Text style={{ color: theme.text, fontFamily: 'Inter_700Bold' }}>{d.item}</Text> — {d.reason}
              </Text>
            </View>
          ))}
        </Section>
      )}

      <Section theme={theme} title="SEE A DOCTOR IF">
        {draft.redFlags.map((r, i) => (
          <View key={i} style={st.causeRow}>
            <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
            <Text style={[st.body2, { color: theme.textSecondary, flex: 1 }]}>{r}</Text>
          </View>
        ))}
      </Section>

      <Text style={[st.disclaimer, { color: theme.textTertiary }]}>
        Not medical advice. Grittt helps you follow a routine; a doctor diagnoses and treats.
      </Text>
      <PrimaryButton theme={theme} label={starting ? 'STARTING…' : 'START PLAN'} onPress={onStart} disabled={starting} />
    </ScrollView>
  );
}

function ActionCard({ theme, a, color, onChange, onRemove }: {
  theme: AppTheme; a: PlanDraftAction; color: string; onChange: (p: Partial<PlanDraftAction>) => void; onRemove: () => void;
}) {
  return (
    <View style={[st.action, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <View style={[st.actionBar, { backgroundColor: a.kind === 'avoid' ? theme.danger : color }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={st.actionTop}>
          <Text style={[st.kind, { color: theme.textTertiary }]}>
            {a.kind === 'avoid' ? 'AVOID' : a.kind === 'weekly' ? `WEEKLY · ${(a.days ?? []).map(d => DAY_NAMES[d]).join(' ')}` : 'DAILY'}
          </Text>
          <TouchableOpacity onPress={onRemove} hitSlop={10}>
            <Ionicons name="close" size={18} color={theme.textTertiary} />
          </TouchableOpacity>
        </View>
        <TextInput style={[st.actionName, { color: theme.text }]} value={a.name} onChangeText={name => onChange({ name })} maxLength={60} />
        {a.kind !== 'avoid' && (
          <TextInput
            style={[st.actionWhen, { color: theme.textSecondary }]}
            value={a.whenText ?? ''}
            onChangeText={whenText => onChange({ whenText })}
            placeholder="When in your day?"
            placeholderTextColor={theme.textTertiary}
            maxLength={60}
          />
        )}
        <Text style={[st.small, { color: theme.textSecondary }]}>{a.why}</Text>
        {!!a.tiny && <Text style={[st.small, { color: theme.textTertiary }]}>Bad day? {a.tiny}</Text>}
      </View>
    </View>
  );
}

function Section({ theme, title, note, children }: { theme: AppTheme; title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={st.section}>
      <Text style={[st.eyebrow, { color: theme.textSecondary }]}>{title}</Text>
      {!!note && <Text style={[st.small, { color: theme.textTertiary, marginBottom: 6 }]}>{note}</Text>}
      <View style={{ gap: 8 }}>{children}</View>
    </View>
  );
}

function PrimaryButton({ theme, label, onPress, disabled }: { theme: AppTheme; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} activeOpacity={0.85}
      style={[st.primary, { backgroundColor: theme.inverse, opacity: disabled ? 0.6 : 1 }]}>
      <Text style={[st.primaryText, { color: theme.inverseText }]}>{label}</Text>
    </TouchableOpacity>
  );
}

const st = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  topTitle: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  body: { padding: 20, paddingBottom: 48, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 6 },
  h1: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 28, lineHeight: 32, marginTop: 6 },
  h2: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22 },
  sub: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  eyebrow: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2.5 },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontFamily: 'Inter_500Medium', fontSize: 16, minHeight: 52, marginTop: 8 },
  paste: { minHeight: 160 },
  hint: { fontFamily: 'Inter_500Medium', fontSize: 11, textAlign: 'right', marginTop: -6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  pasteToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, marginTop: 4 },
  pasteToggleText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  question: { gap: 10, marginTop: 10 },
  qText: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  link: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  titleInput: { fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 26, paddingVertical: 2 },
  durations: { flexDirection: 'row', gap: 6, marginTop: 6 },
  durChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  durText: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 1.5 },
  section: { marginTop: 14, gap: 6 },
  causeRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 7 },
  body2: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20 },
  small: { fontFamily: 'Inter_500Medium', fontSize: 12, lineHeight: 17 },
  action: { flexDirection: 'row', gap: 12, borderWidth: 1, borderRadius: 16, padding: 12, overflow: 'hidden' },
  actionBar: { width: 4, borderRadius: 2 },
  actionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kind: { fontFamily: 'Inter_900Black', fontSize: 9, letterSpacing: 2 },
  actionName: { fontFamily: 'Inter_800ExtraBold', fontSize: 16, paddingVertical: 2 },
  actionWhen: { fontFamily: 'Inter_600SemiBold', fontSize: 13, paddingVertical: 2 },
  laterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  levelTag: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 1 },
  onceRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  timeRow: { gap: 2 },
  weeks: { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  signal: { borderRadius: 12, padding: 12, gap: 2, marginTop: 6 },
  disclaimer: { fontFamily: 'Inter_500Medium', fontSize: 11, textAlign: 'center', marginTop: 18 },
  primary: { borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginTop: 14, alignSelf: 'stretch' },
  primaryText: { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
});
