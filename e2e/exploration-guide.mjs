/**
 * Living World V3 exploration journal in a real browser: English desktop and Arabic phone.
 * Opening it lists every place, takes focus and pauses the traveller; closing it (Escape or ×)
 * gives focus back and lets the traveller move again. Its button must not cover the header's
 * controls, and both states must pass axe WCAG 2.1 A/AA.
 */
import { BASE, SHOTS, launch, onboard, watch } from './lib.mjs';
import axe from 'axe-core';

const errors = [];
const browser = await launch();
const T = {
  en: { explore: /explore the village/i, open: 'Explore places', dialog: 'Village exploration guide', close: 'Close exploration guide', summary: /0 of 4 places discovered/ },
  ar: { explore: /استكشف القرية/, open: 'دليل الأماكن', dialog: 'دليل استكشاف القرية', close: 'إغلاق دليل الاستكشاف', summary: /اكتشفت 0 من 4 أماكن/ },
};
const overlap = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function run(locale, viewport) {
  const t = T[locale];
  const context = await browser.newContext({ locale: locale === 'ar' ? 'ar-EG' : 'en-GB', viewport, reducedMotion: 'reduce' });
  const page = await context.newPage();
  watch(page, errors);
  const axeCheck = async (state) => {
    await page.evaluate(axe.source);
    const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map((x) => `${x.id} (${x.nodes.length})`));
    if (v.length) throw new Error(`${locale} ${state}: accessibility violations: ${v.join(', ')}`);
  };
  await onboard(page, { name: locale === 'ar' ? 'مريم' : 'Guide tester', locale, band: locale === 'ar' ? '١٨ فأكثر' : /18 or older/i });
  await page.locator('.w-marker').first().click();
  await page.getByRole('button', { name: t.explore }).click();
  const x = () => page.getByTestId('three-player-state').getAttribute('data-x').then(Number);
  await page.waitForFunction(() => document.querySelector('[data-testid="three-player-state"]')?.getAttribute('data-x') === '220.0', null, { timeout: 45_000 });

  const trigger = page.getByRole('button', { name: t.open, exact: true });
  await trigger.waitFor();
  const box = await trigger.boundingBox();
  for (const control of await page.locator('.play-world__header button, [data-testid="village-discovery-progress"]').all()) {
    if (overlap(box, await control.boundingBox())) throw new Error(`${locale}: the journal button covers "${await control.innerText()}"`);
  }
  await page.screenshot({ path: `${SHOTS}/guide-${locale}-closed.png` });

  await trigger.click();
  const dialog = page.getByRole('dialog', { name: t.dialog });
  await dialog.getByText(t.summary).waitFor();
  if ((await dialog.locator('li').count()) !== 4) throw new Error(`${locale}: the journal does not list the four places`);
  if (!(await page.getByRole('button', { name: t.close }).evaluate((el) => el === document.activeElement))) throw new Error(`${locale}: focus did not move into the journal`);
  const d = await dialog.boundingBox();
  if (d.x < 0 || d.x + d.width > viewport.width || d.y + d.height > viewport.height) throw new Error(`${locale}: the journal leaves the screen ${JSON.stringify(d)}`);
  await page.screenshot({ path: `${SHOTS}/guide-${locale}-open.png` });
  await axeCheck('journal open');

  // Paused: holding "forward" for many rendered frames does not move the traveller.
  await page.getByRole('application').focus();
  const before = await x();
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(2500);
  if (Math.abs((await x()) - before) > 1) throw new Error(`${locale}: the traveller moved while the journal was open`);
  await page.keyboard.up('ArrowUp');

  await page.getByRole('button', { name: t.close }).focus();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  if (!(await trigger.evaluate((el) => el === document.activeElement))) throw new Error(`${locale}: focus did not return to the journal button`);
  await page.getByRole('application').focus();
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction((from) => Number(document.querySelector('[data-testid="three-player-state"]')?.getAttribute('data-x')) > from + 20, before, { timeout: 45_000 });
  await page.keyboard.up('ArrowUp');
  await context.close();
  console.log(`✓ Exploration journal (${locale}, ${viewport.width}×${viewport.height}): four places, focus, pause/resume, no covered controls, axe clean`);
}

try {
  await run('en', { width: 1280, height: 800 });
  await run('ar', { width: 390, height: 844 });
  if (errors.length) throw new Error(errors.slice(0, 5).join(' | '));
} finally {
  await browser.close();
}
