import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { posleOtvaranjaDijaloga } from './dijalog';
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
const DETALJI = /^test\/\d+\/online\/primerci\/\d+\/detalji$/;
const KONZOLA = /^test\/\d+\/online\/konzola$/;
const PRODUZI = /^test\/\d+\/online\/produzi$/;

async function bezAnimacija(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
}

/**
 * axe (`wcag2a`, `wcag2aa`, `wcag21aa`, `wcag22aa`) bez serious/critical nalaza, cela strana ili samo `ukljuci` (otvoren dijalog: sloj
 * CDK-a); `nested-interactive` (dugme „Potvrdi indeks“ uz `div.kartica[role=button]`, spec 8.6) ne sme ni sa manjim uticajem.
 */
async function bezOzbiljnihKrsenja(page: Page, ukljuci?: string): Promise<void> {
  await bezAnimacija(page);
  const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']);
  const rezultat = await (ukljuci ? axe.include(ukljuci) : axe).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical' || v.id === 'nested-interactive')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
}

/** Raširena kartica (spec 8.5): `MatDialog` sa dugmetom X. */
const rasirena = (page: Page) => page.locator('mat-dialog-container').filter({ has: page.locator('[data-zatvori-karticu]') });
/** Dijalog „Klupa r · k: ko je ovde?“ (spec 8.6). */
const koJeOvde = (page: Page) => page.locator('mat-dialog-container').filter({ has: page.locator('[data-ko-je-ovde]') });

/** Boja teksta elementa je `--danger` (crveno, i dan i noć). */
function crveno(el: Locator): Promise<boolean> {
  return el.evaluate((e: HTMLElement) => {
    const uzor = document.createElement('span');
    uzor.style.color = 'var(--danger)';
    e.appendChild(uzor);
    const boja = getComputedStyle(uzor).color;
    uzor.remove();
    return getComputedStyle(e).color === boja;
  });
}

/** Tab dok fokus ne stigne na `cilj` (najviše `koraka` puta): cilj je u redosledu tastature. */
async function tabDo(page: Page, cilj: Locator, koraka = 30): Promise<void> {
  for (let i = 0; i < koraka; i++) {
    if (await cilj.evaluate(e => e === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(cilj).toBeFocused();
}

/** Svako vidljivo dugme u `koren` je visoko bar `min` px (spec 8.5: 44 px). */
async function dugmadBar(koren: Locator, min: number): Promise<void> {
  const visine = await koren.locator('button:visible').evaluateAll(els => els.map(e => ({
    dugme: (e.getAttribute('data-radnja') ?? e.getAttribute('data-akcija') ?? e.getAttribute('aria-label') ?? e.textContent ?? '').trim(),
    visina: Math.round(e.getBoundingClientRect().height * 10) / 10,
  })));
  expect(visine.length).toBeGreaterThan(0);
  expect(visine.filter(x => x.visina < min - 0.5)).toEqual([]);
}

/** Panel dijaloga (`.cdk-overlay-pane`) je donji list: pun po širini, prilepljen za dno prozora. */
async function donjiList(page: Page): Promise<void> {
  const vp = page.viewportSize()!;
  const b = (await page.locator('.cdk-overlay-pane.gfs-donji-list').boundingBox())!;
  expect(Math.round(b.x)).toBe(0);
  expect(Math.round(b.width)).toBe(vp.width);
  expect(Math.round(b.y + b.height)).toBe(vp.height);
}

/** Primerak studenta (bilo kog, ne samo prijavljenog) na testu moka. */
function primerak(mock: MockApi, testId: number, studentId: number) {
  const p = mock.online.testovi.get(testId)?.primerci.find(x => x.studentId === studentId);
  if (!p) throw new Error(`student ${studentId} nema primerak na testu ${testId}`);
  return p;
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
      // pun ekran sa dugmetom „Potvrdi indeks“ uz `div.kartica[role=button]` (spec 8.6): bez `nested-interactive`
      await expect(page.locator('[data-mesto="1-1"] button.potvrdi-indeks')).toBeVisible();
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
 * Raširena kartica, „ko je ovde?“, tastatura i Esc (spec 8.5, 8.6, 11.3; Review Focus 6), axe nad dijalozima i jednokratna ponuda
 * starog rasporeda (spec 8.8). Dva testa istog dana u toku sa potvrdom indeksa: „Kolokvijum 1“ (zadaci, napravljen prvi, pa je ciljni
 * primerak, spec 8.3) i „Kolokvijum 2“ (teorija).
 */

/** Dva testa u toku sa potvrdom indeksa; `studenti` su ušli u oba. */
function dvaTesta(mock: MockApi, studenti: number[] = [1]): { zadaci: number; teorija: number } {
  const zadaci = mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
  const teorija = mock.online.napravi('U_TOKU', { tipTestaId: 2 }, NOVA_PODESAVANJA);
  for (const s of studenti) {
    mock.online.usaoNaTest(zadaci, s);
    mock.online.usaoNaTest(teorija, s);
  }
  return { zadaci, teorija };
}

/** Isto mesto na oba testa (kao posle prenosa sa servera). */
function sedi(mock: MockApi, t: { zadaci: number; teorija: number }, studentId: number, red: number, kolona: number,
  opcije: { ucionicaId?: number; postavljeno?: string } = {}): void {
  mock.online.postaviMesto(t.zadaci, studentId, red, kolona, opcije);
  mock.online.postaviMesto(t.teorija, studentId, red, kolona, opcije);
}

const nule = (n: number, d = 2) => String(n).padStart(d, '0');
/** Lokalno ISO vreme pre `sekundi` sa milisekundama (kao `postavljeno` servera). */
function lokalnoPre(sekundi: number): string {
  const d = new Date(Date.now() - sekundi * 1000);
  return `${d.getFullYear()}-${nule(d.getMonth() + 1)}-${nule(d.getDate())}T${nule(d.getHours())}:${nule(d.getMinutes())}:${nule(d.getSeconds())}.${nule(d.getMilliseconds(), 3)}`;
}

/** Samo putanja i telo zabeleženog zahteva. */
const putanjaITelo = (z: { putanja: string; telo: unknown }) => ({ putanja: z.putanja, telo: z.telo });

/** Klik na karticu mesta `kljuc`: raširena kartica je otvorena i neprozirna. */
async function otvori(page: Page, kljuc: string): Promise<Locator> {
  await page.locator(`[data-mesto="${kljuc}"] .kartica`).click();
  const d = rasirena(page);
  await expect(d).toBeVisible();
  await posleOtvaranjaDijaloga(page, d);
  return d;
}

test.describe('online testovi: Učionica uživo, raširena kartica i „ko je ovde?“', () => {
  test('sadržaj: „Napolju je sada od …“ crveno, izlasci najnoviji prvi, blok po testu, uređaj; jedan GET …/detalji po testu', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock);
    mock.online.napoljeStudent(t.zadaci, 5, 1);
    mock.online.izasaoStudent(t.teorija, 40, 1);
    sedi(mock, t, 1, 2, 3);
    primerak(mock, t.zadaci, 1).uredjaj = {
      nacin: 'RACUNAR', opis: 'Chrome na Windowsu', racunar: { ucionicaId: 1, ucionica: 'Glavna učionica', red: 2, kolona: 3 }, kratka: false,
    };
    // prijava kodom bez „Zapamti me“ (kratka sesija, paket B): verovatno računar, ne telefon
    primerak(mock, t.teorija, 1).uredjaj = { nacin: 'KOD', opis: null, racunar: null, kratka: true };
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-mesto="2-3"][data-student="1"] .kartica.van')).toBeVisible();

    const d = await otvori(page, '2-3');
    await expect(page.getByRole('dialog', { name: 'Ana Primerović' })).toBeVisible();
    await expect(d.locator('h2')).toBeFocused();
    await expect(d.locator('[data-mesto-kartice]')).toHaveText('Klupa 2 · 3 · Glavna učionica');
    await expect(d.locator('[data-identitet]')).toHaveText('Indeks nije potvrđen');
    await expect(d.locator('[data-radnja]')).toHaveText(['Potvrdi indeks (na 2 testa)', 'Premesti…', 'Ukloni sa mesta']);

    // izlasci: SADA van „Kolokvijum 1“ (crveno), pa niz najnoviji prvi sa HH:MM:SS, pa zbir
    const sada = d.locator('[data-napolju-sada]');
    await expect(sada).toHaveCount(1);
    await expect(sada).toHaveText(/^Napolju je sada od \d{2}:\d{2}:\d{2} \(0:\d{2}\) · Kolokvijum 1$/);
    expect(await crveno(sada)).toBe(true);
    const izlasci = d.locator('[data-izlazak]');
    await expect(izlasci).toHaveCount(2);
    await expect(izlasci.nth(0)).toHaveText(/^\d{2}:\d{2}:\d{2} · Kolokvijum 1 · napolju 0:\d{2} \(sada\) još je napolju$/);
    await expect(izlasci.nth(1)).toHaveText(/^\d{2}:\d{2}:\d{2} · Kolokvijum 2 · 0:40$/);
    await expect(d.locator('[data-zbir-izlazaka]')).toHaveText('2 izlaska · 40 s');

    // blok po testu, sa detaljima sa servera (uređaj, ulazak) i mestom
    const zadaci = d.locator(`[data-blok-testa="${t.zadaci}"]`);
    const teorija = d.locator(`[data-blok-testa="${t.teorija}"]`);
    await expect(d.locator('[data-blok-testa]')).toHaveCount(2);
    await expect(zadaci.locator('h3')).toContainText('Kolokvijum 1');
    await expect(teorija.locator('h3')).toContainText('Kolokvijum 2');
    await expect(zadaci.locator('[data-stavka="uredjaj"]')).toHaveText('Računar: Chrome na Windowsu · Klupa 2 · 3 (Glavna učionica)');
    await expect(teorija.locator('[data-stavka="uredjaj"]')).toHaveText('Uređaj: prijava kodom, kratka sesija (verovatno računar)');
    for (const b of [zadaci, teorija]) {
      await expect(b.locator('[data-stavka="usao"]')).toHaveText(/^Ušao u \d{2}:\d{2}:\d{2}$/);
      await expect(b.locator('[data-stavka="preostalo"]')).toHaveText(/^Preostalo \d+(:\d{2}){1,2}$/);
      await expect(b.locator('[data-stavka="indeks"]')).toHaveText('Indeks: Nije potvrđen');
      await expect(b.locator('[data-stavka="mesto"]')).toHaveText(/^Mesto: Klupa 2 · 3 · postavio nastavnik u \d{2}:\d{2}:\d{2}$/);
      await expect(b.locator('[data-akcija]')).toHaveText(['Pogledaj rad', 'Produži', 'Označi „prepisivao“', 'Poništi']);
    }

    // jedan GET …/detalji po testu; konzole se osvežavaju (3 s), a potpis reda se ne menja, pa novih zahteva nema
    const putanje = () => mock.zahteviZa(DETALJI, 'GET').map(z => z.putanja).sort();
    expect(putanje()).toEqual([
      `test/${t.zadaci}/online/primerci/${primerak(mock, t.zadaci, 1).primerakId}/detalji`,
      `test/${t.teorija}/online/primerci/${primerak(mock, t.teorija, 1).primerakId}/detalji`,
    ].sort());
    const konzola = mock.zahteviZa(KONZOLA, 'GET').length;
    await expect.poll(() => mock.zahteviZa(KONZOLA, 'GET').length, { timeout: 12_000 }).toBeGreaterThanOrEqual(konzola + 4);
    expect(putanje()).toHaveLength(2);
  });

  test('zamka fokusa; Esc, pozadina i X zatvaraju, fokus se vraća na karticu', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock);
    sedi(mock, t, 1, 2, 3);
    await page.goto('testovi/ucionica');
    const kartica = page.locator('[data-mesto="2-3"] .kartica');
    await expect(kartica).toBeVisible();

    const d = await otvori(page, '2-3');
    await expect(d.locator('[data-stavka="usao"]')).toHaveCount(2);
    const dugmad = d.locator('button:visible');
    const prvo = d.locator('[data-zatvori-karticu]');
    await dugmad.last().focus();
    await page.keyboard.press('Tab');
    await expect(prvo).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dugmad.last()).toBeFocused();

    for (const zatvori of ['Esc', 'pozadina', 'X'] as const) {
      if (zatvori !== 'Esc') await otvori(page, '2-3');
      if (zatvori === 'Esc') await page.keyboard.press('Escape');
      else if (zatvori === 'pozadina') await page.mouse.click(4, 4);
      else await prvo.click();
      await expect(page.locator('mat-dialog-container'), zatvori).toHaveCount(0);
      await expect(kartica, zatvori).toBeFocused();
    }
  });

  test('pun ekran 1280 × 720: panel ugaonog mesta je ceo u prozoru, centar što bliže mestu; Esc zatvara samo karticu', async ({ page, mock }) => {
    test.slow();
    await page.setViewportSize({ width: 1280, height: 720 });
    const t = dvaTesta(mock, [1, 2]);
    sedi(mock, t, 1, 1, 1);
    sedi(mock, t, 2, 5, 3);
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-mesto="5-3"][data-student="2"]')).toBeVisible();
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();

    for (const kljuc of ['1-1', '5-3']) {
      const d = await otvori(page, kljuc);
      await expect(d.locator('[data-stavka="usao"]')).toHaveCount(2);
      await bezAnimacija(page);
      const m = (await page.locator(`[data-mesto="${kljuc}"] .kartica`).boundingBox())!;
      const panel = page.locator('.cdk-overlay-pane.gfs-rasirena-kartica');
      // ResizeObserver panela ga pomera kad stignu detalji: poslednji položaj
      await expect.poll(async () => {
        const p = (await panel.boundingBox())!;
        const osa = (pocetak: number, velicina: number, v: number, ukupno: number) =>
          Math.round(Math.max(16, Math.min(pocetak + velicina / 2 - v / 2, ukupno - 16 - v)));
        return Math.abs(p.x - osa(m.x, m.width, p.width, 1280)) <= 2 && Math.abs(p.y - osa(m.y, m.height, p.height, 720)) <= 2;
      }, { message: kljuc }).toBe(true);
      const p = (await panel.boundingBox())!;
      expect(p.x, kljuc).toBeGreaterThanOrEqual(16 - 1);
      expect(p.y, kljuc).toBeGreaterThanOrEqual(16 - 1);
      expect(p.x + p.width, kljuc).toBeLessThanOrEqual(1280 - 16 + 1);
      expect(p.y + p.height, kljuc).toBeLessThanOrEqual(720 - 16 + 1);
      await page.keyboard.press('Escape');
      await expect(d).toHaveCount(0);
      await expect(traka).toBeVisible();
    }
  });

  test('„Produži“: dijalog ostaje otvoren i pokazuje „Produženo +5 min“ samo na tom testu', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock);
    sedi(mock, t, 1, 2, 3);
    await page.goto('testovi/ucionica');
    const d = await otvori(page, '2-3');
    const zadaci = d.locator(`[data-blok-testa="${t.zadaci}"]`);
    const produzi = zadaci.locator('[data-akcija="produzi"]');
    await produzi.click();
    const unos = page.locator('app-unos-dialog');
    await expect(unos).toBeVisible();
    await expect(unos.locator('[data-unos]')).toHaveValue('5');
    await unos.locator('[data-potvrdi]').click();
    await expect(unos).toHaveCount(0);
    await expect(zadaci.locator('[data-stavka="produzeno"]')).toHaveText('Produženo +5 min');
    await expect(d).toBeVisible();
    await expect(d.locator(`[data-blok-testa="${t.teorija}"] [data-stavka="produzeno"]`)).toHaveCount(0);
    expect(mock.zahteviZa(PRODUZI, 'POST').map(putanjaITelo)).toEqual([
      { putanja: `test/${t.zadaci}/online/produzi`, telo: { minuti: 5, primerakId: primerak(mock, t.zadaci, 1).primerakId } },
    ]);
    await expect(produzi).toBeFocused();
  });

  test('„Premesti…“: traka, tap na slobodno mesto je tačno jedan PUT …/mesto; „Odustani“ ne šalje ništa', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock);
    sedi(mock, t, 1, 1, 1);
    await page.goto('testovi/ucionica');
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();

    let d = await otvori(page, '1-1');
    await d.locator('[data-radnja="premesti"]').click();
    await expect(d).toHaveCount(0);
    const status = page.locator('[data-ponuda] [role="status"]');
    await expect(status).toHaveText('Premesti Ana Primerović: klikni slobodno mesto.');
    await expect(page.locator('[data-cilj]')).toHaveCount(14);
    await expect(page.locator('[data-cilj][data-mesto="2-2"]')).toHaveAttribute('aria-label', 'Klupa 2 · 2: slobodno mesto. Premesti Ana Primerović ovde');
    await page.locator('[data-ponuda-odustani]').click();
    await expect(page.locator('[data-cilj]')).toHaveCount(0);
    await expect(status).toHaveText('');
    expect(mock.zahteviZa(MESTO)).toEqual([]);

    d = await otvori(page, '1-1');
    await d.locator('[data-radnja="premesti"]').click();
    await expect(page.locator('[data-cilj]')).toHaveCount(14);
    await page.locator('[data-cilj][data-mesto="2-2"]').click();
    await expect(page.locator('[data-mesto="2-2"][data-student="1"]')).toBeVisible();
    await expect(page.locator('[data-mesto="1-1"][data-student]')).toHaveCount(0);
    await expect(page.locator('[data-cilj]')).toHaveCount(0);
    expect(mock.zahteviZa(MESTO).map(putanjaITelo)).toEqual([{
      putanja: `test/${t.zadaci}/online/primerci/${primerak(mock, t.zadaci, 1).primerakId}/mesto`,
      telo: { ucionicaId: 1, red: 2, kolona: 2, potvrdi: false },
    }]);
    expect(mock.online.mestoStudenta(t.teorija, 1)).toMatchObject({ ucionicaId: 1, red: 2, kolona: 2 });
  });

  test('telefon 360 × 740: „ko je ovde?“ (pretraga „kis“, jedan PUT sa potvrdom), kartica je donji list, „Potvrdi indeks“', async ({ page, mock }) => {
    test.slow();
    await page.setViewportSize({ width: 360, height: 740 });
    Object.assign(mock.podaci.studenti.find(s => s.id === 3)!, { prezime: 'Kiš' });
    const t = dvaTesta(mock, [1, 3, 4]);
    sedi(mock, t, 1, 2, 1);
    await page.goto('testovi/ucionica');
    const ana = page.locator('[data-mesto="2-1"][data-student="1"] .kartica');
    await expect(ana).toHaveAttribute('aria-label', /indeks nije potvrđen/);
    await expect(ana.locator('.ceka').first()).toBeVisible();

    // „ko je ovde?“ kao donji list; pretraga bez dijakritika; tap na red smešta i potvrđuje indeks jednim pozivom
    await page.locator('[data-mesto="1-1"]').click();
    const k = koJeOvde(page);
    await expect(k).toBeVisible();
    await donjiList(page);
    await expect(k.locator('[data-kandidat]')).toHaveCount(2);
    await k.locator('[data-trazi]').fill('kis');
    await expect(k.locator('[data-kandidat]')).toHaveCount(1);
    await k.locator('[data-kandidat="3"] [data-izaberi]').click();
    await expect(page.locator('.snackbar-uspeh')).toContainText('Vesna Kiš: Klupa 1 · 1, indeks potvrđen.');
    await expect(k).toHaveCount(0);
    await expect(page.locator('[data-mesto="1-1"][data-student="3"]')).toBeVisible();
    expect(mock.zahteviZa(MESTO, 'PUT').map(putanjaITelo)).toEqual([{
      putanja: `test/${t.zadaci}/online/primerci/${primerak(mock, t.zadaci, 3).primerakId}/mesto`,
      telo: { ucionicaId: 1, red: 1, kolona: 1, potvrdi: true },
    }]);
    expect(primerak(mock, t.zadaci, 3).identitetPotvrdjen).not.toBeNull();
    await expect(page.locator('.snackbar-uspeh')).toHaveCount(0, { timeout: 10_000 });

    // kartica sa nepotvrđenim indeksom: donji list, dugmad ≥ 44 px, „Potvrdi indeks“ ≥ 48 px
    await ana.click();
    const d = rasirena(page);
    await expect(d).toBeVisible();
    await posleOtvaranjaDijaloga(page, d);
    await donjiList(page);
    await expect(d.locator('[data-stavka="usao"]')).toHaveCount(2);
    // mera tek kad se završi animacija otvaranja (dijalog je dotad umanjen)
    await bezAnimacija(page);
    await dugmadBar(d, 44);
    const potvrdi = d.locator('[data-radnja="potvrdi"]');
    await expect(potvrdi).toHaveText('Potvrdi indeks (na 2 testa)');
    expect((await potvrdi.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await potvrdi.click();
    await expect.poll(() => mock.zahteviZa(IDENTITET, 'POST').length).toBe(2);
    await expect(d.locator('[data-identitet]')).toHaveText(/^Indeks potvrđen/);
    await expect(potvrdi).toHaveCount(0);
  });

  test('tastatura: Tab do kartice, Enter otvara, Escape zatvara i fokus je na kartici; u punom ekranu Tab do „Potvrdi indeks“ i Enter', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock);
    sedi(mock, t, 1, 1, 1);
    await page.goto('testovi/ucionica');
    const kartica = page.locator('[data-mesto="1-1"] .kartica');
    await expect(kartica).toBeVisible();

    await page.locator('[data-prosiri]').focus();
    await tabDo(page, kartica, 60);
    await page.keyboard.press('Enter');
    const d = rasirena(page);
    await expect(d).toBeVisible();
    await expect(d.locator('h2')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(d).toHaveCount(0);
    await expect(kartica).toBeFocused();

    // pun ekran: dugme „Potvrdi indeks“ je posle kartice u redosledu tastature; Enter potvrđuje na oba testa, fokus ostaje na kartici
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();
    const dugme = page.locator('[data-mesto="1-1"] button.potvrdi-indeks');
    await expect(dugme).toBeVisible();
    await expect(dugme).toHaveAccessibleName('Potvrdi indeks: Ana Primerović');
    await tabDo(page, dugme, 60);
    await page.keyboard.press('Enter');
    await expect.poll(() => mock.zahteviZa(IDENTITET, 'POST').length).toBe(2);
    await expect(dugme).toHaveCount(0);
    await expect(kartica).toBeFocused();
    await expect(page.locator('mat-dialog-container')).toHaveCount(0);
    await expect(traka).toBeVisible();
  });

  test('escZatvaraSamoRasirenuKarticu: u punom ekranu Esc zatvara samo raširenu karticu, fokus na kartici ispod', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock);
    sedi(mock, t, 1, 1, 1);
    await page.goto('testovi/ucionica');
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();
    const d = await otvori(page, '1-1');
    await page.keyboard.press('Escape');
    await expect(d).toHaveCount(0);
    await expect(traka).toBeVisible();
    await expect(page.locator('[data-pun]')).toHaveCount(1);
    await expect(page.locator('[data-mesto="1-1"] .kartica')).toBeFocused();
  });

  test('escSaDugmetaZatvaraPunEkran: Esc sa fokusom na „Potvrdi indeks“ (bez sloja) zatvara pun ekran i ne potvrđuje', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock);
    sedi(mock, t, 1, 1, 1);
    await page.goto('testovi/ucionica');
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();
    const dugme = page.locator('[data-mesto="1-1"] button.potvrdi-indeks');
    await dugme.focus();
    await expect(dugme).toBeFocused();
    await expect(page.locator('.cdk-overlay-container .cdk-overlay-pane')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(traka).toHaveCount(0);
    await expect(page.locator('[data-pun]')).toHaveCount(0);
    await expect(page.locator('[data-prosiri]')).toBeFocused();
    expect(mock.zahteviZa(IDENTITET, 'POST')).toEqual([]);
  });

  test('escPosleSmestanja: poruka posle smeštanja (uspeh ili greška koja ostaje) ne zadržava Esc u punom ekranu', async ({ page, mock }) => {
    test.slow();
    const t = dvaTesta(mock, [1, 3, 4]);
    sedi(mock, t, 1, 1, 1);
    await page.goto('testovi/ucionica');
    const traka = page.locator('[data-traka]');
    const k = koJeOvde(page);

    // uspeh: poruka je na ekranu (3 s), a Esc odmah zatvara pun ekran
    await page.locator('[data-prosiri]').click();
    await expect(traka).toBeVisible();
    await page.locator('[data-mesto="1-2"]').click();
    await expect(k).toBeVisible();
    await k.locator('[data-kandidat="3"] [data-izaberi]').click();
    const uspeh = page.locator('.snackbar-uspeh');
    await expect(uspeh).toContainText('Vesna');
    await expect(k).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(traka).toHaveCount(0);
    await expect(page.locator('[data-pun]')).toHaveCount(0);

    // 409 (drugi uređaj je upravo menjao smenu): greška ostaje dok je nastavnik ne zatvori; prvi Esc zatvara samo „ko je ovde?“,
    // drugi pun ekran, a poruka je i dalje na ekranu
    await expect(uspeh).toHaveCount(0, { timeout: 10_000 });
    await page.locator('[data-prosiri]').click();
    await expect(traka).toBeVisible();
    mock.online.sukobMesta = 1;
    await page.locator('[data-mesto="1-3"]').click();
    await expect(k).toBeVisible();
    await k.locator('[data-kandidat="4"] [data-izaberi]').click();
    const greska = page.locator('.snackbar-greska');
    await expect(greska).toContainText('Mesto se upravo menja; pokušaj ponovo.');
    await expect(k).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(k).toHaveCount(0);
    await expect(traka).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(traka).toHaveCount(0);
    await expect(page.locator('[data-pun]')).toHaveCount(0);
    await expect(greska).toBeVisible();
  });

  for (const tema of ['dan', 'noć'] as const) {
    for (const ekran of [{ ime: 'desktop', width: 1280, height: 800 }, { ime: 'telefon', width: 360, height: 740 }] as const) {
      test(`axe, ${tema}, ${ekran.ime}: raširena kartica sa „Na ovom mestu je i“ i „ko je ovde?“`, async ({ page, mock }) => {
        test.slow();
        await page.setViewportSize({ width: ekran.width, height: ekran.height });
        await page.emulateMedia({ colorScheme: tema === 'noć' ? 'dark' : 'light' });
        mock.online.ucionice.push({ id: 2, naziv: 'Računarska 2', redovi: 4, kolone: 3 });
        const t = dvaTesta(mock, [1, 2, 3, 4]);
        mock.online.napoljeStudent(t.zadaci, 20, 1);
        mock.online.izasaoStudent(t.teorija, 75, 1);
        // Ana i Bojan na istom mestu (Ana poslednja): „+1“ i „Na ovom mestu je i“; Vesna potvrđena bez mesta; Goran u drugoj učionici
        sedi(mock, t, 2, 2, 3, { postavljeno: lokalnoPre(600) });
        sedi(mock, t, 1, 2, 3);
        primerak(mock, t.zadaci, 3).identitetPotvrdjen = lokalnoPre(300).slice(0, 19);
        primerak(mock, t.teorija, 3).identitetPotvrdjen = lokalnoPre(300).slice(0, 19);
        sedi(mock, t, 4, 1, 1, { ucionicaId: 2 });
        await page.goto('testovi/ucionica');
        await expect(page.locator('[data-mesto="2-3"][data-student="1"]')).toBeVisible();

        const d = await otvori(page, '2-3');
        if (ekran.ime === 'telefon') await donjiList(page);
        await expect(d.locator('[data-ostali] [data-na-mestu="2"]')).toBeVisible();
        await expect(d.locator('[data-stavka="usao"]')).toHaveCount(2);
        await expect(d.locator('[data-napolju-sada]')).toHaveCount(1);
        await bezOzbiljnihKrsenja(page, '.cdk-overlay-container');
        await page.keyboard.press('Escape');
        await expect(d).toHaveCount(0);

        await page.locator('[data-mesto="1-1"]').click();
        const k = koJeOvde(page);
        await expect(k).toBeVisible();
        if (ekran.ime === 'telefon') await donjiList(page);
        await expect(k.locator('[data-kandidat="3"] [data-potvrdjen]')).toHaveText('indeks ✓');
        await expect(k.locator('[data-kandidat="4"][data-deo="druga-ucionica"] [data-sada-u]')).toContainText('Računarska 2');
        await posleOtvaranjaDijaloga(page, k);
        await bezOzbiljnihKrsenja(page, '.cdk-overlay-container');
      });
    }
  }
});

test.describe('online testovi: Učionica uživo, stari raspored iz pregledača (spec 8.8)', () => {
  test.beforeEach(async ({ page, mock }) => {
    mock.online.napravi('U_TOKU', { tipTestaId: 1 }, NOVA_PODESAVANJA);
    // samo pri prvom otvaranju kartice (ponovno učitavanje ne vraća stare ključeve)
    await page.addInitScript(() => {
      if (sessionStorage.getItem('e2e-stari-raspored')) return;
      sessionStorage.setItem('e2e-stari-raspored', '1');
      localStorage.setItem('gfs.ucionica-uzivo.v1', JSON.stringify({ redovi: 8, kolone: 4, tabla: 'dole', mesta: { '1-1': 1 } }));
      localStorage.setItem('gfs.ucionica.raspored.v1.77', JSON.stringify({ redovi: 3, kolone: 3, tabla: 'levo', mesta: {} }));
      localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica');
    });
  });

  const kljucevi = (page: Page) => page.evaluate(() => ({
    uzivo: localStorage.getItem('gfs.ucionica-uzivo.v1'),
    test: localStorage.getItem('gfs.ucionica.raspored.v1.77'),
    tabla: localStorage.getItem('gfs.ucionica.tabla.v1'),
    prikaz: localStorage.getItem('gfs.konzola-prikaz.v1'),
  }));

  test('„Postavi“: jedna ponuda 8 × 4, PUT /ucionice/1, stari ključevi obrisani, tabla preneta', async ({ page, mock }) => {
    await page.goto('testovi/ucionica');
    const traka = page.locator('[data-stari-raspored]');
    await expect(traka.locator('[role="status"]')).toHaveText(
      'Ovaj pregledač je pamtio raspored 8 × 4 (klupa × računara u redu). Postavi „Glavna učionica“ na 8 × 4?');
    await expect(page.locator('[data-mesto]')).toHaveCount(15);
    await traka.locator('[data-stari-postavi]').click();
    await expect(traka).toHaveCount(0);
    await expect(page.locator('[data-mesto]')).toHaveCount(32);
    expect(mock.zahteviZa('ucionice/1', 'PUT').map(z => z.telo)).toEqual([{ naziv: 'Glavna učionica', redovi: 8, kolone: 4 }]);
    const k = await kljucevi(page);
    expect(k.uzivo).toBeNull();
    expect(k.test).toBeNull();
    expect(JSON.parse(k.tabla ?? 'null')).toEqual({ 1: 'dole' });
    expect(k.prikaz).toBe('ucionica');
    await expect(page.locator('[data-rotiraj]')).toContainText('tabla: dole');

    await page.reload();
    await expect(page.locator('[data-mesto]')).toHaveCount(32);
    await expect(page.locator('[data-stari-raspored]')).toHaveCount(0);
    expect(mock.zahteviZa('ucionice/1', 'PUT')).toHaveLength(1);
  });

  test('„Ne“: bez PUT-a, stari ključevi obrisani, učionica ostaje 5 × 3', async ({ page, mock }) => {
    await page.goto('testovi/ucionica');
    const traka = page.locator('[data-stari-raspored]');
    await expect(traka).toBeVisible();
    await traka.locator('[data-stari-ne]').click();
    await expect(traka).toHaveCount(0);
    await expect(page.locator('[data-mesto]')).toHaveCount(15);
    expect(mock.zahteviZa('ucionice/1', 'PUT')).toEqual([]);
    const k = await kljucevi(page);
    expect(k.uzivo).toBeNull();
    expect(k.test).toBeNull();
    expect(k.prikaz).toBe('ucionica');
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
