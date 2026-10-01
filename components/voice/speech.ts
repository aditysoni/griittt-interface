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

/**
 * Play coach audio. Exactly one of onDone / onFail fires, once. Returns a stop
 * function that ends playback silently (fires neither) — callers decide what a
 * stop means.
 */
export function playCoachAudio(
  src: CoachAudio,
  { onDone, onFail }: { onDone: () => void; onFail: () => void },
): () => void {
  let settled = false;
  let started = false;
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
  const watchdog = setTimeout(() => { if (!started) settle(onFail); }, START_TIMEOUT_MS);

  try {
    ensureAudioMode();
    let source: { uri: string; headers?: Record<string, string> };
    if ('url' in src) {
      source = { uri: src.url, headers: src.headers };
    } else {
      file = new File(Paths.cache, `coach-${Date.now()}-${Math.random().toString(36).slice(2)}.mp3`);
      file.write(src.base64, { encoding: 'base64' });
      source = { uri: file.uri };
    }
    player = createAudioPlayer(source);
    sub = player.addListener('playbackStatusUpdate', status => {
      if (/fail|error/i.test(status.playbackState ?? '')) { settle(onFail); return; }
      if (status.playing) started = true;
      if (status.didJustFinish) settle(onDone);
    });
    player.play();
  } catch {
    // Settle on the next tick so the caller's synchronous setup finishes first.
    setTimeout(() => settle(onFail), 0);
  }

  return () => { settled = true; cleanup(); };
}

/** False → don't render the mic at all, rather than a button that errors. */
export function isVoiceAvailable(): boolean {
  if (!Constants.expoConfig?.extra?.voiceEnabled || !recognition) return false;
  try { return recognition.ExpoSpeechRecognitionModule.isRecognitionAvailable(); } catch { return false; }
}
