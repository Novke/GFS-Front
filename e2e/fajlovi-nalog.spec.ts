import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './javna-mreza';
import { lazniBroker, type LazniBroker } from './lazni-stomp';
import { FAJL_EXCEL, FAJL_HTML, FAJL_WORD, PREDMET, PREZENTACIJA } from './mock-portal';

/*
 * Fajlovi uz prezentaciju, strana studenta (spec 2026-11-20, odeljak 6): Materijali predmeta i pregled prezentacije
 * (Preuzmi + „Pošalji mi na mejl”) i telefon uživo (samo mejl, lenji blok; bez prijave link na nalog). Sve su javne rute:
 * smeju da zovu samo `api/public/*`, bez 401 (osim namerno mokovanog 401 na slanju mejla gostu). HTML materijal (spec HTML
 * materijala 2026-12-05): „Otvori” u nalogu vodi na stranicu sa `<iframe sandbox="allow-scripts">`; mokovan prikaz nosi
 * zaglavlja servera (CSP sa `sandbox`) i `X-Frame-Options` hosta, a skripta materijala proverava šta vidi iz peskovnika.
 */

const API_NALOGA = /^(GET|POST) \/api\/public\/nalog\/(testovi|ja|cas|casovi|predmeti(\/\d+\/(prisustvo|vezbanje|moji-zadaci|prezentacije|fajlovi|ocena))?|prezentacije\/\d+|fajlovi\/\d+\/(mejl|prikaz)|ankete|ankete\/\d+\/glas|poseta)$|^GET \/api\/public\/nalog\/(obavestenja|push)$|^GET \/api\/public\/mediji\/[\w-]+$/;

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.describe('fajlovi uz prezentaciju: nalog studenta (telefon)', () => {
  test.use({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    dozvoljeniApi: API_NALOGA,
    dozvoljeni401: /^\/api\/public\/nalog\/(ja|cas|predmeti|prijava|obavestenja)$/,
  });

  test('Materijali (Časovi): fajlovi u redu časa, Preuzmi i „Pošalji mi na mejl” (poruka sa maskom, pa 429)', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`nalog/predmet/${PREDMET}`);
    // spec materijala 2026-12-07: najnoviji čas je otvoren, na redu spajalica sa brojem fajlova
    const odeljak = page.locator(`[data-cas="${PREZENTACIJA}"]`);
    await expect(odeljak).toHaveAttribute('open', '');
    await expect(odeljak).toContainText('Konverzije – vežbe');
    await expect(odeljak.locator('[data-broj-fajlova]')).toHaveText('3 fajla');
    const word = odeljak.locator(`[data-fajl="${FAJL_WORD}"]`);
    await expect(word).toContainText('Zadaci za vežbu.docx');
    await expect(word).toContainText('Word · 20 KB');
    await expect(odeljak.locator(`[data-fajl="${FAJL_EXCEL}"]`)).toContainText('Excel · 1,4 MB');
    await expect(word.locator('[data-preuzmi]')).toHaveAttribute('href', `api/public/nalog/fajlovi/${FAJL_WORD}`);

    await word.getByRole('button', { name: 'Pošalji mi na mejl' }).click();
    await expect(word.locator('[data-poruka]')).toHaveText('Poslato na n•••@gmail.com.');
    expect(mock.portal.poslatiFajlovi).toEqual([FAJL_WORD]);

    mock.portal.mejlGreska = 'Već si poslao dosta fajlova. Pokušaj ponovo za sat.';
    await odeljak.locator(`[data-fajl="${FAJL_EXCEL}"]`).getByRole('button', { name: 'Pošalji mi na mejl' }).click();
    await expect(odeljak.locator(`[data-fajl="${FAJL_EXCEL}"] [data-poruka]`)).toHaveText('Već si poslao dosta fajlova. Pokušaj ponovo za sat.');
    expect(mock.portal.poslatiFajlovi).toEqual([FAJL_WORD]);

    expect(javnaMreza.api).toContain(`GET /api/public/nalog/predmeti/${PREDMET}/fajlovi`);
    expect(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    expect(javnaMreza.odgovori401).toEqual([]);
  });

  test('pregled prezentacije: spisak fajlova iznad slajdova, preuzimanje i mejl', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`nalog/prezentacija/${PREZENTACIJA}`);
    const odeljak = page.locator('[data-fajlovi]');
    await expect(odeljak.getByRole('heading', { name: 'Fajlovi uz prezentaciju' })).toBeVisible();
    const yFajlova = (await odeljak.boundingBox())!.y;
    const ySlajda = (await page.locator('[data-slajd]').first().boundingBox())!.y;
    expect(yFajlova).toBeLessThan(ySlajda);
    await expect(odeljak.locator(`[data-fajl="${FAJL_EXCEL}"] [data-preuzmi]`)).toHaveAttribute('href', `api/public/nalog/fajlovi/${FAJL_EXCEL}`);
    await odeljak.locator(`[data-fajl="${FAJL_EXCEL}"]`).getByRole('button', { name: 'Pošalji mi na mejl' }).click();
    await expect(odeljak.locator(`[data-fajl="${FAJL_EXCEL}"] [data-poruka]`)).toContainText('Poslato na n•••@gmail.com.');
    expect(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    expect(javnaMreza.odgovori401).toEqual([]);
  });

  test('pregled prezentacije šalje posetu pri odlasku: početni sažetak, pa zbirni sa otkrivenim tačnim kad student ode na drugi tab', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`nalog/prezentacija/${PREZENTACIJA}`);
    // podaci o učenju (spec 4.2): odmah početni sažetak (0/0), pa server zna vreme otvaranja
    await expect.poll(() => mock.portal.posete.length).toBeGreaterThan(0);
    const prvi = mock.portal.posete[0] as { poseta: string; vrsta: string; objekatId: number; aktivnoSekundi: number; ukupnoSekundi: number };
    expect(prvi).toMatchObject({ vrsta: 'PREZENTACIJA', objekatId: PREZENTACIJA, aktivnoSekundi: 0, ukupnoSekundi: 0 });
    expect(prvi.poseta).toMatch(/^[A-Za-z0-9_-]{8,40}$/);

    await page.locator('[data-tacan]').click();
    await expect(page.locator('[data-tacan]')).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('navigation', { name: 'Nalog' }).getByRole('link', { name: 'Predmeti' }).click();
    await expect(page).toHaveURL(/\/nalog\/predmeti$/);
    await expect.poll(() => mock.portal.posete.filter(
      p => (p as { poseta: string }).poseta === prvi.poseta && ((p as { otkriveniTacni?: number[] }).otkriveniTacni ?? []).includes(72),
    ).length).toBe(1);
    expect(javnaMreza.api).toContain('POST /api/public/nalog/poseta');
    expect(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    expect(javnaMreza.odgovori401).toEqual([]);
  });

  test('pregled prezentacije šalje posetu na pagehide (zatvaranje kartice, odlazak sa sajta)', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`nalog/prezentacija/${PREZENTACIJA}`);
    await expect.poll(() => mock.portal.posete.length).toBeGreaterThan(0);
    const poseta = (mock.portal.posete[0] as { poseta: string }).poseta;
    await page.locator('[data-tacan]').click();
    await expect(page.locator('[data-tacan]')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })));
    await expect.poll(() => mock.portal.posete.filter(
      p => (p as { poseta: string }).poseta === poseta && ((p as { otkriveniTacni?: number[] }).otkriveniTacni ?? []).includes(72),
    ).length).toBe(1);
    expect(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    expect(javnaMreza.odgovori401).toEqual([]);
  });

  test('HTML materijal: „Otvori” vodi na ceo ekran sa okvirom samo allow-scripts; koraci na klik; peskovnik bez kolačića, skladišta, stranice i mreže', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`nalog/predmet/${PREDMET}`);
    const html = page.locator(`[data-cas="${PREZENTACIJA}"] [data-fajl="${FAJL_HTML}"]`);
    await expect(html).toContainText('Kako se radi – konverzije.html');
    await expect(html).toContainText('HTML · 2 KB');
    await expect(html.locator('[data-preuzmi]')).toHaveAttribute('href', `api/public/nalog/fajlovi/${FAJL_HTML}`);
    await expect(page.locator(`[data-fajl="${FAJL_WORD}"] [data-otvori]`)).toHaveCount(0);
    expect(mock.portal.prikazi).toEqual([]);

    await html.getByRole('link', { name: 'Otvori' }).click();
    await expect(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}/materijal/${FAJL_HTML}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kako se radi – konverzije');
    const okvir = page.locator('iframe[data-materijal]');
    await expect(okvir).toHaveAttribute('sandbox', 'allow-scripts');
    await expect(okvir).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(okvir).toHaveAttribute('src', `api/public/nalog/fajlovi/${FAJL_HTML}/prikaz`);
    expect(await okvir.evaluate(f => f.getAttributeNames().sort())).toEqual(['data-materijal', 'referrerpolicy', 'sandbox', 'src', 'title']);
    await expect(page.locator('[data-ucitava]')).toHaveCount(0);

    const sadrzaj = page.frameLocator('iframe[data-materijal]');
    // neprozirno poreklo: bez kolačića, localStorage i stranice oko sebe; fetch ka API-ju zaustavlja CSP pre mreže
    await expect(sadrzaj.locator('#provera')).toHaveText('poreklo=null kolacici=blokirani skladiste=blokirano roditelj=blokiran');
    await expect(sadrzaj.locator('body')).toHaveAttribute('data-fetch', 'blokiran');
    await expect(sadrzaj.locator('#k1')).toBeHidden();
    await sadrzaj.getByRole('button', { name: 'Sledeći korak' }).click();
    await expect(sadrzaj.locator('#k1')).toBeVisible();

    // ceo ekran ispod tanke trake, bez donjih tabova naloga
    const kutija = (await okvir.boundingBox())!;
    const ekran = page.viewportSize()!;
    expect(Math.round(kutija.x)).toBe(0);
    expect(Math.round(kutija.width)).toBe(ekran.width);
    expect(Math.round(kutija.y + kutija.height)).toBe(ekran.height);
    expect(kutija.y).toBeLessThan(64);
    await expect(page.locator('[data-tab]')).toHaveCount(0);

    expect(mock.portal.prikazi).toEqual([FAJL_HTML]);
    expect(javnaMreza.api).toContain(`GET /api/public/nalog/fajlovi/${FAJL_HTML}/prikaz`);
    expect(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    expect(javnaMreza.odgovori401).toEqual([]);

    await page.getByRole('link', { name: '← Nazad na predmet' }).click();
    await expect(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}$`));
    await expect(page.locator(`[data-cas="${PREZENTACIJA}"]`)).toBeVisible();
  });

  test('HTML materijal šalje posetu pri odlasku: početni sažetak, pa zbirni sa vremenom kad se student vrati na predmet', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.clock.install();
    await page.goto(`nalog/predmet/${PREDMET}/materijal/${FAJL_HTML}`);
    await expect(page.frameLocator('iframe[data-materijal]').locator('#provera')).toBeVisible();
    // podaci o učenju (spec 4.2): odmah početni sažetak (0/0) za ovaj fajl
    await expect.poll(() => mock.portal.posete.length).toBeGreaterThan(0);
    const prvi = mock.portal.posete[0] as { poseta: string };
    expect(prvi).toMatchObject({ vrsta: 'HTML', objekatId: FAJL_HTML, aktivnoSekundi: 0, ukupnoSekundi: 0 });
    expect(prvi).not.toHaveProperty('vidjeniSlajdovi');

    await page.clock.runFor(3_000);
    await page.getByRole('link', { name: '← Nazad na predmet' }).click();
    await expect(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}$`));
    await expect.poll(() => mock.portal.posete.filter(
      p => (p as { poseta: string }).poseta === prvi.poseta && (p as { ukupnoSekundi: number }).ukupnoSekundi >= 3,
    ).length).toBe(1);
    expect(mock.portal.posete.at(-1)).toMatchObject({ vrsta: 'HTML', objekatId: FAJL_HTML });
    expect(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    expect(javnaMreza.odgovori401).toEqual([]);
  });

  test('HTML materijal iz pregleda prezentacije; fajl koji nije HTML ili nije u spisku: "nije pronađen" bez okvira i bez prikaza', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    await page.goto(`nalog/prezentacija/${PREZENTACIJA}`);
    await page.locator(`[data-fajlovi] [data-fajl="${FAJL_HTML}"]`).getByRole('link', { name: 'Otvori' }).click();
    await expect(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}/materijal/${FAJL_HTML}$`));
    await expect(page.frameLocator('iframe[data-materijal]').locator('h1')).toHaveText('Binarni u dekadni');

    for (const id of [FAJL_WORD, 999]) {
      await page.goto(`nalog/predmet/${PREDMET}/materijal/${id}`);
      await expect(page.locator('[data-nema]')).toHaveText('Materijal nije pronađen.');
      await expect(page.locator('iframe')).toHaveCount(0);
    }
    expect(mock.portal.prikazi).toEqual([FAJL_HTML]);
  });

  test('axe (dan), 360 px: stranica HTML materijala', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`nalog/predmet/${PREDMET}/materijal/${FAJL_HTML}`);
    await expect(page.frameLocator('iframe[data-materijal]').locator('#provera')).toContainText('poreklo=null');
    await bezOzbiljnihKrsenja(page);
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`axe (${rezim}), 360 px: Materijali (Časovi) sa fajlovima i pregled`, async ({ page, mock }) => {
      mock.studentPrijavljen = true;
      test.info().annotations.push({ type: 'rezim', description: rezim });
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      await page.setViewportSize({ width: 360, height: 800 });
      await page.goto(`nalog/predmet/${PREDMET}`);
      await expect(page.locator(`[data-cas="${PREZENTACIJA}"]`)).toBeVisible();
      await page.locator(`[data-fajl="${FAJL_WORD}"]`).getByRole('button', { name: 'Pošalji mi na mejl' }).click();
      await expect(page.locator(`[data-fajl="${FAJL_WORD}"] [data-poruka]`)).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      await page.goto(`nalog/prezentacija/${PREZENTACIJA}`);
      await expect(page.locator('[data-fajlovi]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }
});

test.describe('HTML materijal bez prijave', () => {
  test.use({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    // strana prijave (`/nalog`) pita i `GET nalog/stanje`
    dozvoljeniApi: new RegExp(`${API_NALOGA.source}|^GET \\/api\\/public\\/nalog\\/stanje$`),
    dozvoljeni401: /^\/api\/public\/nalog\/(ja|cas|predmeti(\/\d+\/fajlovi)?|prijava|obavestenja|stanje)$/,
  });

  test('istekao kolačić: prijava sa povratkom na materijal, okvir se ne pravi', async ({ page, mock }) => {
    await page.goto(`nalog/predmet/${PREDMET}/materijal/${FAJL_HTML}`);
    await expect(page).toHaveURL(/\/nalog\?nazad=/);
    expect(decodeURIComponent(new URL(page.url()).searchParams.get('nazad')!)).toBe(`nalog/predmet/${PREDMET}/materijal/${FAJL_HTML}`);
    await expect(page.locator('iframe')).toHaveCount(0);
    expect(mock.portal.prikazi).toEqual([]);
  });
});

/* ---- telefon uživo ---- */

const KOD = '123456';
const IZVODJENJE = 7;

const javno = (verzija: number, fajlovi: unknown[], prijava = false) => ({
  izvodjenjeId: IZVODJENJE, verzija, serverVremeMs: Date.now(), status: 'AKTIVNO', naziv: 'Konverzije · vežbe', kod: KOD,
  prikaz: prijava ? 'PRIJAVA' : 'SLAJD', slajdTip: prijava ? null : 'INFO', ekran: 'NORMALAN', takmicenje: false, telefonPrikaz: 'DUGMAD', detaljiDozvoljeni: false,
  brojUcesnika: 1, pitanje: null, rezultat: null, rangLista: null, zadatak: null, fajlovi,
});
const licno = (verzija: number) => ({
  verzija, ucesnikId: 10_000, ime: 'Mina', poeni: 0, mesto: null, brojUcesnika: 1, izbacen: false, odgovor: null, zadatak: null,
});
const FAJLOVI = [
  { id: FAJL_WORD, naziv: 'Zadaci za vežbu.docx', vrsta: 'DOCX', velicina: 20_480 },
  { id: FAJL_HTML, naziv: 'Kako se radi – konverzije.html', vrsta: 'HTML', velicina: 1_536 },
];

async function uđi(page: Page, ws: string[], prijavljen = false): Promise<{ broker: LazniBroker; salji: (fajlovi: unknown[]) => void }> {
  let v = 1;
  let stanje = javno(v, [], true);
  const broker = await lazniBroker(
    page, 'api/public/ws',
    o => (o === `/app/izvodjenja/${IZVODJENJE}/pocetno` ? { javno: stanje, licno: licno(v) } : undefined),
    url => ws.push(new URL(url).pathname),
  );
  await page.goto('uzivo');
  await page.getByLabel('Kod sa table').fill(KOD);
  await expect(page).toHaveURL(new RegExp(`/uzivo/${KOD}$`));
  if (!prijavljen) {
    await page.getByLabel('Tvoje ime').fill('Mina');
    await page.getByRole('button', { name: 'Uđi' }).click();
  }
  await expect(page.getByText('Čekamo početak')).toBeVisible();
  await expect.poll(() => broker.pretplate).toContain(`/topic/izvodjenja/${IZVODJENJE}/javno`);
  return {
    broker,
    salji: fajlovi => {
      v++;
      stanje = javno(v, fajlovi);
      broker.posalji(`/topic/izvodjenja/${IZVODJENJE}/javno`, stanje);
      broker.posalji('/user/queue/licno', licno(v));
    },
  };
}

test.describe('fajlovi uz prezentaciju: telefon uživo', () => {
  test.use({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    dozvoljeniApi: /^(GET \/api\/public\/(uzivo|mediji)\/|POST \/api\/public\/uzivo\/\d{6}\/prijava$|POST \/api\/public\/nalog\/fajlovi\/\d+\/mejl$)/,
    dozvoljeni401: /^\/api\/public\/nalog\/fajlovi\/\d+\/mejl$/,
  });

  test('student: blok se pojavi tek sa fajlovima, samo mejl; nestane kad slajd nema fajl; mreža bez 401', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    const { salji } = await uđi(page, javnaMreza.ws, true);
    await expect(page.locator('[data-fajlovi-telefon]')).toHaveCount(0);

    salji(FAJLOVI);
    const blok = page.locator('[data-fajlovi-telefon]');
    await expect(blok).toContainText('Zadaci za vežbu.docx');
    await expect(blok.locator('[data-preuzmi]')).toHaveCount(0);
    // HTML na telefonu uživo: samo mejl, bez „Otvori” (spec HTML materijala, odluka 6)
    await expect(blok.locator(`[data-fajl="${FAJL_HTML}"]`)).toContainText('HTML');
    await expect(blok.locator('[data-otvori]')).toHaveCount(0);
    await blok.locator(`[data-fajl="${FAJL_WORD}"]`).getByRole('button', { name: 'Pošalji mi na mejl' }).click();
    await expect(blok.locator(`[data-fajl="${FAJL_WORD}"] [data-poruka]`)).toHaveText('Poslato na n•••@gmail.com.');
    expect(mock.portal.poslatiFajlovi).toEqual([FAJL_WORD]);

    salji([]);
    await expect(blok).toHaveCount(0);
    expect(javnaMreza.odgovori401).toEqual([]);
  });

  test('gost (401): umesto dugmeta link „Prijavi se da ti pošaljemo fajl” na nalog?nazad=uzivo/<kod>; axe', async ({ page, javnaMreza }) => {
    const { salji } = await uđi(page, javnaMreza.ws);
    salji(FAJLOVI);
    const blok = page.locator('[data-fajlovi-telefon]');
    await blok.locator(`[data-fajl="${FAJL_WORD}"]`).getByRole('button', { name: 'Pošalji mi na mejl' }).click();
    const link = blok.locator(`[data-fajl="${FAJL_WORD}"]`).getByRole('link', { name: 'Prijavi se da ti pošaljemo fajl' });
    await expect(link).toBeVisible();
    expect(decodeURIComponent((await link.getAttribute('href'))!)).toBe(`/nalog?nazad=uzivo/${KOD}`);
    await expect(blok.getByRole('button', { name: 'Pošalji mi na mejl' })).toHaveCount(0);
    expect(javnaMreza.odgovori401).toHaveLength(1);
    await bezOzbiljnihKrsenja(page);
  });
});
