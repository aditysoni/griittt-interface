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
  | 'signed_up' | 'logged_in' | 'onboarding_completed'
  | 'habit_logged' | 'day_completed'
  | 'plan_intake_started' | 'plan_draft_built' | 'plan_started' | 'plan_action_added'
  | 'plan_advice_imported' | 'plan_level_up' | 'plan_paused' | 'plan_ended'
  | 'coach_message_sent' | 'coach_offer_tapped' | 'coach_chat_created'
  | 'share_card_shared' | 'reminders_permission' | 'reminder_opened'
  | 'review_prompt_shown';

type Client = {
  capture: (e: string, p?: Record<string, any>) => void;
  identify: (id: string, p?: Record<string, any>) => void;
  screen: (name: string, p?: Record<string, any>) => void;
  reset: () => void;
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

/** On sign-out, so the next person on this phone isn't counted as the same user. */
export function resetAnalytics() {
  try { get()?.reset(); } catch {}
}
