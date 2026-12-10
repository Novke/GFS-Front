import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { TestListItem } from '../../../core/api/testovi.models';
import type { UcionicaInfo } from '../../../core/api/ucionice.models';
import { NotificationStore } from '../../../core/state/notification.store';
import { KonzolaTesta } from '../data-access/online.models';
import { MeraTeksta } from '../ui/kartica-mesta/mera-teksta';
import { NASLOV_KARTICE_ID } from '../ui/kartica-mesta/rasirena-kartica.dialog';
import { danasIso } from '../ui/ucionica-uzivo/ucionica-uzivo.model';
import { konzolaTesta, mestoInfo, stKonzole, ucionicaInfo } from '../ui/ucionica-uzivo/ucionica-uzivo.testing';
import { UcionicaUzivoStrana } from './ucionica-uzivo';

/* Strana „Učionica uživo“ (spec 8.3, 11.2): mesta sa servera, kartica po studentu, raširena kartica, potvrda na svim testovima. */

const DAN = '2026-12-09T';

function stavka(id: number, naziv: string, o: Partial<TestListItem> = {}): TestListItem {
  return {
    id, datum: danasIso(), tipTesta: { id, naziv } as TestListItem['tipTesta'], maxPoena: 20, pragProlaza: null, pregledan: false,
    predmet: { id: 1, naziv: 'Uvod' } as TestListItem['predmet'], grupa: { id: 1, naziv: 'GD-2026' } as TestListItem['grupa'], brojPolaganja: 2,
    prosek: null, procenatProlaznosti: null, nacin: 'ONLINE', stanjeOnline: 'U_TOKU', ...o,
  };
}

const strana = (content: TestListItem[]) => ({ content, page: { size: 100, number: 0, totalElements: content.length, totalPages: 1 } });
const jeKonzola = (url: string, testId?: number) => (testId === undefined ? url.endsWith('/online/konzola') : url.endsWith(`test/${testId}/online/konzola`));
const tekst = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/gu, ' ').trim();

/**
 * Dva praćena testa (1 = Zadaci, 2 = Teorija). Ana (student 1) je ušla u oba i sedi na Klupi 1 · 1 glavne učionice (mesto sa servera,
 * na primerku 10 testa 1); na testu 2 je njen primerak 11. Bora (student 2) je ušao samo u test 1 i nema mesto.
 */
const dveKonzole = (anaSedi = true) => [
  konzolaTesta(1, [
    stKonzole(1, { popunjeno: 7, ukupnoPolja: 13, napustanja: 1, napustanjaSekundi: 6, mesto: anaSedi ? mestoInfo(1, 1, 1, `${DAN}10:12:00`) : null }),
    stKonzole(2),
  ], { cekajuPotvrdu: 2 }),
  konzolaTesta(2, [
    stKonzole(1, { primerakId: 11, stanje: 'PREDAO', poeni: 18, napustanja: 1, napustanjaSekundi: 6 }),
    stKonzole(2, { primerakId: 21, stanje: 'NIJE_USAO' }),
  ], { cekajuPotvrdu: 1 }),
];

/**
 * Ana (student 1) je ušla u oba testa, a vodeći i ciljni primerak joj se razlikuju (spec 8.3): na testu 1 (primerak 10) indeks čeka potvrdu,
 * pa je on ciljni; na testu 2 (primerak 11) indeks je potvrđen, a mesto je postavljeno kasnije, pa je on vodeći (kartica i mesto). Isto mesto
 * `gde` na oba primerka (`null` = bez mesta). Bora (student 2) je ušao samo u test 1 i nema mesto.
 */
const razlicitiPrimerci = (gde: { ucionicaId: number; red: number; kolona: number } | null = { ucionicaId: 1, red: 1, kolona: 1 }) => {
  const mesto = (vreme: string) => (gde ? mestoInfo(gde.ucionicaId, gde.red, gde.kolona, `${DAN}${vreme}`) : null);
  return [
    konzolaTesta(1, [stKonzole(1, { mesto: mesto('10:05:00') }), stKonzole(2)], { cekajuPotvrdu: 2 }),
    konzolaTesta(2, [
      stKonzole(1, { primerakId: 11, identitetPotvrdjen: `${DAN}10:14:00`, mesto: mesto('10:12:00') }),
      stKonzole(2, { primerakId: 21, stanje: 'NIJE_USAO' }),
    ]),
  ];
};

describe('Učionica uživo (strana)', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MeraTeksta, useValue: { verzija: signal(0), mera: (t: string, tezina: number) => t.length * (tezina === 400 ? 0.55 : 0.6) } },
      ],
    });
    vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
      .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
  });
  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
    TestBed.inject(HttpTestingController).verify();
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach(e => e.remove());
  });

  /** otvara stranu: spisak učionica (glavna 5 × 3), spisak testova i prve konzole praćenih testova */
  async function napravi(konzole: KonzolaTesta[], ucionice: UcionicaInfo[] = [ucionicaInfo(1, 5, 3)]) {
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(UcionicaUzivoStrana);
    f.detectChanges();
    http.expectOne(r => r.url.endsWith('ucionice')).flush(ucionice);
    const spisak = http.expectOne(r => r.url.endsWith('test/pretraga'));
    expect(spisak.request.params.get('pregledan')).toBe('false');
    expect(spisak.request.params.get('size')).toBe('100');
    spisak.flush(strana([
      stavka(1, '1. kolokvijum – zadaci'), stavka(2, '1. kolokvijum – teorija'), stavka(3, 'Domaći test', { nacin: 'PAPIR', stanjeOnline: null }),
      stavka(4, '2. kolokvijum – zadaci', { stanjeOnline: 'PRIPREMA' }), stavka(5, 'Probni kolokvijum', { stanjeOnline: 'ZAVRSEN' }),
    ]));
    f.detectChanges();
    await new Promise(r => setTimeout(r));
    for (const k of konzole) http.expectOne(r => jeKonzola(r.url, k.testId)).flush(k);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, http };
  }

  /** raširena kartica mesta (klik na karticu), sa pušten detaljima primeraka */
  async function otvoriKarticu(f: ComponentFixture<UcionicaUzivoStrana>, http: HttpTestingController, kljuc: string): Promise<void> {
    document.querySelector<HTMLElement>(`[data-mesto="${kljuc}"] .kartica`)!.click();
    await vi.waitFor(() => expect(document.getElementById(NASLOV_KARTICE_ID)).toBeTruthy());
    f.detectChanges();
    pustiDetalje(f, http);
  }

  function pustiDetalje(f: ComponentFixture<UcionicaUzivoStrana>, http: HttpTestingController): void {
    http.match(r => r.url.includes('/detalji')).forEach(r => r.flush({
      primerakId: 10, usao: `${DAN}10:12:04`, predato: null, nacinPredaje: null, uredjaj: null, dogadjaji: [],
    }));
    f.detectChanges();
  }

  it('prati testove u toku, nudi današnji u pripremi; kartica po studentu na mestu sa servera, red po testu, narandžasta preko oba testa', async () => {
    const { el, f } = await napravi(dveKonzole());
    const trake = [...el.querySelectorAll('[data-traka-testa]')].map(t => t.getAttribute('data-traka-testa'));
    expect(trake).toEqual(['1', '2', '4']);
    expect(el.querySelector('[data-traka-testa="4"] [data-otvori-ulaz]')).toBeTruthy();
    // završen test se ne nudi dok ga nastavnik ne otvori dugmetom
    const dugme = el.querySelector<HTMLButtonElement>('[data-prikazi-zavrsene]')!;
    expect(dugme.textContent).toContain('Prikaži završene (1)');
    dugme.click();
    f.detectChanges();
    expect([...el.querySelectorAll('[data-traka-testa]')].map(t => t.getAttribute('data-traka-testa'))).toEqual(['1', '2', '4', '5']);
    expect(dugme.textContent).toContain('Sakrij završene');
    dugme.click();
    f.detectChanges();
    expect(el.querySelector('[data-traka-testa="5"]')).toBeNull();
    expect(el.querySelector('[data-traka-testa="1"] [data-brojaci]')!.textContent).toContain('Čekaju potvrdu: 2');

    const ana = el.querySelector('[data-mesto="1-1"]')!;
    expect(ana.getAttribute('data-student')).toBe('1');
    expect(ana.querySelector('app-kartica-mesta')).toBeTruthy();
    expect(ana.querySelectorAll('[data-red]')).toHaveLength(2);
    const kartica = ana.querySelector('.kartica')!;
    // 6 s + 6 s van testa preko oba testa: narandžasta
    expect(kartica.classList).toContain('dugo');
    expect(kartica.getAttribute('aria-label')).toBe('Klupa 1 · 1: Ime1 Prez1, indeks nije potvrđen. Otvori detalje');
    // Bora je ušao u jedan test i nema mesto: u traci „Nisu raspoređeni“
    expect([...el.querySelectorAll('[data-nerasp]')].map(x => x.getAttribute('data-nerasp'))).toEqual(['2']);
    // nema starog rasporeda u pregledaču ni menija kartice
    expect(el.querySelector('[data-isprazni]')).toBeNull();
  });

  it('„Potvrdi indeks“ iz raširene kartice potvrđuje na oba testa, redom; delimična greška imenuje test koji nije uspeo', async () => {
    const { f, http } = await napravi(dveKonzole());
    const greska = vi.spyOn(TestBed.inject(NotificationStore), 'greska');
    await otvoriKarticu(f, http, '1-1');
    // blok po praćenom testu u raširenoj kartici
    expect([...document.querySelectorAll('[data-blok-testa] h3')].map(h => tekst(h))).toEqual(['Zadaci', 'Teorija']);
    const potvrdi = document.querySelector<HTMLElement>('[data-radnja="potvrdi"]')!;
    expect(tekst(potvrdi)).toBe('Potvrdi indeks (na 2 testa)');
    potvrdi.click();
    f.detectChanges();
    const prvi: TestRequest = http.expectOne(r => r.url.endsWith('test/1/online/primerci/10/identitet'));
    expect(prvi.request.body).toEqual({ potvrdjen: true, napomena: null });
    // drugi tek posle prvog (server zaključava povezane primerke)
    http.expectNone(r => r.url.endsWith('test/2/online/primerci/11/identitet'));
    prvi.flush(dveKonzole()[0]);
    http.expectOne(r => r.url.endsWith('test/2/online/primerci/11/identitet'))
      .flush({ reason: 'Evidentiranje je završeno.' }, { status: 409, statusText: 'Conflict' });
    expect(greska).toHaveBeenCalledWith('Indeks nije potvrđen na testu Teorija: Evidentiranje je završeno. Potvrđen je na: Zadaci.');
    pustiDetalje(f, http);
  });

  it('„Gde sedi?“: ko uđe između osvežavanja je „novo“; klik na mesto šalje PUT na ciljni primerak, pa se osvežavaju sve praćene konzole', async () => {
    const { f, el, http } = await napravi(dveKonzole());
    expect(el.querySelector('[data-novo]')).toBeNull();
    expect(el.querySelector('[data-cilj]')).toBeNull();

    // sledeće osvežavanje: Ceca (3) je ušla u test 1
    document.dispatchEvent(new Event('visibilitychange'));
    const [k1, k2] = dveKonzole();
    k1.studenti.push(stKonzole(3, { ime: 'Ceca', prezime: 'Cvetić', indeks: 'GD3', stanje: 'CEKA' }));
    http.expectOne(r => jeKonzola(r.url, 1)).flush(k1);
    http.expectOne(r => jeKonzola(r.url, 2)).flush(k2);
    http.expectOne(r => r.url.endsWith('test/pretraga')).flush(strana([stavka(1, '1. kolokvijum – zadaci'), stavka(2, '1. kolokvijum – teorija')]));
    f.detectChanges();
    // nov spisak odmah osvežava konzole praćenih testova (isti podaci)
    await new Promise(r => setTimeout(r));
    http.match(r => jeKonzola(r.url)).forEach(r => r.flush(jeKonzola(r.request.url, 1) ? k1 : k2));
    f.detectChanges();
    expect(el.querySelector('[data-novo]')!.getAttribute('data-nerasp')).toBe('3');
    expect(el.querySelector('[data-ponuda] [role="status"]')!.textContent).toContain('Ušao: Cvetić Ceca (GD3). Gde sedi?');
    expect(el.querySelectorAll('[data-cilj]')).toHaveLength(14);

    el.querySelector<HTMLButtonElement>('[data-cilj][data-mesto="2-1"]')!.click();
    f.detectChanges();
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('test/1/online/primerci/30/mesto'));
    expect(put.request.body).toEqual({ ucionicaId: 1, red: 2, kolona: 1, potvrdi: false });
    // ništa unapred: mreža se ne menja dok ne stigne odgovor, a osvežavanje se ne šalje dok PUT leti
    expect(el.querySelector('[data-mesto="2-1"]')!.hasAttribute('data-student')).toBe(false);
    document.dispatchEvent(new Event('visibilitychange'));
    http.match(r => r.url.endsWith('test/pretraga')).forEach(r => r.flush(strana([stavka(1, '1. kolokvijum – zadaci'), stavka(2, '1. kolokvijum – teorija')])));
    f.detectChanges();
    await new Promise(r => setTimeout(r));
    http.expectNone(r => jeKonzola(r.url));
    // drugi klik na isto mesto dok PUT leti: nema drugog zahteva
    el.querySelector<HTMLButtonElement>('[data-cilj][data-mesto="2-1"]')!.click();
    http.expectNone(r => r.method === 'PUT');

    const posle = dveKonzole();
    posle[0].studenti.push(stKonzole(3, { ime: 'Ceca', prezime: 'Cvetić', indeks: 'GD3', stanje: 'CEKA', mesto: mestoInfo(1, 2, 1, `${DAN}10:20:00`) }));
    put.flush({ konzola: posle[0], potvrda: null });
    f.detectChanges();
    // posle promene mesta: konzole svih praćenih testova
    const osvezene = http.match(r => jeKonzola(r.url));
    expect(osvezene.map(r => r.request.url.match(/test\/(\d+)\//u)![1]).sort()).toEqual(['1', '2']);
    for (const r of osvezene) r.flush(jeKonzola(r.request.url, 1) ? posle[0] : posle[1]);
    f.detectChanges();
    expect(el.querySelector('[data-mesto="2-1"]')!.getAttribute('data-student')).toBe('3');
    expect(el.querySelector('[data-novo]')).toBeNull();
    expect(el.querySelector('[data-cilj]')).toBeNull();
  });

  it('smeštanje kroz „ko je ovde?“ potvrđuje indeks na ciljnom primerku; grešku potvrde javlja dijalog jednom, mesto ostaje', async () => {
    const { f, el, http } = await napravi(dveKonzole());
    const greska = vi.spyOn(TestBed.inject(NotificationStore), 'greska');
    el.querySelector<HTMLElement>('[data-mesto="1-2"]')!.click();
    f.detectChanges();
    await vi.waitFor(() => expect(tekst(document.querySelector('h2[mat-dialog-title]'))).toBe('Klupa 1 · 2: ko je ovde?'));
    document.querySelector<HTMLElement>('[data-kandidat="2"] [data-izaberi]')!.click();
    const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('test/1/online/primerci/20/mesto'));
    expect(put.request.body).toEqual({ ucionicaId: 1, red: 1, kolona: 2, potvrdi: true });
    const posle = dveKonzole();
    posle[0].studenti[1] = stKonzole(2, { mesto: mestoInfo(1, 1, 2, `${DAN}10:21:00`) });
    put.flush({ konzola: posle[0], potvrda: { greska: 'Smena je zatvorena.' } });
    f.detectChanges();
    http.match(r => jeKonzola(r.url)).forEach(r => r.flush(jeKonzola(r.request.url, 1) ? posle[0] : posle[1]));
    f.detectChanges();
    expect(el.querySelector('[data-mesto="1-2"]')!.getAttribute('data-student')).toBe('2');
    expect(greska).toHaveBeenCalledExactlyOnceWith('Mesto je sačuvano; indeks nije potvrđen: Smena je zatvorena.');
  });

  it('„Ukloni sa mesta“: DELETE na vodeći primerak (onaj sa mestom), pa osvežavanje svih praćenih konzola', async () => {
    const { f, el, http } = await napravi(dveKonzole());
    await otvoriKarticu(f, http, '1-1');
    document.querySelector<HTMLElement>('[data-radnja="ukloni-mesto"]')!.click();
    f.detectChanges();
    const del = http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('test/1/online/primerci/10/mesto'));
    const posle = dveKonzole(false);
    del.flush(posle[0]);
    f.detectChanges();
    const osvezene = http.match(r => jeKonzola(r.url));
    expect(osvezene).toHaveLength(2);
    for (const r of osvezene) r.flush(jeKonzola(r.request.url, 1) ? posle[0] : posle[1]);
    f.detectChanges();
    pustiDetalje(f, http);
    expect(el.querySelector('[data-mesto="1-1"]')!.hasAttribute('data-student')).toBe(false);
    expect([...el.querySelectorAll('[data-nerasp]')].map(x => x.getAttribute('data-nerasp')).sort()).toEqual(['1', '2']);
  });

  it('vodeći i ciljni primerak se razlikuju: „Premesti…“ šalje PUT na ciljni (test 1, indeks čeka), ne na vodeći', async () => {
    const { f, el, http } = await napravi(razlicitiPrimerci());
    expect(el.querySelector('[data-mesto="1-1"]')!.getAttribute('data-student')).toBe('1');
    await otvoriKarticu(f, http, '1-1');
    document.querySelector<HTMLElement>('[data-radnja="premesti"]')!.click();
    f.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-cilj][data-mesto="2-1"]')!.click();
    f.detectChanges();
    const put = http.expectOne(r => r.method === 'PUT');
    expect(put.request.url).toMatch(/test\/1\/online\/primerci\/10\/mesto$/u);
    expect(put.request.body).toEqual({ ucionicaId: 1, red: 2, kolona: 1, potvrdi: false });
    const posle = razlicitiPrimerci({ ucionicaId: 1, red: 2, kolona: 1 });
    put.flush({ konzola: posle[0], potvrda: null });
    f.detectChanges();
    http.match(r => jeKonzola(r.url)).forEach(r => r.flush(jeKonzola(r.request.url, 1) ? posle[0] : posle[1]));
    f.detectChanges();
    pustiDetalje(f, http);
    expect(el.querySelector('[data-mesto="2-1"]')!.getAttribute('data-student')).toBe('1');
  });

  it('vodeći i ciljni primerak se razlikuju: „ko je ovde?“ šalje PUT na ciljni (test 1) sa potvrdom indeksa', async () => {
    // Ana sedi u Učionici 2 (vodeći, test 2), pa je u „ko je ovde?“ glavne učionice među studentima iz druge učionice
    const { f, el, http } = await napravi(razlicitiPrimerci({ ucionicaId: 2, red: 3, kolona: 3 }), [ucionicaInfo(1, 5, 3), ucionicaInfo(2, 5, 3)]);
    el.querySelector<HTMLElement>('[data-mesto="1-2"]')!.click();
    f.detectChanges();
    await vi.waitFor(() => expect(tekst(document.querySelector('h2[mat-dialog-title]'))).toBe('Klupa 1 · 2: ko je ovde?'));
    document.querySelector<HTMLElement>('[data-kandidat="1"][data-deo="druga-ucionica"] [data-izaberi]')!.click();
    const put = http.expectOne(r => r.method === 'PUT');
    expect(put.request.url).toMatch(/test\/1\/online\/primerci\/10\/mesto$/u);
    expect(put.request.body).toEqual({ ucionicaId: 1, red: 1, kolona: 2, potvrdi: true });
    const posle = razlicitiPrimerci({ ucionicaId: 1, red: 1, kolona: 2 });
    put.flush({ konzola: posle[0], potvrda: null });
    f.detectChanges();
    http.match(r => jeKonzola(r.url)).forEach(r => r.flush(jeKonzola(r.request.url, 1) ? posle[0] : posle[1]));
    f.detectChanges();
    expect(el.querySelector('[data-mesto="1-2"]')!.getAttribute('data-student')).toBe('1');
  });

  it('vodeći i ciljni primerak se razlikuju: „Ukloni sa mesta“ šalje DELETE na vodeći (test 2, novije mesto), ne na ciljni', async () => {
    const { f, el, http } = await napravi(razlicitiPrimerci());
    await otvoriKarticu(f, http, '1-1');
    document.querySelector<HTMLElement>('[data-radnja="ukloni-mesto"]')!.click();
    f.detectChanges();
    const del = http.expectOne(r => r.method === 'DELETE');
    expect(del.request.url).toMatch(/test\/2\/online\/primerci\/11\/mesto$/u);
    const posle = razlicitiPrimerci(null);
    del.flush(posle[1]);
    f.detectChanges();
    http.match(r => jeKonzola(r.url)).forEach(r => r.flush(jeKonzola(r.request.url, 1) ? posle[0] : posle[1]));
    f.detectChanges();
    pustiDetalje(f, http);
    expect(el.querySelector('[data-mesto="1-1"]')!.hasAttribute('data-student')).toBe(false);
    expect([...el.querySelectorAll('[data-nerasp]')].map(x => x.getAttribute('data-nerasp')).sort()).toEqual(['1', '2']);
  });

  it('radnja testa iz raširene kartice ide na primerak tog testa („Označi prepisivanje“ na Teoriji)', async () => {
    const { f, http } = await napravi(dveKonzole());
    await otvoriKarticu(f, http, '1-1');
    document.querySelector<HTMLElement>('[data-blok-testa="2"] [data-akcija="prepisivao"]')!.click();
    f.detectChanges();
    const zahtev = http.expectOne(r => r.url.includes('test/2/online/primerci/11/prepisivao'));
    zahtev.flush(dveKonzole()[1]);
    f.detectChanges();
    pustiDetalje(f, http);
  });

  it('isključen test se ne prati: nestaje iz kartice, izbor se pamti', async () => {
    const { f, el, http } = await napravi(dveKonzole());
    const prati = el.querySelector<HTMLInputElement>('[data-traka-testa="2"] [data-prati] input')!;
    prati.click();
    f.detectChanges();
    await new Promise(r => setTimeout(r));
    // praćen ostaje samo test 1 (njegova konzola se odmah osvežava); test 2 se više ne čita
    http.match(r => jeKonzola(r.url, 1)).forEach(r => r.flush(dveKonzole()[0]));
    http.expectNone(r => jeKonzola(r.url, 2));
    f.detectChanges();
    expect(el.querySelector('[data-mesto="1-1"]')!.querySelectorAll('[data-red]')).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem('gfs.ucionica-uzivo.testovi.v1')!)).toEqual({ 2: false });
  });
});
