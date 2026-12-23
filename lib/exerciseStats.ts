// "Last time" and "best ever" per exercise, used to pre-fill sets and spot
// new records. Kept on the phone (AsyncStorage) so it works offline and right
// after saving, and merged with the server's /strength/exercise-stats, which
// covers sessions logged on another phone or by voice.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { ExerciseEntry, ExerciseStat, SetEntry, strength } from './api';

const STORE_KEY = 'grittt.exerciseStats.v1';

export type StatsMap = Record<string, ExerciseStat>;

export const statKey = (e: { exerciseId?: string; name: string }) =>
  e.exerciseId || e.name.trim().toLowerCase();

/** Heaviest weight in these sets, and the most reps done at that weight. */
export function bestOf(sets: SetEntry[]): { weight: number; reps: number } {
  let weight = 0, reps = 0;
  for (const s of sets) {
    if (s.reps <= 0) continue;
    if (s.weight > weight || (s.weight === weight && s.reps > reps)) { weight = s.weight; reps = s.reps; }
  }
  return { weight, reps };
}

/** True when a set beats the stored best (heavier, or same weight for more reps). */
export function isRecord(set: SetEntry, stat?: ExerciseStat): boolean {
  if (!stat || set.reps <= 0) return false;
  if (set.weight > stat.bestWeight) return stat.bestWeight > 0 || set.weight > 0;
  return set.weight === stat.bestWeight && set.reps > stat.bestReps;
}

/** "60 kg × 10, 10, 8" or "12, 10, 10 reps" for bodyweight. */
export function describeSets(sets: SetEntry[]): string {
  if (!sets.length) return '';
  const weights = new Set(sets.map(s => s.weight));
  if (weights.size === 1) {
    const w = sets[0].weight;
    const reps = sets.map(s => s.reps).join(', ');
    return w > 0 ? `${fmtKg(w)} kg × ${reps}` : `${reps} reps`;
  }
  return sets.map(s => (s.weight > 0 ? `${fmtKg(s.weight)}×${s.reps}` : `${s.reps}`)).join(', ');
}

export const fmtKg = (kg: number) => (Number.isInteger(kg) ? String(kg) : kg.toFixed(1).replace(/\.0$/, ''));

async function readLocal(): Promise<StatsMap> {
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    return raw ? (JSON.parse(raw) as StatsMap) : {};
  } catch {
    return {};
  }
}

function merge(a: StatsMap, b: StatsMap): StatsMap {
  const out: StatsMap = { ...a };
  for (const [k, s] of Object.entries(b)) {
    const cur = out[k];
    if (!cur) { out[k] = s; continue; }
    const newer = s.lastDate >= cur.lastDate ? s : cur;
    const heavier = s.bestWeight > cur.bestWeight || (s.bestWeight === cur.bestWeight && s.bestReps > cur.bestReps) ? s : cur;
    out[k] = { ...newer, bestWeight: heavier.bestWeight, bestReps: heavier.bestReps };
  }
  return out;
}

/** Local stats immediately, then server stats merged in when they arrive. */
export async function loadStats(token: string | null, onServer?: (m: StatsMap) => void): Promise<StatsMap> {
  const local = await readLocal();
  if (token) {
    strength.exerciseStats(token)
      .then(rows => {
        const server: StatsMap = {};
        rows.forEach(r => { server[r.key] = r; });
        const merged = merge(local, server);
        AsyncStorage.setItem(STORE_KEY, JSON.stringify(merged)).catch(() => {});
        onServer?.(merged);
      })
      // Older servers don't have the endpoint yet; local history still works.
      .catch(() => {});
  }
  return local;
}

/**
 * Record a saved workout. `known` is what the screen compared against (local +
 * server), so a best set on another phone still counts. Returns the names of
 * exercises that set a new best.
 */
export async function recordWorkout(date: string, exercises: ExerciseEntry[], known: StatsMap = {}): Promise<string[]> {
  const stats = merge(await readLocal(), known);
  const records: string[] = [];
  for (const ex of exercises) {
    const k = statKey(ex);
    const prev = stats[k];
    const best = bestOf(ex.sets);
    if (ex.sets.some(s => isRecord(s, prev))) records.push(ex.name);
    const beat = !prev || best.weight > prev.bestWeight || (best.weight === prev.bestWeight && best.reps > prev.bestReps);
    stats[k] = {
      key: k,
      name: ex.name,
      lastDate: date,
      lastSets: ex.sets,
      bestWeight: beat ? best.weight : prev.bestWeight,
      bestReps: beat ? best.reps : prev.bestReps,
    };
  }
  await AsyncStorage.setItem(STORE_KEY, JSON.stringify(stats)).catch(() => {});
  return records;
}
