import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { LOCAL_ERRORS } from './api-error';
import { NAJVISE_OTVORENIH, ObavestenjaApi, ObavestenjeInfo, tekstObavestenja, vezaObavestenja } from './obavestenja.api';

const obavestenje = (izmene: Partial<ObavestenjeInfo> = {}): ObavestenjeInfo => ({
  id: 1, vrsta: 'NE_STIZE_KOD', studentId: 4, studentIme: 'Ana Primerović', indeks: 'GD1/2025',
  podaci: { indeks: 'GD1/2025', imaMejl: true, uredjaj: 'ZAPAMCEN' }, kreirano: '2026-10-19T10:00:00', procitano: null, reseno: null,
  ...izmene,
});

describe('tekstObavestenja', () => {
  it('NE_STIZE_KOD: ime studenta', () => {
    expect(tekstObavestenja(obavestenje())).toBe('Ne stiže kod: Ana Primerović');
  });

  it('NE_STIZE_KOD: "nema mejl" i "nepoznat uređaj"', () => {
    expect(tekstObavestenja(obavestenje({ podaci: { imaMejl: false, uredjaj: 'NEPOZNAT' } })))
      .toBe('Ne stiže kod: Ana Primerović · nema mejl · nepoznat uređaj');
    expect(tekstObavestenja(obavestenje({ podaci: { imaMejl: false } }))).toBe('Ne stiže kod: Ana Primerović · nema mejl');
    expect(tekstObavestenja(obavestenje({ podaci: { uredjaj: 'NEPOZNAT' } }))).toBe('Ne stiže kod: Ana Primerović · nepoznat uređaj');
  });

  it('bez studenta (nepostojeći indeks): indeks, pa indeks iz podataka', () => {
    expect(tekstObavestenja(obavestenje({ studentId: null, studentIme: null, indeks: 'XX9/2025', podaci: null })))
      .toBe('Ne stiže kod: XX9/2025');
    expect(tekstObavestenja(obavestenje({ studentId: null, studentIme: null, indeks: null, podaci: { indeks: 'YY1' } })))
      .toBe('Ne stiže kod: YY1');
    expect(tekstObavestenja(obavestenje({ studentId: null, studentIme: '  ', indeks: null, podaci: {} }))).toBe('Ne stiže kod: —');
    // indeks u tri dela: nepoznat student se prikazuje sa godinom iz zahteva
    expect(tekstObavestenja(obavestenje({ studentId: null, studentIme: null, indeks: 'GD9', godina: 2025, podaci: null })))
      .toBe('Ne stiže kod: GD9/2025');
  });

  it('PREVISE_KODOVA', () => {
    expect(tekstObavestenja(obavestenje({ vrsta: 'PREVISE_KODOVA', podaci: { imaMejl: false } }))).toBe('Previše zahteva za kod: Ana Primerović');
  });
});

describe('ULAZ_VAN_SMENE', () => {
  const ulaz = (podaci: ObavestenjeInfo['podaci']) => obavestenje({ vrsta: 'ULAZ_VAN_SMENE', podaci });

  it('tekst: ime, ispit i zašto čeka', () => {
    expect(tekstObavestenja(ulaz({ ispitId: 3, ispit: '1. kolokvijum', naSpisku: true, smenaStudenta: '11:40', trenutnaSmena: '10:10' })))
      .toBe('Čeka ulaz: Ana Primerović · 1. kolokvijum · raspoređen u 11:40');
    expect(tekstObavestenja(ulaz({ ispitId: 3, ispit: '1. kolokvijum', naSpisku: false, smenaStudenta: null })))
      .toBe('Čeka ulaz: Ana Primerović · 1. kolokvijum · nije na spisku');
  });

  it('veza vodi na dan ispita, a bez id-ja na spisak ispita (ne na karticu studenta)', () => {
    expect(vezaObavestenja(ulaz({ ispitId: 3 }))).toEqual({ putanja: ['/ispiti', 3], query: { k: 'dan' }, oznaka: 'Ispit' });
    expect(vezaObavestenja(ulaz(null))).toEqual({ putanja: ['/ispiti'], query: null, oznaka: 'Ispiti' });
  });
});

const mnogoNajava = (podaci: ObavestenjeInfo['podaci']): ObavestenjeInfo => obavestenje({
  vrsta: 'MNOGO_NAJAVA', studentId: null, studentIme: null, indeks: null, podaci,
});

describe('MNOGO_NAJAVA', () => {
  const podaci = {
    stavkaId: 7, datum: '2030-11-06', pocetak: '10:00', kraj: '13:00', predmet: 'Geodezija 1', grupa: 'GD-2026', broj: 6, prag: 5,
  };

  it('tekst: predmet, grupa, dan i datum, broj; nikad ime ni razlog', () => {
    expect(tekstObavestenja(mnogoNajava(podaci))).toBe('Mnogo najava odsustva: Geodezija 1 · GD-2026 · sreda 6. 11. (6)');
  });

  it('tekst bez podataka ne puca', () => {
    expect(tekstObavestenja(mnogoNajava(null))).toBe('Mnogo najava odsustva: —');
    expect(tekstObavestenja(mnogoNajava({ predmet: ' ', broj: 9 }))).toBe('Mnogo najava odsustva: — (9)');
  });

  it('veza: termini od dana termina; bez ispravnog datuma samo termini', () => {
    expect(vezaObavestenja(mnogoNajava(podaci))).toEqual({ putanja: ['/raspored/termini'], query: { od: '2030-11-06' }, oznaka: 'Termin' });
    expect(vezaObavestenja(mnogoNajava({ datum: '6.11.2030' }))).toEqual({ putanja: ['/raspored/termini'], query: null, oznaka: 'Termini' });
  });

  it('veza ostalih vrsta: kartica studenta, ili ništa bez studenta', () => {
    expect(vezaObavestenja(obavestenje())).toEqual({ putanja: ['/studenti', 4], query: null, oznaka: 'Kartica' });
    expect(vezaObavestenja(obavestenje({ studentId: null }))).toBeNull();
  });
});

describe('ObavestenjaApi', () => {
  let api: ObavestenjaApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ObavestenjaApi);
    http = TestBed.inject(HttpTestingController);
  });

  it('otvorena: prvih 10, tiho', () => {
    api.otvorena({ tiho: true }).subscribe();
    const req = http.expectOne(r => r.url === 'api/obavestenja');
    expect(req.request.params.get('stanje')).toBe('otvorena');
    expect(req.request.params.get('page')).toBe('0');
    expect(req.request.params.get('size')).toBe(String(NAJVISE_OTVORENIH));
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
    req.flush({ content: [], page: { size: 10, number: 0, totalElements: 0, totalPages: 0 } });
  });

  it('broj i akcije', () => {
    api.broj({ tiho: true }).subscribe();
    expect(http.expectOne('api/obavestenja/broj').request.context.get(LOCAL_ERRORS)).toBe(true);
    api.procitano(3).subscribe();
    const procitano = http.expectOne('api/obavestenja/3/procitano');
    expect(procitano.request.method).toBe('POST');
    expect(procitano.request.context.get(LOCAL_ERRORS)).toBe(false);
    api.reseno(3).subscribe();
    expect(http.expectOne('api/obavestenja/3/reseno').request.method).toBe('POST');
    api.procitajSve().subscribe();
    expect(http.expectOne('api/obavestenja/procitaj-sve').request.method).toBe('POST');
    http.verify();
  });
});
