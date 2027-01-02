/**
 * What suits this person, learned from their own choices.
 *
 * A small Bayesian linear model over 20 content facets. It only corrects what SAJA's existing
 * score gets wrong for this person, so with no history it changes nothing. The model is never
 * stored: it is worked out from the event list each time that list changes. Deleting an event
 * therefore removes everything it taught.
 *
 * Written for SAJA; ideas taken after reading the code of other projects of the same owner
 * (docs/nafs/CAPABILITY_INVENTORY.md):
 *  - Calm AI `core/preference.ts`: a few ratings generalise through likeness, recent ones count
 *    more, "not now" teaches nothing, some benefit of the doubt for the little-known.
 *  - APEX One `memory/preference.py`: learn from the difference between what was chosen and what
 *    stood beside it. `composition/learning.py`: one item can never decide alone.
 */
import { decode, decodeOver, FACETS, FORMAT_IDS, STYLE_IDS, TOPIC_IDS, type Facet, type Facets, type EventKind, type NafsEvent } from './types.ts';

/** Chosen on development people only (evaluation/nafs/tune.ts), then frozen for the sealed run. */
export const SETTINGS = {
  /** Worth of one standard deviation of the existing score. */
  prior: 0.35,
  /** How far one facet may plausibly move things. */
  spread: 0.9,
  /** Luck in a single explicit answer. */
  noise: 1.2,
  choice: 0.5,
  completed: 0.15,
  /** After this many newer events an old one counts half. */
  halfLife: 60,
  /** Most weight one item can have, however often it is rated. */
  perItem: 1.5,
  doubt: 0.25,
  challenge: 0.3,
  /** Turns a score into "how likely is this to suit them". */
  slope: 2,
  offset: -0.2,
  blur: 1,
};
export type Settings = typeof SETTINGS;

const D = FACETS.length + 1;
const T = TOPIC_IDS.length;
const F = FORMAT_IDS.length;

export function features(f: Facets, out: Float64Array = new Float64Array(D)): Float64Array {
  for (const t of f.topics) out[TOPIC_IDS.indexOf(t)] += 1 / f.topics.length;
  out[T + FORMAT_IDS.indexOf(f.format)] += 1;
  if (f.modality) out[T + F + STYLE_IDS.indexOf(f.modality)] += 1;
  out[D - 1] += (f.difficulty - 2) / 2;
  return out;
}

const TARGET: Partial<Record<EventKind, { y: number; w: keyof Settings | 1 }>> = {
  more: { y: 1, w: 1 },
  helpful: { y: 1, w: 1 },
  less: { y: -1, w: 1 },
  'not-helpful': { y: -1, w: 1 },
  completed: { y: 1, w: 'completed' },
};
const RATING: Partial<Record<EventKind, number>> = { 'too-easy': 0.9, 'just-right': 0, 'too-hard': -0.9 };

export interface PreferenceModel {
  mean: Float64Array;
  /** Cholesky factor of the precision matrix, row major. */
  chol: Float64Array;
  /** Where the person stands on the 1–3 difficulty scale, and how many ratings that rests on. */
  level: number;
  ratings: number;
  events: number;
}

/** Solves L z = b in place. */
function down(L: Float64Array, b: Float64Array) {
  for (let i = 0; i < D; i++) {
    let v = b[i];
    for (let k = 0; k < i; k++) v -= L[i * D + k] * b[k];
    b[i] = v / L[i * D + i];
  }
  return b;
}

export function learn(events: readonly NafsEvent[], startLevel: number, s: Settings = SETTINGS): PreferenceModel {
  const A = new Float64Array(D * D);
  const b = new Float64Array(D);
  for (let i = 0; i < D; i++) A[i * D + i] = 1 / s.spread ** 2;
  const used = new Map<string, number>();
  let level = startLevel;
  let levelWeight = 2;
  let ratings = 0;
  // Newest first: recent events have the first claim on an item's share.
  const ordered = [...events].sort((x, y) => y.at - x.at || (x.id < y.id ? 1 : -1));
  let levelSum = level * levelWeight;
  ordered.forEach((e, age) => {
    const facets = decode(e.code);
    if (!facets) return;
    const fade = 0.5 ** (age / s.halfLife);
    const step = RATING[e.kind];
    if (step !== undefined) {
      levelSum += fade * (facets.difficulty + step);
      levelWeight += fade;
      ratings++;
      return;
    }
    let x: Float64Array;
    let r: number;
    let w: number;
    if (e.kind === 'accepted') {
      const beside = (e.over ?? []).map(decodeOver).filter((o) => o !== null);
      if (!beside.length) return;
      x = features(facets);
      let z = e.z;
      for (const o of beside) {
        const y = features(o.facets);
        for (let i = 0; i < D; i++) x[i] -= y[i] / beside.length;
        z -= o.z / beside.length;
      }
      r = 1 - s.prior * z;
      w = s.choice;
    } else {
      const t = TARGET[e.kind];
      if (!t) return;
      x = features(facets);
      r = t.y - s.prior * e.z;
      w = t.w === 1 ? 1 : s[t.w];
    }
    const left = s.perItem - (used.get(e.item) ?? 0);
    w = Math.min(w, Math.max(0, left));
    if (w === 0) return;
    used.set(e.item, (used.get(e.item) ?? 0) + w);
    const k = (w * fade) / s.noise;
    for (let i = 0; i < D; i++) {
      if (!x[i]) continue;
      b[i] += k * x[i] * r;
      for (let j = 0; j <= i; j++) A[i * D + j] += k * x[i] * x[j];
    }
  });
  level = Math.max(1, Math.min(3, levelSum / levelWeight));
  // Cholesky, then two triangular solves.
  for (let i = 0; i < D; i++) {
    for (let j = 0; j <= i; j++) {
      let v = A[i * D + j];
      for (let k = 0; k < j; k++) v -= A[i * D + k] * A[j * D + k];
      A[i * D + j] = i === j ? Math.sqrt(v) : v / A[j * D + j];
    }
  }
  const mean = down(A, b);
  for (let i = D - 1; i >= 0; i--) {
    let v = mean[i];
    for (let k = i + 1; k < D; k++) v -= A[k * D + i] * mean[k];
    mean[i] = v / A[i * D + i];
  }
  return { mean, chol: A, level, ratings, events: events.length };
}

export interface Judgement { value: number; doubt: number }
const scratch = new Float64Array(D);
/** Expected extra value of content with these facets, and how unsure that is. */
export function judge(m: PreferenceModel, f: Facets): Judgement {
  const x = features(f, scratch.fill(0));
  let value = 0;
  for (let i = 0; i < D; i++) value += m.mean[i] * x[i];
  const z = down(m.chol, x);
  let v = 0;
  for (let i = 0; i < D; i++) v += z[i] * z[i];
  return { value, doubt: Math.sqrt(v) };
}

/** Chance that a standard normal is below x (Abramowitz & Stegun 26.2.17, error < 1e-7). */
export function phi(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804 * Math.exp((-x * x) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - p : p;
}

export interface Inference {
  facet: Facet;
  /** What the engine will do about it. */
  direction: 'more' | 'less';
  /** Chance that the direction is right, given this person's history. */
  confidence: number;
  /** Different items it rests on, and when the last of them was. */
  items: number;
  lastAt: number;
}
export const SHOW = { confidence: 0.8, items: 2, effect: 0.15 };

/**
 * The guesses worth acting on and showing. They are statements about which suggestions to
 * make, never about the person. A facet the person has decided about themself is not guessed.
 */
export function inferences(m: PreferenceModel, events: readonly NafsEvent[], decided: (f: Facet) => boolean): Inference[] {
  const out: Inference[] = [];
  const taught = events.filter((ev) => ev.kind in TARGET || ev.kind === 'accepted').flatMap((ev) => { const f = decode(ev.code); return f ? [{ ev, f }] : []; });
  FACETS.forEach((facet, i) => {
    if (decided(facet)) return;
    const e = new Float64Array(D);
    e[i] = 1;
    const z = down(m.chol, e);
    let v = 0;
    for (let k = 0; k < D; k++) v += z[k] * z[k];
    const effect = m.mean[i];
    const confidence = phi(Math.abs(effect) / Math.sqrt(v));
    const [group, key] = facet.split(':') as [string, string];
    const about = taught.filter(({ f }) => (group === 'topic' ? (f.topics as string[]).includes(key) : group === 'format' ? f.format === key : f.modality === key)).map((x) => x.ev);
    const items = new Set(about.map((ev) => ev.item)).size;
    if (Math.abs(effect) < SHOW.effect || confidence < SHOW.confidence || items < SHOW.items) return;
    out.push({ facet, direction: effect > 0 ? 'more' : 'less', confidence, items, lastAt: Math.max(...about.map((ev) => ev.at)) });
  });
  return out.sort((a, b) => b.confidence - a.confidence);
}
