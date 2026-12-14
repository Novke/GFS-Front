import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PregledPrezentacije, SlajdPregleda } from '../data-access/portal.models';
import { PracenjePosete } from '../data-access/ucenje/pracenje-posete';
import { SazetakPosete, UcenjeApi } from '../data-access/ucenje/ucenje.api';
import { PregledPrezentacijePage, tacanTekst } from './pregled-prezentacije.page';

const URL = 'api/public/nalog/prezentacije/4';

const slajd = (s: Partial<SlajdPregleda> & Pick<SlajdPregleda, 'id' | 'rb' | 'tip'>): SlajdPregleda => ({
  naslov: null, sadrzaj: null, slika: null, pitanje: null, platno: null, zadatak: null, mojOdgovor: null, tacanPoznat: false,
  ...s,
});

const PREGLED: PregledPrezentacije = {
  id: 4, naziv: 'Vežbe 3', tema: 'NACRT', predmetId: 3,
  slajdovi: [
    slajd({ id: 30, rb: 1, tip: 'INFO', naslov: 'Uvod', sadrzaj: 'Tekst slajda' }),
    slajd({
      id: 31, rb: 2, tip: 'PITANJE',
      pitanje: { id: 9, tip: 'JEDAN_TACAN', tekst: 'Koliko je 2+2?', slika: null, vremeSekunde: null,
        opcije: [{ id: 1, rb: 1, tekst: '3', tacna: false }, { id: 2, rb: 2, tekst: '4', tacna: true }],
        brojTacno: null, brojOdstupanje: null, odstupanjeTip: null, jedinica: null, tekstPrikaz: null,
        prihvatljiviOdgovori: null, skalaMinOznaka: null, skalaMaxOznaka: null },
      mojOdgovor: { tekst: '3', tacno: false },
      tacanPoznat: true,
    }),
    slajd({ id: 32, rb: 3, tip: 'ZADATAK', naslov: 'Konverzija', zadatak: { naziv: 'Binarni u dekadni', moji: [], tipovi: [{ tipId: 5, naziv: 'Binarni u dekadni' }] } }),
  ],
};

/** Pregled prezentacije (spec studentskog dela 6.1, 12.9 tačke 8 i 11). */
describe('PregledPrezentacijePage', () => {
  let fixture: ComponentFixture<PregledPrezentacijePage>;
  let http: HttpTestingController;
  /** Sažeci koje je merač poslao (lažni `UcenjeApi`: nikad mreža). */
  let posete: SazetakPosete[];

  const el = () => fixture.nativeElement as HTMLElement;

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function otvori(id = '4'): Promise<void> {
    fixture = TestBed.createComponent(PregledPrezentacijePage);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await stabilno();
  }

  beforeEach(() => {
    posete = [];
    const ucenje: Pick<UcenjeApi, 'posaljiPosetu' | 'javiDogadjaj'> = {
      posaljiPosetu: async t => { posete.push(structuredClone(t)); return true; },
      javiDogadjaj: async () => true,
    };
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: UcenjeApi, useValue: ucenje }],
      deferBlockBehavior: DeferBlockBehavior.Manual,
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('slajdovi redom; renderer tek kad slajd uđe u vidno polje (placeholder do tada)', async () => {
    await otvori();
    http.expectOne(URL).flush(PREGLED);
    await stabilno();
    expect(el().querySelectorAll('li.slajd').length).toBe(3);
    expect(el().querySelectorAll('app-slajd-prikaz').length).toBe(0);
    const blokovi = await fixture.getDeferBlocks();
    await blokovi[0].render(DeferBlockState.Complete);
    fixture.detectChanges();
    expect(el().querySelector('app-slajd-prikaz')?.textContent).toContain('Uvod');
  });

  it('fajlovi uz prezentaciju su na vrhu, iznad slajdova; slanje na mejl; bez fajlova nema odeljka', async () => {
    await otvori();
    http.expectOne(URL).flush({ ...PREGLED, fajlovi: [{ id: 7, naziv: 'Zadaci.docx', vrsta: 'DOCX', velicina: 20480 },
      { id: 9, naziv: 'Skripta.html', vrsta: 'HTML', velicina: 4096 }] });
    await stabilno();
    const odeljak = el().querySelector('[data-fajlovi]')!;
    expect(odeljak.textContent).toContain('Zadaci.docx');
    expect(odeljak.querySelector('[data-fajl="9"] [data-otvori]')?.getAttribute('href')).toBe('/nalog/predmet/3/materijal/9');
    expect(odeljak.querySelector('[data-fajl="7"] [data-otvori]')).toBeNull();
    expect(odeljak.compareDocumentPosition(el().querySelector('li.slajd')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(odeljak.querySelector('[data-preuzmi]')?.getAttribute('href')).toBe('api/public/nalog/fajlovi/7');
    odeljak.querySelector<HTMLButtonElement>('[data-mejl]')!.click();
    http.expectOne('api/public/nalog/fajlovi/7/mejl').flush({ poslatoNa: 'n•••@gmail.com' }, { status: 202, statusText: 'Accepted' });
    await stabilno();
    expect(odeljak.querySelector('[data-poruka]')?.textContent).toBe('Poslato na n•••@gmail.com.');

    fixture.destroy();
    await otvori();
    http.expectOne(URL).flush({ ...PREGLED, fajlovi: [] });
    await stabilno();
    expect(el().querySelector('[data-fajlovi]')).toBeNull();
  });

  it('PITANJE: "Tvoj odgovor" i prekidač tačnog odgovora (samo prikaz, bez zahteva)', async () => {
    await otvori();
    http.expectOne(URL).flush(PREGLED);
    await stabilno();
    expect(el().querySelector('[data-moj-odgovor]')?.textContent).toContain('netačno');
    const dugme = el().querySelector<HTMLButtonElement>('[data-tacan]')!;
    expect(dugme.getAttribute('aria-pressed')).toBe('false');
    dugme.click();
    fixture.detectChanges();
    expect(dugme.getAttribute('aria-pressed')).toBe('true');
    expect(dugme.textContent).toContain('Sakrij');
  });

  it('PITANJE: delimično tačan odgovor (udeo 0,5) piše "Delimično tačno 0,5", ne "netačno"', async () => {
    await otvori();
    const p = structuredClone(PREGLED);
    p.slajdovi[1] = { ...p.slajdovi[1], mojOdgovor: { tekst: 'B, C', tacno: false, udeo: 0.5 } };
    http.expectOne(URL).flush(p);
    await stabilno();
    const tekst = el().querySelector('[data-moj-odgovor]')!.textContent!;
    expect(tekst).toContain('Delimično tačno');
    expect(tekst).toContain('0,5');
    expect(tekst).not.toContain('netačno');
  });

  it('PITANJE bez snimka runde (tacanPoznat: false): nema prekidača tačnog odgovora', async () => {
    await otvori();
    const bezSnimka = structuredClone(PREGLED);
    bezSnimka.slajdovi[1] = { ...bezSnimka.slajdovi[1], tacanPoznat: false, mojOdgovor: null };
    http.expectOne(URL).flush(bezSnimka);
    await stabilno();
    expect(el().querySelector('[data-slajd="31"]')).not.toBeNull();
    expect(el().querySelector('[data-tacan]')).toBeNull();
  });

  it('ZADATAK: tip i "Vežbaj", bez projektorske kartice', async () => {
    await otvori();
    http.expectOne(URL).flush(PREGLED);
    await stabilno();
    const z = el().querySelector('[data-slajd="32"]')!;
    expect(z.textContent).toContain('Tip: Binarni u dekadni');
    expect(z.textContent).toContain('Na ovom slajdu nisi dobio zadatak.');
    expect(z.querySelector('[data-vezbaj]')?.getAttribute('href')).toBe('/nalog/predmet/3/vezbanje/5');
    expect(z.querySelector('app-zadatak-prikaz')).toBeNull();
  });

  it('404 (tuđa ili neodržana prezentacija): "Prezentacija nije pronađena.", bez merača', async () => {
    await otvori();
    http.expectOne(URL).flush({ reason: 'Nije pronađeno.' }, { status: 404, statusText: 'Not Found' });
    await stabilno();
    expect(el().querySelector('[data-nema]')).not.toBeNull();
    expect(posete).toEqual([]);
  });

  describe('podaci o učenju (spec 4.2): merač posete', () => {
    it('pregled prezentacije pravi merač i javlja otkriven tačan samo pri otkrivanju', async () => {
      const otkriven = vi.spyOn(PracenjePosete.prototype, 'otkrivenTacan');
      await otvori();
      expect(posete).toEqual([]); // ne pre nego što je server zabeležio otvaranje
      http.expectOne(URL).flush(PREGLED);
      await stabilno();
      expect(posete).toHaveLength(1);
      expect(posete[0]).toMatchObject({
        vrsta: 'PREZENTACIJA', objekatId: 4, slajdovaUkupno: 3, aktivnoSekundi: 0, ukupnoSekundi: 0, otkriveniTacni: [],
      });

      const dugme = el().querySelector<HTMLButtonElement>('[data-tacan]')!;
      dugme.click(); // otkriva
      fixture.detectChanges();
      dugme.click(); // skriva: ne javlja
      fixture.detectChanges();
      expect(otkriven.mock.calls).toEqual([[31]]);
      dugme.click(); // otkriva ponovo
      fixture.detectChanges();
      expect(otkriven.mock.calls).toEqual([[31], [31]]);

      fixture.destroy();
      expect(posete.at(-1)).toMatchObject({ poseta: posete[0].poseta, otkriveniTacni: [31] });
    });

    it('posmatra karticu svakog slajda ([data-slajd]), ne ceo red liste; jednom po učitavanju', async () => {
      const posmatrani: Element[] = [];
      vi.stubGlobal('IntersectionObserver', class {
        observe(e: Element) { posmatrani.push(e); }
        unobserve() { /* lažni */ }
        disconnect() { /* lažni */ }
        takeRecords() { return []; }
      });
      const posmatraj = vi.spyOn(PracenjePosete.prototype, 'posmatrajSlajdove');
      await otvori();
      http.expectOne(URL).flush(PREGLED);
      await stabilno();
      expect(posmatraj).toHaveBeenCalledTimes(1);
      expect(posmatraj.mock.calls[0][0]).toBe(el().querySelector('ol.slajdovi'));
      expect(posmatrani.map(e => e.getAttribute('data-slajd'))).toEqual(['30', '31', '32']);
      // kartica slajda, ne `li` (ispod nje su "Tvoj odgovor" i tačan odgovor); ZADATAK: njegova sekcija
      expect(posmatrani.every(e => e.tagName !== 'LI')).toBe(true);
      expect(el().querySelectorAll('[data-slajd]').length).toBe(3);
      expect(posmatrani[1].contains(el().querySelector('[data-tacan]'))).toBe(false);
      expect(posmatrani[2].classList.contains('zadatak-slajd')).toBe(true);
      // kartica obuhvata i mesto pre renderera i sam renderer (isti element posle @defer)
      const blokovi = await fixture.getDeferBlocks();
      await blokovi[0].render(DeferBlockState.Complete);
      fixture.detectChanges();
      expect(posmatrani[0].querySelector('app-slajd-prikaz')).not.toBeNull();
      expect(posmatrani[0].isConnected).toBe(true);
    });

    it('druga prezentacija u istoj strani (promena :id): stari merač se završi pre nego što nastane nov', async () => {
      const zavrsi = vi.spyOn(PracenjePosete.prototype, 'zavrsi');
      await otvori();
      http.expectOne(URL).flush(PREGLED);
      await stabilno();
      expect(zavrsi).not.toHaveBeenCalled();
      fixture.componentRef.setInput('id', '5');
      fixture.detectChanges();
      await stabilno();
      expect(zavrsi).toHaveBeenCalledTimes(1);
      const pre = posete.length;
      http.expectOne('api/public/nalog/prezentacije/5').flush({ ...PREGLED, id: 5 });
      await stabilno();
      expect(posete.slice(pre)).toEqual([expect.objectContaining({ vrsta: 'PREZENTACIJA', objekatId: 5 })]);
      expect(posete.at(-1)!.poseta).not.toBe(posete[0].poseta);
    });
  });

  it('tačan odgovor BROJ i KRATAK_TEKST kao tekst', () => {
    const p = PREGLED.slajdovi[1].pitanje!;
    expect(tacanTekst({ ...p, tip: 'BROJ', brojTacno: 12.5, jedinica: 'm', brojOdstupanje: 0.5, odstupanjeTip: 'APSOLUTNO' }))
      .toBe('12,5 m (± 0,5)');
    expect(tacanTekst({ ...p, tip: 'KRATAK_TEKST', prihvatljiviOdgovori: ['for', 'petlja for'] })).toBe('for, petlja for');
    expect(tacanTekst(p)).toBeNull();
  });
});
