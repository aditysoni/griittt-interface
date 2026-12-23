// Wraps app.json so voice input can be built and tested without shipping it.
//
// Voice needs android.permission.RECORD_AUDIO, which app.json deliberately
// *blocks* while the v1 production-access application is under review — see
// docs/voice-planning-spec.md, "Sequencing". So voice is opt-in per build:
//
//   GRITTT_VOICE=1 npx expo start                    (JS side: shows the mic)
//   eas build --profile development-voice            (native: adds the permission)
//
// Without the flag this returns app.json unchanged, and the mic button is not
// rendered at all. When 1.1 ships, fold this into app.json and delete the file.
const MIC = 'android.permission.RECORD_AUDIO';

module.exports = ({ config }) => {
  const voiceEnabled = process.env.GRITTT_VOICE === '1';
  if (!voiceEnabled) {
    return { ...config, extra: { ...config.extra, voiceEnabled: false } };
  }
  return {
    ...config,
    android: {
      ...config.android,
      blockedPermissions: (config.android?.blockedPermissions ?? []).filter(p => p !== MIC),
    },
    plugins: [
      ...(config.plugins ?? []),
      [
        'expo-speech-recognition',
        {
          microphonePermission: 'Allow Grittt to use your microphone so you can speak your plan instead of typing it.',
          speechRecognitionPermission: 'Allow Grittt to turn what you say into habits on your dashboard.',
        },
      ],
    ],
    extra: { ...config.extra, voiceEnabled: true },
  };
};
