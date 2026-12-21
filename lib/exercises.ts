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

const norm = (s: string) => s.toLowerCase().replace(/[-_/]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Filter by body part and equipment, then rank by the search text: name
 * starts with the query > a word in the name does > every word appears
 * somewhere (name, muscles or equipment). An empty query keeps A–Z order.
 */
export function searchExercises(query: string, body: BodyFilter, equip: EquipFilter): Exercise[] {
  const q = norm(query);
  const words = q ? q.split(' ') : [];
  const out: { e: Exercise; rank: number }[] = [];

  for (const e of allExercises()) {
    if (body.muscles && !e.primary.some(m => body.muscles!.includes(m))) continue;
    if (body.category && e.category !== body.category) continue;
    if (equip.values && !equip.values.includes(e.equipment)) continue;
    if (!words.length) { out.push({ e, rank: 0 }); continue; }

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
    out.push({ e, rank });
  }
  // Array.sort is stable, so equal ranks keep the catalogue's A–Z order.
  return out.sort((a, b) => a.rank - b.rank).map(x => x.e);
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
