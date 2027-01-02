/** Runs the frozen protocol. Everything the engine is given here is what it would get in SAJA: never a true value. */
import { EXPERIENCE_CATALOG } from '../../src/features/experience/catalog.ts';
import { allowedForAge, recommendationScore, type ContentItem } from '../../src/features/experience/experienceModel.ts';
import { applySignal, createLearnerModel, type LearnerModel } from '../../src/domain/adaptive.ts';
import { TOPIC_IDS, DEFAULT_PREFS, type Candidate, type Facet, type NafsEvent } from '../../src/domain/nafs/types.ts';
import { decide, makeEvent, tidy } from '../../src/domain/nafs/engine.ts';
import { SETTINGS, type Settings } from '../../src/domain/nafs/preference.ts';
import { expectCorrect, known, practise, TRACING, type Trace, type TracingSettings } from '../../src/domain/nafs/tracing.ts';
import { bound, isHeldOut, makeLearner, makePerson, mean, profileOf, PROTOCOL, rng, sigmoid, trueValue, type Kind, type Person } from './protocol.ts';

const DAY = 86_400_000;
const START = Date.UTC(2027, 0, 4);
const LEARNABLE = EXPERIENCE_CATALOG.filter((i) => !isHeldOut(i));
const UNSEEN = EXPERIENCE_CATALOG.filter(isHeldOut);

const candidate = (i: ContentItem, p: Person): Candidate => ({ id: i.id, topics: i.topics, format: i.format, modality: i.modality, difficulty: i.difficulty, prior: recommendationScore(i, profileOf(p)) });

/** True values never change, so they are worked out once a person. */
const truths = new Map<string, Map<string, number>>();
function truthOf(p: Person, items: ContentItem[], round: number) {
  const key = `${p.id}/${round}/${items[0].id}/${items.length}`;
  let t = truths.get(key);
  if (!t) truths.set(key, (t = new Map(items.map((i) => [i.id, trueValue(p, i, round, recommendationScore)]))));
  return t;
}

export interface PersonResult {
  id: string;
  kind: Kind;
  static: number;
  existing: number;
  none: number;
  learned: number[];
  calibration: { p: number; y: number }[];
  corrected: { before: number; after: number; possible: boolean };
  events: number;
  bytes: number;
}

export function runPerson(p: Person, noise: number, settings: Settings = SETTINGS): PersonResult {
  const r = rng(`loop/${p.id}/${noise}`);
  const gumbel = () => -0.5 * Math.log(-Math.log(r() * 0.999998 + 1e-6));
  const values = (items: ContentItem[], round: number) => truthOf(p, items, round);
  const learnable = LEARNABLE.filter((i) => allowedForAge(i, p.ageBand));
  const unseen = UNSEEN.filter((i) => allowedForAge(i, p.ageBand));
  const pool = learnable.map((i) => candidate(i, p));
  const test = unseen.map((i) => candidate(i, p));
  const early = { learn: values(learnable, 0), test: values(unseen, 0) };
  const late = p.later ? { learn: values(learnable, PROTOCOL.rounds), test: values(unseen, PROTOCOL.rounds) } : early;
  const at = (round: number) => (round > PROTOCOL.rounds / 2 ? late : early);
  const percentile = (round: number) => {
    const order = [...at(round).test].sort((a, b) => a[1] - b[1]).map(([id]) => id);
    return new Map(order.map((id, k) => [id, k / (order.length - 1)]));
  };
  const top = (ids: string[], round: number) => { const q = percentile(round); return mean(ids.slice(0, PROTOCOL.slate).map((id) => q.get(id)!)); };
  let events: NafsEvent[] = [];
  const finished = new Set<string>();
  const ask = (candidates: Candidate[], now: number, ev = events, pins: Partial<Record<Facet, -1>> = {}) => decide({ candidates, events: ev, prefs: { ...DEFAULT_PREFS, pins }, level: p.level, now, settings });
  const learned: number[] = [];
  const byId = new Map(pool.map((c) => [c.id, c]));
  for (let round = 0; round <= PROTOCOL.rounds; round++) {
    const now = START + round * DAY;
    if ((PROTOCOL.checkpoints as readonly number[]).includes(round)) learned.push(top(ask(test, now).ranked.map((x) => x.id), round));
    if (round === PROTOCOL.rounds) break;
    const t = at(round + 1).learn;
    const average = mean([...t.values()]);
    const slate = ask(pool.filter((c) => !finished.has(c.id)), now).ranked.slice(0, PROTOCOL.slate);
    const add = (kind: NafsEvent['kind'], id: string, step: number) => {
      const z = slate.find((x) => x.id === id)!.z;
      events = tidy([...events, makeEvent(kind, byId.get(id)!, z, now + step * 60_000, slate.filter((x) => x.id !== id).map((x) => ({ c: byId.get(x.id)!, z: x.z })))], p.ageBand, now + step * 60_000);
    };
    let choice: string | null = null;
    let best = average + gumbel();
    for (const x of slate) { const v = t.get(x.id)! + gumbel(); if (v > best) { best = v; choice = x.id; } }
    if (r() < p.slips) choice = slate[Math.floor(r() * slate.length)].id;
    if (choice) {
      const v = t.get(choice)!;
      add('accepted', choice, 1);
      if (r() < p.talks) add((v > average) !== (r() < 0.1) ? 'more' : 'less', choice, 2);
      if (r() < 0.7) {
        finished.add(choice);
        add('completed', choice, 3);
        const gap = byId.get(choice)!.difficulty - p.skill;
        if (r() < p.talks) add(gap > 0.7 ? 'too-hard' : gap < -0.7 ? 'too-easy' : 'just-right', choice, 4);
      }
    }
    if (r() < p.talks / 2) add('less', slate.reduce((a, b) => (t.get(a.id)! <= t.get(b.id)! ? a : b)).id, 5);
  }
  const end = START + PROTOCOL.rounds * DAY;
  const final = ask(test, end).ranked;
  const truth = at(PROTOCOL.rounds).test;
  const average = mean([...truth.values()]);
  // "Less of this topic"
  const left = pool.filter((c) => !finished.has(c.id));
  const next = ask(left, end).ranked.slice(0, PROTOCOL.slate);
  const count = (ids: { id: string }[], topic: string) => ids.filter((x) => (byId.get(x.id)!.topics as string[]).includes(topic)).length;
  const topic = [...TOPIC_IDS].sort((a, b) => count(next, b) - count(next, a))[0];
  const after = ask(left, end, events, { [`topic:${topic}`]: -1 }).ranked.slice(0, PROTOCOL.slate);
  return {
    id: p.id, kind: p.kind,
    static: top([...test].map((c) => c.id), PROTOCOL.rounds),
    existing: top([...test].sort((a, b) => b.prior - a.prior).map((c) => c.id), PROTOCOL.rounds),
    none: top(ask(test, end, []).ranked.map((x) => x.id), PROTOCOL.rounds),
    learned,
    calibration: final.map((x) => ({ p: x.suits, y: truth.get(x.id)! > average ? 1 : 0 })),
    corrected: { before: count(next, topic) / PROTOCOL.slate, after: count(after, topic) / PROTOCOL.slate, possible: left.filter((c) => !(c.topics as string[]).includes(topic)).length >= PROTOCOL.slate },
    events: events.length,
    bytes: JSON.stringify(events).length,
  };
}

export const people = (split: 'dev' | 'sealed') => Array.from({ length: split === 'dev' ? PROTOCOL.usersDev : PROTOCOL.usersSealed }, (_, i) => makePerson(split, i));

export function ece(points: { p: number; y: number }[]): number {
  const bins = Array.from({ length: 10 }, () => ({ n: 0, p: 0, y: 0 }));
  for (const x of points) { const b = bins[Math.min(9, Math.floor(x.p * 10))]; b.n++; b.p += x.p; b.y += x.y; }
  return bins.reduce((s, b) => s + Math.abs(b.p - b.y), 0) / points.length;
}

const last = (r: PersonResult) => r.learned[r.learned.length - 1];
export function summarise(rs: PersonResult[]) {
  const d = (f: (r: PersonResult) => number, of = rs) => { const xs = of.map(f); return { mean: mean(xs), lower: bound(xs, 0.05) }; };
  const kind = (k: Kind) => rs.filter((r) => r.kind === k);
  return {
    relevance: { static: mean(rs.map((r) => r.static)), existing: mean(rs.map((r) => r.existing)), none: mean(rs.map((r) => r.none)), learned: PROTOCOL.checkpoints.map((_, i) => mean(rs.map((r) => r.learned[i]))) },
    overExisting: d((r) => last(r) - r.existing),
    overNone: d((r) => last(r) - r.none),
    growth: d((r) => last(r) - r.learned[1]),
    byKind: Object.fromEntries((['misfit', 'aligned', 'drift', 'sparse', 'random'] as Kind[]).map((k) => [k, { people: kind(k).length, existing: mean(kind(k).map((r) => r.existing)), learned: mean(kind(k).map(last)), ...d((r) => last(r) - r.none, kind(k)) }])),
    worse: mean(rs.map((r) => (last(r) < r.none - 0.05 ? 1 : 0))),
    ece: ece(rs.flatMap((r) => r.calibration)),
    correction: { before: mean(rs.map((r) => r.corrected.before)), worstAfter: Math.max(...rs.filter((r) => r.corrected.possible).map((r) => r.corrected.after)) },
    memory: { events: Math.max(...rs.map((r) => r.events)), bytes: Math.max(...rs.map((r) => r.bytes)) },
  };
}

/* ── Knowledge tracing ────────────────────────────────────────── */

interface Step { old: number; nafs: number; y: number }
export function runLearner(split: 'dev' | 'sealed', i: number, settings: TracingSettings = TRACING) {
  const { practices, recallAt60 } = makeLearner(split, i);
  let model: LearnerModel = createLearnerModel();
  const traces: Record<number, Trace | undefined> = {};
  const steps: Step[] = [];
  for (const p of practices) {
    const topic = TOPIC_IDS[p.concept];
    p.steps.forEach((s, k) => {
      const now = START + p.day * DAY + k * 20_000;
      if (traces[p.concept] && model.topics[topic]!.attempts > 0) steps.push({ old: model.topics[topic]!.mastery, nafs: expectCorrect(traces[p.concept], now, settings), y: s.correct ? 1 : 0 });
      model = applySignal(model, { type: 'step', topic, concept: topic, correct: s.correct, ms: 4000, at: now });
      traces[p.concept] = practise(traces[p.concept], s.correct, now, settings);
    });
    const end = START + p.day * DAY + 200_000;
    model = applySignal(model, { type: 'complete', topic, concept: topic, result: { missionId: 'x', completedAt: end, mistakes: p.steps.filter((s) => !s.correct).length, hintsUsed: 0, durationMs: 1, mechanic: 'reflection', modality: 'hands-on' } });
  }
  const end = START + 60 * DAY;
  const seen = Object.keys(traces).map(Number);
  const weakest = (f: (c: number) => number) => seen.reduce((a, b) => (f(a) <= f(b) ? a : b));
  const truth = weakest((c) => recallAt60[c]);
  return { steps, oldRight: weakest((c) => model.topics[TOPIC_IDS[c]]!.mastery) === truth ? 1 : 0, nafsRight: weakest((c) => known(traces[c], end, settings)) === truth ? 1 : 0, chance: 1 / seen.length };
}
const logit = (p: number) => Math.log(Math.min(0.995, Math.max(0.005, p)) / (1 - Math.min(0.995, Math.max(0.005, p))));
export type Scale = [number, number];
/** The same two-number rescaling for both methods, fitted by Newton steps. */
export function fitScale(points: { p: number; y: number }[]): Scale {
  let a = 1; let b = 0;
  for (let it = 0; it < 30; it++) {
    let ga = 0, gb = 0, haa = 1e-6, hab = 0, hbb = 1e-6;
    for (const { p, y } of points) { const x = logit(p); const q = sigmoid(a * x + b); const w = q * (1 - q); ga += (q - y) * x; gb += q - y; haa += w * x * x; hab += w * x; hbb += w; }
    const det = haa * hbb - hab * hab;
    a -= (hbb * ga - hab * gb) / det; b -= (haa * gb - hab * ga) / det;
  }
  return [a, b];
}
export const loss = (p: number, y: number, [a, b]: Scale) => { const q = Math.min(0.999, Math.max(0.001, sigmoid(a * logit(p) + b))); return -(y ? Math.log(q) : Math.log(1 - q)); };
