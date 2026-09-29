import Constants from 'expo-constants';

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

/** False → don't render the mic at all, rather than a button that errors. */
export function isVoiceAvailable(): boolean {
  if (!Constants.expoConfig?.extra?.voiceEnabled || !recognition) return false;
  try { return recognition.ExpoSpeechRecognitionModule.isRecognitionAvailable(); } catch { return false; }
}
