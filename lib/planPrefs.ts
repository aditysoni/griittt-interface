import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { planEvents } from './planEvents';

// Whether plan habits sit in their own section on home (default) or mixed in with
// the user's own habits. A per-phone display choice, so local storage is enough.
const KEY = 'grittt:planHabitsMixed';
let mixed = false;
let loaded = false;

export async function setPlanHabitsMixed(v: boolean) {
  mixed = v;
  try { await AsyncStorage.setItem(KEY, v ? '1' : '0'); } catch {}
  planEvents.emit();
}

export function usePlanHabitsMixed(): boolean {
  const [v, setV] = useState(mixed);
  useEffect(() => {
    let alive = true;
    if (!loaded) {
      AsyncStorage.getItem(KEY).then(x => { loaded = true; mixed = x === '1'; if (alive) setV(mixed); }).catch(() => {});
    }
    const off = planEvents.on(() => { if (alive) setV(mixed); });
    return () => { alive = false; off(); };
  }, []);
  return v;
}
