import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test as osnova } from './fixture';
import { expect as ocekuj, test } from './javna-mreza';
import {
  FAJL_HTML, FAJL_ROKOVI, FAJL_SKRIPTA, FAJL_STARI_ROK, PREDMET, PREZENTACIJA, PRIPREMA, PROSLI_ISPIT, TIP,
} from './mock-portal';

/*
 * Materijali studenta: Časovi, Ispiti, Vežbanje (spec 2026-12-07, odeljci 4, 6 i 7). Student: tri dugmeta sa `?deo=` (zamena
 * u istoriji, ne nova stavka), Časovi (unija dva spiska, najnoviji otvoren), Ispiti (priprema koja još nije puštena grupi:
 * fajlovi da, „Pogledaj prezentaciju” ne; HTML kao veliko „Otvori” koje se vraća na Ispite; „Prošli ispiti”), Vežbanje.
 * Javne rute: samo `api/public/*`. Nastavnik: „Na nalogu studenta” u podešavanjima editora i čip „Ispit: …” u listi.
 */

const API_NALOGA = /^(GET|POST) \/api\/public\/nalog\/(test-u-toku|ja|cas|casovi|predmeti(\/\d+\/(prisustvo|vezbanje|moji-zadaci|prezentacije|fajlovi|ocena))?|prezentacije\/\d+|fajlovi\/\d+\/(mejl|prikaz)|ankete|ankete\/\d+\/glas)$|^GET \/api\/public\/nalog\/(obavestenja|push)$|^GET \/api\/public\/mediji\/[\w-]+$/;

async function bezOzbiljnihKrsenja(page: Page, samo?: string): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length), { timeout: 5_000 })
    .toBe(0);
  const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']);
  const rezultat = await (samo ? axe.include(samo) : axe).analyze();
  const ozbiljna = rezultat.violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`);
  expect(ozbiljna).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

const deo = (page: Page, id: 'casovi' | 'ispiti' | 'vezbanje') => page.locator(`[data-deo="${id}"]`);

test.describe('materijali studenta: Časovi, Ispiti, Vežbanje (telefon)', () => {
  test.use({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    dozvoljeniApi: API_NALOGA,
    dozvoljeni401: /^\/api\/public\/nalog\/(ja|cas|predmeti|prijava|obavestenja)$/,
  });

  test('tri dugmeta: brojevi i tačka, `?deo=` menja adresu bez nove stavke u istoriji; nepoznat deo = Časovi', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto('nalog/predmeti');
    await page.locator(`[data-predmet="${PREDMET}"]`).click();
    await ocekuj(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}$`));

    await ocekuj(page.getByRole('navigation', { name: 'Delovi materijala' }).getByRole('link')).toHaveCount(3);
    await ocekuj(deo(page, 'casovi')).toHaveText('Časovi · 1');
    await ocekuj(deo(page, 'casovi')).toHaveAttribute('aria-current', 'page');
    // tačka: postoji predstojeći ispit (za dva dana); čitač dobija tekst umesto tačke
    await ocekuj(deo(page, 'ispiti').locator('[data-tacka-ispita]')).toBeVisible();
    await ocekuj(deo(page, 'ispiti')).toHaveText('Ispiti (ima predstojeći)');
    await ocekuj(deo(page, 'vezbanje')).toHaveText('Vežbanje · 2'); // dva tipa za vežbanje

    // Časovi: samo prezentacija sa časa, bez priprema za ispit
    await ocekuj(page.locator('[data-cas]')).toHaveCount(1);
    await ocekuj(page.locator(`[data-cas="${PRIPREMA}"], [data-cas="${PROSLI_ISPIT}"]`)).toHaveCount(0);

    await deo(page, 'ispiti').click();
    await ocekuj(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}\\?deo=ispiti$`));
    await ocekuj(deo(page, 'ispiti')).toHaveAttribute('aria-current', 'page');
    await ocekuj(page.locator('[data-ispit]')).toHaveCount(2);
    await deo(page, 'vezbanje').click();
    await ocekuj(page).toHaveURL(/\?deo=vezbanje$/);
    await ocekuj(page.locator(`[data-tip="${TIP}"]`)).toContainText('2 → 10');
    await deo(page, 'casovi').click();
    await ocekuj(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}$`));
    // `replaceUrl`: Nazad ne prolazi kroz delove, nego vraća na spisak predmeta
    await page.goBack();
    await ocekuj(page).toHaveURL(/\/nalog\/predmeti$/);

    // nepoznata vrednost: Časovi, adresa se ne ispravlja
    await page.goto(`nalog/predmet/${PREDMET}?deo=nesto`);
    await ocekuj(deo(page, 'casovi')).toHaveAttribute('aria-current', 'page');
    await ocekuj(page.locator(`[data-cas="${PREZENTACIJA}"]`)).toBeVisible();
    await ocekuj(page).toHaveURL(/\?deo=nesto$/);

    ocekuj(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
  });

  test('Ispiti: predstojeći pa „Prošli ispiti”; HTML kao veliko „Otvori” i nazad na Ispite; priprema nije puštena = bez pregleda', async ({ page, mock, javnaMreza }) => {
    mock.studentPrijavljen = true;
    await page.goto(`nalog/predmet/${PREDMET}?deo=ispiti`);
    const kartice = page.locator('[data-ispit]');
    await ocekuj(kartice).toHaveCount(2);
    ocekuj(await kartice.evaluateAll(l => l.map(x => x.getAttribute('data-ispit')))).toEqual([String(PRIPREMA), String(PROSLI_ISPIT)]);

    const priprema = page.locator(`[data-ispit="${PRIPREMA}"]`);
    await ocekuj(priprema.getByRole('heading', { level: 3, name: '1. kolokvijum' })).toBeVisible();
    await ocekuj(priprema.locator('[data-kada]')).toContainText('za 2 dana');
    await ocekuj(priprema).toContainText('Priprema za 1. kolokvijum');
    // nije puštena grupi: fajlovi da, slajdovi ne
    await ocekuj(priprema.locator('[data-prezentacija]')).toHaveCount(0);
    const veliko = priprema.locator(`[data-otvori-veliko="${FAJL_SKRIPTA}"]`);
    await ocekuj(veliko).toContainText('Skripta');
    await ocekuj(veliko).toContainText('HTML · 40 KB');
    await ocekuj(veliko).toHaveAttribute('href', new RegExp(`/nalog/predmet/${PREDMET}/materijal/${FAJL_SKRIPTA}\\?deo=ispiti$`));
    const pdf = priprema.locator(`[data-fajl="${FAJL_ROKOVI}"]`);
    await ocekuj(pdf).toContainText('Stari rokovi.pdf');
    await ocekuj(pdf.locator('[data-preuzmi]')).toHaveAttribute('href', `api/public/nalog/fajlovi/${FAJL_ROKOVI}`);
    await pdf.getByRole('button', { name: 'Pošalji mi na mejl' }).click();
    await ocekuj(pdf.locator('[data-poruka]')).toHaveText('Poslato na n•••@gmail.com.');
    ocekuj(mock.portal.poslatiFajlovi).toEqual([FAJL_ROKOVI]);

    // „Prošli ispiti”: naslov ispred prve prošle kartice, kartica smirena, naslov h4
    const prosli = page.locator('[data-prosli]');
    await ocekuj(prosli).toHaveText('Prošli ispiti');
    ocekuj(await prosli.evaluate(h => h.nextElementSibling?.getAttribute('data-ispit'))).toBe(String(PROSLI_ISPIT));
    const prosla = page.locator(`[data-ispit="${PROSLI_ISPIT}"]`);
    await ocekuj(prosla).toHaveClass(/prosao/);
    await ocekuj(prosla.getByRole('heading', { level: 4, name: 'Junski rok' })).toBeVisible();
    await ocekuj(prosla.locator(`[data-fajl="${FAJL_STARI_ROK}"]`)).toContainText('Rešenja roka.pdf');

    await veliko.click();
    await ocekuj(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}/materijal/${FAJL_SKRIPTA}\\?deo=ispiti$`));
    await ocekuj(page.getByRole('heading', { level: 1 })).toHaveText('Skripta');
    await ocekuj(page.locator('iframe[data-materijal]')).toHaveAttribute('sandbox', 'allow-scripts');
    await page.getByRole('link', { name: '← Nazad na predmet' }).click();
    await ocekuj(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}\\?deo=ispiti$`));
    await ocekuj(deo(page, 'ispiti')).toHaveAttribute('aria-current', 'page');
    await ocekuj(page.locator(`[data-ispit="${PRIPREMA}"]`)).toBeVisible();

    // HTML sa časa (Časovi) i dalje vodi nazad na Časove
    await deo(page, 'casovi').click();
    await page.locator(`[data-cas="${PREZENTACIJA}"] [data-fajl="${FAJL_HTML}"]`).getByRole('link', { name: 'Otvori' }).click();
    await ocekuj(page).toHaveURL(new RegExp(`/materijal/${FAJL_HTML}$`));
    await page.getByRole('link', { name: '← Nazad na predmet' }).click();
    await ocekuj(page).toHaveURL(new RegExp(`/nalog/predmet/${PREDMET}$`));

    ocekuj(mock.portal.prikazi).toEqual([FAJL_SKRIPTA, FAJL_HTML]);
    ocekuj(javnaMreza.api.filter(z => !API_NALOGA.test(z))).toEqual([]);
    ocekuj(javnaMreza.odgovori401).toEqual([]);
  });

  for (const rezim of ['dan', 'noc'] as const) {
    test(`axe (${rezim}), 360 px: Časovi, Ispiti, Vežbanje`, async ({ page, mock }) => {
      test.info().annotations.push({ type: 'rezim', description: rezim });
      await page.emulateMedia({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      await page.setViewportSize({ width: 360, height: 800 });
      mock.studentPrijavljen = true;
      for (const [d, znak] of [['', `[data-cas="${PREZENTACIJA}"]`], ['?deo=ispiti', `[data-ispit="${PRIPREMA}"]`], ['?deo=vezbanje', `[data-tip="${TIP}"]`]]) {
        await page.goto(`nalog/predmet/${PREDMET}${d}`);
        await ocekuj(page.locator(znak)).toBeVisible();
        await bezOzbiljnihKrsenja(page);
      }
    });
  }
});

osnova.describe('nastavnik: „Na nalogu studenta” u editoru i čip u listi', () => {
  osnova('Priprema za ispit: naziv pa datum šalju PATCH; čip „Ispit: …” u listi; „Čas” skida oznaku', async ({ page, mock }) => {
    await page.goto('prezentacije/5');
    await page.getByRole('button', { name: /^Podešavanja/ }).click();
    const cas = page.getByRole('radio', { name: 'Čas' });
    await expect(cas).toBeChecked();
    await page.getByRole('radio', { name: 'Priprema za ispit' }).check();
    const naziv = page.locator('input[data-ispit-naziv]');
    await expect(naziv).toBeFocused();
    expect(mock.zahteviZa('prezentacije/5/ispit', 'PATCH')).toEqual([]);

    await naziv.fill(' 1. kolokvijum ');
    await naziv.press('Tab');
    await expect.poll(() => mock.zahteviZa('prezentacije/5/ispit', 'PATCH').map(z => z.telo)).toEqual([{ ispit: '1. kolokvijum', datum: null }]);
    const datum = page.locator('input[data-ispit-datum]');
    await datum.fill('9. 12. 2026.');
    await datum.press('Tab');
    await expect.poll(() => mock.zahteviZa('prezentacije/5/ispit', 'PATCH').at(-1)?.telo).toEqual({ ispit: '1. kolokvijum', datum: '2026-12-09' });
    await expect(page.getByRole('button', { name: /^Podešavanja/ })).toContainText('Ispit: 1. kolokvijum');
    await bezOzbiljnihKrsenja(page, '.uz-ed-podesavanja');

    await page.goto('prezentacije');
    await expect(page.locator('tr[data-prezentacija="5"] [data-ispit]')).toHaveText('Ispit: 1. kolokvijum');
    await expect(page.locator('tr[data-prezentacija="6"] [data-ispit]')).toHaveCount(0);

    await page.goto('prezentacije/5');
    await page.getByRole('button', { name: /^Podešavanja/ }).click();
    await expect(page.locator('input[data-ispit-naziv]')).toHaveValue('1. kolokvijum');
    await page.getByRole('radio', { name: 'Čas' }).check();
    await expect.poll(() => mock.zahteviZa('prezentacije/5/ispit', 'PATCH').at(-1)?.telo).toEqual({ ispit: null, datum: null });
    await expect(page.locator('input[data-ispit-naziv]')).toHaveCount(0);
    await page.goto('prezentacije');
    await expect(page.locator('tr[data-prezentacija="5"]')).toBeVisible();
    await expect(page.locator('[data-ispit]')).toHaveCount(0);
  });

  for (const rezim of ['dan', 'noc'] as const) {
    osnova.describe(rezim, () => {
      osnova.use({ colorScheme: rezim === 'noc' ? 'dark' : 'light' });
      osnova(`axe (${rezim}): podešavanje „Priprema za ispit” sa greškom naziva`, async ({ page }) => {
        await page.goto('prezentacije/5');
        await page.getByRole('button', { name: /^Podešavanja/ }).click();
        await page.getByRole('radio', { name: 'Priprema za ispit' }).check();
        const naziv = page.locator('input[data-ispit-naziv]');
        await naziv.fill('   ');
        await naziv.press('Tab');
        await expect(page.locator('.uz-ed-podesavanja mat-error')).toContainText('Upiši naziv ispita');
        await bezOzbiljnihKrsenja(page, '.uz-ed-podesavanja');
      });
    });
  }
});
