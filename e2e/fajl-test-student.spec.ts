import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect, test } from './javna-mreza';
import { DOCX, MockFajlTest, PDF } from './mock-fajl-test';

/*
 * Test sa fajlom, strana studenta (spec testa iz Worda 7.2 i 7.3): preuzimanje, otpremanje, predaja, svoj rad i nalaz po zahtevima,
 * žalba na jedan zahtev. Javna ruta: samo `api/public/nalog/*`; napuštanje prozora se ne šalje.
 */

const API = new RegExp('^(GET|POST) /api/public/nalog/(stanje|ja|testovi|testovi/\\d+|testovi/\\d+/(ulaz|predaj|rezultat)|testovi/\\d+/fajl'
  + '|testovi/\\d+/fajl/(pocetni|predati/\\d+|zahtevi/\\d+/zalba)|predmeti|predmeti/\\d+/testovi|obavestenja|cas|ankete|poseta|push|dogadjaj)$');

const TIP = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const rad = (name = 'rad.docx') => ({ name, mimeType: TIP, buffer: DOCX });

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  if (process.env['SNIMCI']) await page.screenshot({ path: `${process.env['SNIMCI']}/${Date.now()}.png`, fullPage: true });
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).exclude('iframe').analyze();
  expect(r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`))
    .toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test.describe('test sa fajlom: student', () => {
  test.use({ dozvoljeniApi: API, viewport: { width: 1366, height: 800 } });

  test('preuzmi -> otpremi -> predaj -> svoj rad i nalaz -> žalba na jedan zahtev', async ({ page, mock }) => {
    test.slow();
    mock.studentPrijavljen = true;
    const f = new MockFajlTest(mock);
    await page.goto(`student/test/${f.testId}`);
    await page.locator('[data-udji]').click();

    await expect(page.locator('[data-uputstvo] strong')).toHaveText('uredan rad');
    await expect(page.locator('[data-uputstvo] script')).toHaveCount(0);
    await expect(page.locator('[data-predaj]')).toBeDisabled();
    await expect(page.locator('[data-prvo-otpremi]')).toHaveText('Prvo otpremi fajl');
    await bezOzbiljnihKrsenja(page);

    // kvačica se pamti
    await page.locator('[data-zahtev-rada="2"] input').check();
    await page.reload();
    await expect(page.locator('[data-zahtev-rada="2"] input')).toBeChecked();

    const preuzimanje = page.waitForEvent('download');
    await page.locator('[data-preuzmi]').click();
    expect((await preuzimanje).suggestedFilename()).toBe('Kolokvijum-1-GD1.docx');
    await expect(page.locator('[data-preuzeto]')).toContainText(/preuzeto \d\d:\d\d/);

    // pogrešan fajl ne ide ni do servera
    await page.locator('[data-fajl="DOCX"]').setInputFiles(rad('rad.doc'));
    await expect(page.locator('[data-greska-fajla]')).toContainText('stari format');
    // tuđ fajl: poruka servera doslovno
    f.odbij = 'Ovo nije fajl koji si ti preuzeo. Otpremi svoj fajl.';
    await page.locator('[data-fajl="DOCX"]').setInputFiles(rad());
    await expect(page.locator('[data-greska-fajla]')).toContainText('Ovo nije fajl koji si ti preuzeo.');

    await page.locator('[data-fajl="DOCX"]').setInputFiles(rad());
    await expect(page.locator('[data-primljen="DOCX"]')).toContainText('rad.docx');
    await expect(page.locator('[data-greska-fajla]')).toHaveCount(0);

    // izlazak u Word nije prekršaj
    await page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus')); });
    expect(mock.zahteviZa(/dogadjaj$/, 'POST')).toHaveLength(0);

    await page.locator('[data-predaj]').click();
    await expect(page.getByRole('alertdialog')).toContainText(/Predaješ fajl rad\.docx \(primljen \d\d:\d\d\)\. Posle predaje nema izmena\. Nisi otpremio PDF\./);
    await page.getByRole('alertdialog').getByRole('button', { name: 'Predaj' }).click();

    await expect(page.locator('[data-ukupno]')).toHaveText('17,5 / 40');
    await expect(page.locator('[data-privremeno]')).toBeVisible();
    await expect(page.locator('[data-dokument]')).toHaveAttribute('data-dokument', 'spremno', { timeout: 20_000 });
    await expect(page.frameLocator('iframe[title="Predati dokument"]').locator('section').first()).toContainText('Snimanje terena dronom');
    await expect(page.locator('[data-preuzmi-rad]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Preuzmi' })).toHaveCount(0);
    await expect(page.locator('[data-zahtev="3"] [data-stavka-ton]')).toHaveCount(3);
    await expect(page.locator('[data-zahtev="1"]')).toHaveAttribute('data-ton', 'deo');
    await expect(page.locator('[data-zahtev="1"]')).toContainText('82 % teksta je Times New Roman');
    await expect(page.locator('[data-zahtev="4"]')).toHaveAttribute('data-ton', 'ceka');
    expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('kvacice')))).toEqual([]);
    await bezOzbiljnihKrsenja(page);

    // žalba: kratka ne može, druga ide samo za taj zahtev
    const z = page.locator('[data-zahtev="1"]');
    await z.locator('[data-zalba-otvori]').click();
    await z.locator('[data-zalba-tekst]').fill('Kratko');
    await expect(z.locator('[data-zalba-posalji]')).toBeDisabled();
    await z.locator('[data-zalba-tekst]').fill('Font je svuda Times New Roman, osim u kodu.');
    await z.locator('[data-zalba-posalji]').click();
    await expect(z.locator('[data-zalba="PODNETA"]')).toContainText('Žalba poslata 21. 12. u 11:02');
    expect(f.zalbe).toEqual([{ rb: 1, tekst: 'Font je svuda Times New Roman, osim u kodu.' }]);
    await page.locator('[data-zahtev="2"] h3 button').click();
    await expect(page.locator('[data-zahtev="2"] [data-zalba-otvori]')).toBeVisible();
  });

  test('prekid slanja: isti fajl se šalje ponovo bez biranja; PDF je poseban', async ({ page, mock }) => {
    mock.studentPrijavljen = true;
    const f = new MockFajlTest(mock);
    mock.online.usaoStudent(f.testId);
    await page.goto(`student/test/${f.testId}`);
    let puta = 0;
    await page.route('**/api/public/nalog/testovi/*/fajl', r => (puta++ === 0 ? r.abort('connectionreset') : r.fallback()));
    await page.locator('[data-fajl="DOCX"]').setInputFiles(rad());
    await expect(page.locator('[data-greska-fajla]')).toContainText('Slanje je prekinuto');
    await page.locator('[data-posalji-ponovo]').click();
    await expect(page.locator('[data-primljen="DOCX"]')).toBeVisible();
    await page.locator('[data-fajl="PDF"]').setInputFiles({ name: 'rad.pdf', mimeType: 'application/pdf', buffer: PDF });
    await expect(page.locator('[data-primljen="DOCX"]')).toBeVisible();

    // predat PDF se otvara u svom jezičku, pod CSP-om kontejnera
    const krsenja: string[] = [];
    page.on('console', m => { if (/Content Security Policy/iu.test(m.text())) krsenja.push(m.text()); });
    await page.locator('[data-predaj]').click();
    await page.locator('[data-potvrdi]').click();
    await page.locator('[data-jezicak="PDF"]').click();
    await expect(page.locator('iframe[data-pdf]')).toHaveAttribute('src', /^blob:/);
    expect(krsenja).toEqual([]);
  });

  test('rezultat u nalogu na telefonu: zahtevi prvo, rad sklopljen', async ({ page, mock }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    mock.studentPrijavljen = true;
    const f = new MockFajlTest(mock);
    const p = f.predao();
    f.zalba(p, 1, 'Mislim da treba više poena.');
    Object.assign(p.zahtevi[0].zalba!, { stanje: 'USVOJENA', odgovor: 'U pravu si.', poeniPre: 7.5, poeniPosle: 10 });
    p.zahtevi[0].rucniPoeni = 10;
    await page.goto(`student/test/${f.testId}/rezultat`);
    await expect(page.locator('[data-ukupno]')).toHaveText('20 / 40');
    await page.locator('[data-zahtev="1"] h3 button').click();
    await expect(page.locator('[data-zalba="USVOJENA"]')).toContainText('Usvojena: +2,5 p');
    await expect(page.locator('app-dokument-prikaz')).toBeHidden();
    await page.locator('[data-tvoj-rad]').click();
    await expect(page.locator('[data-dokument]')).toHaveAttribute('data-dokument', 'spremno', { timeout: 20_000 });
    await bezOzbiljnihKrsenja(page);
  });
});
