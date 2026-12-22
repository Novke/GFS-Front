import { expect as ocekuj, test } from './javna-mreza';
import { MockApi } from './mock-api';

/*
 * Link iz mejla dobrodošlice (`student/dobrodoslica#<token>`, spec 2026-12-16): javna stranica, student bez sesije nastavnika.
 * Otvaranje strane NE troši token (skeneri pošte otvaraju linkove); `POST api/public/nalog/poziv` šalje tek klik na dugme.
 */
const API = /^(GET|POST) \/api\/public\/nalog\/(testovi|stanje|poziv|ja|odjava|odjava-svuda|cas|casovi|ispiti|podesavanja|obavestenja|obavestenja\/otvoreno|push|ankete|ankete\/\d+\/glas)$/;

test.describe('mejl dobrodošlice (telefon, bez sesije nastavnika)', () => {
  test.use({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    dozvoljeniApi: API,
    dozvoljeni401: /^\/api\/public\/nalog\/(prijava|ja)$/,
  });

  test('otvaranje ne troši token, klik prijavljuje i vodi na Početnu', async ({ page, mock, javnaMreza }) => {
    await page.goto(`student/dobrodoslica#${MockApi.TOKEN_POZIVA}`);
    await ocekuj(page.getByRole('heading', { level: 2, name: 'Dobrodošao/la u GFS' })).toBeVisible();
    await ocekuj(page.getByText('Pritisni dugme da uđeš. Ovaj telefon ili računar će te pamtiti godinu dana.')).toBeVisible();
    await ocekuj(page).toHaveURL(/\/student\/dobrodoslica$/); // token je uklonjen iz adrese
    ocekuj(mock.zahteviZa('public/nalog/poziv')).toHaveLength(0);
    ocekuj(javnaMreza.api.filter(z => z.includes('/poziv'))).toEqual([]);

    await page.getByRole('button', { name: 'Uđi u GFS' }).click();
    await ocekuj(page).toHaveURL(/\/student\/pocetna$/);
    ocekuj(mock.zahteviZa('public/nalog/poziv', 'POST').map(z => z.telo)).toEqual([{ token: MockApi.TOKEN_POZIVA }]);
    ocekuj(mock.studentPrijavljen).toBe(true);
    // samo javni API naloga, ništa nastavničko: proverava teardown `javna-mreza` (`dozvoljeniApi`)
  });

  test('iskorišćen link: poruka i prijava kodom', async ({ page, mock }) => {
    mock.pozivIskoriscen = true;
    await page.goto(`student/dobrodoslica#${MockApi.TOKEN_POZIVA}`);
    await page.getByRole('button', { name: 'Uđi u GFS' }).click();
    await ocekuj(page.getByRole('alert')).toHaveText('Ovaj link je istekao ili je već iskorišćen.');
    await page.getByRole('link', { name: 'Prijavi se kodom' }).click();
    await ocekuj(page).toHaveURL(/\/student$/);
  });

  test('bez tokena odmah poruka, bez zahteva', async ({ page, mock }) => {
    await page.goto('student/dobrodoslica');
    await ocekuj(page.getByRole('alert')).toHaveText('Ovaj link je istekao ili je već iskorišćen.');
    ocekuj(mock.zahteviZa('public/nalog/poziv')).toHaveLength(0);
  });
});
