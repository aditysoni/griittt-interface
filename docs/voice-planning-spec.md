# Voice planning — "say your day, we'll set it up"

**Status:** built on `feat/voice` (both repos), **not shipped**. Gated behind
`GRITTT_VOICE=1` (`app.config.js`) so production builds keep `RECORD_AUDIO` blocked — see
[Sequencing](#sequencing). Decided 2026-09-24:

- **Scope: log AND create.** One mic. `POST /api/ai/voice` returns `logs` (today's
  outcome for an existing habit: `done` / `resisted` / `slipped`, with a spoken count) and
  `creates` (new habits). Route is `/voice`, not `/parse-plan`.
- **"Tomorrow I'll…" → a recurring habit.** No single-day tasks (open question 1).
- **Days are 0=Mon … 6=Sun**, the convention `task.days` already uses (`habits.ts` `dowNum`).
  The `0=Sun` note in the contract below was wrong.
- **No `category` field.** `Task.category` holds `build`/`control`; the ten themed
  categories aren't stored on tasks.
- Tap the mic to open the sheet (it starts listening at once, stops on a pause), instead of
  hold-to-talk.

The user holds a mic button and says what they intend to do. The app turns that into
habits on their INDEX screen. One sentence in, a configured day out.

> "Tomorrow I'm hitting the gym, reading for half an hour, no sugar, and I want to
> get down to five cigarettes."

becomes four habits — three matched to existing presets, one custom — with impact
scores, a count target, and a `why_started` pulled from how they said it.

---

## Sequencing

**Ship v1 to production first.** This feature needs `RECORD_AUDIO`, which `app.json`
currently *blocks* on purpose:

```json
"permissions": [],
"blockedPermissions": ["android.permission.RECORD_AUDIO"]
```

That block was added to avoid an unjustified-permission flag in review. Re-introducing a
sensitive permission — plus a changed Data Safety declaration — while a production-access
application is under review invites exactly the scrutiny it was removed to avoid.

Build this as **1.1**, right after production access is granted. It is also a far better
marketing beat as an update than buried in a first release.

---

## UX flow

```
INDEX ──(hold mic FAB)──> listening ──> transcript ──> parsed preview ──> confirm ──> habits created
                              │                              │
                              └── cancel                     └── edit / drop any chip
```

1. **Listening.** Live partial transcript on screen. Waveform or the existing lime pulse.
   Release to stop, or auto-stop on ~2s silence.
2. **Transcript.** Shown verbatim and **editable as text**. Speech recognition will
   mishear things; let them fix the sentence rather than fight the parsed output.
3. **Preview.** Parsed habits as chips: name, BUILD/CONTROL, impact, count target,
   schedule. Each is editable and droppable. Matched presets show their icon so it is
   obvious the app understood "cigarettes" as the tracked vice, not a new habit.
4. **Confirm.** Only now does anything get written.

### The one non-negotiable rule

**Never auto-commit.** Voice → LLM will misfire, and "no sugar" could plausibly parse as a
BUILD habit instead of CONTROL. If that silently writes into the discipline score, we have
corrupted the single number the whole product rests on — and the user will trust it less
than if they had just typed. The magic is in *not having to type*, not in skipping review.

The existing manual add-habit flow stays exactly as it is. This is an additional entry
point, never a replacement.

---

## Stage 1 — speech to text

**Decision: on-device.** Use `expo-speech-recognition` (wraps Android `SpeechRecognizer`
and iOS `SFSpeechRecognizer`).

| | On-device (chosen) | Upload to Whisper |
|---|---|---|
| Audio leaves the device | No | Yes |
| Data Safety burden | Light — no audio *collected* | Heavy — audio collection + shared with OpenAI |
| Accuracy on Indian English | Adequate | Better |
| Cost | Free | Per-minute |
| Works offline | Mostly | No |

On-device wins on the thing that actually matters here: we can declare that audio is
processed on the device and never collected. Only the resulting **text** reaches our
server. Given the permission history above, that is the difference between a light
declaration and a hard conversation with review.

Revisit Whisper only if real-world transcription accuracy proves unusable — and if so,
treat the Data Safety change as its own piece of work.

### Permissions

```jsonc
// app.json
"android": {
  "permissions": ["android.permission.RECORD_AUDIO"],
  "blockedPermissions": []          // remove RECORD_AUDIO from the block list
},
"ios": {
  "infoPlist": {
    "NSMicrophoneUsageDescription": "Allow Grittt to use your microphone so you can speak your plan instead of typing it.",
    "NSSpeechRecognitionUsageDescription": "Allow Grittt to turn what you say into habits on your dashboard."
  }
}
```

Request the permission **at the moment the user first taps the mic**, never at launch.
A cold-start mic prompt reads as spyware.

---

## Stage 2 — text to structured habits

One `gpt-4.1-mini` call, same model as the other 11 AI call sites. Structured output
against a strict schema.

### Output contract

Mirrors the `tasks.create` payload in `lib/api.ts` exactly, so the client can post
confirmed items with no translation layer:

```ts
type ParsedHabit = {
  /** Display name. MUST reuse a preset name verbatim when one matches. */
  name: string;
  /** 'build' = something they add. 'control' = something they refuse. */
  kind: 'build' | 'control';
  /** 1–10 impact, becomes Task.score. */
  score: number;
  /** One of the ten known categories, or null. */
  category: string | null;
  /** 0=Sun..6=Sat. null = every day. */
  days: number[] | null;
  /** True when they named a number to keep under or hit. */
  trackCount: boolean;
  /** Unit for the count. Reuse the preset's unit when matched. */
  countUnit: string | null;
  /** The number they said, if any. Not persisted on Task — shown in preview. */
  targetCount: number | null;
  /** Their own reason, in their words, when they gave one. */
  whyStarted: string | null;
  /** A smaller fallback version, for the recovery-nudge flow. */
  tinyVersion: string | null;
  /** Which preset this matched, or null for a custom habit. Drives the preview icon. */
  matchedPreset: string | null;
  /** 0–1. Below 0.6, the preview flags it for review. */
  confidence: number;
};

type ParseResult = {
  habits: ParsedHabit[];
  /** Anything said that wasn't actionable, so the UI can say "I ignored this". */
  unparsed: string[];
};
```

### Vocabulary the model must map onto

Pass these in the prompt. Matching an existing name is the difference between a clean
dashboard and three near-duplicate "cigarette" habits.

- **`CONTROL_PRESETS`** (`lib/api.ts`) — Cigarettes `cigs`, Alcohol `drinks`,
  Masturbation `times`, Instagram / Reels `minutes`, Gambling `sessions`,
  Junk Food `times`, Social Media `minutes`, Caffeine `cups`
- **`BUILD_RECS`** (`app/(auth)/onboarding.tsx`) — Go to the gym, Morning run,
  Wake up at 5am, Hit protein target, Drink 3L water, Read 30 minutes,
  Meditate 10 min, Cold shower, Journal 1 page
- **`BREAK_RECS`** — No smoking, No alcohol, No porn, No masturbation, No junk food,
  No social media, No sugar, No phone in bed
- **Categories** (`components/theme.ts`) — health, fitness, mental, productivity,
  learning, social, nutrition, sleep, finance, creativity

Also pass **the user's existing habits**. If they already track "Go to the gym", saying
"gym tomorrow" must resolve to the habit they have, not a second one. This is the highest
value input in the whole prompt.

### Prompt rules that matter

1. **Reuse before invent.** Match a preset or an existing habit if the intent is the same,
   even when the wording differs ("smokes" → `Cigarettes`).
2. **BUILD vs CONTROL is about direction, not grammar.** "No sugar" and "cut down on
   sugar" are both CONTROL. "More protein" is BUILD. Getting this wrong is the most
   damaging failure mode, since the two score differently.
3. **Score by real cost.** The onboarding recs already encode this — quitting smoking is 9,
   drinking water is 3. Anchor new habits against those, don't hand out 5s.
4. **Never invent a number.** `targetCount` is null unless they said a number.
5. **Quote them for `whyStarted`.** Their phrasing, not a paraphrase.
6. **Put anything ambiguous in `unparsed`** rather than guessing. A habit the user has to
   delete is worse than one they have to add.

---

## Stage 3 — server route

```
POST /api/ai/parse-plan
```

Lives in `src/routes/ai.ts` alongside `/food-coach`, `/workout`, `/snap-track`.

```ts
router.post('/parse-plan', requireAuth, authedAiLimiter, async (req, res) => { … })
```

- **`requireAuth`** — this one is authenticated, unlike `/api/future-mirror`.
- **`authedAiLimiter`** — already exists in `src/middleware/rateLimit.ts`. 60/hour keyed by
  user id. Do not omit it; every call here spends OpenAI credits.
- **Input:** `{ transcript: string }`, zod-validated, **cap the transcript length**
  (~1500 chars). It arrives from a client and lands in a prompt.
- **Output:** `ParseResult`.
- The route only *parses*. Creating habits stays on the existing `POST /tasks`, called by
  the client after the user confirms. Keeping parse and write separate is what makes the
  confirm step real rather than decorative.

---

## Play Store compliance

Do all of this **before** submitting the build with the mic in it.

| Item | Change |
|---|---|
| **Permissions** | `RECORD_AUDIO` moves from `blockedPermissions` to `permissions` |
| **Data Safety** | Declare microphone use. Since STT is on-device: audio is **not collected** and **not shared**. Do not tick audio collection — it would be untrue and invites questions we cannot answer well. |
| **Data Safety (text)** | The transcript *is* sent to OpenAI as a processor. The existing "shared with OpenAI" declaration already covers app-activity text; confirm the wording stretches to it. |
| **Content rating** | Re-check the questionnaire. Mic input alone shouldn't move the rating, but the form must be re-submitted after any change. |
| **Store listing** | Worth a line in the full description — "speak your plan" is a differentiator. Short description is at 80/80, so it cannot grow. |
| **Permission rationale** | Play asks why a sensitive permission is needed. Answer: on-device speech-to-text so users can add habits by voice. Keep it one sentence and literally true. |

---

## Failure modes

| Failure | Handling |
|---|---|
| Permission denied | Fall back to the existing manual add-habit sheet. Never a dead end. |
| STT unavailable on device | Hide the mic FAB entirely rather than showing a button that errors. |
| Empty / inaudible transcript | "Didn't catch that" + retry. Do not call the model on empty input. |
| Model returns nothing actionable | Show the transcript with "couldn't find any habits in that" and offer manual entry. |
| Low confidence (`< 0.6`) | Render the chip in a warning state; still require a tap to accept. |
| Rate limited (429) | Surface the `retryAfterSeconds` from the limiter, don't show a generic error. |
| Duplicate of an existing habit | Preview shows "already tracking this" and offers to log against it instead of creating. |

---

## Testing

- **A fixture set of transcripts → expected `ParseResult`.** Roughly 30 phrasings covering
  BUILD/CONTROL confusion, counts, schedules ("weekdays only"), multi-habit sentences,
  and pure noise. This is the only way to change the prompt later without regressing.
- **Accents.** Test with the accents of the actual user base, not just clean US English.
  This is the most likely reason the feature feels broken in the field.
- **The duplicate case.** A user who already tracks the gym saying "gym tomorrow" must not
  end up with two gym habits. Easy to get wrong, very visible when it happens.

---

## Why this fits Grittt

Onboarding currently asks people to pick from lists. Voice turns setup into a
conversation, and "tell it your day, it builds your score" is a stronger hook than
"check these boxes."

It also composes with `coachingTone`. Someone who chose **No mercy** saying *"I'll
probably skip the gym tomorrow"* is a genuinely interesting thing for the app to have an
opinion about — the parse could surface it in `unparsed` and let the coach respond.

Worth a scene in the launch film once it ships.

---

## Open questions

1. **Tomorrow vs today.** "Tomorrow I'll…" implies scheduling ahead, but habits are
   recurring, not dated. Does a spoken plan create recurring habits, or one-off tasks for a
   date? The `Task` model has `days` and `start_date` but no notion of a single-day intent.
   **This needs deciding before any code is written.**
2. **Editing existing habits by voice** — "make the gym daily instead of three times" — is
   a different and harder problem. Out of scope for 1.1.
3. **Logging by voice** ("I smoked three today") is arguably more valuable day-to-day than
   *setup* by voice, and reuses this whole pipeline against `POST /habits/:name/completions`.
   Consider whether that should actually be v1 of the feature instead.
