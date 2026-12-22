import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test as osnova } from './fixture';
import { expect as ocekuj, test } from './javna-mreza';
import { MockApi } from './mock-api';
import { PREDMET, PREDMET_OCENA, PREZENTACIJA, TACNO, TIP } from './mock-portal';

/*
 * Nalog studenta, faze 2 i 3 (spec studentskog dela 5, 6 i 12): tabovi Čas · Predmeti · Ja, traka "Prezentacija je počela",
 * strana predmeta (Materijali / Istorija / Ocena), vežbanje tipa i pregled održane prezentacije. Sve su javne rute: student
 * nema sesiju nastavnika, pa stranice smeju da zovu samo `api/public/nalog/*` (i `api/public/mediji/*` za slike zadataka,
 * koje idu kao `<img>`, ne kroz `api`), a `javna-mreza` u teardown-u proverava i da nijedna javna stranica ne učita kod editora
 * platna, uvoza ni pdf.js-a (pregled koristi samo renderer slajda). Na kraju i nastavnički deo: panel „Za vežbanje“ na čvoru
 * banke i statistika vežbanja.
 */

const API_PORTALA = /^(GET|POST) \/api\/public\/nalog\/(testovi|stanje|kod|prijava|ja|cas|casovi|ispiti|predmeti(\/\d+\/(prisustvo|vezbanje|moji-zadaci|prezentacije|fajlovi|ocena))?|prezentacije\/\d+|fajlovi\/\d+\/mejl|vezbanje(\/\d+\/(provera|resenje))?|ankete|ankete\/\d+\/glas|poseta)$|^(GET|PUT) \/api\/public\/nalog\/podesavanja$|^GET \/api\/public\/mediji\/[\w-]+$|^(GET \/api\/public\/nalog\/(obavestenja|push)|POST \/api\/public\/nalog\/obavestenja\/otvoreno)$/;

async function posleAnimacija(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
}

/** `samo`: proverava samo taj deo strane (nastavničke strane: novi panel, ne ceo stari detalj grupe). */
async function bezOzbiljnihKrsenja(page: Page, samo?: string): Promise<void> {
  await posleAnimacija(page);
  const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']);
  const rezultat = await (samo ? axe.include(samo) : axe).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  ocekuj(ozbiljna).toEqual([]);
  ocekuj(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

const tab = (page: Page, ime: string) => page.getByRole('navigation', { name: 'Nalog' }).getByRole('link', { name: ime });

test.describe('nalog studenta: tabovi, predmet, vežbanje, pregled (telefon)', () => {
  test.use({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    dozvoljeniApi: API_PORTALA,
    // `obavestenja`: zvono ljuske tabova pre preusmerenja na prijavu (sakriveno, bez poruke)
    dozvoljeni401: /^\/api\/public\/nalog\/(ja|cas|predmeti|prijava|obavestenja)$/,
  });

  test('tabovi: Predmeti -> predmet -> Istorija i Ocena; traka "Prezentacija je počela" na tabu van Časa', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    mock.cekiranje.predavanjeId = 1;
    mock.cekiranje.izvodjenje = { kod: '123456', naziv: 'Petlje' };
    await page.goto('student/predmeti');
    await ocekuj(tab(page, 'Predmeti')).toHaveAttribute('aria-current', 'page');
    // traka: na svakom tabu osim Časa, sa ulazom u izvođenje (ulazi sam samo tab Čas)
    const traka = page.locator('[data-traka]');
    await ocekuj(traka).toContainText('Prezentacija je počela · Petlje');
    await ocekuj(traka.getByRole('link', { name: 'Uđi' })).toHaveAttribute('href', /\/uzivo\/123456\?sa=cas$/);
    await ocekuj(page).toHaveURL(/\/student\/predmeti$/);

    const stavke = page.locator('[data-predmet]');
    await ocekuj(stavke).toHaveCount(2);
    await ocekuj(page.locator(`[data-predmet="${PREDMET_OCENA}"]`)).toContainText('Ocena objavljena');
    await page.locator(`[data-predmet="${PREDMET}"]`).click();
    await ocekuj(page).toHaveURL(new RegExp(`/student/pug$`));
    await ocekuj(page.getByRole('heading', { level: 2, name: 'Materijali' })).toBeVisible();
    // Materijali: Časovi (podrazumevano, najnoviji čas otvoren), Ispiti, Vežbanje (spec materijala 2026-12-07)
    await ocekuj(page.locator(`[data-cas="${PREZENTACIJA}"]`)).toContainText('Konverzije – vežbe');
    await ocekuj(page.locator(`[data-cas="${PREZENTACIJA}"] [data-prezentacija="${PREZENTACIJA}"]`)).toBeVisible();
    await page.locator('[data-deo="vezbanje"]').click();
    await ocekuj(page).toHaveURL(/\/student\/pug\/vezbanje$/);
    await ocekuj(page.locator(`[data-tip="${TIP}"]`)).toContainText('2 → 10');
    // reč "banka" se studentu nikad ne pokazuje
    await ocekuj(page.locator('main, app-root').first()).not.toContainText(/bank/i);

    await page.locator('[data-kartica="istorija"]').click();
    await ocekuj(page).toHaveURL(/\/student\/pug\/istorija$/);
    await ocekuj(page.locator('[data-prisustvo]')).toHaveText('Prisutan na 2 od 3');
    await ocekuj(page.locator('[data-predavanje]')).toHaveCount(3);
    const moj = page.locator('[data-moj-zadatak]').first();
    await ocekuj(moj).toContainText('Binarni u dekadni');
    await ocekuj(moj.locator('[data-tacno]')).toHaveCount(0); // rešenje tek na dodir
    await moj.getByRole('button', { name: 'Prikaži rešenje' }).click();
    await ocekuj(moj.locator('[data-tacno]')).toContainText('13');

    await page.locator('[data-kartica="ocena"]').click();
    await ocekuj(page.locator('[data-nije-objavljeno]')).toContainText('Ocena još nije objavljena.');

    await tab(page, 'Predmeti').click();
    await page.locator(`[data-predmet="${PREDMET_OCENA}"]`).click();
    // predmet bez šifre: adresa sa brojem
    await ocekuj(page).toHaveURL(new RegExp(`/student/${PREDMET_OCENA}$`));
    await page.locator('[data-kartica="ocena"]').click();
    await ocekuj(page).toHaveURL(new RegExp(`/student/${PREDMET_OCENA}/ocena$`));
    await ocekuj(page.locator('[data-ocena]')).toContainText('Predlog ocene: 8');

    // svaki zahtev je javni API naloga (dozvoljeniApi), bez 401 osim dozvoljenih
    ocekuj(javnaMreza.api.filter(z => !API_PORTALA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
  });

  test('vežbanje: zadatak bez tačnog odgovora, provera, rešenje i sledeći; nivo bez zadataka je onemogućen', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`student/pug/vezbanje`);
    await page.locator(`[data-tip="${TIP}"]`).click();
    await ocekuj(page).toHaveURL(new RegExp(`/student/pug/vezbanje/${TIP}$`));
    await ocekuj(page.getByRole('heading', { level: 2, name: '2 → 10' })).toBeVisible();
    await ocekuj(page.locator('[data-ucinak]')).toHaveText('Tvoj učinak: 1 od 1 tačno');
    await ocekuj(page.locator('[data-nivo="3"]')).toBeDisabled();
    const izvucen = mock.zahteviZa('public/nalog/vezbanje', 'POST');
    ocekuj(izvucen).toHaveLength(1);
    ocekuj(izvucen[0].telo).toEqual({ tipId: TIP, nivo: null, razlog: 'PRVI' }); // podaci o učenju 4.3: zašto se izvlači

    const unos = page.locator('input[data-polje="a"]');
    await unos.fill('11');
    await page.locator('[data-proveri]').click();
    await ocekuj(page.locator('[data-ishod]')).toHaveText('Netačno');
    await ocekuj(page.locator('[data-zbir]')).toContainText('Nije sve tačno.');
    await ocekuj(page.locator('[data-tacno]')).toHaveCount(0); // tačna vrednost se ne odaje proverom
    await unos.fill(TACNO);
    await ocekuj(page.locator('[data-ishod]')).toHaveCount(0); // izmena briše stari ishod
    await page.locator('[data-proveri]').click();
    await ocekuj(page.locator('[data-zbir]')).toContainText('Tačno!');
    await page.locator('[data-resenje]').click();
    await ocekuj(page.locator('[data-tacno]')).toContainText(TACNO);
    await ocekuj(page.locator('img[data-svg="resenje"]')).toHaveCount(1);

    await page.locator('[data-nivo="2"]').click();
    await ocekuj(page).toHaveURL(/\?nivo=2$/);
    await ocekuj.poll(() => mock.zahteviZa('public/nalog/vezbanje', 'POST').at(-1)?.telo).toEqual({ tipId: TIP, nivo: 2, razlog: 'NIVO' });
    await ocekuj(page.locator('input[data-polje="a"]')).toHaveValue('');
    await page.locator('[data-sledeci]').click();
    await ocekuj.poll(() => mock.zahteviZa('public/nalog/vezbanje', 'POST').length).toBe(3);
    ocekuj(mock.zahteviZa('public/nalog/vezbanje', 'POST').at(-1)?.telo).toEqual({ tipId: TIP, nivo: 2, novi: true, razlog: 'NOVI' });

    // javna ruta: samo API naloga i slike zadataka, bez 401 i bez koda editora (teardown proverava isto, ovde ne sme biti prazno)
    ocekuj(javnaMreza.api.filter(z => z.startsWith('POST /api/public/nalog/vezbanje')).length).toBeGreaterThanOrEqual(5);
    ocekuj(javnaMreza.api.filter(z => !API_PORTALA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
    const skripte = await javnaMreza.skripte();
    ocekuj(skripte.putanje.length).toBeGreaterThan(0);
    ocekuj(skripte.saEditorom).toEqual([]);
  });

  for (const rezim of ['dan', 'noć'] as const) {
    test(`pregled: delimično tačan odgovor (◐ Delimično tačno 0,5), axe ${rezim}`, async ({ page, mock }) => {
      mock.studentPrijavljen = true;
      mock.portal.delimicnoTacno = true;
      await page.emulateMedia({ colorScheme: rezim === 'noć' ? 'dark' : 'light' });
      await page.goto(`student/prezentacija/${PREZENTACIJA}`);
      await ocekuj(page.locator('[data-moj-odgovor]')).toContainText('Delimično tačno 0,5');
      await ocekuj(page.locator('[data-moj-odgovor]')).not.toContainText('netačno');
      await bezOzbiljnihKrsenja(page);
    });
  }

  test('pregled održane prezentacije: slajdovi, moj odgovor i tačan na dodir, Zadatak sa "Vežbaj"; nepoznata je 404', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`student/prezentacija/${PREZENTACIJA}`);
    await ocekuj(page.getByRole('heading', { level: 2, name: 'Slajdovi sa časa' })).toBeVisible();
    const slajdovi = page.locator('[data-slajd]');
    await ocekuj(slajdovi).toHaveCount(3);
    await ocekuj(slajdovi.nth(0)).toContainText('Pozicioni brojni sistemi');
    await ocekuj(page.locator('[data-moj-odgovor]')).toContainText('Tvoj odgovor: 8');
    await page.locator('[data-tacan]').click();
    await ocekuj(page.locator('[data-tacan]')).toHaveAttribute('aria-pressed', 'true');
    await ocekuj(slajdovi.nth(2).locator('[data-moj-zadatak]')).toBeVisible();
    const vezbaj = slajdovi.nth(2).locator('[data-vezbaj]').first();
    // pregled ne zna šifru (lenji chunk bez spiska predmeta): broj, a strana vežbanja ispravi adresu na šifru
    await ocekuj(vezbaj).toHaveAttribute('href', new RegExp(`/student/${PREDMET}/vezbanje/${TIP}$`));

    await page.goto('student/prezentacija/999');
    await ocekuj(page.locator('[data-nema]')).toHaveText('Prezentacija nije pronađena.');

    // javna ruta: samo API naloga, bez 401; pregled crta samo renderer slajda, nikad editor platna ni MathLive
    ocekuj(javnaMreza.api).toContain(`GET /api/public/nalog/prezentacije/${PREZENTACIJA}`);
    ocekuj(javnaMreza.api.filter(z => !API_PORTALA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
    const skripte = await javnaMreza.skripte();
    ocekuj(skripte.putanje.length).toBeGreaterThan(0);
    ocekuj(skripte.saEditorom).toEqual([]);
    ocekuj(javnaMreza.zahtevi.filter(z => z.includes('/assets/mathlive/'))).toEqual([]);
  });

  test('Ja: "Javi mi mejlom kad je čas otkazan" se čuva (PUT), bez ozbiljnih a11y kršenja', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto('student/ja');
    const izbor = page.getByRole('checkbox', { name: 'Javi mi mejlom kad je čas otkazan' });
    await ocekuj(izbor).toBeChecked();
    await izbor.uncheck();
    await ocekuj(page.locator('[data-sacuvano]')).toHaveText('Sačuvano.');
    // PUT nosi ceo objekat (mejl, push i zvono), kao što ga je GET vratio, sa jednom izmenom
    ocekuj(mock.zahteviZa('public/nalog/podesavanja', 'PUT').map(z => z.telo)).toEqual([{
      mejlOtkazanCas: false, pushPodsetnik: true, pushOtkazanCas: true, pushOcene: true, pushPosleCasa: true, zvonoOcene: true,
      zvonoPosleCasa: true, pushIspiti: true,
    }]);
    await page.reload();
    await ocekuj(page.getByRole('checkbox', { name: 'Javi mi mejlom kad je čas otkazan' })).not.toBeChecked();
    await bezOzbiljnihKrsenja(page, '[data-podesavanja]');
    ocekuj(javnaMreza.api.filter(z => !API_PORTALA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
  });

  test('zvono: tačka do otvaranja, spisak od najnovijeg, stavka vodi gde i push; bez ozbiljnih a11y kršenja', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto('student/predmeti');
    const zvono = page.getByRole('button', { name: 'Obaveštenja, ima novih' });
    await ocekuj(zvono).toBeVisible();
    await ocekuj(page.locator('[data-tacka]')).toBeVisible();
    await zvono.click();
    const spisak = page.locator('[data-zvono-spisak]');
    await ocekuj(spisak.locator('[data-vrsta]')).toHaveCount(3);
    await ocekuj(spisak.locator('[data-vrsta]').first()).toContainText('Čas je otkazan');
    await ocekuj(page.locator('[data-tacka]')).toHaveCount(0);
    ocekuj(mock.zahteviZa('public/nalog/obavestenja/otvoreno', 'POST')).toHaveLength(1);
    await bezOzbiljnihKrsenja(page, '[data-zvono-spisak]');
    // stavka sa servera nosi stabilnu putanju sa brojem (ovde još stari prefiks `nalog/predmet/1`); aplikacija je prevodi u šifru
    await spisak.locator('[data-vrsta="OCENE"]').click();
    await ocekuj(page).toHaveURL(/\/student\/pug$/);
    await ocekuj(spisak).toHaveCount(0);
    // posle osvežavanja: viđeno ostaje viđeno (server), tačke nema
    await page.reload();
    await ocekuj(page.getByRole('button', { name: 'Obaveštenja', exact: true })).toBeVisible();
    await ocekuj(page.locator('[data-tacka]')).toHaveCount(0);
    ocekuj(mock.zahteviZa('public/nalog/obavestenja/otvoreno', 'POST')).toHaveLength(1);
    ocekuj(javnaMreza.api.filter(z => !API_PORTALA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
  });

  test('aplikacija: studentski manifest (ikonica otvara nalog) i service worker sa opsegom korena', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    await page.goto('student/predmeti');
    await ocekuj(page.getByRole('button', { name: /^Obaveštenja/ })).toBeVisible();
    const manifest = await page.locator('link[rel=manifest]').getAttribute('href');
    ocekuj(manifest).toBe('assets/pwa/manifest-student.webmanifest');
    const m = await page.evaluate(async (h: string) => {
      const url = new URL(h, document.baseURI);
      const odgovor = await fetch(url);
      const json = await odgovor.json() as { start_url: string; scope: string; display: string };
      return { tip: odgovor.headers.get('content-type'), start: new URL(json.start_url, url).pathname,
        opseg: new URL(json.scope, url).pathname, prikaz: json.display };
    }, manifest!);
    ocekuj(m).toEqual({ tip: 'application/manifest+json', start: '/student', opseg: '/', prikaz: 'standalone' });
    const opseg = await page.evaluate(() => navigator.serviceWorker.ready.then(r => new URL(r.scope).pathname));
    ocekuj(opseg).toBe('/');
  });

  test.describe('podaci o učenju: instalirana aplikacija (spec 4.1)', () => {
    // samo ovde sme `dogadjaj`: u običnoj kartici pregledača (svi ostali testovi) svaki takav poziv obara test
    test.use({ dozvoljeniApi: new RegExp(`${API_PORTALA.source}|^POST \\/api\\/public\\/nalog\\/dogadjaj$`) });

    test('APLIKACIJA jednom dnevno po uređaju (ne i posle ponovnog učitavanja), APLIKACIJA_INSTALIRANA na appinstalled', async ({ page, mock, javnaMreza }) => {
      // `display-mode: standalone` = nalog otvoren sa ikonice aplikacije
      await page.addInitScript(() => {
        const izvorni = window.matchMedia.bind(window);
        const nista = () => undefined;
        window.matchMedia = (upit: string) => (upit === '(display-mode: standalone)'
          ? { matches: true, media: upit, onchange: null, addEventListener: nista, removeEventListener: nista, addListener: nista,
            removeListener: nista, dispatchEvent: () => false } as unknown as MediaQueryList
          : izvorni(upit));
      });
      mock.studentPrijavljen = true;
      await page.goto('student/pocetna');
      await ocekuj(page.getByRole('button', { name: /^Obaveštenja/ })).toBeVisible();
      await ocekuj.poll(() => mock.portal.dogadjaji).toEqual([{ vrsta: 'APLIKACIJA' }]);
      ocekuj(await page.evaluate(() => localStorage.getItem('gfs-aplikacija-dan'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      await page.reload();
      await ocekuj(page.getByRole('button', { name: /^Obaveštenja/ })).toBeVisible();
      await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
      await ocekuj.poll(() => mock.portal.dogadjaji.length).toBeGreaterThan(1);
      ocekuj(mock.portal.dogadjaji).toEqual([{ vrsta: 'APLIKACIJA' }, { vrsta: 'APLIKACIJA_INSTALIRANA' }]);
      ocekuj(javnaMreza.odgovori401).toEqual([]);
    });
  });

  test('Ja: prekidači telefona i zvona po vrsti; otkazan čas i ispiti su u zvonu uvek, podsetnik nikad', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    await page.goto('student/ja');
    // headless Chromium unapred odbija dozvolu za obaveštenja (blokirano); stanje servera se svejedno pročita
    await ocekuj(page.locator('[data-push]')).toHaveAttribute('data-stanje', /^(iskljuceno|blokirano|nepodrzano)$/);
    await ocekuj(page.getByRole('checkbox', { name: 'Zvono: Podsetnik dan pre časa' })).toHaveCount(0);
    await ocekuj(page.getByText('Zvono: uvek')).toHaveCount(2);
    await page.getByRole('checkbox', { name: 'Zvono: Ocene objavljene' }).uncheck();
    await ocekuj(page.locator('[data-sacuvano]')).toHaveText('Sačuvano.');
    await page.getByRole('checkbox', { name: 'Telefon: Podsetnik dan pre časa' }).uncheck();
    await ocekuj(page.getByRole('checkbox', { name: 'Telefon: Podsetnik dan pre časa' })).not.toBeChecked();
    await ocekuj.poll(() => mock.zahteviZa('public/nalog/podesavanja', 'PUT').length).toBe(2);
    ocekuj(mock.zahteviZa('public/nalog/podesavanja', 'PUT').map(z => z.telo)).toEqual([
      ocekuj.objectContaining({ zvonoOcene: false, pushPodsetnik: true, mejlOtkazanCas: true }),
      ocekuj.objectContaining({ zvonoOcene: false, pushPodsetnik: false, mejlOtkazanCas: true }),
    ]);
    await page.reload();
    await ocekuj(page.getByRole('checkbox', { name: 'Zvono: Ocene objavljene' })).not.toBeChecked();
  });

  test('bez prijave: tab vodi na prijavu sa nazad, pa posle koda nazad na tab', async ({ page, mock }) => {
    await page.goto('student/predmeti');
    await ocekuj(page).toHaveURL(/\/student\?nazad=student%2Fpredmeti$/);
    await page.getByLabel('Broj indeksa').fill('01');
    await page.getByRole('button', { name: 'Pošalji kod' }).click();
    await page.getByLabel('Kod iz mejla').fill(MockApi.KOD_NALOGA);
    await page.getByRole('button', { name: 'Prijavi se' }).click();
    await ocekuj(page).toHaveURL(/\/student\/predmeti$/);
    await ocekuj(page.locator('[data-predmet]')).toHaveCount(2);
    ocekuj(mock.zahteviZa('public/nalog/predmeti', 'GET')).toHaveLength(2);
  });

  test('nastavnik u pregledaču (403 „Nemaš pristup.”): prijava to kaže umesto forme, a posle odjave prijava vraća na predmet', async ({ page, mock }) => {
    // server nastavničku sesiju uzima pre studentske: svaka studentska putanja je 403, a prijava studenta 409
    let nastavnik = true;
    const nemas = { status: 403, telo: { reason: 'Nemaš pristup.', time: '' } };
    for (const putanja of ['public/nalog/predmeti', 'public/nalog/cas', 'public/nalog/obavestenja']) {
      mock.na('GET', putanja, (_z, _p, dalje) => (nastavnik ? nemas : dalje()));
    }
    mock.na('POST', 'public/nalog/kod', (_z, _p, dalje) =>
      nastavnik ? { status: 409, telo: { reason: 'Odjavi se kao nastavnik.', time: '' } } : dalje());

    await page.goto('student/pug');
    await ocekuj(page).toHaveURL(/\/student\?nazad=student%2Fpug$/);
    await ocekuj(page.getByRole('heading', { name: 'Prijavljen si kao nastavnik' })).toBeVisible();
    await ocekuj(page.locator('[data-sesija-nastavnika]')).toContainText('prijavljen kao nastavnik');
    await ocekuj(page.getByLabel('Broj indeksa')).toHaveCount(0);
    await ocekuj(page.getByRole('link', { name: 'Nastavnički deo' })).toHaveAttribute('href', '/');
    await bezOzbiljnihKrsenja(page);

    // „Nastavi” dok je nastavnik još prijavljen: forma, pa kod vraća isto objašnjenje
    await page.getByRole('button', { name: 'Nastavi' }).click();
    await page.getByLabel('Broj indeksa').fill('01');
    await page.getByRole('button', { name: 'Pošalji kod' }).click();
    await ocekuj(page.locator('[data-sesija-nastavnika]')).toBeVisible();

    // nastavnik se odjavio (npr. u drugoj kartici): forma, kod, pa nazad na predmet
    nastavnik = false;
    await page.getByRole('button', { name: 'Nastavi' }).click();
    await page.getByLabel('Broj indeksa').fill('01');
    await page.getByRole('button', { name: 'Pošalji kod' }).click();
    await page.getByLabel('Kod iz mejla').fill(MockApi.KOD_NALOGA);
    await page.getByRole('button', { name: 'Prijavi se' }).click();
    await ocekuj(page).toHaveURL(/\/student\/pug$/);
  });

  test('stari linkovi (spec šifre predmeta 4.3-4.4): /nalog/predmet/<id>?deo=… i ?k=… vode na šifru, predmet bez šifre na broj; Nazad ne vraća na staru adresu', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    // svaka nova strana tek posle mirne mreže: javna mreža čita telo svakog JS-a, a prekinut dokument ga ne može proveriti
    await page.goto('student/predmeti');
    await ocekuj(page.locator('[data-predmet]')).toHaveCount(2);
    await page.waitForLoadState('networkidle');

    await page.goto(`nalog/predmet/${PREDMET}?deo=ispiti`);
    await ocekuj(page).toHaveURL(/\/student\/pug\/ispiti$/);
    await ocekuj(page.locator('[data-deo="ispiti"]')).toHaveAttribute('aria-current', 'page');
    await page.waitForLoadState('networkidle');
    // zamena u istoriji: Nazad preskače i /nalog/... i /student/predmet/...
    await page.goBack();
    await ocekuj(page).toHaveURL(/\/student\/predmeti$/);
    await ocekuj(page.locator('[data-predmet]')).toHaveCount(2);
    await page.waitForLoadState('networkidle');

    for (const [stara, nova] of [
      [`nalog/predmet/${PREDMET}?k=istorija`, /\/student\/pug\/istorija$/],
      [`student/predmet/${PREDMET}/vezbanje/${TIP}?nivo=2`, new RegExp(`/student/pug/vezbanje/${TIP}\\?nivo=2$`)],
      [`nalog/predmet/${PREDMET_OCENA}?deo=ispiti`, new RegExp(`/student/${PREDMET_OCENA}/ispiti$`)],
      [`nalog/predmet/${PREDMET_OCENA}`, new RegExp(`/student/${PREDMET_OCENA}$`)],
      // šifra u adresi se čita bez obzira na veličinu slova; adresa se ispravlja na mala slova
      ['student/PUG/ocena', /\/student\/pug\/ocena$/],
      // broj predmeta koji ima šifru postaje šifra
      [`student/${PREDMET}`, /\/student\/pug$/],
    ] as const) {
      await page.goto(stara);
      await ocekuj(page).toHaveURL(nova);
      await ocekuj(page.locator('app-nalog-okvir h1, app-nalog-okvir h2').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
    }

    // nepoznata šifra i tuđ broj: isto „nije pronađen“
    await page.goto('student/fizi');
    await ocekuj(page.locator('[data-nema]')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.goto('nalog/predmet/99');
    await ocekuj(page.locator('[data-nema]')).toHaveText('Predmet nije pronađen.');
    await page.waitForLoadState('networkidle');

    ocekuj(javnaMreza.api.filter(z => !API_PORTALA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`axe (${rezim}), 360 px: Predmeti, predmet (tri kartice), vežbanje, pregled, bez serious/critical`, async ({ page, mock }) => {
      test.slow(); // šest axe prolaza
      test.info().annotations.push({ type: 'rezim', description: rezim });
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      await page.setViewportSize({ width: 360, height: 740 });
      mock.studentPrijavljen = true;
      mock.cekiranje.predavanjeId = 1;
      mock.cekiranje.izvodjenje = { kod: '123456', naziv: 'Petlje' };
      await page.goto('student/predmeti');
      await ocekuj(page.locator('[data-traka]')).toBeVisible();
      await ocekuj(page.locator('[data-predmet]')).toHaveCount(2);
      await bezOzbiljnihKrsenja(page);
      for (const [k, znak] of [['materijali', '[data-prezentacija]'], ['istorija', '[data-prisustvo]'], ['ocena', '[data-nije-objavljeno]']]) {
        await page.goto(k === 'materijali' ? 'student/pug' : `student/pug/${k}`);
        await ocekuj(page.locator(`[data-kartica="${k}"]`)).toHaveAttribute('aria-current', 'page');
        await ocekuj(page.locator(znak)).toBeVisible();
        await bezOzbiljnihKrsenja(page);
      }
      await page.goto(`student/pug/vezbanje/${TIP}`);
      await page.locator('input[data-polje="a"]').fill('11');
      await page.locator('[data-proveri]').click();
      await ocekuj(page.locator('[data-zbir]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      await page.goto(`student/prezentacija/${PREZENTACIJA}`);
      await ocekuj(page.locator('[data-slajd]')).toHaveCount(3);
      await page.locator('[data-slajd]').last().scrollIntoViewIfNeeded();
      await bezOzbiljnihKrsenja(page);
    });
  }
});

osnova.describe('nastavnik: zadaci za vežbanje u banci i statistika', () => {
  osnova('panel „Za vežbanje“ na čvoru za predavanja: stanje po grupi i ručno otvaranje; statistika zbirno', async ({ page, mock }) => {
    osnova.slow();
    await page.goto('banka/grupe/2');
    const panel = page.locator('[data-za-vezbanje]');
    await expect(panel.locator('[data-grupa="1"]')).toContainText('Otvoreno posle časa 20. 10. 2026.');
    await expect(panel.locator('[data-grupa="2"]')).toContainText('Zatvoreno');
    await panel.getByRole('button', { name: 'Otvori za grupu AR-2025 (2025)' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Otvori' }).click();
    await expect(panel.locator('[data-grupa="2"]')).toContainText('Otvoreno ručno 29. 10. 2026.');
    expect(mock.zahteviZa('banka/grupe/2/otvoreno/2', 'PUT')).toHaveLength(1);
    await bezOzbiljnihKrsenja(page, '[data-za-vezbanje]');

    await panel.getByRole('link', { name: 'Statistika vežbanja' }).click();
    await expect(page).toHaveURL(/\/banka\/vezbanje\?predmet=1$/);
    const redovi = page.locator('table[data-statistika] tbody tr');
    await expect(redovi).toHaveCount(2);
    await expect(redovi.first()).toContainText('29 (73 %)');
    await bezOzbiljnihKrsenja(page);
  });
});
