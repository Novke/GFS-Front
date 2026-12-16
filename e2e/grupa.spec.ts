import { expect, test } from './fixture';

const TABOVI: { naziv: string; putanja: string; naslov: string }[] = [
  { naziv: 'Studenti', putanja: 'studenti', naslov: 'Studenti grupe · GFS' },
  { naziv: 'Prisustvo', putanja: 'prisustvo', naslov: 'Prisustvo grupe · GFS' },
  { naziv: 'Nastava', putanja: 'nastava', naslov: 'Nastava grupe · GFS' },
  { naziv: 'Onboarding', putanja: 'onboarding', naslov: 'Onboarding grupe · GFS' },
  { naziv: 'Pregled', putanja: 'pregled', naslov: 'Grupa · GFS' },
];

test.describe('grupa', () => {
  test('tabovi su rute: URL, naslov taba, aktivan tab i dugme Nazad', async ({ page }) => {
    await page.goto('grupe/1');
    await expect(page).toHaveURL(/\/grupe\/1\/pregled$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('GD-2025');
    const tabovi = page.getByRole('navigation', { name: 'Odeljci grupe' });

    for (const t of TABOVI) {
      await tabovi.getByRole('link', { name: t.naziv, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`/grupe/1/${t.putanja}$`));
      await expect(page).toHaveTitle(t.naslov);
      await expect(tabovi.getByRole('link', { name: t.naziv, exact: true })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('GD-2025');
    }

    await page.goBack();
    await expect(page).toHaveURL(/\/grupe\/1\/onboarding$/);
    await expect(tabovi.getByRole('link', { name: 'Onboarding', exact: true })).toHaveAttribute('aria-current', 'page');

    // direktan link na tab
    await page.goto('grupe/1/prisustvo');
    await expect(tabovi.getByRole('link', { name: 'Prisustvo', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  test('"Kopiraj emailove" kopira adrese bez praznih i duplikata', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('grupe/1/studenti');
    await expect(page.locator('tbody tr')).toHaveCount(6);

    await page.getByRole('button', { name: 'Kopiraj emailove' }).click();
    await expect(page.getByText('Kopirano: 4 adrese')).toBeVisible();
    const kopirano = await page.evaluate(() => navigator.clipboard.readText());
    // Bojan nema email, Dragana ima Goranovu adresu velikim slovima (duplikat)
    expect(kopirano.split('; ').sort()).toEqual([
      'ana.primerovic@primer.test',
      'djordje.lazic@primer.test',
      'goran.probic@primer.test',
      'vesna.testic@primer.test',
    ]);
  });

  test('"Izvezi studente": kopira CSV sa izabranim poljima i čuva JSON fajl; izbor se pamti', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('grupe/1/studenti');
    await expect(page.locator('tbody tr')).toHaveCount(6);

    await page.getByRole('button', { name: 'Izvezi studente' }).click();
    const dijalog = page.getByRole('dialog', { name: 'Izvezi studente · GD-2025' });
    await expect(dijalog.getByText('Izvozi se 6 studenata, redom kao u tabeli.')).toBeVisible();
    await expect(dijalog.getByRole('radio', { name: /CSV/ })).toBeChecked();
    await dijalog.getByRole('button', { name: 'Ime i indeks' }).click();
    await dijalog.getByRole('checkbox', { name: 'Email' }).check();
    await dijalog.getByRole('radio', { name: /^Tab/ }).check();
    await expect(dijalog.locator('[data-pregled]')).toContainText('Ime\tPrezime\tIndeks\tEmail');

    await dijalog.getByRole('button', { name: 'Kopiraj u clipboard' }).click();
    await expect(dijalog).toBeHidden();
    await expect(page.getByText('Kopirano: 6 studenata (CSV)')).toBeVisible();
    const redovi = (await page.evaluate(() => navigator.clipboard.readText())).split('\r\n');
    expect(redovi).toHaveLength(7);
    expect(redovi[0]).toBe('Ime\tPrezime\tIndeks\tEmail');
    expect(redovi.some(r => r.includes('ana.primerovic@primer.test'))).toBe(true);

    // pretraga sužava izvoz; poslednji izbor (polja, razdvajač) ostaje
    await page.getByRole('searchbox').fill('Primerović');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await page.getByRole('button', { name: 'Izvezi studente' }).click();
    await expect(dijalog.getByText('Izvozi se 1 student od 6')).toBeVisible();
    await expect(dijalog.getByRole('checkbox', { name: 'Email' })).toBeChecked();
    await dijalog.getByRole('radio', { name: /JSON/ }).check();
    const preuzimanje = page.waitForEvent('download');
    await dijalog.getByRole('button', { name: 'Sačuvaj fajl' }).click();
    const fajl = await preuzimanje;
    expect(fajl.suggestedFilename()).toMatch(/^studenti-GD-2025-\d{4}-\d{2}-\d{2}\.json$/);
    const putanja = await fajl.path();
    const { readFile } = await import('node:fs/promises');
    const json = JSON.parse(await readFile(putanja, 'utf8')) as Record<string, unknown>[];
    expect(json).toHaveLength(1);
    expect(Object.keys(json[0])).toEqual(['ime', 'prezime', 'indeks', 'email']);
    expect(json[0]['email']).toBe('ana.primerovic@primer.test');
    await expect(page.getByText('Sačuvan fajl: 1 student (JSON)')).toBeVisible();
  });

  test('WhatsApp: povezivanje linka, mejl sa linkom u BCC-u i kontakti za telefon', async ({ page }) => {
    await page.goto('grupe/1/studenti');
    await expect(page.locator('tbody tr')).toHaveCount(6);
    const alati = page.getByRole('group', { name: 'Telefon i WhatsApp' });
    await expect(alati.getByRole('link', { name: /Pošalji WA link/ })).toHaveCount(0);

    await alati.getByRole('button', { name: 'Poveži WhatsApp grupu' }).click();
    const dijalog = page.getByRole('dialog', { name: 'WhatsApp grupa · GD-2025' });
    await dijalog.getByLabel('Link za poziv').fill('https://wa.me/381641234567');
    await dijalog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(dijalog.getByText('Link mora biti poziv u WhatsApp grupu')).toBeVisible();
    await dijalog.getByLabel('Link za poziv').fill('chat.whatsapp.com/AbCdEfGhIj1234567890Kl?mode=ems_copy_t');
    await dijalog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(dijalog).toBeHidden();
    await expect(page.getByText('WhatsApp link je sačuvan.')).toBeVisible();

    // Bojan nema email, Dragana ima Goranovu adresu (duplikat): 4 adrese, sve u BCC-u
    const mejl = alati.getByRole('link', { name: 'Pošalji WA link (4 adrese)' });
    const href = (await mejl.getAttribute('href')) ?? '';
    expect(href.startsWith('mailto:?bcc=')).toBe(true);
    const upit = new URLSearchParams(href.slice('mailto:?'.length));
    expect(upit.get('bcc')?.split(',').sort()).toEqual([
      'ana.primerovic@primer.test',
      'djordje.lazic@primer.test',
      'goran.probic@primer.test',
      'vesna.testic@primer.test',
    ]);
    expect(upit.get('body')).toContain('https://chat.whatsapp.com/AbCdEfGhIj1234567890Kl');

    // vCard i ime fajla (Content-Disposition) daje server; ovde samo da link vodi na njega i da pregledač fajl preuzima.
    // (Ime fajla iz route.fulfill Playwright ne prenosi u preuzimanje, pa se ne proverava.)
    await page.route('**/api/grupe/1/kontakti.vcf', route =>
      route.fulfill({ status: 200, contentType: 'text/vcard; charset=utf-8', body: 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:Primerović;Ana;;;GD-2025\r\nEND:VCARD\r\n' }),
    );
    const preuzimanje = page.waitForEvent('download');
    await alati.getByRole('link', { name: 'Kontakti za telefon' }).click();
    expect(new URL((await preuzimanje).url()).pathname).toMatch(/\/api\/grupe\/1\/kontakti\.vcf$/);
  });

  test('onboarding: QR za projektor ima canvas od bar 320 px', async ({ page }) => {
    await page.goto('grupe/1/onboarding');
    await page.locator('[data-qr]').first().click();
    await expect(page).toHaveURL(/\/grupe\/1\/onboarding\/7\/qr$/);
    await expect(page).toHaveTitle('QR za upis · GFS');

    const qr = page.getByRole('img', { name: 'QR kod za prijavu' });
    await expect(qr).toBeVisible();
    await expect.poll(async () => (await qr.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(320);
    expect(await qr.evaluate(c => (c as HTMLCanvasElement).width)).toBeGreaterThanOrEqual(320);
    // link ispod QR koda vodi na javnu formu, pod istim <base href>
    await expect(page.getByText(/\/upis\/e2eTokenZaUpis_0123456789abcdefg$/)).toBeVisible();
  });
});
