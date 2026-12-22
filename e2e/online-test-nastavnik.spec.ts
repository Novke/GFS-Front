import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixture';
import type { MockApi } from './mock-api';
import { MockOnlineTestovi, NOVA_PODESAVANJA } from './mock-online-testovi';

/*
 * Online test, strana nastavnika (plan online testova 4 i 6, spec 7-14): šabloni (spisak, editor sa izvorima iz banke namene
 * TEST i živom proverom kandidata), „Nov test“ -> Online -> „Generiši“, priprema, tok (Otvori ulaz sa kodom, Pokreni, Završi
 * smenu), konzola, rezultati, pregled po zadacima i objava sa „Pokaži tačne odgovore“, projektor bez imena.
 */

/** Banka namene TEST (fikstura banke ima samo PREDAVANJE): jedna tema sa dva tipa. */
/** Material select: otvori panel i klikni opciju po `data-vrednost`. */
async function izaberi(page: Page, izbor: Locator, vrednost: string): Promise<void> {
  await expect(page.locator('.mat-mdc-select-panel')).toHaveCount(0);
  await izbor.click();
  await page.locator(`mat-option[data-vrednost="${vrednost}"]`).click();
  await expect(page.locator('.mat-mdc-select-panel')).toHaveCount(0);
}

function bankaTesta(mock: MockApi): void {
  mock.na('GET', 'banka/stablo', (z, _p, dalje) => {
    if (z.query.get('namena') !== 'TEST') return dalje();
    const tip = (id: number, naziv: string) => ({
      id, naziv, opis: null, tezina: null, uputstvo: null, roditeljId: 100, rb: id, list: true, brojAktivnih: 6, brojNacrta: 0,
      iskljucena: false, deca: [],
    });
    return {
      telo: [{
        id: 100, naziv: 'Konverzije brojeva', opis: null, tezina: null, uputstvo: null, roditeljId: null, rb: 1, list: false,
        brojAktivnih: 12, brojNacrta: 0, iskljucena: false, deca: [tip(2, '2 → 10'), tip(3, '16 → 2')],
      }],
    };
  });
}

/**
 * Ljuska skroluje `mat-sidenav-content`, ne prozor, pa `window.scrollTo` tu ne radi ništa. Posle skupljanja sadržaja
 * skrol ostaje na kraju, a koliko je dugme ispod lepljive trake zavisi od visine sadržaja u tom trenutku; axe
 * (`target-size`) tada broji traku kao zaklon. Zato se strana pre provere vraća na vrh i čeka da se skrol smiri.
 */
async function naVrh(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector('mat-sidenav-content')?.scrollTo(0, 0);
  });
  await expect.poll(() => page.evaluate(() => (document.querySelector('mat-sidenav-content')?.scrollTop ?? 0) + window.scrollY)).toBe(0);
}

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  await naVrh(page);
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  const rezultat = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
}

test.describe('online test: nastavnik', () => {
  test('šablon: nov šablon sa izvorom iz banke, kandidati iz provere, čuvanje i spisak', async ({ page, mock }) => {
    bankaTesta(mock);
    await page.goto('testovi/sabloni?predmet=1');
    await expect(page.locator('[data-sablon]')).toHaveCount(1);
    await page.locator('[data-nov-sablon]').click();
    await expect(page).toHaveURL(/\/testovi\/sabloni\/novo\?predmet=1$/);
    await page.locator('[data-naziv]').fill('Kolokvijum 2 – online');
    await page.locator('[data-naziv-stavke]').first().fill('Konverzije');
    // N3: nov red ima „isti tip“ uključen, sa natpisom koji kaže šta radi
    const istiTip = page.locator('[data-isti-tip]').first();
    await expect(istiTip).toContainText('Sve grupe dobijaju isti tip zadatka');
    await expect(istiTip.getByRole('checkbox')).toBeChecked();
    await page.locator('[data-dodaj-izvor]').first().click();
    const dijalog = page.getByRole('dialog');
    await dijalog.locator('[data-cvor="2"]').click();
    await dijalog.locator('[data-potvrdi-izvore]').click();
    await expect(page.locator('[data-kandidati]').first()).toContainText('Kandidata: 6', { timeout: 5_000 });
    expect(mock.zahteviZa('sabloni-testa/provera', 'POST').length).toBeGreaterThan(0);
    await page.locator('[data-sacuvaj-sablon]').click();
    await expect(page).toHaveURL(/\/testovi\/sabloni\/\d+$/);
    const sacuvan = mock.zahteviZa('sabloni-testa', 'POST').at(-1)!.telo as { naziv: string; stavke: { izvori: number[]; istiTip: boolean }[] };
    expect(sacuvan.naziv).toBe('Kolokvijum 2 – online');
    expect(sacuvan.stavke[0].izvori).toEqual([2]);
    expect(sacuvan.stavke[0].istiTip).toBe(true);
    await page.goto('testovi/sabloni?predmet=1');
    await expect(page.locator('[data-sablon]')).toHaveCount(2);
  });

  test('N7: izbor šablona postavlja njegov tip; tip izabran rukom bez svojih šablona zadržava šablon', async ({ page, mock }) => {
    // drugi, noviji šablon drugog tipa; i tip „Popravni“ bez sopstvenih šablona
    mock.online.sabloni.push({ ...mock.online.sabloni[0], id: 2, tipTestaId: 2, naziv: 'Kolokvijum 2 – online', izmenjeno: '2026-11-25T10:00:00' });
    mock.podaci.tipoviTesta.push({ id: 4, naziv: 'Popravni', predmetId: 1, aktivan: true });
    await page.goto('testovi/novo?predmet=1&grupa=1');
    const sablon = page.locator('[data-o-sablon]');
    const tip = page.locator('[data-o-tip]');
    // otvara se na najnovijem šablonu, sa njegovim tipom
    await expect(sablon).toHaveAttribute('data-vrednost', '2');
    await expect(tip).toHaveAttribute('data-vrednost', '2');
    // drugi šablon nosi svoj tip
    await izaberi(page, sablon, '1');
    await expect(tip).toHaveAttribute('data-vrednost', '1');
    // tip bez svojih šablona: šablon ostaje
    await izaberi(page, tip, '4');
    await expect(tip).toHaveAttribute('data-vrednost', '4');
    await expect(sablon).toHaveAttribute('data-vrednost', '1');
    // tip sa svojim šablonom: prelazi na njegov najnoviji, tip ostaje izabran (bez petlje)
    await izaberi(page, tip, '2');
    await expect(sablon).toHaveAttribute('data-vrednost', '2');
    await expect(tip).toHaveAttribute('data-vrednost', '2');
    await izaberi(page, sablon, '1');
    await expect(tip).toHaveAttribute('data-vrednost', '1');
    await expect(page.locator('[data-o-studenti] [data-o-student]').first()).toBeVisible();
    await page.locator('[data-generisi]').click();
    await expect(page).toHaveURL(/\/testovi\/\d+$/);
    const cmd = mock.zahteviZa('test/online', 'POST').at(-1)!.telo as { sablonId: number; tipTestaId: number };
    expect(cmd).toMatchObject({ sablonId: 1, tipTestaId: 1 });
  });

  test('Nov test -> Online -> Generiši; priprema, ulaz sa kodom, Pokreni, konzola, Završi smenu, rezultati, objava', async ({ page, mock }) => {
    test.slow();
    await page.goto('testovi/novo?predmet=1&grupa=1');
    // online je podrazumevan: „Na papiru“ upisuje ?nacin=papir, povratak na Online ga briše
    await expect(page.locator('[data-online-forma]')).toBeVisible();
    await page.locator('[data-nacin-papir]').click();
    await expect(page).toHaveURL(/nacin=papir/);
    await page.locator('[data-nacin-online]').click();
    await expect(page).not.toHaveURL(/nacin=/);
    await expect(page.locator('[data-o-sablon]')).toHaveAttribute('data-vrednost', '1');
    await expect(page.locator('[data-o-studenti] [data-o-student]').first()).toBeVisible();
    await page.locator('[data-generisi]').click();
    await expect(page).toHaveURL(/\/testovi\/\d+$/);
    const id = Number(new URL(page.url()).pathname.split('/').pop());
    const cmd = mock.zahteviZa('test/online', 'POST').at(-1)!.telo as { sablonId: number; grupaId: number; studentIds: number[] };
    expect(cmd).toMatchObject({ sablonId: 1, grupaId: 1 });
    expect(cmd.studentIds.length).toBeGreaterThan(0);

    // priprema: izbor po grupi testa sa slikom zadatka
    await expect(page.locator('[data-tab="priprema"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-grupa-testa]').first()).toBeVisible();

    // ulaz sa kodom, pa Pokreni (potvrda)
    await page.locator('[data-sa-kodom]').click();
    await page.locator('[data-otvori-ulaz]').click();
    await expect(page.locator('[data-ulazni-kod]')).toContainText(MockOnlineTestovi.KOD_ULAZA);
    await page.locator('[data-pokreni]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Pokreni' }).click();
    await expect(page.locator('[data-zavrsi-smenu]')).toBeVisible();

    // konzola: student predao, prepisivao se upisuje
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    await page.locator('[data-tab="uzivo"]').click();
    await expect(page.locator('[data-primerak]').first()).toBeVisible();
    await expect(page.locator('[data-zbir]')).toContainText('1', { timeout: 6_000 });
    await page.locator('[data-prepisivao]').first().click();
    await expect.poll(() => mock.zahteviZa(/^test\/\d+\/online\/primerci\/\d+\/prepisivao$/, 'PATCH').length).toBe(1);

    await page.locator('[data-zavrsi-smenu]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Završi smenu' }).click();
    await expect(page.locator('[data-tab="studenti"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-rezultat-studenta]').first()).toBeVisible();

    // poravnanje: naslov i ćelija kolone zadatka i „Ukupno“ imaju isti text-align (centrirano)
    const poravnanja = await page.locator('table.tabela').first().evaluate(t => {
      const zaglavlja = Array.from(t.querySelectorAll('thead th'));
      const red = t.querySelector('tbody tr');
      const celije = red ? Array.from(red.children) : [];
      return zaglavlja.map((th, i) => ({ naziv: th.textContent?.trim() ?? '', th: getComputedStyle(th).textAlign, td: celije[i] ? getComputedStyle(celije[i]).textAlign : null }));
    });
    const brojne = poravnanja.filter(p => /^\d+$/.test(p.naziv) || p.naziv === 'Ukupno');
    expect(brojne.length).toBeGreaterThan(1);
    for (const p of brojne) { expect(p.th, p.naziv).toBe('center'); expect(p.td, p.naziv).toBe('center'); }

    // po zadacima: obe varijante sa grupama odgovora
    await page.locator('[data-tab="zadaci"]').click();
    await expect(page.locator('[data-varijanta-odgovora]')).toHaveCount(2);

    // objava sa tačnim odgovorima
    await page.locator('[data-tacni] input, input[data-tacni]').first().check();
    await page.locator('[data-objavi]').click();
    await expect(page.getByRole('alertdialog')).toContainText('tačne vrednosti i rešenja');
    await page.getByRole('alertdialog').getByRole('button', { name: 'Objavi' }).click();
    await expect.poll(() => mock.zahteviZa(`test/${id}/objava`, 'POST').at(-1)?.telo).toEqual({ tacni: true });
  });

  test('projektor: vreme za rad (od ulaska), adresa /r i ulazni kod, „Predalo X od Y“, bez imena', async ({ page, mock }) => {
    const id = mock.online.napravi('U_TOKU', { ulazniKod: MockOnlineTestovi.KOD_ULAZA });
    mock.online.predaoStudent(id, { 1: '13' });
    await page.goto(`testovi/${id}/projektor`);
    // individualno vreme: nema zajedničkog sata koji odbrojava, nego trajanje i „preostalo je na tvom ekranu“
    await expect(page.locator('[data-sat]')).toHaveText('45 min');
    await expect(page.locator('[data-napomena-vremena]')).toContainText('od ulaska');
    await expect(page.locator('[data-adresa]')).toContainText('/r');
    await expect(page.locator('[data-ulazni-kod]')).toContainText(MockOnlineTestovi.KOD_ULAZA);
    await expect(page.locator('[data-predalo]')).toContainText('Predalo 1 od 4');
    await expect(page.locator('[data-projektor-testa]')).not.toContainText('Primerović');
  });

  test('student za računarom koji bira test: konzola piše „Na računaru, bira test“, a kad počne, „Radi“', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    mock.podaci.nalogStudenta.nacin = 'RACUNAR';
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    const red = page.locator(`[data-primerak="${mock.online.primerakStudenta(id)!.primerakId}"]`);
    await expect(red).toContainText('Na računaru, bira test');
    await expect(page.getByText('Na računaru, bira test')).toHaveCount(1);
    await bezOzbiljnihKrsenja(page);
    mock.online.usaoStudent(id);
    await expect(red).toContainText('Radi', { timeout: 8_000 });
    await expect(red).not.toContainText('bira test');
  });

  test('dorada 4.12.: konzola na telefonu (360 px): čekaju potvrdu, Potvrdi -> ✓ hh:mm -> Povuci, meni reda, prijava računara', async ({ page, mock }) => {
    test.slow();
    await page.setViewportSize({ width: 360, height: 740 });
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.predaoStudent(id, { 1: '13', 2: 2 });
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    const red = page.locator(`[data-primerak="${mock.online.primerakStudenta(id)!.primerakId}"]`);
    await expect(red).toContainText('GD1');
    await expect(page.locator('[data-cekaju-potvrdu]')).toHaveText(/Čekaju potvrdu: 1/);
    // na 360 px: ime, indeks, stanje i Potvrdi; ostalo u meniju reda; strana se ne širi
    await expect(red.locator('[data-potvrdi-identitet]')).toBeVisible();
    await expect(red.locator('[data-prepisivao]')).toBeHidden();
    await expect(red.locator('[data-meni-reda]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // N5: spisak je prvi, „Potvrdi“ se vidi na prvom ekranu; podešavanja su ispod spiska i skupljena
    await naVrh(page);
    const potvrdi = await red.locator('[data-potvrdi-identitet]').boundingBox();
    expect(potvrdi!.y + potvrdi!.height).toBeLessThanOrEqual(740);
    const sklopljena = page.locator('[data-podesavanja-sklopljena]');
    await expect(sklopljena).not.toHaveAttribute('open');
    await expect(sklopljena.locator('[data-prikaz-poena]')).toBeHidden();
    expect((await sklopljena.boundingBox())!.y).toBeGreaterThan(potvrdi!.y);
    await sklopljena.locator('summary').click();
    await expect(sklopljena.locator('[data-prikaz-poena]')).toBeVisible();
    await sklopljena.locator('summary').click();

    // filter „Čekaju potvrdu“: samo onaj ko je ušao a nije potvrđen
    await page.locator('[data-cekaju-potvrdu]').click();
    await expect(page.locator('[data-primerak]')).toHaveCount(1);
    await page.locator('[data-cekaju-potvrdu]').click();

    await red.locator('[data-potvrdi-identitet]').click();
    await expect(red.locator('[data-potvrdjen]')).toHaveText(/✓ \d\d:\d\d/);
    await expect(page.locator('[data-cekaju-potvrdu]')).toHaveText(/Čekaju potvrdu: 0/);
    expect(mock.zahteviZa(/^test\/\d+\/online\/primerci\/\d+\/identitet$/, 'POST').at(-1)!.telo).toEqual({ potvrdjen: true, napomena: null });
    await red.locator('[data-potvrdjen]').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Povuci' }).click();
    await expect(red.locator('[data-potvrdi-identitet]')).toBeVisible();

    // meni reda: radnje koje na širokom ekranu stoje u redu
    await red.locator('[data-meni-reda]').click();
    await expect(page.getByRole('menuitem', { name: 'Označi „prepisivao“' })).toBeVisible();
    await page.keyboard.press('Escape');

    // student bez telefona: nastavnik upiše broj sa /r; pogrešan broj ostaje u dijalogu
    mock.online.zahtev = { stanje: 'CEKA', broj: MockOnlineTestovi.BROJ_RACUNARA };
    await page.locator('[data-prijavi-racunar]').click();
    const dijalog = page.getByRole('dialog');
    // spisak počinje sa „Izaberi studenta“, ne sa prvim studentom (9.12.2026: prikazan prvi, a „Prijavi“ je tražio izbor)
    await expect(dijalog.locator('[data-racunar-student]')).toHaveValue('');
    await expect(dijalog.locator('[data-racunar-student] option:checked')).toHaveText('Izaberi studenta');
    await dijalog.locator('[data-racunar-student]').selectOption({ index: 1 });
    await dijalog.locator('[data-racunar-broj]').fill('1111');
    await dijalog.locator('[data-potvrdi]').click();
    await expect(dijalog.locator('[data-racunar-greska]')).toHaveText('Nema računara sa tim brojem. Osveži stranu /r na računaru.');
    await dijalog.locator('[data-racunar-broj]').fill(MockOnlineTestovi.BROJ_RACUNARA);
    await dijalog.locator('[data-potvrdi]').click();
    await expect(dijalog).toHaveCount(0);
    expect(mock.online.racunarOdNastavnika.at(-1)).toMatchObject({ broj: MockOnlineTestovi.BROJ_RACUNARA, identitet: true });
    expect(mock.online.zahtev?.stanje).toBe('ODOBREN');
    await bezOzbiljnihKrsenja(page);
  });

  test('izlasci u konzoli: red narandžast od 10 s ukupno, oznaka istaknuta, „Izlazili: N“ filtrira', async ({ page, mock }) => {
    const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
    mock.online.izasaoStudent(id, 4);
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="uzivo"]').click();
    const red = page.locator(`[data-primerak="${mock.online.primerakStudenta(id)!.primerakId}"]`);
    await expect(red.locator('[data-napustanja]')).toHaveText('izašao 1× (4 s)');
    await expect(red).not.toHaveAttribute('data-dugo-izlazio');
    await expect(page.locator('[data-izlazili]')).toHaveText(/Izlazili: 1/);
    mock.online.izasaoStudent(id, 7);
    await expect(red).toHaveAttribute('data-dugo-izlazio', 'true', { timeout: 8_000 });
    await expect(red.locator('[data-napustanja]')).toHaveText('⚠ izašao 2× (11 s)');
    // ćelija „Znaci“ je obična ćelija tabele: iste visine i vrha kao red (flex je na unutrašnjem div-u)
    const celija = await red.locator('td[data-znaci]').evaluate(td => {
      const r = td.getBoundingClientRect();
      const t = td.parentElement!.getBoundingClientRect();
      return { display: getComputedStyle(td).display, visina: Math.round(r.height), red: Math.round(t.height), vrh: Math.round(r.top - t.top) };
    });
    expect(celija).toEqual({ display: 'table-cell', visina: celija.red, red: celija.red, vrh: 0 });
    const ukupno = await page.locator('[data-primerak]').count();
    await page.locator('[data-izlazili]').click();
    await expect(page.locator('[data-izlazili]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-primerak]')).toHaveCount(1);
    // „Čekaju potvrdu“ i „Izlazili“ su jedan filter: drugi uključen gasi prvi
    await page.locator('[data-cekaju-potvrdu]').click();
    await expect(page.locator('[data-izlazili]')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('[data-cekaju-potvrdu]').click();
    await expect(page.locator('[data-primerak]')).toHaveCount(ukupno);
  });

  test('dorada 4.12.: „Šta student vidi“ i „Ko sme da radi test“ menjaju se odmah na testu', async ({ page, mock }) => {
    const id = mock.online.napravi('ZAVRSEN', {}, NOVA_PODESAVANJA);
    await page.goto(`testovi/${id}`);
    await page.locator('[data-tab="priprema"]').click();
    await page.locator('[data-prikaz-na-objavi]').click();
    await expect.poll(() => mock.zahteviZa(`test/${id}/online/podesavanja`, 'PATCH').at(-1)?.telo).toEqual({ prikazPoena: 'NA_OBJAVI' });
    await page.locator('[data-samo-racunar] input').uncheck();
    await expect.poll(() => mock.zahteviZa(`test/${id}/online/podesavanja`, 'PATCH').at(-1)?.telo).toEqual({ samoRacunar: false });
    await expect(page.locator('[data-samo-racunar] input')).not.toBeChecked();
  });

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

  for (const rezim of ['dan', 'noc'] as const) {
    test(`native spisak (${rezim}): opcije studenta u „Prijavi računar umesto studenta“ čitljive (pozadina i tekst iz tokena)`, async ({ page, mock }) => {
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      const id = mock.online.napravi('U_TOKU', {}, NOVA_PODESAVANJA);
      await page.goto(`testovi/${id}`);
      await page.locator('[data-tab="uzivo"]').click();
      await page.locator('[data-prijavi-racunar]').click();
      const opcije = page.getByRole('dialog').locator('[data-racunar-student] option');
      await expect(opcije.nth(1)).toBeAttached();
      const boje = await opcije.evaluateAll(os => os.map(o => {
        const st = getComputedStyle(o);
        return { tekst: st.color, pozadina: st.backgroundColor, iskljucena: (o as HTMLOptionElement).disabled };
      }));
      for (const b of boje) {
        // pozadina spiska ne sme biti providna (tada je boji browser, noću skoro crno) i tekst mora da se čita na njoj
        expect(b.pozadina).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
        expect(kontrast(b.tekst, b.pozadina), JSON.stringify(b)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  for (const rezim of ['dan', 'noc'] as const) {
    test(`axe (${rezim}): šabloni, editor, nov online test, test (priprema, uživo, studenti, po zadacima)`, async ({ page, mock }) => {
      test.slow();
      bankaTesta(mock);
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      await page.goto('testovi/sabloni?predmet=1');
      await expect(page.locator('[data-sablon]')).toHaveCount(1);
      await bezOzbiljnihKrsenja(page);
      await page.goto('testovi/sabloni/1');
      await expect(page.locator('[data-kandidati]').first()).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      await page.goto('testovi/novo?predmet=1&grupa=1&nacin=online');
      await expect(page.locator('[data-o-student]').first()).toBeVisible();
      await bezOzbiljnihKrsenja(page);
      const id = mock.online.napravi('U_TOKU');
      mock.online.predaoStudent(id, { 1: '13', 2: 1 });
      mock.online.izasaoStudent(id, 15); // narandžast red i istaknuta oznaka u axe proveri (dan i noć)
      await page.goto(`testovi/${id}`);
      for (const [tab, znak] of [['priprema', '[data-grupa-testa]'], ['uzivo', '[data-primerak]'], ['studenti', '[data-rezultat-studenta]'],
        ['zadaci', '[data-varijanta-odgovora]']] as const) {
        await page.locator(`[data-tab="${tab}"]`).click();
        await expect(page.locator(znak).first()).toBeVisible();
        await bezOzbiljnihKrsenja(page);
      }
    });
  }
});
