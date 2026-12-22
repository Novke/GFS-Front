import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { toBuffer } from 'qrcode';

import { expect, test } from './javna-mreza';
import type { MockApi } from './mock-api';
import { MockOnlineTestovi, NOVA_PODESAVANJA } from './mock-online-testovi';

/*
 * Online test, strana studenta (plan online testova 5 i 6, spec 11-14): kartica na Početnoj, ulaz sa kodom, čekaonica,
 * zadaci sa automatskim čuvanjem (`rev`), predaja, „Nastavi ovde“, rezultat posle objave, i prijava računara (`/r`, QR i
 * broj, odobrenje sa telefona). Sve su javne rute: smeju samo `api/public/nalog/*` (i `api/public/mediji/*` za slike
 * zadataka, koje idu kao `<img>`), bez 401 osim dozvoljenih, i nijedan odgovor studentu ne nosi ključ ni rešenje.
 */

const API = new RegExp(
  '^(GET|POST) /api/public/nalog/(stanje|kod|prijava|ja|odjava|cas|casovi|ispiti|ispiti/ulaz|obavestenja|push|ankete|predmeti|predmeti/\\d+/testovi'
  + '|testovi|testovi/\\d+|testovi/\\d+/(ulaz|predaj|dogadjaj|rezultat)|racunar/zahtev|racunar/[\\w-]+|racunar/[\\w-]+/odobri|poseta)$'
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
    await page.goto('student/pocetna');
    const kartica = page.locator('[data-test-kartica]');
    await expect(kartica).toContainText('Kolokvijum 1');
    await kartica.locator('[data-test-udji]').click();
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`));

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
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/, { timeout: 5_000 });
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
    await page.goto(`student/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    // druga kartica je u međuvremenu sačuvala svoje (rev 4): ovaj PUT sa rev 0 dobija 409
    mock.online.izmenaSaStrane(id, 1, 4, { a: '99' });
    await page.locator('input[data-polje="a"]').fill('13');
    await expect.poll(() => mock.online.unetoStudenta(id, 1), { timeout: 8_000 }).toEqual({ a: '13' });
    const putovi = mock.zahteviZa(/^public\/nalog\/testovi\/\d+\/zadaci\/\d+$/, 'PUT').map(z => (z.telo as { rev: number }).rev);
    expect(putovi).toEqual([0, 4]);
    await expect(page.locator('input[data-polje="a"]')).toHaveValue('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/);
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`dugmad testa (${rezim}): „Prethodni“, „Sledeći“ (plavo) i „Predaj test“ (crveno, skroz desno) u donjoj traci; na poslednjem „Sledeći“ onemogućen`, async ({ page, mock }) => {
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      mock.studentPrijavljen = true;
      const id = mock.online.napravi('U_TOKU');
      await page.goto(`student/test/${id}`);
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
    await page.goto(`student/test/${id}`);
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
    await page.goto(`student/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await expect(page.locator('[data-sat]')).toHaveText(/4[45]:\d\d/);
    // obe slike preuzete unapred (blob:), i ona drugog zadatka koji student još nije otvorio; vidljiva slika nikad ne ide kao
    // poseban mrežni <img> (svaka slika jednim zahtevom)
    await expect(page.locator('img[data-svg="zadatak"]')).toHaveAttribute('src', /^blob:/);
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource')
      .filter(e => e.name.includes('/api/public/mediji/svg-ot-')).map(e => new URL(e.name).pathname))
      .then(p => [...new Set(p)].sort()), { timeout: 20_000 }) // ostale slike stižu iz reda, prva posle 2-12 s
      .toEqual(['/api/public/mediji/svg-ot-1', '/api/public/mediji/svg-ot-2']);
    expect(await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(e => e.name.includes('/api/public/mediji/svg-ot-')).length), 'jedan zahtev po slici').toBe(2);

    // server (i mašina) ne rade: svaki API zahtev pada, uključujući slike
    const prekid = (r: Route) => r.abort('connectionrefused');
    await page.route('**/api/**', prekid);
    await page.locator('input[data-polje="a"]').fill('7');
    const obavestenje = page.locator('[data-bez-veze]');
    await expect(obavestenje).toBeVisible({ timeout: 5_000 });
    await expect(obavestenje).toContainText('Server ne odgovara. Radi dalje: odgovori ostaju na ovom');
    await expect(obavestenje).toContainText('šalju se sami čim se veza vrati. Ne zatvaraj i ne osvežavaj stranicu.');
    await expect(obavestenje).toContainText('Sat stoji; zastoj servera duži od minuta ti se ne računa u vreme.');
    await expect(page.locator('.veza')).toHaveAttribute('aria-live', 'polite');
    await expect(page.locator('[data-obavestenje]')).toHaveAttribute('aria-live', 'polite');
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
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/);
  });

  // ------------------------------------------------------------------------ prekid servera (dorada posle Chrome probe 16.12.)

  /** Svaki API zahtev ostaje bez odgovora (mašina hibernira: veza stoji, ne puca). */
  const visi = (r: Route) => new Promise<void>(() => { void r; });
  const SVG = (visina: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${visina}" viewBox="0 0 900 ${visina}">`
    + `<rect width="900" height="${visina}" fill="#dde"/></svg>`;
  const tekst = async (page: Page, sel: string) => ((await page.locator(sel).textContent()) ?? '').replace(/\s+/g, ' ').trim();

  /** Test u toku sa lažnim satom (pregledač), otvoren za prvi zadatak; `sirina` x `visina` prozora. */
  async function uTokuSaSatom(page: Page, mock: MockApi, sirina = 1283, visina = 643) {
    await page.setViewportSize({ width: sirina, height: visina });
    await page.clock.install();
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    await page.goto(`student/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await expect(page.locator('img[data-svg="zadatak"]')).toHaveAttribute('src', /^blob:/);
    return id as number;
  }

  test('prekid koji visi: sat stoji, nema „Šaljem…“, „čeka slanje“, traka; posle povratka pomeren rok, „Poslato“, „urađen“, „Sve je poslato.“', async ({ page, mock }) => {
    test.slow();
    const id = await uTokuSaSatom(page, mock);
    await expect(page.locator('[data-sat]')).toHaveText(/4[45]:\d\d/);
    await page.route('**/api/public/nalog/testovi/**', visi);
    await page.locator('input[data-polje="a"]').fill('7');
    await page.clock.runFor(1_000); // zadržavanje čuvanja: PUT ide i visi
    await page.clock.runFor(16_000); // 15 s bez odgovora = prekid
    const obavestenje = page.locator('header.vrh [data-bez-veze]');
    await expect(obavestenje).toBeVisible();
    await expect(page.locator('[data-sat-stoji]')).toBeVisible();
    const sat = await tekst(page, '[data-sat]');
    // dalje: ni „Šaljem…“ ni „Čuvam…“, sat ne mrdne
    for (let k = 0; k < 6; k++) {
      await page.clock.runFor(10_000);
      expect(await tekst(page, '[data-cuvanje]')).toBe('Sačuvano na ovom uređaju; šalje se kad se veza vrati.'); // sesija mok-studenta je telefon
      expect(await tekst(page, '[data-sat]')).toBe(sat);
      expect(await tekst(page, 'footer.dno .tiho')).toBe('Čeka slanje: 1 zadatak.');
    }
    await expect(page.locator('[data-stavka="1"] .sz')).toHaveText('čeka slanje');
    await expect(page.locator('[data-stavka="1"] .sz')).toHaveAttribute('data-popunjenost', 'ceka');
    await expect(page.locator('[data-sat]')).toHaveAttribute('aria-label', `Preostalo vreme ${sat}, sat stoji dok server ne odgovara`);
    await expect(page.getByText('Sve je poslato.')).toHaveCount(0);

    // server se vratio i pomerio rok za zastoj (+10 min)
    mock.online.pomeriRok(id, 10 * 60_000);
    await page.unroute('**/api/public/nalog/testovi/**', visi);
    for (let k = 0; k < 12 && await obavestenje.isVisible(); k++) {
      await page.clock.runFor(2_500);
      await page.waitForTimeout(150);
    }
    await expect(obavestenje).toBeHidden();
    await expect.poll(() => mock.online.unetoStudenta(id, 1)).toEqual({ a: '7' });
    await expect(page.locator('[data-sat-stoji]')).toHaveCount(0);
    await expect(page.locator('[data-sat]')).toHaveText(/5[3-5]:\d\d/);
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato \d\d:\d\d:\d\d/);
    await expect(page.locator('[data-stavka="1"] .sz')).toHaveText('urađen');
    await expect(page.locator('footer.dno .tiho')).toHaveText('Sve je poslato.');
  });

  test('prekid bez unosa: traka kaže „Ništa ne čeka slanje.“, a „Sve je poslato.“ nije nigde na strani', async ({ page, mock }) => {
    test.slow();
    await uTokuSaSatom(page, mock);
    await page.route('**/api/public/nalog/testovi/**', r => r.abort('connectionrefused'));
    await expect(page.getByText('Sve je poslato.')).toHaveCount(1);
    const obavestenje = page.locator('[data-bez-veze]');
    for (let k = 0; k < 20 && !(await obavestenje.isVisible()); k++) {
      await page.clock.runFor(5_000); // stanje se čita na ~30 s
      await page.waitForTimeout(100);
    }
    await expect(obavestenje).toBeVisible();
    await expect(page.locator('footer.dno .tiho')).toHaveText('Ništa ne čeka slanje.');
    await expect(page.getByText('Sve je poslato.')).toHaveCount(0);
    await expect(page.locator('[data-sat-stoji]')).toBeVisible();
  });

  test('raspored: obaveštenje u zaglavlju ne pomera zadatak (1283x643, slika u dva reda), a na telefonu polje u fokusu ostaje iznad trake', async ({ page, mock }) => {
    test.slow();
    await page.route('**/api/public/mediji/svg-ot-1', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG(120) }));
    await uTokuSaSatom(page, mock);
    const mere = () => page.evaluate(() => {
      const gore = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
      return { rad: gore('.rad').top, vrh: gore('header.vrh').height, polje: gore('input[data-polje="a"]').bottom, traka: gore('footer.dno').top };
    });
    const pre = await mere();
    await page.route('**/api/public/nalog/testovi/**', r => r.abort('connectionrefused'));
    await page.locator('input[data-polje="a"]').fill('7');
    await expect(page.locator('[data-bez-veze]')).toBeVisible({ timeout: 15_000 });
    const posle = await mere();
    expect(Math.abs(posle.rad - pre.rad), '.rad ima isto y sa obaveštenjem i bez njega').toBeLessThanOrEqual(1);
    expect(Math.abs(posle.vrh - pre.vrh), 'zaglavlje ne raste').toBeLessThanOrEqual(1);
    if (pre.polje <= pre.traka) expect(posle.polje).toBeLessThanOrEqual(posle.traka);

    // telefon: polje u fokusu, pa obaveštenje: polje je i dalje iznad donje trake
    await page.unroute('**/api/public/nalog/testovi/**');
    await page.reload();
    await page.setViewportSize({ width: 360, height: 740 });
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await page.route('**/api/public/nalog/testovi/**', r => r.abort('connectionrefused'));
    const polje = page.locator('input[data-polje="a"]');
    await polje.fill('7');
    await polje.focus();
    await expect(page.locator('[data-bez-veze]')).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => { const m = await mere(); return m.polje <= m.traka; }).toBe(true);
    expect(await polje.evaluate(el => el === document.activeElement)).toBe(true);
  });

  for (const [sirina, visina] of [[820, 1180], [900, 400], [1000, 700]] as const) {
    test(`raspored ${sirina}x${visina}: naslov se ne lomi, zaglavlje raste najviše za obaveštenje i razmak, polje u fokusu iznad trake`, async ({ page, mock }) => {
      test.slow();
      await uTokuSaSatom(page, mock, sirina, visina);
      const mere = () => page.evaluate(() => {
        const gore = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const ob = document.querySelector('[data-bez-veze]');
        return {
          vrh: gore('header.vrh').height, naslov: gore('.naslov').width, polje: gore('input[data-polje="a"]').bottom,
          traka: gore('footer.dno').top, obavestenje: ob ? ob.getBoundingClientRect().height : 0,
        };
      });
      const pre = await mere();
      await page.route('**/api/public/nalog/testovi/**', r => r.abort('connectionrefused'));
      const polje = page.locator('input[data-polje="a"]');
      await polje.fill('7');
      await polje.focus();
      await expect(page.locator('[data-bez-veze]')).toBeVisible({ timeout: 15_000 });
      await expect.poll(async () => { const m = await mere(); return m.polje <= m.traka; }).toBe(true);
      const posle = await mere();
      expect(posle.naslov, 'naslov ostaje čitljiv').toBeGreaterThanOrEqual(300);
      expect(posle.vrh - pre.vrh, 'zaglavlje raste najviše za obaveštenje').toBeLessThanOrEqual(posle.obavestenje + 16 + 2);
      expect(await polje.evaluate(el => el === document.activeElement)).toBe(true);
    });
  }

  for (const [sirina, visina, saObavestenjem] of [
    [412, 915, false], [900, 700, false], [1283, 643, false], [900, 700, true], [820, 1180, true], [412, 915, true],
  ] as const) {
    test(`zaglavlje ${sirina}x${visina} ${saObavestenjem ? 'sa obaveštenjem' : 'bez prekida'}: sat je desno od naslova u istom redu${saObavestenjem ? ', obaveštenje ispod' : ''}`, async ({ page, mock }) => {
      test.slow();
      await uTokuSaSatom(page, mock, sirina, visina);
      if (saObavestenjem) {
        await page.route('**/api/public/nalog/testovi/**', r => r.abort('connectionrefused'));
        await page.locator('input[data-polje="a"]').fill('7');
        await expect(page.locator('[data-bez-veze]')).toBeVisible({ timeout: 15_000 });
      }
      const m = await page.evaluate(() => {
        const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const ob = document.querySelector('[data-bez-veze]');
        return { naslov: r('.naslov'), sat: r('.satblok'), ob: ob ? ob.getBoundingClientRect() : null };
      });
      expect(Math.abs(m.sat.top - m.naslov.top), 'sat je u istom redu sa naslovom').toBeLessThanOrEqual(4);
      expect(m.sat.left, 'sat je desno od naslova').toBeGreaterThanOrEqual(m.naslov.right - 1);
      if (saObavestenjem && sirina < 1084) expect(m.ob!.top, 'obaveštenje je ispod naslova i sata').toBeGreaterThanOrEqual(m.naslov.bottom - 1);
    });
  }

  for (const [sirina, visina] of [[1283, 643], [360, 740]] as const) {
    test(`red o slanju (${sirina} px): vidi se bez skrolovanja dok student radi u polju, i kad je polje tik iznad trake`, async ({ page, mock }) => {
      test.slow();
      await page.route('**/api/public/mediji/svg-ot-1', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG(120) }));
      await uTokuSaSatom(page, mock, sirina, visina);
      // prozor tačno toliki da je polje celo iznad trake, a red ispod njega iza nje (proba u Chrome-u, 1283x643)
      const doVisine = await page.evaluate(() => Math.ceil(document.querySelector('input[data-polje="a"]')!.getBoundingClientRect().bottom
        + 14 + document.querySelector('footer.dno')!.getBoundingClientRect().height));
      await page.setViewportSize({ width: sirina, height: doVisine });
      const mere = () => page.evaluate(() => {
        const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        const red = r('[data-cuvanje]');
        const uTacki = document.elementFromPoint(red.left + 20, red.top + red.height / 2);
        return {
          vidiSe: !!uTacki?.closest('[data-cuvanje]'), red: { gore: red.top, dole: red.bottom }, traka: r('footer.dno').top,
          polje: r('input[data-polje="a"]').bottom, poruka: r('.poruka-polja').bottom,
        };
      });
      const sveSeVidi = async () => {
        await expect.poll(async () => (await mere()).vidiSe, { message: 'red nije iza trake' }).toBe(true);
        const m = await mere();
        expect(m.red.dole, 'red je ceo iznad trake').toBeLessThanOrEqual(m.traka + 1);
        expect(m.polje, 'red ne pokriva polje').toBeLessThanOrEqual(m.red.gore + 1);
        expect(m.poruka, 'red ne pokriva „Unesi broj.“').toBeLessThanOrEqual(m.red.gore + 1);
      };
      const polje = page.locator('input[data-polje="a"]');
      await polje.focus();
      await polje.fill('abc');
      await expect(page.locator('.poruka-polja')).toHaveText('Unesi broj.');
      await sveSeVidi();
      await polje.fill('7');
      await page.clock.runFor(1_500);
      await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato \d\d:\d\d:\d\d/);
      await sveSeVidi();

      await page.route('**/api/public/nalog/testovi/**', r => r.abort('connectionrefused'));
      await polje.fill('8');
      await page.clock.runFor(1_500);
      await expect(page.locator('[data-bez-veze]')).toBeVisible();
      await expect(page.locator('[data-cuvanje]')).toContainText('šalje se kad se veza vrati');
      await sveSeVidi();
    });
  }

  test('bez skoka: posle skrola do dna četiri prelaza između zadataka različite visine ne pomeraju spisak ni scrollY', async ({ page, mock }) => {
    test.slow();
    await page.route('**/api/public/mediji/svg-ot-1', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG(520) }));
    await page.route('**/api/public/mediji/svg-ot-2', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: SVG(470) }));
    await uTokuSaSatom(page, mock);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const mera = () => page.evaluate(() => ({
      y: Math.round(document.querySelector('[data-stavka="1"]')!.getBoundingClientRect().top), skrol: Math.round(window.scrollY),
    }));
    const pocetak = await mera();
    expect(pocetak.skrol, 'strana je skrolovana').toBeGreaterThan(0);
    for (let k = 0; k < 4; k++) {
      await page.locator(k % 2 === 0 ? '[data-sledeci]' : '[data-prethodni]').click();
      await page.waitForTimeout(300);
      const m = await mera();
      expect(Math.abs(m.y - pocetak.y), `spisak posle prelaza ${k + 1}`).toBeLessThanOrEqual(1);
      expect(Math.abs(m.skrol - pocetak.skrol), `scrollY posle prelaza ${k + 1}`).toBeLessThanOrEqual(1);
    }
  });

  test('dijalog „Predati test?“ je svetao i kad je sistem u tamnom režimu, bez ozbiljnih kršenja', async ({ page, mock }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    await page.goto(`student/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-mode'))).toBe('noc');
    await page.locator('[data-predaj]').click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page.locator('.cdk-overlay-pane')).toHaveClass(/rezim-dan/);
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length)).toBe(0);
    const pozadina = await page.locator('.mat-mdc-dialog-surface').evaluate(el => getComputedStyle(el).backgroundColor);
    const [r, g, b] = pozadina.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    expect((r + g + b) / 3, `pozadina dijaloga ${pozadina}`).toBeGreaterThan(200);
    const axe = await new AxeBuilder({ page }).include('.cdk-overlay-pane').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(axe.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id)).toEqual([]);
  });

  for (const [rezim, sirina, visina] of [['light', 1283, 643], ['dark', 1283, 643], ['light', 360, 740], ['dark', 360, 740]] as const) {
    test(`prekid: bez ozbiljnih kršenja sa vidljivim obaveštenjem (${rezim}, ${sirina} px)`, async ({ page, mock }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: rezim });
      await uTokuSaSatom(page, mock, sirina, visina);
      await page.route('**/api/public/nalog/testovi/**', r => r.abort('connectionrefused'));
      await page.locator('input[data-polje="a"]').fill('7');
      for (let k = 0; k < 30 && !(await page.locator('[data-bez-veze]').isVisible()); k++) {
        await page.clock.runFor(2_000);
        await page.waitForTimeout(100);
      }
      await expect(page.locator('[data-bez-veze]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }

  test('test otvoren na drugom uređaju: „Nastavi ovde“ preuzima', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('U_TOKU');
    mock.online.drugiUredjaj = true;
    await page.goto(`student/test/${id}`);
    await page.locator('[data-udji]').click();
    await expect(page.locator('[data-drugi-uredjaj]')).toContainText('Test je otvoren na drugom uređaju.');
    await page.locator('[data-nastavi-ovde]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    const ulazi = mock.zahteviZa(`public/nalog/testovi/${id}/ulaz`, 'POST').map(z => (z.telo as { preuzmi: boolean }).preuzmi);
    expect(ulazi).toEqual([false, true]);
  });

  test('dva testa na računaru: na telefonu jedna kartica „Testovi na računaru“ sa oba naziva i jednim „Skeniraj QR sa računara“', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const zadaci = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
    const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    mock.online.usaoNaDrugomUredjaju(teorija);
    await page.goto('student/pocetna');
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

  test('rezultat posle objave sa tačnim odgovorima: tab Testovi na predmetu -> rezultat', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('ZAVRSEN', { objavljeno: '2026-11-27T10:00:00', objavaTacni: true });
    mock.online.predaoStudent(id, { 1: '13', 2: 1 });
    await page.goto('student/pug/testovi');
    const red = page.locator(`a[data-test="${id}"]`);
    await expect(red).toContainText('3 od 5');
    await red.click();
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}/rezultat$`));
    await expect(page.locator('[data-ukupno]')).toContainText('3 od 5');
    await expect(page.locator('[data-zadatak]')).toHaveCount(2);
    await expect(page.locator('[data-tacno]').first()).toContainText('13');
  });

  test('dorada 4.12.: kartica testa „samo na računaru“ na telefonu nema ulaz, nego uputstvo za /r', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const id = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
    await page.goto('student/pocetna');
    const kartica = page.locator(`[data-test-kartica][data-test-id="${id}"]`);
    await expect(kartica).toContainText('Kolokvijum 1');
    await expect(kartica.locator('[data-test-racunar]')).toContainText('Radi se na računaru: otvori');
    await expect(kartica.locator('[data-test-racunar]')).toContainText('/r i skeniraj kod');
    await expect(kartica.locator('[data-test-udji]')).toHaveCount(0);
    // i direktan link sa telefona server odbija (403), strana kaže zašto
    await page.goto(`student/test/${id}`);
    await expect(page.locator('[data-greska]')).toContainText('Test se radi na računaru u učionici.');
  });

  test('kartica „samo na računaru“: „Skeniraj QR sa računara“ odbija QR čekiranja, a QR sa /r vodi na potvrdu u aplikaciji', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.online.zahtev = { stanje: 'CEKA', broj: MockOnlineTestovi.BROJ_RACUNARA };
    const id = mock.online.napravi('ULAZ', {}, NOVA_PODESAVANJA);
    await page.goto('student/pocetna');
    const skener = page.locator(`[data-test-kartica][data-test-id="${id}"] [data-test-skener]`);
    await expect(skener.locator('[data-skeniraj]')).toHaveText('Skeniraj QR sa računara');
    const osnova = await page.evaluate(() => document.baseURI);
    const qr = async (putanja: string) => ({
      name: 'qr.png', mimeType: 'image/png', buffer: await toBuffer(new URL(putanja, osnova).href, { width: 400, margin: 4 }),
    });
    // isti put kao snimak kamere („Slikaj ekran“): slika se čita u browseru (BarcodeDetector ili jsqr)
    await skener.locator('[data-fajl]').setInputFiles(await qr('student/cas/17.abc'));
    await expect(skener.locator('[data-poruka-skenera]')).toHaveText('Ovo nije QR sa računara.');
    await expect(page).toHaveURL(/\/student\/pocetna$/);
    await skener.locator('[data-fajl]').setInputFiles(await qr(`student/racunar/${MockOnlineTestovi.TOKEN_RACUNARA}`));
    await expect(page).toHaveURL(new RegExp(`/student/racunar/${MockOnlineTestovi.TOKEN_RACUNARA}$`));
    await expect(page.locator('main')).toContainText(`Prijavi računar ${MockOnlineTestovi.BROJ_RACUNARA} kao`);
  });

  test('dorada 4.12.: na računaru „Predato“ čeka potvrdu indeksa, pa privremeni zbir; ✓ / ✗ tek kad se smena zatvori', async ({ page, mock }) => {
    test.slow();
    const tela = telaTestova(page);
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.goto(`student/test/${id}`);
    // računar ulazi sam (9.12.2026), bez dugmeta „Uđi“
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    // ime i indeks krupno u zaglavlju tokom testa
    await expect(page.locator('[data-ko]')).toContainText('GD1');
    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/, { timeout: 5_000 });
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
    await page.goto('student/pug/testovi');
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
    await page.goto(`student/test/${prvi}`);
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
    await expect(page).toHaveURL(new RegExp(`/student/test/${drugi}$`), { timeout: 12_000 });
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
    await page.goto(`student/test/${drugi}`);
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/, { timeout: 5_000 });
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
    await page.goto(`student/test/${id}`);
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
      await page.goto(`student/test/${id}`);
      await page.locator('[data-udji]').click();
      await expect(page.locator('app-test-zadatak')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      const drugi = mock.online.napravi('ZAVRSEN', { objavljeno: '2026-11-27T10:00:00', objavaTacni: true });
      mock.online.predaoStudent(drugi, { 1: '12', 2: 2 });
      await page.goto(`student/test/${drugi}/rezultat`);
      await expect(page.locator('[data-zadatak]')).toHaveCount(2);
      await bezOzbiljnihKrsenja(page);
    });
  }
});

test.describe('prijava računara (/r)', () => {
  test.use({
    dozvoljeniApi: API,
    dozvoljeni401: /^\/api\/public\/nalog\/(ja|cas|obavestenja|testovi|racunar\/[\w-]+)$/,
  });

  test('QR i broj; posle odobrenja sa telefona računar je prijavljen (RACUNAR): pravo na test, bez Početne, tabova i instalacije', async ({ page, mock, javnaMreza }) => {
    await page.goto('r');
    await expect(page.locator('[data-broj]')).toHaveText(MockOnlineTestovi.BROJ_RACUNARA);
    await expect(page.locator('canvas[data-qr]')).toBeVisible();
    mock.online.odobriZahtev();
    await expect(page).toHaveURL(/\/student\/test$/, { timeout: 8_000 });
    await expect(page.locator('[data-nema-testa]')).toHaveText('Nemaš otvoren test. Sačekaj da nastavnik otvori ulaz.');
    await expect(page.locator('[data-prijavljen]')).toContainText('Prijavljen:');
    await expect(page.locator('[data-racunar-odjavi]')).toBeVisible();
    await expect(page.locator('[data-tab]')).toHaveCount(0);
    await expect(page.locator('app-instalacija-kartica')).toHaveCount(0);
    expect(javnaMreza.api).toContain('POST /api/public/nalog/racunar/zahtev');
  });

  test('„Imam kod“ na računaru: prijava kodom sa racunar: true', async ({ page, mock }) => {
    await page.goto('r');
    await expect(page.locator('[data-broj]')).toBeVisible();
    await page.locator('[data-imam-kod]').click();
    await page.getByLabel('Broj indeksa').fill('1');
    await page.getByRole('button', { name: 'Pošalji kod' }).click();
    await page.getByLabel('Kod iz mejla').fill('246810');
    await page.getByRole('button', { name: 'Prijavi se' }).click();
    await expect(page).toHaveURL(/\/student\/test$/);
    const prijava = mock.zahteviZa('public/nalog/prijava', 'POST').at(-1)!;
    expect((prijava.telo as { racunar?: boolean }).racunar).toBe(true);
    await expect(page.locator('[data-nema-testa]')).toBeVisible();
    await expect(page.locator('[data-tab]')).toHaveCount(0);
  });

  test('telefon: neprijavljen ide na prijavu sa povratkom; prijavljen potvrđuje računar', async ({ page, mock }) => {
    const token = MockOnlineTestovi.TOKEN_RACUNARA;
    mock.online.zahtev = { stanje: 'CEKA', broj: MockOnlineTestovi.BROJ_RACUNARA };
    await page.goto(`student/racunar/${token}`);
    await expect(page).toHaveURL(new RegExp(`/student\\?nazad=student%2Fracunar%2F${token}$|/student\\?nazad=student/racunar/${token}$`));
    mock.studentPrijavljen = true;
    await page.goto(`student/racunar/${token}`);
    await expect(page.locator('main')).toContainText(`Prijavi računar ${MockOnlineTestovi.BROJ_RACUNARA} kao`);
    await expect(page.locator('[data-upozorenje-indeks]')).toHaveText(
      'Potvrdi samo ako sediš za tim računarom. Nastavnik na kraju proverava indeks.');
    await page.locator('[data-potvrdi]').click();
    await expect(page.locator('[data-odobreno]')).toBeVisible();
    expect(mock.online.zahtev?.stanje).toBe('ODOBREN');
  });

  const bezPotvrde = { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false };
  const stavka = (page: Page, id: number) => page.locator(`[data-izbor="${id}"]`);
  const predaj = async (page: Page) => {
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
  };

  test('dva otvorena testa: izbor bez kucanja adrese; kad nastavnik pokrene drugi, „Počni“ tastaturom, posle predaje sam u prvi', async ({ page, mock }) => {
    test.slow();
    const prvi = mock.online.napravi('ULAZ', {}, bezPotvrde);
    const drugi = mock.online.napravi('ULAZ', { tipTestaId: 2 }, bezPotvrde);
    await page.goto('r');
    await expect(page.locator('[data-broj]')).toBeVisible();
    mock.online.odobriZahtev();
    await expect(page).toHaveURL(/\/student\/test$/, { timeout: 8_000 });
    for (const id of [prvi, drugi]) {
      await expect(stavka(page, id).locator('[data-stanje]')).toHaveText('Čeka početak');
      await expect(stavka(page, id)).toContainText('45 min');
    }
    await expect(page.locator('[data-pocni]')).toHaveCount(0);
    await expect(page.locator('[data-izbor-uputstvo]')).toHaveText('Sačekaj da nastavnik pokrene test.');

    mock.online.pokreniTest(drugi);
    await expect(stavka(page, drugi).locator('[data-stanje]')).toHaveText('Možeš da počneš', { timeout: 8_000 });
    await expect(page.locator('[data-izbor-uputstvo]')).toHaveText('Možeš da počneš: Kolokvijum 2.');
    // računar ni tada ne ulazi sam: nijedan sat ne teče
    expect(mock.zahtevi.filter(z => z.metod === 'POST' && z.putanja.endsWith('/ulaz'))).toHaveLength(0);
    await expect(page.locator('[data-pocni]')).toHaveCount(1);
    const pocni = page.getByRole('button', { name: 'Počni: Kolokvijum 2' });
    for (let k = 0; k < 6 && !(await pocni.evaluate(el => el === document.activeElement)); k++) await page.keyboard.press('Tab');
    await expect(pocni).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/student/test/${drugi}$`));
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    expect(mock.online.primerakStudenta(prvi)!.stanje).toBe('NIJE_USAO');
    expect(mock.zahteviZa('public/nalog/casovi', 'GET')).toHaveLength(0);
    await expect(page.locator('[data-tab]')).toHaveCount(0);

    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/, { timeout: 5_000 });
    await predaj(page);
    // jedan preostali: prelazi sam, u njegovu čekaonicu
    await expect(page).toHaveURL(new RegExp(`/student/test/${prvi}$`), { timeout: 12_000 });
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
    await expect(page.locator('[data-ostali-testovi]')).toHaveCount(0);
    await expect(page.locator('[data-sama-odjava]')).toHaveCount(0);
    mock.online.pokreniTest(prvi);
    await expect(page.locator('app-test-zadatak')).toBeVisible({ timeout: 12_000 });
  });

  test('student u čekaonici starog testa vidi pokrenut test, prelazi na njega, a čekaonica se oslobađa', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const stari = mock.online.napravi('ULAZ', {}, bezPotvrde);
    await page.goto('student/test');
    // jedan otvoren test: ulazi sam
    await expect(page).toHaveURL(new RegExp(`/student/test/${stari}$`));
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
    await expect(page.locator('[data-ostali-testovi]')).toHaveCount(0);

    const nov = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, bezPotvrde);
    await expect(page.locator('[data-ostali-testovi]')).toBeVisible({ timeout: 8_000 });
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
    await expect(stavka(page, stari)).toHaveCount(0);
    await stavka(page, nov).locator('[data-pocni]').click();
    await expect(page).toHaveURL(new RegExp(`/student/test/${nov}$`));
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    expect(mock.online.primerakStudenta(stari)!.stanje).toBe('NIJE_USAO');
    expect(mock.online.primerakStudenta(nov)!.stanje).toBe('RADI');

    // test koji teče ima prednost: i kad se stari u međuvremenu pokrene, izbor vodi pravo u njega
    mock.online.pokreniTest(stari);
    await page.goto('student/test');
    await expect(page).toHaveURL(new RegExp(`/student/test/${nov}$`));
    await expect(page.locator('app-test-zadatak')).toBeVisible();
  });

  test('tri testa: posle predaje na izbor (predat je označen), pa student bira; stari server bez „pokrenut“ nudi „Uđi“', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const [a, b, c] = [1, 2, 1].map(tipTestaId => mock.online.napravi('U_TOKU', { tipTestaId }, bezPotvrde));
    await page.goto('student/test');
    await expect(page.locator('[data-pocni]')).toHaveCount(3);
    await stavka(page, b).locator('[data-pocni]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    await predaj(page);
    await expect(page).toHaveURL(/\/student\/test$/, { timeout: 12_000 });
    await expect(stavka(page, b).locator('[data-stanje]')).toHaveText('Predat');
    await expect(page.locator('[data-pocni]')).toHaveText(['Počni', 'Počni']);
    mock.online.bezPokrenut = true;
    await expect(page.locator('[data-pocni]')).toHaveText(['Uđi', 'Uđi'], { timeout: 8_000 });
    await stavka(page, c).locator('[data-pocni]').click();
    await expect(page).toHaveURL(new RegExp(`/student/test/${c}$`));
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    expect(mock.online.primerakStudenta(a)!.stanje).toBe('NIJE_USAO');
  });

  for (const [rezim, sirina] of [['light', 1283], ['dark', 1283], ['light', 390], ['dark', 390]] as const) {
    test(`izbor testa i ostali testovi u čekaonici: bez ozbiljnih kršenja (${rezim}, ${sirina} px)`, async ({ page, mock }) => {
      await page.setViewportSize({ width: sirina, height: 800 });
      await page.emulateMedia({ colorScheme: rezim });
      mock.studentPrijavljen = true;
      mock.podaci.nalogStudenta.nacin = 'RACUNAR';
      const predat = mock.online.napravi('U_TOKU', {}, bezPotvrde);
      mock.online.predaoStudent(predat, {});
      const ceka = mock.online.napravi('ULAZ', {}, bezPotvrde);
      mock.online.napravi('U_TOKU', { tipTestaId: 2 }, bezPotvrde);
      await page.goto('student/test');
      await expect(page.locator('[data-izbor]')).toHaveCount(3);
      await expect(page.locator('[data-pocni]')).toHaveCount(1);
      await bezOzbiljnihKrsenja(page);
      mock.online.usaoStudent(ceka);
      await page.goto(`student/test/${ceka}`);
      await expect(page.locator('[data-cekaonica]')).toBeVisible();
      await expect(page.locator('[data-ostali-testovi] [data-pocni]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }

  test('na računaru nalog/predmeti i Početna vraćaju na test; server ionako odbija ostatak naloga (403)', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('U_TOKU', {}, { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false });
    // posle prijave na /r računar je na izboru testa (on pamti oznaku računara u pregledaču)
    await page.goto('student/test');
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`));
    for (const url of ['student/predmeti', 'student/pocetna', 'student/ja', 'student/pug', 'student/cas']) {
      await page.goto(url);
      await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`));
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
    await page.goto('student/predmeti');
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`));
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
    // server pre popravke za „Sledi“ bira najmanji id (zaboravljenu teoriju bez ulaza)
    mock.online.sledeciPoId = true;
    await page.goto('student/test');
    await stavka(page, zadaci).locator('[data-pocni]').click();
    await expect(page.locator('app-test-zadatak')).toBeVisible();
    // teoriju je otvorio sa drugog računara; „Sledi“ servera je pogrešan, ali spisak vodi na nju: 409, a strana nije prazna
    mock.online.usaoNaDrugomUredjaju(teorija);
    await page.locator('[data-predaj]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();
    await expect(page).toHaveURL(new RegExp(`/student/test/${teorija}$`), { timeout: 12_000 });
    await expect(page.locator('[data-drugi-uredjaj]')).toContainText('Test je otvoren na drugom uređaju.');
    await expect(page.locator('[data-nastavi-ovde]')).toHaveText('Nastavi na ovom računaru');
    await bezOzbiljnihKrsenja(page);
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
    await page.goto('student/test');
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`));
    await page.locator('input[data-polje="a"]').fill('13');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/, { timeout: 5_000 });
    // isti student se prijavi ponovo (drugi računar ili posle odjave): nov uređaj
    mock.online.novUredjaj();
    await page.goto('student/test');
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`));
    await expect(page.locator('[data-nastavi-ovde]')).toHaveText('Nastavi na ovom računaru');
    await expect(page.locator('[data-greska]')).toHaveCount(0);
    await page.locator('[data-nastavi-ovde]').click();
    await expect(page.locator('input[data-polje="a"]')).toHaveValue('13');
    expect(mock.online.primerakStudenta(id)!.promenaUredjaja).toBe(1);
    await page.locator('input[data-polje="a"]').fill('14');
    await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/, { timeout: 5_000 });
    expect(mock.online.unetoStudenta(id, 1)).toEqual({ a: '14' });
  });

  test.describe('sesija ugašena usred testa', () => {
    test.use({ dozvoljeni401: /^\/api\/public\/nalog\// });

    test('računar ide na QR, a posle nove prijave pravo u test koji teče; uneto je tu', async ({ page, mock }) => {
      mock.studentPrijavljen = true;
      mock.podaci.nalogStudenta.nacin = 'RACUNAR';
      const id = mock.online.napravi('U_TOKU', {}, bezPotvrde);
      mock.online.napravi('ULAZ', { tipTestaId: 2 }, bezPotvrde);
      await page.goto('student/test');
      await stavka(page, id).locator('[data-pocni]').click();
      await page.locator('input[data-polje="a"]').fill('13');
      await expect(page.locator('[data-cuvanje]')).toContainText(/Poslato/, { timeout: 5_000 });
      mock.studentPrijavljen = false;
      await page.locator('input[data-polje="a"]').fill('14');
      await expect(page).toHaveURL(/\/r$/, { timeout: 8_000 });
      await expect(page.locator('[data-broj]')).toBeVisible();
      mock.online.odobriZahtev();
      await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`), { timeout: 8_000 });
      // nova prijava je nov uređaj; ono što nije stiglo do servera šalje se posle preuzimanja
      await page.locator('[data-nastavi-ovde]').click();
      await expect(page.locator('input[data-polje="a"]')).toHaveValue('14');
      await expect.poll(() => mock.online.unetoStudenta(id, 1)).toEqual({ a: '14' });
    });
  });

  test('između testova, ulaz drugog još zatvoren: odjava traži potvrdu; posle nove prijave „Sledi“, pa sam ulaz', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const bezPotvrde = { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false };
    const prvi = mock.online.napravi('U_TOKU', {}, bezPotvrde);
    const drugi = mock.online.napravi('PRIPREMA', { tipTestaId: 2 }, bezPotvrde);
    await page.goto('student/test');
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
    await expect(page).toHaveURL(new RegExp(`/student/test/${prvi}$`));
    await page.locator('[data-odjavi]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Ipak se odjavi' }).click();
    await expect(page).toHaveURL(/\/r$/);
    // nova prijava (QR sa /r): izbor testa vodi na predat prvi test, koji čeka drugi
    await expect(page.locator('[data-broj]')).toBeVisible();
    mock.online.odobriZahtev();
    await expect(page).toHaveURL(new RegExp(`/student/test/${prvi}$`), { timeout: 8_000 });
    await expect(page.locator('[data-sledeci]')).toContainText('Sledi: Kolokvijum 2.');
    mock.online.otvoriUlaz(drugi);
    await expect(page).toHaveURL(new RegExp(`/student/test/${drugi}$`), { timeout: 12_000 });
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
  });

  test('bez otvorenog testa: „Nemaš otvoren test…“, pa sam ulazi kad nastavnik otvori ulaz', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('PRIPREMA', {}, { ...NOVA_PODESAVANJA, potvrdaIdentiteta: false });
    await page.goto('student/test');
    await expect(page.locator('[data-nema-testa]')).toHaveText('Nemaš otvoren test. Sačekaj da nastavnik otvori ulaz.');
    await bezOzbiljnihKrsenja(page);
    mock.online.otvoriUlaz(id);
    await expect(page).toHaveURL(new RegExp(`/student/test/${id}$`), { timeout: 12_000 });
    await expect(page.locator('[data-cekaonica]')).toBeVisible();
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`axe (${rezim}): /r sa QR-om, bez serious/critical`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      await page.goto('r');
      await expect(page.locator('[data-broj]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }
});
