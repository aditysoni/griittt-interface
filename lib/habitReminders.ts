import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Tone } from './reminderCopy';

/**
 * Per-habit reminders ("Gym at 6:00 PM"), kept on this phone.
 *
 * They live next to the daily nudge in lib/reminders.ts, which schedules them:
 * only on the days the habit is due, skipped once it's done, with a
 * "Mark done" button on the notification itself. Stored locally (not on the
 * server) because the phone is what rings; a new phone starts without them.
 */

export type ClockTime = { h: number; m: number };
export type HabitReminderMap = Record<string, ClockTime>;

const KEY = 'grittt:habitReminders:v1';
let cache: HabitReminderMap | null = null;
const listeners = new Set<(m: HabitReminderMap) => void>();

export async function loadHabitReminders(): Promise<HabitReminderMap> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cache = raw ? JSON.parse(raw) : {};
  } catch {
    cache = {};
  }
  return cache!;
}

/** Set (or with null, remove) a habit's reminder. Everyone using the hook sees it at once. */
export async function setHabitReminder(habitId: string, time: ClockTime | null) {
  const next = { ...(await loadHabitReminders()) };
  if (time) next[habitId] = { h: time.h, m: time.m };
  else delete next[habitId];
  cache = next;
  listeners.forEach(l => l(next));
  await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}

export function useHabitReminders(): HabitReminderMap {
  const [map, setMap] = useState<HabitReminderMap>(cache ?? {});
  useEffect(() => {
    let alive = true;
    loadHabitReminders().then(m => { if (alive) setMap(m); });
    listeners.add(setMap);
    return () => { alive = false; listeners.delete(setMap); };
  }, []);
  return map;
}

/** "6:00 PM" in the phone's own format. */
export function clockLabel(t: ClockTime): string {
  const d = new Date();
  d.setHours(t.h, t.m, 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

/** What a habit reminder says. The habit's own name is the title: it's what they wrote. */
export function habitReminderLine(tone: Tone, habit: string, streak: number): { title: string; body: string } {
  const keep = streak >= 2 ? ` Keep your ${streak}-day streak going.` : '';
  const body =
    tone === 'soft' ? `A small step, whenever you're ready.${keep}`
    : tone === 'hard' ? `No excuses. Do it now.${keep}`
    : `It's time.${keep} Tap Mark done when it's in.`;
  return { title: habit, body };
}
