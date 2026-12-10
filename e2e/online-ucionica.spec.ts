import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './fixture';
import { proveriKarticu, sacekajIzgled } from './kartica-provera';
import { NOVA_PODESAVANJA, studentiNajgoreKartice, tipoviKolokvijuma } from './mock-online-testovi';

/*
 * Konzola online testa, prikaz „Učionica“ (paket A): prekidač Tabela / Učionica (pamti se u pregledaču), mreža izabrane učionice sa
 * servera (`GET ucionice`, glavna 5 × 3) i mesta sa servera (`konzola.studenti[].mesto`): prazno mesto otvara „ko je ovde?“, kartica
 * raširenu karticu (potvrda indeksa, uklanjanje sa mesta), „Gde sedi?“ smešta jednim klikom. Svaka promena mesta je `PUT …/mesto` ili
 * `DELETE …/mesto`, pa raspored ostaje posle ponovnog učitavanja; strana table je po učionici u pregledaču. Axe u dan i noć režimu.
 * Prihvatanje kompaktne kartice (spec 11.3): najgora kartica u Učionici jednog testa ima jedan red testa, ćelija ostaje `9.5rem`.
 */

const MESTO = /^test\/\d+\/online\/primerci\/\d+\/mesto$/;
const IDENTITET = /^test\/\d+\/online\/primerci\/\d+\/identitet$/;

async function bezAnimacija(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
}

/** Panel dijaloga je donji list (spec 8.5, 8.6): pun po širini, prilepljen za dno prozora. */
async function donjiList(page: Page): Promise<void> {
  const vp = page.viewportSize()!;
  const b = (await page.locator('.cdk-overlay-pane.gfs-donji-list').boundingBox())!;
  expect(Math.round(b.x)).toBe(0);
  expect(Math.round(b.width)).toBe(vp.width);
  expect(Math.round(b.y + b.height)).toBe(vp.height);
}

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  await bezAnimacija(page);
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
}

test.describe('online test: konzola, prikaz Učionica', () => {
  test('prekidač, mreža sa tablom levo, „ko je ovde?“ tastaturom, potvrda i uklanjanje kroz raširenu karticu, mesto sa servera', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-primerak]').first()).toBeVisible();

    await page.locator('[data-prikaz-ucionica]').click();
    await expect(page.locator('[data-primerak]')).toHaveCount(0);
    await expect(page.locator('[data-mesto]')).toHaveCount(15);
    // podrazumevano tabla levo: prva klupa (kolona) je najbliža tabli, računari idu odozgo nadole
    const tabla = await page.locator('[data-tabla]').boundingBox();
    const prvaKlupa = await page.locator('[data-mesto="1-1"]').boundingBox();
    const poslednjaKlupa = await page.locator('[data-mesto="5-1"]').boundingBox();
    const drugiRacunar = await page.locator('[data-mesto="1-2"]').boundingBox();
    expect(tabla!.x).toBeLessThan(prvaKlupa!.x);
    expect(prvaKlupa!.x).toBeLessThan(poslednjaKlupa!.x);
    expect(drugiRacunar!.y).toBeGreaterThan(prvaKlupa!.y);
    // „Rotiraj“: dole, tabla ispod mreže, prva klupa na dnu (glatko: meri se posle prelaza)
    await page.locator('[data-rotiraj]').click();
    await expect(page.locator('.okvir')).toHaveClass(/o-dole/);
    await bezAnimacija(page);
    const tablaDole = await page.locator('[data-tabla]').boundingBox();
    const dnoPrva = await page.locator('[data-mesto="1-1"]').boundingBox();
    const vrhPoslednja = await page.locator('[data-mesto="5-1"]').boundingBox();
    expect(tablaDole!.y).toBeGreaterThan(dnoPrva!.y);
    expect(dnoPrva!.y).toBeGreaterThan(vrhPoslednja!.y);

    // Ana je ušla (predala) bez mesta: prazno mesto tastaturom -> „ko je ovde?“ -> „Bez potvrde“ = jedan PUT bez potvrde
    await expect(page.locator('[data-nerasp="1"]')).toBeVisible();
    const nerasp = await page.locator('[data-nerasp]').count();
    await page.locator('[data-mesto="1-2"]').focus();
    await page.keyboard.press('Enter');
    const koJeOvde = page.locator('[data-ko-je-ovde]');
    await expect(koJeOvde).toBeVisible();
    await koJeOvde.locator('[data-kandidat="1"] [data-bez-potvrde]').click();
    await expect(koJeOvde).toHaveCount(0);
    await expect(page.locator('[data-mesto="1-2"][data-student="1"]')).toBeVisible();
    await expect(page.locator('[data-nerasp]')).toHaveCount(nerasp - 1);
    expect(mock.zahteviZa(MESTO, 'PUT').map(z => z.telo)).toEqual([{ ucionicaId: 1, red: 1, kolona: 2, potvrdi: false }]);
    expect(mock.online.mestoStudenta(id)).toMatchObject({ ucionicaId: 1, red: 1, kolona: 2, postavio: 'NASTAVNIK' });
    expect(mock.zahteviZa(IDENTITET, 'POST')).toHaveLength(0);

    // raširena kartica: „Potvrdi indeks“ je isti poziv kao u tabeli; posle potvrde dugme nestaje
    await page.locator('[data-mesto="1-2"] .kartica').click();
    const potvrdi = page.locator('[data-radnja="potvrdi"]');
    await expect(potvrdi).toHaveText('Potvrdi indeks');
    await potvrdi.click();
    await expect.poll(() => mock.zahteviZa(IDENTITET, 'POST').length).toBe(1);
    await expect(potvrdi).toHaveCount(0);
    await page.locator('[data-zatvori-karticu]').click();

    // izbor prikaza ostaje u pregledaču, a mesto na serveru: posle ponovnog učitavanja Ana je na istom mestu
    await page.reload();
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-mesto="1-2"][data-student="1"]')).toBeVisible();
    await page.locator('[data-mesto="1-2"] .kartica').click();
    await page.locator('[data-radnja="ukloni-mesto"]').click();
    await expect(page.locator('[data-mesto="1-2"][data-student]')).toHaveCount(0);
    expect(mock.zahteviZa(MESTO, 'DELETE')).toHaveLength(1);
    expect(mock.online.mestoStudenta(id)).toBeNull();
    await expect(page.locator('[data-nerasp="1"]')).toBeVisible();
    await page.locator('[data-prikaz-tabela]').click();
    await expect(page.locator('[data-primerak]').first()).toBeVisible();
  });

  test('server se diže posle prekida: prvi spisak učionica ne stigne, mreža nudi „Pokušaj ponovo“ i vraća se sama za nekoliko sekundi', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    mock.online.postaviMesto(id, 1, 1, 1);
    let radi = false;
    mock.na('GET', 'ucionice', (_z, _p, dalje) => (radi ? dalje() : { status: 503, telo: { reason: 'Sistemska greška.' } }));
    await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    const greska = page.locator('[data-greska-ucionica]');
    await expect(greska).toContainText('Spisak učionica nije stigao; pokušavam ponovo.');
    await expect(greska.locator('[data-ucionice-ponovo]')).toHaveText('Pokušaj ponovo');
    await expect(page.locator('[data-mesto]')).toHaveCount(0);
    // ponavlja na ~3 s (ne tek na tiku od 30 s), a „Pokušaj ponovo“ šalje odmah
    await expect.poll(() => mock.zahteviZa('ucionice', 'GET').length, { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
    const pre = mock.zahteviZa('ucionice', 'GET').length;
    await greska.locator('[data-ucionice-ponovo]').click();
    await expect.poll(() => mock.zahteviZa('ucionice', 'GET').length).toBeGreaterThan(pre);
    await expect(greska).toBeVisible();

    radi = true;
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-mesto]')).toHaveCount(15);
    await expect(greska).toHaveCount(0);
  });

  test('veličina iz trake ide preko svežeg stanja: drugi uređaj je u međuvremenu promenio učionicu (naziv i druga dimenzija sa servera, smanjenje prema svežoj)', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-mesto]')).toHaveCount(15);

    // drugi uređaj (strana Učionice i računari) preimenuje glavnu i doda dva reda; ovaj prikaz to vidi tek na tiku od 30 s
    Object.assign(mock.online.ucionice[0], { naziv: 'Sala 12', redovi: 7 });
    const kolone = page.locator('[data-kolone]');
    await kolone.fill('4');
    await kolone.press('Enter');
    await expect(page.locator('[data-mesto]')).toHaveCount(28);
    expect(mock.zahteviZa('ucionice/1', 'PUT').map(z => z.telo)).toEqual([{ naziv: 'Sala 12', redovi: 7, kolone: 4 }]);
    await expect(page.locator('[data-izbor-ucionice]')).toHaveText('Učionica: Sala 12');
    await expect(page.locator('[data-redovi]')).toHaveValue('7');

    // opet drugi uređaj: 9 redova; 8 je prema prikazu (7) rast, a prema serveru smanjenje, pa traži potvrdu
    mock.online.ucionice[0].redovi = 9;
    const redovi = page.locator('[data-redovi]');
    await redovi.fill('8');
    await redovi.press('Enter');
    const dijalog = page.locator('mat-dialog-container');
    await expect(dijalog).toContainText('Smanjiti učionicu?');
    await dijalog.locator('[data-odustani]').click();
    await expect(dijalog).toHaveCount(0);
    await expect(redovi).toHaveValue('9');
    await expect(page.locator('[data-mesto]')).toHaveCount(36);
    expect(mock.zahteviZa('ucionice/1', 'PUT')).toHaveLength(1);
  });

  test('preko celog ekrana: prekriva prozor, sva mesta stanu bez skrolovanja, kartica iznad sloja, Esc', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    mock.online.postaviMesto(id, 1, 1, 1);
    await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();
    await page.locator('[data-prosiri]').click();
    const traka = page.locator('[data-traka]');
    await expect(traka).toBeVisible();
    await expect(page.locator('[data-zbir-ucionica]')).toHaveCount(1);
    const vp = page.viewportSize()!;
    const okvir = await page.locator('[data-pun]').boundingBox();
    expect(okvir).toMatchObject({ x: 0, y: 0, width: vp.width, height: vp.height });
    for (const m of await page.locator('[data-mesto]').all()) {
      const b = (await m.boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await bezOzbiljnihKrsenja(page);
    // raširena kartica se otvara iznad sloja; Esc prvo zatvara nju, pa tek onda režim
    await page.locator('[data-mesto="1-1"] .kartica').click();
    const zatvoriKarticu = page.locator('[data-zatvori-karticu]');
    await expect(zatvoriKarticu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(zatvoriKarticu).toHaveCount(0);
    await expect(traka).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(traka).toBeHidden();
  });

  for (const tema of ['dan', 'noć'] as const) {
    test(`axe, ${tema}`, async ({ page, mock }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: tema === 'noć' ? 'dark' : 'light' });
      const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
      mock.online.predaoStudent(id, { 1: '13', 2: 1 });
      mock.online.postaviMesto(id, 1, 1, 1);
      await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
      await page.goto(`testovi/${id}`);
      await page.locator('[data-tab="uzivo"]').click();
      await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      await page.locator('[data-prosiri]').click();
      await expect(page.locator('[data-traka]')).toBeVisible();
      await bezOzbiljnihKrsenja(page);
    });
  }

  test('dorada: jednaka mesta (i u „Proširi“), skrol kad ne staje, glatka rotacija', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    Object.assign(mock.online.ucionice[0], { redovi: 8, kolone: 4 });
    mock.online.postaviMesto(id, 1, 1, 1);
    await page.addInitScript(() => {
      localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica');
      localStorage.setItem('gfs.ucionica.tabla.v1', JSON.stringify({ 1: 'gore' }));
    });
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();
    await expect(page.locator('[data-mesto]')).toHaveCount(32);
    await expect(page.locator('.okvir')).toHaveClass(/o-gore/);
    const velicine = async () => (await page.locator('[data-mesto]').evaluateAll(els => els.map(e => {
      const b = e.getBoundingClientRect();
      return `${Math.round(b.width)}x${Math.round(b.height)}`;
    })));
    expect(new Set(await velicine()).size).toBe(1);
    // 8 klupa ne staje u prozor: strana se skroluje (mesta se ne gnječe)
    const mreza = (await page.locator('.mreza').boundingBox())!;
    expect(mreza.height).toBeGreaterThan(page.viewportSize()!.height);

    // „Rotiraj“ animira mesta i tablu (FLIP), pa sve stane na nove položaje; strana table se pamti po učionici
    await page.locator('[data-rotiraj]').click();
    await expect.poll(() => page.evaluate(() => document.getAnimations().length), { timeout: 1_000, intervals: [20] }).toBeGreaterThan(0);
    await bezAnimacija(page);
    await expect(page.locator('.okvir')).toHaveClass(/o-levo/);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gfs.ucionica.tabla.v1')!))).toEqual({ 1: 'levo' });
    expect(new Set(await velicine()).size).toBe(1);

    await page.locator('[data-prosiri]').click();
    await expect(page.locator('[data-traka]')).toBeVisible();
    await bezAnimacija(page);
    expect(new Set(await velicine()).size).toBe(1);
  });

  test('prevlačenje: zamena mesta i izbacivanje sa mesta po pravilima servera (spec 5.1 korak 7)', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.usaoStudent(id);
    mock.online.usaoNaTest(id, 2);
    mock.online.usaoNaTest(id, 3);
    mock.online.postaviMesto(id, 1, 1, 1);
    mock.online.postaviMesto(id, 2, 1, 2);
    await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-mesto="1-1"][data-student="1"]')).toBeVisible();
    await expect(page.locator('[data-mesto="1-2"][data-student="2"]')).toBeVisible();

    // Bojan (1 · 2) na Anino mesto: Ana prelazi na Bojanovo staro mesto (ista učionica)
    await page.locator('[data-mesto="1-2"] .kartica').dragTo(page.locator('[data-mesto="1-1"]'));
    await expect(page.locator('[data-mesto="1-1"][data-student="2"]')).toBeVisible();
    await expect(page.locator('[data-mesto="1-2"][data-student="1"]')).toBeVisible();
    expect(mock.online.mestoStudenta(id, 1)).toMatchObject({ red: 1, kolona: 2 });

    // Vesna (bez mesta, iz trake) na Bojanovo mesto: Bojan ostaje bez mesta, jer Vesna nije imala staro
    await page.locator('[data-nerasp="3"]').dragTo(page.locator('[data-mesto="1-1"]'));
    await expect(page.locator('[data-mesto="1-1"][data-student="3"]')).toBeVisible();
    await expect(page.locator('[data-nerasp="2"]')).toBeVisible();
    expect(mock.online.mestoStudenta(id, 2)).toBeNull();
    expect(mock.zahteviZa(MESTO, 'PUT').map(z => z.telo)).toEqual([
      { ucionicaId: 1, red: 1, kolona: 1, potvrdi: false }, { ucionicaId: 1, red: 1, kolona: 1, potvrdi: false },
    ]);
  });

  test('dorada: u traci samo ušli; ko uđe između dva osvežavanja dobija ponudu „Gde sedi?“ (Tabela i Učionica)', async ({ page, mock }) => {
    test.slow();
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-primerak]').first()).toBeVisible();
    await expect(page.locator('[data-ponuda-kutija]')).toHaveCount(0);

    // Tabela: Ana uđe, pop-up u uglu sa malom mrežom; fokus ostaje gde je bio
    await page.locator('[data-izlazili]').focus();
    mock.online.usaoStudent(id);
    const kutija = page.locator('[data-ponuda-kutija]');
    await expect(kutija).toBeVisible({ timeout: 10_000 });
    await expect(kutija).toContainText('Gde sedi?');
    await expect(page.locator('[data-izlazili]')).toBeFocused();
    await bezOzbiljnihKrsenja(page);
    await kutija.locator('[data-ponuda-mesto="1-2"]').click();
    await expect(kutija).toHaveCount(0);
    expect(mock.zahteviZa(MESTO, 'PUT').map(z => z.telo)).toEqual([{ ucionicaId: 1, red: 1, kolona: 2, potvrdi: false }]);
    expect(mock.online.mestoStudenta(id)).toMatchObject({ ucionicaId: 1, red: 1, kolona: 2 });
    await page.locator('[data-prikaz-ucionica]').click();
    await expect(page.locator('[data-mesto="1-2"][data-student="1"]')).toBeVisible();
    // traka: samo ušli (Ana ima mesto, ostali nisu ušli)
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    await expect(page.locator('[data-nerasporedjeni]')).toContainText('Svi koji su ušli imaju mesto.');
  });

  test('dorada: u prikazu Učionica novi je „novo“ na vrhu trake, prazna mesta su cilj za jedan klik (noć, axe)', async ({ page, mock }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: 'dark' });
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-mesto]').first()).toBeVisible();
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    mock.online.usaoStudent(id);
    await expect(page.locator('[data-nerasp][data-novo]')).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('[data-ponuda] [role="status"]')).toContainText('Gde sedi?');
    await expect(page.locator('[data-cilj]')).toHaveCount(15);
    await bezOzbiljnihKrsenja(page);
    await page.locator('[data-cilj][data-mesto="2-1"]').click();
    await expect(page.locator('[data-mesto="2-1"][data-student="1"]')).toBeVisible();
    await expect(page.locator('[data-cilj]')).toHaveCount(0);
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    expect(mock.online.mestoStudenta(id)).toMatchObject({ ucionicaId: 1, red: 2, kolona: 1 });
  });

  test('telefon 360 × 740: „ko je ovde?“ je donji list; mesto sačuvano, a potvrda nije (`potvrda.greska`): poruka, pa „Potvrdi indeks“ sa kartice', async ({ page, mock }) => {
    test.slow();
    await page.setViewportSize({ width: 360, height: 740 });
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.usaoStudent(id);
    // server je upisao mesto, a potvrda posle upisa nije uspela (5.1 korak 10)
    mock.online.greskaPotvrdeMesta = 'Potvrda posle završetka testa traži napomenu.';
    await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-nerasp="1"]')).toBeVisible();

    await page.locator('[data-mesto="1-2"]').click();
    const koJeOvde = page.locator('mat-dialog-container').filter({ has: page.locator('[data-ko-je-ovde="1-2"]') });
    await expect(koJeOvde).toBeVisible();
    await donjiList(page);
    // tap na red smešta i traži potvrdu indeksa (test traži potvrdu, indeks čeka)
    await koJeOvde.locator('[data-kandidat="1"] [data-izaberi]').click();
    await expect(page.locator('.snackbar-greska')).toContainText('Mesto je sačuvano; indeks nije potvrđen: Potvrda posle završetka testa traži napomenu.');
    await expect(koJeOvde).toHaveCount(0);
    const mesto = page.locator('[data-mesto="1-2"][data-student="1"]');
    await expect(mesto).toBeVisible();
    // kartica sa nepotvrđenim indeksom: naziv za čitač i vidljiva oznaka (na telefonu je to i samo čip „!“, ali uvek sa klasom `.ceka`)
    await expect(mesto.locator('.kartica')).toHaveAttribute('aria-label', /indeks nije potvrđen/);
    await expect(mesto.locator('.kartica .ceka').first()).toBeVisible();
    await expect(page.locator('[data-nerasp]')).toHaveCount(0);
    expect(mock.zahteviZa(MESTO, 'PUT').map(z => z.telo)).toEqual([{ ucionicaId: 1, red: 1, kolona: 2, potvrdi: true }]);
    expect(mock.online.mestoStudenta(id)).toMatchObject({ ucionicaId: 1, red: 1, kolona: 2 });
    expect(mock.online.primerakStudenta(id)!.identitetPotvrdjen).toBeNull();
    expect(mock.zahteviZa(IDENTITET, 'POST')).toHaveLength(0);
    await page.locator('.snackbar-greska').getByRole('button', { name: 'Zatvori' }).click();
    await expect(page.locator('.snackbar-greska')).toHaveCount(0);

    // kartica sa nepotvrđenim indeksom -> donji list -> „Potvrdi indeks“ (jedan test: bez broja testova)
    await mesto.locator('.kartica').click();
    const kartica = page.locator('mat-dialog-container').filter({ has: page.locator('[data-zatvori-karticu]') });
    await expect(kartica).toBeVisible();
    await donjiList(page);
    const potvrdi = kartica.locator('[data-radnja="potvrdi"]');
    await expect(potvrdi).toHaveText('Potvrdi indeks');
    // mera tek kad se završi animacija otvaranja (dijalog je dotad umanjen)
    await bezAnimacija(page);
    expect((await potvrdi.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await potvrdi.click();
    await expect.poll(() => mock.zahteviZa(IDENTITET, 'POST').length).toBe(1);
    await expect(potvrdi).toHaveCount(0);
    await expect(kartica.locator('[data-identitet]')).toHaveText(/^Indeks potvrđen/);
    expect(mock.online.primerakStudenta(id)!.identitetPotvrdjen).not.toBeNull();
    await kartica.locator('[data-zatvori-karticu]').click();
    await expect(kartica).toHaveCount(0);
    await expect(mesto.locator('.kartica')).toBeFocused();
    await expect(mesto.locator('.kartica')).not.toHaveAttribute('aria-label', /nije potvrđen/);
  });
});

test.describe('online test: Učionica jednog testa, prihvatanje kompaktne kartice', () => {
  for (const ekran of [{ width: 1280, height: 720 }, { width: 360, height: 740 }] as const) {
    test(`${ekran.width} × ${ekran.height}: najgora kartica ima jedan red testa, ćelija 9.5rem, ništa odsečeno`, async ({ page, mock }) => {
      test.slow();
      await page.setViewportSize(ekran);
      // Aleksandra ima primerak na sva četiri testa istog dana; konzola jednog testa crta samo njen red tog testa
      const k = mock.online.najgoraKartica({ ...tipoviKolokvijuma(mock.podaci), ...studentiNajgoreKartice(mock.podaci), n: 4 });
      await page.addInitScript(() => localStorage.setItem('gfs.konzola-prikaz.v1', 'ucionica'));
      await page.goto(`testovi/${k.teorija1010}`);
      await page.locator('[data-tab="uzivo"]').click();
      const mesto = page.locator(`[data-mesto="${k.red}-${k.kolona}"][data-student="${k.aleksandra}"]`);
      await expect(mesto).toBeVisible();
      await expect(mesto.locator('[data-red]')).toHaveCount(1);
      await expect(mesto.locator('.ostali')).toHaveCount(0);
      await sacekajIzgled(page, mesto);
      const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
      expect((await mesto.boundingBox())!.height).toBeCloseTo(9.5 * rem, 0);
      const ishod = await proveriKarticu(mesto, 1);
      expect(ishod.problemi, `${ishod.klase}, ćelija ${ishod.visina} × ${ishod.sirina}`).toEqual([]);
    });
  }
});
