import { NativeModules, TurboModuleRegistry } from 'react-native';
import Constants from 'expo-constants';

/**
 * Crash and error reporting (Sentry). Does nothing until EXPO_PUBLIC_SENTRY_DSN is set,
 * and on builds without its native module. Users are tagged by account id only.
 */

let sentry: any | null | undefined;

function get() {
  if (sentry !== undefined) return sentry;
  sentry = null;
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return null;
  const native = TurboModuleRegistry.get('RNSentry') ?? NativeModules.RNSentry;
  if (!native) return null;
  try {
    const S = require('@sentry/react-native');
    S.init({
      dsn,
      environment: __DEV__ ? 'development' : 'production',
      release: `grittt@${Constants.expoConfig?.version ?? 'dev'}`,
      // Errors only: performance tracing is off to stay well inside the free tier.
      tracesSampleRate: 0,
      sendDefaultPii: false,
      enabled: !__DEV__, // development errors are already on screen
    });
    sentry = S;
  } catch {
    sentry = null;
  }
  return sentry;
}

/** Call once at startup. */
export function initMonitoring() { get(); }

export function setMonitoringUser(userId: string | null) {
  try { get()?.setUser(userId ? { id: userId } : null); } catch {}
}

/** Report a handled error that still matters (e.g. a failed save the user saw). */
export function reportError(error: unknown, context?: Record<string, string>) {
  try { get()?.captureException(error, context ? { tags: context } : undefined); } catch {}
}
