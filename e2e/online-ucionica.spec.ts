import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixture';
import { NOVA_PODESAVANJA } from './mock-online-testovi';

/*
 * Konzola online testa, prikaz „Učionica“: prekidač Tabela / Učionica (pamti se u pregledaču), mreža sa tablom ispod, raspoređivanje
 * studenata kroz menije (tastatura), raspored po testu u localStorage i axe u dan i noć režimu. Ništa od toga ne zove server.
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

test.describe('online test: konzola, prikaz Učionica', () => {
  test('prekidač, mreža sa tablom dole, raspoređivanje tastaturom, pamćenje i radnja kroz meni', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-primerak]').first()).toBeVisible();

    await page.locator('[data-prikaz-ucionica]').click();
    await expect(page.locator('[data-primerak]')).toHaveCount(0);
    await expect(page.locator('[data-mesto]')).toHaveCount(15);
    // podrazumevano tabla levo: prva klupa (kolona) je najbliža tabli, računari idu odozgo nadole
    const tabla = await page.locator('[data-tabla]').boundingBox();
    const prvaKlupa = await page.locator('[data-mesto="1-1"]').boundingBox();
    const poslednjaKlupa = await page.locator('[data-mesto="5-1"]').boundingBox();
    const drugiRacunar = await page.locator('[data-mesto="1-2"]').boundingBox();
    expect(tabla!.x).toBeLessThan(prvaKlupa!.x);
    expect(prvaKlupa!.x).toBeLessThan(poslednjaKlupa!.x);
    expect(drugiRacunar!.y).toBeGreaterThan(prvaKlupa!.y);
    // „Rotiraj“: dole, tabla ispod mreže, prva klupa na dnu
    await page.locator('[data-rotiraj]').click();
    await expect(page.locator('.okvir')).toHaveClass(/o-dole/);
    const tablaDole = await page.locator('[data-tabla]').boundingBox();
    const dnoPrva = await page.locator('[data-mesto="1-1"]').boundingBox();
    const vrhPoslednja = await page.locator('[data-mesto="5-1"]').boundingBox();
    expect(tablaDole!.y).toBeGreaterThan(dnoPrva!.y);
    expect(dnoPrva!.y).toBeGreaterThan(vrhPoslednja!.y);

    const nerasp = await page.locator('[data-nerasp]').count();
    expect(nerasp).toBeGreaterThan(0);
    await page.locator('[data-mesto="1-2"]').focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem').first().click();
    await expect(page.locator('[data-nerasp]')).toHaveCount(nerasp - 1);
    await expect(page.locator('[data-mesto="1-2"][data-student]')).toBeVisible();

    // radnja kroz meni kartice: Potvrdi indeks je isti poziv kao u tabeli
    await page.locator('[data-mesto="1-2"]').click();
    const potvrdi = page.locator('[data-akcija-potvrdi]');
    if (await potvrdi.count()) {
      await potvrdi.click();
      await expect.poll(() => mock.zahteviZa(/^test\/\d+\/online\/primerci\/\d+\/identitet$/, 'POST').length).toBe(1);
    } else {
      await page.keyboard.press('Escape');
    }

    // izbor i raspored ostaju posle ponovnog učitavanja
    await page.reload();
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-mesto="1-2"][data-student]')).toBeVisible();
    await page.locator('[data-mesto="1-2"]').click();
    await page.locator('[data-ukloni-sa-mesta]').click();
    await expect(page.locator('[data-mesto="1-2"][data-student]')).toHaveCount(0);
    await page.locator('[data-prikaz-tabela]').click();
    await expect(page.locator('[data-primerak]').first()).toBeVisible();
  });

  test('preko celog ekrana: prekriva prozor, sva mesta stanu bez skrolovanja, radnja iznad sloja, Esc', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    await page.addInitScript(i => {
      localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica');
      localStorage.setItem(`gfs.ucionica.raspored.v1.${i}`, JSON.stringify({ redovi: 5, kolone: 3, tabla: 'levo', mesta: { '1-1': 1 } }));
    }, id);
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();
    const vp = page.viewportSize()!;
    const okvir = await page.locator('[data-pun]').boundingBox();
    expect(okvir).toMatchObject({ x: 0, y: 0, width: vp.width, height: vp.height });
    for (const m of await page.locator('[data-mesto]').all()) {
      const b = (await m.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await bezOzbiljnihKrsenja(page);
    // meni na kartici se otvara iznad sloja; Esc prvo zatvara njega, pa tek onda režim
    await page.locator('[data-mesto="1-1"]').click();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    await expect(traka).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(traka).toBeHidden();
  });

  for (const tema of ['dan', 'noć'] as const) {
    test(`axe, ${tema}`, async ({ page, mock }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: tema === 'noć' ? 'dark' : 'light' });
      const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
      mock.online.predaoStudent(id, { 1: '13', 2: 1 });
      await page.addInitScript(i => {
        localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica');
        localStorage.setItem(`gfs.ucionica.raspored.v1.${i}`, JSON.stringify({ redovi: 5, kolone: 3, mesta: { '1-1': 1 } }));
      }, id);
      await page.goto(`testovi/${id}`);
      await page.locator('[data-tab="uzivo"]').click();
      await expect(page.locator('[data-mesto]').first()).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      await page.locator('[data-prosiri]').click();
      await expect(page.locator('[data-traka]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }
});
