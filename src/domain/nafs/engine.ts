/**
 * NAFS decisions: existing score + what this person taught it + what they decided themself.
 * Pure and shared by the device and the server, like `adaptive.ts`.
 */
import type { AgeBand, Level } from '../types.ts';
import { inferences, judge, learn, SETTINGS, type Inference, type PreferenceModel, type Settings } from './preference.ts';
import { decode, encode, encodeOver, EXPLICIT, FACETS, LIMITS, type Candidate, type Facet, type Facets, type NafsEvent, type NafsPrefs, type Pin } from './types.ts';

const DAY = 86_400_000;
export const START_LEVEL: Record<Level, number> = { beginner: 1.3, some: 2, confident: 2.7 };
/** "Not now" hides an item for a while and says nothing about taste. */
export const NOT_NOW_DAYS = 3;
/** "Less like this" also keeps the item itself away. */
export const LESS_DAYS = 60;

/* ── Memory upkeep ────────────────────────────────────────────── */

const SUBJECT: Record<NafsEvent['kind'], string> = { accepted: 'accepted', completed: 'completed', more: 'opinion', less: 'opinion', helpful: 'opinion', 'not-helpful': 'opinion', 'not-now': 'when', 'too-easy': 'level', 'just-right': 'level', 'too-hard': 'level' };
/** Removes what is expired, repeated, from the future or over the limit. Newest last. */
export function tidy(events: readonly NafsEvent[], band: AgeBand, now: number): NafsEvent[] {
  const { events: max, days } = LIMITS[band];
  const seen = new Set<string>();
  const same = new Map<string, number>();
  const kept: NafsEvent[] = [];
  for (const e of [...events].sort((a, b) => b.at - a.at)) {
    if (kept.length >= max) break;
    if (seen.has(e.id) || now - e.at > days * DAY || e.at > now + DAY || !decode(e.code)) continue;
    // The same answer about the same item says it once; a changed mind replaces the old answer.
    const key = `${e.item}|${SUBJECT[e.kind]}`;
    const n = same.get(key) ?? 0;
    if (n >= (e.kind === 'accepted' ? 2 : 1)) continue;
    seen.add(e.id);
    same.set(key, n + 1);
    kept.push(e);
  }
  return kept.reverse();
}

/* ── Ranking ──────────────────────────────────────────────────── */

export type ReasonKind = 'pinned' | 'learned' | 'declared' | 'level' | 'short' | 'explore';
export interface Ranked {
  id: string;
  score: number;
  z: number;
  /** Chance that it suits them, 0–1, already lowered when little is known. */
  suits: number;
  reason: { kind: ReasonKind; facet?: Facet };
}
export interface Decision {
  ranked: Ranked[];
  /** 'existing' when nothing learned was used. */
  basis: 'existing' | 'learned';
}
export interface Ask {
  candidates: readonly Candidate[];
  events: readonly NafsEvent[];
  prefs: NafsPrefs;
  level: Level;
  now: number;
  settings?: Settings;
}

const facetsOf = (c: Facets): Facet[] => [...c.topics.map((t) => `topic:${t}` as const), `format:${c.format}`, ...(c.modality ? [`style:${c.modality}` as const] : [])];

/** A candidate's facets never change, so they are unpacked once. */
const unpacked = new WeakMap<Candidate, { f: Facets; facets: Facet[] }>();
function unpack(c: Candidate) {
  let u = unpacked.get(c);
  if (!u) {
    const f: Facets = { topics: [...c.topics], format: c.format, modality: c.modality, difficulty: c.difficulty };
    unpacked.set(c, (u = { f, facets: facetsOf(f) }));
  }
  return u;
}

/** One fit per history: ranking many screens from the same history costs one pass. */
const fits = new WeakMap<readonly NafsEvent[], { level: Level; settings: Settings; model: PreferenceModel; guesses?: { pins: NafsPrefs['pins']; list: Inference[] } }>();
export function modelOf(events: readonly NafsEvent[], level: Level, settings: Settings = SETTINGS): PreferenceModel {
  const hit = fits.get(events);
  if (hit && hit.level === level && hit.settings === settings) return hit.model;
  const model = learn(events, START_LEVEL[level], settings);
  fits.set(events, { level, settings, model });
  return model;
}

const weightOf = (m: PreferenceModel, f: Facet) => m.mean[FACETS.indexOf(f)];
/** What the engine currently guesses, worked out once per history. */
export function guessesOf(events: readonly NafsEvent[], level: Level, pins: NafsPrefs['pins'], settings: Settings = SETTINGS): Inference[] {
  const model = modelOf(events, level, settings);
  const fit = fits.get(events)!;
  if (fit.guesses?.pins !== pins) fit.guesses = { pins, list: inferences(model, events, (f) => pins[f] !== undefined) };
  return fit.guesses!.list;
}

/** The learned part, without facets the person decided about themself. */
function withoutPinned(m: PreferenceModel, f: Facets, pins: NafsPrefs['pins']) {
  const { value, doubt } = judge(m, f);
  if (!Object.keys(pins).length) return { value, doubt };
  const decided = facetsOf(f).filter((x) => pins[x] !== undefined);
  return { value: decided.reduce((v, x) => v - weightOf(m, x) * (x.startsWith('topic:') ? 1 / f.topics.length : 1), value), doubt };
}

export function hiddenItems(events: readonly NafsEvent[], now: number): Set<string> {
  const last = new Map<string, NafsEvent>();
  for (const e of events) if (EXPLICIT.has(e.kind) && ['more', 'less', 'not-now'].includes(e.kind) && (last.get(e.item)?.at ?? -1) <= e.at) last.set(e.item, e);
  return new Set([...last.values()].filter((e) => (e.kind === 'not-now' && now - e.at < NOT_NOW_DAYS * DAY) || (e.kind === 'less' && now - e.at < LESS_DAYS * DAY)).map((e) => e.item));
}

export function decide({ candidates, events, prefs, level, now, settings: s = SETTINGS }: Ask): Decision {
  const learnFrom = prefs.paused ? NONE : events;
  const n = candidates.length;
  if (!n) return { ranked: [], basis: 'existing' };
  const avg = candidates.reduce((t, c) => t + c.prior, 0) / n;
  const sd = Math.sqrt(candidates.reduce((t, c) => t + (c.prior - avg) ** 2, 0) / n) || 1;
  const model = modelOf(learnFrom, level, s);
  const start = START_LEVEL[level];
  const hidden = hiddenItems(events, now);
  const guesses = new Map(guessesOf(learnFrom, level, prefs.pins, s).map((g) => [g.facet, g]));

  const rows = candidates.map((c, index) => {
    const { f, facets } = unpack(c);
    const z = (c.prior - avg) / sd;
    const j = withoutPinned(model, f, prefs.pins);
    const shift = model.ratings ? -s.challenge * (Math.abs(c.difficulty - model.level) - Math.abs(c.difficulty - start)) : 0;
    const value = s.prior * z + j.value + shift;
    let pin = 0;
    let pinned: Facet | undefined;
    for (const x of facets) {
      const p = prefs.pins[x] as Pin | undefined;
      if (p === -1) { pin = -1; pinned = x; break; }
      if (p === 1 && !pin) { pin = 1; pinned = x; }
    }
    return { c, index, z, value, doubt: j.doubt, shift, facets, pin, pinned, away: hidden.has(c.id), long: prefs.minutes !== null && c.minutes !== undefined && c.minutes > prefs.minutes };
  });
  const centre = rows.reduce((t, r) => t + r.value, 0) / n;
  const ranked = rows
    .map((r): Ranked & { tier: number; index: number } => {
      const v = r.value - centre;
      const suits = 1 / (1 + Math.exp(-(s.slope * (v + r.pin) + s.offset) / Math.sqrt(1 + s.blur * r.doubt ** 2)));
      const best = r.facets.map((f) => guesses.get(f)).filter((g): g is Inference => !!g && g.direction === 'more').sort((a, b) => b.confidence - a.confidence)[0];
      const reason: Ranked['reason'] =
        r.pin === 1 ? { kind: 'pinned', facet: r.pinned } : best ? { kind: 'learned', facet: best.facet } : model.ratings >= 2 && r.shift > 0.05 ? { kind: 'level' } : prefs.minutes !== null && r.c.minutes !== undefined && !r.long ? { kind: 'short' } : r.z > 0 ? { kind: 'declared' } : { kind: 'explore' };
      // What the person decided comes first, whatever the scores say. Nothing is made unreachable: it is only placed last.
      const tier = r.pin === -1 ? 3 : r.away ? 2 : r.long ? 1 : 0;
      return { id: r.c.id, score: v + r.pin + (model.events ? s.doubt * r.doubt : 0), z: r.z, suits, reason, tier, index: r.index };
    })
    .sort((a, b) => a.tier - b.tier || b.score - a.score || a.index - b.index)
    .map(({ tier: _t, index: _i, ...r }) => r);
  return { ranked, basis: model.events ? 'learned' : 'existing' };
}
const NONE: readonly NafsEvent[] = [];

/* ── Recording ────────────────────────────────────────────────── */

let seq = 0;
export const eventId = (now: number) => `${now.toString(36)}${(seq++ % 1296).toString(36).padStart(2, '0')}${Math.floor(Math.random() * 46656).toString(36).padStart(3, '0')}`;

export function makeEvent(kind: NafsEvent['kind'], c: Candidate, z: number, now: number, beside: readonly { c: Candidate; z: number }[] = []): NafsEvent {
  return {
    id: eventId(now), kind, item: c.id, code: encode(c), z: Math.round(z * 100) / 100, at: now,
    ...(kind === 'accepted' && beside.length ? { over: beside.slice(0, 5).map((b) => encodeOver(encode(b.c), b.z)) } : {}),
  };
}
