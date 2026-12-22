import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect } from './fixture';

/** Axe (WCAG 2.0/2.1/2.2 A+AA) posle poruka i animacija: nijedno serious/critical kršenje, i strana se ne širi preko ekrana. */
export async function pristupacnoIUEkranu(page: Page): Promise<void> {
  // traka poruka (Material) menja providnost dok se pojavljuje i nestaje, pa se meri tek kad nestane
  await expect(page.locator('mat-snack-bar-container')).toHaveCount(0, { timeout: 12_000 });
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(
      // završena animacija sa `fill: forwards` (traka poruka) ostaje na spisku, ali više ništa ne menja
      a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}
