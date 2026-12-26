import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './auth';
import { NudgeSlot, ReminderState, SLOT_TIME, syncReminders } from './reminders';
import { useHabitReminders } from './habitReminders';
import type { Tone } from './reminderCopy';

type HabitLike = {
  id: string;
  name: string;
  track_count?: boolean;
  category: string | null;
  days: number[] | null;
  done: boolean;
  yFailed: boolean;
  streak: number;
};

/** Task days are 0 = Monday … 6 = Sunday. */
const todayIndex = () => (new Date().getDay() + 6) % 7;

/**
 * Keeps the phone's scheduled reminders matching today's habits and the user's
 * settings. Mount it where today's habits are loaded; pass `ready` only when the
 * list really is today's (not a past day the user is browsing).
 */
export function useReminderSync(habits: HabitLike[], ready: boolean) {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const timed = useHabitReminders();

  // Coming back to the app may mean a new day, or a permission granted in settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active') setTick(t => t + 1); });
    return () => sub.remove();
  }, []);

  const state: ReminderState | null = useMemo(() => {
    if (!user) return null;
    const day = todayIndex();
    const open = habits.filter(h =>
      h.category !== 'control' && !h.done && (!h.days?.length || h.days.includes(day)));
    const best = open.reduce<HabitLike | null>((a, h) => (h.streak > (a?.streak ?? 0) ? h : a), null);
    return {
      enabled: user.notificationsEnabled !== false,
      slot: (user.dailyNudgeTime as NudgeSlot | null) ?? null,
      tone: (user.coachingTone as Tone | null) ?? null,
      name: user.name ?? null,
      avatar: user.avatar_url ?? null,
      loggedToday: habits.some(h => h.done || h.yFailed),
      atRisk: best ? { id: best.id, habit: best.name, streak: best.streak } : null,
      habitReminders: habits.filter(h => timed[h.id]).map(h => ({
        id: h.id, name: h.name, time: timed[h.id], days: h.days,
        doneToday: h.done || h.yFailed, streak: h.streak,
        canMarkDone: h.category !== 'control' && !h.track_count,
      })),
    };
  }, [user, habits, timed]);

  const key = state ? JSON.stringify(state) : '';
  useEffect(() => {
    if (!ready || !state) return;
    // Debounced: logging several habits in a row reschedules once, not per tap.
    const t = setTimeout(() => { syncReminders(state); }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready, tick]);

  /** Re-run now, e.g. right after the user grants permission. */
  const resync = useCallback(() => setTick(t => t + 1), []);
  return { resync };
}

/** "7:00 PM" for a slot, in the phone's own format. */
export function slotLabel(slot: NudgeSlot | null | undefined): string {
  const t = SLOT_TIME[slot ?? 'evening'];
  const d = new Date();
  d.setHours(t.h, t.m, 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
