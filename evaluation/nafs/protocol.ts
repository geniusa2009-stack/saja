/**
 * NAFS evaluation protocol, version 1. FROZEN before the engine was written.
 *
 * Every person here is SIMULATED. The results say whether the mechanism works when we know
 * the truth because we planted it. They say nothing about real learners.
 *
 * The way people choose below is deliberately NOT the engine's own model: tastes have
 * topic-by-format interactions, every item has its own unpredictable appeal, clicks are
 * sometimes mistakes, and declared profiles are partly wrong. One group has no stable taste
 * at all and one already declared exactly what it likes: learning must not hurt them.
 */
import { createHash } from 'node:crypto';
import type { ContentItem } from '../../src/features/experience/experienceModel.ts';
import type { AgeBand, Level, Modality, Profile, Purpose, TopicId } from '../../src/domain/types.ts';

export const PROTOCOL = {
  version: 1,
  rounds: 30,
  checkpoints: [0, 5, 10, 20, 30],
  slate: 6,
  /** Share of catalogue items never shown while learning; all relevance numbers use only these. */
  heldOutItems: 0.35,
  usersDev: 80,
  usersSealed: 200,
  noiseSeeds: [1, 2, 3, 4, 5],
  learnersDev: 120,
  learnersSealed: 300,
  bootstrap: 4000,
  criteria: {
    E1: 'NAFS with feedback beats existing SAJA personalization on unseen items: mean gain >= 0.05 and one-sided 95% lower bound > 0',
    E2: 'NAFS with feedback beats NAFS without it: mean gain >= 0.05 and lower bound > 0',
    E3: 'Relevance keeps improving: round 30 above round 5, lower bound > 0',
    E4: 'No harm where there is nothing to learn: aligned and random people each lose at most 0.02 on average',
    E5: 'Regression rate: at most 10% of people end more than 0.05 below NAFS without feedback',
    E6: 'Calibration: expected calibration error of "will this suit them" at round 30 at most 0.08',
    E7: 'After "less of this topic" none of it is in the next six suggestions when six others exist',
    E8: 'People whose tastes change half way still end above NAFS without feedback, lower bound > 0',
    E9: 'Next-step prediction: NAFS log loss below the existing mastery score and below a constant, upper bound of the difference < 0',
    E10: 'Choosing what to review: NAFS picks the truly weakest concept more often than the existing rule, lower bound > 0',
    E11: 'E1 and E2 hold for every one of the five noise seeds',
    C1: 'Cost: ranking the full catalogue p95 <= 5 ms, learning from a full history p95 <= 10 ms, stored state <= 32 KB, no external AI call',
  },
} as const;

/* ── Deterministic randomness ─────────────────────────────────── */

export type Rng = () => number;
export function rng(seed: string): Rng {
  let a = createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const normal = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const pick = <T,>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const round = (x: number) => Math.round(x * 1000) / 1000;
export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/* ── People ───────────────────────────────────────────────────── */

const TOPICS: TopicId[] = ['prayer', 'purification', 'quran', 'character', 'beliefs', 'terminology', 'fasting', 'history'];
const FORMATS = ['study', 'mission', 'hadith', 'activity', 'story', 'world', 'tool'] as const;
const MODALITIES: Modality[] = ['hands-on', 'visual', 'story', 'guided'];
export type Kind = 'misfit' | 'aligned' | 'drift' | 'sparse' | 'random';

interface Taste { topic: Record<string, number>; format: Record<string, number>; modality: Record<string, number>; cross: Record<string, number> }
export interface Person {
  id: string;
  kind: Kind;
  ageBand: AgeBand;
  purpose: Purpose;
  level: Level;
  interests: TopicId[];
  modality: Modality;
  /** What they can really handle, 1..3. */
  skill: number;
  taste: Taste;
  /** Tastes from the middle of the run on (drift only). */
  later?: Taste;
  /** How often they give explicit feedback after opening something. */
  talks: number;
  /** Share of clicks that are mistakes. */
  slips: number;
}

function taste(r: Rng, size: number): Taste {
  const some = (keys: readonly string[], s: number) => Object.fromEntries(keys.map((k) => [k, round(normal(r) * s)]));
  return {
    topic: some(TOPICS, size),
    format: some(FORMATS, size * 0.8),
    modality: some(MODALITIES, size * 0.5),
    cross: some(TOPICS.flatMap((t) => FORMATS.map((f) => `${t}|${f}`)), size * 0.35),
  };
}

const LEVELS: Level[] = ['beginner', 'some', 'confident'];
export function makePerson(split: 'dev' | 'sealed', i: number): Person {
  const r = rng(`saja-nafs-v1/${split}/${i}`);
  const x = r();
  const kind: Kind = x < 0.4 ? 'misfit' : x < 0.6 ? 'aligned' : x < 0.75 ? 'drift' : x < 0.9 ? 'sparse' : 'random';
  const t = taste(r, kind === 'random' ? 0 : 1);
  const skill = round(1 + 2 * r());
  const best = [...TOPICS].sort((a, b) => t.topic[b] - t.topic[a]);
  const honest = kind === 'aligned' ? 1 : 0.45;
  const interests = [0, 1].map((k) => (r() < honest ? best[k] : pick(r, TOPICS)));
  const fitting = LEVELS[skill < 1.67 ? 0 : skill < 2.33 ? 1 : 2];
  const bestModality = [...MODALITIES].sort((a, b) => t.modality[b] - t.modality[a])[0];
  const ageBand: AgeBand = r() < 0.15 ? 'teen' : 'adult';
  return {
    id: `${split}-${i}`, kind, ageBand,
    purpose: pick(r, ['exploring', 'new-muslim', 'learn-more'] as Purpose[]),
    level: kind === 'aligned' || r() < 0.6 ? fitting : pick(r, LEVELS),
    interests: [...new Set(interests)],
    modality: kind === 'aligned' || r() < 0.5 ? bestModality : pick(r, MODALITIES),
    skill, taste: t, later: kind === 'drift' ? taste(r, 1) : undefined,
    talks: round(kind === 'sparse' ? 0.02 + 0.08 * r() : 0.15 + 0.35 * r()),
    slips: round(0.05 + 0.1 * r()),
  };
}

export const profileOf = (p: Person): Profile => ({
  name: p.id, look: { skin: 0, hair: 'short', hairColor: 0, outfit: 'tunic', outfitColor: 0, accessory: 'none' },
  purpose: p.purpose, ageBand: p.ageBand, level: p.level, goals: [], interests: p.interests, modality: p.modality, createdAt: 0,
});

/** How much this person would truly value an item. Aligned people also value what their declared purpose stands for. */
export function trueValue(p: Person, item: ContentItem, roundNo: number, existingScore: (i: ContentItem, p: Profile) => number): number {
  const t = p.later && roundNo > PROTOCOL.rounds / 2 ? p.later : p.taste;
  const r = rng(`own-appeal/${p.id}/${item.id}`);
  const own = normal(r) * (p.kind === 'random' ? 1 : 0.5);
  const n = Math.max(1, item.topics.length);
  const topic = item.topics.reduce((s, k) => s + t.topic[k] + t.cross[`${k}|${item.format}`], 0) / n;
  const fit = -0.6 * Math.abs(item.difficulty - p.skill);
  const learned = topic + t.format[item.format] + (item.modality ? t.modality[item.modality] : 0);
  if (p.kind === 'aligned') return existingScore(item, profileOf(p)) / 8 + 0.3 * learned + own;
  return learned + (p.kind === 'random' ? 0 : fit) + own;
}

/** Items kept away from learning, the same for everyone. */
export const isHeldOut = (item: ContentItem) => rng(`held-out-item/${item.id}`)() < PROTOCOL.heldOutItems;

/* ── Learners, for knowledge tracing ──────────────────────────── */

export interface Practice { concept: number; day: number; steps: { correct: boolean; truth: number }[] }
/**
 * Skill grows with practice and fades with time on a continuous scale: not the two-state
 * model the engine assumes.
 */
export function makeLearner(split: 'dev' | 'sealed', i: number): { practices: Practice[]; recallAt60: number[] } {
  const r = rng(`saja-nafs-v1/learner/${split}/${i}`);
  const CONCEPTS = 6;
  const c = Array.from({ length: CONCEPTS }, () => ({ s: -1 + 2 * r(), gain: 0.08 + 0.35 * r(), halfLife: 6 + 40 * r(), floor: -1.2 + r(), hard: -0.6 + 1.2 * r(), last: 0 }));
  const now = (k: number, day: number) => c[k].floor + (c[k].s - c[k].floor) * 0.5 ** ((day - c[k].last) / c[k].halfLife);
  const days = Array.from({ length: 14 + Math.floor(r() * 12) }, () => r() * 60).sort((a, b) => a - b);
  const practices: Practice[] = [];
  for (const day of days) {
    const k = Math.floor(r() * CONCEPTS);
    c[k].s = now(k, day);
    c[k].last = day;
    const steps = [];
    for (let n = 4 + Math.floor(r() * 5); n > 0; n--) {
      const truth = 0.12 + 0.84 * sigmoid(1.6 * (c[k].s - c[k].hard));
      const correct = r() < truth;
      steps.push({ correct, truth });
      c[k].s += c[k].gain * (correct ? 1 : 0.7);
    }
    practices.push({ concept: k, day, steps });
  }
  return { practices, recallAt60: c.map((x, k) => 0.12 + 0.84 * sigmoid(1.6 * (now(k, 60) - x.hard))) };
}

/* ── Statistics ───────────────────────────────────────────────── */

export const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/** Bootstrap bound of a mean, resampling whole people. q = 0.05 is a one-sided 95% lower bound. */
export function bound(xs: readonly number[], q: number): number {
  const r = rng('bootstrap');
  const means = Array.from({ length: PROTOCOL.bootstrap }, () => {
    let s = 0;
    for (let i = 0; i < xs.length; i++) s += xs[Math.floor(r() * xs.length)];
    return s / xs.length;
  }).sort((a, b) => a - b);
  return means[Math.floor(q * means.length)];
}

/** Fingerprint of everything that defines the sealed test: people, learners, criteria and the split. */
export function sealOf(items: readonly ContentItem[]): string {
  const h = createHash('sha256');
  h.update(JSON.stringify(PROTOCOL));
  for (let i = 0; i < PROTOCOL.usersSealed; i++) h.update(JSON.stringify(makePerson('sealed', i)));
  for (let i = 0; i < PROTOCOL.learnersSealed; i++) h.update(JSON.stringify(makeLearner('sealed', i)));
  h.update(items.map((i) => `${i.id}:${isHeldOut(i)}`).join());
  return h.digest('hex');
}
