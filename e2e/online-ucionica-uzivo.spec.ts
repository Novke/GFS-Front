import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixture';
import { proveriKarticu, sacekajIzgled } from './kartica-provera';
import { NOVA_PODESAVANJA, studentiNajgoreKartice, tipoviKolokvijuma } from './mock-online-testovi';
import type { MockApi } from './mock-api';

/*
 * Učionica uživo (`/testovi/ucionica`): više online testova istog dana na jednom ekranu, mesta sa servera (paket A). Dva testa u toku
 * („Kolokvijum 1“ i „Kolokvijum 2“), Ana na oba: jedna kartica sa dva reda, smeštanje ide na ciljni primerak (`PUT …/mesto`) i server ga
 * prenosi na drugi test istog dana (spec 5.1 korak 7), „Potvrdi indeks (na 2 testa)“ šalje po jedan zahtev za svaki test. Dva uređaja
 * (dve stranice nad istim mokom) vide isto mesto, a istovremena izmena iste smene je 409 bez lokalne promene; „Proširi“ i axe u dan i
 * noć režimu; najgora kartica (spec 8.4) nad četiri testa. Prihvatanje kompaktne kartice (spec 8.4 „Prihvatanje“, 11.3): pun ekran u
 * 48 slučajeva (dva ekrana, tri mreže, dve strane table, n = 1-4 reda testa) i običan prikaz na telefonu i 1280 px (`kartica-provera.ts`).
 */

const MESTO = /^test\/\d+\/online\/primerci\/\d+\/mesto$/;
const IDENTITET = /^test\/\d+\/online\/primerci\/\d+\/identitet$/;

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
}

test.describe('online testovi: Učionica uživo', () => {
  test('dva testa, jedna kartica sa dva reda, mesto prenosi server, potvrda indeksa na oba', async ({ page, mock }) => {
    test.slow();
    const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    mock.online.usaoStudent(zadaci);
    mock.online.predaoStudent(teorija, { 1: '13', 2: 2 });

    await page.goto('testovi');
    await page.locator('[data-ucionica-uzivo]').click();
    await expect(page).toHaveURL(/testovi\/ucionica$/);
    await expect(page.locator('[data-traka-testa]')).toHaveCount(2);
    await expect(page.locator('[data-brojaci]')).toHaveCount(2);

    // Ana je ušla u oba testa i nema mesto: jedna stavka u „Nisu raspoređeni“; prazno mesto -> „ko je ovde?“ -> „Bez potvrde“
    await expect(page.locator('[data-nerasp]')).toHaveCount(1);
    await page.locator('[data-mesto="1-1"]').click();
    const koJeOvde = page.locator('[data-ko-je-ovde]');
    await expect(koJeOvde.locator('[data-kandidat]')).toHaveCount(1);
    await koJeOvde.locator('[data-kandidat="1"] [data-bez-potvrde]').click();
    const kartica = page.locator('[data-mesto="1-1"][data-student="1"]');
    await expect(kartica).toBeVisible();
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    // jedan PUT na ciljni primerak (oba čekaju potvrdu: manji id primerka), drugi test dobija isto mesto od servera
    const put = mock.zahteviZa(MESTO, 'PUT');
    expect(put).toHaveLength(1);
    expect(put[0].putanja.startsWith(`test/${zadaci}/`)).toBe(true);
    expect(put[0].telo).toEqual({ ucionicaId: 1, red: 1, kolona: 1, potvrdi: false });
    expect(mock.online.mestoStudenta(zadaci)).toMatchObject({ ucionicaId: 1, red: 1, kolona: 1 });
    expect(mock.online.mestoStudenta(teorija)).toMatchObject({ ucionicaId: 1, red: 1, kolona: 1 });
    await expect(kartica.locator('[data-red]')).toHaveCount(2);
    await expect(kartica.locator('[data-red]').nth(0)).toContainText('Kolokvijum 1');
    await expect(kartica.locator('[data-red]').nth(1)).toContainText('predao');

    // raširena kartica: jedna „Potvrdi indeks (na 2 testa)“ potvrđuje na oba testa, redom
    await kartica.locator('.kartica').click();
    const potvrdi = page.locator('[data-radnja="potvrdi"]');
    await expect(potvrdi).toHaveText('Potvrdi indeks (na 2 testa)');
    await potvrdi.click();
    await expect.poll(() => mock.zahteviZa(IDENTITET, 'POST').length).toBe(2);
    const putanje = mock.zahteviZa(IDENTITET, 'POST').map(z => z.putanja);
    expect(putanje.some(x => x.startsWith(`test/${zadaci}/`))).toBe(true);
    expect(putanje.some(x => x.startsWith(`test/${teorija}/`))).toBe(true);
    await expect(potvrdi).toHaveCount(0);
    await page.locator('[data-zatvori-karticu]').click();

    // mesto je na serveru i ostaje posle ponovnog učitavanja
    await page.reload();
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
  });

  test('dva uređaja: postavljanje u Učionici uživo vidi i konzola drugog testa; istovremena izmena je 409 bez lokalne promene', async ({ page, mock }) => {
    test.slow();
    const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    mock.online.usaoStudent(zadaci);
    mock.online.usaoStudent(teorija);

    // drugi uređaj: konzola testa „Kolokvijum 2“, prikaz Učionica; Ana je ušla bez mesta
    const druga = await page.context().newPage();
    // fikstura `greskeStranice` prati samo `page`
    const greskeDruge: string[] = [];
    druga.on('pageerror', e => greskeDruge.push(`${e.name}: ${e.message}`));
    await mock.instaliraj(druga);
    await druga.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
    await druga.goto(`testovi/${teorija}`);
    await druga.locator('[data-tab="uzivo"]').click();
    await expect(druga.locator('[data-mesto]')).toHaveCount(15);
    await expect(druga.locator('[data-nerasp="1"]')).toBeVisible();
    await expect(druga.locator('[data-mesto="2-3"][data-student]')).toHaveCount(0);

    // prvi uređaj: Učionica uživo, „ko je ovde?“ na klupi 2 · 3; tap na red smešta i potvrđuje indeks na ciljnom primerku
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-nerasp]')).toHaveCount(1);
    await page.locator('[data-mesto="2-3"]').click();
    await page.locator('[data-ko-je-ovde] [data-kandidat="1"] [data-izaberi]').click();
    await expect(page.locator('[data-mesto="2-3"][data-student="1"]')).toBeVisible();
    const put = mock.zahteviZa(MESTO, 'PUT');
    expect(put).toHaveLength(1);
    expect(put[0].putanja.startsWith(`test/${zadaci}/`)).toBe(true);
    expect(put[0].telo).toEqual({ ucionicaId: 1, red: 2, kolona: 3, potvrdi: true });

    // drugi uređaj ne šalje ništa: mesto stiže sa sledećom konzolom (3 s)
    await expect(druga.locator('[data-mesto="2-3"][data-student="1"]')).toBeVisible({ timeout: 10_000 });
    await expect(druga.locator('[data-nerasp]')).toHaveCount(0);
    expect(mock.online.mestoStudenta(teorija)).toMatchObject({ ucionicaId: 1, red: 2, kolona: 3, postavio: 'NASTAVNIK' });
    expect(mock.zahteviZa(MESTO, 'PUT')).toHaveLength(1);

    // oba uređaja menjaju istu smenu u isto vreme (spec 5.1 korak 3): Bojan je ušao („Gde sedi?“), drugi uređaj ga smešta na 1 · 1
    // dok smenu drži prvi, koji ga upravo smešta na 1 · 2 -> 409; front ne zadržava svoje stanje, a sledeća konzola donosi stanje servera
    mock.online.usaoNaTest(teorija, 2);
    await expect(druga.locator('[data-nerasp="2"][data-novo]')).toBeVisible({ timeout: 10_000 });
    await expect(druga.locator('[data-ponuda] [role="status"]')).toContainText('Gde sedi?');
    mock.online.sukobMesta = 1;
    await druga.locator('[data-cilj][data-mesto="1-1"]').click();
    await expect(druga.locator('.snackbar-greska')).toContainText('Mesto se upravo menja; pokušaj ponovo.');
    const put2 = mock.zahteviZa(MESTO, 'PUT');
    expect(put2).toHaveLength(2);
    expect(put2[1].putanja.startsWith(`test/${teorija}/`)).toBe(true);
    expect(put2[1].telo).toEqual({ ucionicaId: 1, red: 1, kolona: 1, potvrdi: false });
    expect(mock.online.mestoStudenta(teorija, 2)).toBeNull();
    // mreža ostaje kakvu je dala poslednja konzola: 1 · 1 prazno, Bojan nije raspoređen
    await expect(druga.locator('[data-mesto="1-1"][data-student]')).toHaveCount(0);
    await expect(druga.locator('[data-nerasp="2"]')).toBeVisible();
    mock.online.postaviMesto(teorija, 2, 1, 2);
    await expect(druga.locator('[data-mesto="1-2"][data-student="2"]')).toBeVisible({ timeout: 10_000 });
    await expect(druga.locator('[data-mesto="1-1"][data-student]')).toHaveCount(0);
    await expect(druga.locator('[data-nerasp]')).toHaveCount(0);
    await expect(druga.locator('[data-cilj]')).toHaveCount(0);
    expect(mock.zahteviZa(MESTO, 'PUT')).toHaveLength(2);
    expect(greskeDruge).toEqual([]);
    await druga.close();
  });

  test('preko celog ekrana: jedan zbir za sve testove, sva mesta stanu, Esc', async ({ page, mock }) => {
    test.slow();
    const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    mock.online.usaoStudent(zadaci);
    mock.online.usaoStudent(teorija);
    mock.online.postaviMesto(zadaci, 1, 1, 1);
    mock.online.postaviMesto(teorija, 1, 1, 1);
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();
    const zbir = page.locator('[data-zbir-ucionica]');
    await expect(zbir).toHaveCount(1);
    await expect(zbir).toContainText('Kolokvijum 1: ušlo 1');
    await expect(zbir).toContainText('Kolokvijum 2: ušlo 1');
    const vp = page.viewportSize()!;
    const okvir = await page.locator('[data-pun]').boundingBox();
    expect(okvir).toMatchObject({ x: 0, y: 0, width: vp.width, height: vp.height });
    for (const m of await page.locator('[data-mesto]').all()) {
      const b = (await m.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
    }
    await page.keyboard.press('Escape');
    await expect(traka).toBeHidden();
  });

  for (const tema of ['dan', 'noć'] as const) {
    test(`axe, ${tema}`, async ({ page, mock }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: tema === 'noć' ? 'dark' : 'light' });
      const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
      const teorija = mock.online.napravi('ULAZ', { tipTestaId: 2 }, NOVA_PODESAVANJA);
      mock.online.usaoStudent(zadaci);
      mock.online.usaoStudent(teorija);
      mock.online.napoljeStudent(zadaci, 30);
      mock.online.postaviMesto(zadaci, 1, 1, 1);
      mock.online.postaviMesto(teorija, 1, 1, 1);
      await page.goto('testovi/ucionica');
      // Ana je SADA van testa (napoljuOdMs iz konzole): crvena kartica
      await expect(page.locator('[data-mesto="1-1"][data-student="1"] .kartica.van')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      await page.locator('[data-prosiri]').click();
      await expect(page.locator('[data-traka]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }

  test('„Gde sedi?“: ko uđe između dva osvežavanja je „novo“, jedan klik na mesto ga postavlja na serveru', async ({ page, mock }) => {
    test.slow();
    const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-brojaci]')).toHaveCount(2);
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    mock.online.usaoStudent(zadaci);
    await expect(page.locator('[data-nerasp][data-novo]')).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('[data-ponuda] [role="status"]')).toContainText('Gde sedi?');
    await page.locator('[data-cilj][data-mesto="1-1"]').click();
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();
    await expect(page.locator('[data-cilj]')).toHaveCount(0);
    expect(mock.zahteviZa(MESTO, 'PUT').map(z => z.telo)).toEqual([{ ucionicaId: 1, red: 1, kolona: 1, potvrdi: false }]);
    expect(mock.online.mestoStudenta(zadaci)).toMatchObject({ ucionicaId: 1, red: 1, kolona: 1 });
    // „Rotiraj“ je glatka (FLIP) i ovde
    await page.locator('[data-rotiraj]').click();
    await expect.poll(() => page.evaluate(() => document.getAnimations().length), { timeout: 1_000, intervals: [20] }).toBeGreaterThan(0);
  });

  test('najgora kartica: četiri testa istog dana, „+2“ na istom mestu, izlasci sa svim krajevima iz …/detalji', async ({ page, mock }) => {
    test.slow();
    const n = mock.online.najgoraKartica({ ...tipoviKolokvijuma(mock.podaci), ...studentiNajgoreKartice(mock.podaci) });
    // završeni testovi (Zadaci 10:10 i 11:40) se prate samo kad ih nastavnik uključi
    await page.addInitScript(ids => localStorage.setItem('gfs.ucionica-uzivo.testovi.v1', JSON.stringify(Object.fromEntries(ids.map(id => [id, true])))),
      [n.teorija1010, n.teorija1140, n.zadaci1010, n.zadaci1140]);
    await page.goto('testovi/ucionica');
    const kartica = page.locator(`[data-mesto="${n.red}-${n.kolona}"][data-student="${n.aleksandra}"]`);
    await expect(kartica).toBeVisible();
    await expect(kartica.locator('.kartica')).toHaveClass(/\bvan\b/);
    await kartica.locator('.kartica').click();
    await expect(page.locator('[data-blok-testa]')).toHaveCount(4);
    await expect(page.locator('[data-jos]')).toHaveText('+2');
    for (const oznaka of ['Teorija 10:10', 'Teorija 11:40', 'Zadaci 10:10', 'Zadaci 11:40']) {
      await expect(page.locator('[data-izlasci]')).toContainText(oznaka);
    }
    // 12 izlazaka po testu; krajevi: vratio se, drugi uređaj, nije zabeležen, test je završen i jedan koji traje sada
    await expect(page.locator('[data-izlazak]')).toHaveCount(48);
    await expect(page.locator('[data-napolju-sada]')).toHaveCount(1);
    for (const kraj of ['prešao na drugi uređaj', 'kraj nije zabeležen', 'test je završen', '(sada)']) {
      await expect(page.locator('[data-izlazak]').filter({ hasText: kraj }).first()).toBeVisible();
    }
    expect(mock.zahteviZa(/^test\/\d+\/online\/primerci\/\d+\/detalji$/, 'GET').length).toBeGreaterThanOrEqual(4);
  });
});

/*
 * Prihvatanje kompaktne kartice (spec 8.4, 11.3) na najgoroj kartici: „Radovanović-Stojković Aleksandra“, „+2“ (Ana Kiš i Bora Babić na
 * istom mestu), indeks čeka potvrdu, na prvih n od četiri testa istog dana („Teorija 10:10“ radi i sada je van testa, „Teorija 11:40“
 * predao sa poenima, „Zadaci 10:10“ isteklo, „Zadaci 11:40“ zatvoren; svaki 12 izlazaka i „prepisivao“). Prate se sva četiri testa
 * (završeni samo kad ih nastavnik uključi), pa je „+2“ na kartici za svako n, a n bira na koliko testova Aleksandra ima primerak.
 * Tačne vrednosti osnove, koraka i nivoa proverava Vitest nad `izgledKartice`; ovde se gleda samo da ništa nije odsečeno.
 */
const EKRANI = [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }] as const;
const MREZE = [[5, 3], [8, 4], [10, 10]] as const;
const TABLE = ['levo', 'dole'] as const;
const REDOVA = [1, 2, 3, 4] as const;
/**
 * Kombinacije (ekran širina, mreža, tabla) čija je ćelija visoka bar 150 px, pa kartica ima dugme „Potvrdi indeks“ za svako n (spec 8.4:
 * redovi 1, 2, 3, 7 i 9 tabele). Ostale ćelije su niže od 120 px, pa dugmeta nema; razlika od makete od nekoliko piksela to ne menja.
 */
const SA_DUGMETOM = new Set(['1920 5×3 levo', '1920 5×3 dole', '1920 8×4 levo', '1280 5×3 levo', '1280 8×4 levo']);

/** Najgora kartica na `n` testova u glavnoj učionici `redovi × kolone`, sva četiri testa praćena, tabla `tabla`; vraća ćeliju kartice. */
async function najgoraKartica(page: Page, mock: MockApi, n: 1 | 2 | 3 | 4, redovi = 5, kolone = 3, tabla: (typeof TABLE)[number] = 'levo') {
  Object.assign(mock.online.ucionice[0], { redovi, kolone });
  const k = mock.online.najgoraKartica({ ...tipoviKolokvijuma(mock.podaci), ...studentiNajgoreKartice(mock.podaci), n });
  await page.addInitScript(([ids, strana]) => {
    localStorage.setItem('gfs.ucionica-uzivo.testovi.v1', JSON.stringify(Object.fromEntries(ids.map(id => [id, true]))));
    localStorage.setItem('gfs.ucionica.tabla.v1', JSON.stringify({ 1: strana }));
  }, [[k.teorija1010, k.teorija1140, k.zadaci1010, k.zadaci1140], tabla] as const);
  await page.goto('testovi/ucionica');
  const mesto = page.locator(`[data-mesto="${k.red}-${k.kolona}"][data-student="${k.aleksandra}"]`);
  await expect(mesto).toBeVisible();
  await expect(page.locator('[data-traka-testa]')).toHaveCount(4);
  await expect(mesto.locator('.kartica')).toContainText('+2');
  return mesto;
}

test.describe('online testovi: Učionica uživo, prihvatanje kompaktne kartice', () => {
  for (const ekran of EKRANI) {
    for (const [redovi, kolone] of MREZE) {
      for (const tabla of TABLE) {
        for (const n of REDOVA) {
          test(`pun ekran ${ekran.width} × ${ekran.height}, ${redovi} × ${kolone}, tabla ${tabla}, n = ${n}: ništa odsečeno, traka u jednom redu`, async ({ page, mock }) => {
            test.slow();
            await page.setViewportSize(ekran);
            const mesto = await najgoraKartica(page, mock, n, redovi, kolone, tabla);
            await page.locator('[data-prosiri]').click();
            const traka = page.locator('[data-traka]');
            await expect(traka).toBeVisible();
            await expect(page.locator('[data-mesto]')).toHaveCount(redovi * kolone);
            // strana table iz `gfs.ucionica.tabla.v1` je zaista primenjena (inače bi „dole“ ponovio „levo“)
            await expect(page.locator('.okvir:has(> .mreza-okvir)')).toHaveClass(new RegExp(`\\bo-${tabla}\\b`));
            await sacekajIzgled(page, mesto);
            const ishod = await proveriKarticu(mesto, n);
            expect(ishod.problemi, `${ishod.klase}, ćelija ${ishod.visina} × ${ishod.sirina}`).toEqual([]);
            // bez dugmeta bi provere `dugme-van-celije`, `dugme-preko` i `dugme<10` bile prazne
            expect(ishod.dugme, `dugme „Potvrdi indeks“, ${ishod.klase}, ćelija ${ishod.visina} × ${ishod.sirina}`)
              .toBe(SA_DUGMETOM.has(`${ekran.width} ${redovi}×${kolone} ${tabla}`));
            expect((await traka.boundingBox())!.height).toBeLessThanOrEqual(40);
          });
        }
      }
    }
  }

  for (const ekran of [{ width: 360, height: 740 }, { width: 1280, height: 720 }] as const) {
    for (const n of REDOVA) {
      test(`običan prikaz ${ekran.width} × ${ekran.height}, n = ${n}: mesto 6.5rem + 1.9rem × n, ništa odsečeno, ime ≥ 14 px`, async ({ page, mock }) => {
        test.slow();
        await page.setViewportSize(ekran);
        const mesto = await najgoraKartica(page, mock, n);
        await sacekajIzgled(page, mesto);
        const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
        expect((await mesto.boundingBox())!.height).toBeCloseTo((6.5 + 1.9 * n) * rem, 0);
        const ishod = await proveriKarticu(mesto, n);
        expect(ishod.problemi, `${ishod.klase}, ćelija ${ishod.visina} × ${ishod.sirina}`).toEqual([]);
        expect(ishod.ime).toBeGreaterThanOrEqual(14);
        // „Potvrdi indeks“ na kartici postoji samo u punom ekranu (spec 8.4)
        expect(ishod.dugme).toBe(false);
      });
    }
  }
});
