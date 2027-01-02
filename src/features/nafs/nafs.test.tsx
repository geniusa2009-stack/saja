import { beforeEach, describe, expect, it } from 'vitest';
import { useNafs } from '@/store/nafs';
import { useProfile } from '@/store/profile';
import { makeEvent } from '@/domain/nafs/engine';
import type { Candidate } from '@/domain/nafs/types';
import { preferFirst } from '@/services/tutor';

const item: Candidate = { id: 'hub-quran', topics: ['quran'], format: 'study', difficulty: 1, prior: 1 };
const profile = (ageBand: 'adult' | 'child') => useProfile.setState((s) => ({ profile: { ...(s.profile ?? {}), name: 'T', ageBand, level: 'some' } as never }));
const kept = () => Object.keys(localStorage).filter((k) => k.includes('nafs')).map((k) => JSON.parse(localStorage.getItem(k)!).state.events?.length ?? 0).reduce((a, b) => a + b, 0);

beforeEach(() => { localStorage.clear(); useNafs.getState().reset(); });

describe('NAFS on the device', () => {
  it('keeps nothing of a child, even if the setting says yes', () => {
    profile('child');
    useProfile.getState().setMemory('suggestions', true);
    useNafs.getState().record(makeEvent('more', item, 0, Date.now()));
    expect(useNafs.getState().events).toHaveLength(1);
    expect(kept()).toBe(0);
    expect(useNafs.getState().unsent ?? []).toHaveLength(0);
  });
  it('does not write down what a child decides either', () => {
    const saved = () => JSON.parse(Object.entries(localStorage).find(([k]) => k.includes('nafs'))![1] as string).state.prefs.pins;
    profile('child');
    useNafs.getState().pin('topic:quran', -1);
    expect(useNafs.getState().prefs.pins).toEqual({ 'topic:quran': -1 });
    expect(saved()).toEqual({});
    profile('adult');
    useNafs.getState().pin('topic:quran', -1);
    expect(saved()).toEqual({ 'topic:quran': -1 });
  });
  it('keeps an adult history only with consent, and drops it when consent ends', () => {
    profile('adult');
    useProfile.getState().setMemory('suggestions', false);
    useNafs.getState().record(makeEvent('more', item, 0, Date.now()));
    expect(kept()).toBe(0);
    useProfile.getState().setMemory('suggestions', true);
    useNafs.getState().record(makeEvent('less', item, 0, Date.now() + 1));
    expect(kept()).toBeGreaterThan(0);
    useProfile.getState().setMemory('suggestions', false);
    expect(kept()).toBe(0);
  });
});

describe('NAFS and Siraj', () => {
  it('only reorders the follow-up choices that were already there', () => {
    expect(preferFirst(['deep', 'example'] as never, 'example' as never)).toEqual(['example', 'deep']);
    expect(preferFirst(['deep'] as never, 'example' as never)).toEqual(['deep']);
  });
});
