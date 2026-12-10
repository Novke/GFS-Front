import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { posleOtvaranjaDijaloga } from './dijalog';
import { expect, test } from './fixture';
import type { MockApi } from './mock-api';

/*
 * Podešavanja → Učionice (nastavnik, spec učionice i računara 8.7, 11.3): kartica po učionici sa nazivom i veličinom („Sačuvaj“ je
 * `PUT ucionice/{id}` posle čitanja svežeg spiska), oznakom „Glavna“, računarima koji su naučili mesto („Zaboravi računar“) i „Obriši
 * učionicu“ (onemogućeno na poslednjoj), plus „Nova učionica“ (isti dijalog kao u meniju mreže). Mok proverava duplikat naziva i
 * poslednju učionicu kao server. axe u dan i noć režimu.
 */

const kartica = (page: Page, id: number) => page.locator(`app-ucionica-kartica[data-ucionica="${id}"]`);

/** Računar koji je naučio mesto Klupa 2 · 3 u glavnoj učionici. */
function racunar(mock: MockApi): void {
  mock.online.racunari.push({
    id: 1, ucionicaId: 1, red: 2, kolona: 3, opis: 'Chrome na Windowsu', naucio: '2026-12-09T10:12:04', poslednjiPut: '2026-12-09T11:40:00',
  });
}

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
}

test.describe('podešavanja: Učionice', () => {
  test('strana: kartica, „Zaboravi računar“, „Sačuvaj“, poslednja se ne briše, „Nova učionica“ i brisanje', async ({ page, mock }) => {
    test.slow();
    racunar(mock);
    await page.goto('podesavanja/ucionice');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Učionice');
    const nav = page.getByRole('navigation', { name: 'Glavna navigacija' });
    await expect(nav.getByRole('link', { name: 'Učionice' })).toHaveAttribute('aria-current', 'page');

    const glavna = kartica(page, 1);
    await expect(page.locator('app-ucionica-kartica')).toHaveCount(1);
    await expect(glavna.locator('h2')).toHaveText('Glavna učionica');
    await expect(glavna.locator('[data-glavna]')).toContainText('Glavna');
    await expect(glavna.locator('[data-polje-naziv]')).toHaveValue('Glavna učionica');
    await expect(glavna.locator('[data-polje-redovi]')).toHaveValue('5');
    await expect(glavna.locator('[data-polje-kolone]')).toHaveValue('3');
    await expect(glavna.locator('[data-racunari-naslov]')).toHaveText('Računari (1)');
    const red = glavna.locator('tr[data-racunar="1"]');
    await expect(red.locator('th')).toHaveText('Klupa 2 · 3');
    await expect(red.locator('td').first()).toHaveText('Chrome na Windowsu');

    // „Zaboravi računar“: potvrda (destruktivna: fokus na „Odustani“), DELETE, poruka, prazan spisak
    await red.locator('[data-zaboravi]').click();
    const potvrda = page.locator('mat-dialog-container');
    await expect(potvrda).toContainText('Zaboraviti računar sa mesta Klupa 2 · 3?');
    await posleOtvaranjaDijaloga(page, potvrda);
    await expect(potvrda.locator('[data-odustani]')).toBeFocused();
    await potvrda.locator('[data-potvrdi]').click();
    await expect(page.locator('.snackbar-uspeh')).toContainText('Računar sa mesta Klupa 2 · 3 je zaboravljen.');
    expect(mock.zahteviZa('ucionice/1/racunari/1', 'DELETE')).toHaveLength(1);
    await expect(glavna.locator('[data-racunari-naslov]')).toHaveText('Računari (0)');
    await expect(glavna.locator('[data-nema-racunara]')).toBeVisible();

    // „Sačuvaj“: sveže stanje, pa cela zamena
    await glavna.locator('[data-polje-naziv]').fill('Sala 12');
    await glavna.locator('[data-sacuvaj]').click();
    await expect(page.locator('.snackbar-uspeh')).toContainText('Učionica „Sala 12“ je sačuvana.');
    expect(mock.zahteviZa('ucionice/1', 'PUT').map(z => z.telo)).toEqual([{ naziv: 'Sala 12', redovi: 5, kolone: 3 }]);
    await expect(glavna.locator('h2')).toHaveText('Sala 12');

    // poslednja učionica se ne briše: dugme je `aria-disabled` sa napomenom, klik ne šalje ništa
    const obrisi = glavna.locator('[data-obrisi]');
    await expect(obrisi).toHaveAttribute('aria-disabled', 'true');
    await expect(glavna).toContainText('Mora da postoji bar jedna učionica.');
    await obrisi.click({ force: true });
    await expect(page.locator('mat-dialog-container')).toHaveCount(0);
    expect(mock.zahteviZa('ucionice/1', 'DELETE')).toEqual([]);

    // „Nova učionica“: prazan naziv je greška polja, duplikat je greška servera u formi, pa uspeh
    await page.locator('[data-nova-ucionica]').click();
    const nova = page.locator('mat-dialog-container');
    await posleOtvaranjaDijaloga(page, nova);
    await expect(nova.locator('[data-naziv]')).toBeFocused();
    await nova.locator('[data-napravi]').click();
    await expect(nova.locator('[data-greska-naziv]')).toHaveText('Naziv učionice je obavezan.');
    await nova.locator('[data-naziv]').fill('sala 12');
    await nova.locator('[data-napravi]').click();
    await expect(nova.locator('app-form-error-banner')).toContainText('Učionica „sala 12“ već postoji.');
    await nova.locator('[data-naziv]').fill('Računarska 2');
    await nova.locator('[data-nova-redovi]').fill('4');
    await nova.locator('[data-nova-kolone]').fill('6');
    await nova.locator('[data-napravi]').click();
    await expect(nova).toHaveCount(0);
    await expect(page.locator('.snackbar-uspeh')).toContainText('Napravljena je učionica „Računarska 2“.');
    expect(mock.zahteviZa('ucionice', 'POST').map(z => z.telo)).toEqual([
      { naziv: 'sala 12', redovi: 5, kolone: 3 },
      { naziv: 'Računarska 2', redovi: 4, kolone: 6 },
    ]);
    const druga = kartica(page, 2);
    await expect(druga.locator('h2')).toHaveText('Računarska 2');
    await expect(druga.locator('[data-glavna]')).toHaveCount(0);
    await expect(druga.locator('[data-nema-racunara]')).toBeVisible();
    await expect(obrisi).not.toHaveAttribute('aria-disabled', 'true');

    // „Obriši učionicu“: potvrda, DELETE, poruka, kartica nestaje
    await druga.locator('[data-obrisi]').click();
    const brisanje = page.locator('mat-dialog-container');
    await expect(brisanje).toContainText('Obrisati učionicu „Računarska 2“?');
    await posleOtvaranjaDijaloga(page, brisanje);
    await brisanje.locator('[data-potvrdi]').click();
    await expect(page.locator('.snackbar-uspeh')).toContainText('Učionica „Računarska 2“ je obrisana.');
    expect(mock.zahteviZa('ucionice/2', 'DELETE')).toHaveLength(1);
    await expect(druga).toHaveCount(0);
    await expect(page.locator('app-ucionica-kartica')).toHaveCount(1);
    await expect(obrisi).toHaveAttribute('aria-disabled', 'true');
  });

  for (const tema of ['dan', 'noć'] as const) {
    test(`axe, ${tema}`, async ({ page, mock }) => {
      await page.emulateMedia({ colorScheme: tema === 'noć' ? 'dark' : 'light' });
      racunar(mock);
      mock.online.ucionice.push({ id: 2, naziv: 'Računarska 2', redovi: 4, kolone: 6 });
      await page.goto('podesavanja/ucionice');
      await expect(kartica(page, 1).locator('tr[data-racunar="1"]')).toBeVisible();
      await expect(kartica(page, 2).locator('[data-nema-racunara]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }
});
