/**
 * Knowledge tracing: how likely someone is to still know a concept, from their own practice.
 *
 * Bayesian Knowledge Tracing (Corbett & Anderson, 1994) with forgetting. What is known fades
 * with a half-life that grows each time it is recalled after a break and shrinks when it is
 * not. The growing interval is the idea of ChessMaster's `training/lib/review.ts`.
 * Kept inside the existing learner model, under the existing "topics" memory setting.
 */
export interface Trace {
  /** Chance it was known right after the last practice. */
  k: number;
  /** Days until half of it is forgotten. */
  h: number;
  at: number;
  n: number;
}

/** Chosen on development learners only. */
export const TRACING = { start: 0.2, guess: 0.35, slip: 0.15, learn: 0.04, halfLife: 14, grow: 1.25, shrink: 0.7, floor: 0, maxHalfLife: 180 };
export type TracingSettings = typeof TRACING;
const DAY = 86_400_000;

/** Chance it is still known at `now`. */
export function known(t: Trace | undefined, now: number, s: TracingSettings = TRACING): number {
  if (!t) return s.start;
  const days = Math.max(0, (now - t.at) / DAY);
  const floor = Math.min(t.k, s.floor);
  return floor + (t.k - floor) * 0.5 ** (days / t.h);
}
/** Chance the next step is right. */
export const expectCorrect = (t: Trace | undefined, now: number, s: TracingSettings = TRACING) => s.guess + (1 - s.guess - s.slip) * known(t, now, s);

export function practise(t: Trace | undefined, correct: boolean, now: number, s: TracingSettings = TRACING): Trace {
  const k = known(t, now, s);
  const seen = correct ? (k * (1 - s.slip)) / (k * (1 - s.slip) + (1 - k) * s.guess) : (k * s.slip) / (k * s.slip + (1 - k) * (1 - s.guess));
  const rested = t && now - t.at > DAY;
  const h = !t ? s.halfLife : rested ? Math.max(2, Math.min(s.maxHalfLife, t.h * (correct ? s.grow : s.shrink))) : t.h;
  return { k: Math.min(0.99, Math.max(0.01, seen + (1 - seen) * s.learn)), h, at: now, n: (t?.n ?? 0) + 1 };
}

/** Practised concepts worth another look, weakest first. Nothing is ever overdue or owed. */
export function toReview(traces: Record<string, Trace | undefined>, now: number, below = 0.55): { concept: string; known: number }[] {
  return Object.entries(traces)
    .flatMap(([concept, t]) => (t ? [{ concept, known: known(t, now) }] : []))
    .filter((x) => x.known < below)
    .sort((a, b) => a.known - b.known || (a.concept < b.concept ? -1 : 1));
}
