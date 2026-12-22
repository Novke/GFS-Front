import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixture';
import { DOCX, MockFajlTest } from './mock-fajl-test';

/* Test sa fajlom, strana nastavnika (spec testa iz Worda 8): zadaci i uvoz, nov test, konzola, pregled sa žalbama, „Oceni ponovo“. */

const TIP = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const docx = (name: string) => ({ name, mimeType: TIP, buffer: DOCX });
const json = { name: 'zadatak.json', mimeType: 'application/json', buffer: Buffer.from('{}') };

async function izaberi(page: Page, izbor: Locator, vrednost: string): Promise<void> {
  await izbor.click();
  await page.locator(`mat-option[data-vrednost="${vrednost}"]`).click();
  await expect(page.locator('.mat-mdc-select-panel')).toHaveCount(0);
}

async function bezOzbiljnihKrsenja(page: Page): Promise<void> {
  await page.evaluate(() => document.querySelector('mat-sidenav-content')?.scrollTo(0, 0));
  for (const mode of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: mode });
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).length)).toBe(0);
    if (process.env['SNIMCI']) await page.screenshot({ path: `${process.env['SNIMCI']}/n-${Date.now()}-${mode}.png`, fullPage: true });
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).exclude('iframe').analyze();
    expect(r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(' | ')}`))
      .toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test.describe('test sa fajlom: nastavnik', () => {
  test.use({ viewport: { width: 1366, height: 800 } });

  test('zadaci: spisak, uvoz sa izveštajem, detalj i proba provere', async ({ page, mock }) => {
    test.slow();
    new MockFajlTest(mock);
    await page.goto('testovi/fajl-zadaci');
    await expect(page.locator('[data-fajl-zadatak]')).toHaveCount(1);
    await bezOzbiljnihKrsenja(page);
    await page.locator('[data-filter-predmet]').selectOption('1');
    await expect(page).toHaveURL(/predmet=1$/);
    await expect(page.locator('[data-fajl-zadatak]')).toHaveCount(1);
    await page.locator('[data-uvezi-zadatak]').click();
    await page.locator('[data-uvezi]').click();
    await expect(page.getByText('Izaberi definiciju.')).toBeVisible();
    await page.locator('[data-polje-fajla="definicija"]').setInputFiles(json);
    await page.locator('[data-polje-fajla="pocetni"]').setInputFiles(docx('pocetni.docx'));
    await page.locator('[data-polje-fajla="resenje"]').setInputFiles(docx('resenje.docx'));
    await page.locator('[data-uvezi]').click();
    await expect(page.locator('[data-proba-pocetnog] h2')).toHaveText('Početni fajl: 12 / 40');
    await expect(page.locator('[data-proba-resenja] h2')).toHaveText('Rešenje: 17,5 / 40');
    await bezOzbiljnihKrsenja(page);

    await page.locator('[data-otvori-zadatak]').click();
    await expect(page.locator('[data-zahtev-zadatka="1"] dl')).toContainText('margineCm');
    await expect(page.locator('[data-zahtev-zadatka="1"] dl')).toContainText('Times New Roman');
    const delovi = page.locator('[data-zahtev-zadatka="3"] dl');
    await expect(delovi).toHaveCount(3);
    await expect(delovi.nth(0)).toContainText('LISTA · 5 p');
    await expect(delovi.nth(1)).toContainText('TABELA · 2,5 p');
    await expect(delovi.nth(1)).toContainText('zaglavljePodebljano');
    await page.locator('[data-polje-fajla="proba"]').setInputFiles(docx('bilo-koji.docx'));
    await expect(page.locator('[data-proba-zbir]')).toHaveText('17,5 / 40 poena');
    await expect(page.locator('app-dokument-prikaz iframe').contentFrame().locator('.docx').first()).toBeVisible();
    await bezOzbiljnihKrsenja(page);
  });

  test('nov test sa fajlom: predizbor zadatka, izbor studenata i zahtev', async ({ page, mock }) => {
    const f = new MockFajlTest(mock, 'PRIPREMA');
    await page.goto('testovi/novo?nacin=fajl&predmet=1&zadatak=1');
    await expect(page.locator('[data-fajl-forma]')).toBeVisible();
    await expect(page.locator('[data-o-zadatak]')).toContainText('Priprema za test iz Worda');
    await expect(page.locator('[data-o-trajanje]')).toHaveValue('45');
    await page.locator('[data-napravi]').click();
    await expect(page.getByText('Izaberi grupu.')).toBeVisible();
    await izaberi(page, page.locator('[data-o-grupa]'), '1');
    await izaberi(page, page.locator('[data-o-tip]'), '1');
    await expect(page.locator('[data-o-student]').first()).toBeVisible();
    await bezOzbiljnihKrsenja(page);
    await page.locator('[data-napravi]').click();
    await expect(page).toHaveURL(new RegExp(`/testovi/${f.testId}$`));
    expect(f.noviTestovi).toHaveLength(1);
    expect(f.noviTestovi[0]).toMatchObject({ fajlZadatakId: 1, predmetId: 1, grupaId: 1, tipTestaId: 1, trajanjeMin: 45, bezPecata: 'PRIMI_SA_OZNAKOM', pragProlaza: null });
    expect(f.noviTestovi[0].studentIds.length).toBeGreaterThan(0);
    await expect(page.locator('[data-fajl-pripreme]')).toContainText('Numerisani naslovi');
  });

  test('konzola: tok fajla, pečat, dozvola bez pečata i otpremanje umesto studenta', async ({ page, mock }) => {
    const f = new MockFajlTest(mock);
    const p = f.predao();
    p.preuzet = '2026-12-21T10:03:00';
    f.razmena(p, f.predaoDrugi());
    await page.goto(`testovi/${f.testId}?tab=uzivo`);
    const red = page.locator('tr', { has: page.locator('[data-pecat]') });
    await expect(red.locator('[data-tok-fajla]')).toContainText(/preuzeo 10:03 · otpremio \d\d:\d\d/);
    await expect(red.locator('[data-pecat]')).toHaveText('⚠ otpremio tuđ fajl');
    await expect(page.locator('[data-vlasnik]')).toHaveText('njegov fajl kod drugog');
    await expect(page.getByRole('button', { name: /Izlazili/ })).toHaveCount(0);
    await bezOzbiljnihKrsenja(page);

    await red.locator('[data-meni-fajla]').click();
    await expect(page.locator('[data-dozvoli-bez-pecata]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.locator('[data-pecat-odbij]').click();
    await expect.poll(() => f.bezPecata).toBe('ODBIJ');
    await red.locator('[data-meni-fajla]').click();
    await page.locator('[data-dozvoli-bez-pecata]').click();
    await expect(red.locator('[data-bez-pecata-dozvoljeno]')).toBeVisible();

    const biranje = page.waitForEvent('filechooser');
    await red.locator('[data-meni-fajla]').click();
    await page.locator('[data-otpremi-umesto]').click();
    await (await biranje).setFiles(docx('od-nastavnika.docx'));
    await page.locator('[data-potvrdi]').click();
    await expect(red.locator('[data-tok-fajla]')).toContainText('(×2)');
  });

  test('pregled: tabela, ručni poeni, žalba, filter, po zahtevu i „Oceni ponovo“', async ({ page, mock }) => {
    test.slow();
    const f = new MockFajlTest(mock, 'ZAVRSEN');
    const ja = f.predao();
    const drugi = f.predaoDrugi();
    f.zalba(ja, 1, 'Font je svuda isti, molim proveru.');
    f.razmena(ja, drugi);
    f.zadatakIzmenjen = '2026-12-21T18:00:00';
    await page.goto(`testovi/${f.testId}`);
    await expect(page.locator('[data-zalbe-ukupno]')).toHaveText('Žalbe: 1 nerešena');
    await expect(page.locator(`[data-red="${ja.primerakId}"] [data-pecat]`).first()).toHaveText('⚠ otpremio tuđ fajl');
    await expect(page.locator(`[data-red="${drugi.primerakId}"] [data-vlasnik]`)).toHaveText('njegov fajl kod drugog');
    await expect(page.locator(`[data-red="${drugi.primerakId}"] .zbir`)).toContainText('nepotpuno');
    await bezOzbiljnihKrsenja(page);
    await page.locator('[data-samo-zalbe] input').check();
    await expect(page.locator('[data-red]')).toHaveCount(1);
    await page.locator('[data-samo-zalbe] input').uncheck();

    await page.locator(`[data-red="${ja.primerakId}"]`).click();
    await expect(page).toHaveURL(new RegExp(`rad=${ja.primerakId}`));
    await expect(page.locator('[data-metapodaci]')).toContainText('uređivan 37 min');
    await page.reload();
    await expect(page.locator('[data-metapodaci]')).toBeVisible();
    await expect(page.locator('[data-preuzmi-rad]')).toBeVisible();
    await expect(page.locator('.glava [data-pecat]')).toHaveText(/^⚠ otpremio tuđ fajl: \S+ \S+/);
    const prvi = page.locator('[data-zahtev="1"]');
    await expect(prvi.locator('[data-zalba]')).toContainText('Font je svuda isti');
    await expect(page.locator('app-dokument-prikaz iframe').contentFrame().locator('.docx').first()).toBeVisible();
    await bezOzbiljnihKrsenja(page);
    // odbijanje traži odgovor, usvajanje više poena
    await prvi.locator('[data-odbij]').click();
    await expect(prvi.locator('[data-zalba-greska]')).toHaveText('Napiši odgovor studentu.');
    await prvi.locator('[data-zalba-poeni]').fill('7,5');
    await prvi.locator('[data-usvoji]').click();
    await expect(prvi.locator('[data-zalba-greska]')).toContainText('veći od sadašnjih');
    await prvi.locator('[data-zalba-poeni]').fill('9');
    await prvi.locator('[data-usvoji]').click();
    await expect(prvi.locator('[data-zalba]')).toContainText('usvojena');
    await expect(page.locator('[data-rad-zbir]')).toHaveText('19 / 40');
    await expect(page.locator('[data-zalbe-ukupno]')).toHaveText('Žalbe: 0 nerešenih');

    // zahtev bez automatske ocene; nesačuvan unos preživi prelazak na drugog studenta
    const cetvrti = page.locator('[data-zahtev="4"]');
    await cetvrti.locator('h3 button').click();
    await cetvrti.locator('[data-rucni-poeni]').fill('3,1');
    await expect(cetvrti.locator('[data-sacuvaj-ocenu]')).toBeDisabled();
    await cetvrti.locator('[data-rucni-poeni]').fill('3,25');
    const [smer, nazad] = await page.locator('[data-sledeci]').isEnabled() ? ['[data-sledeci]', '[data-prethodni]'] : ['[data-prethodni]', '[data-sledeci]'];
    await page.locator(smer).click();
    await expect(page).not.toHaveURL(new RegExp(`rad=${ja.primerakId}`));
    await page.locator(nazad).click();
    await cetvrti.locator('h3 button').click();
    await expect(cetvrti.locator('[data-rucni-poeni]')).toHaveValue('3,25');
    await cetvrti.locator('[data-sacuvaj-ocenu]').click();
    await expect(page.locator('[data-rad-zbir]')).toHaveText('22,25 / 40');

    // po zahtevu: grupa istog nalaza; ko ima ručne poene ostaje
    await page.locator('[data-nazad-na-tabelu]').click();
    await page.locator('[data-kolona="4"]').click();
    await expect(page.locator('[data-grupa-nalaza]')).toHaveCount(1);
    await expect(page.locator('[data-oceni-grupu]')).toHaveText('Upiši za 1 studenta');
    await bezOzbiljnihKrsenja(page);
    await page.locator('[data-grupa-poeni]').fill('5');
    await page.locator('[data-oceni-grupu]').click();
    await expect.poll(() => drugi.zahtevi[3].rucniPoeni).toBe(5);
    expect(ja.zahtevi[3].rucniPoeni).toBe(3.25);

    // oceni ponovo: proba, pravila iz zadatka, pa upis
    await page.locator('[data-nazad-na-tabelu]').click();
    await page.locator('[data-oceni-ponovo]').click();
    await expect(page.locator('[data-preocena-zbir]')).toHaveText('Menja se 1 zahtev kod 1 studenta: +2,5 p, −0 p');
    await page.locator('[data-preuzmi-pravila] input').check();
    await expect.poll(() => f.preocene.length).toBe(2);
    await expect(page.locator('[data-preocena-zbir]')).toBeVisible();
    await page.locator('[data-upisi-preocenu]').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(f.preocene).toEqual([{ proba: true, preuzmiIzZadatka: false }, { proba: true, preuzmiIzZadatka: true }, { proba: false, preuzmiIzZadatka: true }]);
  });
});
