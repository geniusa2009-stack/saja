/**
 * The full measurement. `--split=dev` is for checking; `--split=sealed` is the one that counts.
 * It refuses to run if the sealed test no longer matches its fingerprint.
 *   npx tsx --tsconfig tsconfig.app.json evaluation/nafs/run.ts --split=sealed --write
 * `--part=k/n` measures every n-th person only, so parts can run side by side; `--join` adds them up.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { EXPERIENCE_CATALOG } from '../../src/features/experience/catalog.ts';
import { recommendationScore } from '../../src/features/experience/experienceModel.ts';
import { decide, makeEvent } from '../../src/domain/nafs/engine.ts';
import { SETTINGS } from '../../src/domain/nafs/preference.ts';
import { TRACING } from '../../src/domain/nafs/tracing.ts';
import { DEFAULT_PREFS, LIMITS, type Candidate } from '../../src/domain/nafs/types.ts';
import { EXTERNAL_TASKS } from '../../src/domain/nafs/router.ts';
import { fitScale, loss, people, runLearner, runPerson, summarise, type PersonResult } from './evaluate.ts';
import { bound, makePerson, mean, profileOf, PROTOCOL, sealOf } from './protocol.ts';

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const split = arg('split') === 'sealed' ? 'sealed' : 'dev';
const parts = arg('parts') ?? 'node_modules/.tmp/nafs';
const seal = JSON.parse(readFileSync(new URL('./seal.json', import.meta.url), 'utf8')) as { version: number; sha256: string };
if (sealOf(EXPERIENCE_CATALOG) !== seal.sha256) throw new Error('The sealed test has changed since it was fixed. Results would not count.');
const settings = createHash('sha256').update(JSON.stringify([SETTINGS, TRACING])).digest('hex').slice(0, 16);

const part = arg('part');
if (part) {
  const [k, n] = part.split('/').map(Number);
  const rs = people(split).filter((_, i) => i % n === k).flatMap((p) => PROTOCOL.noiseSeeds.map((noise) => ({ noise, r: runPerson(p, noise) })));
  mkdirSync(parts, { recursive: true });
  writeFileSync(`${parts}/${split}-${k}-of-${n}.json`, JSON.stringify({ settings, seal: seal.sha256, rs }));
  console.log(`part ${part}: ${rs.length} runs`);
  process.exit(0);
}

let all: { noise: number; r: PersonResult }[] = [];
const files = readdirSync(parts).filter((f) => f.startsWith(`${split}-`));
for (const f of files) {
  const p = JSON.parse(readFileSync(`${parts}/${f}`, 'utf8')) as { settings: string; seal: string; rs: typeof all };
  if (p.settings !== settings || p.seal !== seal.sha256) throw new Error(`${f} was measured with other settings.`);
  all = all.concat(p.rs);
}
const ids = people(split).map((p) => p.id);
if (all.length !== ids.length * PROTOCOL.noiseSeeds.length) throw new Error(`Incomplete: ${all.length} of ${ids.length * PROTOCOL.noiseSeeds.length} runs.`);

/**
 * One row a person: the average of their runs. People are the unit that is resampled.
 * E7 counts only runs where six other suggestions exist, as the protocol says. The first join of the
 * sealed results missed that condition; docs/nafs/RESULTS.md records the correction.
 */
const byPerson = ids.map((id): PersonResult => {
  const rs = all.filter((x) => x.r.id === id).map((x) => x.r);
  return { ...rs[0], learned: rs[0].learned.map((_, i) => mean(rs.map((r) => r.learned[i]))), calibration: rs.flatMap((r) => r.calibration), events: Math.max(...rs.map((r) => r.events)), bytes: Math.max(...rs.map((r) => r.bytes)), corrected: { before: mean(rs.map((r) => r.corrected.before)), after: Math.max(0, ...rs.filter((r) => r.corrected.possible).map((r) => r.corrected.after)), possible: rs.some((r) => r.corrected.possible) } };
});
const s = summarise(byPerson);
const perSeed = PROTOCOL.noiseSeeds.map((noise) => { const x = summarise(all.filter((a) => a.noise === noise).map((a) => a.r)); return { noise, overExisting: x.overExisting, overNone: x.overNone }; });

// Knowledge tracing. Both scales are fitted on development learners only.
const dev = Array.from({ length: PROTOCOL.learnersDev }, (_, i) => runLearner('dev', i)).flatMap((l) => l.steps);
const scaleOld = fitScale(dev.map((q) => ({ p: q.old, y: q.y })));
const scaleNew = fitScale(dev.map((q) => ({ p: q.nafs, y: q.y })));
const constant = mean(dev.map((q) => q.y));
const learners = Array.from({ length: split === 'dev' ? PROTOCOL.learnersDev : PROTOCOL.learnersSealed }, (_, i) => runLearner(split, i)).filter((l) => l.steps.length);
const per = (f: (q: (typeof dev)[number]) => number) => learners.map((l) => mean(l.steps.map(f)));
const lossNew = per((q) => loss(q.nafs, q.y, scaleNew));
const lossOld = per((q) => loss(q.old, q.y, scaleOld));
const lossConstant = per((q) => loss(constant, q.y, [1, 0]));
const diff = (a: number[], b: number[]) => a.map((x, i) => x - b[i]);
const right = learners.map((l) => l.nafsRight - l.oldRight);

// Cost, on a full adult history and the whole catalogue.
const p0 = makePerson('dev', 0);
const candidates = EXPERIENCE_CATALOG.map((i): Candidate => ({ id: i.id, topics: i.topics, format: i.format, modality: i.modality, difficulty: i.difficulty, prior: recommendationScore(i, profileOf(p0)) }));
const full = (k: number) => Array.from({ length: LIMITS.adult.events }, (_, i) => makeEvent((['accepted', 'more', 'less', 'completed', 'too-hard'] as const)[i % 5], candidates[(i * 7 + k) % candidates.length], 0.5, 1e12 + i * 1000 + k, candidates.slice(i % 50, (i % 50) + 5).map((c) => ({ c, z: 0.1 }))));
const time = (f: (k: number) => void, n = 300) => { const t = Array.from({ length: n }, (_, k) => { const a = performance.now(); f(k); return performance.now() - a; }).slice(50).sort((a, b) => a - b); return { p50: t[Math.floor(t.length / 2)], p95: t[Math.floor(t.length * 0.95)] }; };
const histories = Array.from({ length: 300 }, (_, k) => full(k));
const ask = (events: ReturnType<typeof full>) => decide({ candidates, events, prefs: DEFAULT_PREFS, level: p0.level, now: 1e12 + 1e9 });
const learnAndRank = time((k) => ask(histories[k]));
ask(histories[0]);
const rankOnly = time(() => ask(histories[0]));
const bytes = JSON.stringify(histories[0]).length;
const externalForPersonalisation = EXTERNAL_TASKS.filter((t) => t !== 'answer-knowledge').length;

const e = { overExisting: s.overExisting, overNone: s.overNone, growth: s.growth };
const k = s.byKind as Record<string, { people: number; existing: number; learned: number; mean: number; lower: number }>;
const upperVsOld = bound(diff(lossNew, lossOld), 0.95);
const upperVsConstant = bound(diff(lossNew, lossConstant), 0.95);
const criteria = {
  E1: e.overExisting.mean >= 0.05 && e.overExisting.lower > 0,
  E2: e.overNone.mean >= 0.05 && e.overNone.lower > 0,
  E3: e.growth.lower > 0,
  E4: k.aligned.mean >= -0.02 && k.random.mean >= -0.02,
  E5: s.worse <= 0.1,
  E6: s.ece <= 0.08,
  E7: s.correction.worstAfter === 0,
  E8: k.drift.lower > 0,
  E9: upperVsOld < 0 && upperVsConstant < 0,
  E10: bound(right, 0.05) > 0,
  E11: perSeed.every((x) => x.overExisting.mean >= 0.05 && x.overExisting.lower > 0 && x.overNone.mean >= 0.05 && x.overNone.lower > 0),
  C1: rankOnly.p95 <= 5 && learnAndRank.p95 <= 10 && bytes <= 32768 && externalForPersonalisation === 0,
};
const r3 = (x: unknown): unknown => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : Array.isArray(x) ? x.map(r3) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([a, b]) => [a, r3(b)])) : x);
const out = r3({
  protocol: PROTOCOL.version, split, seal: seal.sha256, settings, simulated: true,
  people: byPerson.length, runs: all.length, learners: learners.length,
  relevance: s.relevance, ...e, byKind: k, regressions: s.worse, calibrationError: s.ece, correction: { ...s.correction, eligibleRuns: all.filter((x) => x.r.corrected.possible).length }, perSeed,
  tracing: { loss: { nafs: mean(lossNew), existing: mean(lossOld), constant: mean(lossConstant) }, upperVsExisting: upperVsOld, upperVsConstant, weakestFound: { nafs: mean(learners.map((l) => l.nafsRight)), existing: mean(learners.map((l) => l.oldRight)), chance: mean(learners.map((l) => l.chance)), lower: bound(right, 0.05) } },
  cost: { rank: rankOnly, learnAndRank, bytes, externalForPersonalisation },
  criteria, selfLearning: criteria.E1 && criteria.E2 && criteria.E3 && criteria.E11,
});
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes('--write')) writeFileSync(new URL('../../src/content/nafsEvaluation.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
