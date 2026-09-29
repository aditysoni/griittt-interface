import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { ai, habits, tasks, CONTROL_PRESETS, VoiceCreate, VoiceLog } from '../lib/api';
import type { AppTheme } from './ThemeContext';

// Voice input: speak → editable transcript → preview → confirm → write.
//
// The one rule (docs/voice-planning-spec.md): NEVER auto-commit. The parse can
// misread "no sugar" as BUILD, and a silent write would corrupt the discipline
// score the whole product rests on. Nothing is written until CONFIRM, and
// low-confidence items start unticked.
//
// Speech-to-text runs on the device (expo-speech-recognition) — audio never
// leaves the phone; only the text goes to /api/ai/voice.

// The native module is only present in builds made with GRITTT_VOICE=1 (see
// app.config.js). requireNativeModule throws when it's missing, so load it
// defensively — a static import would crash every other build on launch.
type SpeechLib = typeof import('expo-speech-recognition');
let speech: SpeechLib | null = null;
try { speech = require('expo-speech-recognition'); } catch { speech = null; }

/** False → don't render the mic at all, rather than a button that errors. */
export function isVoiceAvailable(): boolean {
  if (!Constants.expoConfig?.extra?.voiceEnabled || !speech) return false;
  try { return speech.ExpoSpeechRecognitionModule.isRecognitionAvailable(); } catch { return false; }
}

const LOW_CONFIDENCE = 0.6;
const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']; // 0=Mon … 6=Sun, as task.days stores it

type Phase = 'listening' | 'transcript' | 'parsing' | 'preview' | 'applying';
type LogDraft = VoiceLog & { include: boolean; countText: string };
type CreateDraft = VoiceCreate & { include: boolean };

export function VoiceSheet({ visible, token, date, theme, onClose, onApplied, onManual }: {
  visible: boolean;
  token: string;
  /** The day being logged (always today — the mic is hidden on past days). */
  date: string;
  theme: AppTheme;
  onClose: () => void;
  /** Called after writes land, so the screen can reload. */
  onApplied: () => void;
  /** Fall back to the manual add sheet. Voice is never a dead end. */
  onManual: () => void;
}) {
  const [phase, setPhase]         = useState<Phase>('listening');
  const [transcript, setTranscript] = useState('');
  const [notice, setNotice]       = useState<string | null>(null);
  const [logs, setLogs]           = useState<LogDraft[]>([]);
  const [creates, setCreates]     = useState<CreateDraft[]>([]);
  const [unparsed, setUnparsed]   = useState<string[]>([]);
  const finalText = useRef('');   // committed segments; the live partial is appended on top
  // Indian English for the user base (it handles US/UK speech fine too); dropped
  // for the device default if this recognizer doesn't support it.
  const lang = useRef<string | undefined>('en-IN');

  // ── Speech recognition ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!visible || !speech) return;
    const mod = speech.ExpoSpeechRecognitionModule;
    const subs = [
      mod.addListener('result', e => {
        const text = e.results[0]?.transcript ?? '';
        if (e.isFinal) {
          finalText.current = [finalText.current, text].filter(Boolean).join(' ');
          setTranscript(finalText.current);
        } else {
          setTranscript([finalText.current, text].filter(Boolean).join(' '));
        }
      }),
      mod.addListener('end', () => {
        setPhase(p => (p === 'listening' ? 'transcript' : p));
      }),
      mod.addListener('error', e => {
        if (e.error === 'aborted') return;
        if (e.error === 'not-allowed') { closeToManual(); return; }
        if (e.error === 'language-not-supported' && lang.current) {
          lang.current = undefined; // retry in the device's own language
          startListening();
          return;
        }
        setNotice(e.error === 'no-speech' || e.error === 'speech-timeout'
          ? "Didn't catch that. Try again, or type it."
          : 'Speech recognition stopped. You can type instead.');
        setPhase('transcript');
      }),
    ];
    startListening();
    return () => {
      subs.forEach(s => s.remove());
      try { mod.abort(); } catch {}
    };
  }, [visible]);

  async function startListening() {
    if (!speech) return;
    finalText.current = '';
    setTranscript(''); setNotice(null); setPhase('listening');
    // Asked here, on the first tap of the mic — never at launch. A cold-start mic
    // prompt reads as spyware.
    const perm = await speech.ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) { closeToManual(); return; }
    speech.ExpoSpeechRecognitionModule.start({
      ...(lang.current ? { lang: lang.current } : {}),
      interimResults: true,   // live partial transcript on screen
      continuous: false,      // auto-stop on a pause
      addsPunctuation: true,
    });
  }

  function stopListening() {
    try { speech?.ExpoSpeechRecognitionModule.stop(); } catch {}
  }

  function closeToManual() {
    reset();
    onClose();
    onManual();
  }

  function reset() {
    finalText.current = '';
    setPhase('listening'); setTranscript(''); setNotice(null);
    setLogs([]); setCreates([]); setUnparsed([]);
  }

  function close() {
    try { speech?.ExpoSpeechRecognitionModule.abort(); } catch {}
    reset();
    onClose();
  }

  // ── Parse ──────────────────────────────────────────────────────────────────
  async function parse() {
    const text = transcript.trim();
    if (!text) { setNotice("Didn't catch that. Try again, or type it."); return; } // never call the model on empty input
    setPhase('parsing'); setNotice(null);
    try {
      const r = await ai.voice(token, text.slice(0, 1500), date);
      setLogs(r.logs.map(l => ({ ...l, include: l.confidence >= LOW_CONFIDENCE, countText: l.count == null ? '' : String(l.count) })));
      setCreates(r.creates.map(c => ({ ...c, include: c.confidence >= LOW_CONFIDENCE })));
      setUnparsed(r.unparsed);
      if (r.logs.length === 0 && r.creates.length === 0) {
        setNotice("Couldn't find any habits in that.");
        setPhase('transcript');
        return;
      }
      setPhase('preview');
    } catch (err: any) {
      if (err?.status === 429) {
        const mins = Math.max(1, Math.ceil((err.response?.retryAfterSeconds ?? 60) / 60));
        setNotice(`Voice limit reached. Try again in ${mins} min.`);
      } else {
        setNotice(err?.message ?? 'Could not read that. Try again.');
      }
      setPhase('transcript');
    }
  }

  // ── Confirm: the only place anything is written ────────────────────────────
  async function apply() {
    setPhase('applying');
    const jobs: Array<{ label: string; run: () => Promise<unknown> }> = [];
    for (const l of logs.filter(l => l.include)) {
      const n = l.countText.trim() === '' ? null : Number(l.countText);
      const count = n != null && Number.isInteger(n) && n >= 0 ? n : null;
      // Same calls the INDEX rows make: build ✓ = complete, control N = complete,
      // control Y = complete with failed=true (no discipline point).
      if (l.kind === 'build')             jobs.push({ label: l.name, run: () => habits.complete(token, l.name, l.taskId, count, undefined, date) });
      else if (l.outcome === 'resisted')  jobs.push({ label: l.name, run: () => habits.complete(token, l.name, l.taskId, undefined, undefined, date) });
      else                                jobs.push({ label: l.name, run: () => habits.complete(token, l.name, l.taskId, count, true, date) });
    }
    for (const c of creates.filter(c => c.include && c.name.trim())) {
      jobs.push({
        label: c.name,
        run: () => tasks.create(token, {
          name: c.name.trim(),
          category: c.kind,
          score: c.score,
          days: c.days.length ? c.days : [0, 1, 2, 3, 4, 5, 6],
          trackCount: c.kind === 'control' ? true : c.trackCount,
          countUnit: c.countUnit,
          whyStarted: c.whyStarted ?? undefined,
          tinyVersion: c.tinyVersion ?? undefined,
        }),
      });
    }
    const results = await Promise.allSettled(jobs.map(j => j.run()));
    const failed = jobs.filter((_, i) => results[i].status === 'rejected').map(j => j.label);
    onApplied();
    if (failed.length) {
      // Keep only what failed on screen so a retry doesn't double-create the rest.
      setLogs(ls => ls.filter(l => l.include && failed.includes(l.name)));
      setCreates(cs => cs.filter(c => c.include && failed.includes(c.name)));
      setNotice(`Couldn't save: ${failed.join(', ')}. Try again.`);
      setPhase('preview');
      return;
    }
    close();
  }

  const selectedCount = logs.filter(l => l.include).length + creates.filter(c => c.include && c.name.trim()).length;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={[v.sheet, { backgroundColor: theme.bg }]}>
        <View style={[v.header, { borderBottomColor: theme.border }]}>
          <Text style={[v.title, { color: theme.text }]}>
            {phase === 'preview' || phase === 'applying' ? 'CHECK THIS' : 'SAY IT'}
          </Text>
          <TouchableOpacity onPress={close} hitSlop={12}>
            <Ionicons name="close" size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        {(phase === 'listening' || phase === 'transcript' || phase === 'parsing') && (
          <ScrollView contentContainerStyle={v.body} keyboardShouldPersistTaps="handled">
            {phase === 'listening' ? (
              <>
                <Pulse theme={theme} onPress={stopListening} />
                <Text style={[v.hint, { color: theme.textSecondary }]}>
                  Listening… tap to stop.{'\n'}"Hit the gym, only 3 cigs today, and I want to start reading."
                </Text>
                {!!transcript && <Text style={[v.live, { color: theme.text }]}>{transcript}</Text>}
              </>
            ) : (
              <>
                <Text style={[v.label, { color: theme.textSecondary }]}>WHAT YOU SAID — FIX ANYTHING IT MISHEARD</Text>
                <TextInput
                  style={[v.transcript, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
                  value={transcript}
                  onChangeText={setTranscript}
                  multiline
                  maxLength={1500}
                  placeholder="Type or say what you did or want to start…"
                  placeholderTextColor={theme.textTertiary}
                  editable={phase !== 'parsing'}
                />
                {!!notice && <Text style={[v.notice, { color: theme.warning }]}>{notice}</Text>}
                <View style={v.row}>
                  <TouchableOpacity style={[v.ghost, { borderColor: theme.border }]} onPress={startListening} disabled={phase === 'parsing'}>
                    <Ionicons name="mic" size={14} color={theme.text} />
                    <Text style={[v.ghostText, { color: theme.text }]}>AGAIN</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[v.fill, { backgroundColor: theme.accent, opacity: transcript.trim() && phase !== 'parsing' ? 1 : 0.4 }]}
                    onPress={parse}
                    disabled={!transcript.trim() || phase === 'parsing'}
                  >
                    {phase === 'parsing'
                      ? <ActivityIndicator color={theme.accentText} />
                      : <Text style={[v.fillText, { color: theme.accentText }]}>READ IT</Text>}
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={closeToManual} style={v.manualLink}>
                  <Text style={[v.manualText, { color: theme.textSecondary }]}>Add a habit manually instead</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        )}

        {(phase === 'preview' || phase === 'applying') && (
          <>
            <ScrollView contentContainerStyle={v.body}>
              {logs.length > 0 && <Text style={[v.label, { color: theme.textSecondary }]}>LOG FOR TODAY</Text>}
              {logs.map((l, i) => (
                <LogCard key={l.taskId} draft={l} theme={theme}
                  onChange={patch => setLogs(ls => ls.map((x, j) => j === i ? { ...x, ...patch } : x))} />
              ))}

              {creates.length > 0 && <Text style={[v.label, { color: theme.textSecondary, marginTop: logs.length ? 18 : 0 }]}>START TRACKING</Text>}
              {creates.map((c, i) => (
                <CreateCard key={i} draft={c} theme={theme}
                  onChange={patch => setCreates(cs => cs.map((x, j) => j === i ? { ...x, ...patch } : x))} />
              ))}

              {unparsed.length > 0 && (
                <View style={[v.ignored, { borderColor: theme.border }]}>
                  <Text style={[v.label, { color: theme.textTertiary, marginBottom: 6 }]}>LEFT OUT</Text>
                  {unparsed.map((u, i) => (
                    <Text key={i} style={[v.ignoredText, { color: theme.textSecondary }]}>• {u}</Text>
                  ))}
                </View>
              )}
              {!!notice && <Text style={[v.notice, { color: theme.danger }]}>{notice}</Text>}
            </ScrollView>

            <View style={[v.footer, { borderTopColor: theme.border }]}>
              <TouchableOpacity style={[v.ghost, { borderColor: theme.border }]} onPress={() => setPhase('transcript')} disabled={phase === 'applying'}>
                <Text style={[v.ghostText, { color: theme.text }]}>BACK</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[v.fill, { backgroundColor: theme.accent, opacity: selectedCount && phase !== 'applying' ? 1 : 0.4 }]}
                onPress={apply}
                disabled={!selectedCount || phase === 'applying'}
              >
                {phase === 'applying'
                  ? <ActivityIndicator color={theme.accentText} />
                  : <Text style={[v.fillText, { color: theme.accentText }]}>CONFIRM {selectedCount}</Text>}
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────────

function Pulse({ theme, onPress }: { theme: AppTheme; onPress: () => void }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1400, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <Pressable onPress={onPress} style={v.pulseWrap} accessibilityLabel="Stop listening">
      <Animated.View style={[v.pulseRing, {
        backgroundColor: theme.accent,
        opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
        transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
      }]} />
      <View style={[v.pulseCore, { backgroundColor: theme.accent }]}>
        <Ionicons name="mic" size={30} color={theme.accentText} />
      </View>
    </Pressable>
  );
}

function Check({ on, theme, onPress }: { on: boolean; theme: AppTheme; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={10}
      style={[v.check, { borderColor: on ? theme.accent : theme.borderStrong, backgroundColor: on ? theme.accent : 'transparent' }]}>
      {on && <Ionicons name="checkmark" size={13} color={theme.accentText} />}
    </TouchableOpacity>
  );
}

function cardStyle(theme: AppTheme, include: boolean, confidence: number) {
  // Low confidence gets a warning edge; it also starts unticked, so it still
  // needs a deliberate tap to be written.
  return [v.card, {
    backgroundColor: theme.card,
    borderColor: confidence < LOW_CONFIDENCE ? theme.warning : theme.border,
    opacity: include ? 1 : 0.55,
  }];
}

function LogCard({ draft, theme, onChange }: { draft: LogDraft; theme: AppTheme; onChange: (p: Partial<LogDraft>) => void }) {
  const isControl = draft.kind === 'control';
  const showCount = draft.outcome === 'slipped' || (draft.kind === 'build' && draft.trackCount);
  return (
    <View style={cardStyle(theme, draft.include, draft.confidence)}>
      <View style={v.cardTop}>
        <Check on={draft.include} theme={theme} onPress={() => onChange({ include: !draft.include })} />
        <View style={{ flex: 1 }}>
          <Text style={[v.cardName, { color: theme.text }]}>{draft.name}</Text>
          {!!draft.quote && <Text style={[v.quote, { color: theme.textTertiary }]}>"{draft.quote}"</Text>}
        </View>
      </View>
      {isControl ? (
        // The direction is the costly thing to get wrong, so it's one tap to flip.
        <View style={v.row}>
          {(['resisted', 'slipped'] as const).map(o => {
            const on = draft.outcome === o;
            const col = o === 'resisted' ? theme.success : theme.danger;
            return (
              <TouchableOpacity key={o} onPress={() => onChange({ outcome: o })}
                style={[v.seg, { borderColor: on ? col : theme.border, backgroundColor: on ? col + '22' : 'transparent' }]}>
                <Text style={[v.segText, { color: on ? col : theme.textSecondary }]}>{o === 'resisted' ? 'STAYED CLEAN' : 'SLIPPED'}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <Text style={[v.meta, { color: theme.success }]}>DONE ✓</Text>
      )}
      {showCount && (
        <View style={v.countRow}>
          <Text style={[v.meta, { color: theme.textSecondary }]}>HOW MANY</Text>
          <TextInput
            style={[v.countInput, { color: theme.text, borderColor: theme.border }]}
            value={draft.countText}
            onChangeText={t => onChange({ countText: t.replace(/[^0-9]/g, '') })}
            keyboardType="number-pad"
            placeholder="—"
            placeholderTextColor={theme.textTertiary}
          />
          {!!draft.countUnit && <Text style={[v.meta, { color: theme.textSecondary }]}>{draft.countUnit}</Text>}
        </View>
      )}
    </View>
  );
}

function CreateCard({ draft, theme, onChange }: { draft: CreateDraft; theme: AppTheme; onChange: (p: Partial<CreateDraft>) => void }) {
  const preset = CONTROL_PRESETS.find(p => p.name.toLowerCase() === (draft.matchedPreset ?? draft.name).toLowerCase());
  return (
    <View style={cardStyle(theme, draft.include, draft.confidence)}>
      <View style={v.cardTop}>
        <Check on={draft.include} theme={theme} onPress={() => onChange({ include: !draft.include })} />
        {preset && <Text style={v.presetIcon}>{preset.icon}</Text>}
        <TextInput
          style={[v.nameInput, { color: theme.text, borderBottomColor: theme.border }]}
          value={draft.name}
          onChangeText={name => onChange({ name })}
          maxLength={60}
        />
      </View>

      <View style={v.row}>
        {(['build', 'control'] as const).map(k => {
          const on = draft.kind === k;
          return (
            <TouchableOpacity key={k} onPress={() => onChange({ kind: k, trackCount: k === 'control' ? true : draft.trackCount })}
              style={[v.seg, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}>
              <Text style={[v.segText, { color: on ? theme.bg : theme.textSecondary }]}>{k.toUpperCase()}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={v.countRow}>
        <Text style={[v.meta, { color: theme.textSecondary }]}>TOUGHNESS</Text>
        <TouchableOpacity onPress={() => onChange({ score: Math.max(1, draft.score - 1) })} hitSlop={8}>
          <Ionicons name="remove-circle-outline" size={20} color={theme.textSecondary} />
        </TouchableOpacity>
        <Text style={[v.score, { color: theme.text }]}>{draft.score}/10</Text>
        <TouchableOpacity onPress={() => onChange({ score: Math.min(10, draft.score + 1) })} hitSlop={8}>
          <Ionicons name="add-circle-outline" size={20} color={theme.textSecondary} />
        </TouchableOpacity>
        {draft.targetCount != null && (
          <Text style={[v.meta, { color: theme.textSecondary, marginLeft: 'auto' }]}>
            {draft.kind === 'control' ? 'UNDER' : 'TARGET'} {draft.targetCount} {draft.countUnit ?? ''}
          </Text>
        )}
      </View>

      <View style={v.days}>
        {DAY_LABELS.map((label, d) => {
          const on = draft.days.includes(d);
          return (
            <TouchableOpacity key={d}
              onPress={() => onChange({ days: on ? draft.days.filter(x => x !== d) : [...draft.days, d].sort() })}
              style={[v.day, { borderColor: on ? theme.text : theme.border, backgroundColor: on ? theme.text : 'transparent' }]}>
              <Text style={[v.dayText, { color: on ? theme.bg : theme.textSecondary }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {!!draft.whyStarted && <Text style={[v.quote, { color: theme.textTertiary }]}>Why: "{draft.whyStarted}"</Text>}
    </View>
  );
}

const v = StyleSheet.create({
  sheet:      { flex: 1 },
  header:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1 },
  title:      { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },
  body:       { padding: 20, paddingBottom: 40 },
  label:      { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 2, marginBottom: 10 },
  hint:       { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 28 },
  live:       { fontFamily: 'Inter_500Medium', fontSize: 18, lineHeight: 26, textAlign: 'center', marginTop: 24 },
  transcript: { fontFamily: 'Inter_500Medium', fontSize: 16, lineHeight: 23, borderWidth: 1, borderRadius: 12, padding: 14, minHeight: 120, textAlignVertical: 'top' },
  notice:     { fontFamily: 'Inter_600SemiBold', fontSize: 13, marginTop: 12 },
  row:        { flexDirection: 'row', gap: 10, marginTop: 14 },
  ghost:      { flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 14, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ghostText:  { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 3 },
  fill:       { flex: 2, paddingVertical: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  fillText:   { fontFamily: 'Inter_900Black', fontSize: 11, letterSpacing: 3 },
  manualLink: { alignSelf: 'center', marginTop: 18, padding: 6 },
  manualText: { fontFamily: 'Inter_500Medium', fontSize: 12, textDecorationLine: 'underline' },
  footer:     { flexDirection: 'row', gap: 10, padding: 16, paddingBottom: 28, borderTopWidth: 1 },

  pulseWrap:  { alignSelf: 'center', width: 150, height: 150, alignItems: 'center', justifyContent: 'center', marginTop: 30 },
  pulseRing:  { position: 'absolute', width: 96, height: 96, borderRadius: 48 },
  pulseCore:  { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },

  card:       { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 10 },
  cardTop:    { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardName:   { fontFamily: 'Inter_700Bold', fontSize: 15 },
  quote:      { fontFamily: 'Inter_400Regular', fontSize: 12, fontStyle: 'italic', marginTop: 3 },
  check:      { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  seg:        { flex: 1, paddingVertical: 9, borderWidth: 1, borderRadius: 8, alignItems: 'center' },
  segText:    { fontFamily: 'Inter_900Black', fontSize: 10, letterSpacing: 2 },
  meta:       { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.5, marginTop: 12 },
  countRow:   { flexDirection: 'row', alignItems: 'center', gap: 10 },
  countInput: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 18, minWidth: 56, textAlign: 'center', borderBottomWidth: 1, marginTop: 8, paddingVertical: 2 },
  score:      { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 14, marginTop: 12 },
  presetIcon: { fontSize: 18 },
  nameInput:  { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 15, borderBottomWidth: 1, paddingVertical: 4 },
  days:       { flexDirection: 'row', gap: 6, marginTop: 12 },
  day:        { flex: 1, paddingVertical: 7, borderWidth: 1, borderRadius: 6, alignItems: 'center' },
  dayText:    { fontFamily: 'Inter_900Black', fontSize: 10 },
  ignored:    { borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 12, marginTop: 14 },
  ignoredText:{ fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 18 },
});
