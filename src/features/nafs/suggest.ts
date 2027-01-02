/** The one way the app asks NAFS for an order. Every screen uses it, so there is one model of the person. */
import { useMemo } from 'react';
import type { Level } from '@/domain/types';
import { decide, guessesOf, makeEvent, modelOf, type Decision, type Ranked } from '@/domain/nafs/engine';
import { Governor, isLightDevice } from '@/domain/nafs/budget';
import { route, type Engine } from '@/domain/nafs/router';
import type { Candidate, EventKind, NafsEvent, NafsPrefs } from '@/domain/nafs/types';
import { useNafs } from '@/store/nafs';
import { useProfile } from '@/store/profile';

export const governor = new Governor();

export interface Suggested extends Decision { engine: Engine; now: number }
/** Orders content that is already allowed for this person. It can move things, never add them. */
export function order(candidates: readonly Candidate[], events: readonly NafsEvent[], prefs: NafsPrefs, level: Level, now = Date.now()): Suggested {
  const { engine } = route('order-content', { active: !prefs.paused, history: events.length > 0, budget: governor.open });
  // Without the learned part, what the person decided themself and "not now" still count.
  const run = () => decide({ candidates, events, prefs: engine === 'learned' ? prefs : { ...prefs, paused: true }, level, now });
  return { ...(engine === 'learned' ? governor.measure(run) : run()), engine, now };
}

export function useOrder(candidates: readonly Candidate[]): Suggested {
  const events = useNafs((s) => s.events);
  const prefs = useNafs((s) => s.prefs);
  const level = useProfile((s) => s.profile?.level ?? 'beginner');
  return useMemo(() => order(candidates, events, prefs, level), [candidates, events, prefs, level]);
}

/** Notes something the person did with a suggestion. `beside` is what else was on the screen. */
export function tell(kind: EventKind, c: Candidate, r?: Ranked, beside: readonly { c: Candidate; z: number }[] = [], learned = false) {
  const e = makeEvent(kind, c, r?.z ?? 0, Date.now(), beside);
  useNafs.getState().record({ ...e, ...(r ? { p: Math.round(r.suits * 100) / 100, learned } : {}) });
}

/* ── How missions and the world adapt ─────────────────────────── */

export interface Support {
  /** Offer demonstrations first. */
  demonstrate: boolean;
  /** More or less help along the way. */
  help: 'more' | 'usual' | 'less';
  /** Where the person stands on the 1–3 difficulty scale, from their own ratings; null when they gave too few. */
  level: number | null;
}
export function supportFor(events: readonly NafsEvent[], prefs: NafsPrefs, level: Level): Support {
  const learned = route('set-difficulty', { active: !prefs.paused, history: events.length > 0 }).engine === 'learned';
  const guess = (f: 'style:visual' | 'style:guided') => prefs.pins[f] === 1 || (prefs.pins[f] === undefined && learned && guessesOf(events, level, prefs.pins).some((g) => g.facet === f && g.direction === 'more'));
  const m = learned ? modelOf(events, level) : null;
  const rated = m && m.ratings >= 2 ? m.level : null;
  return { demonstrate: guess('style:visual'), help: guess('style:guided') || (rated !== null && rated <= 1.5) ? 'more' : rated !== null && rated >= 2.5 ? 'less' : 'usual', level: rated };
}
export function useSupport(): Support {
  const events = useNafs((s) => s.events);
  const prefs = useNafs((s) => s.prefs);
  const level = useProfile((s) => s.profile?.level ?? 'beginner');
  return useMemo(() => supportFor(events, prefs, level), [events, prefs, level]);
}

/** Read on the device when needed; never stored or sent. */
export function lightDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return isLightDevice({ memoryGb: n.deviceMemory, cores: n.hardwareConcurrency || undefined, saveData: n.connection?.saveData });
}
