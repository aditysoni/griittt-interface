// What the reminders say. Kept apart from the scheduling so the voice can be
// tuned without touching timing logic. Every line is in the user's coaching tone.

export type Tone = 'soft' | 'bal' | 'hard';
export type Line = { title: string; body: string };

/** The normal daily nudge — the user is active, this is just today's prompt. */
const DAILY: Record<Tone, ((n: string) => Line)[]> = {
  soft: [
    n => ({ title: `Hey ${n || 'there'}`, body: "Got a minute? Let's log today." }),
    () => ({ title: 'How was today?', body: 'Even a rough day counts. Tap to check in.' }),
    () => ({ title: 'Small wins add up', body: 'Take 60 seconds to log what you did today.' }),
    () => ({ title: 'Quick check-in', body: "Log today and see your score move. You've got this." }),
    () => ({ title: 'Proud of you for showing up', body: "Now let's get today on the board." }),
  ],
  bal: [
    n => ({ title: `60 seconds${n ? ', ' + n : ''}`, body: 'Log today before it slips away.' }),
    () => ({ title: 'How did today go?', body: 'Tap to log it. Takes a minute.' }),
    () => ({ title: "Day's not done until it's logged", body: 'Your score is waiting on today.' }),
    () => ({ title: 'Did you show up today?', body: 'Log it while you still remember.' }),
    () => ({ title: 'Quick one', body: 'One minute now keeps your streak honest.' }),
  ],
  hard: [
    n => ({ title: n ? `${n}. Log it.` : 'Log it.', body: 'Now. 60 seconds. No excuses.' }),
    () => ({ title: 'Discipline is boring', body: 'Do it anyway. Log today.' }),
    () => ({ title: "You said you'd show up", body: 'Prove it. Log today.' }),
    () => ({ title: 'No one is coming to do this for you', body: 'Open the app. Log today.' }),
    () => ({ title: 'Clock is ticking', body: "Today counts only if it's logged." }),
  ],
};

/**
 * Lines for someone who hasn't opened the app for a while. These only ever fire
 * if the app stayed closed — every open reschedules from scratch — so they can
 * acknowledge the gap honestly. They get gentler and rarer, never naggier.
 */
const COMEBACK: Record<number, Record<Tone, Line>> = {
  2: {
    soft: { title: 'Missed you yesterday', body: "No stress. Let's pick it back up today." },
    bal:  { title: 'Missed you yesterday', body: 'One day off is fine. Two is a pattern. Log today.' },
    hard: { title: 'You skipped yesterday', body: "Don't make it two. Log today." },
  },
  3: {
    soft: { title: 'Your habits are waiting', body: 'Pick just one and log it. That counts.' },
    bal:  { title: 'Your habits are waiting', body: 'Pick one. Just one. Log it.' },
    hard: { title: 'Three days gone', body: 'Restart now, while it still costs you little.' },
  },
  5: {
    soft: { title: 'Still here for you', body: 'Starting again is the hardest part. 60 seconds.' },
    bal:  { title: 'Five days out', body: 'A restart takes 60 seconds. No judgement.' },
    hard: { title: 'Five days. Enough.', body: 'Open the app and start again.' },
  },
  7: {
    soft: { title: "It's been a week", body: 'Whenever you are ready, your progress is saved.' },
    bal:  { title: "It's been a week", body: 'Come back for one minute. That is all it takes.' },
    hard: { title: 'A week off', body: 'The version of you that started this is waiting.' },
  },
  10: {
    soft: { title: "We'll stop nudging", body: 'This is our last reminder. Your progress is saved for when you come back.' },
    bal:  { title: "We'll stop nudging", body: "Last reminder from us. Everything's saved when you're ready." },
    hard: { title: 'Last reminder', body: "We won't ask again. You know where to find us." },
  },
};

/** Sent the evening a real streak would otherwise break at midnight. */
export function streakLine(tone: Tone, habit: string, streak: number): Line {
  const h = habit.trim();
  if (tone === 'soft') return { title: `${streak}-day streak on the line`, body: `${h} is still open today. You can still keep it going.` };
  if (tone === 'hard') return { title: `${streak} days. Gone at midnight.`, body: `${h}. Get it done and log it.` };
  return { title: `Your ${streak}-day streak ends at midnight`, body: `${h} isn't logged yet. Still time.` };
}

/** The line for a given day ahead (0 = today). Rotates by date so it varies day to day. */
export function lineFor(dayAhead: number, date: Date, tone: Tone, firstName: string): Line {
  if (dayAhead >= 2) return (COMEBACK[dayAhead] ?? COMEBACK[10])[tone];
  const pool = DAILY[tone];
  const dayOfYear = Math.floor((date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86_400_000);
  return pool[dayOfYear % pool.length](firstName);
}

/** Which days ahead get a reminder: daily while active, then backing off. */
export const SCHEDULE_DAYS = [0, 1, 2, 3, 5, 7, 10];
