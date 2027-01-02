import { describe, expect, it } from 'vitest';
import { decide, guessesOf, hiddenItems, makeEvent, tidy } from '../engine';
import { Governor, BUDGET, isLightDevice } from '../budget';
import { EXTERNAL_TASKS, route, TASKS, type Task } from '../router';
import { expectCorrect, known, practise, toReview } from '../tracing';
import { decode, decodeOver, DEFAULT_PREFS, encode, FACETS, LIMITS, type Candidate, type EventKind, type NafsEvent } from '../types';
import { learn, phi } from '../preference';
import { applySignal, createLearnerModel } from '../../adaptive';

const DAY = 86_400_000;
const NOW = Date.UTC(2027, 0, 20);
const TOPICS = ['prayer', 'quran', 'history', 'character'] as const;
const FORMATS = ['study', 'mission', 'story'] as const;
const all: Candidate[] = TOPICS.flatMap((t) => FORMATS.flatMap((f) => [1, 2].map((n): Candidate => ({ id: `${f}:${t}-${n}`, topics: [t], format: f, modality: n === 1 ? 'visual' : 'hands-on', difficulty: n === 1 ? 1 : 2, minutes: n * 6, prior: t === 'prayer' ? 10 : 5 }))));
const c = (id: string) => all.find((x) => x.id === id)!;
let n = 0;
const ev = (kind: EventKind, id: string, daysAgo = 1, beside: Candidate[] = []): NafsEvent => ({ ...makeEvent(kind, c(id), 0, NOW - daysAgo * DAY + n++, beside.map((b) => ({ c: b, z: 0 }))) });
const ask = (events: NafsEvent[], prefs = DEFAULT_PREFS, now = NOW) => decide({ candidates: all, events, prefs, level: 'some', now });
const topicsOf = (r: ReturnType<typeof ask>, k = 6) => r.ranked.slice(0, k).map((x) => c(x.id).topics[0]);

describe('NAFS ordering', () => {
  it('changes nothing until someone has said something', () => {
    const existing = [...all].map((x, i) => ({ x, i })).sort((a, b) => b.x.prior - a.x.prior || a.i - b.i).map((r) => r.x.id);
    expect(ask([]).ranked.map((r) => r.id)).toEqual(existing);
    expect(ask([]).basis).toBe('existing');
  });
  it('never adds or removes content', () => {
    const r = ask([ev('less', 'study:prayer-1'), ev('not-now', 'story:quran-1'), ev('more', 'story:history-1')], { ...DEFAULT_PREFS, pins: { 'topic:prayer': -1 }, minutes: 5 });
    expect(r.ranked.map((x) => x.id).sort()).toEqual(all.map((x) => x.id).sort());
  });
  it('generalises from a few answers to content it was never told about', () => {
    const events = [ev('more', 'study:history-1'), ev('more', 'story:history-1'), ev('more', 'mission:history-2'), ev('less', 'study:prayer-1'), ev('less', 'mission:prayer-1')];
    const r = ask(events);
    const place = (id: string) => r.ranked.findIndex((x) => x.id === id);
    expect(place('story:history-2')).toBeLessThan(place('story:prayer-2'));
    expect(r.basis).toBe('learned');
  });
  it('learns from what was chosen over what stood beside it', () => {
    const beside = [c('study:prayer-1'), c('study:quran-1')];
    const events = [1, 2, 3, 4].map((d) => ev('accepted', `${FORMATS[d % 3]}:history-${(d % 2) + 1}`, d, beside));
    const m = learn(events, 2);
    expect(m.mean[FACETS.indexOf('topic:history')]).toBeGreaterThan(m.mean[FACETS.indexOf('topic:prayer')]);
  });
  it('treats "not now" as timing: hidden for a few days, nothing learned', () => {
    const events = [ev('not-now', 'study:prayer-1', 1)];
    expect(ask(events).ranked.at(-1)!.id).toBe('study:prayer-1');
    expect(ask(events, DEFAULT_PREFS, NOW + 5 * DAY).ranked[0].id).toBe('study:prayer-1');
    expect([...learn(events, 2).mean].every((x) => x === 0)).toBe(true);
  });
  it('lets the latest answer about an item win', () => {
    expect(hiddenItems([ev('less', 'study:prayer-1', 3), ev('more', 'study:prayer-1', 1)], NOW).size).toBe(0);
  });
  it('puts what the person decided before any guess', () => {
    const events = ['study', 'story', 'mission'].flatMap((f) => [1, 2].map((k) => ev('more', `${f}:history-${k}`)));
    const r = ask(events, { ...DEFAULT_PREFS, pins: { 'topic:history': -1 } });
    expect(topicsOf(r, all.length - 6)).not.toContain('history');
    expect(topicsOf(ask(events, { ...DEFAULT_PREFS, pins: { 'topic:quran': 1 } }), 3)).toEqual(['quran', 'quran', 'quran']);
  });
  it('keeps "less of this topic" below an item that was only dismissed', () => {
    const r = ask([ev('less', 'study:quran-1')], { ...DEFAULT_PREFS, pins: { 'topic:prayer': -1 } });
    expect(r.ranked.slice(-6).every((x) => c(x.id).topics[0] === 'prayer')).toBe(true);
  });
  it('puts long content last when someone has little time', () => {
    expect(ask([], { ...DEFAULT_PREFS, minutes: 6 }).ranked.slice(0, 12).every((x) => c(x.id).minutes! <= 6)).toBe(true);
  });
  it('uses nothing learned while paused', () => {
    const events = [ev('more', 'study:history-1'), ev('more', 'story:history-1')];
    expect(ask(events, { ...DEFAULT_PREFS, paused: true }).ranked.map((r) => r.id)).toEqual(ask([]).ranked.map((r) => r.id));
  });
  it('moves towards easier content for someone who finds things hard', () => {
    const events = [ev('too-hard', 'study:prayer-2'), ev('too-hard', 'story:quran-2'), ev('too-hard', 'mission:history-2')];
    expect(learn(events, 2).level).toBeLessThan(1.7);
    const first = ask(events).ranked.slice(0, 4);
    expect(first.filter((x) => c(x.id).difficulty === 1).length).toBeGreaterThanOrEqual(3);
  });
  it('cannot be moved far by repeating one answer about one item', () => {
    const many = tidy(Array.from({ length: 30 }, (_, i) => ev('more', 'story:history-1', 1 + i / 100)), 'adult', NOW);
    expect(many).toHaveLength(1);
  });
  it('gives chances between 0 and 1 and says less when it knows less', () => {
    for (const r of ask([ev('more', 'study:history-1')]).ranked) { expect(r.suits).toBeGreaterThan(0); expect(r.suits).toBeLessThan(1); }
    expect(phi(0)).toBeCloseTo(0.5, 6);
    expect(phi(1.96)).toBeCloseTo(0.975, 3);
  });
});

describe('NAFS guesses', () => {
  const liked = ['study', 'story', 'mission'].flatMap((f) => [1, 2].map((k) => ev('more', `${f}:history-${k}`, k)));
  const both = [...liked, ...['study', 'story', 'mission'].flatMap((f) => [1, 2].map((k) => ev('less', `${f}:prayer-${k}`, k)))];
  it('needs more than one item, and says where each guess comes from', () => {
    expect(guessesOf([ev('more', 'study:history-1')], 'some', {})).toEqual([]);
    const g = guessesOf(both, 'some', {}).find((x) => x.facet === 'topic:history')!;
    expect(g).toMatchObject({ direction: 'more', items: 6 });
    expect(g.confidence).toBeGreaterThan(0.8);
    expect(g.lastAt).toBeGreaterThan(NOW - 3 * DAY);
  });
  it('stops guessing about what the person corrected', () => {
    expect(guessesOf(both, 'some', { 'topic:history': 0 }).map((g) => g.facet)).not.toContain('topic:history');
  });
  it('forgets completely: deleting the events gives back the untouched order', () => {
    expect(ask(both).ranked.map((r) => r.id)).not.toEqual(ask([]).ranked.map((r) => r.id));
    expect(ask(both.filter(() => false)).ranked).toEqual(ask([]).ranked);
  });
});

describe('NAFS memory limits', () => {
  it('expires, limits and repairs', () => {
    for (const band of ['adult', 'teen', 'child'] as const) {
      const kept = tidy(Array.from({ length: 400 }, (_, i) => ({ ...ev('more', all[i % all.length].id, (i * 300) / 400), item: `study:x${i}` })), band, NOW);
      expect(kept.length).toBeLessThanOrEqual(LIMITS[band].events);
      expect(kept.every((e) => NOW - e.at <= LIMITS[band].days * DAY)).toBe(true);
    }
    expect(LIMITS.child.events).toBeLessThan(LIMITS.teen.events);
    expect(LIMITS.child.days).toBeLessThan(LIMITS.teen.days);
  });
  it('ignores records outside the vocabulary', () => {
    expect(tidy([{ ...ev('more', 'study:prayer-1'), code: 'devotion|study||1' }], 'adult', NOW)).toEqual([]);
    for (const bad of ['', 'prayer', 'prayer|study|visual|4', 'prayer|study|visual|1|extra', 'mood|study||1', 'prayer|diary||1']) expect(decode(bad)).toBeNull();
    expect(decodeOver('prayer|study||1@abc')).toBeNull();
    expect(decode(encode(c('study:prayer-1')))).toEqual({ topics: ['prayer'], format: 'study', modality: 'visual', difficulty: 1 });
  });
  it('has no field for worship, feelings, time spent, place or words', () => {
    expect(Object.keys(ev('accepted', 'study:prayer-1', 1, [c('story:quran-1')])).sort()).toEqual(['at', 'code', 'id', 'item', 'kind', 'over', 'z']);
    expect(FACETS.every((f) => /^(topic|format|style):/.test(f))).toBe(true);
  });
});

describe('NAFS routing and budget', () => {
  it('fails closed', () => {
    for (const t of TASKS) expect(route(t, {}).external).toBe(false);
    expect(route('read-mind' as Task, { active: true, online: true, approvedAi: true })).toEqual({ engine: 'existing-rules', external: false });
    expect(route('order-content', { active: true, history: true })).toEqual({ engine: 'existing-rules', external: false });
  });
  it('has no outside route for anything personal', () => expect(EXTERNAL_TASKS).toEqual(['answer-knowledge']));
  it('rests when the device is struggling, then comes back', () => {
    let t = 0;
    const g = new Governor(() => t);
    for (let i = 0; i < BUDGET.strikes; i++) g.measure(() => { t += BUDGET.slowMs + 5; });
    expect(g.open).toBe(false);
    expect(g.usage()).toMatchObject({ paused: true, pauses: 1, runs: 3 });
    t += BUDGET.pauseMs;
    expect(g.open).toBe(true);
  });
  it('knows a small device', () => {
    expect(isLightDevice({ memoryGb: 2 })).toBe(true);
    expect(isLightDevice({ saveData: true })).toBe(true);
    expect(isLightDevice({ memoryGb: 8, cores: 8 })).toBe(false);
    expect(isLightDevice({})).toBe(false);
  });
});

describe('knowledge tracing', () => {
  it('rises with right steps, falls with wrong ones and fades with time', () => {
    let t = practise(undefined, true, NOW);
    for (let i = 1; i < 6; i++) t = practise(t, true, NOW + i * 1000);
    expect(known(t, NOW)).toBeGreaterThan(known(undefined, NOW));
    expect(known(practise(t, false, NOW + 9000), NOW + 9000)).toBeLessThan(known(t, NOW + 9000));
    expect(known(t, NOW + 60 * DAY)).toBeLessThan(known(t, NOW));
    expect(expectCorrect(t, NOW)).toBeLessThan(1);
  });
  it('fades more slowly after something is recalled later', () => {
    const first = practise(undefined, true, NOW);
    expect(practise(first, true, NOW + 3 * DAY).h).toBeGreaterThan(first.h);
    expect(practise(first, false, NOW + 3 * DAY).h).toBeLessThan(first.h);
  });
  it('lives in the existing learner model and lists the weakest first', () => {
    let m = createLearnerModel();
    for (let i = 0; i < 6; i++) m = applySignal(m, { type: 'step', topic: 'prayer', concept: 'wudu', correct: true, ms: 1, at: NOW + i });
    for (let i = 0; i < 6; i++) m = applySignal(m, { type: 'step', topic: 'quran', concept: 'alaq', correct: false, ms: 1, at: NOW + i });
    expect(toReview(m.traces!, NOW + DAY, 1.01).map((x) => x.concept)).toEqual(['alaq', 'wudu']);
  });
});
