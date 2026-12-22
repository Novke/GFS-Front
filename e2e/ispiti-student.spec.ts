import type { Page } from '@playwright/test';

import type { IspitStudenta } from '../src/app/features/nalog/data-access/ispiti/ispiti-studenta.models';
import { danIDatum } from '../src/app/shared/util/termin';
import { expect, test } from './javna-mreza';
import { NOVA_PODESAVANJA } from './mock-online-testovi';
import { pomeriDan } from './mock-raspored';
import { pristupacnoIUEkranu } from './pristup';

/*
 * Zakazivanje ispita, strana studenta (plan `2026-12-17-zakazivanje-ispita.md`, 1.4 i 2 u `Novke/GFS-deploy`): kartica „Ispiti” na
 * Početnoj (smena, mesto smene, prijava sa izborom testova, zatvorena prijava), ispit u kalendaru „Naredni časovi” i ekran
 * „Tvoja smena je u …” na računaru. Javna mreža: samo `api/public/nalog/*`. Mok: `e2e/mock-ispiti.ts`.
 */

const API = new RegExp(
  '^(GET|POST) /api/public/nalog/(stanje|ja|cas|casovi|ispiti|ispiti/ulaz|obavestenja|push|ankete|predmeti|testovi|testovi/\\d+'
  + '|testovi/\\d+/(ulaz|dogadjaj)|poseta)$|^(PUT|DELETE) /api/public/nalog/ispiti/\\d+/prijava$|^GET /api/public/mediji/[\\w-]+$',
);

const NAPOMENA = 'Ova prijava ne zamenjuje zvaničnu prijavu ispita na fakultetu.';

const sutra = () => pomeriDan(danas(), 1);
function danas(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ispit(izmena: Partial<IspitStudenta> = {}): IspitStudenta {
  return {
    id: 7, naziv: '1. kolokvijum', predmet: 'Geodezija 1', datum: sutra(), mesto: 'učionica 12', napomena: null, otkazan: false,
    testovi: [{ id: 71, naziv: 'Teorija' }, { id: 72, naziv: 'Zadaci' }], naSpisku: true, mojiTestovi: [71, 72], smena: null,
    prijava: null, napomenaPrijave: null, ...izmena,
  };
}

const kartica = (page: Page, id: number) => page.locator(`[data-ispit-studenta="${id}"]`);

test.describe('ispiti na nalogu studenta (telefon)', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, dozvoljeniApi: API });

  test('kartica „Ispiti”: smena i mesto, bez datuma, otkazan; ispit u kalendaru', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.ispiti.studentu = [
      ispit({ smena: '11:40', mesto: 'učionica 14' }),
      ispit({ id: 8, naziv: '2. kolokvijum', datum: null, mesto: null }),
      ispit({ id: 9, naziv: 'Popravni kolokvijum', datum: pomeriDan(danas(), 3), otkazan: true }),
    ];
    await page.goto('student/pocetna');
    await expect(kartica(page, 7).locator('[data-moja-smena]')).toHaveText('Tvoja smena 11:40 · učionica 14');
    await expect(kartica(page, 7).locator('[data-moji-testovi]')).toHaveText('Polažeš: Teorija, Zadaci');
    await expect(kartica(page, 7)).toContainText(danIDatum(sutra()));
    await expect(kartica(page, 8)).toContainText('Datum uskoro');
    await expect(kartica(page, 9).locator('[data-otkazan]')).toHaveText('Otkazan');
    // ispit bez prijave nema nijedno dugme
    await expect(page.locator('[data-ispiti-kartica]').getByRole('button')).toHaveCount(0);

    // kalendar: dan ispita je dugme, a u detalju dana stoji ispit
    await page.locator(`[data-dan="${sutra()}"]`).click();
    await expect(page.locator('[data-ispit-dana="7"]')).toContainText('1. kolokvijum');
    await expect(page.locator(`[data-dan="${sutra()}"]`)).toHaveAttribute('aria-label', /ispit 1\. kolokvijum/);
    await pristupacnoIUEkranu(page);
  });

  test('prijava: izbor testova, napomena, izmena, odjava; posle roka 409 sa tekstom servera', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.ispiti.studentu = [ispit({
      naSpisku: false, mojiTestovi: [], prijava: { otvorena: true, rok: `${sutra()}T20:00:00` }, napomenaPrijave: NAPOMENA,
    })];
    await page.goto('student/pocetna');
    const k = kartica(page, 7);
    await expect(k.locator('[data-rok]')).toHaveText(`Prijava do ${danIDatum(sutra())} u 20:00`);
    await expect(k.locator('[data-napomena-prijave]')).toHaveText(NAPOMENA);
    await k.locator('[data-prijavi-se]').click();
    await expect(k.locator('[data-test-prijave] input:checked')).toHaveCount(2);
    await pristupacnoIUEkranu(page);
    await k.locator('[data-test-prijave="72"] input').uncheck();
    await k.locator('[data-posalji-prijavu]').click();
    await expect(k.getByRole('status')).toHaveText('Prijavljen si.');
    await expect(k.locator('[data-moji-testovi]')).toHaveText('Polažeš: Teorija');
    expect(mock.zahteviZa('public/nalog/ispiti/7/prijava', 'PUT').at(-1)!.telo).toEqual({ testIds: [71] });

    await k.locator('[data-odjavi-se]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Odjavi se' }).click();
    await expect(k.locator('[data-prijavi-se]')).toBeVisible();

    // rok prođe dok je strana otvorena: poruka servera, i kartica se osveži na zatvorenu prijavu
    await k.locator('[data-prijavi-se]').click();
    mock.ispiti.studentu = [ispit({ naSpisku: false, mojiTestovi: [], prijava: { otvorena: false, rok: `${danas()}T08:00:00` } })];
    await k.locator('[data-posalji-prijavu]').click();
    await expect(k.getByRole('alert')).toHaveText('Prijava je zatvorena.');
    await expect(k.locator('[data-prijavi-se]')).toHaveCount(0);
  });
});

test.describe('ulaz u smenu na računaru', () => {
  test.use({ dozvoljeniApi: API });

  test('pogrešna smena -> čeka; nastavnik odbije -> tekst; ponovo na dugme (204) -> ulazi u test', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('U_TOKU', {}, { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false });
    mock.ispiti.ulaz = {
      ispitId: 7, naziv: '1. kolokvijum', mesto: 'učionica 12', mojaSmena: '11:40', trenutnaSmena: '10:10', stanje: 'DRUGA_SMENA',
    };
    await page.goto('student/test');
    const ekran = page.locator('[data-ulaz-ispita]');
    await expect(ekran).toHaveAttribute('data-stanje', 'DRUGA_SMENA');
    await expect(ekran).toContainText('Tvoja smena je u 11:40');
    await expect(ekran).toContainText('10:10');
    // dok čeka, strana ne traži testove
    expect(mock.zahteviZa('public/nalog/testovi', 'GET')).toHaveLength(0);
    await pristupacnoIUEkranu(page);

    mock.ispiti.ulaz = { ...mock.ispiti.ulaz, stanje: 'ODBIJEN' };
    await expect(ekran).toHaveAttribute('data-stanje', 'ODBIJEN', { timeout: 12_000 });
    await expect(ekran).toContainText('Dođi u svoju smenu u 11:40 (učionica 12).');

    mock.ispiti.ulaz = null;
    await page.locator('[data-ulaz-ponovo]').click();
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`), { timeout: 12_000 });
    await expect(page.locator('app-test-zadatak')).toBeVisible();
  });

  test('student van spiska: „Nisi na spisku”', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    mock.ispiti.ulaz = {
      ispitId: 7, naziv: '1. kolokvijum', mesto: null, mojaSmena: null, trenutnaSmena: '10:10', stanje: 'NIJE_NA_SPISKU',
    };
    await page.goto('student/test');
    await expect(page.locator('[data-ulaz-ispita]')).toContainText('Nisi na spisku za 1. kolokvijum.');
  });
});
