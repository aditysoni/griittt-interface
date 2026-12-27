import { useEffect, useState } from 'react';
import { requireOptionalNativeModule } from 'expo-modules-core';

/**
 * Product analytics (PostHog). One small API for the whole app: `track`, `identify`,
 * `screen`, `reset`. Does nothing until EXPO_PUBLIC_POSTHOG_KEY is set, and on builds
 * made before its native helpers were added — so it can never break the app.
 *
 * Privacy: users are identified by their account id only. Never send names, emails,
 * habit names, plan goals or chat text — counts, ids and categories only.
 *
 * The events are the launch funnel: sign up → onboarding → first habit → come back
 * (day 1 / 7 / 30) → plan started → plan followed → coach used → shared.
 */

export type AnalyticsEvent =
  | 'signed_up' | 'logged_in' | 'onboarding_completed' | 'account_deleted'
  | 'habit_logged' | 'day_completed'
  | 'plan_intake_started' | 'plan_draft_built' | 'plan_started' | 'plan_action_added'
  | 'fitplan_setup_opened' | 'fitplan_previewed' | 'fitplan_started' | 'fitplan_workout_started' | 'fitplan_workout_done' | 'fitplan_stopped'
  | 'plan_advice_imported' | 'plan_level_up' | 'plan_paused' | 'plan_ended'
  | 'coach_message_sent' | 'coach_offer_tapped' | 'coach_chat_created'
  | 'share_card_shared' | 'reminders_permission' | 'reminder_opened'
  | 'review_prompt_shown'
  | 'voice_checkin_started' | 'voice_checkin_reviewed' | 'voice_checkin_saved'
  | 'avatar_changed' | 'habit_reminder_set' | 'habit_reminder_removed'
  | 'voice_checkin_abandoned' | 'voice_limit_hit'
  | 'invite_created' | 'invite_shared' | 'invite_opened' | 'invite_accepted' | 'invite_install_attributed'
  | 'nudge_sent' | 'buddy_news_opened';

type Client = {
  capture: (e: string, p?: Record<string, any>) => void;
  identify: (id: string, p?: Record<string, any>) => void;
  screen: (name: string, p?: Record<string, any>) => void;
  reset: () => void;
  isFeatureEnabled: (key: string) => boolean | undefined;
  onFeatureFlags: (cb: () => void) => () => void;
};

let client: Client | null | undefined;

function get(): Client | null {
  if (client !== undefined) return client;
  client = null;
  const key = process.env.EXPO_PUBLIC_POSTHOG_KEY;
  if (!key) return null;
  // Its device/app-info helpers are native; on an older build they're missing and
  // loading them would show a red error screen in development.
  if (!requireOptionalNativeModule('ExpoApplication') || !requireOptionalNativeModule('ExpoDevice')) return null;
  try {
    const PostHog = require('posthog-react-native').default;
    client = new PostHog(key, {
      host: process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
      captureAppLifecycleEvents: true, // app opened / backgrounded: what retention is built on
      flushAt: 10,
    }) as Client;
  } catch {
    client = null;
  }
  return client;
}

export function track(event: AnalyticsEvent, props?: Record<string, string | number | boolean | null>) {
  try { get()?.capture(event, props); } catch {}
}

/** Call once signed in. `traits` must not contain personal data. */
export function identify(userId: string, traits?: Record<string, string | number | boolean | null>) {
  try { get()?.identify(userId, traits); } catch {}
}

export function screen(name: string) {
  try { get()?.screen(name); } catch {}
}

/**
 * A remote switch from PostHog feature flags, e.g. 'voice-checkin' to roll voice out
 * to a share of users and turn it off without an app update.
 * `fallback` applies when PostHog isn't available (no key, older build) — features
 * being rolled out should fall back to OFF in production.
 * Until flags load (a second or so after launch) it reads as off.
 */
export function useFeatureFlag(key: string, fallback: boolean): boolean {
  const read = () => {
    const c = get();
    if (!c) return fallback;
    try { return c.isFeatureEnabled(key) === true; } catch { return fallback; }
  };
  const [on, setOn] = useState(read);
  useEffect(() => {
    const c = get();
    if (!c) return;
    try { return c.onFeatureFlags(() => setOn(read())); } catch { return; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return on;
}

/** On sign-out, so the next person on this phone isn't counted as the same user. */
export function resetAnalytics() {
  try { get()?.reset(); } catch {}
}
