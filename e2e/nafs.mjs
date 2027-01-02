/**
 * NAFS in the real app: off by default, learns only after a yes, explains itself, can be corrected
 * and deleted, and keeps nothing about a child.
 *   sh e2e/serve.sh && node e2e/nafs.mjs
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { BASE, check, launch, onboard, watch } from './lib.mjs';

const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const browser = await launch();
const errors = [];
const api = (page, path) => page.evaluate(async (p) => (await fetch(`/api${p}`)).json(), path);
const until = (page, want) => page.waitForFunction(async (n) => ((await (await fetch('/api/nafs')).json()).events.length === n), want, { timeout: 15_000 });
const cards = (page) => page.locator('.exph-pick .exph-card').evaluateAll((xs) => xs.map((x) => x.getAttribute('href')));
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const audit = async (page, where) => {
  await page.addScriptTag({ path: AXE });
  const bad = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => `${v.id}: ${v.nodes[0].target}`));
  assert(!bad.length, `${where}: ${bad.join(' | ')}`);
};
try {
  const ctx = await browser.newContext({ locale: 'en-GB', viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', bypassCSP: true });
  const page = await ctx.newPage();
  watch(page, errors);
  await onboard(page, { name: 'Nafs reviewer', landing: 'native' });

  await check('learning is off until the person turns it on', async () => {
    await page.goto(`${BASE}/home`);
    await page.locator('.exph-pick').first().waitFor();
    await page.locator('.nafs-note__why').first().click();
    await page.locator('.nafs-note__answers').getByRole('button').first().click();
    await page.waitForTimeout(1500);
    const s = await api(page, '/nafs');
    assert(s.on === false && s.events.length === 0, 'something was stored without consent');
  });
  await check('the switch is in plain sight and the server agrees', async () => {
    await page.goto(`${BASE}/profile/suggestions`);
    await page.getByRole('heading', { name: 'How SAJA chooses for you' }).waitFor();
    await page.getByRole('switch', { name: 'Learn from my choices' }).click();
    await page.waitForFunction(async () => (await (await fetch('/api/nafs')).json()).on === true, null, { timeout: 15_000 });
  });
  await check('an answer is remembered, and "less" moves that suggestion away', async () => {
    const had = (await api(page, '/nafs')).events.length;
    await page.goto(`${BASE}/home`);
    await page.locator('.exph-pick').first().waitFor();
    const before = await cards(page);
    await page.locator('.nafs-note__why').first().click();
    await page.locator('.nafs-note__answers').first().getByRole('button', { name: /less/i }).click();
    await until(page, had + 1);
    await page.reload();
    await page.locator('.exph-pick').first().waitFor();
    const after = await cards(page);
    assert(before[0] !== after[0] && !after.includes(before[0]), `still suggested: ${before[0]}`);
  });
  await check('the history can be read and deleted, here and on the server', async () => {
    await page.goto(`${BASE}/profile/suggestions`);
    await page.getByText('Show the list').click();
    assert((await page.getByTestId('nafs-events').getByRole('listitem').count()) >= 1, 'history is empty');
    await audit(page, 'settings, English');
    await page.getByRole('button', { name: 'Delete all' }).click();
    await until(page, 0);
  });
  await check('personalisation never calls anything outside SAJA', async () => {
    const outside = [];
    page.on('request', (r) => { if (!r.url().startsWith(BASE) && /^https?:/.test(r.url())) outside.push(r.url()); });
    await page.goto(`${BASE}/home`);
    await page.locator('.exph-pick').first().waitFor();
    await audit(page, 'home');
    assert(!outside.length, outside.join(', '));
  });
  await ctx.close();

  const kid = await browser.newContext({ locale: 'ar-EG', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', bypassCSP: true });
  const child = await kid.newPage();
  watch(child, errors);
  await onboard(child, { locale: 'ar', band: 'أقل من ١٣', name: 'سارة', landing: 'native' });
  await check('a child can answer, but nothing is kept on the device or the server', async () => {
    await child.goto(`${BASE}/home`);
    await child.locator('.nafs-note__why').first().click();
    await child.locator('.nafs-note__answers').first().getByRole('button').first().click();
    await child.waitForTimeout(1500);
    const kept = await child.evaluate(() => Object.keys(localStorage).filter((k) => /nafs/.test(k)).map((k) => JSON.parse(localStorage.getItem(k)).state?.events?.length ?? 0));
    assert(kept.every((n) => n === 0), `kept on the device: ${kept}`);
    const s = await api(child, '/nafs');
    assert(s.on === false && s.events.length === 0, 'kept on the server');
  });
  await check('a child cannot turn learning on', async () => {
    await child.goto(`${BASE}/profile/suggestions`);
    const sw = child.getByRole('switch').first();
    await sw.waitFor();
    assert(await sw.isDisabled(), 'the switch works for a child');
    await audit(child, 'settings, Arabic phone');
  });
  await kid.close();
  if (errors.length) throw new Error(errors.slice(0, 5).join(' | '));
} finally {
  await browser.close();
}
