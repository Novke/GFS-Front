import type { Locator, Page } from '@playwright/test';

import type { ZahtevUlaza } from '../src/app/core/api/zahtevi-ulaza.api';
import { expect, test } from './fixture';
import { NOVA_PODESAVANJA } from './mock-online-testovi';
import { pristupacnoIUEkranu } from './pristup';

/*
 * Zakazivanje ispita, strana nastavnika (plan `2026-12-17-zakazivanje-ispita.md`, odeljak 2 u `Novke/GFS-deploy`): bočna navigacija ->
 * „Zakaži ispit” kroz formu -> Najavi (spisak = grupa) -> Rasporedi -> Objavi raspored -> Pripremi testove; i traka „Zahtevi za ulaz”
 * u konzoli online testa: „Pusti u ovu smenu” bez tela za studenta sa spiska, sa izborom testova za studenta van spiska.
 * Mok: `e2e/mock-ispiti.ts`.
 */

async function izaberi(page: Page, izbor: Locator, opcija: string): Promise<void> {
  await izbor.click();
  await page.getByRole('option', { name: opcija, exact: true }).click();
  await expect(page.locator('.mat-mdc-select-panel')).toHaveCount(0);
}

function zahtev(id: number, ispitId: number, izmena: Partial<ZahtevUlaza>): ZahtevUlaza {
  return {
    id, ispitId, ispitNaziv: '1. kolokvijum', studentId: 1, ime: 'Ana', prezime: 'Anić', indeks: 'GD1', naSpisku: true,
    smenaStudenta: '11:40', trenutnaSmenaId: 1, trenutnaSmena: '10:10', stanje: 'CEKA', kreirano: '2026-12-17T10:12:00', resen: null,
    ...izmena,
  };
}

test.describe('zakazivanje ispita (nastavnik)', () => {
  test('Zakaži -> Najavi -> Rasporedi -> Objavi raspored -> Pripremi testove', async ({ page, mock }) => {
    test.slow();
    await page.goto('./');
    const nav = page.getByRole('navigation', { name: 'Glavna navigacija' });
    await nav.getByRole('link', { name: 'Ispiti' }).click();
    await expect(page).toHaveURL(/\/ispiti$/);
    await page.locator('[data-zakazi]').click();
    await expect(page).toHaveURL(/\/ispiti\/novi$/);

    await izaberi(page, page.locator('[data-predmet]'), 'Programiranje u građevinarstvu');
    await izaberi(page, page.locator('[data-grupa]'), 'GD-2025');
    await page.locator('[data-naziv]').fill('1. kolokvijum');
    await page.locator('[data-datum]').fill('2026-12-22');
    await page.keyboard.press('Escape');
    await page.locator('[data-mesto]').fill('učionica 12');
    await izaberi(page, page.locator('[data-tip-testa]').first(), 'Kolokvijum 1');
    await izaberi(page, page.locator('[data-sablon]').first(), 'Kolokvijum 1 – online');
    await page.locator('[data-pocetak]').first().fill('10:10');
    await page.locator('[data-dodaj-smenu]').click();
    await page.locator('[data-pocetak]').nth(1).fill('11:40');
    await page.locator('[data-mesto-smene]').nth(1).fill('učionica 14');
    await pristupacnoIUEkranu(page);
    await page.locator('[data-sacuvaj]').click();

    await expect(page).toHaveURL(/\/ispiti\/\d+\?k=podaci$/);
    const cmd = mock.zahteviZa('ispiti', 'POST').at(-1)!.telo as Record<string, unknown>;
    expect(cmd).toMatchObject({
      predmetId: 1, grupaId: 1, naziv: '1. kolokvijum', datum: '2026-12-22', mesto: 'učionica 12', prijava: false,
      testovi: [{ id: null, tipTestaId: 1, sablonId: 1, trajanjeMin: null }],
      smene: [{ id: null, pocetak: '10:10', kapacitet: null, mesto: null }, { id: null, pocetak: '11:40', kapacitet: null, mesto: 'učionica 14' }],
    });
    const id = mock.ispiti.ispiti.at(-1)!.d.id;

    // Najavi: dijalog sa „Pošalji mejl”; spisak = svi studenti grupe
    await page.locator('[data-najavi]').click();
    const dijalog = page.getByRole('alertdialog');
    await expect(dijalog).toContainText('Na spisak ulaze svi studenti grupe');
    await dijalog.locator('[data-potvrdi]').click();
    await expect(page.locator('[data-stanje-ispita]')).toContainText('najavljen');
    expect(mock.zahteviZa(`ispiti/${id}/najavi`, 'POST').at(-1)!.telo).toEqual({ posaljiMejl: true });

    // Studenti i smene: rasporedi ravnomerno, pa objavi
    await page.locator('[data-kartica="studenti"]').click();
    await expect(page).toHaveURL(/\?k=studenti$/);
    await expect(page.locator('[data-zbir-spiska]')).toContainText('Na spisku: 6');
    await expect(page.locator('[data-kolona="bez"] [data-student]')).toHaveCount(6);
    await expect(page.locator('[data-objavi-raspored]')).toBeDisabled();
    await page.locator('[data-rasporedi]').click();
    await expect(page.locator('[data-kolona="bez"] [data-student]')).toHaveCount(0);
    await pristupacnoIUEkranu(page);
    await page.locator('[data-objavi-raspored]').click();
    await page.getByRole('alertdialog').locator('[data-potvrdi]').click();
    await expect(page.locator('[data-raspored-objavljen]')).toBeVisible();
    expect(mock.zahteviZa(`ispiti/${id}/objavi-raspored`, 'POST')).toHaveLength(1);

    // Testovi: po jedan online test za svaku smenu
    await page.locator('[data-kartica="testovi"]').click();
    await page.locator('[data-pripremi-testove]').click();
    await expect(page.locator('[data-napravljen-test]')).toHaveCount(2);
    await expect(page.locator('[data-napravljen-test]').first()).toContainText('Kolokvijum 1');
    await pristupacnoIUEkranu(page);

    // Dan ispita: ulaz u prvu smenu
    await page.locator('[data-kartica="dan"]').click();
    await page.locator('[data-otvori-ulaz]').first().click();
    await expect(page.locator('[data-smena-dana]').first().locator('[data-trenutna]')).toBeVisible();
    await pristupacnoIUEkranu(page);
  });

  test('konzola online testa: traka „Zahtevi za ulaz”, Pusti sa spiska bez tela, van spiska sa izborom testova, Odbij', async ({ page, mock }) => {
    test.slow();
    const ispitId = mock.ispiti.napravi();
    mock.ispiti.zahtevi.push(
      zahtev(1, ispitId, {}),
      zahtev(2, ispitId, { studentId: 2, ime: 'Bora', prezime: 'Borić', indeks: 'GD2', naSpisku: false, smenaStudenta: null }),
      zahtev(3, ispitId, { studentId: 3, ime: 'Ceca', prezime: 'Cvetić', indeks: 'GD3' }),
    );
    const testId = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.goto(`testovi/${testId}`);
    await page.locator('[data-tab="uzivo"]').click();

    const traka = page.locator('[data-zahtevi-ulaza]');
    await expect(traka).toContainText('Zahtevi za ulaz (3)');
    await expect(traka.locator('[data-zahtev="1"]')).toContainText('raspoređen u 11:40');
    await expect(traka.locator('[data-zahtev="2"]')).toContainText('nije na spisku');

    await traka.locator('[data-zahtev="1"] [data-pusti]').click();
    await expect(traka.locator('[data-zahtev="1"]')).toHaveCount(0);
    expect(mock.ispiti.pusteno.get(1)).toBeNull();

    await traka.locator('[data-zahtev="2"] [data-pusti]').click();
    const izbor = page.getByRole('dialog');
    await expect(izbor.locator('[data-test-ulaza] input')).toBeChecked();
    await izbor.locator('[data-pusti-potvrdi]').click();
    await expect(traka.locator('[data-zahtev="2"]')).toHaveCount(0);
    const testIds = mock.ispiti.ispiti.find(m => m.d.id === ispitId)!.d.testovi.map(t => t.id);
    expect(mock.ispiti.pusteno.get(2)).toEqual({ testIds });

    await traka.locator('[data-zahtev="3"] [data-odbij]').click();
    await expect(traka).toHaveCount(0);
    expect(mock.ispiti.zahtevi.map(z => z.stanje)).toEqual(['PUSTEN', 'PUSTEN', 'ODBIJEN']);
  });

  test('zahtev koji je već rešen (409): poruka servera i osvežen spisak', async ({ page, mock }) => {
    const ispitId = mock.ispiti.napravi();
    mock.ispiti.zahtevi.push(zahtev(1, ispitId, {}));
    const testId = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.goto(`testovi/${testId}`);
    await page.locator('[data-tab="uzivo"]').click();
    const traka = page.locator('[data-zahtevi-ulaza]');
    await expect(traka).toContainText('Zahtevi za ulaz (1)');
    // drugi prozor je u međuvremenu pustio studenta
    mock.ispiti.zahtevi[0].stanje = 'PUSTEN';
    await traka.locator('[data-pusti]').click();
    await expect(page.locator('[data-zahtev-greska]')).toHaveText('Zahtev je već rešen.');
    await expect(traka).toHaveCount(0);
  });

  test('najavljen ispit: 409 pri čuvanju stoji u formi doslovno; promena datuma prvo pita za mejl', async ({ page, mock }) => {
    const id = mock.ispiti.napravi({ najavljen: '2026-12-01T10:00:00', stanje: 'NAJAVLJEN', datum: '2030-01-15' });
    const poruka = 'Neki studenti polažu samo taj test; prvo im promeni testove.';
    mock.na('PUT', `ispiti/${id}`, () => ({ status: 409, telo: { reason: poruka } }));
    await page.goto(`ispiti/${id}?k=podaci`);
    // posle najave prijava, predmet i grupa se ne menjaju
    await expect(page.locator('[data-prijava] input')).toBeDisabled();
    await page.locator('[data-naziv]').fill('Kolokvijum');
    await page.locator('[data-sacuvaj]').click();
    await expect(page.locator('app-form-error-banner')).toContainText(poruka);
    await page.locator('[data-datum]').fill('2030-01-16');
    await page.keyboard.press('Escape');
    await page.locator('[data-sacuvaj]').click();
    await expect(page.getByRole('alertdialog')).toContainText('svi sa spiska dobijaju obaveštenje');
    await page.locator('[data-odustani]').click();
    expect(mock.zahteviZa(`ispiti/${id}`, 'PUT')).toHaveLength(1);
  });

  test('Učionica uživo: ista traka, sveža trenutna smena dok zahtev čeka', async ({ page, mock }) => {
    const ispitId = mock.ispiti.napravi();
    mock.ispiti.zahtevi.push(zahtev(1, ispitId, {}));
    mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.goto('testovi/ucionica');
    const red = page.locator('[data-zahtevi-ulaza] [data-zahtev="1"]');
    await expect(red).toContainText('sada smena 10:10');
    Object.assign(mock.ispiti.zahtevi[0], { trenutnaSmenaId: 2, trenutnaSmena: '13:00' });
    await expect(red).toContainText('sada smena 13:00');
    await pristupacnoIUEkranu(page);
    await red.locator('[data-pusti]').click();
    await expect(page.locator('[data-zahtevi-ulaza]')).toHaveCount(0);
  });

  test('telefon (390 px): spisak ispita, kartice ispita i forma ne šire stranu', async ({ page, mock }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const id = mock.ispiti.napravi({ najavljen: '2026-12-01T10:00:00', stanje: 'NAJAVLJEN', datum: null });
    await page.goto('ispiti');
    await expect(page.locator(`[data-ispit="${id}"]`)).toContainText('Datum uskoro');
    await pristupacnoIUEkranu(page);
    for (const k of ['podaci', 'studenti', 'testovi', 'dan']) {
      await page.goto(`ispiti/${id}?k=${k}`);
      await expect(page.locator(`[data-kartica="${k}"]`)).toHaveAttribute('aria-current', 'page');
      await pristupacnoIUEkranu(page);
    }
  });

  test('noćni režim: forma, smene, testovi i dan ispita sa zahtevom (axe)', async ({ page, mock }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: 'dark' });
    const id = mock.ispiti.napravi({ datum: '2030-01-15' });
    mock.ispiti.zahtevi.push(zahtev(1, id, {}));
    await page.goto(`ispiti/${id}?k=podaci`);
    await page.locator('[data-najavi]').click();
    await pristupacnoIUEkranu(page);
    await page.locator('[data-potvrdi]').click();
    await page.locator('[data-kartica="studenti"]').click();
    await page.locator('[data-rasporedi]').click();
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'noc');
    await pristupacnoIUEkranu(page);
    await page.locator('[data-kartica="testovi"]').click();
    await page.locator('[data-pripremi-testove]').click();
    await expect(page.locator('[data-napravljen-test]')).toHaveCount(2);
    await pristupacnoIUEkranu(page);
    await page.locator('[data-kartica="dan"]').click();
    await page.locator('[data-otvori-ulaz]').first().click();
    await expect(page.locator('[data-zahtevi-ulaza]')).toBeVisible();
    await expect(page.locator('[data-trenutna]')).toBeVisible();
    await pristupacnoIUEkranu(page);
  });
});
