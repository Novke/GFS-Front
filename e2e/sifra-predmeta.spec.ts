import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { posleOtvaranjaDijaloga } from './dijalog';
import { expect, test } from './fixture';

/**
 * Šifra predmeta na strani nastavnika (spec šifre predmeta i adrese `/student`, 3.3): zaglavlje predmeta (traka bez šifre,
 * „Dodaj šifru“, „Promeni“, link za studente) i obavezna šifra u „Nov predmet“. Mok proverava oblik, rezervisane reči i
 * jedinstvenost kao server (`PATCH predmeti/:id/sifra`, `POST predmeti`).
 */
async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id)).toEqual([]);
}

test.describe('šifra predmeta (nastavnik)', () => {
  test('predmet bez šifre: traka i „Dodaj šifru“ sa predlogom iz naziva; zauzeta šifra ispod polja; posle čuvanja link za studente', async ({ page, mock }) => {
    await page.goto('predmeti/2/pregled');
    const traka = page.locator('[data-sifra-nema]');
    await expect(traka).toContainText('Predmet nema šifru. Studenti vide adresu sa brojem (/student/2).');
    await bezOzbiljnihKrsenja(page);

    await traka.getByRole('button', { name: 'Dodaj šifru' }).click();
    const dijalog = page.getByRole('dialog', { name: 'Dodaj šifru' });
    await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
    const polje = dijalog.getByLabel('Šifra');
    await expect(polje).toHaveValue('PI');
    await expect(dijalog.locator('[data-upozorenje-sifre]')).toHaveCount(0);
    await bezOzbiljnihKrsenja(page);

    // zauzeta (predmet 1 ima PUG): poruka servera ispod polja, dijalog ostaje
    await polje.fill('pug');
    await expect(dijalog.locator('[data-adresa-studenta]')).toContainText('/student/pug');
    await dijalog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(dijalog.locator('[data-greska-sifre]')).toHaveText('Šifra PUG je zauzeta.');

    await polje.fill('pi');
    await dijalog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(dijalog).toHaveCount(0);
    expect(mock.zahteviZa('predmeti/2/sifra', 'PATCH').map(z => z.telo)).toEqual([{ sifra: 'PUG' }, { sifra: 'PI' }]);
    await expect(traka).toHaveCount(0);
    await expect(page.locator('[data-sifra-vrednost]')).toHaveText('PI');
    await expect(page.locator('[data-link-studenta]')).toHaveText(/\/student\/pi$/);
  });

  test('predmet sa šifrom: „Promeni“ upozorava na stare linkove i čuva novu šifru', async ({ page, mock }) => {
    await page.goto('predmeti/1/pregled');
    await expect(page.locator('[data-sifra-vrednost]')).toHaveText('PUG');
    await page.getByRole('button', { name: 'Promeni' }).click();
    const dijalog = page.getByRole('dialog', { name: 'Promeni šifru' });
    await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
    await expect(dijalog.locator('[data-upozorenje-sifre]')).toHaveText(
      'Linkovi sa starom šifrom (/student/pug) prestaju da rade. Linkovi iz obaveštenja i mejlova rade i dalje.');
    await bezOzbiljnihKrsenja(page);
    // rezervisana reč: pravilo forme, bez zahteva
    await dijalog.getByLabel('Šifra').fill('test');
    await dijalog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(dijalog.locator('[data-greska-sifre]')).toHaveText('Šifra TEST je rezervisana.');
    expect(mock.zahteviZa('predmeti/1/sifra', 'PATCH')).toHaveLength(0);
    await dijalog.getByLabel('Šifra').fill('prg');
    await dijalog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(dijalog).toHaveCount(0);
    await expect(page.locator('[data-sifra-vrednost]')).toHaveText('PRG');
  });

  test('„Nov predmet“: šifra se predlaže iz naziva, obavezna je i ide u POST', async ({ page, mock }) => {
    await page.goto('predmeti');
    await page.getByRole('button', { name: 'Nov predmet' }).first().click();
    const dijalog = page.getByRole('dialog', { name: 'Nov predmet' });
    await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
    await dijalog.getByLabel('Naziv').fill('Uvod u primenu računara');
    await expect(dijalog.getByLabel('Šifra')).toHaveValue('UUPR');
    await expect(dijalog.locator('[data-adresa-studenta]')).toContainText('/student/uupr');
    await bezOzbiljnihKrsenja(page);
    await dijalog.getByRole('button', { name: 'Kreiraj predmet' }).click();
    await expect(dijalog).toHaveCount(0);
    expect(mock.zahteviZa('predmeti', 'POST').map(z => z.telo)).toEqual([{ naziv: 'Uvod u primenu računara', sifra: 'UUPR' }]);
  });
});
