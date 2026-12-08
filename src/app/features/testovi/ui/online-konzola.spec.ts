import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { KonzolaTesta, StudentKonzole } from '../data-access/online.models';
import { PRAG_IZLASKA_S } from '../data-access/online.pravila';
import { dugoIzlazio, OnlineKonzola } from './online-konzola';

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
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  async function napravi(studenti: StudentKonzole[]) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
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

  it('niko nije izlazio: „Izlazili: 0“, filter kaže da niko nije izlazio', async () => {
    const { f, el } = await napravi([student(1)]);
    el.querySelector<HTMLButtonElement>('[data-izlazili]')!.click();
    f.detectChanges();
    expect(el.textContent).toContain('Niko nije izlazio sa testa.');
    expect(el.querySelector('.izlazio')).toBeNull();
  });
});
