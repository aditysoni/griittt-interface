# Launch setup — analytics, crash reports, reviews

Phase 0 of the launch plan. The code is in (`lib/analytics.ts`, `lib/monitoring.ts`,
`lib/review.ts`) and does **nothing** until the keys below exist, so it is safe to ship before
they do. All three need a build made after 2026-10-07 (new native modules).

## 1. PostHog (product analytics) — free up to 1M events/month

1. Sign up at posthog.com, create a project. Pick the **EU** region if you prefer data in the EU.
2. Copy the **Project API key** (starts with `phc_`). It is meant to live in apps; not a secret.
3. Add it to `eas.json` → every build profile's `env`:
   `"EXPO_PUBLIC_POSTHOG_KEY": "phc_…"` and, for EU projects,
   `"EXPO_PUBLIC_POSTHOG_HOST": "https://eu.i.posthog.com"`.
   For the local dev loop, put the same two lines in `griittt-interface/.env`.

**What gets sent** (account id only — never names, emails, habit names, plan goals or chat text):
`signed_up`, `logged_in`, `onboarding_completed`, `habit_logged`, `day_completed`,
`plan_intake_started`, `plan_draft_built`, `plan_started`, `plan_action_added`,
`plan_advice_imported`, `plan_level_up`, `plan_paused`, `plan_ended`, `coach_chat_created`,
`coach_message_sent`, `coach_offer_tapped`, `share_card_shared`, `reminders_permission`,
`reminder_opened`, `review_prompt_shown`, plus screen views and app opened/backgrounded.

**Dashboards to build first:**
- Funnel: `signed_up` → `onboarding_completed` → `habit_logged` → `plan_started`.
- Retention: first event `onboarding_completed`, returning event `Application Opened`;
  read day 1 / day 7 / day 30. Targets: D7 ≥ 25%, D30 ≥ 10%.
- Plans: `plan_intake_started` → `plan_draft_built` → `plan_started` (activation ≥ 60%).
- Coach: `coach_message_sent` per user per week; `coach_offer_tapped` ÷ messages.

Update the **Play Console Data safety** form: "App activity — app interactions" and
"Device or other IDs", collected, not shared, for analytics.

## 2. Sentry (crash reports) — free tier

1. Sign up at sentry.io, create a **React Native** project.
2. Copy the **DSN**. Add to `eas.json` env: `"EXPO_PUBLIC_SENTRY_DSN": "https://…"` (not a secret).
3. In `app.json`, fill the Sentry plugin: `["@sentry/react-native/expo", { "url": "https://sentry.io/",
   "organization": "<org slug>", "project": "<project slug>" }]`.
4. For readable stack traces, create an **auth token** (Settings → Auth Tokens, scope
   `project:releases`) and store it as an EAS **secret**, never in the repo:
   `npx eas-cli env:create --name SENTRY_AUTH_TOKEN --value <token> --visibility secret --environment production`.
   Then remove `"SENTRY_DISABLE_AUTO_UPLOAD": "true"` from the `production` profile in `eas.json`.

Errors only (no performance tracing), disabled in development, no personal data.
Add "Crash logs / Diagnostics" to the Play Data safety form.

## 3. Play Store review prompt

No setup. `celebrateWin()` asks for a rating after a completed day or a plan level-up, but only
after 3+ days of use and 3+ wins, and at most once every 90 days. Google may choose not to show it.

## 4. First minute

After onboarding, the First Win screen ends on **Build my plan** (main button) with
**Enter Grittt** as the alternative, so a new user goes from "what do you want to fix?" to a plan
in about a minute.

## 5. Voice check-in (ships in production, switched on remotely)

The production build includes voice (`GRITTT_VOICE=1`, so the microphone permission is in the
app), but the mic button only appears when the PostHog feature flag **`voice-checkin`** is on for
that user. Development builds always show it.

**Create the switch (one time):** PostHog → **Feature flags** → **New feature flag** →
key `voice-checkin` → Release conditions: **All users**, rollout **20%** → Save.
Raise to 50% and 100% as the voice analytics look healthy. To turn voice off for everyone in
seconds: set the rollout to 0% (no app update needed). Without the flag, nobody sees voice.

**Server backstops:** each user gets 60 coach replies per 24h (about 6–8 check-ins;
`VOICE_DAILY_REPLIES`), and `VOICE_CHECKIN=off` on the server disables every voice turn.

**Voice analytics:** `voice_checkin_started`, `voice_checkin_reviewed` (finished, items, seconds),
`voice_checkin_saved` (logs, creates), `voice_checkin_abandoned`, `voice_limit_hit`.
Healthy: most started check-ins reach review, and most reviews are saved.

**Play Console for voice:**
- Data safety → "Audio": not collected (speech becomes text on the phone; no recordings
  reach us). Add "Other user-generated content" (voice check-in text, coach chats, plan goals):
  collected, processed by a service provider (OpenAI) for app functionality, not shared, deletable.
- The microphone is requested only when the user taps the mic, with a clear purpose.
- Privacy policy: `store/privacy-policy.html` (updated 12 Oct 2026) must be copied to the
  live page at grittt.online/privacy before the release goes out.
