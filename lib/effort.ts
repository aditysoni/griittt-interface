// "How hard was it?" for a gym workout. Saved as the log's intensity (0–10),
// which is half of the session's strength score on the server.

export type EffortKey = 'easy' | 'good' | 'hard' | 'max';

export const EFFORTS: { key: EffortKey; emoji: string; label: string; intensity: number }[] = [
  { key: 'easy', emoji: '😌', label: 'Easy', intensity: 4 },
  { key: 'good', emoji: '🙂', label: 'Good', intensity: 6 },
  { key: 'hard', emoji: '😤', label: 'Hard', intensity: 8 },
  { key: 'max', emoji: '🥵', label: 'All-out', intensity: 10 },
];

/** The closest effort for a stored intensity (older logs were all saved as 7). */
export function effortFor(intensity: number | null | undefined) {
  if (intensity == null) return null;
  return EFFORTS.reduce((best, e) => (Math.abs(e.intensity - intensity) < Math.abs(best.intensity - intensity) ? e : best));
}
