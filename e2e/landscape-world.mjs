/** Regression: mobile landscape must keep world places usable without sacrificing the journey panel. */
import { BASE, SHOTS, launch, onboard, watch } from './lib.mjs';

const browser = await launch();
const errors = [];
const viewports = [{ width: 844, height: 390 }, { width: 896, height: 414 }];
const overlaps = (a, b) => {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return x * y > 100;
};

try {
  for (const locale of ['en', 'ar']) {
    for (const viewport of viewports) {
      const ar = locale === 'ar';
      const context = await browser.newContext({
        locale: ar ? 'ar-EG' : 'en-GB', viewport, isMobile: true,
        hasTouch: true, reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      watch(page, errors);
      await onboard(page, { name: ar ? 'مريم' : 'Landscape tester', locale, band: ar ? '١٨ فأكثر' : /18 or older/i });
      await page.goto(BASE);
      await page.locator('.w-marker').first().waitFor();
      const toggle = page.locator('.hud-landscape-toggle');
      await toggle.waitFor({ state: 'visible' });
      if (await toggle.getAttribute('aria-expanded') !== 'false') throw new Error('Landscape panel must start collapsed');
      if (await page.locator('.hud-card').isVisible()) throw new Error('The full journey card obscures the landscape world');

      // The first frame is drawn before the camera reaches its resting place. Measure what people actually see.
      await page.waitForFunction(() => {
        const now = [...document.querySelectorAll('.w-marker')].map((el) => { const r = el.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}`; }).join(' ');
        const w = window;
        w.__still = w.__last === now ? (w.__still ?? 0) + 1 : 0;
        w.__last = now;
        return w.__still >= 4;
      }, null, { polling: 150, timeout: 15_000 });
      const measure = await page.evaluate(() => {
        const rect = (el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        const visible = (el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight;
        };
        return {
          markers: [...document.querySelectorAll('.w-marker')].filter(visible).map((el) => ({ name: el.getAttribute('aria-label'), box: rect(el) })),
          hud: [...document.querySelectorAll('.hud-greet, .hud-actions, .hud-landscape-toggle')].filter(visible).map((el) => ({ name: el.className, box: rect(el) })),
        };
      });
      if (!measure.markers.length) throw new Error(`${locale} ${viewport.width}: no visible world markers`);
      for (const marker of measure.markers) {
        for (const hud of measure.hud) {
          if (overlaps(marker.box, hud.box)) {
            throw new Error(`${locale} ${viewport.width}: world marker "${marker.name}" overlaps ${hud.name}`);
          }
        }
      }
      await page.screenshot({ path: `${SHOTS}/landscape-${locale}-${viewport.width}-collapsed.png` });
      await toggle.click();
      if (await toggle.getAttribute('aria-expanded') !== 'true') throw new Error('Panel did not expand');
      await page.locator('#world-journey-panel').waitFor({ state: 'visible' });
      const scrollable = await page.locator('.hud-bottom').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.top >= 0 && r.bottom <= innerHeight && s.overflowY === 'auto';
      });
      if (!scrollable) throw new Error(`${locale}: expanded panel is clipped or not scrollable`);
      await page.screenshot({ path: `${SHOTS}/landscape-${locale}-${viewport.width}-expanded.png` });
      await toggle.click();
      if (await page.locator('.hud-card').isVisible()) throw new Error('Panel failed to collapse');
      await context.close();
      console.log(`✓ Landscape ${locale} ${viewport.width}×${viewport.height}: markers clear; panel accessible`);
    }
  }
  if (errors.length) throw new Error(errors.slice(0, 5).join(' | '));
} finally {
  await browser.close();
}
