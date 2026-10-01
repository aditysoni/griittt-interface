import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ai, API_BASE, VoiceChatMsg, VoiceTurnResult } from '../../lib/api';
import type { AppTheme } from '../ThemeContext';
import { CoachAudio, playCoachAudio, recognition, tts, VOICE_LANG } from './speech';
import { CreateDraft, LogDraft, toCreateDraft, toLogDraft, VoiceReview } from './Review';

// The voice check-in: the app asks, you answer out loud, your day fills in.
//
//   speaking → listening → thinking → speaking → … → review → confirm
//
// Half-duplex on purpose: the mic only opens after the coach finishes talking, so
// it can never transcribe its own voice. Tap the orb to skip the coach or to say
// you've finished speaking. Everything can also be typed.
//
// The server decides what to ask (POST /api/ai/voice/turn); this screen owns the
// audio and the running draft. Nothing is written until CONFIRM on the review
// screen — see Review.tsx.

type Phase = 'starting' | 'speaking' | 'listening' | 'thinking' | 'idle' | 'review';

/** How long a pause ends your answer. Android's default cuts people off mid-thought. */
const SILENCE_MS = 1800;
const REPROMPT = "I didn't catch that. Go ahead.";

/**
 * How to fetch the coach's natural voice. Android streams it (ExoPlayer plays an
 * MP3 as it arrives, ~1s to first sound); iOS takes the whole file, since AVPlayer
 * is less dependable with a stream of unknown length. See components/voice/speech.ts.
 */
const AUDIO_MODE: 'stream' | 'inline' = Platform.OS === 'android' ? 'stream' : 'inline';

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function VoiceChat({ visible, token, date, theme, onClose, onApplied }: {
  visible: boolean;
  token: string;
  /** The day being logged (always today — the mic is hidden on past days). */
  date: string;
  theme: AppTheme;
  onClose: () => void;
  /** Called after writes land, so the screen can reload. */
  onApplied: () => void;
}) {
  const [phase, setPhaseState] = useState<Phase>('starting');
  const [messages, setMessages] = useState<VoiceChatMsg[]>([]);
  const [partial, setPartial] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [ended, setEnded] = useState(false);
  const [logs, setLogs] = useState<LogDraft[]>([]);
  const [creates, setCreates] = useState<CreateDraft[]>([]);
  const [unparsed, setUnparsed] = useState<string[]>([]);

  // Everything async callbacks read lives in refs — a speech engine's onDone fires
  // long after the render that scheduled it, and state captured then is stale.
  const session = useRef(0);             // bumped on open/close; stale callbacks bail
  const phaseRef = useRef<Phase>('starting');
  const messagesRef = useRef<VoiceChatMsg[]>([]);
  const covered = useRef(new Set<string>());
  const logKeys = useRef(new Set<string>());
  const createKeys = useRef(new Map<string, string>()); // normalized → display name
  const finalText = useRef('');
  const partialRef = useRef('');
  const heard = useRef(false);           // guards end+error both handling one listen
  const silences = useRef(0);
  const micOk = useRef(false);
  const speakerOnRef = useRef(true);
  const speechDone = useRef<(() => void) | null>(null);
  // Stopping the voice fires its onStopped callback, which would carry on to the
  // next step and open the mic. Skipping wants that; FINISH, close and a typed
  // answer don't. Bumping this cancels a speech's continuation outright.
  const speechGen = useRef(0);
  /** Stops the natural-voice player, when one is playing. */
  const stopNatural = useRef<(() => void) | null>(null);
  /** Set once a turn returns natural-voice audio — only then is it worth trying for app-spoken lines. */
  const naturalWorks = useRef(false);
  const lang = useRef<string | undefined>(VOICE_LANG);
  const scroll = useRef<ScrollView>(null);

  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseState(p); };
  const pending = logs.length + creates.length;

  function pushMessage(m: VoiceChatMsg) {
    messagesRef.current = [...messagesRef.current, m];
    setMessages(messagesRef.current);
  }

  // ── Speaking ───────────────────────────────────────────────────────────────

  /**
   * Say a line, then run `then`. With `media`, the natural voice plays; if it
   * fails or doesn't start in time, the SAME line is spoken by the device voice —
   * a bad network costs a nicer voice for one line, never the conversation.
   */
  function speak(text: string, s: number, then: () => void, media?: CoachAudio | null) {
    setPhase('speaking');
    const gen = ++speechGen.current;
    let finished = false;
    const live = () => s === session.current && gen === speechGen.current;
    const fin = () => {
      if (finished || !live()) return;
      finished = true;
      speechDone.current = null;
      then();
    };
    speechDone.current = fin;
    if (!speakerOnRef.current) { fin(); return; }

    const deviceVoice = () => {
      if (!live()) return;
      if (!tts) { fin(); return; }
      try {
        tts.speak(text, { language: VOICE_LANG, rate: 1.0, onDone: fin, onStopped: fin, onError: fin });
      } catch { fin(); }
    };

    if (media) {
      stopNatural.current = playCoachAudio(media, {
        onDone: () => { stopNatural.current = null; fin(); },
        onFail: () => { stopNatural.current = null; deviceVoice(); },
      });
    } else {
      deviceVoice();
    }
  }

  function stopVoices() {
    stopNatural.current?.();
    stopNatural.current = null;
    try { tts?.stop(); } catch {}
  }

  /** Cut the coach off and move on. onStopped isn't reliable on every Android build, so finish directly. */
  function skipSpeech() {
    stopVoices();
    speechDone.current?.();
  }

  const authHeaders = () => ({ Authorization: `Bearer ${token}` });

  /** The natural-voice audio a turn came back with, if any. */
  function mediaFor(r: VoiceTurnResult): CoachAudio | null {
    if (r.audioUrl) return { url: `${API_BASE}${r.audioUrl}`, headers: authHeaders() };
    if (r.audio) return { base64: r.audio };
    return null;
  }

  // ── Listening ──────────────────────────────────────────────────────────────

  function listen(s: number) {
    if (s !== session.current) return;
    if (!micOk.current || !recognition) { setPhase('idle'); return; }
    finalText.current = ''; partialRef.current = ''; setPartial('');
    heard.current = false;
    setPhase('listening');
    Haptics.selectionAsync().catch(() => {}); // your turn
    try {
      recognition.ExpoSpeechRecognitionModule.start({
        ...(lang.current ? { lang: lang.current } : {}),
        interimResults: true,
        continuous: false,     // a pause ends the answer
        addsPunctuation: true,
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: SILENCE_MS,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: SILENCE_MS,
        },
      });
    } catch {
      setNotice('Speech recognition is unavailable. You can type instead.');
      setTyping(true);
      setPhase('idle');
    }
  }

  function stopListening() {
    try { recognition?.ExpoSpeechRecognitionModule.stop(); } catch {}
  }

  function onSilence(s: number) {
    silences.current += 1;
    // Once, the coach nudges and listens again (no model call). After that it waits
    // for a tap — an open mic looping forever is a battery drain and a privacy smell.
    if (silences.current === 1) {
      // Natural voice only once it's proven to work this session; otherwise a server
      // with TTS off would cost the full start-timeout before the device voice kicks in.
      const media = naturalWorks.current
        ? { url: `${API_BASE}/ai/voice/audio/fixed/reprompt`, headers: authHeaders() }
        : null;
      speak(REPROMPT, s, () => listen(s), media);
    }
    else setPhase('idle');
  }

  useEffect(() => {
    if (!visible || !recognition) return;
    const mod = recognition.ExpoSpeechRecognitionModule;
    const subs = [
      mod.addListener('result', e => {
        if (phaseRef.current !== 'listening') return;
        const text = e.results[0]?.transcript ?? '';
        if (e.isFinal) {
          finalText.current = [finalText.current, text].filter(Boolean).join(' ');
          partialRef.current = finalText.current;
        } else {
          partialRef.current = [finalText.current, text].filter(Boolean).join(' ');
        }
        setPartial(partialRef.current);
      }),
      mod.addListener('end', () => {
        if (phaseRef.current !== 'listening' || heard.current) return;
        heard.current = true;
        const text = (finalText.current || partialRef.current).trim();
        const s = session.current;
        if (text) { silences.current = 0; sendUser(text); }
        else onSilence(s);
      }),
      mod.addListener('error', e => {
        if (e.error === 'aborted' || phaseRef.current !== 'listening' || heard.current) return;
        const s = session.current;
        if (e.error === 'language-not-supported' && lang.current) {
          lang.current = undefined; // retry in the device's own language
          listen(s);
          return;
        }
        heard.current = true;
        if (e.error === 'not-allowed') {
          micOk.current = false;
          setNotice('Microphone is off for Grittt. Type your answers instead.');
          setTyping(true);
          setPhase('idle');
          return;
        }
        if (e.error === 'no-speech' || e.error === 'speech-timeout') { onSilence(s); return; }
        setNotice('Speech recognition stopped. Tap the mic, or type instead.');
        setPhase('idle');
      }),
    ];
    return () => subs.forEach(sub => sub.remove());
  }, [visible]);

  // ── Talking to the server ──────────────────────────────────────────────────

  function merge(r: VoiceTurnResult) {
    r.covered.forEach(id => covered.current.add(id));
    if (r.logs.length) {
      r.logs.forEach(l => logKeys.current.add(l.taskId));
      // Last word per habit wins — "two… actually three" should log three.
      setLogs(prev => {
        const m = new Map(prev.map(x => [x.taskId, x]));
        r.logs.forEach(l => m.set(l.taskId, toLogDraft(l)));
        return [...m.values()];
      });
    }
    if (r.creates.length) {
      r.creates.forEach(c => createKeys.current.set(norm(c.name), c.name));
      setCreates(prev => {
        const m = new Map(prev.map(x => [norm(x.name), x]));
        r.creates.forEach(c => m.set(norm(c.name), toCreateDraft(c)));
        return [...m.values()];
      });
    }
    if (r.unparsed.length) setUnparsed(prev => [...new Set([...prev, ...r.unparsed])]);
  }

  async function requestTurn(s: number) {
    setPhase('thinking'); setNotice(null); setCanRetry(false);
    try {
      const r = await ai.voiceTurn(token, {
        date,
        messages: messagesRef.current,
        collected: {
          taskIds: [...covered.current],
          createNames: [...createKeys.current.values()],
          pending: logKeys.current.size + createKeys.current.size,
        },
        audio: AUDIO_MODE,
      });
      if (s !== session.current) return;
      merge(r);
      pushMessage({ role: 'assistant', text: r.say });
      const media = mediaFor(r);
      if (media) naturalWorks.current = true;
      speak(r.say, s, () => (r.done ? toReview(true) : listen(s)), media);
    } catch (err: any) {
      if (s !== session.current) return;
      if (err?.status === 429) {
        const mins = Math.max(1, Math.ceil((err.response?.retryAfterSeconds ?? 60) / 60));
        setNotice(`Voice limit reached. Try again in ${mins} min, or review what you have.`);
      } else {
        setNotice("Couldn't reach the coach.");
        setCanRetry(true);
      }
      setPhase('idle');
    }
  }

  function sendUser(text: string) {
    const clean = text.trim().slice(0, 600); // the server caps messages at 600 chars
    if (!clean) return;
    pushMessage({ role: 'user', text: clean });
    setPartial(''); partialRef.current = '';
    requestTurn(session.current);
  }

  function sendTyped() {
    const text = typed.trim();
    if (!text || phaseRef.current === 'thinking') return;
    if (phaseRef.current === 'listening') { heard.current = true; try { recognition?.ExpoSpeechRecognitionModule.abort(); } catch {} }
    if (phaseRef.current === 'speaking') cancelSpeech();
    setTyped('');
    sendUser(text);
  }

  // ── Open, close, review ────────────────────────────────────────────────────

  /** Stop talking and do NOT continue to the next step. */
  function cancelSpeech() {
    speechGen.current++;
    speechDone.current = null;
    stopVoices();
  }

  function stopAudio() {
    cancelSpeech();
    try { recognition?.ExpoSpeechRecognitionModule.abort(); } catch {}
  }

  function reset() {
    messagesRef.current = []; setMessages([]);
    covered.current = new Set(); logKeys.current = new Set(); createKeys.current = new Map();
    finalText.current = ''; partialRef.current = ''; setPartial('');
    silences.current = 0; heard.current = false; lang.current = VOICE_LANG;
    naturalWorks.current = false;
    setLogs([]); setCreates([]); setUnparsed([]);
    setNotice(null); setCanRetry(false); setTyped(''); setTyping(false); setEnded(false);
  }

  useEffect(() => {
    if (!visible) return;
    const s = ++session.current;
    reset();
    setPhase('starting');
    (async () => {
      // Asked here, when the user opens the check-in — never at launch. A cold-start
      // mic prompt reads as spyware.
      try {
        const perm = recognition ? await recognition.ExpoSpeechRecognitionModule.requestPermissionsAsync() : null;
        micOk.current = !!perm?.granted;
      } catch { micOk.current = false; }
      if (s !== session.current) return;
      if (!micOk.current) {
        setNotice('Microphone is off for Grittt. Type your answers instead.');
        setTyping(true);
      }
      requestTurn(s); // empty conversation → the opening line
    })();
    return () => { session.current++; stopAudio(); };
  }, [visible]);

  function toReview(conversationOver: boolean) {
    stopAudio();
    setEnded(conversationOver);
    setPhase('review');
  }

  function close() {
    session.current++;
    stopAudio();
    reset();
    onClose();
  }

  function onOrb() {
    const p = phaseRef.current;
    if (p === 'speaking') skipSpeech();
    else if (p === 'listening') stopListening();
    else if (p === 'idle') {
      if (canRetry) { requestTurn(session.current); return; }
      silences.current = 0;
      listen(session.current);
    }
  }

  function toggleSpeaker() {
    const next = !speakerOnRef.current;
    speakerOnRef.current = next;
    setSpeakerOn(next);
    if (!next && phaseRef.current === 'speaking') skipSpeech();
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  const orbLabel =
    phase === 'speaking'  ? 'Tap to skip' :
    phase === 'listening' ? 'Listening… tap when you’re done' :
    phase === 'thinking' || phase === 'starting' ? ' ' :
    canRetry ? 'Tap to try again' :
    micOk.current ? 'Tap to talk' : 'Type your answer below';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={[c.sheet, { backgroundColor: theme.bg }]}>
        <View style={[c.header, { borderBottomColor: theme.border }]}>
          <Text style={[c.title, { color: theme.text }]}>{phase === 'review' ? 'CHECK THIS' : 'CHECK-IN'}</Text>
          <View style={c.headerRight}>
            {phase !== 'review' && (
              <TouchableOpacity onPress={toggleSpeaker} hitSlop={12} accessibilityLabel={speakerOn ? 'Mute the coach' : 'Unmute the coach'}>
                <Ionicons name={speakerOn ? 'volume-high-outline' : 'volume-mute-outline'} size={20} color={theme.textSecondary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={close} hitSlop={12} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color={theme.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {phase === 'review' ? (
          <VoiceReview
            logs={logs} creates={creates} unparsed={unparsed}
            setLogs={setLogs} setCreates={setCreates}
            token={token} date={date} theme={theme}
            onBack={ended ? undefined : () => { setNotice(null); setPhase('idle'); }}
            onApplied={onApplied}
            onClose={close}
          />
        ) : (
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView
              ref={scroll}
              contentContainerStyle={c.thread}
              onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
              keyboardShouldPersistTaps="handled"
            >
              {messages.map((m, i) => <Bubble key={i} msg={m} theme={theme} />)}
              {phase === 'listening' && !!partial && <Bubble msg={{ role: 'user', text: partial }} theme={theme} live />}
              {(phase === 'thinking' || phase === 'starting') && (
                <View style={[c.bubble, c.coach, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <ActivityIndicator size="small" color={theme.textSecondary} />
                </View>
              )}
            </ScrollView>

            <View style={[c.dock, { borderTopColor: theme.border }]}>
              {!!notice && <Text style={[c.notice, { color: theme.warning }]}>{notice}</Text>}

              <Orb phase={phase} theme={theme} onPress={onOrb} disabled={phase === 'thinking' || phase === 'starting' || (phase === 'idle' && !micOk.current && !canRetry)} />
              <Text style={[c.orbLabel, { color: theme.textSecondary }]}>{orbLabel}</Text>

              {typing && (
                <View style={[c.typeRow, { borderColor: theme.border, backgroundColor: theme.surface }]}>
                  <TextInput
                    style={[c.typeInput, { color: theme.text }]}
                    value={typed}
                    onChangeText={setTyped}
                    placeholder="Type your answer…"
                    placeholderTextColor={theme.textTertiary}
                    onSubmitEditing={sendTyped}
                    returnKeyType="send"
                    maxLength={600}
                  />
                  <TouchableOpacity onPress={sendTyped} disabled={!typed.trim() || phase === 'thinking'} hitSlop={8}>
                    <Ionicons name="arrow-up-circle" size={28} color={typed.trim() && phase !== 'thinking' ? theme.accent : theme.textTertiary} />
                  </TouchableOpacity>
                </View>
              )}

              <View style={c.actions}>
                <TouchableOpacity style={[c.ghost, { borderColor: theme.border }]} onPress={() => setTyping(t => !t)}>
                  <Ionicons name={typing ? 'mic-outline' : 'create-outline'} size={14} color={theme.text} />
                  <Text style={[c.ghostText, { color: theme.text }]}>{typing ? 'HIDE KEYBOARD' : 'TYPE'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[c.fill, { backgroundColor: pending ? theme.accent : theme.surfaceStrong }]}
                  onPress={() => toReview(false)}
                  disabled={phase === 'thinking' || phase === 'starting'}
                >
                  <Text style={[c.fillText, { color: pending ? theme.accentText : theme.textSecondary }]}>
                    {pending ? `REVIEW ${pending}` : 'FINISH'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </Modal>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────────

function Bubble({ msg, theme, live }: { msg: VoiceChatMsg; theme: AppTheme; live?: boolean }) {
  const coach = msg.role === 'assistant';
  return (
    <View style={[
      c.bubble,
      coach ? c.coach : c.user,
      coach
        ? { backgroundColor: theme.card, borderColor: theme.border }
        : { backgroundColor: theme.accentSoft, borderColor: theme.accent + '44' },
      live && { opacity: 0.6 },
    ]}>
      <Text style={[c.bubbleText, { color: theme.text }]}>{msg.text}</Text>
    </View>
  );
}

function Orb({ phase, theme, onPress, disabled }: { phase: Phase; theme: AppTheme; onPress: () => void; disabled: boolean }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const active = phase === 'speaking' || phase === 'listening';
  useEffect(() => {
    if (!active) { pulse.stopAnimation(); pulse.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.ease), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [active]);

  const listening = phase === 'listening';
  const core = listening ? theme.accent : phase === 'speaking' ? theme.text : theme.surfaceStrong;
  const glyph = listening ? theme.accentText : phase === 'speaking' ? theme.bg : theme.text;
  const icon = phase === 'speaking' ? 'volume-high' : listening ? 'mic' : 'mic-outline';

  return (
    <Pressable onPress={onPress} disabled={disabled} style={c.orbWrap} accessibilityRole="button"
      accessibilityLabel={phase === 'speaking' ? 'Skip' : listening ? 'Done speaking' : 'Talk'}>
      {active && (
        <Animated.View style={[c.orbRing, {
          backgroundColor: listening ? theme.accent : theme.text,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
        }]} />
      )}
      <View style={[c.orbCore, { backgroundColor: core, opacity: disabled ? 0.5 : 1 }]}>
        {phase === 'thinking' || phase === 'starting'
          ? <ActivityIndicator color={theme.text} />
          : <Ionicons name={icon} size={28} color={glyph} />}
      </View>
    </Pressable>
  );
}

const c = StyleSheet.create({
  sheet:       { flex: 1 },
  header:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  title:       { fontFamily: 'Inter_900Black', fontSize: 13, letterSpacing: 3 },

  thread:      { padding: 16, paddingBottom: 24, gap: 10 },
  bubble:      { maxWidth: '84%', borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  coach:       { alignSelf: 'flex-start', borderTopLeftRadius: 4 },
  user:        { alignSelf: 'flex-end', borderTopRightRadius: 4 },
  bubbleText:  { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 21 },

  dock:        { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 28, alignItems: 'center' },
  notice:      { fontFamily: 'Inter_600SemiBold', fontSize: 12, marginBottom: 10, textAlign: 'center' },
  orbWrap:     { width: 110, height: 110, alignItems: 'center', justifyContent: 'center' },
  orbRing:     { position: 'absolute', width: 76, height: 76, borderRadius: 38 },
  orbCore:     { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  orbLabel:    { fontFamily: 'Inter_500Medium', fontSize: 12, marginTop: 2, marginBottom: 12, minHeight: 16 },

  typeRow:     { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingLeft: 12, paddingRight: 6, marginBottom: 12 },
  typeInput:   { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 15, paddingVertical: 12 },

  actions:     { alignSelf: 'stretch', flexDirection: 'row', gap: 10 },
  ghost:       { flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 14, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ghostText:   { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 2.5 },
  fill:        { flex: 1.4, paddingVertical: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  fillText:    { fontFamily: 'Inter_900Black', fontSize: 11, letterSpacing: 3 },
});
