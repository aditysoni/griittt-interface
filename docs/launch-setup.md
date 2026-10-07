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
