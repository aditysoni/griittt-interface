import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { plans, PlanSummary } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { planEvents } from '../../lib/planEvents';

/**
 * The user's running (or paused) plan, or null. `undefined` while loading.
 * Refreshes on focus and whenever a plan changes anywhere in the app.
 */
export function useOpenPlan() {
  const { token } = useAuth();
  const [plan, setPlan] = useState<PlanSummary | null | undefined>(undefined);

  const load = useCallback(() => {
    if (!token) return;
    plans.list(token)
      .then(list => setPlan(list.find(p => p.status === 'active' || p.status === 'paused') ?? null))
      .catch(() => setPlan(p => (p === undefined ? null : p)));
  }, [token]);

  useFocusEffect(load);
  useEffect(() => planEvents.on(load), [load]);
  return plan;
}
