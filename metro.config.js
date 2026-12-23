// Sentry's Metro config: adds debug IDs so crash reports map back to real source lines.
// Behaves like Expo's default config otherwise.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
