import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixture';
import { NOVA_PODESAVANJA } from './mock-online-testovi';

/*
 * Učionica uživo (`/testovi/ucionica`): više online testova istog termina na jednom ekranu. Dva testa u toku („Kolokvijum 1“ i
 * „Kolokvijum 2“), Ana na oba: jedna kartica sa dva reda, „Potvrdi indeks“ šalje po jedan zahtev za svaki test, „Proširi“ i axe
 * u dan i noć režimu. Raspored mesta je po studentu (`gfs.ucionica-uzivo.v1`).
 */

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
}

test.describe('online testovi: Učionica uživo', () => {
  test('dva testa, jedna kartica sa dva reda, potvrda indeksa na oba, raspored po studentu', async ({ page, mock }) => {
    test.slow();
    const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    mock.online.usaoStudent(zadaci);
    mock.online.predaoStudent(teorija, { 1: '13', 2: 2 });

    await page.goto('testovi');
    await page.locator('[data-ucionica-uzivo]').click();
    await expect(page).toHaveURL(/testovi\/ucionica$/);
    await expect(page.locator('[data-traka-testa]')).toHaveCount(2);
    await expect(page.locator('[data-brojaci]')).toHaveCount(2);

    // Ana je ušla u oba testa i nema mesto: jedna stavka u „Nisu raspoređeni“
    await expect(page.locator('[data-nerasp]')).toHaveCount(1);
    await page.locator('[data-mesto="1-1"]').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem').first().click();
    const kartica = page.locator('[data-mesto="1-1"][data-student]');
    await expect(kartica).toBeVisible();
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    await expect(kartica.locator('[data-red-testa]')).toHaveCount(2);
    await expect(kartica.locator('[data-red-testa]').nth(0)).toContainText('Kolokvijum 1');
    await expect(kartica.locator('[data-red-testa]').nth(1)).toContainText('predao');
    await expect(kartica.locator('[data-indeks]')).toHaveCount(1);

    // jedna „Potvrdi indeks“ potvrđuje na oba testa, redom
    await kartica.click();
    await page.locator('[data-akcija-potvrdi-sve]').click();
    await expect.poll(() => mock.zahteviZa(/^test\/\d+\/online\/primerci\/\d+\/identitet$/, 'POST').length).toBe(2);
    const putanje = mock.zahteviZa(/^test\/\d+\/online\/primerci\/\d+\/identitet$/, 'POST').map(z => z.putanja);
    expect(putanje.some(x => x.startsWith(`test/${zadaci}/`))).toBe(true);
    expect(putanje.some(x => x.startsWith(`test/${teorija}/`))).toBe(true);
    await expect(page.locator('[data-akcija-potvrdi-sve]')).toHaveCount(0);

    // raspored je po studentu i ostaje posle ponovnog učitavanja
    await page.reload();
    await expect(page.locator('[data-mesto="1-1"][data-student]')).toBeVisible();
  });

  test('preko celog ekrana: zbir po testu, sva mesta stanu, Esc', async ({ page, mock }) => {
    test.slow();
    const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    mock.online.usaoStudent(zadaci);
    mock.online.usaoStudent(teorija);
    await page.addInitScript(() =>
      localStorage.setItem('gfs.ucionica-uzivo.v1', JSON.stringify({ redovi: 5, kolone: 3, tabla: 'levo', mesta: { '1-1': 1 } })));
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-mesto="1-1"][data-student]')).toBeVisible();
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();
    await expect(page.locator('[data-zbir-testa]')).toHaveCount(2);
    const vp = page.viewportSize()!;
    const okvir = await page.locator('[data-pun]').boundingBox();
    expect(okvir).toMatchObject({ x: 0, y: 0, width: vp.width, height: vp.height });
    for (const m of await page.locator('[data-mesto]').all()) {
      const b = (await m.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
    }
    await page.keyboard.press('Escape');
    await expect(traka).toBeHidden();
  });

  for (const tema of ['dan', 'noć'] as const) {
    test(`axe, ${tema}`, async ({ page, mock }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: tema === 'noć' ? 'dark' : 'light' });
      const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
      const teorija = mock.online.napravi('ULAZ', { tipTestaId: 2 }, NOVA_PODESAVANJA);
      mock.online.usaoStudent(zadaci);
      mock.online.usaoStudent(teorija);
      mock.online.izasaoStudent(zadaci, 30);
      await page.addInitScript(() =>
        localStorage.setItem('gfs.ucionica-uzivo.v1', JSON.stringify({ redovi: 5, kolone: 3, tabla: 'levo', mesta: { '1-1': 1 } })));
      await page.goto('testovi/ucionica');
      await expect(page.locator('[data-mesto="1-1"][data-napolju]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      await page.locator('[data-prosiri]').click();
      await expect(page.locator('[data-traka]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }

  test('„Gde sedi?“: ko uđe između dva osvežavanja je „novo“, jedan klik na mesto ga postavlja (raspored po studentu)', async ({ page, mock }) => {
    test.slow();
    const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-brojaci]')).toHaveCount(2);
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    mock.online.usaoStudent(zadaci);
    await expect(page.locator('[data-nerasp][data-novo]')).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('[data-ponuda] [role="status"]')).toContainText('Gde sedi?');
    await page.locator('[data-cilj][data-mesto="1-1"]').click();
    await expect(page.locator('[data-mesto="1-1"][data-student]')).toBeVisible();
    await expect(page.locator('[data-cilj]')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gfs.ucionica-uzivo.v1')!).mesta)).toEqual({ '1-1': 1 });
    // „Rotiraj“ je glatka (FLIP) i ovde
    await page.locator('[data-rotiraj]').click();
    await expect.poll(() => page.evaluate(() => document.getAnimations().length), { timeout: 1_000, intervals: [20] }).toBeGreaterThan(0);
  });
});
