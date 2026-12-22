// Apple Health (iOS) / Health Connect (Android): read runs, walks, rides and
// daily steps, and send them to the server, which turns recent runs/walks/rides
// into Grittt cardio sessions (POST /health/workouts/sync).
//
// Read-only. The native modules aren't in Expo Go, so everything here is
// loaded lazily and every entry point checks healthSupport() first.

import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { health, HealthWorkoutIn, HealthWorkoutType, toDateStr } from './api';

const K_CONNECTED = 'grittt.health.connected';
const K_LAST_SYNC = 'grittt.health.lastSync';
const K_STEPS = 'grittt.health.steps'; // { date, steps }

const WORKOUT_DAYS = 14;   // what we send; the server only auto-logs the last 7
const STEP_DAYS = 7;
const MIN_SYNC_GAP_MS = 10 * 60 * 1000;

export type HealthSupport = 'ok' | 'expo-go' | 'unsupported';

export function healthSupport(): HealthSupport {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return 'unsupported';
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return 'expo-go';
  return 'ok';
}

export const healthName = () => (Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect');

export async function isHealthConnected(): Promise<boolean> {
  if (healthSupport() !== 'ok') return false;
  return (await AsyncStorage.getItem(K_CONNECTED)) === '1';
}

/** Today's steps from the last sync (null if never synced today). */
export async function cachedStepsToday(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(K_STEPS);
    const v = raw ? JSON.parse(raw) : null;
    return v && v.date === toDateStr(new Date()) ? v.steps : null;
  } catch { return null; }
}

/** Ask for read access. Returns false if the user declined or Health isn't available. */
export async function connectHealth(): Promise<boolean> {
  if (healthSupport() !== 'ok') return false;
  const ok = Platform.OS === 'ios' ? await ios.connect() : await android.connect();
  if (ok) await AsyncStorage.setItem(K_CONNECTED, '1');
  return ok;
}

export async function disconnectHealth(): Promise<void> {
  await AsyncStorage.multiRemove([K_CONNECTED, K_LAST_SYNC, K_STEPS]);
  if (Platform.OS === 'android' && healthSupport() === 'ok') {
    try { await hc().revokeAllPermissions(); } catch { /* already gone */ }
  }
  // iOS has no API to revoke; the user turns it off in the Health app.
}

export type SyncResult = { logged: number; stepsToday: number | null };

/**
 * Read recent workouts and steps and send them to the server. Throttled to
 * once every 10 minutes unless `force`. Returns null when nothing ran.
 */
export async function syncHealth(token: string, opts: { force?: boolean } = {}): Promise<SyncResult | null> {
  if (!(await isHealthConnected())) return null;
  const last = Number(await AsyncStorage.getItem(K_LAST_SYNC)) || 0;
  if (!opts.force && Date.now() - last < MIN_SYNC_GAP_MS) return null;
  await AsyncStorage.setItem(K_LAST_SYNC, String(Date.now()));

  const now = new Date();
  const from = new Date(now); from.setDate(from.getDate() - WORKOUT_DAYS);
  const src = Platform.OS === 'ios' ? ios : android;

  const [workouts, steps] = await Promise.all([
    src.workouts(from, now).catch(() => [] as HealthWorkoutIn[]),
    src.dailySteps(STEP_DAYS).catch(() => [] as Array<{ date: string; steps: number }>),
  ]);

  let logged = 0;
  if (workouts.length) {
    const r = await health.syncWorkouts(token, workouts, toDateStr(now));
    logged = r.logged ?? 0;
  }
  if (steps.length) {
    await health.syncMetrics(token, steps.map(s => ({ date: s.date, metricType: 'steps' as const, value: s.steps, unit: 'count' })))
      .catch(() => {});
  }
  const todaySteps = steps.find(s => s.date === toDateStr(now))?.steps ?? null;
  if (todaySteps != null) await AsyncStorage.setItem(K_STEPS, JSON.stringify({ date: toDateStr(now), steps: todaySteps }));
  return { logged, stepsToday: todaySteps };
}

// ── helpers ─────────────────────────────────────────────────────────────────

const dayStart = (daysAgo: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - daysAgo); return d; };

function toMeters(q?: { unit: string; quantity: number }): number | undefined {
  if (!q || !(q.quantity > 0)) return undefined;
  const f: Record<string, number> = { m: 1, km: 1000, mi: 1609.344, ft: 0.3048, yd: 0.9144, cm: 0.01 };
  return f[q.unit] ? q.quantity * f[q.unit] : undefined;
}

function toSeconds(q: { unit: string; quantity: number } | undefined, fallback: number): number {
  if (!q) return fallback;
  const f: Record<string, number> = { s: 1, min: 60, hr: 3600, h: 3600, ms: 0.001 };
  return f[q.unit] ? Math.round(q.quantity * f[q.unit]) : fallback;
}

// ── iOS: HealthKit ──────────────────────────────────────────────────────────

// HKWorkoutActivityType raw values.
const IOS_TYPES: Record<number, HealthWorkoutType> = {
  37: 'running', 52: 'walking', 13: 'cycling', 24: 'hiking', 46: 'swimming', 57: 'yoga',
  50: 'traditionalStrengthTraining', 20: 'functionalStrengthTraining', 59: 'coreTraining',
};

const hk = () => require('@kingstinct/react-native-healthkit') as typeof import('@kingstinct/react-native-healthkit');

const ios = {
  async connect(): Promise<boolean> {
    try {
      const HK = hk();
      if (!HK.isHealthDataAvailable()) return false;
      // HealthKit never says whether read access was granted (privacy); a
      // completed request is the best signal there is.
      await HK.requestAuthorization({
        toRead: ['HKWorkoutTypeIdentifier', 'HKQuantityTypeIdentifierStepCount', 'HKQuantityTypeIdentifierDistanceWalkingRunning'],
      });
      return true;
    } catch {
      return false;
    }
  },

  async workouts(from: Date, to: Date): Promise<HealthWorkoutIn[]> {
    const list = await hk().queryWorkoutSamples({ limit: 200, ascending: false, filter: { date: { startDate: from, endDate: to } } });
    return list.map(w => {
      const start = new Date(w.startDate), end = new Date(w.endDate);
      return {
        externalId: w.uuid,
        workoutType: IOS_TYPES[Number(w.workoutActivityType)] ?? 'other',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        durationSeconds: toSeconds(w.duration, Math.round((end.getTime() - start.getTime()) / 1000)),
        distanceMeters: toMeters(w.totalDistance),
        calories: w.totalEnergyBurned?.quantity,
        localDate: toDateStr(start),
      };
    });
  },

  async dailySteps(days: number): Promise<Array<{ date: string; steps: number }>> {
    const HK = hk();
    const out: Array<{ date: string; steps: number }> = [];
    for (let i = 0; i < days; i++) {
      const start = dayStart(i), end = i === 0 ? new Date() : dayStart(i - 1);
      const r = await HK.queryStatisticsForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], {
        filter: { date: { startDate: start, endDate: end } }, unit: 'count',
      });
      out.push({ date: toDateStr(start), steps: Math.round(r.sumQuantity?.quantity ?? 0) });
    }
    return out;
  },
};

// ── Android: Health Connect ─────────────────────────────────────────────────

// Health Connect ExerciseType values.
const ANDROID_TYPES: Record<number, HealthWorkoutType> = {
  56: 'running', 57: 'running', 79: 'walking', 8: 'cycling', 9: 'cycling', 37: 'hiking',
};

const hc = () => require('react-native-health-connect') as typeof import('react-native-health-connect');

const android = {
  async connect(): Promise<boolean> {
    try {
      const HC = hc();
      if ((await HC.getSdkStatus()) !== HC.SdkAvailabilityStatus.SDK_AVAILABLE) return false;
      if (!(await HC.initialize())) return false;
      const granted = await HC.requestPermission([
        { accessType: 'read', recordType: 'ExerciseSession' },
        { accessType: 'read', recordType: 'Steps' },
        { accessType: 'read', recordType: 'Distance' },
      ]);
      return granted.some(p => 'recordType' in p && p.recordType === 'ExerciseSession');
    } catch {
      return false;
    }
  },

  async workouts(from: Date, to: Date): Promise<HealthWorkoutIn[]> {
    const HC = hc();
    await HC.initialize();
    const { records } = await HC.readRecords('ExerciseSession', {
      timeRangeFilter: { operator: 'between', startTime: from.toISOString(), endTime: to.toISOString() },
    });
    const out: HealthWorkoutIn[] = [];
    for (const r of records) {
      const type = ANDROID_TYPES[r.exerciseType] ?? 'other';
      let distanceMeters: number | undefined;
      if (type !== 'other') {
        const agg = await HC.aggregateRecord({
          recordType: 'Distance',
          timeRangeFilter: { operator: 'between', startTime: r.startTime, endTime: r.endTime },
        }).catch(() => null);
        distanceMeters = agg?.DISTANCE?.inMeters || undefined;
      }
      const start = new Date(r.startTime), end = new Date(r.endTime);
      out.push({
        externalId: r.metadata?.id ?? `${r.startTime}-${r.exerciseType}`,
        workoutType: type,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        durationSeconds: Math.round((end.getTime() - start.getTime()) / 1000),
        distanceMeters,
        localDate: toDateStr(start),
      });
    }
    return out;
  },

  async dailySteps(days: number): Promise<Array<{ date: string; steps: number }>> {
    const HC = hc();
    await HC.initialize();
    const out: Array<{ date: string; steps: number }> = [];
    for (let i = 0; i < days; i++) {
      const start = dayStart(i), end = i === 0 ? new Date() : dayStart(i - 1);
      const r = await HC.aggregateRecord({
        recordType: 'Steps',
        timeRangeFilter: { operator: 'between', startTime: start.toISOString(), endTime: end.toISOString() },
      });
      out.push({ date: toDateStr(start), steps: Math.round(r.COUNT_TOTAL ?? 0) });
    }
    return out;
  },
};
