import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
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
import type { ScrollViewInstance } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ai, API_BASE, VoiceChatMsg, VoiceTurnResult } from '../../lib/api';
import type { AppTheme } from '../ThemeContext';
import { track } from '../../lib/analytics';
import { COACH_WARM, CoachEmblem } from './CoachEmblem';
import { CoachAudio, CoachClip, isVoiceAvailable, loadCoachAudio, recognition, tts, VOICE_LANG } from './speech';
import { CreateDraft, LogDraft, toCreateDraft, toLogDraft, VoiceReview } from './Review';
import { FoodDraft, foodKey, mergeWorkout, toFoodDraft, WorkoutDraft, workoutKey } from './FoodWorkoutCards';
import { KeyboardAvoider } from '../KeyboardAvoider';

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
 * How to fetch the coach's natural voice. Android takes 'segments': the reaction and
 * the next line as separate streamed clips, the reaction's audio already being
 * generated while the model finishes writing. iOS takes the whole file inline, since
 * AVPlayer is less dependable with a stream of unknown length. See speech.ts.
 */
const AUDIO_MODE: 'segments' | 'inline' = Platform.OS === 'android' ? 'segments' : 'inline';

/** One piece of a coach line: its text, and natural-voice audio for it if there is any. */
type Part = { text: string; media?: CoachAudio | null };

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
  /** Off by default: the check-in is a call, not a chat. Captions are opt-in. */
  const [showTranscript, setShowTranscript] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [ended, setEnded] = useState(false);
  /** The coach's reply has arrived but its voice hasn't started — show typing dots. */
  const [awaitingVoice, setAwaitingVoice] = useState(false);
  const [logs, setLogs] = useState<LogDraft[]>([]);
  const [creates, setCreates] = useState<CreateDraft[]>([]);
  const [unparsed, setUnparsed] = useState<string[]>([]);
  // Food and workouts heard along the way; refs mirror the counts for the next request.
  const [foods, setFoods] = useState<FoodDraft[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutDraft[]>([]);
  const foodCount = useRef(0);
  const workoutCount = useRef(0);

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
  /** Finishes the current line and moves on. `force` bypasses the cancelled-line check — see skipSpeech. */
  const speechDone = useRef<((force?: boolean) => void) | null>(null);
  // Stopping the voice fires its onStopped callback, which would carry on to the
  // next step and open the mic. Skipping wants that; FINISH, close and a typed
  // answer don't. Bumping this cancels a speech's continuation outright.
  const speechGen = useRef(0);
  /** Stops the natural-voice player, when one is playing. */
  const stopNatural = useRef<(() => void) | null>(null);
  /** Set once a turn returns natural-voice audio — only then is it worth trying for app-spoken lines. */
  const naturalWorks = useRef(false);
  /**
   * Shows the coach's pending line in the thread. Normally fired when its voice
   * starts; also forced on cancel, because the server needs every line it said in
   * the transcript — a typed reply arriving before the line was shown would
   * otherwise send the conversation without the question it answers.
   */
  const pendingReveal = useRef<(() => void) | null>(null);
  const lang = useRef<string | undefined>(VOICE_LANG);
  const scroll = useRef<ScrollViewInstance>(null);

  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseState(p); };
  const pending = logs.length + creates.length + foods.length + workouts.length;

  function pushMessage(m: VoiceChatMsg) {
    messagesRef.current = [...messagesRef.current, m];
    setMessages(messagesRef.current);
  }

  // ── Speaking ───────────────────────────────────────────────────────────────

  /**
   * Say a coach line — one or more parts, in order — then run `then`.
   *
   * Each part with media plays in the natural voice; while it plays, the next part
   * is already loading, so the reaction runs straight into the question. A part
   * whose audio fails or doesn't start in time is spoken by the device voice and
   * the line carries on: a bad network costs a nicer voice, never the conversation.
   *
   * `onStart` fires once, when sound actually begins (or immediately when muted, or
   * when the line is skipped/finished first). The caller shows the coach's text then,
   * so the words never appear on screen ahead of the voice.
   */
  function speak(parts: Part[], s: number, then: () => void, onStart?: () => void) {
    setPhase('speaking');
    const gen = ++speechGen.current;
    let finished = false;
    let started = false;
    const live = () => s === session.current && gen === speechGen.current;
    const begin = () => { if (started) return; started = true; onStart?.(); };
    const fin = (force = false) => {
      if (finished || (!force && !live())) return;
      finished = true;
      speechDone.current = null;
      begin();
      then();
    };
    speechDone.current = fin;
    if (!speakerOnRef.current || parts.length === 0) { fin(); return; }

    let current: CoachClip | null = null;
    let next: { i: number; clip: CoachClip } | null = null;
    stopNatural.current = () => { current?.stop(); next?.clip.stop(); current = null; next = null; };

    const deviceSay = (i: number) => {
      if (finished || !live()) return;
      if (!tts) { begin(); playPart(i + 1); return; }
      try {
        tts.speak(parts[i].text, {
          language: VOICE_LANG, rate: 1.0,
          onStart: begin,
          onDone: () => playPart(i + 1),
          onStopped: () => playPart(i + 1), // a skip/cancel already settled things; playPart bails
          onError: () => playPart(i + 1),
        });
      } catch { playPart(i + 1); }
    };

    const load = (i: number): CoachClip | null => {
      const media = parts[i]?.media;
      if (!media) return null;
      return loadCoachAudio(media, {
        onStart: () => {
          begin();
          // Start buffering the next part now, while this one is talking.
          if (!next && parts[i + 1]?.media) { const clip = load(i + 1); if (clip) next = { i: i + 1, clip }; }
        },
        onDone: () => { current = null; playPart(i + 1); },
        onFail: () => { current = null; deviceSay(i); },
      });
    };

    function playPart(i: number) {
      if (finished || !live()) return;
      if (i >= parts.length) { fin(); return; }
      if (!parts[i].media) { deviceSay(i); return; }
      const pre = next && next.i === i ? next.clip : null;
      if (pre) next = null;
      current = pre ?? load(i);
      if (current) current.play(); else deviceSay(i);
    }

    playPart(0);
  }

  /** A single line — the app's own fixed lines use this. */
  function speakLine(text: string, s: number, then: () => void, media?: CoachAudio | null) {
    speak([{ text, media }], s, then);
  }

  function stopVoices() {
    stopNatural.current?.();
    stopNatural.current = null;
    try { tts?.stop(); } catch {}
  }

  /**
   * Cut the coach off and move on. Order matters: stopping a voice can fire its
   * onStopped synchronously, which would start the NEXT part (and then open the mic
   * while the coach is still talking). So this line's own callbacks are cancelled
   * first, and only then does it deliberately finish. onStopped isn't reliable on
   * every Android build anyway, so finishing directly is needed regardless.
   */
  function skipSpeech() {
    const finish = speechDone.current;
    speechDone.current = null;
    speechGen.current++;
    stopVoices();
    finish?.(true);
  }

  const authHeaders = () => ({ Authorization: `Bearer ${token}` });

  /** A turn's line as playable parts, with whatever natural-voice audio came back. */
  function partsFor(r: VoiceTurnResult): Part[] {
    if (r.audioSegments?.length) {
      return r.audioSegments.map(p => ({ text: p.text, media: { url: `${API_BASE}${p.url}`, headers: authHeaders() } }));
    }
    if (r.audioUrl) return [{ text: r.say, media: { url: `${API_BASE}${r.audioUrl}`, headers: authHeaders() } }];
    if (r.audio) return [{ text: r.say, media: { base64: r.audio } }];
    return [{ text: r.say }];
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
      speakLine(REPROMPT, s, () => listen(s), media);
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
    if (r.foods?.length) {
      setFoods(prev => {
        const m = new Map(prev.map(x => [foodKey(x), x]));
        r.foods!.forEach(f => m.set(foodKey(f), toFoodDraft(f)));
        foodCount.current = m.size;
        return [...m.values()];
      });
    }
    if (r.workouts?.length) {
      setWorkouts(prev => {
        const m = new Map(prev.map(x => [workoutKey(x), x]));
        r.workouts!.forEach(w => m.set(workoutKey(w), mergeWorkout(m.get(workoutKey(w)), w)));
        workoutCount.current = m.size;
        return [...m.values()];
      });
    }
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
          pending: logKeys.current.size + createKeys.current.size + foodCount.current + workoutCount.current,
          foods: foodCount.current,
          workouts: workoutCount.current,
        },
        supports: ['food_exercise'],
        audio: AUDIO_MODE,
      });
      if (s !== session.current) return;
      merge(r);
      const parts = partsFor(r);
      if (parts.some(p => p.media)) naturalWorks.current = true;
      // The coach's words appear when its voice starts, not before — the text landing
      // first and the voice a beat later reads as lag. Typing dots cover the gap.
      let revealed = false;
      const reveal = () => {
        if (revealed) return;
        revealed = true;
        pendingReveal.current = null;
        setAwaitingVoice(false);
        pushMessage({ role: 'assistant', text: r.say });
      };
      pendingReveal.current = reveal;
      setAwaitingVoice(true);
      speak(parts, s, () => (r.done ? toReview(true) : listen(s)), reveal);
    } catch (err: any) {
      if (s !== session.current) return;
      if (err?.status === 429 && err.response?.cap) {
        // Today's voice allowance is used (server's daily limit).
        track('voice_limit_hit', { kind: 'daily' });
        setNotice(err.message);
      } else if (err?.status === 503 && err.response?.off) {
        setNotice(err.message); // voice switched off on the server
      } else if (err?.status === 429) {
        track('voice_limit_hit', { kind: 'hourly' });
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
    pendingReveal.current?.(); // the line stays in the transcript even if never voiced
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
    setFoods([]); setWorkouts([]); foodCount.current = 0; workoutCount.current = 0;
    setNotice(null); setCanRetry(false); setTyped(''); setTyping(false); setEnded(false);
  }

  useEffect(() => {
    if (!visible) return;
    const s = ++session.current;
    reset();
    setPhase('starting');
    track('voice_checkin_started');
    (async () => {
      // Asked here, when the user opens the check-in — never at launch. A cold-start
      // mic prompt reads as spyware.
      try {
        const perm = recognition ? await recognition.ExpoSpeechRecognitionModule.requestPermissionsAsync() : null;
        micOk.current = !!perm?.granted;
      } catch { micOk.current = false; }
      if (s !== session.current) return;
      if (!micOk.current) {
        setNotice(isVoiceAvailable()
          ? 'Microphone is off for Grittt. Type your answers instead.'
          : 'Speaking needs the installed app. Type your answers here.');
        setTyping(true);
      }
      requestTurn(s); // empty conversation → the opening line
    })();
    return () => { session.current++; stopAudio(); };
  }, [visible]);

  function toReview(conversationOver: boolean) {
    track('voice_checkin_reviewed', { finished: conversationOver, items: pending, seconds: callSeconds });
    stopAudio();
    setEnded(conversationOver);
    setPhase('review');
  }

  function close() {
    // Closing before reaching review = an abandoned check-in, worth knowing about.
    if (phaseRef.current !== 'review') track('voice_checkin_abandoned', { seconds: callSeconds, items: pending });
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

  // A call timer, like a phone call. Counts while the sheet is open and not reviewing.
  useEffect(() => {
    if (!visible) { setCallSeconds(0); return; }
    if (phase === 'review') return;
    const t = setInterval(() => setCallSeconds(n => n + 1), 1000);
    return () => clearInterval(t);
  }, [visible, phase === 'review']);

  // ── Render ─────────────────────────────────────────────────────────────────

  const orbLabel =
    phase === 'speaking'  ? 'Tap to skip' :
    phase === 'listening' ? 'Listening… tap when you’re done' :
    phase === 'thinking' || phase === 'starting' ? ' ' :
    canRetry ? 'Tap to try again' :
    micOk.current ? 'Tap to talk' : 'Type your answer below';

  /** The big line under the coach, like a call screen's status. */
  const status =
    phase === 'starting' ? 'Connecting…' :
    phase === 'speaking' || awaitingVoice ? 'Coach is talking' :
    phase === 'listening' ? 'Your turn' :
    phase === 'thinking' ? 'Thinking…' :
    canRetry ? 'Connection hiccup' : 'Paused';
  const clock = `${Math.floor(callSeconds / 60)}:${String(callSeconds % 60).padStart(2, '0')}`;
  // Muted with no captions would be a silent call — show the words instead.
  const transcriptOn = showTranscript || !speakerOn;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={[c.sheet, { backgroundColor: theme.bg }]}>
        <View style={[c.header, { borderBottomColor: theme.border }]}>
          <Text style={[c.title, { color: theme.text }]}>{phase === 'review' ? 'CHECK THIS' : 'CHECK-IN'}</Text>
          <View style={c.headerRight}>
            {phase !== 'review' && (
              <TouchableOpacity onPress={() => setShowTranscript(v => !v)} hitSlop={12}
                accessibilityLabel={transcriptOn ? 'Hide transcript' : 'Show transcript'}>
                <Ionicons name={transcriptOn ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'} size={20}
                  color={transcriptOn ? theme.text : theme.textSecondary} />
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
            foods={foods} workouts={workouts} setFoods={setFoods} setWorkouts={setWorkouts}
            token={token} date={date} theme={theme}
            onBack={ended ? undefined : () => { setNotice(null); setPhase('idle'); }}
            onApplied={onApplied}
            onClose={close}
          />
        ) : (
          <KeyboardAvoider style={{ flex: 1 }}>
            {transcriptOn ? (
              <ScrollView
                ref={scroll}
                contentContainerStyle={c.thread}
                onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
                keyboardShouldPersistTaps="handled"
              >
                {messages.map((m, i) => <Bubble key={i} msg={m} theme={theme} />)}
                {phase === 'listening' && !!partial && <Bubble msg={{ role: 'user', text: partial }} theme={theme} live />}
                {(phase === 'thinking' || phase === 'starting' || awaitingVoice) && (
                  <View style={[c.bubble, c.coach, { backgroundColor: theme.card, borderColor: theme.border }]}>
                    <ActivityIndicator size="small" color={theme.textSecondary} />
                  </View>
                )}
              </ScrollView>
            ) : (
              <View style={c.stage}>
                <Text style={[c.callName, { color: theme.text }]}>Grittt Coach</Text>
                <Text style={[c.callClock, { color: theme.textSecondary }]}>{clock}</Text>
                <Orb phase={phase} theme={theme} onPress={onOrb} big
                  disabled={phase === 'thinking' || phase === 'starting' || (phase === 'idle' && !micOk.current && !canRetry)} />
                <Text style={[c.callStatus, { color: theme.text }]}>{status}</Text>
                <Text style={[c.orbLabel, { color: theme.textSecondary }]}>{orbLabel}</Text>
                {pending > 0 && (
                  <View style={[c.chip, { backgroundColor: theme.accentSoft }]}>
                    <Ionicons name="checkmark-circle" size={14} color={theme.text} />
                    <Text style={[c.chipText, { color: theme.text }]}>{pending} captured</Text>
                  </View>
                )}
              </View>
            )}

            <View style={[c.dock, transcriptOn && { borderTopColor: theme.border, borderTopWidth: 1 }]}>
              {!!notice && <Text style={[c.notice, { color: theme.warning }]}>{notice}</Text>}

              {transcriptOn && (
                <>
                  <Orb phase={phase} theme={theme} onPress={onOrb}
                    disabled={phase === 'thinking' || phase === 'starting' || (phase === 'idle' && !micOk.current && !canRetry)} />
                  <Text style={[c.orbLabel, { color: theme.textSecondary }]}>{orbLabel}</Text>
                </>
              )}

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
                    autoFocus
                  />
                  <TouchableOpacity onPress={sendTyped} disabled={!typed.trim() || phase === 'thinking'} hitSlop={8}>
                    <Ionicons name="arrow-up-circle" size={28} color={typed.trim() && phase !== 'thinking' ? theme.accent : theme.textTertiary} />
                  </TouchableOpacity>
                </View>
              )}

              {/* Call controls: mute · end · keyboard */}
              <View style={c.controls}>
                <CallButton icon={speakerOn ? 'volume-high' : 'volume-mute'} label={speakerOn ? 'Speaker' : 'Muted'}
                  onPress={toggleSpeaker} theme={theme} on={!speakerOn} />
                <CallButton icon="call" label={pending ? `End · review ${pending}` : 'End'}
                  onPress={() => toReview(false)} theme={theme} end
                  disabled={phase === 'thinking' || phase === 'starting'} />
                <CallButton icon="keypad" label={typing ? 'Hide' : 'Type'}
                  onPress={() => setTyping(t => !t)} theme={theme} on={typing} />
              </View>
            </View>
          </KeyboardAvoider>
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

function CallButton({ icon, label, onPress, theme, on, end, disabled }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; theme: AppTheme;
  on?: boolean; end?: boolean; disabled?: boolean;
}) {
  const bg = end ? theme.danger : on ? theme.text : theme.surfaceStrong;
  const fg = end ? '#FFFFFF' : on ? theme.bg : theme.text;
  return (
    <View style={c.callBtnWrap}>
      <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
        style={[c.callBtn, { backgroundColor: bg, opacity: disabled ? 0.5 : 1 }]}>
        <Ionicons name={icon} size={24} color={fg} style={end ? { transform: [{ rotate: '135deg' }] } : undefined} />
      </TouchableOpacity>
      <Text style={[c.callBtnText, { color: theme.textSecondary }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function Orb({ phase, theme, onPress, disabled, big }: { phase: Phase; theme: AppTheme; onPress: () => void; disabled: boolean; big?: boolean }) {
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
    <Pressable onPress={onPress} disabled={disabled} style={[c.orbWrap, big && c.orbWrapBig]} accessibilityRole="button"
      accessibilityLabel={phase === 'speaking' ? 'Skip' : listening ? 'Done speaking' : 'Talk'}>
      {active && (
        <Animated.View style={[c.orbRing, big && c.orbRingBig, {
          // The big emblem's halo takes the glyph's colour: brass for the coach, accent for you.
          backgroundColor: listening ? theme.accent : big ? COACH_WARM : theme.text,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
        }]} />
      )}
      {big ? (
        // Thinking already reads as "wait" via the spinner; dimming the disc too would make it look broken.
        <View style={{ opacity: disabled && phase !== 'thinking' && phase !== 'starting' ? 0.5 : 1 }}>
          <CoachEmblem phase={phase} accent={theme.accent} size={140} />
        </View>
      ) : (
        <View style={[c.orbCore, { backgroundColor: core, opacity: disabled ? 0.5 : 1 }]}>
          {phase === 'thinking' || phase === 'starting'
            ? <ActivityIndicator color={theme.text} />
            : <Ionicons name={icon} size={28} color={glyph} />}
        </View>
      )}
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

  dock:        { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 28, alignItems: 'center' },

  stage:       { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  callName:    { fontFamily: 'Inter_700Bold', fontSize: 22 },
  callClock:   { fontFamily: 'Inter_500Medium', fontSize: 14, marginTop: 4, marginBottom: 28, fontVariant: ['tabular-nums'] },
  callStatus:  { fontFamily: 'Inter_700Bold', fontSize: 17, marginTop: 24 },
  chip:        { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginTop: 10 },
  chipText:    { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  orbWrapBig:  { width: 220, height: 220 },
  orbRingBig:  { width: 150, height: 150, borderRadius: 75 },

  controls:    { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-start' },
  callBtnWrap: { alignItems: 'center', width: 96 },
  callBtn:     { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  callBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, marginTop: 8 },
  notice:      { fontFamily: 'Inter_600SemiBold', fontSize: 12, marginBottom: 10, textAlign: 'center' },
  orbWrap:     { width: 110, height: 110, alignItems: 'center', justifyContent: 'center' },
  orbRing:     { position: 'absolute', width: 76, height: 76, borderRadius: 38 },
  orbCore:     { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  orbLabel:    { fontFamily: 'Inter_500Medium', fontSize: 12, marginTop: 2, marginBottom: 12, minHeight: 16 },

  typeRow:     { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingLeft: 12, paddingRight: 6, marginBottom: 12 },
  typeInput:   { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 15, paddingVertical: 12 },

});
