/**
 * NAFS — what the engine may know. This closed vocabulary is the privacy boundary:
 * only choices about educational content fit in it. There is no field for prayer marks,
 * reflections, du'a, questions, messages, location, mood or time spent, so none of them
 * can be learned from, stored or sent, whatever a caller passes.
 */
import type { AgeBand, Modality, TopicId } from '../types.ts';

export const TOPIC_IDS = ['prayer', 'purification', 'quran', 'character', 'beliefs', 'terminology', 'fasting', 'history'] as const satisfies readonly TopicId[];
export const FORMAT_IDS = ['study', 'mission', 'hadith', 'activity', 'story', 'world', 'tool'] as const;
export const STYLE_IDS = ['hands-on', 'visual', 'story', 'guided'] as const satisfies readonly Modality[];
export type FormatId = (typeof FORMAT_IDS)[number];
export type Facet = `topic:${TopicId}` | `format:${FormatId}` | `style:${Modality}`;
export const FACETS: readonly Facet[] = [
  ...TOPIC_IDS.map((t) => `topic:${t}` as const),
  ...FORMAT_IDS.map((f) => `format:${f}` as const),
  ...STYLE_IDS.map((s) => `style:${s}` as const),
];

/** What the engine sees of a piece of content. `prior` is SAJA's existing editorial/profile score. */
export interface Candidate {
  id: string;
  topics: readonly TopicId[];
  format: FormatId;
  modality?: Modality;
  difficulty: 1 | 2 | 3;
  minutes?: number;
  prior: number;
}

/** Things a person does on purpose with a suggestion. Ignoring one, or time spent, is never an event. */
export const EVENT_KINDS = ['accepted', 'completed', 'more', 'less', 'not-now', 'helpful', 'not-helpful', 'too-easy', 'just-right', 'too-hard'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
/** Said outright, as opposed to read from a choice. */
export const EXPLICIT: ReadonlySet<EventKind> = new Set(['more', 'less', 'not-now', 'helpful', 'not-helpful', 'too-easy', 'just-right', 'too-hard']);

export interface NafsEvent {
  id: string;
  kind: EventKind;
  /** Catalogue id, e.g. "mission:m-water-path". */
  item: string;
  /** Packed facets of the item: "topic+topic|format|style|difficulty". */
  code: string;
  /** Standardised existing score when it was shown. */
  z: number;
  at: number;
  /** For `accepted`: the packed facets and scores of what was shown beside it, "code@z". */
  over?: string[];
  /** What the engine expected when it showed the item, and whether learning was used. Only to check its own confidence. */
  p?: number;
  learned?: boolean;
}

export type Pin = -1 | 0 | 1;
/** Set by the person, never by the engine. `pins`: less (-1), don't guess (0), more (1). */
export interface NafsPrefs {
  pins: Partial<Record<Facet, Pin>>;
  /** Minutes they said they have; null = not said. */
  minutes: number | null;
  density: 'auto' | 'calm' | 'full';
  /** Everything stays as it is, but nothing is learned and learned guesses are not used. */
  paused: boolean;
}

export const DEFAULT_PREFS: NafsPrefs = { pins: {}, minutes: null, density: 'auto', paused: false };

/** How much is kept and for how long. Children get the least. */
export const LIMITS: Record<AgeBand, { events: number; days: number }> = {
  adult: { events: 150, days: 180 },
  teen: { events: 100, days: 90 },
  child: { events: 40, days: 30 },
};

const r2 = (x: number) => Math.round(x * 100) / 100;
export const encode = (c: Pick<Candidate, 'topics' | 'format' | 'modality' | 'difficulty'>) => `${c.topics.join('+')}|${c.format}|${c.modality ?? ''}|${c.difficulty}`;
export const encodeOver = (code: string, z: number) => `${code}@${r2(z)}`;

export interface Facets { topics: TopicId[]; format: FormatId; modality?: Modality; difficulty: number }
/** Unpacks a code; null for anything outside the vocabulary (an old or tampered record teaches nothing). */
const decoded = new Map<string, Facets | null>();
export function decode(code: string): Facets | null {
  let f = decoded.get(code);
  if (f === undefined) {
    if (decoded.size > 500) decoded.clear();
    decoded.set(code, (f = parse(code)));
  }
  return f;
}
function parse(code: string): Facets | null {
  const [t, f, m, d, extra] = code.split('|');
  if (extra !== undefined || d === undefined) return null;
  const topics = t ? t.split('+') : [];
  const difficulty = Number(d);
  if (topics.length > TOPIC_IDS.length || !topics.every((x) => (TOPIC_IDS as readonly string[]).includes(x))) return null;
  if (!(FORMAT_IDS as readonly string[]).includes(f) || (m && !(STYLE_IDS as readonly string[]).includes(m)) || ![1, 2, 3].includes(difficulty)) return null;
  return { topics: topics as TopicId[], format: f as FormatId, modality: (m || undefined) as Modality | undefined, difficulty };
}
export function decodeOver(s: string): { facets: Facets; z: number } | null {
  const i = s.lastIndexOf('@');
  const facets = i > 0 ? decode(s.slice(0, i)) : null;
  const z = Number(s.slice(i + 1));
  return facets && Number.isFinite(z) ? { facets, z: Math.max(-4, Math.min(4, z)) } : null;
}
