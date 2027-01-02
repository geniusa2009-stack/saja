/** Orders SAJA's own mission recommendations. Used by the app and by the server's day plan, so both agree. */
import type { Recommendation } from '../adaptive.ts';
import type { Level, Mission } from '../types.ts';
import { decide, type Ranked } from './engine.ts';
import type { Candidate, NafsEvent, NafsPrefs } from './types.ts';

export const missionCandidate = (m: Mission, prior = 0): Candidate => ({ id: `mission:${m.id}`, topics: [m.topic], format: 'mission', modality: m.modality, difficulty: m.difficulty, minutes: m.minutes, prior });

export type RankedRecommendation = Recommendation & { rank: Ranked };
/** `recs` is already filtered for age, unlocks and completion. Nothing is added or removed here. */
export function orderMissions(recs: readonly Recommendation[], events: readonly NafsEvent[], prefs: NafsPrefs, level: Level, now: number): RankedRecommendation[] {
  const byId = new Map(recs.map((r) => [`mission:${r.mission.id}`, r]));
  return decide({ candidates: recs.map((r) => missionCandidate(r.mission, r.score)), events, prefs, level, now }).ranked.map((rank) => ({ ...byId.get(rank.id)!, rank }));
}
