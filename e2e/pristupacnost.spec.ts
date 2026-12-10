import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { posleOtvaranjaDijaloga } from './dijalog';
import { expect, test } from './fixture';
import { napraviPdf } from './fixtures/pdf-fabrika';
import { lazniBroker } from './lazni-stomp';
import { IZVORI_TEKSTA, OPCIJE_SA_FORMULOM, SPREMNIH_FORMULA, TEKST_SA_FORMULOM, pitanjeSaFormulom } from './mock-izvodjenje';
import { pomeriDan } from './mock-raspored';
import { uzorakPptx } from './pptx-uzorak';
import { budanEkranStub, nastavnickiBroker } from './uzivo-nastavnik';

/** Token otvorene sesije iz `fixtures/onboarding.json` (izmišljen). */
const TOKEN = 'e2eTokenZaUpis_0123456789abcdefg';

/** Stranice iz brief-a i element koji znači da je sadržaj učitan (ne skeleton). */
const STRANICE: { putanja: string; spremno: (page: Page) => ReturnType<Page['locator']>; pripremi?: (page: Page) => Promise<void> }[] = [
  { putanja: '', spremno: p => p.getByRole('heading', { name: 'Čeka na tebe' }) },
  { putanja: 'predavanja', spremno: p => p.getByRole('region', { name: 'Lista predavanja' }).locator('tbody tr').first() },
  { putanja: 'predavanja/1', spremno: p => p.locator('app-studentska-plocica').first() },
  { putanja: 'testovi/1', spremno: p => p.locator('tbody tr').first() },
  { putanja: 'grupe/1/studenti', spremno: p => p.locator('tbody tr').first() },
  // kartica studenta sa sekcijom "Nalog" (uređaji i Moodle) i student bez mejla (objašnjenje, onemogućeno "Pošalji kod")
  { putanja: 'studenti/1', spremno: p => p.locator('[data-nalog] [data-uredjaj]').first() },
  { putanja: 'studenti/2', spremno: p => p.locator('[data-nalog] [data-bez-mejla]') },
  // lista prezentacija sa pločicama (broj vežbe, znak vrste)
  { putanja: 'prezentacije', spremno: p => p.locator('tr[data-prezentacija] app-plocica-prezentacije').first() },
  // editor prezentacije sa izabranim PLATNO slajdom (izbor drugog slajda u listi; platno je uvek dnevnih boja)
  {
    putanja: 'prezentacije/5',
    spremno: p => p.locator('.uz-ep-platno [data-sloj="naslov"]'),
    pripremi: async p => {
      await p.getByRole('button', { name: /^2\s/ }).click();
      // sličica INFO slajda (sa linkom u markdown-u) je lenja (`@defer (on viewport)`): skenira se tek kad je iscrtana
      await expect(p.locator('.uz-ed-slicica a')).toHaveCount(1);
      await expect(p.locator('[data-oznaka="gfs-editor-platna"]')).toBeVisible();
    },
  },
  { putanja: `upis/${TOKEN}`, spremno: p => p.getByRole('button', { name: 'Pošalji' }) },
  // prijava nastavnika (bez ljuske; nastavnik je u moku prijavljen, a stranica ionako ne pita za sesiju)
  { putanja: 'prijava?nazad=studenti', spremno: p => p.getByRole('button', { name: 'Prijavi se' }) },
  // podešavanja -> Moodle: registracije (aktivna i isključena), vrednosti sa "Kopiraj", uputstvo
  { putanja: 'podesavanja/moodle', spremno: p => p.locator('[data-vrednosti] code').first() },
  // podešavanja -> Uživo: prekidač ranijih crteža (crtanje u izvođenju)
  { putanja: 'podesavanja/uzivo', spremno: p => p.locator('[data-ranije-crteze]') },
  // banka zadataka: list sa karticama (i greškom rendera), ispod stabla isključene teme i Klodove serije; unutrašnji čvor sa
  // zbirom; Klodova grupa (bedž "Klod: N", oznake "Claude", prigušen isključen čvor u stablu)
  { putanja: 'banka?predmet=1', spremno: p => p.locator('app-varijanta-kartica').first() },
  { putanja: 'banka?predmet=1&grupa=1', spremno: p => p.locator('[data-zbir]') },
  { putanja: 'banka?predmet=1&grupa=4', spremno: p => p.locator('app-serije [data-serija]') },
  // detalj grupe: list sa poljem BROJ (tip zaključan aktivnom varijantom) i karticama, list sa poljima TEKST i JEDAN_TACAN,
  // unutrašnji čvor (samo naziv i opis)
  { putanja: 'banka/grupe/2', spremno: p => p.locator('app-varijanta-kartica').first() },
  { putanja: 'banka/grupe/3', spremno: p => p.locator('app-polja-editor input[data-opcija]').first() },
  { putanja: 'banka/grupe/1', spremno: p => p.locator('textarea[data-opis]') },
  // isključena grupa: oznaka "Isključeno" i "Uključi" u zaglavlju
  { putanja: 'banka/grupe/5', spremno: p => p.locator('[data-iskljuceno]') },
  // pregled nacrta: traka napretka i radnje, Klodova kopija (render, odgovori) sa originalom pored; ručni nacrt sa greškom
  // rendera i onemogućenim "Odobri" (13, drugi redom nastanka, zato `od`); kraj liste
  { putanja: 'banka/pregled?serija=uvoz-kol1-2024', spremno: p => p.locator('[data-original] img').first() },
  { putanja: 'banka/pregled?predmet=1&izvor=RUCNO&od=13', spremno: p => p.locator('[data-nacrt] .bk-pn-greska') },
  { putanja: 'banka/pregled?predmet=1&nivo=2', spremno: p => p.locator('[data-filter-nivo]') },
  { putanja: 'banka/pregled?predmet=2', spremno: p => p.locator('[data-kraj]') },
  // editor varijante: nova (šta nedostaje), sačuvana greška rendera (istaknuta linija, poruka u pregledu), živi pregled sa
  // poljima TEKST (čipovi) i JEDAN_TACAN (radio)
  { putanja: 'banka/varijante/nova?grupa=2', spremno: p => p.locator('[data-nedostaje]') },
  { putanja: 'banka/varijante/13', spremno: p => p.locator('#bk-ve-greska-tekst') },
  { putanja: 'banka/varijante/14', spremno: p => p.getByRole('img', { name: 'Pregled: Zadatak' }) },
];

const OZNAKE = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

/** Serious/critical kršenja axe-a (cela stranica ili samo `ukljuci`), sa prvih 5 elemenata svakog. */
async function ozbiljnaKrsenja(page: Page, ukljuci?: string) {
  const axe = new AxeBuilder({ page }).withTags(OZNAKE);
  const rezultat = await (ukljuci ? axe.include(ukljuci) : axe).analyze();
  return rezultat.violations
    .filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => ({ pravilo: v.id, uticaj: v.impact, opis: v.help, elementi: v.nodes.map(n => n.target.join(' ')).slice(0, 5) }));
}

for (const rezim of ['dan', 'noc'] as const) {
  test.describe(`pristupačnost (axe), režim ${rezim}`, () => {
    // režim "Sistem" (podrazumevan) prati prefers-color-scheme pregledača
    test.use({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });

    for (const s of STRANICE) {
      test(`/${s.putanja}: bez serious/critical kršenja`, async ({ page }) => {
        await page.goto(s.putanja || './');
        await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
        await s.pripremi?.(page);
        await expect(s.spremno(page)).toBeVisible();
        await page.waitForLoadState('networkidle');

        expect(await ozbiljnaKrsenja(page), `axe: /${s.putanja} (${rezim})`).toEqual([]);
      });
    }

    // Uživo za nastavnika (mok izvođenja + lažni STOMP broker): konzola je uvek svetla, daljinski prati dan/noć (`pratiRezim`).
    // 5a: forma pitanja sa uputstvom i upozorenjem za formule (`--warn`, jedini nov element 5a koji prati noćni režim);
    // nijedan fixture editora nema PITANJE, pa se ovde dodaje (proba recenzenta B4)
    test('/prezentacije/5 (forma pitanja sa upozorenjem za formulu): bez serious/critical kršenja', async ({ page, mock }) => {
      mock.podaci.prezentacije.find(x => x.id === 5)!.slajdovi.push({
        id: 777, rb: 4, tip: 'PITANJE', naslov: null, sadrzaj: null, slika: null, postepeno: false, platno: null, beleske: null,
        pitanje: {
          id: 551, tip: 'JEDAN_TACAN', tekst: 'Koliko je $1011_2$ i $\\nepostoji{x}$?', slika: null, vremeSekunde: null,
          opcije: [{ id: 1, rb: 1, tekst: '$\\nepostoji{y}$', tacna: true }, { id: 2, rb: 2, tekst: '$13$', tacna: false }],
          brojTacno: null, brojOdstupanje: null, odstupanjeTip: null, jedinica: null, tekstPrikaz: null,
          prihvatljiviOdgovori: null, skalaMinOznaka: null, skalaMaxOznaka: null,
        },
      });
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto('prezentacije/5');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      const dugme = page.getByRole('button', { name: /^4\s/ });
      await expect(dugme).toBeEnabled();
      await dugme.click();
      const upozorenja = page.locator('p.uz-ed-upozorenje');
      await expect(upozorenja).toHaveCount(2, { timeout: 15_000 });
      await expect(upozorenja.first()).toContainText('u tekstu pitanja');
      await expect(page.getByText('odmah posle cifre $ ne otvara formulu', { exact: false })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: forma pitanja sa upozorenjem (${rezim})`).toEqual([]);
    });

    // tab Studenti grupe: dijalog "Izvezi studente" (format, razdvajač, polja, pregled)
    test('/grupe/1/studenti (dijalog „Izvezi studente“): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('grupe/1/studenti');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('tbody tr')).toHaveCount(6);
      await page.getByRole('button', { name: 'Izvezi studente' }).click();
      const kontejner = page.locator('mat-dialog-container');
      await posleOtvaranjaDijaloga(page, kontejner);
      await expect(kontejner.locator('[data-pregled]')).toBeVisible();
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: izvoz studenata (${rezim})`).toEqual([]);
    });

    // banka zadataka: dijalozi nove grupe (naziv, težina), premeštanja (radio stablo sa onemogućenim mestima) i preambule
    test('/banka (dijalozi nove grupe, premeštanja i preambule): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('banka?predmet=1');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('app-varijanta-kartica')).toHaveCount(3);
      const kontejner = page.locator('mat-dialog-container');
      const proveri = async (naziv: string) => {
        await expect(kontejner).toBeVisible();
        await posleOtvaranjaDijaloga(page, kontejner);
        expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: ${naziv} (${rezim})`).toEqual([]);
        await page.getByRole('button', { name: 'Odustani' }).click();
        await expect(kontejner).toHaveCount(0);
      };

      await page.getByRole('button', { name: 'Nova grupa' }).click();
      await proveri('nova grupa');
      await page.getByRole('button', { name: 'Radnje za grupu 2 → 10' }).click();
      await page.getByRole('menuitem', { name: 'Premesti u…' }).click();
      await proveri('premesti');
      await page.getByRole('button', { name: 'Podešavanja LaTeX-a' }).click();
      await expect(page.getByRole('textbox', { name: 'Preambula' })).toBeVisible();
      await proveri('preambula');
    });

    // raspored časova (najava odsustva), tri testa da svaki ostane daleko ispod 30 s i na opterećenoj mašini: (1) Početna sa
    // karticom rasporeda i predlogom iz rasporeda i lista perioda, (2) termini sa rasklopljenim najavama (iznad praga) i
    // otkazanim terminom plus dijalog otkazivanja, (3) forma sa porukom provere
    test('raspored (Početna sa rasporedom, /raspored/periodi): bez serious/critical kršenja', async ({ page, mock }) => {
      const { sutra } = mock.raspored.primer();
      [2, 3, 4].forEach(id => mock.raspored.najavaDrugog(id, 31, sutra, 'lični razlog'));
      await page.goto('./');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('[data-raspored-kartica] [data-termin]').first()).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: Početna sa rasporedom (${rezim})`).toEqual([]);

      await page.goto('raspored/periodi');
      await expect(page.locator('[data-raspored]').first()).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: /raspored/periodi (${rezim})`).toEqual([]);
    });

    test('raspored (/raspored/termini sa najavama i otkazanim terminom, dijalog otkazivanja): bez serious/critical kršenja', async ({ page, mock }) => {
      const { sutra, prekosutra } = mock.raspored.primer();
      [2, 3, 4].forEach(id => mock.raspored.najavaDrugog(id, 31, sutra, 'lični razlog'));
      mock.raspored.otkazani.set(`32:${prekosutra}`, 'sednica veća');
      await page.goto('raspored/termini');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      const red = page.locator(`[data-termin="31:${sutra}"]`);
      await red.locator('button[data-broj-najava]').click();
      await expect(red.getByText('lični razlog').first()).toBeVisible();
      await expect(page.locator(`[data-termin="32:${prekosutra}"]`)).toContainText('sednica veća');
      expect(await ozbiljnaKrsenja(page), `axe: /raspored/termini (${rezim})`).toEqual([]);
      await red.getByRole('button', { name: /^Otkaži čas/ }).click();
      await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: dijalog otkazivanja (${rezim})`).toEqual([]);
      await page.getByRole('button', { name: 'Odustani' }).click();
      await expect(page.locator('mat-dialog-container')).toHaveCount(0);
      await page.locator(`[data-termin="32:${prekosutra}"]`).getByRole('button', { name: /^Vrati čas/ }).click();
      await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: dijalog vraćanja (${rezim})`).toEqual([]);
      await page.getByRole('button', { name: 'Odustani' }).click();
      await expect(page.locator('mat-dialog-container')).toHaveCount(0);
    });

    test('raspored (/raspored/3, forma sa porukom provere i upozorenjem o otkazanom času): bez serious/critical kršenja', async ({ page, mock }) => {
      const { sutra } = mock.raspored.primer();
      mock.raspored.otkazani.set(`31:${sutra}`, null);
      await page.goto('raspored/3');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('[data-stavka]')).toHaveCount(3);
      // 08:00 je pre početka svakog termina iz primera (08:15, 10:00, 14:00): forma ređa termine po danu u nedelji, pa koji je
      // prvi zavisi od današnjeg dana (subotom je „sutra“ nedelja, a „prekosutra“ ponedeljak 08:15 dolazi prvi)
      await page.locator('[data-kraj]').first().fill('08:00');
      await page.locator('[data-kraj]').first().blur();
      await expect(page.getByText('Početak mora biti pre kraja.')).toBeVisible();
      await page.locator('[data-vazi-do]').fill(pomeriDan(sutra, -1));
      await expect(page.locator('[data-izgubljena-otkazivanja]')).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
      expect(await ozbiljnaKrsenja(page), `axe: forma rasporeda sa greškom (${rezim})`).toEqual([]);
      // kalendar i lista vremena (iskačući prozori u overlay-u)
      await page.locator('[data-vazi-od-kalendar] button').click();
      await expect(page.locator('mat-calendar')).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
      expect(await ozbiljnaKrsenja(page, '.mat-datepicker-content'), `axe: kalendar (${rezim})`).toEqual([]);
      await page.keyboard.press('Escape');
      await page.locator('[data-pocetak]').first().click();
      await expect(page.getByRole('listbox')).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
      expect(await ozbiljnaKrsenja(page, '.mat-timepicker-panel'), `axe: lista vremena (${rezim})`).toEqual([]);
    });

    // Podešavanja -> Moodle: dijalog registracije sa porukom provere
    test('/podesavanja/moodle (forma registracije sa porukama provere): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('podesavanja/moodle');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('[data-registracija]').first()).toBeVisible();
      await page.getByRole('button', { name: 'Nova registracija' }).first().click();
      const dijalog = page.getByRole('dialog', { name: 'Nova registracija' });
      await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
      await dijalog.getByLabel('Issuer (Platform ID)').fill('http://moodle.example.test');
      await dijalog.getByRole('button', { name: 'Sačuvaj' }).click();
      await expect(dijalog.getByText('Adresa mora da počne sa https://.')).toBeVisible();
      // poruke provere ulaze prelazom providnosti; axe usred prelaza meri slabiji kontrast (povremeni pad u CI-ju)
      await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: forma registracije (${rezim})`).toEqual([]);
    });

    // gornja traka (prijava): lista obaveštenja otvorena ispod zvona (Početna sa karticom "Obaveštenja" iza nje), meni nastavnika
    // i dijalog "Prijavljeni uređaji"
    test('/ (lista obaveštenja otvorena ispod zvona): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('./');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.getByRole('region', { name: 'Obaveštenja' })).toBeVisible();
      await page.locator('app-obavestenja-meni button').click();
      const kontejner = page.locator('mat-dialog-container');
      await expect(kontejner.locator('[data-obavestenje]').first()).toBeVisible();
      await posleOtvaranjaDijaloga(page, kontejner);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: lista obaveštenja (${rezim})`).toEqual([]);
    });

    test('meni nastavnika i dijalog "Prijavljeni uređaji": bez serious/critical kršenja', async ({ page }) => {
      await page.goto('grupe');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await page.getByRole('button', { name: 'Nalog: nastavnik' }).click();
      await expect(page.getByRole('menuitem', { name: 'Odjava' })).toBeVisible();
      expect(await ozbiljnaKrsenja(page, '.mat-mdc-menu-panel'), `axe: meni nastavnika (${rezim})`).toEqual([]);
      await page.getByRole('menuitem', { name: 'Prijavljeni uređaji' }).click();
      const kontejner = page.locator('mat-dialog-container');
      await expect(kontejner.locator('[data-sesija]')).toHaveCount(3);
      await posleOtvaranjaDijaloga(page, kontejner);
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: prijavljeni uređaji (${rezim})`).toEqual([]);
    });

    // prijava na računaru (T21, spec 5.2 i 5.7; projekat je `Desktop Chrome`, pa je ovo računar): kartica „Radiš test u
    // učionici?” iznad forme na /prijava, i ljuska naloga sa tom karticom i trakom „Prijavljen: … · Odjavi se” (KOD sesija)
    test('/prijava sa karticom „Radiš test u učionici?“: bez serious/critical kršenja', async ({ page, mock }) => {
      mock.prijavljen = false;
      mock.testUToku = true;
      await page.goto('prijava');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('[data-test-u-toku]')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Prijavi se' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: /prijava sa karticom testa (${rezim})`).toEqual([]);
    });

    test('ljuska naloga na računaru (kartica testa i traka „Odjavi se“): bez serious/critical kršenja', async ({ page, mock }) => {
      mock.studentPrijavljen = true;
      mock.testUToku = true;
      await page.goto('nalog/pocetna');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('[data-test-u-toku]')).toBeVisible();
      await expect(page.locator('[data-odjava-traka]')).toContainText('zapamćen na ovom računaru');
      await expect(page.getByRole('heading', { level: 2, name: 'Zdravo, Ana!' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: ljuska naloga sa karticom testa i trakom (${rezim})`).toEqual([]);
    });

    // detalj grupe banke: dodato polje daje upozorenje (aktivne varijante postaju nacrti) i poruku provere šeme
    test('/banka/grupe/2 (dodato polje: upozorenje i poruka provere šeme): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('banka/grupe/2');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('app-varijanta-kartica').first()).toBeVisible();
      await page.getByRole('button', { name: 'Dodaj polje' }).click();
      await expect(page.locator('[data-posledice]')).toContainText('Aktivne varijante će postati nacrti');
      // poruka provere stiže kad se izađe iz prazne oznake (sa aria-invalid na njoj)
      await page.keyboard.press('Tab');
      await expect(page.locator('[data-greska-polja]')).toHaveText(/Oznaka polja/);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: detalj grupe sa dodatim poljem (${rezim})`).toEqual([]);
    });

    // 5c: forma INFO slajda sa dugmetom "Pretvori u platno" i potvrda pretvaranja uz gubitke (veza)
    test('/prezentacije/5 (forma INFO sa "Pretvori u platno" i dijalog potvrde): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('prezentacije/5');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      const pretvori = page.getByRole('button', { name: 'Pretvori u platno' });
      await expect(pretvori).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: forma INFO sa dugmetom (${rezim})`).toEqual([]);

      await page.getByRole('textbox', { name: 'Tekst (Markdown)' }).fill('Vidi [vezu](https://primer.rs).');
      await expect(pretvori).toBeEnabled();
      await pretvori.click();
      const dijalog = page.getByRole('alertdialog', { name: 'Pretvoriti slajd u platno?' });
      await expect(dijalog).toContainText('Veze postaju običan tekst');
      // fokus na potvrdi postavlja CDK posle animacije otvaranja (ConfirmDialog, autoFocus '[data-potvrdi]')
      await expect(dijalog.getByRole('button', { name: 'Pretvori' })).toBeFocused();
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: potvrda pretvaranja (${rezim})`).toEqual([]);
      const odustani = dijalog.getByRole('button', { name: 'Odustani' });
      await expect(odustani).toBeEnabled();
      await odustani.click();
      await expect(dijalog).toHaveCount(0);
    });

    // 5e: polja prelaza u formi (Efekat, Smer, Trajanje sa greškom na polju, "Pregledaj prelaz") i dijalog pregleda prelaza
    test('/prezentacije/5 (polja prelaza i dijalog "Pregled prelaza"): bez serious/critical kršenja', async ({ page, mock }) => {
      const p = mock.podaci.prezentacije.find(x => x.id === 5)!;
      p.slajdovi.push({
        id: 54, rb: 4, tip: 'INFO', naslov: 'Zaključak', sadrzaj: 'Sile su u ravnoteži.', slika: null, beleske: null,
        postepeno: false, pitanje: null, platno: null, prelaz: { efekat: 'GURANJE', smer: 'GORE', trajanjeMs: 5000 },
      });
      await page.goto('prezentacije/5');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await page.getByRole('button', { name: /^4\s/ }).click();
      const grupa = page.getByRole('group', { name: 'Prelaz na ovaj slajd' });
      await expect(grupa.getByRole('combobox', { name: 'Smer' })).toContainText('Odozgo');
      // greška na samom polju (crveno, aria-invalid, mat-error) mora da ima kontrast i u noćnom režimu
      const trajanje = grupa.getByRole('textbox', { name: 'Trajanje (s)' });
      await trajanje.fill('9');
      await expect(trajanje).toHaveAttribute('aria-invalid', 'true');
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page, 'app-slajd-forma'), `axe: polja prelaza sa greškom (${rezim})`).toEqual([]);
      await trajanje.fill('5');
      await expect(trajanje).not.toHaveAttribute('aria-invalid', 'true');
      expect(await ozbiljnaKrsenja(page, 'app-slajd-forma'), `axe: polja prelaza (${rezim})`).toEqual([]);

      await grupa.getByRole('button', { name: 'Pregledaj prelaz' }).click();
      const dijalog = page.getByRole('dialog', { name: 'Pregled prelaza' });
      await expect(dijalog.getByRole('button', { name: 'Ponovi' })).toBeFocused();
      // fokus stiže pre kraja animacije otvaranja (afterNextRender), a providan kontejner daje pogrešan kontrast
      await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
      // prelaz od 5 s: odlazni (aria-hidden) i ulazni slajd su oba u dijalogu dok axe radi
      await expect(dijalog.locator('app-slajd-prikaz')).toHaveCount(2);
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: pregled prelaza (${rezim})`).toEqual([]);
      await dijalog.getByRole('button', { name: 'Zatvori' }).click();
      await expect(page.locator('mat-dialog-container')).toHaveCount(0);
    });

    // Klod izmeni otvoren slajd: traka sa bojama upozorenja (`--warn`) i dugmetom "Učitaj ponovo" postoji samo posle 409
    test('/prezentacije/5 (traka Klodove izmene): bez serious/critical kršenja', async ({ page, mock }) => {
      const slajd = mock.podaci.prezentacije.find(x => x.id === 5)!.slajdovi.find(s => s.id === 51)!;
      slajd.verzija = 1;
      await page.goto('prezentacije/5');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      const naslov = page.getByRole('textbox', { name: 'Naslov', exact: true });
      await expect(naslov).toHaveValue('Uvod');
      slajd.verzija = 2;
      await naslov.fill('Moj naslov');
      await expect(page.locator('[data-ucitaj-ponovo]')).toBeVisible();
      expect(await ozbiljnaKrsenja(page, '[data-sukob]'), `axe: traka Klodove izmene (${rezim})`).toEqual([]);
    });

    test('/banka/pregled (dijalog "Odobri sve"): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('banka/pregled?serija=uvoz-kol1-2024');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await page.locator('[data-odobri-sve]').click();
      await expect(page.getByRole('alertdialog', { name: 'Odobri 3 nacrta?' })).toBeVisible();
      await posleOtvaranjaDijaloga(page, page.locator('mat-dialog-container'));
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: dijalog Odobri sve (${rezim})`).toEqual([]);
    });

    // Zadatak slajd (FE-2): forma sa upozorenjima servera (`--warn`) i vezom na banku (grupa 5: isključena, bez aktivnih),
    // bočni pregled (kartica zadatka) i dijalog izbora grupe (stablo radio dugmadi, čip "Isključeno")
    test('/prezentacije/6 (Zadatak slajd sa upozorenjima i dijalog izbora grupe): bez serious/critical kršenja', async ({ page, mock }) => {
      mock.podaci.prezentacije.find(x => x.id === 6)!.slajdovi.find(s => s.id === 62)!.zadatak =
        { grupaId: 5, vremeSekunde: 120, brojVarijanti: null, nivo: null };
      await page.goto('prezentacije/6');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await page.getByRole('button', { name: /^2\s/ }).click();
      const forma = page.locator('app-zadatak-forma');
      await expect(forma.getByRole('status').locator('p')).toHaveCount(2);
      await expect(forma.getByRole('link', { name: 'Otvori u banci' })).toBeVisible();
      await expect(page.locator('.uz-ed-pregled [data-zadatak]')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: forma Zadatak slajda (${rezim})`).toEqual([]);

      await forma.getByRole('button', { name: 'Promeni grupu…' }).click();
      const kontejner = page.locator('mat-dialog-container');
      await expect(kontejner.getByRole('radio')).toHaveCount(5);
      await expect(kontejner.getByText('Isključeno', { exact: true })).toBeVisible();
      await posleOtvaranjaDijaloga(page, kontejner);
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: izbor grupe zadataka (${rezim})`).toEqual([]);
      await kontejner.getByRole('button', { name: 'Otkaži' }).click();
      await expect(kontejner).toHaveCount(0);
    });

    test('/izvodjenja/7/konzola (1280 px): bez serious/critical kršenja', async ({ page, mock }) => {
      await nastavnickiBroker(page, mock);
      await page.goto('izvodjenja/7/konzola');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.getByRole('region', { name: 'Sledeće' })).toBeVisible();
      await expect(page.locator('app-projector-layout')).toHaveClass(/\brezim-dan\b/);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: /izvodjenja/7/konzola (${rezim})`).toEqual([]);
    });

    // Crtanje u izvođenju: čip „Ranije si na ovom slajdu crtao”, pa režim crtanja (alati, boje, scena sa crtežom, „Ranije
    // ovde”); tabla sa predavanja i njena publika; sličica „Tabla sa ovog časa” i kartica „Crteži” sa velikim prikazom
    test('/izvodjenja/7/konzola (crtanje: ranije čip, alati, boje, „Ranije ovde”): bez serious/critical kršenja', async ({ page, mock }) => {
      const linija = { tip: 'LINIJA', boja: '#C62828', debljina: 6, tacke: [100, 100, 500, 300] };
      mock.izvodjenje.primeni('SLEDECI');
      mock.izvodjenje.crtezi.set('SLAJD:101', { elementi: [linija], verzija: 1, izmenjeno: '2026-10-07T10:05:00' });
      mock.ranijiCrtezi.set(101, [{ izvodjenjeId: 3, pocetak: '2026-10-01T10:00:00', grupa: 'GD-2024', pozadina: 'SLAJD', elementi: [linija] }]);
      await nastavnickiBroker(page, mock);
      await page.goto('izvodjenja/7/konzola');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.getByRole('button', { name: 'Ranije si na ovom slajdu crtao' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: konzola sa čipom ranijih crteža (${rezim})`).toEqual([]);

      await page.getByRole('button', { name: 'Ranije si na ovom slajdu crtao' }).click();
      await expect(page.getByRole('region', { name: 'Ranije ovde' })).toBeVisible();
      await expect(page.locator('[data-crt-scena] app-sloj-crteza path')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: konzola u režimu crtanja (${rezim})`).toEqual([]);
    });

    test('/predavanja/1/tabla i /predavanja/1/tabla/publika: bez serious/critical kršenja', async ({ page, mock }) => {
      mock.table.set(1, { elementi: [{ tip: 'KRUG', boja: '#2456A6', debljina: 6, tacke: [300, 150, 500, 350] }], verzija: 1 });
      await page.goto('predavanja/1/tabla');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('[data-naslov-table]')).toContainText('Tabla · ');
      await expect(page.locator('[data-tabla] app-sloj-crteza path')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: /predavanja/1/tabla (${rezim})`).toEqual([]);

      await page.goto('predavanja/1/tabla/publika');
      await expect(page.locator('[data-tabla-publika] app-sloj-crteza path')).toHaveCount(1);
      expect(await ozbiljnaKrsenja(page), `axe: /predavanja/1/tabla/publika (${rezim})`).toEqual([]);
    });

    test('/predavanja/1 („Tabla sa ovog časa”) i pregled izvođenja (kartica „Crteži”, veliki prikaz): bez serious/critical kršenja', async ({ page, mock }) => {
      const linija = { tip: 'LINIJA', boja: '#C62828', debljina: 6, tacke: [100, 100, 500, 300] };
      mock.table.set(1, { elementi: [linija], verzija: 1 });
      await page.goto('predavanja/1');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('[data-tabla-casa] app-sloj-crteza path')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: /predavanja/1 sa tablom (${rezim})`).toEqual([]);

      mock.na('GET', 'izvodjenja/:id/crtezi', () => ({
        telo: [{ slajdId: null, slajdBroj: null, pozadina: 'BELA', elementi: [linija], verzija: 1, izmenjeno: '2026-10-07T10:14:00' }],
      }));
      mock.na('GET', 'izvodjenja/:id/rezultati', () => ({
        telo: {
          izvodjenje: {
            id: 7, prezentacija: { id: 5, naziv: 'Statika · nosači', predmetId: 1 }, kod: null, status: 'ZAVRSENO', cuvanje: false,
            grupa: null, predavanje: null, pocetak: '2026-10-07T10:00:00', kraj: '2026-10-07T10:30:00', brojUcesnika: 0, brojPitanja: 0,
            takmicenje: false, boduje: false,
          },
          takmicenje: false, rangLista: [], pitanja: [],
        },
      }));
      await page.goto('izvodjenja/7/pregled');
      await expect(page.locator('[data-crtezi] app-sloj-crteza path')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: pregled izvođenja sa crtežima (${rezim})`).toEqual([]);
      await page.getByRole('button', { name: 'Otvori crtež: Obrisan slajd, bela pozadina' }).click();
      const dijalog = page.getByRole('dialog', { name: 'Obrisan slajd, bela pozadina' });
      await posleOtvaranjaDijaloga(page, dijalog);
      expect(await ozbiljnaKrsenja(page), `axe: veliki prikaz crteža (${rezim})`).toEqual([]);
    });

    // Zadatak slajd (106): panel sa izborom broja različitih (CEKA), pa zatvorena runda sa karticama varijanti, varijantom i
    // ishodom uz učesnike i uključenim rešenjem (dugme Rešenje pritisnuto); konzola je i noću svetla
    test('/izvodjenja/7/konzola na Zadatak slajdu (CEKA i zatvorena runda sa rešenjem): bez serious/critical kršenja', async ({ page, mock }) => {
      mock.izvodjenje.primeni('IDI_NA', 5);
      const broker = await nastavnickiBroker(page, mock);
      await page.goto('izvodjenja/7/konzola');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      const panel = page.getByRole('region', { name: 'Zadatak' });
      await expect(panel.getByLabel('Broj različitih zadataka')).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: konzola, Zadatak u CEKA (${rezim})`).toEqual([]);

      // otvaranje, zatvaranje i rešenje stižu sa drugog prozora kroz STOMP
      mock.izvodjenje.primeni('OTVORI_ZATVORI');
      mock.izvodjenje.primeni('OTVORI_ZATVORI');
      broker.posalji('/topic/izvodjenja/7/nastavnik', mock.izvodjenje.primeni('RESENJE').telo);
      await expect(panel.getByText('Rešenje prikazano')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Rešenje', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('region', { name: 'Učesnici' })).toContainText('nije odgovorio');
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: konzola, Zadatak zatvoren sa rešenjem (${rezim})`).toEqual([]);
    });

    // Pregled izvođenja posle časa: Zadatak runda sa čipovima unetih vrednosti i kolonom "Uneto" (tačno zeleno, netačno crveno, uz ✓/✗)
    test('/izvodjenja/7/pregled (Zadatak: čipovi i kolona "Uneto"): bez serious/critical kršenja', async ({ page, mock }) => {
      const tacno = { broj: 11, prihvatljivi: null, tacna: null, tacne: null };
      const polje = (kljuc: string, oznaka: string, vrednosti: { tekst: string; broj: number; tacan: boolean }[]) => ({
        kljuc, oznaka, tip: 'BROJ', jedinica: null, opcije: null, tacno,
        vrednosti: vrednosti.map(v => ({ kljuc: v.tekst, sakriven: false, ...v })),
      });
      mock.na('GET', 'izvodjenja/:id/rezultati', () => ({
        status: 200,
        telo: {
          izvodjenje: {
            id: 7, prezentacija: { id: 6, naziv: 'Konverzije', predmetId: 1 }, kod: null, status: 'ZAVRSENO', cuvanje: true,
            grupa: null, predavanje: null, pocetak: '2026-10-07T10:00:00', kraj: '2026-10-07T10:30:00', brojUcesnika: 3, brojPitanja: 1,
            takmicenje: false, boduje: false,
          },
          takmicenje: false, rangLista: [],
          pitanja: [{
            rundaId: 1, slajdId: 62, rbSlajda: 2, redniBroj: 1, pitanje: null, rezultat: null, brojOdgovora: 3, procenatTacnih: 33,
            zadatak: {
              slajdId: 62, grupaNaziv: '2 → 10', putanja: [{ id: 3, naziv: '2 → 10' }], nivo: null, nivoi: {},
              rezultat: {
                ukupno: 3, odgovoriPrikazani: true,
                varijante: [{
                  varijantaId: 31, naziv: '1011 u dekadni', svgId: 'svg-31', resenjeSvgId: 'res-31', dodeljeno: 3, odgovorilo: 3, tacnih: 1,
                  polja: [polje('a', 'a) dekadna vrednost', [{ tekst: '13', broj: 2, tacan: false }, { tekst: '11', broj: 1, tacan: true }])],
                }],
              },
              ucesnici: [
                { ucesnikId: 1, ime: 'Ana', varijantaId: 31, varijantaNaziv: '1011 u dekadni', odgovorio: true, tacno: true, polja: { a: true }, uneto: { a: '11' } },
                { ucesnikId: 2, ime: 'Bojan', varijantaId: 31, varijantaNaziv: '1011 u dekadni', odgovorio: true, tacno: false, polja: { a: false }, uneto: { a: '13' } },
                { ucesnikId: 3, ime: 'Vesna', varijantaId: 31, varijantaNaziv: '1011 u dekadni', odgovorio: false, tacno: null, polja: null, uneto: null },
              ],
            },
          }],
        },
      }));
      await page.goto('izvodjenja/7/pregled');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await expect(page.locator('.uz-co-cip')).toHaveCount(2);
      await expect(page.locator('.uz-zr-oznaka')).toHaveCount(0);
      await expect(page.locator('[data-uneto="a"]')).toHaveCount(2);
      await expect(page.getByRole('columnheader', { name: 'Uneto' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: pregled izvođenja sa Zadatkom (${rezim})`).toEqual([]);
    });

    test.describe('daljinski na telefonu', () => {
      test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

      test('/izvodjenja/7/daljinski (390 x 844): bez serious/critical kršenja, prati režim', async ({ page, mock }) => {
        await budanEkranStub(page);
        const broker = await nastavnickiBroker(page, mock);
        await page.goto('izvodjenja/7/daljinski');
        await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
        await expect(page.getByRole('button', { name: /^Napred/ })).toBeVisible();
        await expect(page.locator('.uz-dalj-veza')).toHaveText('Povezano');
        // daljinski ne nosi `rezim-dan` (u noći bi ga zaključao na dan)
        await expect(page.locator('app-projector-layout')).not.toHaveClass(/\brezim-dan\b/);
        await page.waitForLoadState('networkidle');
        expect(await ozbiljnaKrsenja(page), `axe: /izvodjenja/7/daljinski, prijava (${rezim})`).toEqual([]);

        // otvoreno pitanje (red Otvori/Zatvori, Rezultati, Tačan i "Odgovorili") stiže sa laptopa kroz STOMP
        for (let i = 0; i < 8; i++) mock.izvodjenje.primeni('SLEDECI');
        broker.posalji('/topic/izvodjenja/7/nastavnik', mock.izvodjenje.primeni('OTVORI_ZATVORI').telo);
        await expect(page.getByRole('group', { name: 'Pitanje' }).getByText('Odgovorili 0/2')).toBeVisible();
        expect(await ozbiljnaKrsenja(page), `axe: /izvodjenja/7/daljinski, pitanje (${rezim})`).toEqual([]);
      });
    });

    // editor platna (lenji chunk) nad PLATNO slajdom 52: panel Svojstva sa izabranim oblikom i slikom, otvorena paleta
    // boja (CDK popover), tekst, tabela (F14: popover "Tabela", panel tabele, uređivanje ćelije), formula (F16: panel i
    // dijalog) i panel Slojevi
    test('editor platna (svojstva oblika i slike, paleta boja, slojevi): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('prezentacije/5');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await page.getByRole('button', { name: /^2\s/ }).click();
      await expect(page.locator('.uz-ed-slicica a')).toHaveCount(1);
      const editor = page.locator('[data-oznaka="gfs-editor-platna"]');
      const sloj = (id: string) => editor.locator(`.uz-ep-platno [data-sloj="${id}"]`);
      // sloj izbora (overlay) leži preko prikaza i prima pokazivač: klik mišem u centar sloja
      const izaberi = async (id: string) => {
        await sloj(id).scrollIntoViewIfNeeded(); // fokus u panelu (paleta) može da pomeri stranu: mere tek posle
        const b = (await sloj(id).boundingBox())!;
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      };
      await expect(sloj('oblik')).toBeVisible();

      await izaberi('oblik');
      await expect(editor.getByText('Izabrano: Elipsa 1')).toBeAttached();
      const popuna = editor.getByRole('button', { name: /^Popuna:/ });
      await expect(popuna).toBeVisible();
      // kao i ostali testovi ovog fajla: axe tek kad stanu zahtevi (slike i fontovi platna, lenji chunk-ovi panela), jer
      // nema jednog vidljivog stanja koje bi pokazalo da su svi stigli (slika sloja može da stigne posle teksta)
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, svojstva oblika (${rezim})`).toEqual([]);

      await popuna.click();
      const paleta = page.getByRole('dialog', { name: 'Popuna' });
      await expect(paleta).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, paleta boja (${rezim})`).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(paleta).toBeHidden();
      await expect(popuna).toBeFocused();

      await izaberi('slika');
      await expect(editor.getByText('Izabrano: Slika 1')).toBeAttached();
      await expect(editor.getByRole('heading', { name: 'Isečak' })).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, svojstva slike (${rezim})`).toEqual([]);

      // F13: svojstva teksta (radiogroup poravnanja i sidra, aria-pressed), pa isto tokom uređivanja teksta
      await izaberi('naslov');
      await expect(editor.getByRole('radiogroup', { name: 'Poravnanje' })).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, svojstva teksta (${rezim})`).toEqual([]);
      const b = (await sloj('naslov').boundingBox())!;
      await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2);
      await expect(editor.getByRole('textbox', { name: /^Tekst sloja/ })).toBeFocused();
      await expect(editor.getByText('Uređuje se tekst.')).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, svojstva teksta tokom uređivanja (${rezim})`).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(editor.getByText('Uređuje se tekst.')).toBeHidden();

      // F16: panel formule, pa dijalog formule (math-field MathLive-a u fokusu posle učitavanja)
      await izaberi('formula');
      await expect(editor.getByRole('button', { name: 'Uredi formulu' })).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, svojstva formule (${rezim})`).toEqual([]);
      await editor.getByRole('button', { name: 'Uredi formulu' }).click();
      const formula = page.locator('[data-oznaka="gfs-formula-editor"]');
      await expect(formula.locator('math-field')).toBeFocused();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: dijalog formule (${rezim})`).toEqual([]);
      await formula.getByRole('button', { name: 'Otkaži' }).click();
      await expect(formula).toHaveCount(0);
      await expect(editor.getByRole('button', { name: 'Uredi formulu' })).toBeFocused();

      // F14: "Tabela" (CDK popover sa poljima), panel tabele, pa uređivanje ćelije
      await editor.getByRole('button', { name: 'Tabela', exact: true }).click();
      const ubaci = page.getByRole('dialog', { name: 'Ubaci tabelu' });
      await expect(ubaci.getByLabel('Redova')).toBeFocused();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, ubacivanje tabele (${rezim})`).toEqual([]);
      await ubaci.getByRole('button', { name: 'Ubaci' }).click();
      await expect(ubaci).toBeHidden();
      await expect(editor.getByRole('group', { name: 'Ćelije' })).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, svojstva tabele (${rezim})`).toEqual([]);
      const td = editor.locator('.uz-ep-platno td[data-celija="1-1"]').last();
      await td.scrollIntoViewIfNeeded();
      const c = (await td.boundingBox())!;
      await page.mouse.dblclick(c.x + c.width / 2, c.y + c.height / 2);
      await expect(editor.getByRole('textbox', { name: 'Tekst ćelije 2, 2' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(editor.getByText('Uređuje se tekst.')).toBeHidden();

      await editor.getByRole('tab', { name: 'Slojevi' }).click();
      await expect(editor.locator('[data-sloj-panel="oblik"]')).toBeVisible();
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, slojevi (${rezim})`).toEqual([]);
    });

    // F19: tab "Animacije" sa izabranom animacijom (detalji, značke grupa na platnu) i režim "Pregled" (koraci, tabovi
    // onemogućeni, sadržaj panela sakriven), nad PLATNO slajdom 52 sa tri KLIK animacije
    test('editor platna (animacije sa izabranom animacijom, režim Pregled): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('prezentacije/5');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await page.getByRole('button', { name: /^2\s/ }).click();
      await expect(page.locator('.uz-ed-slicica a')).toHaveCount(1);
      const editor = page.locator('[data-oznaka="gfs-editor-platna"]');
      await expect(editor.locator('.uz-ep-platno [data-sloj="naslov"]')).toBeVisible();

      await editor.getByRole('tab', { name: 'Animacije' }).click();
      // kraj animacije tela taba pre klika u panelu (Material tada skida privremenu visinu omotača)
      await expect(editor.locator('.mat-tab-body-animating')).toHaveCount(0);
      const red = editor.locator('[data-animacija="a2"] > button');
      await red.click();
      await expect(red).toHaveAttribute('aria-pressed', 'true');
      await expect(editor.getByRole('textbox', { name: 'Trajanje (s)' })).toBeVisible();
      await expect(editor.locator('.uz-ep-znacka')).toHaveText(['1', '2', '3']);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, animacije (${rezim})`).toEqual([]);

      await editor.getByRole('group', { name: 'Alati platna' }).getByRole('button', { name: 'Pregled' }).click();
      await expect(editor.locator('.uz-ep-korak')).toHaveText('Korak 0 / 3');
      await editor.getByRole('button', { name: 'Korak napred' }).click();
      await expect(editor.locator('.uz-ep-korak')).toHaveText('Korak 1 / 3');
      await expect(editor.getByRole('tab', { name: 'Animacije' })).toBeDisabled();
      await expect(editor.locator('app-panel-animacije')).toBeHidden();
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), `axe: editor platna, režim Pregled (${rezim})`).toEqual([]);
    });

    // dijalog uvoza iz PowerPointa (lenji chunk) u stanju pregleda i izveštaja, nad editorom prezentacije
    test('dijalog uvoza iz PowerPointa (pregled, izveštaj): bez serious/critical kršenja', async ({ page }) => {
      await page.goto('prezentacije/5');
      await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
      await page.getByRole('button', { name: 'Uvezi iz PowerPointa' }).click();
      const dijalog = page.locator('mat-dialog-container');
      await expect(dijalog.getByRole('heading', { name: 'Uvoz iz PowerPointa' })).toBeVisible();
      await dijalog.locator('input[type=file]').setInputFiles(uzorakPptx());

      await expect(dijalog.locator('[data-faza="pregled"]')).toBeVisible();
      await expect(dijalog.locator('.uz-uv-zbir')).toBeFocused();
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: dijalog uvoza, pregled (${rezim})`).toEqual([]);

      await dijalog.getByRole('button', { name: 'Uvezi' }).click();
      await expect(dijalog.locator('[data-faza="izvestaj"]')).toBeVisible();
      await expect(dijalog.locator('.uz-uv-zbir')).toBeFocused();
      expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: dijalog uvoza, izveštaj (${rezim})`).toEqual([]);
    });

    // dijalog uvoza iz PDF-a (5d, lenji chunk + pdf.js) u stanju pregleda i slanja (slika strane zadržana u moku)
    test('dijalog uvoza iz PDF-a (pregled, slanje): bez serious/critical kršenja', async ({ page, mock }) => {
      const zadrzan = mock.zadrzi('POST', 'mediji');
      try {
        await page.goto('prezentacije/5');
        await expect(page.locator('html')).toHaveAttribute('data-mode', rezim);
        const pdf = page.getByRole('button', { name: 'Uvezi iz PDF-a' });
        await expect(pdf).toBeEnabled();
        await pdf.click();
        const dijalog = page.locator('mat-dialog-container');
        await expect(dijalog.getByRole('heading', { name: 'Uvoz iz PDF-a' })).toBeVisible();
        await dijalog.locator('input[type=file]').setInputFiles({ name: 'Sinteticki.pdf', mimeType: 'application/pdf', buffer: napraviPdf([{ sirina: 960, visina: 540 }]) });

        await expect(dijalog.locator('[data-faza="pregled"]')).toBeVisible();
        await expect(dijalog.locator('.uz-uv-zbir')).toBeFocused();
        expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: dijalog PDF-a, pregled (${rezim})`).toEqual([]);

        const uvezi = dijalog.getByRole('button', { name: 'Uvezi' });
        await expect(uvezi).toBeEnabled();
        await uvezi.click();
        await expect(dijalog.locator('[data-faza="slanje"]')).toBeVisible();
        await zadrzan.stigao;
        await expect(dijalog.locator('.uz-uv-status')).toBeFocused();
        expect(await ozbiljnaKrsenja(page, 'mat-dialog-container'), `axe: dijalog PDF-a, slanje (${rezim})`).toEqual([]);
      } finally {
        zadrzan.pusti();
      }
      await expect(page.locator('mat-dialog-container')).toHaveCount(0);
    });
  });
}

// 5a: pitanje sa formulama (nacrtane i izvor `$...$`) na telefonu studenta i na projektoru. Javne strane i projektor su
// uvek dnevni, pa jedan prolaz (dan).
test.describe('pristupačnost (axe): pitanje sa formulom, dan', () => {
  test.use({ colorScheme: 'light' });

  test.describe('telefon', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('/uzivo/123456 (pitanje sa formulom, 390 x 844): bez serious/critical kršenja', async ({ page, mock }) => {
      mock.podaci.ucesnici.push({ ucesnikId: 10_000, ime: 'Mina', izvodjenjeId: 7 });
      await lazniBroker(page, 'api/public/ws', o => (o === '/app/izvodjenja/7/pocetno' ? {
        javno: {
          izvodjenjeId: 7, verzija: 1, serverVremeMs: Date.now(), status: 'AKTIVNO', naziv: 'Statika · uvodni čas',
          kod: '123456', prikaz: 'SLAJD', slajdTip: 'PITANJE', ekran: 'NORMALAN', takmicenje: false, telefonPrikaz: 'PITANJE',
          detaljiDozvoljeni: false, brojUcesnika: 1, rezultat: null, rangLista: null,
          pitanje: {
            tip: 'JEDAN_TACAN', faza: 'OTVORENO', rundaId: 31, brojOpcija: OPCIJE_SA_FORMULOM.length,
            opcije: OPCIJE_SA_FORMULOM.map((tekst, i) => ({ id: i + 1, tekst })), tekst: TEKST_SA_FORMULOM, slikaId: null,
            jedinica: null, skalaMinOznaka: null, skalaMaxOznaka: null, rokMs: null, preostaloMs: null, tacneOpcije: null,
            tacanBroj: null, prihvatljiviOdgovori: null,
          },
        },
        licno: { verzija: 1, ucesnikId: 10_000, ime: 'Mina', poeni: 0, mesto: null, brojUcesnika: 1, izbacen: false, odgovor: null },
      } : undefined));
      await page.goto('uzivo/123456');
      await expect(page.locator('.uz-formula--spremna .ML__latex')).toHaveCount(SPREMNIH_FORMULA);
      await expect(page.locator('.uz-formula--izvor')).toHaveCount(IZVORI_TEKSTA.length);
      await page.waitForLoadState('networkidle');
      expect(await ozbiljnaKrsenja(page), 'axe: telefon, pitanje sa formulom').toEqual([]);
    });

    /*
     * Talas ispravki 5a (završna recenzija B, Important 2): šira formula se na telefonu skroluje u sebi, pa je skrol region
     * (`scrollable-region-focusable`, serious) koji tastatura mora da dohvati. Tab stop (`tabindex="0"`) dobija samo
     * nacrtana formula koja stvarno prelazi širinu; kratka ne, a formula u dugmetu opcije (`aria-hidden`, ime dugmeta iz
     * `tekstZaCitac`) nikad (`nested-interactive`). Ime je `aria-label` = LaTeX uz `role="img"`.
     */
    const SIROKA = '$\\frac{a_1+a_2+a_3+a_4+a_5+a_6+a_7+a_8+a_9}{b_1+b_2+b_3+b_4+b_5+b_6+b_7+b_8+b_9}=x_1+x_2+x_3+x_4+x_5+x_6+x_7+x_8$';
    for (const ekran of ['unos', 'tačan odgovor'] as const) {
      test(`/uzivo/123456 (široka formula, 360 x 740, ${ekran}): bez serious/critical kršenja, skrol formule dostupan tastaturi`, async ({ page, mock }) => {
        await page.setViewportSize({ width: 360, height: 740 });
        mock.podaci.ucesnici.push({ ucesnikId: 10_000, ime: 'Mina', izvodjenjeId: 7 });
        const tacan = ekran === 'tačan odgovor';
        await lazniBroker(page, 'api/public/ws', o => (o === '/app/izvodjenja/7/pocetno' ? {
          javno: {
            izvodjenjeId: 7, verzija: 1, serverVremeMs: Date.now(), status: 'AKTIVNO', naziv: 'Statika · uvodni čas',
            kod: '123456', prikaz: 'SLAJD', slajdTip: 'PITANJE', ekran: 'NORMALAN', takmicenje: false, telefonPrikaz: 'PITANJE',
            detaljiDozvoljeni: false, brojUcesnika: 1, rezultat: null, rangLista: null,
            pitanje: {
              tip: 'JEDAN_TACAN', faza: tacan ? 'ZATVORENO' : 'OTVORENO', rundaId: 31, brojOpcija: 2,
              opcije: [{ id: 1, tekst: SIROKA }, { id: 2, tekst: '$13$' }], tekst: `Izračunaj ${SIROKA} ako je $13$.`,
              slikaId: null, jedinica: null, skalaMinOznaka: null, skalaMaxOznaka: null, rokMs: null, preostaloMs: null,
              tacneOpcije: tacan ? [1, 2] : null, tacanBroj: null, prihvatljiviOdgovori: null,
            },
          },
          licno: { verzija: 1, ucesnikId: 10_000, ime: 'Mina', poeni: 0, mesto: null, brojUcesnika: 1, izbacen: false, odgovor: null },
        } : undefined));
        await page.goto('uzivo/123456');
        const okvir = tacan ? '.uz-st-tacna' : '.uz-st-md';
        const siroka = page.locator(`${okvir} .uz-formula--spremna`).first();
        await expect(siroka.locator('.ML__latex')).toBeVisible();
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        expect(await ozbiljnaKrsenja(page), `axe: telefon, široka formula (${ekran})`).toEqual([]);
        // široka formula: skrol region sa tab stopom; kratka ($13$) i formule u dugmadima opcija bez tab stopa
        await expect(siroka).toHaveAttribute('tabindex', '0');
        expect(await siroka.evaluate(f => f.scrollWidth > f.clientWidth), 'široka formula prelazi širinu').toBe(true);
        const kratke = page.locator('.uz-formula--spremna[aria-label="13"]');
        await expect(kratke.first()).toBeVisible();
        for (const k of await kratke.all()) await expect(k).not.toHaveAttribute('tabindex');
        // u dugmetu opcije: nikad tab stop (samo -1 kad formula prelazi) i bez uloge i imena (dugme ga daje)
        await expect(page.locator('button [tabindex]:not([tabindex="-1"]), button .uz-formula[role], button .uz-formula[aria-label]'))
          .toHaveCount(0);
        if (!tacan) await expect(page.locator('button .uz-formula--spremna[tabindex="-1"]')).toHaveCount(1);
        // tab red (re-recenzija B, I1): Chromium 130+ sam stavlja skrol kontejner bez fokusabilnih potomaka u tab red, pa bi
        // široka formula u dugmetu opcije (`aria-hidden`) bila prazan stop; formula iz teksta pitanja ostaje stop
        const stopovi: { opis: string; skriven: boolean; uDugmetu: boolean; tekstPitanja: boolean }[] = [];
        for (let i = 0; i < 30; i++) {
          await page.keyboard.press('Tab');
          const s = await page.evaluate((sel) => {
            const a = document.activeElement as HTMLElement | null;
            if (!a || a === document.body || a.dataset['tabProba'] !== undefined) return null; // krug je završen
            a.dataset['tabProba'] = '';
            return {
              opis: `${a.tagName}.${[...a.classList].join('.')}`,
              skriven: !!a.closest('[aria-hidden="true"]'),
              uDugmetu: a.matches('.uz-formula') && !!a.parentElement?.closest('button'),
              tekstPitanja: a.matches('.uz-formula') && !!a.closest(sel),
            };
          }, okvir);
          if (!s) break;
          stopovi.push(s);
        }
        test.info().annotations.push({ type: 'tab red', description: stopovi.map(x => x.opis).join(' -> ') });
        expect(stopovi.filter(x => x.skriven || x.uDugmetu).map(x => x.opis), 'stop u aria-hidden ili formula u dugmetu').toEqual([]);
        expect(stopovi.some(x => x.tekstPitanja), 'široka formula iz teksta je tab stop').toBe(true);
        // tastatura: fokus na formuli, strelica je skroluje
        await siroka.focus();
        await expect(siroka).toBeFocused();
        await page.keyboard.press('ArrowRight');
        await expect.poll(() => siroka.evaluate(f => f.scrollLeft)).toBeGreaterThan(0);
      });
    }
  });

  test('/izvodjenja/7/publika (projektor, pitanje sa formulom): bez serious/critical kršenja', async ({ page, mock }) => {
    mock.izvodjenje.izmeniSlajd(2, { pitanje: pitanjeSaFormulom() });
    for (let i = 0; i < 8; i++) mock.izvodjenje.primeni('SLEDECI'); // prijava -> slajd 1 (3) -> slajd 2 (3) -> slajd 3
    await nastavnickiBroker(page, mock);
    await page.goto('izvodjenja/7/publika');
    await expect(page.locator('.uz-pitanje-tekst .uz-formula--spremna .ML__latex')).toHaveCount(1);
    await expect(page.locator('.uz-plocica-tekst .uz-formula--spremna .ML__latex')).toHaveCount(OPCIJE_SA_FORMULOM.length);
    await expect(page.locator('.uz-pitanje-tekst .uz-formula--izvor')).toHaveCount(IZVORI_TEKSTA.length);
    await page.waitForLoadState('networkidle');
    expect(await ozbiljnaKrsenja(page), 'axe: projektor, pitanje sa formulom').toEqual([]);
  });

  test('/izvodjenja/7/publika (projektor, tema Fakultet: traka sa znakom na INFO slajdu): bez serious/critical kršenja', async ({ page, mock }) => {
    mock.izvodjenje.postaviTemu('FAKULTET');
    mock.izvodjenje.primeni('SLEDECI'); // prijava -> slajd 1 (INFO)
    await nastavnickiBroker(page, mock);
    await page.goto('izvodjenja/7/publika');
    const traka = page.locator('app-publika-scena .uz-slajd-traka');
    await expect(traka).toBeVisible();
    await expect(traka.locator('img')).toHaveAttribute('alt', '');
    await page.waitForLoadState('networkidle');
    expect(await ozbiljnaKrsenja(page), 'axe: projektor, tema Fakultet').toEqual([]);
  });

  // Zadatak slajd (FE-4): opis u CEKA, pa zatvorena runda sa uključenim rezultatima, tačnim i rešenjem (mreža 2 kartice),
  // pa bez rešenja (samo krupni uneti brojevi)
  test('/izvodjenja/7/publika (projektor, Zadatak slajd, opis i rezultati sa rešenjem): bez serious/critical kršenja', async ({ page, mock }) => {
    mock.izvodjenje.primeni('IDI_NA', 5);
    mock.izvodjenje.primeni('BROJ_VARIJANTI', 2);
    const broker = await nastavnickiBroker(page, mock);
    await page.goto('izvodjenja/7/publika');
    await expect(page.locator('app-publika-scena [data-zadatak]')).toHaveText('Zadatak stiže na telefone');
    await page.waitForLoadState('networkidle');
    expect(await ozbiljnaKrsenja(page), 'axe: projektor, Zadatak u CEKA').toEqual([]);

    mock.izvodjenje.primeni('OTVORI_ZATVORI');
    mock.izvodjenje.odgovori(1, { a: '11' });
    mock.izvodjenje.odgovori(2, { a: '49' });
    mock.izvodjenje.primeni('OTVORI_ZATVORI');
    for (const tip of ['REZULTATI', 'TACAN']) mock.izvodjenje.primeni(tip);
    broker.posalji('/topic/izvodjenja/7/nastavnik', mock.izvodjenje.primeni('RESENJE').telo);
    await expect(page.locator('app-publika-scena .uz-zr-kartica')).toHaveCount(2);
    await expect(page.locator('app-publika-scena img[alt^="Rešenje"]')).toHaveCount(2);
    await expect(page.locator('app-publika-scena .uz-zr-tacno')).toHaveCount(2);
    await page.waitForLoadState('networkidle');
    expect(await ozbiljnaKrsenja(page), 'axe: projektor, Zadatak sa rezultatima i rešenjem').toEqual([]);

    // rešenje isključeno: samo krupni uneti brojevi (tačan i netačni čipovi)
    broker.posalji('/topic/izvodjenja/7/nastavnik', mock.izvodjenje.primeni('RESENJE').telo);
    await expect(page.locator('app-publika-scena img')).toHaveCount(0);
    await expect(page.locator('app-publika-scena .uz-co-cip--tacno')).toHaveCount(2);
    await expect(page.locator('app-publika-scena .uz-co-cip--netacno')).toHaveCount(1);
    expect(await ozbiljnaKrsenja(page), 'axe: projektor, Zadatak samo sa odgovorima').toEqual([]);
  });
});

// FE-5: Zadatak slajd na telefonu studenta (javne strane su uvek dnevne): unos sa sva četiri tipa polja (opcija sa formulom),
// uvećan prikaz slike i ishod posle zatvaranja sa tačnim vrednostima i rešenjem, na 390 px.
test.describe('pristupačnost (axe): Zadatak na telefonu, dan', () => {
  test.use({ colorScheme: 'light', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('/uzivo/123456 (Zadatak: unos, uvećan prikaz, ishod sa rešenjem, 390 x 844): bez serious/critical kršenja', async ({ page, mock }) => {
    mock.podaci.ucesnici.push({ ucesnikId: 10_000, ime: 'Mina', izvodjenjeId: 7 });
    const polje = (kljuc: string, oznaka: string, tip: string, izmene: Record<string, unknown> = {}) => ({
      kljuc, oznaka, tip, odstupanje: null, odstupanjeTip: null, jedinica: null, zanemariVelicinu: null, zanemariRazmake: null,
      opcije: null, ...izmene,
    });
    const opcije = [{ id: 1, tekst: '$2^3$' }, { id: 2, tekst: '9' }, { id: 3, tekst: '10' }];
    const polja = [
      polje('a', 'a) Dekadno', 'BROJ', { jedinica: 'm' }),
      polje('b', 'b) Binarno', 'TEKST'),
      polje('c', 'c) Koliko je 8?', 'JEDAN_TACAN', { opcije }),
      polje('d', 'd) Parni', 'VISE_TACNIH', { opcije }),
    ];
    const javno = (verzija: number, faza: string) => ({
      izvodjenjeId: 7, verzija, serverVremeMs: Date.now(), status: 'AKTIVNO', naziv: 'Statika · uvodni čas', kod: '123456',
      prikaz: 'SLAJD', slajdTip: 'ZADATAK', ekran: 'NORMALAN', takmicenje: false, telefonPrikaz: 'DUGMAD', detaljiDozvoljeni: false,
      brojUcesnika: 1, pitanje: null, rezultat: null, rangLista: null,
      zadatak: { faza, rundaId: 55, rokMs: null, preostaloMs: 90_000, brojVarijanti: 2, grupaNaziv: '2 → 10', resenjePrikazano: faza === 'ZATVORENO' },
    });
    const licno = (verzija: number, zadatak: Record<string, unknown>) => ({
      verzija, ucesnikId: 10_000, ime: 'Mina', poeni: 0, mesto: null, brojUcesnika: 1, izbacen: false, odgovor: null,
      zadatak: {
        rundaId: 55, varijantaId: 12, svgId: '00000000-0000-4000-8000-00000000000a', polja, faza: 'OTVORENO', primljen: false,
        ishod: null, tacno: null, tacneVrednosti: null, resenjeSvgId: null, ...zadatak,
      },
    });
    const broker = await lazniBroker(page, 'api/public/ws', o => (o === '/app/izvodjenja/7/pocetno'
      ? { javno: javno(1, 'OTVORENO'), licno: licno(1, {}) } : undefined));
    await page.goto('uzivo/123456');
    await expect(page.locator('img[data-zadatak-svg]')).toBeVisible();
    await page.getByLabel('a) Dekadno').fill('8');
    await page.getByRole('group', { name: 'd) Parni' }).getByRole('button', { name: '10' }).click();
    await page.waitForLoadState('networkidle');
    expect(await ozbiljnaKrsenja(page), 'axe: telefon, unos zadatka').toEqual([]);

    await page.getByRole('button', { name: 'Uvećaj', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Zadatak' })).toBeVisible();
    expect(await ozbiljnaKrsenja(page), 'axe: telefon, uvećan zadatak').toEqual([]);
    await page.keyboard.press('Escape');

    const bez = { broj: null, prihvatljivi: null, tacna: null, tacne: null };
    broker.posalji('/topic/izvodjenja/7/javno', javno(2, 'ZATVORENO'));
    broker.posalji('/user/queue/licno', licno(2, {
      faza: 'ZATVORENO', primljen: true, tacno: false, ishod: { a: true, b: false, c: true, d: false },
      tacneVrednosti: { a: { ...bez, broj: 8 }, b: { ...bez, prihvatljivi: ['1000'] }, c: { ...bez, tacna: 1 }, d: { ...bez, tacne: [1, 3] } },
      resenjeSvgId: '00000000-0000-4000-8000-0000000000aa',
    }));
    await expect(page.getByRole('img', { name: 'Rešenje' })).toBeVisible();
    await expect(page.getByText('Tačno: 8 m')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(await ozbiljnaKrsenja(page), 'axe: telefon, ishod zadatka sa rešenjem').toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
