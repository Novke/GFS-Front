import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixture';
import type { IzvodjenjeNaPredavanju, MockApi } from './mock-api';
import { nastavnickiBroker } from './uzivo-nastavnik';

/*
 * Ekran predavanja (`/predavanja/:id/ekran`, spec ekrana predavanja u deploy repou): jedan prozor na projektoru za ceo čas.
 * Bez prezentacije: naslov predavanja i QR za čekiranje; čim prezentacija sa predavanja počne (upit na 3 s ili kanal konzole
 * istog pregledača): publika izvođenja, sa jednim QR-om (čekiranje) i bez koda za prijavu; tabla predavanja otvorena u istom
 * pregledaču se pokazuje na Ekranu dok je nastavnik ne skloni. Izvođenje 7 iz fiksture se ovde vezuje za predavanje 1.
 */

const GRUPA = { id: 1, naziv: 'GD-2025', godinaUpisa: 2025, brojStudenata: 0 };
const PREDAVANJE = { id: 1, rb: 1, datum: '2026-10-06', tema: 'Petlje i nizovi' };
/** QR čekiranja predavanja 1 (token oblika servera, mok ga menja na svaki upit). */
const QR_CEKIRANJA = /^QR kod: http.*\/student\/cas\/1\.T{21}\d$/;

/** Izvođenje 7 pripada predavanju 1 (snimci) i aktivno je u `GET izvodjenja?predavanjeId=1` kad `uListi`. */
function izvodjenjeNaPredavanju(mock: MockApi, uListi = true): IzvodjenjeNaPredavanju {
  mock.izvodjenje.naPredavanju(GRUPA, PREDAVANJE);
  const iz: IzvodjenjeNaPredavanju = {
    id: 7, kod: '123456', prezentacija: { id: 3, naziv: 'Statika · uvodni čas', predmetId: 1 }, status: 'AKTIVNO', cuvanje: true,
    grupa: GRUPA, predavanje: PREDAVANJE, pocetak: '2026-10-06T10:05:00', kraj: null, brojUcesnika: 2, brojPitanja: 2, boduje: false,
  };
  if (uListi) mock.izvodjenjaPredavanja.push(iz);
  return iz;
}

const rezim = (page: Page) => page.locator('app-ekran-predavanja');

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id)).toEqual([]);
}

test.describe('Ekran predavanja', () => {
  test('dugme „Ekran” otvara jedan prozor sa QR-om za čekiranje; drugi klik ga samo fokusira, bez ponovnog učitavanja', async ({ page, mock }) => {
    await mock.instaliraj(page.context());
    await page.goto('predavanja/1');
    const [ekran] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-ekran]').click()]);
    await expect(ekran).toHaveURL(/\/predavanja\/1\/ekran$/);
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'predavanje');
    await expect(ekran.locator('app-qr-kod canvas')).toHaveAttribute('aria-label', QR_CEKIRANJA);
    await expect(ekran.locator('[data-cekirano]')).toHaveText('Čekirano: 0');
    expect(await ekran.evaluate(() => window.name)).toBe('gfs-publika');
    await bezOzbiljnihKrsenja(ekran);

    await ekran.evaluate(() => { (window as unknown as { __oznaka: number }).__oznaka = 1; });
    await page.locator('[data-ekran]').click();
    await expect(ekran).toHaveURL(/\/predavanja\/1\/ekran$/);
    expect(await ekran.evaluate(() => (window as unknown as { __oznaka?: number }).__oznaka)).toBe(1);
    expect(page.context().pages()).toHaveLength(2);
  });

  test('stara adresa projektora vodi na Ekran', async ({ page }) => {
    await page.goto('predavanja/1/projektor');
    await expect(page).toHaveURL(/\/predavanja\/1\/ekran$/);
    await expect(page.locator('app-qr-kod canvas')).toHaveAttribute('aria-label', QR_CEKIRANJA);
  });

  test('prezentacija sa predavanja: Ekran prelazi sam, jedan QR (čekiranje), bez koda; posle kraja nazad na predavanje', async ({ page, mock }) => {
    const broker = await nastavnickiBroker(page, mock);
    await page.goto('predavanja/1/ekran');
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'predavanje');
    await expect(page.locator('app-qr-kod canvas')).toHaveAttribute('aria-label', QR_CEKIRANJA);

    const iz = izvodjenjeNaPredavanju(mock);   // sledeći upit (najviše 3 s) ga nalazi
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'izvodjenje', { timeout: 8_000 });
    await expect(page).toHaveURL(/\/predavanja\/1\/ekran$/);
    const prijava = page.getByRole('region', { name: 'Čekiranje' });
    await expect(prijava.locator('app-qr-kod canvas')).toHaveAttribute('aria-label', QR_CEKIRANJA);
    await expect(prijava).toContainText('Skeniraj QR telefonom da potvrdiš prisustvo');
    await expect(page.locator('.uz-prijava-kod')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('/uzivo');
    await bezOzbiljnihKrsenja(page);

    // slajd (tastatura Ekrana vodi izvođenje kao publika): bez trake „…/uzivo · kod …”
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => mock.zahteviZa('izvodjenja/7/komande', 'POST').length).toBe(1);
    await expect(page.locator('app-slajd-prikaz').first()).toBeVisible();
    await expect(page.locator('.uz-kod-traka')).toHaveCount(0);

    // kraj sa laptopa (bez ekrana kraja na platnu): Ekran se odmah vraća na naslov i QR predavanja
    mock.izvodjenje.zavrsi();
    iz.status = 'ZAVRSENO';
    broker.posalji('/topic/izvodjenja/7/nastavnik', mock.izvodjenje.stanje());
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'predavanje');
    await expect(page.locator('app-qr-kod canvas')).toHaveAttribute('aria-label', QR_CEKIRANJA);
  });

  test('konzola otvorena sa predavanja javlja izvođenje odmah (kanal); njeno „Otvori Ekran” fokusira isti prozor', async ({ page, mock }) => {
    await mock.instaliraj(page.context());
    await nastavnickiBroker(page.context(), mock);
    const iz = izvodjenjeNaPredavanju(mock, false);   // upit ga ne vidi: prelaz može doći samo iz kanala
    await page.goto('predavanja/1');
    const [ekran] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-ekran]').click()]);
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'predavanje');
    await ekran.evaluate(() => { (window as unknown as { __oznaka: number }).__oznaka = 1; });

    // kao posle „Pokreni prezentaciju”: nova kartica konzole iz stranice predavanja
    const [konzola] = await Promise.all([
      page.waitForEvent('popup'),
      page.evaluate(() => { window.open('izvodjenja/7/konzola', '_blank'); }),
    ]);
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'izvodjenje');
    await expect(ekran.getByRole('region', { name: 'Čekiranje' })).toBeVisible();
    mock.izvodjenjaPredavanja.push(iz);   // dalje i server potvrđuje (nagoveštaj kanala važi samo 8 s)

    await konzola.getByRole('button', { name: 'Otvori Ekran' }).click();
    await expect(ekran).toHaveURL(/\/predavanja\/1\/ekran$/);
    expect(await ekran.evaluate(() => (window as unknown as { __oznaka?: number }).__oznaka)).toBe(1);
    expect(page.context().pages()).toHaveLength(3);
  });

  test('klik ili taster u konzoli vraćaju njeno izvođenje na Ekran i bez događaja fokusa', async ({ page, mock }) => {
    test.setTimeout(60_000);
    await mock.instaliraj(page.context());
    await nastavnickiBroker(page.context(), mock);
    izvodjenjeNaPredavanju(mock, false);   // upit ga ne vidi: posle nagoveštaja (8 s) Ekran se vraća na predavanje
    await page.goto('predavanja/1');
    const [ekran] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-ekran]').click()]);
    const [konzola] = await Promise.all([
      page.waitForEvent('popup'),
      page.evaluate(() => { window.open('izvodjenja/7/konzola', '_blank'); }),
    ]);
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'izvodjenje');
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'predavanje', { timeout: 20_000 });

    // headless Chromium ne šalje `focus` ni `visibilitychange` pri kliku u drugu karticu, kao Chrome iz probe
    await konzola.locator('h1.uz-kon-naziv').click();
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'izvodjenje');
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'predavanje', { timeout: 20_000 });
    await konzola.keyboard.press('Shift');
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'izvodjenje');
  });

  test('„Nastavi” i „Tabla” sa predavanja: njihovo „Otvori Ekran” fokusira već otvoren Ekran, ne otvara drugi', async ({ page, mock }) => {
    await mock.instaliraj(page.context());
    await nastavnickiBroker(page.context(), mock);
    izvodjenjeNaPredavanju(mock);
    await page.goto('predavanja/1');
    const [ekran] = await Promise.all([page.waitForEvent('popup'), page.locator('[data-ekran]').click()]);
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'izvodjenje');
    await ekran.evaluate(() => { (window as unknown as { __oznaka: number }).__oznaka = 1; });
    const isti = async () => {
      await expect(ekran).toHaveURL(/\/predavanja\/1\/ekran$/);
      expect(await ekran.evaluate(() => (window as unknown as { __oznaka?: number }).__oznaka)).toBe(1);
    };

    const [konzola] = await Promise.all([page.context().waitForEvent('page'), page.locator('[data-nastavi]').click()]);
    await expect(konzola).toHaveURL(/\/izvodjenja\/7\/konzola$/);
    await konzola.getByRole('button', { name: 'Otvori Ekran' }).click();
    await isti();
    expect(page.context().pages()).toHaveLength(3);

    const [tabla] = await Promise.all([page.context().waitForEvent('page'), page.locator('[data-tabla]').click()]);
    await expect(tabla).toHaveURL(/\/predavanja\/1\/tabla$/);
    await tabla.getByRole('button', { name: 'Otvori Ekran' }).click();
    await isti();
    expect(page.context().pages()).toHaveLength(4);
    await expect(rezim(ekran)).toHaveAttribute('data-rezim', 'izvodjenje');   // prezentacija ima prednost nad tablom
  });

  test('tabla predavanja u istom pregledaču: na Ekranu dok je nastavnik ne skloni; zatvaranje table vraća predavanje', async ({ page, mock }) => {
    await mock.instaliraj(page.context());
    await page.goto('predavanja/1/ekran');
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'predavanje');

    const tabla = await page.context().newPage();
    await tabla.goto('predavanja/1/tabla');
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'tabla');
    await expect(page.locator('[data-tabla-publika]')).toBeVisible();

    const naEkranu = tabla.locator('[data-na-ekranu]');
    await expect(naEkranu).toHaveAttribute('aria-pressed', 'true');
    await expect(naEkranu).toHaveText(/Skloni sa Ekrana/);
    await naEkranu.click();
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'predavanje');
    await expect(page.locator('app-qr-kod canvas')).toHaveAttribute('aria-label', QR_CEKIRANJA);
    await expect(naEkranu).toHaveAttribute('aria-pressed', 'false');
    await expect(naEkranu).toHaveText(/Prikaži na Ekranu/);

    await naEkranu.click();
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'tabla');
    await bezOzbiljnihKrsenja(page);

    await tabla.close({ runBeforeUnload: true });
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'predavanje');
  });

  test('prezentacija ima prednost nad tablom; posle kraja Ekran se vraća na tablu', async ({ page, mock }) => {
    await mock.instaliraj(page.context());
    const broker = await nastavnickiBroker(page.context(), mock);
    await page.goto('predavanja/1/ekran');
    const tabla = await page.context().newPage();
    await tabla.goto('predavanja/1/tabla');
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'tabla');

    const iz = izvodjenjeNaPredavanju(mock);
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'izvodjenje', { timeout: 8_000 });

    mock.izvodjenje.zavrsi();
    iz.status = 'ZAVRSENO';
    broker.posalji('/topic/izvodjenja/7/nastavnik', mock.izvodjenje.stanje());
    await expect(rezim(page)).toHaveAttribute('data-rezim', 'tabla');
    await tabla.close();
  });
});
