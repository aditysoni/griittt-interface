// Exercise catalogue: 897 exercises from free-exercise-db (public domain,
// Unlicense), shipped in the app as assets/data/exercises.json so the library
// works offline and searches instantly. Regenerate with scripts/exercises/build.mjs.

export type Exercise = {
  id: string;
  name: string;
  level: 'beginner' | 'intermediate' | 'expert';
  equipment: string;
  category: string;
  primary: string[];
  secondary: string[];
  steps: string[];
  /** Paths relative to the dataset's exercises/ folder. [0] = start position, [1] = end. */
  images: string[];
};

// Same commit as scripts/exercises/build.mjs. jsDelivr serves GitHub content from
// a CDN; pinning the commit means these URLs never change. Point this at our own
// host (e.g. https://grittt.online/exercise-media/) if we ever self-host the photos.
const SOURCE_SHA = 'a304abf2afcf2d2e89db658431f2a1ae52b5ebf1';
const MEDIA_BASE = `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@${SOURCE_SHA}/exercises/`;

export const imageUrl = (path: string) => MEDIA_BASE + path;

let cache: Exercise[] | null = null;
let byId: Map<string, Exercise> | null = null;

/** Loaded on first use, not at app start: the file is ~800 KB of JSON. */
export function allExercises(): Exercise[] {
  if (!cache) cache = require('../assets/data/exercises.json') as Exercise[];
  return cache;
}

export function getExercise(id: string): Exercise | undefined {
  if (!byId) byId = new Map(allExercises().map(e => [e.id, e]));
  return byId.get(id);
}

// ── Filters ─────────────────────────────────────────────────────────────────
// Body-part chips group the dataset's 17 muscles the way people think about
// training. Cardio and Stretch filter by category instead, since those
// exercises are about the activity more than one muscle.

export type BodyFilter = {
  key: string;
  label: string;
  muscles?: string[];
  category?: string;
};

export const BODY_FILTERS: BodyFilter[] = [
  { key: 'all', label: 'All' },
  { key: 'chest', label: 'Chest', muscles: ['chest'] },
  { key: 'back', label: 'Back', muscles: ['lats', 'middle back', 'lower back', 'traps'] },
  { key: 'shoulders', label: 'Shoulders', muscles: ['shoulders', 'neck'] },
  { key: 'arms', label: 'Arms', muscles: ['biceps', 'triceps', 'forearms'] },
  { key: 'legs', label: 'Legs', muscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'] },
  { key: 'core', label: 'Core', muscles: ['abdominals'] },
  { key: 'cardio', label: 'Cardio', category: 'cardio' },
  { key: 'stretch', label: 'Stretch', category: 'stretching' },
];

export type EquipFilter = { key: string; label: string; values?: string[] };

export const EQUIP_FILTERS: EquipFilter[] = [
  { key: 'any', label: 'Any equipment' },
  { key: 'body', label: 'Bodyweight', values: ['body only'] },
  { key: 'dumbbell', label: 'Dumbbell', values: ['dumbbell'] },
  { key: 'barbell', label: 'Barbell', values: ['barbell', 'e-z curl bar'] },
  { key: 'machine', label: 'Machine', values: ['machine'] },
  { key: 'cable', label: 'Cable', values: ['cable'] },
  { key: 'kettlebell', label: 'Kettlebell', values: ['kettlebells'] },
  { key: 'bands', label: 'Bands', values: ['bands'] },
  { key: 'other', label: 'Other', values: ['other', 'foam roll', 'medicine ball', 'exercise ball'] },
];

// ── Popular ─────────────────────────────────────────────────────────────────
// What the library opens on. Most of the 897 are variations nobody looks for
// ("Squat with Plate Movers"); these are the moves most people actually do,
// in roughly the order a beginner would look for them within each body part.
export const POPULAR_IDS: string[] = [
  // chest
  'Barbell_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press', 'Pushups', 'Incline_Dumbbell_Press',
  'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Dumbbell_Flyes', 'Cable_Crossover', 'Dips_-_Chest_Version',
  // back
  'Pullups', 'Wide-Grip_Lat_Pulldown', 'Chin-Up', 'Bent_Over_Barbell_Row', 'One-Arm_Dumbbell_Row',
  'Seated_Cable_Rows', 'Barbell_Deadlift', 'Hyperextensions_Back_Extensions', 'Barbell_Shrug',
  // shoulders
  'Dumbbell_Shoulder_Press', 'Barbell_Shoulder_Press', 'Side_Lateral_Raise', 'Front_Dumbbell_Raise',
  'Arnold_Dumbbell_Press', 'Reverse_Flyes', 'Face_Pull',
  // arms
  'Dumbbell_Bicep_Curl', 'Barbell_Curl', 'Hammer_Curls', 'Preacher_Curl', 'Triceps_Pushdown',
  'Bench_Dips', 'Dumbbell_One-Arm_Triceps_Extension', 'Close-Grip_Barbell_Bench_Press', 'Lying_Triceps_Press',
  // legs
  'Barbell_Squat', 'Bodyweight_Squat', 'Goblet_Squat', 'Leg_Press', 'Romanian_Deadlift', 'Dumbbell_Lunges',
  'Bodyweight_Walking_Lunge', 'Split_Squats', 'Leg_Extensions', 'Lying_Leg_Curls', 'Barbell_Hip_Thrust',
  'Barbell_Glute_Bridge', 'Standing_Calf_Raises', 'Kettlebell_One-Legged_Deadlift', 'One-Arm_Kettlebell_Swings',
  // core
  'Plank', 'Crunches', 'Hanging_Leg_Raise', 'Russian_Twist', 'Mountain_Climbers', 'Ab_Roller', 'Cable_Crunch',
  // cardio
  'Running_Treadmill', 'Walking_Treadmill', 'Bicycling_Stationary', 'Rowing_Stationary', 'Rope_Jumping',
  'Jumping_Jacks', 'Burpees',
];
const popularRank = new Map(POPULAR_IDS.map((id, i) => [id, i]));
export const isPopular = (id: string) => popularRank.has(id);

export type Level = 'any' | Exercise['level'];
export const LEVEL_FILTERS: { key: Level; label: string }[] = [
  { key: 'any', label: 'Any level' },
  { key: 'beginner', label: 'Beginner' },
  { key: 'intermediate', label: 'Intermediate' },
  { key: 'expert', label: 'Expert' },
];

/** The Strength tab's body parts → this library's body filters. */
export const bodyFilterFor = (strengthPart?: string | null): string => {
  if (!strengthPart) return 'all';
  if (strengthPart === 'biceps' || strengthPart === 'triceps') return 'arms';
  if (strengthPart === 'abs') return 'core';
  return BODY_FILTERS.some(f => f.key === strengthPart) ? strengthPart : 'all';
};

const norm = (s: string) => s.toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();

export type SearchOptions = {
  query: string;
  body: BodyFilter;
  equip: EquipFilter;
  level: Level;
  /** Only the popular set (ignored while there's a search query). */
  popularOnly: boolean;
};

/**
 * Filter by body part, equipment and level, then rank by the search text:
 * name starts with the query > a word in the name does > every word appears
 * somewhere (name, muscles or equipment). Within a rank, popular moves come
 * first, so "press" leads with Bench Press rather than an obscure variation.
 * With no query, popular-only keeps the curated order; otherwise A–Z.
 */
export function searchExercises({ query, body, equip, level, popularOnly }: SearchOptions): Exercise[] {
  const q = norm(query);
  const words = q ? q.split(' ') : [];
  const onlyPopular = popularOnly && !words.length;
  const out: { e: Exercise; rank: number }[] = [];

  for (const e of allExercises()) {
    if (onlyPopular && !popularRank.has(e.id)) continue;
    if (body.muscles && !e.primary.some(m => body.muscles!.includes(m))) continue;
    if (body.category && e.category !== body.category) continue;
    if (equip.values && !equip.values.includes(e.equipment)) continue;
    if (level !== 'any' && e.level !== level) continue;
    if (!words.length) { out.push({ e, rank: onlyPopular ? popularRank.get(e.id)! : 0 }); continue; }

    const name = norm(e.name);
    const hay = `${name} ${e.primary.join(' ')} ${e.secondary.join(' ')} ${e.equipment}`;
    // The dataset spells things both ways ("Pullups", "Pull-Up"), so a word also
    // matches with spaces removed: "pullup" finds "Band Assisted Pull-Up".
    const compact = hay.replace(/ /g, '');
    if (!words.every(w => hay.includes(w) || compact.includes(w))) continue;
    const rank =
      name.startsWith(q) ? 0
      : (` ${name}`).includes(` ${q}`) ? 1
      : name.includes(q) || name.replace(/ /g, '').includes(q.replace(/ /g, '')) ? 2
      : e.primary.some(m => m.includes(q)) ? 3   // "glutes": main muscle first...
      : 4;                                        // ...then where it's secondary
    out.push({ e, rank: rank * 2 + (popularRank.has(e.id) ? 0 : 1) });
  }
  // Array.sort is stable, so equal ranks keep the catalogue's A–Z order.
  return out.sort((a, b) => a.rank - b.rank).map(x => x.e);
}

/**
 * Alternatives for an exercise: same main muscle and type, popular and
 * easier ones first, so "no barbell?" leads somewhere sensible.
 */
export function similarExercises(e: Exercise, limit = 4): Exercise[] {
  const main = e.primary[0];
  if (!main) return [];
  const lv = { beginner: 0, intermediate: 1, expert: 2 } as const;
  // Movement words ("press", "row", "pull up"), not equipment, decide what counts as similar.
  const GENERIC = new Set(['barbell', 'dumbbell', 'cable', 'machine', 'kettlebell', 'band', 'bands', 'with', 'and', 'the', 'one', 'arm', 'grip', 'medium', 'wide', 'close']);
  const moveWords = (n: string) => new Set(norm(n).replace(/s\b/g, '').split(' ').filter(w => w.length > 2 && !GENERIC.has(w)));
  const mine = moveWords(e.name.replace(/pull ?ups?|chin ?ups?/i, 'pullup'));
  return allExercises()
    .filter(x => x.id !== e.id && x.category === e.category && x.primary[0] === main && x.images.length > 0)
    .map(x => {
      const theirs = moveWords(x.name.replace(/pull ?ups?|chin ?ups?/i, 'pullup'));
      const shares = [...theirs].some(w => mine.has(w));
      return {
        x,
        score: (shares ? 0 : 6) + (popularRank.has(x.id) ? 0 : 5) + (x.equipment !== e.equipment ? 0 : 2) + lv[x.level],
      };
    })
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map(s => s.x);
}

// ── Display helpers ─────────────────────────────────────────────────────────

const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());

export const muscleLabel = (m: string) => titleCase(m === 'abdominals' ? 'abs' : m);

export function equipmentLabel(eq: string): string {
  if (eq === 'body only') return 'Bodyweight';
  if (eq === 'e-z curl bar') return 'EZ bar';
  if (eq === 'kettlebells') return 'Kettlebell';
  return titleCase(eq);
}

export const levelLabel = (l: Exercise['level']) => titleCase(l);

/** The Strength tab's body part for a library exercise (what a session is filed under). */
export function strengthPartOf(e: Exercise): 'chest' | 'back' | 'shoulders' | 'legs' | 'biceps' | 'triceps' | 'abs' | 'cardio' {
  if (e.category === 'cardio') return 'cardio';
  const m = e.primary[0] ?? '';
  if (m === 'chest') return 'chest';
  if (['lats', 'middle back', 'lower back', 'traps'].includes(m)) return 'back';
  if (['shoulders', 'neck'].includes(m)) return 'shoulders';
  if (['biceps', 'forearms'].includes(m)) return 'biceps';
  if (m === 'triceps') return 'triceps';
  if (m === 'abdominals') return 'abs';
  return 'legs';
}

/** Popular exercises for a body filter key (as used by the library chips). */
export function popularFor(bodyKey: string): Exercise[] {
  const body = BODY_FILTERS.find(f => f.key === bodyKey) ?? BODY_FILTERS[0];
  return searchExercises({ query: '', body, equip: EQUIP_FILTERS[0], level: 'any', popularOnly: true });
}
