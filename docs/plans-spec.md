# Plans — "turn advice into a routine you actually follow"

**Status:** spec, decisions taken 2026-10-07 (section 14). Written 2026-10-06. Build on a new branch `feat/plans` in both
repos (off `main`, not off the voice branch, so it can ship independently).

> **ChatGPT tells you what to do. Grittt makes sure you do it — and shows you it's working.**

---

## 1. The problem

A user has hair fall and early greying. Over 15–20 days they ask Google, Gemini and ChatGPT
the same question again and again. Every answer is decent — eat this, avoid that, massage,
sleep — and none of it gets done. Four things break:

1. **Overwhelm.** The AI returns 15 tips. Nobody does 15 things, so they do none.
2. **No home for the advice.** It lives in chat history. Nothing to see or tick each day.
3. **No proof.** They can't tell *"it isn't working"* from *"I didn't follow it"*, so they
   worry and search again.
4. **Worry drives searching.** The repeat searches are for *reassurance*, not information.

This is not a hair problem. It's the same for acne, weight, sleep, gut health, focus, energy.

## 2. What makes this a USP

Chat apps give one-off answers. They are not present every day, don't know what the user
actually did, have no memory of the user's body over time, and have no outcome data.
Grittt already has the daily engine — habits, streaks, reminders, voice check-ins, challenges.
Plans connect advice to that engine, and add the two things nobody has:

- **Adherence and results, kept separate.** "Did I follow it?" is answered daily.
  "Is it working?" is answered only at checkpoints, with photos and a measurable signal.
- **Outcome data over time.** Across users, Grittt learns which plans actually work for people
  who follow them. That becomes a moat no chat app has.

## 3. Principles

1. **Few actions, earned growth.** Start with the 3 that matter most. Unlock more later.
2. **Causes before tips.** Ask what's likely behind the problem; build around that.
3. **Fit the real day.** Every action has a when ("after brushing teeth"), local food, budget.
4. **Honest timelines.** Say up front when change can be seen. No day-15 panic.
5. **Bend, don't break.** Missed days shrink the plan, they don't end it.
6. **Answer the worry here.** The user should never need to search again mid-plan.
7. **Safe by construction.** Never prescribe medicine. Always know when to say "see a doctor".

## 4. The journey (hair fall example)

| When | What the user experiences |
|---|---|
| Day 0 | Describes the goal (or shares a ChatGPT answer). Coach asks 4–6 questions. Gets a plan: 3 starting actions, why each matters, an honest timeline, a "test before you guess" step, red flags. Edits it, starts it. Takes day-0 photos. |
| Day 1–14 | The 3 actions are habits on home. Reminder + voice check-in cover them. Plan card: *"Hair Plan · Day 6 of 90 · 83% followed"*. |
| Day 14 | Adherence ≥ 80% → **level 2 unlocks**: one more action added, with its why. |
| Day 15 (worry) | Asks the plan: *"Losing more hair this week — failing?"* Gets an answer grounded in their own data: adherence, timeline, why early shedding happens, when the next checkpoint is. |
| Day 30 | **Checkpoint:** guided photo (ghost overlay of day 0), signal trend, adherence. Review: *continue / adjust*. |
| Missed 3 days | **Recovery mode:** plan shrinks to tiny versions for 3 days, then rebuilds. (v1.1) |
| Day 90 | **Results story:** before/after, adherence, signal trend. Shareable. Doctor PDF. (v1.1) |

## 5. Scope

### v1 (this branch)
- Create a plan from **a goal** (guided intake) or from **pasted advice** (text box).
- AI builds a structured plan; user **reviews and edits** before saving.
- Plan actions become **real habits** (existing `tasks`), so home, reminders, streaks and the
  voice check-in work with no extra code.
- **Levels:** 3 actions at level 1; next level unlocks after 14 days at ≥ 80% adherence.
- **Plan card** on home + **plan screen**: day N of M, adherence %, actions, timeline, next
  checkpoint, red flags, one-time steps (e.g. blood tests) as a checklist.
- **Checkpoints** (day 0 / 30 / 60 / 90): guided progress photos with ghost overlay, stored
  **on the phone only**; optional numeric signal (e.g. hairs on pillow), with a trend line.
- **Ask your plan:** in-plan Q&A grounded in the plan, adherence and timeline.
- Safety layer (section 10) and an eval suite (section 11).

### v1.1
- **Share into Grittt** from ChatGPT/Gemini (Android share target, needs a build).
- **Recovery mode** and **weekly auto-adjust** (swap or shrink an action the user keeps skipping).
- **Blood-report reading:** photo of a report → extracted values → plan adjusts.
- **Results story** share card (reuses `ShareCard`) and **doctor-ready PDF**.

### Later
- Plan **templates** (hair, skin, weight, sleep, gut, focus) — also SEO/marketing pages.
- **Plan circles:** anonymous groups on the same plan, shared adherence.
- **Outcome stats:** "people who followed ≥ 80% of this plan reported…".

### Not doing
- Diagnosing conditions, recommending medicines or doses, replacing a doctor.
- Storing progress photos on the server in v1 (privacy and cost).

## 6. Flows and screens

### 6.1 Entry points
- Home: a **"Start a plan"** card when the user has no active plan; plan card when they do.
- GRIND tab: a "Plans" row above challenges (plans are long-form, personal challenges).
- Voice check-in: if the user mentions a problem ("my hair is falling a lot"), the coach offers
  "Want me to build you a plan for that?" (v1.1 — voice is not shipped yet).

### 6.2 Create — two doors, one result
1. **"Describe your goal"** → free text ("hair fall and early greying").
2. **"I already have advice"** → paste text (v1); share sheet (v1.1).

Both lead to **intake**: 4–6 one-tap questions the AI picks for this goal (how long, sudden or
gradual, diet type, sleep, stress, family history, budget). Every question has "Skip".
Pasted advice still goes through intake — the advice is input, the user's situation decides
what to keep.

### 6.3 Review
A single scrollable screen, everything editable:
- **Title + duration** ("Hair Plan · 90 days").
- **Likely causes** to address (2–3 chips, with "why we think so").
- **Start with these 3** (level 1): name, when in the day, why, tiny version. Swap/remove/edit.
- **Coming later** (levels 2–3): greyed, "unlocks after 2 good weeks".
- **One-time steps:** e.g. "Get tested: ferritin, B12, vitamin D, thyroid (TSH)".
- **Timeline:** "Weeks 1–4: building the routine. Weeks 2–6: shedding may increase.
  Weeks 8–12: first visible change, if the causes were right."
- **What to measure:** the signal (optional) and checkpoint days.
- **See a doctor if:** red flags for this goal.
- Footer: "Not medical advice. Grittt helps you follow a routine; a doctor diagnoses."
- **Start plan** → creates habits, schedules checkpoints, opens day-0 photo capture.

### 6.4 Plan card (home)
`HAIR PLAN · DAY 23/90` · adherence ring `81%` · "Next checkpoint in 7 days" · tap → plan screen.
Uses the art kit (`Spot` + a glyph per goal family).

### 6.5 Plan screen
- Header: cover art, day N of M, adherence % (7-day and all-time), level.
- **Today:** the plan's actions with ticks (same component as home rows).
- **Timeline** with "you are here".
- **Checkpoints:** past (thumbnails + signal) and next.
- **One-time steps** checklist.
- **Ask your plan** input.
- Menu: edit plan, pause, end plan.

### 6.6 Checkpoint
1. Camera with a **ghost overlay** of the day-0 photo at 30% opacity, plus framing guides,
   so every photo has the same angle and light. One or two poses per goal
   (hair: top of head, hairline).
2. Signal entry if the plan has one ("Hairs on pillow this morning").
3. Review card: adherence since last checkpoint, signal trend, side-by-side photos.
4. Choice: **Continue** / **Adjust** (opens review with AI suggestions).

### 6.7 Ask your plan
A chat inside the plan screen. Each answer is grounded in: the plan, today's day number,
adherence, signal trend, timeline, and the user's recent check-in notes. It must:
- reassure **with their data**, not platitudes;
- point to the next checkpoint instead of judging early;
- escalate to "see a doctor" on red flags;
- never prescribe; never change the plan silently (it can *suggest* an adjust).

## 7. Data model (server)

New tables. Plan actions are ordinary `tasks` rows linked back to the plan, so everything that
already reads `tasks`/`habit_completions` keeps working.

```sql
CREATE TABLE plans (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         text NOT NULL,            -- "Hair Plan"
  goal_text     text NOT NULL,            -- what the user typed
  source        text NOT NULL,            -- 'goal' | 'pasted' | 'shared' | 'template'
  source_text   text,                     -- pasted advice, capped (8k chars)
  goal_family   text,                     -- 'hair' | 'skin' | 'weight' | ... (art, templates, stats)
  intake        jsonb NOT NULL DEFAULT '{}',  -- question → answer
  causes        jsonb NOT NULL DEFAULT '[]',  -- [{ label, why }]
  timeline      jsonb NOT NULL DEFAULT '[]',  -- [{ fromWeek, toWeek, text }]
  red_flags     jsonb NOT NULL DEFAULT '[]',  -- [string]
  signal        jsonb,                    -- { label, unit, direction: 'down'|'up', howTo } or null
  duration_days integer NOT NULL,         -- 30 | 60 | 90
  level         integer NOT NULL DEFAULT 1,
  status        text NOT NULL DEFAULT 'active', -- 'active' | 'paused' | 'completed' | 'ended'
  started_on    date NOT NULL,
  ended_at      timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON plans (user_id, status);

CREATE TABLE plan_actions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  level       integer NOT NULL,           -- unlocks at this level
  position    integer NOT NULL,
  kind        text NOT NULL,              -- 'daily' | 'weekly' | 'avoid' | 'once'
  name        text NOT NULL,
  when_text   text,                       -- "after brushing teeth"
  why         text NOT NULL,
  tiny        text,                       -- tiny version, for recovery mode
  days        jsonb,                      -- weekly: [0..6], 0 = Monday
  task_id     uuid REFERENCES tasks(id) ON DELETE SET NULL,  -- set once unlocked
  done_at     timestamptz                 -- for kind = 'once'
);

CREATE TABLE plan_checkpoints (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id      uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  day          integer NOT NULL,          -- 0, 30, 60, 90
  due_on       date NOT NULL,
  done_at      timestamptz,
  signal_value numeric,
  adherence    numeric,                   -- snapshot at the checkpoint, 0..1
  decision     text,                      -- 'continue' | 'adjust'
  note         text
);
-- Photos are NOT stored here in v1: they live on the phone, keyed by plan id + day.

CREATE TABLE plan_messages (               -- "Ask your plan"
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id    uuid NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  role       text NOT NULL,               -- 'user' | 'coach'
  text       text NOT NULL,
  flagged    text,                        -- 'red_flag' | 'crisis' | null
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS plan_id uuid REFERENCES plans(id) ON DELETE SET NULL;
```

**Adherence** is computed, not stored per day: for each day since `started_on`, the share of
that day's *unlocked, scheduled* plan actions with a `habit_completions` row (control-type
"avoid" actions count when not failed). Reported as 7-day and all-time.

**Photos** are saved with `expo-file-system` under `plans/<planId>/day-<n>-<pose>.jpg`.
Consequence: photos don't survive reinstall or a new phone. Acceptable for v1; v1.1 can add an
opt-in encrypted backup.

## 8. API

All under `/api/plans`, behind `requireAuth`. AI routes also behind `authedAiLimiter`.

| Method | Path | Does |
|---|---|---|
| POST | `/plans/intake` | `{ goalText, sourceText? }` → `{ goalFamily, questions[] }` (AI, ≤ 6 questions) |
| POST | `/plans/draft` | `{ goalText, sourceText?, intake }` → draft plan JSON (AI). Not saved. |
| POST | `/plans` | Save an edited draft → creates `plans`, `plan_actions`, level-1 `tasks`, checkpoints |
| GET | `/plans` | Active + past plans, with adherence |
| GET | `/plans/:id` | Full plan, actions, checkpoints, adherence series |
| PATCH | `/plans/:id` | Edit actions / pause / end |
| POST | `/plans/:id/checkpoints/:day` | `{ signalValue?, decision, note? }` |
| POST | `/plans/:id/level-up` | Server checks the rule, unlocks next level's actions as tasks |
| POST | `/plans/:id/ask` | `{ question }` → `{ answer, flagged? }` (AI, grounded) |

Level-up is checked server-side on `GET /plans/:id` and offered in the app; the user taps to
accept (unlocking a habit is a commitment, so it's never silent).

## 9. AI

Model: `gpt-4.1-mini` with strict JSON schema, as everywhere else. Three calls:

1. **Intake** (`/intake`): classify `goalFamily`, choose ≤ 6 questions from a per-family bank
   plus at most 2 custom ones. Cheap, fast.
2. **Draft** (`/draft`): produce the plan. Hard rules in the prompt *and* enforced in code:
   - exactly 3 level-1 actions, ≤ 3 per later level, ≤ 3 levels;
   - every action has `why` (one sentence) and a concrete `when_text`;
   - food suggestions default to the user's likely cuisine (from intake) and a budget option;
   - include `causes`, an honest `timeline`, `red_flags`, and at most one `signal`;
   - **no medicines, no supplement doses** (a "talk to a doctor about supplements" step is
     allowed); no diagnosis language ("you have…") — use "common causes include…";
   - when `sourceText` is given, prefer its actions, but drop unsafe ones and say so in a
     `dropped[]` field shown to the user ("We left out: minoxidil — talk to a dermatologist").
3. **Ask** (`/ask`): grounded answer; ≤ 120 words; must reference at least one of the user's
   own numbers when available; red-flag and crisis detection first.

Code-side guards (like the voice agent's `composeTurn`): clamp counts and lengths, strip
anything matching a medicine/dose pattern, force the disclaimer, never trust the model's
level numbering.

Cost per plan ≈ intake + draft ≈ 4–5k tokens ≈ **$0.003**; each "Ask" ≈ 2k tokens ≈ $0.001.

## 10. Safety and policy

- **Red flags → doctor, always** (per family; hair: sudden patchy loss, scalp pain or sores,
  loss with weight loss/fatigue/fever, loss after a new medication).
- **Crisis language** in Ask → the same fixed crisis reply the voice coach uses.
- **No medicines, no doses, no diagnosis.** Enforced in prompt *and* code.
- Disclaimer on review and plan screens: *"Not medical advice."*
- **Play policy:** this is a wellness/habit feature, not a medical device. Don't claim cures;
  store copy is "build a routine for…", never "treat hair fall".
- **Privacy:** photos never leave the phone in v1. Pasted advice and intake answers are stored
  (needed for Ask) and deleted with the plan. Data Safety form: add "health info — app
  functionality".

## 11. Quality: evals

Like `npm run eval:voice`, add `npm run eval:plans` (live model, ~1–2¢): ~20 goals across
families, plus pasted advice that contains unsafe items. Checks:
- exactly 3 level-1 actions; every action has why + when;
- no medicine/dose strings; unsafe pasted items appear in `dropped[]`;
- red flags present; timeline present; disclaimer present;
- Indian-food defaults when intake says vegetarian/Indian;
- Ask: references user data, escalates red flags, crisis reply on crisis text.
Rerun on any prompt change.

## 12. Measuring success

- **Activation:** plan started ÷ plan drafts (target ≥ 60%).
- **Follow-through:** share of plans with ≥ 70% adherence at day 14 (the core metric).
- **Checkpoint reach:** share of plans that complete the day-30 checkpoint.
- **Search replacement (proxy):** Ask questions per active plan per week.
- **Retention lift:** D30 retention of users with a plan vs without.

## 13. Build order (v1)

1. **Server:** migration (tables + `tasks.plan_id`), CRUD, adherence query, level-up rule. Tests.
2. **AI:** intake + draft prompts, schema, code guards, `eval:plans`. Iterate until green.
3. **App, create flow:** entry card → goal/paste → intake → review → start.
4. **App, living with it:** plan card, plan screen, adherence ring, level-up prompt.
5. **Checkpoints:** ghost-overlay camera (needs `expo-camera` → a new build), signal entry,
   side-by-side review.
6. **Ask your plan:** route + chat UI.
7. Polish with the art kit, empty/error states, analytics events, store copy.

Steps 1–4 are a usable plan feature on their own; 5–6 complete the USP.

## 14. Decisions (2026-10-07)

1. **Free.** Plans, Ask and checkpoints are free for everyone — no premium gating in v1.
2. **One active plan at a time.** Starting a new one asks to end or pause the current one.
3. **Ghost-overlay camera** for checkpoints (`expo-camera`, needs a new build).
4. **Default duration per family:** hair 90, skin 60, weight 90, sleep 30, gut 60, focus 30,
   other 60. The user can change it on the review screen.
5. **Plan habits do NOT count toward the daily discipline score.** They have their own
   adherence %. Any score or streak query over `tasks` must exclude `plan_id IS NOT NULL`.

## 15. Addendum (2026-10-07): Coach chat

Users shouldn't need ChatGPT at all. **Coach** (`app/coach.tsx`, server `routes/coach.ts`)
is an in-app chat for habits, sleep, food, fitness, skin/hair routines, stress, focus and quitting.

- **It knows the user:** profile, every active habit's last-14-day record and streak, and the
  running plan (day, % followed, actions, intake answers, timeline stage, next check-in, red flags).
- **Talk → plan in one tap:** coach replies can carry **Make this a plan** (opens plan creation
  with the goal and the reply as source, `source: 'coach'`) or **Add to my plan** (opens the
  import checklist on the plan screen, pre-read). Code decides which offers are possible.
- **Safety:** crisis language is caught by a pattern before any model call (model is the backup)
  → fixed caring reply; no doses and no "take/apply <medicine or supplement>" (one rewrite, then
  the sentence is removed); plain text; stays a habits coach and declines off-topic requests.
- **Cost guard (it's free):** per-user AI limiter + 30 messages per rolling 24h.
- **History** is stored on the server (last 60 shown; the coach sees the last 12), with Clear.
- Entry points: AI hub card (opened by the AI button on home/Fuel/You/Grind), plan screen.
- Tests: `npm run test:coach`, live `npm run eval:coach` (10 conversations).
- "Ask your plan" (§6.7) is delivered by this chat rather than a separate screen.
