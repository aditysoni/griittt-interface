import type { GlyphName, Tier } from '../art/glyphs';

/**
 * Streak badges and level medals — pure logic, no UI, so the YOU tab, the
 * Mirror and the share card all agree on what a user has earned.
 *
 * Badges are judged against the BEST streak, not the current one: a badge
 * once earned stays earned even after the streak breaks.
 */

export type StreakMilestone = {
  days: number;
  name: string;
  glyph: GlyphName;
  tier: Tier;
};

export const STREAK_MILESTONES: readonly StreakMilestone[] = [
  { days: 3,   name: 'SPARK',      glyph: 'flame',  tier: 'bronze' },
  { days: 7,   name: 'ONE WEEK',   glyph: 'bolt',   tier: 'bronze' },
  { days: 14,  name: 'FORTNIGHT',  glyph: 'star',   tier: 'silver' },
  { days: 30,  name: 'IRON MONTH', glyph: 'shield', tier: 'silver' },
  { days: 60,  name: 'UNBROKEN',   glyph: 'trophy', tier: 'gold' },
  { days: 100, name: 'CENTURION',  glyph: 'crown',  tier: 'elite' },
];

/** True once `best` has reached this milestone. */
export function isMilestoneEarned(m: StreakMilestone, best: number): boolean {
  return best >= m.days;
}

/** All milestones reached by `best`, lowest first. */
export function earnedMilestones(best: number): StreakMilestone[] {
  return STREAK_MILESTONES.filter(m => best >= m.days);
}

/** The highest milestone reached by `best`, or null if none yet. */
export function earnedMilestone(best: number): StreakMilestone | null {
  const earned = earnedMilestones(best);
  return earned.length ? earned[earned.length - 1] : null;
}

/** The first milestone `best` hasn't reached, or null when all are earned. */
export function nextMilestone(best: number): StreakMilestone | null {
  return STREAK_MILESTONES.find(m => best < m.days) ?? null;
}

/**
 * Days of the CURRENT streak still needed to earn the next badge. Uses the
 * current streak (not best) because that's the run that has to get there.
 */
export function daysToNextMilestone(current: number, best: number): number | null {
  const next = nextMilestone(best);
  return next ? Math.max(0, next.days - current) : null;
}

/**
 * Current and best streak from a day-by-day score series (oldest first, the
 * last entry is today). A day counts when its score is > 0. Today counts if
 * it's already logged, but an unlogged today doesn't break the streak — the
 * day isn't over yet.
 */
export function streakFromScores(scores: number[]): { current: number; best: number } {
  let best = 0, run = 0;
  for (const v of scores) {
    run = v > 0 ? run + 1 : 0;
    if (run > best) best = run;
  }
  let current = 0;
  const last = scores.length - 1;
  for (let i = scores[last] > 0 ? last : last - 1; i >= 0 && scores[i] > 0; i--) current++;
  return { current, best: Math.max(best, current) };
}

/**
 * Level medals: Strength and Fuel share a 12-step ladder (Starter … Mythic,
 * levelIndex 0–11), three levels per metal.
 */
export function tierForLevel(levelIndex: number): Tier {
  if (levelIndex >= 9) return 'elite';
  if (levelIndex >= 6) return 'gold';
  if (levelIndex >= 3) return 'silver';
  return 'bronze';
}
