import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { KonzolaTesta, StudentKonzole } from '../data-access/online.models';
import { PRAG_IZLASKA_S } from '../data-access/online.pravila';
import { dugoIzlazio, OnlineKonzola } from './online-konzola';
import { BEZ_ZAHTEVA_ULAZA } from '../../../core/api/zahtevi-ulaza.testing';

function student(id: number, izmena: Partial<StudentKonzole> = {}): StudentKonzole {
  return {
    primerakId: id, studentId: id, ime: `Ime${id}`, prezime: `Prezime${id}`, indeks: `GD${id}`, grupaTesta: 'A', stanje: 'RADI', popunjeno: 0,
    ukupnoPolja: 2, rokMs: null, produzenjeMin: 0, predato: null, racunar: false, promenaUredjaja: 0, napustanja: 0, napustanjaSekundi: 0,
    drugaMreza: false, prepisivao: false, poeni: null, identitetPotvrdjen: null, ...izmena,
  };
}

function konzola(studenti: StudentKonzole[]): KonzolaTesta {
  return {
    testId: 5, stanje: 'U_TOKU', serverVremeMs: Date.now(), maxPoena: 10, usli: studenti.length, predalo: 0, ukupno: studenti.length, studenti,
    potvrdaIdentiteta: true, cekajuPotvrdu: studenti.length,
    smena: { id: 5, ulazniKod: null, ulazOtvoren: null, pokrenuta: null, rokMs: null, zatvorena: null },
  } as KonzolaTesta;
}

describe('dugoIzlazio', () => {
  it(`prag je ${PRAG_IZLASKA_S} s ukupno van testa`, () => {
    expect(PRAG_IZLASKA_S).toBe(10);
    expect(dugoIzlazio(student(1, { napustanja: 3, napustanjaSekundi: 9 }))).toBe(false);
    expect(dugoIzlazio(student(1, { napustanja: 1, napustanjaSekundi: 10 }))).toBe(true);
  });
});

describe('OnlineKonzola: izlasci', () => {
  // prikaz Tabela (izbor prikaza i raspored su u localStorage, koji drugi specovi u istom radniku mogu da ostave)
  beforeEach(() => localStorage.clear());
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function napravi(studenti: StudentKonzole[]) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), BEZ_ZAHTEVA_ULAZA] });
    const f = TestBed.createComponent(OnlineKonzola);
    f.componentRef.setInput('testId', 5);
    f.componentRef.setInput('stanjeTesta', 'U_TOKU');
    f.detectChanges();
    await Promise.resolve();
    TestBed.inject(HttpTestingController).expectOne(r => r.url.endsWith('test/5/online/konzola')).flush(konzola(studenti));
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  }

  it('red narandžast od praga, oznaka istaknuta; „Izlazili: N“ broji sve koji su izlazili i filtrira', async () => {
    const { f, el } = await napravi([
      student(1),
      student(2, { napustanja: 1, napustanjaSekundi: 4 }),
      student(3, { napustanja: 2, napustanjaSekundi: 12 }),
    ]);
    const red = (id: number) => el.querySelector(`[data-primerak="${id}"]`)!;
    expect(red(3).classList).toContain('izlazio');
    expect(red(3).querySelector('[data-napustanja]')?.classList).toContain('jako');
    expect(red(3).querySelector('[data-napustanja]')?.textContent?.trim()).toBe('⚠ izašao 2× (12 s)');
    expect(red(2).classList).not.toContain('izlazio');
    expect(red(2).querySelector('[data-napustanja]')?.textContent?.trim()).toBe('izašao 1× (4 s)');
    const dugme = el.querySelector<HTMLButtonElement>('[data-izlazili]')!;
    expect(dugme.textContent?.trim()).toBe('Izlazili: 2');
    dugme.click();
    f.detectChanges();
    expect([...el.querySelectorAll('[data-primerak]')].map(r => r.getAttribute('data-primerak'))).toEqual(['2', '3']);
    expect(dugme.getAttribute('aria-pressed')).toBe('true');
    // „Čekaju potvrdu“ preuzima filter; drugi klik skida
    el.querySelector<HTMLButtonElement>('[data-cekaju-potvrdu]')!.click();
    f.detectChanges();
    expect(dugme.getAttribute('aria-pressed')).toBe('false');
    expect(el.querySelectorAll('[data-primerak]')).toHaveLength(3);
    el.querySelector<HTMLButtonElement>('[data-cekaju-potvrdu]')!.click();
    f.detectChanges();
    expect(el.querySelectorAll('[data-primerak]')).toHaveLength(3);
  });

  it('nije ušao, a bira test na računaru: piše u redu; bez oznake servera ostaje „Nije ušao“', async () => {
    const { el } = await napravi([student(1, { stanje: 'NIJE_USAO', biraTest: true }), student(2, { stanje: 'NIJE_USAO' }), student(3, { biraTest: true })]);
    const red = (id: number) => el.querySelector(`[data-primerak="${id}"]`)!.textContent;
    expect(red(1)).toContain('Na računaru, bira test');
    expect(red(2)).toContain('Nije ušao');
    expect(red(3)).toContain('Radi');
  });

  it.each([[true, 0], [false, 1]])('„uređaj N×“ (samo na računaru: %s), u tabeli i u Učionici', async (samoRacunar, oznaka) => {
    localStorage.setItem('gfs.ucionica.raspored.v1.5', JSON.stringify({ redovi: 1, kolone: 1, tabla: 'levo', mesta: { '1-1': 1 } }));
    const { f, el } = await napravi([student(1, { promenaUredjaja: 2 })]);
    f.componentRef.setInput('samoRacunar', samoRacunar);
    f.detectChanges();
    expect(el.querySelectorAll('[data-promena-uredjaja]')).toHaveLength(oznaka);
    el.querySelector<HTMLButtonElement>('[data-prikaz-ucionica]')!.click();
    f.detectChanges();
    const ucionica = el.querySelector('app-ucionica')!;
    expect(ucionica.innerHTML.includes('uređaj 2×')).toBe(!samoRacunar);
    expect(ucionica.innerHTML.includes('promenio uređaj')).toBe(!samoRacunar);
  });

  it('niko nije izlazio: „Izlazili: 0“, filter kaže da niko nije izlazio', async () => {
    const { f, el } = await napravi([student(1)]);
    el.querySelector<HTMLButtonElement>('[data-izlazili]')!.click();
    f.detectChanges();
    expect(el.textContent).toContain('Niko nije izlazio sa testa.');
    expect(el.querySelector('.izlazio')).toBeNull();
  });
});

describe('OnlineKonzola: ponuda „Gde sedi?“ u prikazu Tabela', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
  });

  it('ko je ušao pre otvaranja ne iskače; ko uđe između dva osvežavanja dobija pop-up, klik na mesto ga postavlja', async () => {
    localStorage.clear();
    localStorage.setItem('gfs.ucionica.raspored.v1.5', JSON.stringify({ redovi: 2, kolone: 2, tabla: 'levo', mesta: {} }));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), BEZ_ZAHTEVA_ULAZA] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(OnlineKonzola);
    f.componentRef.setInput('testId', 5);
    f.componentRef.setInput('stanjeTesta', 'U_TOKU');
    f.detectChanges();
    await Promise.resolve();
    http.expectOne(r => r.url.endsWith('test/5/online/konzola')).flush(konzola([student(1), student(2, { stanje: 'NIJE_USAO' })]));
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();

    // sledeće osvežavanje: ušli su 2 i 3
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne(r => r.url.endsWith('test/5/online/konzola')).flush(konzola([student(1), student(2), student(3, { stanje: 'CEKA' })]));
    f.detectChanges();
    const kutija = el.querySelector('[data-ponuda-kutija]')!;
    expect(kutija.textContent).toContain('Ušao: Prezime2 Ime2 (GD2). Gde sedi?');
    expect(kutija.querySelector('[data-ponuda-jos]')!.textContent).toContain('još 1');
    expect(kutija.querySelectorAll('[data-ponuda-mesto]').length).toBe(4);
    expect(el.querySelector('[role="status"]')!.textContent).toContain('Ušao: Prezime2 Ime2');

    kutija.querySelector<HTMLButtonElement>('[data-ponuda-mesto="1-2"]')!.click();
    f.detectChanges();
    expect(JSON.parse(localStorage.getItem('gfs.ucionica.raspored.v1.5')!).mesta).toEqual({ '1-2': 2 });
    // sledeći u redu: 3; „Kasnije“ ga skida bez novog iskakanja
    expect(el.querySelector('[data-ponuda-kutija]')!.textContent).toContain('Prezime3 Ime3');
    el.querySelector<HTMLButtonElement>('[data-ponuda-kasnije]')!.click();
    f.detectChanges();
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne(r => r.url.endsWith('test/5/online/konzola')).flush(konzola([student(1), student(2), student(3)]));
    f.detectChanges();
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();
  });

  it('nema slobodnog mesta: nema ponude; „Otvori Učionicu“ prebacuje prikaz', async () => {
    localStorage.clear();
    localStorage.setItem('gfs.ucionica.raspored.v1.5', JSON.stringify({ redovi: 1, kolone: 1, tabla: 'levo', mesta: { '1-1': 1 } }));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), BEZ_ZAHTEVA_ULAZA] });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(OnlineKonzola);
    f.componentRef.setInput('testId', 5);
    f.componentRef.setInput('stanjeTesta', 'U_TOKU');
    f.detectChanges();
    await Promise.resolve();
    http.expectOne(r => r.url.endsWith('test/5/online/konzola')).flush(konzola([student(1)]));
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne(r => r.url.endsWith('test/5/online/konzola')).flush(konzola([student(1), student(2)]));
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-ponuda-kutija]')).toBeNull();

    // mesto se oslobodi (veća mreža): ponuda se javlja na sledećem osvežavanju
    localStorage.setItem('gfs.ucionica.raspored.v1.5', JSON.stringify({ redovi: 1, kolone: 2, tabla: 'levo', mesta: { '1-1': 1 } }));
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne(r => r.url.endsWith('test/5/online/konzola')).flush(konzola([student(1), student(2)]));
    f.detectChanges();
    el.querySelector<HTMLButtonElement>('[data-ponuda-ucionica]')!.click();
    f.detectChanges();
    expect(el.querySelector('app-ucionica')).toBeTruthy();
    expect(localStorage.getItem('gfs.konzola-prikaz.v1')).toBe('ucionica');
    expect(el.querySelector('[data-novo]')!.getAttribute('data-nerasp')).toBe('2');
    expect(el.querySelectorAll('[data-cilj]').length).toBe(1);
  });
});
