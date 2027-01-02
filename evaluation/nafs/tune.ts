/** Chooses settings on DEVELOPMENT people and learners only. Never touches the sealed split. */
import { SETTINGS, type Settings } from '../../src/domain/nafs/preference.ts';
import { TRACING, type TracingSettings } from '../../src/domain/nafs/tracing.ts';
import { ece, fitScale, loss, people, runLearner, runPerson, summarise } from './evaluate.ts';
import { mean, PROTOCOL, rng } from './protocol.ts';

const budget = Number(process.argv.find((a) => a.startsWith('--seconds='))?.split('=')[1] ?? 40) * 1000;
const offset = process.argv.find((a) => a.startsWith('--seed='))?.split('=')[1] ?? '1';
const dev = people('dev');
const r = rng(`tune/${offset}`);
const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
const score = (s: Settings) => {
  const rs = dev.flatMap((p) => [101, 102, 103].map((n) => runPerson(p, n, s)));
  const gain = (k?: string) => mean(rs.filter((x) => !k || x.kind === k).map((x) => x.learned[x.learned.length - 1] - x.none));
  // Harm is counted per person, over all their runs, as the protocol does.
  const worse = mean(dev.map((p) => (mean(rs.filter((x) => x.id === p.id).map((x) => x.learned[x.learned.length - 1] - x.none)) < -0.05 ? 1 : 0)));
  return { rs, goal: gain() - 2 * Math.max(0, -gain('aligned')) - Math.max(0, -gain('random')) - 0.3 * worse, worse };
};

if (process.argv.includes('--tracing')) {
  const all = (s: TracingSettings) => { const ls = Array.from({ length: PROTOCOL.learnersDev }, (_, i) => runLearner('dev', i, s)); const pts = ls.flatMap((l) => l.steps.map((q) => ({ p: q.nafs, y: q.y }))); const sc = fitScale(pts); return { loss: mean(pts.map((q) => loss(q.p, q.y, sc))), right: mean(ls.map((l) => l.nafsRight)), scale: sc, ls }; };
  let best = { s: TRACING, v: all(TRACING) };
  const t0 = Date.now();
  let n = 0;
  while (Date.now() - t0 < budget) {
    const s = { ...best.s, [pick(['start', 'guess', 'slip', 'learn', 'halfLife', 'grow', 'shrink', 'floor'])]: 0 } as TracingSettings;
    const grid: Record<string, number[]> = { start: [0.2, 0.35, 0.5], guess: [0.15, 0.25, 0.35], slip: [0.05, 0.1, 0.15, 0.2], learn: [0.04, 0.08, 0.12, 0.2], halfLife: [8, 14, 20, 30, 45], grow: [1, 1.25, 1.5, 2], shrink: [0.5, 0.7, 0.85, 1], floor: [0, 0.1, 0.15, 0.25] };
    for (const k of Object.keys(grid)) if (!s[k as keyof TracingSettings] && k !== 'floor' || (k === 'floor' && s.floor === 0)) (s as Record<string, number>)[k] = pick(grid[k]);
    const v = all(s); n++;
    if (v.loss - 0.05 * v.right < best.v.loss - 0.05 * best.v.right) best = { s, v };
  }
  const old = best.v.ls.flatMap((l) => l.steps.map((q) => ({ p: q.old, y: q.y })));
  console.log(JSON.stringify({ tried: n, best: best.s, loss: best.v.loss, right: best.v.right, oldLoss: mean(old.map((q) => loss(q.p, q.y, fitScale(old)))), oldRight: mean(best.v.ls.map((l) => l.oldRight)), chance: mean(best.v.ls.map((l) => l.chance)), scale: best.v.scale }));
} else {
  const grid: { [K in keyof Settings]?: number[] } = { prior: [0.1, 0.2, 0.35, 0.5, 0.7], spread: [0.3, 0.45, 0.6, 0.9, 1.2], noise: [0.5, 0.8, 1.2, 2], choice: [0.2, 0.5, 1, 1.5], completed: [0, 0.15, 0.3], halfLife: [15, 30, 60, 120], perItem: [1, 1.5, 2.5], doubt: [0, 0.1, 0.25, 0.5], challenge: [0, 0.3, 0.6, 1] };
  let best = { s: { ...SETTINGS }, ...score(SETTINGS) };
  const t0 = Date.now();
  let n = 0;
  while (Date.now() - t0 < budget) {
    const s = { ...best.s };
    for (let k = r() < 0.5 ? 1 : 2; k > 0; k--) { const key = pick(Object.keys(grid) as (keyof Settings)[]); s[key] = pick(grid[key]!); }
    const v = score(s); n++;
    if (v.goal > best.goal) best = { s, ...v };
  }
  // The probability scale does not change the order, so two runs a person hold all it needs:
  // without blur the log-odds are the value itself, and with blur 1 they reveal the doubt.
  const odds = (q: number) => Math.log(q / (1 - q));
  const raw = dev.slice(0, 50).flatMap((p) => {
    const plain = runPerson(p, 101, { ...best.s, slope: 1, offset: 0, blur: 0 }).calibration;
    const blurred = runPerson(p, 101, { ...best.s, slope: 1, offset: 0, blur: 1 }).calibration;
    return plain.map((x, i) => { const v = odds(x.p); const d = odds(blurred[i].p); return { v, d2: Math.abs(d) > 1e-6 ? Math.max(0, (v / d) ** 2 - 1) : 0, y: x.y }; });
  });
  let cal = { slope: 0, offset: 0, blur: 0, e: 1 };
  for (const slope of [0.75, 1, 1.5, 2, 2.5, 3]) for (const off of [-0.4, -0.2, 0, 0.2]) for (const blur of [0, 1, 2]) {
    const e = ece(raw.map((x) => ({ p: 1 / (1 + Math.exp(-(slope * x.v + off) / Math.sqrt(1 + blur * x.d2))), y: x.y })));
    if (e < cal.e) cal = { slope, offset: off, blur, e };
  }
  console.log(JSON.stringify({ tried: n, settings: { ...best.s, slope: cal.slope, offset: cal.offset, blur: cal.blur }, ece: cal.e, goal: best.goal, worsePeople: best.worse, x: summarise(best.rs) }, null, 1));
}
