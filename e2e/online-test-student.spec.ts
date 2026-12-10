import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { toBuffer } from 'qrcode';

import { expect, test } from './javna-mreza';
import { MockOnlineTestovi, NOVA_PODESAVANJA } from './mock-online-testovi';
import { grubPokazivac, TELEFON } from './uredjaj';

/*
 * Online test, strana studenta (plan online testova 5 i 6, spec 11-14): kartica na Početnoj, ulaz sa kodom, čekaonica,
 * zadaci sa automatskim čuvanjem (`rev`), predaja, „Nastavi ovde“, rezultat posle objave, i prijava računara (`/test`, alias
 * `/r`; QR i broj, odobrenje sa telefona). Projekat je `Desktop Chrome`, pa je strana „računar” (`VRSTA_UREDJAJA`); slučajevi
 * telefona su u svojim blokovima (`TELEFON` + `grubPokazivac`, T21). Sve su javne rute: smeju samo `api/public/nalog/*` (i `api/public/mediji/*` za slike
 * zadataka, koje idu kao `<img>`), bez 401 osim dozvoljenih, i nijedan odgovor studentu ne nosi ključ ni rešenje.
 */

const API = new RegExp(
  '^(GET|POST) /api/public/nalog/(stanje|test-u-toku|kod|prijava|ja|odjava|cas|casovi|obavestenja|push|ankete|predmeti|predmeti/\\d+/testovi'
  + '|testovi|testovi/\\d+|testovi/\\d+/(ulaz|predaj|dogadjaj|rezultat)|racunar/zahtev|racunar/[\\w-]+|racunar/[\\w-]+/odobri)$'
  + '|^PUT /api/public/nalog/testovi/\\d+/zadaci/\\d+$|^GET /api/public/mediji/[\\w-]+$',
);

/** Ključevi koje student ne sme da vidi pre objave sa tačnim odgovorima (spec 17). */
const TAJNO = /"(odgovori|tacno|tacna|tacne|resenjeSvgId|prihvatljivi)"/;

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

/** Kontrast teksta i pozadine (WCAG), iz izračunatih `rgb(...)` boja. */
function kontrast(a: string, b: string): number {
  const l = (boja: string) => {
    const [r, g, p] = boja.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(v => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * p;
  };
  const [x, y] = [l(a), l(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Tela svih odgovora `api/public/nalog/testovi*` (provera tajnih ključeva). */
function telaTestova(page: Page): string[] {
  const tela: string[] = [];
  page.on('response', async r => {
    if (/\/api\/public\/nalog\/testovi/.test(r.url()) && r.request().method() !== 'PUT') {
      try {
        tela.push(await r.text());
      } catch {
        // stranica je zatvorena
      }
    }
  });
  return tela;
}

test.describe('online test: student', () => {
  test.use({
    dozvoljeniApi: API,
    dozvoljeni401: /^\/api\/public\/nalog\/(ja|cas|obavestenja|testovi)$/,
  });

  test('kartica na Početnoj -> ulaz sa kodom -> čekaonica -> zadaci, čuvanje sa rev-om -> predaja', async ({ page, mock, javnaMreza }) => {
    test.slow();
    const tela = telaTestova(page);
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('ULAZ', { ulazniKod: MockOnlineTestovi.KOD_ULAZA });
    await page.goto('nalog/pocetna');
    const kartica = page.locator('[data-test-kartica]');
    await expect(kartica).toContainText('Kolokvijum 1');
    await kartica.locator('[data-test-udji]').click();
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}$`));

    // pogrešan kod: poruka servera, ostaje na ulazu
    await page.locator('[data-kod]').fill('0000');
    await page.locator('[data-udji]').click();
    await expect(page.locator('[data-greska]')).toContainText('Pogrešan ulazni kod.');
    await page.locator('[data-kod]').fill(MockOnlineTestovi.KOD_ULAZA);
    await page.locator('[data-udji]').click();
    await expect(page.locator('[data-cekaonica]')).toBeVisible();

    // nastavnik pokreće: čekaonica pita na 5 s i prelazi na zadatke
    mock.online.pokreniTest(id);
    await expect(page.locator('app-test-zadatak')).toBeVisible({ timeout: 12_000 });
    await expect(page.locator('[data-sat]')).toHaveText(/4[45]:\d\d/);
    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/, { timeout: 5_000 });
    expect(mock.online.unetoStudenta(id, 1)).toEqual({ a: '13' });
    const prvi = mock.zahteviZa(/^public\/nalog\/testovi\/\d+\/zadaci\/\d+$/, 'PUT');
    expect(prvi.at(-1)!.telo).toEqual({ rev: 0, uneto: { a: '13' } });

    // drugi zadatak: izbor opcije, čuva se kao id opcije
    await page.locator('[data-stavka="2"]').click();
    await page.getByRole('button', { name: 'Druga' }).click();
    await expect.poll(() => mock.online.unetoStudenta(id, 2)).toEqual({ a: 2 });

    // predaja: potvrda kaže da je sve popunjeno, pa „Predato u …“
    await page.locator('[data-predaj]').click();
    await expect(page.getByRole('alertdialog')).toContainText('Sva polja su popunjena.');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
    await expect(page.locator('[data-predato]')).toContainText('Predato u');
    expect(mock.online.primerakStudenta(id)!.stanje).toBe('PREDAO');

    for (const t of tela) expect(t).not.toMatch(TAJNO);
    expect(javnaMreza.api.some(z => z.startsWith('PUT /api/public/nalog/testovi/'))).toBe(true);
  });

  test('zastarela izmena (409): GET pa ponovo sopstvena vrednost sa novim rev-om; ništa se ne gubi', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    await page.goto(`nalog/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    // druga kartica je u međuvremenu sačuvala svoje (rev 4): ovaj PUT sa rev 0 dobija 409
    mock.online.izmenaSaStrane(id, 1, 4, { a: '99' });
    await page.locator('input[data-polje="a"]').fill('13');
    await expect.poll(() => mock.online.unetoStudenta(id, 1), { timeout: 8_000 }).toEqual({ a: '13' });
    const putovi = mock.zahteviZa(/^public\/nalog\/testovi\/\d+\/zadaci\/\d+$/, 'PUT').map(z => (z.telo as { rev: number }).rev);
    expect(putovi).toEqual([0, 4]);
    await expect(page.locator('input[data-polje="a"]')).toHaveValue('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/);
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`dugmad testa (${rezim}): „Prethodni“, „Sledeći“ (plavo) i „Predaj test“ (crveno, skroz desno) u donjoj traci; na poslednjem „Sledeći“ onemogućen`, async ({ page, mock }) => {
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      mock.studentPrijavljen = true;
      const id = mock.online.napravi('U_TOKU');
      await page.goto(`nalog/test/${id}`);
      await page.locator('[data-udji]').click();
      await expect(page.locator('app-test-zadatak')).toBeVisible();
      const boje = (sel: string) => page.locator(sel).evaluate(el => {
        const st = getComputedStyle(el);
        // tokeni na samom dugmetu (javni deo ima svoj režim, ne nužno onaj sa korena)
        const tok = st;
        const rgb = (v: string) => { const d = document.createElement('i'); d.style.color = v; el.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
        return { pozadina: st.backgroundColor, tekst: st.color, primary: rgb(tok.getPropertyValue('--primary')),
          danger: rgb(tok.getPropertyValue('--danger')) };
      });
      const sledeci = await boje('button[data-sledeci]');
      expect(sledeci.pozadina).toBe(sledeci.primary);
      expect(kontrast(sledeci.tekst, sledeci.pozadina)).toBeGreaterThanOrEqual(4.5);
      const predaj = await boje('[data-predaj]');
      expect(predaj.pozadina).toBe(predaj.danger);
      expect(kontrast(predaj.tekst, predaj.pozadina)).toBeGreaterThanOrEqual(4.5);
      await expect(page.locator('footer.dno [data-predaj]')).toHaveText('Predaj test');
      // jedna lepljiva traka: levo stanje čuvanja, u sredini Prethodni i Sledeći, skroz desno Predaj (iza crte)
      const traka = page.locator('footer.dno');
      await expect(traka.locator('[data-prethodni]')).toBeDisabled();
      await expect(traka.locator('button[data-sledeci]')).toBeEnabled();
      await expect(page.locator('main.zadatak [data-prethodni], main.zadatak [data-sledeci]')).toHaveCount(0);
      const x = async (sel: string) => (await traka.locator(sel).boundingBox())!;
      const [prethodni, sledeci2, predaj2, stanje] = [await x('[data-prethodni]'), await x('button[data-sledeci]'), await x('[data-predaj]'), await x(':scope > .tiho')];
      expect(stanje.x).toBeLessThan(prethodni.x);
      expect(prethodni.x).toBeLessThan(sledeci2.x);
      expect(sledeci2.x + sledeci2.width + 24).toBeLessThan(predaj2.x);
      expect(await traka.locator('.zavrsi').evaluate(el => getComputedStyle(el).borderLeftStyle)).toBe('solid');
      // poslednji zadatak: „Sledeći“ ostaje na mestu, onemogućen; „Predaj“ je i dalje samo jedan, u donjoj traci
      await page.locator('button[data-sledeci]').click();
      await expect(page.locator('button[data-sledeci]')).toHaveCount(1);
      await expect(page.locator('button[data-sledeci]')).toBeDisabled();
      expect((await x('button[data-sledeci]')).x).toBeCloseTo(sledeci2.x, 0);
      await expect(traka.locator('[data-prethodni]')).toBeEnabled();
      await expect(page.locator('[data-predaj]')).toHaveCount(1);
      await expect(page.getByRole('button', { name: /Predaj/ })).toHaveCount(1);
      await page.locator('[data-prethodni]').click();
      await expect(page.locator('[data-stavka="1"]')).toHaveAttribute('aria-current', 'step');
    });
  }

  test('izlazak sa testa: kratak bez trake; duži (≥ 1 s) traka „Izašao si sa testa…“ bez krađe fokusa, „U redu“ je zatvara', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    await page.goto(`nalog/test/${id}`);
    await page.locator('[data-udji]').click();
    const polje = page.locator('input[data-polje="a"]');
    await polje.click();
    await polje.pressSequentially('1');
    const izlazak = async (ms: number) => {
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.waitForTimeout(ms);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    };
    // treptaj: događaji se šalju, traka se ne pokazuje
    await izlazak(100);
    await expect.poll(() => mock.online.dogadjaji.map(d => d.vrsta)).toEqual(['NAPUSTIO', 'VRATIO']);
    await expect(page.locator('[data-izasao]')).toHaveCount(0);
    // pravi izlazak: traka u oblasti role="status", fokus ostaje u polju i kucanje se nastavlja
    await izlazak(1_200);
    const traka = page.locator('[role="status"] [data-izasao]');
    await expect(traka).toHaveText(/Izašao si sa testa\. Nastavnik vidi svaki izlazak i koliko je trajao\./);
    expect(mock.online.dogadjaji.at(-1)!.trajanjeMs).toBeGreaterThanOrEqual(1_000);
    expect(await polje.evaluate(el => el === document.activeElement)).toBe(true);
    await page.keyboard.type('3');
    await expect(polje).toHaveValue('13');
    await traka.locator('[data-izasao-u-redu]').click();
    await expect(page.locator('[data-izasao]')).toHaveCount(0);
  });

  test('zastoj servera: slike unapred, obaveštenje, uneto ostaje; posle povratka sve se sačuva i sat dobija pomeren rok', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    await page.goto(`nalog/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await expect(page.locator('[data-sat]')).toHaveText(/4[45]:\d\d/);
    // obe slike preuzete unapred (blob:), i ona drugog zadatka koji student još nije otvorio
    await expect(page.locator('img[data-svg="zadatak"]')).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource')
      .filter(e => e.name.includes('/api/public/mediji/svg-ot-')).map(e => new URL(e.name).pathname))
      .then(p => [...new Set(p)].sort()))
      .toEqual(['/api/public/mediji/svg-ot-1', '/api/public/mediji/svg-ot-2']);

    // server (i mašina) ne rade: svaki API zahtev pada, uključujući slike
    const prekid = (r: Route) => r.abort('connectionrefused');
    await page.route('**/api/**', prekid);
    await page.locator('input[data-polje="a"]').fill('7');
    const obavestenje = page.locator('[data-bez-veze]');
    await expect(obavestenje).toBeVisible({ timeout: 5_000 });
    await expect(obavestenje).toHaveText(
      'Server trenutno ne odgovara. Nastavi da radiš: odgovori su sačuvani na ovom računaru i poslaće se sami čim se veza vrati. '
      + 'Ne zatvaraj i ne osvežavaj stranicu.',
    );
    await expect(page.locator('.veza')).toHaveAttribute('aria-live', 'polite');
    await page.locator('button[data-sledeci]').click();
    const slika2 = page.locator('img[data-svg="zadatak"]');
    await expect(slika2).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => slika2.evaluate(i => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)).toBe(true);
    await page.getByRole('button', { name: 'Druga' }).click();
    await page.locator('[data-stavka="1"]').click();
    await expect(page.locator('input[data-polje="a"]')).toHaveValue('7');
    expect(mock.online.unetoStudenta(id, 1)).toBeNull();

    // server se vratio i pomerio rok za zastoj (+10 min)
    mock.online.pomeriRok(id, 10 * 60_000);
    await page.unroute('**/api/**', prekid);
    await expect.poll(() => mock.online.unetoStudenta(id, 1), { timeout: 20_000 }).toEqual({ a: '7' });
    await expect.poll(() => mock.online.unetoStudenta(id, 2), { timeout: 20_000 }).toEqual({ a: 2 });
    await expect(obavestenje).toBeHidden();
    await expect(page.locator('[data-sat]')).toHaveText(/5[45]:\d\d/, { timeout: 10_000 });
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/);
  });

  test('test otvoren na drugom uređaju: „Nastavi ovde“ preuzima', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    mock.online.drugiUredjaj = true;
    await page.goto(`nalog/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('[data-drugi-uredjaj]')).toContainText('Test je otvoren na drugom uređaju.');
    await page.locator('[data-nastavi-ovde]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    const ulazi = mock.zahteviZa(`public/nalog/testovi/${id}/ulaz`, 'POST').map(z => (z.telo as { preuzmi: boolean }).preuzmi);
    expect(ulazi).toEqual([false, true]);
  });

  test('rezultat posle objave sa tačnim odgovorima: tab Testovi na predmetu -> rezultat', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('ZAVRSEN', { objavljeno: '2026-11-27T10:00:00', objavaTacni: true });
    mock.online.predaoStudent(id, { 1: '13', 2: 1 });
    await page.goto('nalog/predmet/1?k=testovi');
    const red = page.locator(`a[data-test="${id}"]`);
    await expect(red).toContainText('3 od 5');
    await red.click();
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}/rezultat$`));
    await expect(page.locator('[data-ukupno]')).toContainText('3 od 5');
    await expect(page.locator('[data-zadatak]')).toHaveCount(2);
    await expect(page.locator('[data-tacno]').first()).toContainText('13');
  });

  /*
   * Telefon (T21): kartica testa „samo na računaru“ ima uputstvo i skener samo na telefonu; na računaru ima samo tekst (blok ispod).
   */
  test.describe('telefon (Pixel 7)', () => {
    test.use({ ...TELEFON });
    test.beforeEach(async ({ page }) => {
      await grubPokazivac(page);
    });

    test('dva testa na računaru: na telefonu jedna kartica „Testovi na računaru“ sa oba naziva i jednim „Skeniraj QR sa računara“', async ({ page, mock }) => {
      mock.studentPrijavljen = true;
      const zadaci = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
      const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
      mock.online.usaoNaDrugomUredjaju(teorija);
      await page.goto('nalog/pocetna');
      const kartica = page.locator('[data-test-racunar-kartica]');
      await expect(kartica).toHaveCount(1);
      await expect(kartica.locator('.tk-oznaka')).toHaveText('Testovi na računaru');
      await expect(kartica.locator('h2')).toHaveText('Kolokvijum 1, Kolokvijum 2');
      await expect(kartica.locator(`[data-test-stavka="${zadaci}"]`)).toContainText('Test je otvoren');
      await expect(kartica.locator(`[data-test-stavka="${teorija}"]`)).toContainText('Test je u toku');
      await expect(page.locator('[data-skeniraj]')).toHaveCount(1);
      await expect(page.locator('[data-skeniraj]')).toHaveText('Skeniraj QR sa računara');
      await expect(page.locator('[data-test-kartica]')).toHaveCount(1);
      await bezOzbiljnihKrsenja(page);
    });

    test('dorada 4.12.: kartica testa „samo na računaru“ na telefonu nema ulaz, nego uputstvo za /test', async ({ page, mock }) => {
      mock.studentPrijavljen = true;
      const id = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
      await page.goto('nalog/pocetna');
      const kartica = page.locator(`[data-test-kartica][data-test-id="${id}"]`);
      await expect(kartica).toContainText('Kolokvijum 1');
      await expect(kartica.locator('[data-test-racunar]')).toContainText('Radi se na računaru: otvori');
      await expect(kartica.locator('[data-test-racunar]')).toContainText('/test i skeniraj kod');
      await expect(kartica.locator('[data-test-udji]')).toHaveCount(0);
      // i direktan link sa telefona server odbija (403), strana kaže zašto i daje uputstvo za računar (bez odjave telefona)
      await page.goto(`nalog/test/${id}`);
      await expect(page.locator('[data-greska]')).toContainText('Test se radi na računaru u učionici.');
      await expect(page.locator('[data-racunar-uputstvo]')).toContainText('/test');
      await expect(page.locator('button[data-prijavi-ovaj-racunar]')).toHaveCount(0);
    });

    test('kartica „samo na računaru“: „Skeniraj QR sa računara“ odbija QR čekiranja, a QR sa /test vodi na potvrdu u aplikaciji', async ({ page, mock }) => {
      mock.studentPrijavljen = true;
      mock.online.zahtev = { stanje: 'CEKA', broj: MockOnlineTestovi.BROJ_RACUNARA };
      const id = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
      await page.goto('nalog/pocetna');
      const skener = page.locator(`[data-test-kartica][data-test-id="${id}"] [data-test-skener]`);
      await expect(skener.locator('[data-skeniraj]')).toHaveText('Skeniraj QR sa računara');
      const osnova = await page.evaluate(() => document.baseURI);
      const qr = async (putanja: string) => ({
        name: 'qr.png', mimeType: 'image/png', buffer: await toBuffer(new URL(putanja, osnova).href, { width: 400, margin: 4 }),
      });
      // isti put kao snimak kamere („Slikaj ekran“): slika se čita u browseru (BarcodeDetector ili jsqr)
      await skener.locator('[data-fajl]').setInputFiles(await qr('nalog/cas/17.abc'));
      await expect(skener.locator('[data-poruka-skenera]')).toHaveText('Ovo nije QR sa računara.');
      await expect(page).toHaveURL(/\/nalog\/pocetna$/);
      await skener.locator('[data-fajl]').setInputFiles(await qr(`nalog/racunar/${MockOnlineTestovi.TOKEN_RACUNARA}`));
      await expect(page).toHaveURL(new RegExp(`/nalog/racunar/${MockOnlineTestovi.TOKEN_RACUNARA}$`));
      await expect(page.locator('main')).toContainText(`Prijavi računar ${MockOnlineTestovi.BROJ_RACUNARA} kao`);
    });
  });

  test('Početna na računaru, test samo na računaru u toku: jedno „Prijavi ovaj računar…“ (kartica ljuske), kartica testa samo tekst; klik → odjava → /test', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.testUToku = true;
    const id = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
    await page.goto('nalog/pocetna');
    const kartica = page.locator(`[data-test-kartica][data-test-id="${id}"]`);
    await expect(kartica.locator('[data-samo-racunar-tekst]')).toContainText('Test se radi na računaru prijavljenom preko');
    await expect(kartica.locator('[data-samo-racunar-tekst]')).toContainText('/test');
    await expect(kartica.locator('[data-test-racunar], [data-test-skener], [data-test-udji], [data-skeniraj]')).toHaveCount(0);
    await expect(page.locator('[data-test-u-toku]')).toBeVisible();
    // jedino dugme do QR-a je kartica ljuske (spec 5.2): kartica testa ga nema
    await expect(page.getByRole('button', { name: /Prijavi ovaj računar/ })).toHaveCount(1);
    await expect(page.getByRole('link', { name: /Prijavi ovaj računar/ })).toHaveCount(0);
    await page.getByRole('button', { name: /Prijavi ovaj računar/ }).click();
    await expect(page).toHaveURL(/\/test$/);
    await expect(page.locator('canvas[data-qr]')).toBeVisible();
    await expect(page.locator('[data-broj]')).toHaveText(MockOnlineTestovi.BROJ_RACUNARA);
    expect(mock.zahteviZa('public/nalog/odjava', 'POST')).toHaveLength(1);
    expect(mock.studentPrijavljen).toBe(false);
  });

  test('strana testa „samo na računaru“ sa 403 na računaru: „Prijavi ovaj računar“ → odjava → /test sa QR-om', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
    await page.goto(`nalog/test/${id}`);
    await expect(page.locator('[data-greska]')).toContainText('Test se radi na računaru u učionici.');
    await expect(page.locator('[data-racunar-uputstvo]')).toHaveCount(0);
    await page.locator('button[data-prijavi-ovaj-racunar]').click();
    await expect(page).toHaveURL(/\/test$/);
    await expect(page.locator('canvas[data-qr]')).toBeVisible();
    await expect(page.locator('[data-broj]')).toHaveText(MockOnlineTestovi.BROJ_RACUNARA);
    expect(mock.zahteviZa('public/nalog/odjava', 'POST')).toHaveLength(1);
  });

  test('dorada 4.12.: na računaru „Predato“ čeka potvrdu indeksa, pa privremeni zbir; ✓ / ✗ tek kad se smena zatvori', async ({ page, mock }) => {
    test.slow();
    const tela = telaTestova(page);
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.goto(`nalog/test/${id}`);
    // računar ulazi sam (9.12.2026), bez dugmeta „Uđi“
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    // ime i indeks krupno u zaglavlju tokom testa
    await expect(page.locator('[data-ko]')).toContainText('GD1');
    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/, { timeout: 5_000 });
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();

    // ceo ekran: pozovi nastavnika; nema rezultata ni sama odjave dok se čeka
    const ceka = page.locator('[data-ceka-potvrdu]');
    await expect(ceka).toContainText('Predato u');
    await expect(ceka).toContainText('Pozovi nastavnika i pokaži indeks.');
    await expect(ceka.locator('[data-indeks]')).toHaveText('GD1');
    await expect(page.locator('[data-sama-odjava]')).toHaveCount(0);
    expect(mock.zahteviZa(`public/nalog/testovi/${id}/rezultat`, 'GET')).toHaveLength(0);

    // nastavnik potvrdi: strana proveri na 5 s i pokaže zbir sa natpisom „privremeno“, bez tabele (smena još traje)
    mock.online.potvrdiIdentitet(id);
    await expect(page.locator('[data-ukupno]')).toContainText('Osvojio si 3 od 5', { timeout: 12_000 });
    await expect(page.locator('[data-privremeno-natpis]')).toContainText('Privremeno: konačan rezultat stiže kad nastavnik objavi.');
    await expect(page.locator('[data-zadatak]')).toHaveCount(0);
    await expect(page.locator('[data-sama-odjava]')).toContainText('Ovaj računar se sam odjavljuje');

    // N2: nastavnik zatvori smenu; ista strana na računaru sama (na 5 s) dobije poene po zadatku i ✓ / ✗, bez ručnog učitavanja
    const citanja = mock.zahteviZa(`public/nalog/testovi/${id}/rezultat`, 'GET').length;
    mock.online.zavrsiTest(id);
    await expect(page.locator('[data-zadatak]')).toHaveCount(2, { timeout: 12_000 });
    await expect(page.locator('[data-zadatak="1"] [data-znak]')).toContainText('✓');
    await expect(page.locator('[data-zadatak="2"] [data-znak]')).toContainText('✗');
    // kad detalji stignu, čitanje prestaje
    const posleDetalja = mock.zahteviZa(`public/nalog/testovi/${id}/rezultat`, 'GET').length;
    expect(posleDetalja).toBeGreaterThan(citanja);
    await page.waitForTimeout(6_000);
    expect(mock.zahteviZa(`public/nalog/testovi/${id}/rezultat`, 'GET')).toHaveLength(posleDetalja);

    // posle zatvaranja smene (telefon, tab Testovi): poeni po zadatku i ✓ / ✗, bez tačnih vrednosti
    mock.podaci.nalogStudenta.nacin = 'KOD';
    await page.goto('nalog/predmet/1?k=testovi');
    await expect(page.locator(`a[data-test="${id}"]`)).toContainText('privremeno');
    await page.locator(`a[data-test="${id}"]`).click();
    await expect(page.locator('[data-zadatak]')).toHaveCount(2);
    await expect(page.locator('[data-zadatak="1"] [data-znak]')).toContainText('✓');
    await expect(page.locator('[data-zadatak="2"] [data-znak]')).toContainText('✗');
    await expect(page.locator('[data-tacno]')).toHaveCount(0);
    for (const t of tela) expect(t).not.toMatch(TAJNO);
  });

  test('dorada 4.12.: dva testa zaredom: posle predaje „Sledi: …“ bez sama odjave, pa sam prelaz na ulaz drugog testa', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const bezPotvrde = { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false };
    const prvi = mock.online.napravi('U_TOKU', {}, bezPotvrde);
    const drugi = mock.online.napravi('PRIPREMA', { tipTestaId: 2 }, bezPotvrde);
    await page.goto(`nalog/test/${prvi}`);
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    // prvi test završava na poslednjem zadatku (N1: izbor ne sme da pređe u drugi test)
    await page.locator('[data-stavka="2"]').click();
    await expect(page.locator('[data-stavka="2"]')).toHaveAttribute('aria-current', 'step');
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
    await expect(page.locator('[data-sledeci]')).toContainText('Sledi: Kolokvijum 2. Sačekaj da nastavnik otvori ulaz.');
    await expect(page.locator('[data-ukupno]')).toBeVisible();
    await expect(page.locator('[data-sama-odjava]')).toHaveCount(0);

    mock.online.otvoriUlaz(drugi);
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${drugi}$`), { timeout: 12_000 });
    // računar sam ulazi i u drugi test (čekaonica dok ga nastavnik ne pokrene)
    await expect(page.locator('[data-cekaonica]')).toBeVisible();

    // N1: drugi test počinje od prvog zadatka, panel sa pitanjem nije prazan
    mock.online.pokreniTest(drugi);
    await expect(page.locator('app-test-zadatak')).toBeVisible({ timeout: 12_000 });
    await expect(page.locator('[data-stavka="1"]')).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('[data-stavka="2"]')).not.toHaveAttribute('aria-current', 'step');
  });

  test('posle predaje drugog testa istog dana: rezultat sa procentom, ispod prvi test i „Ukupno“, sama odjava radi', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const bezPotvrde = { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false };
    const prvi = mock.online.napravi('U_TOKU', {}, bezPotvrde);
    mock.online.predaoStudent(prvi, { 1: '13', 2: 2 });
    const drugi = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, bezPotvrde);
    await page.goto(`nalog/test/${drugi}`);
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/, { timeout: 5_000 });
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
    // trenutni: krupno sa procentom; ispod prvi test u svojoj kartici i ukupno
    await expect(page.locator('[data-ukupno]')).toHaveText(/Osvojio si 3 od 5 · 60 %/);
    const dan = page.locator('[data-rezultati-dana]');
    await expect(dan.locator(`[data-rezultat-dana="${prvi}"]`)).toContainText('Kolokvijum 1');
    await expect(dan.locator(`[data-rezultat-dana="${prvi}"]`)).toContainText('5 od 5 · 100 %');
    await expect(dan.locator(`[data-rezultat-dana="${drugi}"]`)).toHaveCount(0);
    await expect(dan.locator('[data-ukupno-dana]')).toHaveText(/Ukupno\s*8 od 10 · 80 %/);
    await expect(page.locator('[data-sama-odjava]')).toContainText('Ovaj računar se sam odjavljuje za');
    expect(mock.zahteviZa(`public/nalog/testovi/${prvi}/rezultat`, 'GET')).toHaveLength(0);
    await bezOzbiljnihKrsenja(page);
  });

  test('N6: na niskom prozoru (1366x768) slika zadatka je ograničena, polje u fokusu nije ispod trake „Predaj test“', async ({ page, mock }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    // visok zadatak (SVG 600 x 1600); drugi zadatak je slika bez dimenzija (mok: jedan piksel, bez granice kvadrat širine kolone)
    mock.banka.svgovi.set('svg-ot-1', '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="1600" viewBox="0 0 600 1600">'
      + '<rect x="0" y="0" width="600" height="1600" fill="#eee"/><text x="20" y="40" font-size="32">Visok zadatak</text></svg>');
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    await page.goto(`nalog/test/${id}`);
    await page.locator('[data-udji]').click();
    const slika = page.locator('app-test-zadatak img[data-svg="zadatak"]');
    await expect(slika).toBeVisible();
    await expect.poll(async () => (await slika.boundingBox())!.height).toBeGreaterThan(100);
    expect((await slika.boundingBox())!.height).toBeLessThanOrEqual(Math.ceil(768 * 0.35) + 1);
    await expect(page.locator('app-test-zadatak').getByRole('button', { name: 'Uvećaj' })).toBeVisible();

    const traka = page.locator('footer.dno');
    const polje = page.locator('input[data-polje="a"]');
    await polje.focus();
    await expect.poll(async () => (await polje.boundingBox())!.y + (await polje.boundingBox())!.height)
      .toBeLessThanOrEqual((await traka.boundingBox())!.y);
    await polje.fill('13');
    expect((await polje.boundingBox())!.y + (await polje.boundingBox())!.height).toBeLessThanOrEqual((await traka.boundingBox())!.y);

    // teorija: dugmad odgovora su na prvom ekranu, iznad trake
    await page.locator('[data-stavka="2"]').click();
    await page.evaluate(() => window.scrollTo(0, 0));
    const prva = page.locator('app-test-zadatak .opcija').first();
    await expect(prva).toBeVisible();
    const p = (await prva.boundingBox())!;
    expect(p.y + p.height).toBeLessThanOrEqual((await traka.boundingBox())!.y);
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`axe (${rezim}): zadaci testa na telefonu i rezultat, bez serious/critical`, async ({ page, mock }) => {
      test.info().annotations.push({ type: 'rezim', description: rezim });
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      await page.setViewportSize({ width: 360, height: 740 });
      mock.studentPrijavljen = true;
      const id = mock.online.napravi('U_TOKU');
      await page.goto(`nalog/test/${id}`);
      await page.locator('[data-udji]').click();
      await expect(page.locator('app-test-zadatak')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      const drugi = mock.online.napravi('ZAVRSEN', { objavljeno: '2026-11-27T10:00:00', objavaTacni: true });
      mock.online.predaoStudent(drugi, { 1: '12', 2: 2 });
      await page.goto(`nalog/test/${drugi}/rezultat`);
      await expect(page.locator('[data-zadatak]')).toHaveCount(2);
      await bezOzbiljnihKrsenja(page);
    });
  }
});

test.describe('prijava računara (/test)', () => {
  test.use({
    dozvoljeniApi: API,
    dozvoljeni401: /^\/api\/public\/nalog\/(ja|cas|obavestenja|testovi|racunar\/[\w-]+)$/,
  });

  test('QR i broj; posle odobrenja sa telefona računar je prijavljen (RACUNAR): pravo na test, bez Početne, tabova i instalacije', async ({ page, mock, javnaMreza }) => {
    await page.goto('test');
    await expect(page.locator('[data-broj]')).toHaveText(MockOnlineTestovi.BROJ_RACUNARA);
    await expect(page.locator('canvas[data-qr]')).toBeVisible();
    mock.online.odobriZahtev();
    await expect(page).toHaveURL(/\/nalog\/test$/, { timeout: 8_000 });
    await expect(page.locator('[data-nema-testa]')).toHaveText('Nemaš otvoren test. Sačekaj da nastavnik otvori ulaz.');
    await expect(page.locator('[data-prijavljen]')).toContainText('Prijavljen:');
    await expect(page.locator('[data-racunar-odjavi]')).toBeVisible();
    await expect(page.locator('[data-tab]')).toHaveCount(0);
    await expect(page.locator('app-instalacija-kartica')).toHaveCount(0);
    expect(javnaMreza.api).toContain('POST /api/public/nalog/racunar/zahtev');
  });

  test('„Imam kod“ na računaru: prijava kodom sa racunar: true', async ({ page, mock }) => {
    await page.goto('test');
    await expect(page.locator('[data-broj]')).toBeVisible();
    await page.locator('[data-imam-kod]').click();
    await page.getByLabel('Broj indeksa').fill('1');
    await page.getByRole('button', { name: 'Pošalji kod' }).click();
    await page.getByLabel('Kod iz mejla').fill('246810');
    await page.getByRole('button', { name: 'Prijavi se' }).click();
    await expect(page).toHaveURL(/\/nalog\/test$/);
    const prijava = mock.zahteviZa('public/nalog/prijava', 'POST').at(-1)!;
    expect((prijava.telo as { racunar?: boolean }).racunar).toBe(true);
    await expect(page.locator('[data-nema-testa]')).toBeVisible();
    await expect(page.locator('[data-tab]')).toHaveCount(0);
  });

  test('telefon: neprijavljen ide na prijavu sa povratkom; prijavljen potvrđuje računar', async ({ page, mock }) => {
    const token = MockOnlineTestovi.TOKEN_RACUNARA;
    mock.online.zahtev = { stanje: 'CEKA', broj: MockOnlineTestovi.BROJ_RACUNARA };
    await page.goto(`nalog/racunar/${token}`);
    await expect(page).toHaveURL(new RegExp(`/nalog\\?nazad=nalog%2Fracunar%2F${token}$|/nalog\\?nazad=nalog/racunar/${token}$`));
    mock.studentPrijavljen = true;
    await page.goto(`nalog/racunar/${token}`);
    await expect(page.locator('main')).toContainText(`Prijavi računar ${MockOnlineTestovi.BROJ_RACUNARA} kao`);
    await expect(page.locator('[data-upozorenje-indeks]')).toHaveText(
      'Potvrdi samo ako sediš za tim računarom. Nastavnik na kraju proverava indeks.');
    await page.locator('[data-potvrdi]').click();
    await expect(page.locator('[data-odobreno]')).toBeVisible();
    expect(mock.online.zahtev?.stanje).toBe('ODOBREN');
  });

  test('dva otvorena testa: posle odobrenja pravo u test sa manjim id-jem (drugi ne), posle predaje sam u drugi', async ({ page, mock }) => {
    test.slow();
    const bezPotvrde = { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false };
    const prvi = mock.online.napravi('U_TOKU', {}, bezPotvrde);
    const drugi = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, bezPotvrde);
    await page.goto('test');
    await expect(page.locator('[data-broj]')).toBeVisible();
    mock.online.odobriZahtev();
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${prvi}$`), { timeout: 8_000 });
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    // samo jedan sat teče: u drugi test računar nije ušao; Početna se nikad nije otvorila
    expect(mock.online.primerakStudenta(drugi)!.stanje).toBe('NIJE_USAO');
    expect(mock.zahteviZa(`public/nalog/testovi/${drugi}/ulaz`, 'POST')).toHaveLength(0);
    expect(mock.zahteviZa('public/nalog/casovi', 'GET')).toHaveLength(0);
    await expect(page.locator('[data-tab]')).toHaveCount(0);

    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/, { timeout: 5_000 });
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${drugi}$`), { timeout: 12_000 });
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    expect(mock.zahteviZa(`public/nalog/testovi/${drugi}/ulaz`, 'POST')).toHaveLength(1);
    await expect(page.locator('[data-sama-odjava]')).toHaveCount(0);
  });

  test('na računaru nalog/predmeti i Početna vraćaju na test; server ionako odbija ostatak naloga (403)', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('U_TOKU', {}, { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false });
    // posle prijave na /test računar je na izboru testa (on pamti oznaku računara u pregledaču)
    await page.goto('nalog/test');
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}$`));
    for (const url of ['nalog/predmeti', 'nalog/pocetna', 'nalog/ja', 'nalog/predmet/1?k=materijali', 'nalog/cas']) {
      await page.goto(url);
      await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}$`));
      await expect(page.locator('app-test-zadatak')).toBeVisible();
      await expect(page.locator('[data-tab]')).toHaveCount(0);
    }
    // nijedna strana naloga se nije ni otvorila
    expect(mock.zahteviZa('public/nalog/predmeti', 'GET')).toHaveLength(0);
    expect(mock.zahteviZa('public/nalog/casovi', 'GET')).toHaveLength(0);
    expect(mock.zahteviZa('public/nalog/cas', 'GET')).toHaveLength(0);
    const odgovor = await page.evaluate(async () => (await fetch(new URL('api/public/nalog/predmeti', document.baseURI))).status);
    expect(odgovor).toBe(403);

    // i bez oznake (obrisano skladište): 403 servera na upitu ljuske vraća na test
    await page.evaluate(() => localStorage.clear());
    await page.goto('nalog/predmeti');
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}$`));
    await expect(page.locator('[data-tab]')).toHaveCount(0);
  });

  test('9.12.: zadaci predati, teorija otvorena sa drugog računara, zaboravljena teorija bez ulaza (stari server): pravo u teoriju, „Nastavi na ovom računaru“', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const bezPotvrde = { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false };
    const zadaci = mock.online.napravi('U_TOKU', {}, bezPotvrde);
    mock.online.napravi('PRIPREMA', { tipTestaId: 2 }, bezPotvrde);
    const teorija = mock.online.napravi('ULAZ', { tipTestaId: 2 }, bezPotvrde);
    // teoriju je otvorio sa drugog računara; server pre popravke za „Sledi“ bira najmanji id (zaboravljenu teoriju bez ulaza)
    mock.online.usaoNaDrugomUredjaju(teorija);
    mock.online.sledeciPoId = true;
    await page.goto('nalog/test');
    // izbor testa: započeta teorija ima prednost (jedan sat); 409 drugi uređaj, ali strana nije prazna
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${teorija}$`));
    await expect(page.locator('[data-drugi-uredjaj]')).toContainText('Test je otvoren na drugom uređaju.');
    await expect(page.locator('[data-nastavi-ovde]')).toHaveText('Nastavi na ovom računaru');
    await bezOzbiljnihKrsenja(page);

    // ručno na zadatke (npr. link), predaja; „Sledi“ servera je pogrešan, ali spisak vodi na teoriju u toku
    await page.goto(`nalog/test/${zadaci}`);
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${teorija}$`), { timeout: 12_000 });
    await expect(page.locator('[data-nastavi-ovde]')).toHaveText('Nastavi na ovom računaru');
    await page.locator('[data-nastavi-ovde]').click();
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
    await expect(page.locator('[data-drugi-uredjaj]')).toHaveCount(0);
    expect(mock.online.primerakStudenta(teorija)!.promenaUredjaja).toBe(1);
    expect(mock.zahteviZa(`public/nalog/testovi/${teorija}/ulaz`, 'POST').map(z => (z.telo as { preuzmi: boolean }).preuzmi)).toEqual([true]);
    mock.online.pokreniTest(teorija);
    await expect(page.locator('app-test-zadatak')).toBeVisible({ timeout: 12_000 });
  });

  test('odjava i prijava usred testa (nov uređaj): izbor testa vodi u test, „Nastavi na ovom računaru“, uneto ostaje', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('U_TOKU', {}, { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false });
    await page.goto('nalog/test');
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}$`));
    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/, { timeout: 5_000 });
    // isti student se prijavi ponovo (drugi računar ili posle odjave): nov uređaj
    mock.online.novUredjaj();
    await page.goto('nalog/test');
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}$`));
    await expect(page.locator('[data-nastavi-ovde]')).toHaveText('Nastavi na ovom računaru');
    await expect(page.locator('[data-greska]')).toHaveCount(0);
    await page.locator('[data-nastavi-ovde]').click();
    await expect(page.locator('input[data-polje="a"]')).toHaveValue('13');
    expect(mock.online.primerakStudenta(id)!.promenaUredjaja).toBe(1);
    await page.locator('input[data-polje="a"]').fill('14');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Sačuvano/, { timeout: 5_000 });
    expect(mock.online.unetoStudenta(id, 1)).toEqual({ a: '14' });
  });

  test('između testova, ulaz drugog još zatvoren: odjava traži potvrdu; posle nove prijave „Sledi“, pa sam ulaz', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const bezPotvrde = { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false };
    const prvi = mock.online.napravi('U_TOKU', {}, bezPotvrde);
    const drugi = mock.online.napravi('PRIPREMA', { tipTestaId: 2 }, bezPotvrde);
    await page.goto('nalog/test');
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
    await expect(page.locator('[data-sledeci]')).toContainText('Sledi: Kolokvijum 2. Sačekaj da nastavnik otvori ulaz.');
    await expect(page.locator('[data-sama-odjava]')).toHaveCount(0);
    // odjava: potvrda „Imaš još test“, Odustani ostavlja stranu
    await page.locator('[data-odjavi]').click();
    const dijalog = page.getByRole('alertdialog');
    await expect(dijalog).toContainText('Imaš još test: Kolokvijum 2');
    await expect(dijalog).toContainText('Ne odjavljuj se.');
    await dijalog.getByRole('button', { name: 'Odustani' }).click();
    await expect(dijalog).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${prvi}$`));
    await page.locator('[data-odjavi]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Ipak se odjavi' }).click();
    await expect(page).toHaveURL(/\/test$/);
    // nova prijava (QR sa /test): izbor testa vodi na predat prvi test, koji čeka drugi
    await expect(page.locator('[data-broj]')).toBeVisible();
    mock.online.odobriZahtev();
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${prvi}$`), { timeout: 8_000 });
    await expect(page.locator('[data-sledeci]')).toContainText('Sledi: Kolokvijum 2.');
    mock.online.otvoriUlaz(drugi);
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${drugi}$`), { timeout: 12_000 });
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
  });

  test('bez otvorenog testa: „Nemaš otvoren test…“, pa sam ulazi kad nastavnik otvori ulaz', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('PRIPREMA', {}, { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false });
    await page.goto('nalog/test');
    await expect(page.locator('[data-nema-testa]')).toHaveText('Nemaš otvoren test. Sačekaj da nastavnik otvori ulaz.');
    await bezOzbiljnihKrsenja(page);
    mock.online.otvoriUlaz(id);
    await expect(page).toHaveURL(new RegExp(`/nalog/test/${id}$`), { timeout: 12_000 });
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
  });

  test('alias /r: r?x=1 završava na /test?x=1 sa QR-om i brojem', async ({ page }) => {
    await page.goto('r?x=1');
    await expect(page).toHaveURL(/\/test\?x=1$/);
    await expect(page.locator('canvas[data-qr]')).toBeVisible();
    await expect(page.locator('[data-broj]')).toHaveText(MockOnlineTestovi.BROJ_RACUNARA);
  });

  test('/test sa sesijom nastavnika (409 „Odjavi se kao nastavnik.”): samo poruka i „Testovi”, bez „Kod je istekao” i „Prikaži novi kod”', async ({ page, mock }) => {
    // mok ne odbija zahtev računara nastavniku sam (podrazumevano je nastavnik prijavljen u svim specovima): kao server
    mock.na('POST', 'public/nalog/racunar/zahtev', () => ({ status: 409, telo: { reason: 'Odjavi se kao nastavnik.' } }));
    await page.goto('test');
    await expect(page.locator('[data-greska]')).toHaveText('Odjavi se kao nastavnik.');
    const testovi = page.locator('a[data-nastavnik-testovi]');
    await expect(testovi).toHaveText('Testovi');
    await expect(testovi).toHaveAttribute('href', '/testovi');
    await expect(page.locator('[data-novi-kod]')).toHaveCount(0);
    await expect(page.locator('[data-imam-kod]')).toHaveCount(0);
    await expect(page.locator('canvas[data-qr]')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Kod je istekao');
    expect(mock.zahteviZa('public/nalog/racunar/zahtev', 'POST')).toHaveLength(1);
  });

  test('/test sa KOD sesijom na računaru: „Prijavi ovaj računar za test“ odjavljuje pregledač i daje QR', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    await page.goto('test');
    await expect(page.locator('[data-prijavljen]')).toContainText('Ana Primerović');
    await expect(page.locator('[data-nastavi]')).toHaveCount(0);
    await expect(page.locator('[data-nazad-na-nalog]')).toBeVisible();
    await page.locator('[data-prijavi-racunar]').click();
    await expect(page.locator('canvas[data-qr]')).toBeVisible();
    await expect(page.locator('[data-broj]')).toHaveText(MockOnlineTestovi.BROJ_RACUNARA);
    expect(mock.zahteviZa('public/nalog/odjava', 'POST')).toHaveLength(1);
    expect(mock.studentPrijavljen).toBe(false);
  });

  /*
   * Telefon na `/test` (T21, spec 5.4): uputstvo umesto QR-a; samo javni `GET stanje`, nijedan `POST racunar/zahtev` (QR na telefonu
   * niko ne skenira, a troši ograničenje zahteva). „Ipak prikaži kod” je izlaz za pogrešno prepoznat uređaj.
   */
  test.describe('telefon (Pixel 7)', () => {
    test.use({ ...TELEFON });
    test.beforeEach(async ({ page, mock }) => {
      mock.prijavljen = false; // telefon studenta: bez sesije nastavnika (`stanje.nastavnik` false)
      await grubPokazivac(page);
    });

    test('bez sesije: uputstvo i „Prijavi se“ (samo GET stanje); „Ipak prikaži kod“ daje QR i broj', async ({ page, mock, javnaMreza }) => {
      await page.goto('test');
      await expect(page.locator('[data-telefon-uputstvo]')).toContainText('Ovo otvori na računaru u učionici.');
      await expect(page.locator('a[data-telefon-prijava]')).toHaveText('Prijavi se');
      await expect(page.locator('[data-skeniraj]')).toHaveCount(0);
      await expect(page.locator('canvas[data-qr]')).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      expect(javnaMreza.api).toEqual(['GET /api/public/nalog/stanje']);
      expect(mock.zahteviZa('public/nalog/racunar/zahtev', 'POST')).toHaveLength(0);

      await page.locator('[data-ipak-kod]').click();
      await expect(page.locator('canvas[data-qr]')).toBeVisible();
      await expect(page.locator('[data-broj]')).toHaveText(MockOnlineTestovi.BROJ_RACUNARA);
      expect(mock.zahteviZa('public/nalog/racunar/zahtev', 'POST')).toHaveLength(1);
    });

    test('bez sesije: „Prijavi se“ vodi na nalog?nazad=test, a posle prijave kodom nazad na /test sa skenerom', async ({ page, mock }) => {
      await page.goto('test');
      await page.locator('a[data-telefon-prijava]').click();
      await expect(page).toHaveURL(/\/nalog\?nazad=test$/);
      await page.getByLabel('Broj indeksa').fill('1');
      await page.getByRole('button', { name: 'Pošalji kod' }).click();
      await page.getByLabel('Kod iz mejla').fill('246810');
      await page.getByRole('button', { name: 'Prijavi se' }).click();
      await expect(page).toHaveURL(/\/test$/);
      await expect(page.locator('[data-skeniraj]')).toHaveText('Skeniraj QR sa računara');
      await expect(page.locator('a[data-telefon-prijava]')).toHaveCount(0);
      expect(mock.zahteviZa('public/nalog/racunar/zahtev', 'POST')).toHaveLength(0);
    });

    test('nastavnik prijavljen na telefonu (stari obeleživač /test): „Testovi” umesto „Prijavi se”, bez zahteva za QR', async ({ page, mock, javnaMreza }) => {
      mock.prijavljen = true;
      await page.goto('test');
      await expect(page.locator('[data-telefon-uputstvo]')).toBeVisible();
      const testovi = page.locator('a[data-nastavnik-testovi]');
      await expect(testovi).toHaveText('Testovi');
      await expect(testovi).toHaveAttribute('href', '/testovi');
      await expect(page.locator('a[data-telefon-prijava]')).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      expect(javnaMreza.api).toEqual(['GET /api/public/nalog/stanje']);
    });

    test('sa sesijom: „Skeniraj QR sa računara“, bez QR-a i bez POST racunar/zahtev', async ({ page, mock, javnaMreza }) => {
      mock.studentPrijavljen = true;
      await page.goto('test');
      await expect(page.locator('[data-telefon-uputstvo]')).toBeVisible();
      await expect(page.locator('[data-skeniraj]')).toHaveText('Skeniraj QR sa računara');
      await expect(page.locator('a[data-telefon-prijava]')).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      expect(javnaMreza.api).toEqual(['GET /api/public/nalog/stanje']);
      expect(mock.zahteviZa('public/nalog/racunar/zahtev', 'POST')).toHaveLength(0);
    });
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`axe (${rezim}): /test sa QR-om, bez serious/critical`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      await page.goto('test');
      await expect(page.locator('[data-broj]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }
});
