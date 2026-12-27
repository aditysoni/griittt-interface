import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { fitplan, FitPlanState, FitWorkout, today } from './api';
import { useAuth } from './auth';
import { fitEvents } from './fitEvents';

export type FitToday = {
  state: FitPlanState;
  /** 1-based day of the plan, and of the whole journey. */
  day: number;
  totalDays: number;
  week: number;
  /** 0 = Monday … 6 = Sunday. */
  weekday: number;
  workout: FitWorkout | null;
  doneToday: boolean;
  /** Planned sessions so far (today included) and how many were done. */
  planned: number;
  done: number;
};

const weekdayOf = (date: string) => (new Date(date + 'T00:00:00').getDay() + 6) % 7;
const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000);

/** Where the user is in their plan today. Pure, so screens and tests agree. */
export function fitToday(state: FitPlanState, date = today()): FitToday {
  const { plan, startDate } = state;
  const elapsed = Math.max(0, daysBetween(startDate, date));
  const weekday = weekdayOf(date);
  const key = plan.week[weekday];
  let planned = 0;
  for (let i = 0; i <= elapsed; i++) {
    const d = new Date(startDate + 'T00:00:00');
    d.setDate(d.getDate() + i);
    if (plan.week[(d.getDay() + 6) % 7] !== 'rest') planned++;
  }
  return {
    state,
    day: elapsed + 1,
    totalDays: plan.goalWeeks * 7,
    week: Math.floor(elapsed / 7) + 1,
    weekday,
    workout: key === 'rest' ? null : plan.workouts.find(w => w.key === key) ?? null,
    doneToday: state.done.some(s => s.date === date),
    planned,
    done: state.done.length,
  };
}

/**
 * The signed-in user's fitness plan: undefined while loading, null when they
 * have none. Reloads when a screen regains focus and when the plan changes.
 */
export function useFitPlan() {
  const { token } = useAuth();
  const [state, setState] = useState<FitPlanState | null | undefined>(undefined);

  const load = useCallback(async () => {
    if (!token) return;
    try { setState(await fitplan.get(token)); } catch { setState(s => (s === undefined ? null : s)); }
  }, [token]);

  useEffect(() => { load(); return fitEvents.on(load); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return { state, today: state ? fitToday(state) : null, reload: load, setState };
}
