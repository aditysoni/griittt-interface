// Builds assets/data/exercises.json, the exercise catalogue shipped in the app.
//
// Source: free-exercise-db (https://github.com/yuhonas/free-exercise-db), released
// into the public domain under the Unlicense, so Grittt can use, change and ship it
// freely. We pin one commit so the catalogue (and the photo URLs built from it in
// lib/exercises.ts) never shift under us; bump SOURCE_SHA there and here together.
//
// Usage:
//   1. Download dist/exercises.json from the repo at SOURCE_SHA.
//   2. node scripts/exercises/build.mjs /path/to/exercises.json
//
// Output keeps only what the app shows, with short keys to keep the bundle small.
// Keep the key list in sync with the `Exercise` type in lib/exercises.ts.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOURCE_SHA = 'a304abf2afcf2d2e89db658431f2a1ae52b5ebf1';

const src = process.argv[2];
if (!src) {
  console.error('usage: node scripts/exercises/build.mjs <path to free-exercise-db exercises.json>');
  process.exit(1);
}

const raw = JSON.parse(readFileSync(src, 'utf8'));
const out = raw
  .map(e => ({
    id: e.id,
    name: e.name.trim(),
    level: e.level,                       // beginner | intermediate | expert
    equipment: e.equipment ?? 'other',     // barbell, dumbbell, body only, ...
    category: e.category,                  // strength, stretching, cardio, ...
    primary: e.primaryMuscles ?? [],
    secondary: e.secondaryMuscles ?? [],
    steps: (e.instructions ?? []).map(s => s.trim()).filter(Boolean),
    images: e.images ?? [],                // paths relative to the repo's exercises/ folder
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const here = dirname(fileURLToPath(import.meta.url));
const dest = resolve(here, '../../assets/data/exercises.json');
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, JSON.stringify(out));
console.log(`wrote ${out.length} exercises → ${dest}`);
