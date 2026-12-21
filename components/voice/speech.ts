import Constants from 'expo-constants';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

// Both halves of the voice check-in run on the phone, so audio never leaves it
// and neither direction costs anything:
//
//   hearing — expo-speech-recognition (the platform recognizer)
//   talking — expo-speech (the platform's own text-to-speech voice)
//
// The recognizer's native module only exists in builds made with GRITTT_VOICE=1
// (see app.config.js), and requireNativeModule throws when it's missing — so both
// are loaded defensively. A static import would crash every other build on launch.

type RecognitionLib = typeof import('expo-speech-recognition');
type TtsLib = typeof import('expo-speech');

let recognition: RecognitionLib | null = null;
try { recognition = require('expo-speech-recognition'); } catch { recognition = null; }

let tts: TtsLib | null = null;
try { tts = require('expo-speech'); } catch { tts = null; }

export { recognition, tts };

/** Indian English for the user base; it handles US/UK speech fine too. */
export const VOICE_LANG = 'en-IN';

// ── The coach's natural voice ──────────────────────────────────────────────
//
// Optional upgrade over the device voice: OpenAI gpt-4o-mini-tts audio from the
// server, played with expo-audio (already in the app for the Perfect Day fanfare,
// so no new native module). Two shapes, matching POST /api/ai/voice/turn:
//
//   { url, headers }  streamed — the player starts after ~1s while the server is
//                     still generating. Used on Android (ExoPlayer handles an
//                     unknown-length MP3 stream fine).
//   { base64 }        the whole file, written to cache and played. Used on iOS,
//                     where progressive playback of a stream with no length is
//                     less dependable.
//
// Any failure — a 502, a network drop, or nothing audible within START_TIMEOUT —
// calls onFail, and the caller speaks the same line with the device voice.

export type CoachAudio = { url: string; headers: Record<string, string> } | { base64: string };

/** Past this with no sound, the device voice is the better experience. */
const START_TIMEOUT_MS = 4000;

let audioModeSet = false;
function ensureAudioMode() {
  if (audioModeSet) return;
  audioModeSet = true;
  // Play even with the iOS silent switch on — the user opened a voice check-in.
  setAudioModeAsync({ playsInSilentMode: true } as any).catch(() => {});
}

export type CoachClip = {
  /** Start playback. The start watchdog is armed here, not at load. */
  play: () => void;
  /** End silently — fires none of the callbacks. */
  stop: () => void;
};

/**
 * Load coach audio WITHOUT playing it. The player starts fetching and buffering at
 * once, so a clip loaded while the previous one is still talking can start the
 * instant it's played — that's how the reaction and the next line join up without
 * a gap.
 *
 * After play(): onStart fires once, when sound actually begins; then exactly one of
 * onDone / onFail. A failure while preloading is held and reported on play(), so
 * the caller only ever hears about the clip it's actually trying to play.
 */
export function loadCoachAudio(
  src: CoachAudio,
  { onStart, onDone, onFail }: { onStart?: () => void; onDone: () => void; onFail: () => void },
): CoachClip {
  let playing = false;   // play() has been called
  let started = false;   // sound has begun
  let settled = false;
  let heldFailure = false;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let file: File | null = null;
  let player: ReturnType<typeof createAudioPlayer> | null = null;
  let sub: { remove: () => void } | null = null;

  const cleanup = () => {
    clearTimeout(watchdog);
    try { sub?.remove(); } catch {}
    try { player?.pause(); } catch {}
    try { player?.remove(); } catch {}
    try { file?.delete(); } catch {}
    sub = null; player = null; file = null;
  };
  const settle = (cb: () => void) => {
    if (settled) return;
    settled = true;
    cleanup();
    cb();
  };
  const fail = () => { if (playing) settle(onFail); else heldFailure = true; };

  try {
    ensureAudioMode();
    let source: { uri: string; headers?: Record<string, string> };
    if ('url' in src) {
      source = { uri: src.url, headers: src.headers };
    } else {
      file = new File(Paths.cache, `coach-${Date.now()}-${Math.random().toString(36).slice(2)}.mp3`);
      // SDK 58 made write() async; the player below needs the file on disk now.
      file.writeSync(src.base64, { encoding: 'base64' });
      source = { uri: file.uri };
    }
    player = createAudioPlayer(source);
    sub = player.addListener('playbackStatusUpdate', status => {
      if (/fail|error/i.test(status.playbackState ?? '')) { fail(); return; }
      if (!playing) return;
      if (status.playing && !started) { started = true; onStart?.(); }
      if (status.didJustFinish) settle(onDone);
    });
  } catch {
    heldFailure = true;
  }

  return {
    play() {
      if (playing || settled) return;
      playing = true;
      // Next tick, so the caller's synchronous bookkeeping finishes first.
      if (heldFailure || !player) { setTimeout(() => settle(onFail), 0); return; }
      watchdog = setTimeout(() => { if (!started) settle(onFail); }, START_TIMEOUT_MS);
      try { player.play(); } catch { setTimeout(() => settle(onFail), 0); }
    },
    stop() { settled = true; cleanup(); },
  };
}

/** Load and play in one go. Returns the silent stop function. */
export function playCoachAudio(
  src: CoachAudio,
  cbs: { onStart?: () => void; onDone: () => void; onFail: () => void },
): () => void {
  const clip = loadCoachAudio(src, cbs);
  clip.play();
  return clip.stop;
}

/** False → don't render the mic at all, rather than a button that errors. */
export function isVoiceAvailable(): boolean {
  if (!Constants.expoConfig?.extra?.voiceEnabled || !recognition) return false;
  try { return recognition.ExpoSpeechRecognitionModule.isRecognitionAvailable(); } catch { return false; }
}
