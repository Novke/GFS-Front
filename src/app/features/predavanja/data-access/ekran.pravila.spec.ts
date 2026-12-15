import { describe, expect, it } from 'vitest';

import type { IzvodjenjeNaPredavanju } from '../../../core/api/prezentacije-predavanja.api';
import { NAGOVESTAJ_MS, aktivnoIzvodjenje, posleUpita, rezimEkrana } from './ekran.pravila';

const iz = (id: number, status: 'AKTIVNO' | 'ZAVRSENO'): IzvodjenjeNaPredavanju => ({
  id, status, prezentacija: { id: 1, naziv: 'P' }, pocetak: '2026-12-16T10:00:00', kraj: null, brojUcesnika: 0, brojPitanja: 0, cuvanje: true,
});

describe('pravila Ekrana', () => {
  it('aktivno izvođenje: najveći id među aktivnima, bez završenih', () => {
    expect(aktivnoIzvodjenje([], new Set())).toBeNull();
    expect(aktivnoIzvodjenje([iz(3, 'ZAVRSENO')], new Set())).toBeNull();
    expect(aktivnoIzvodjenje([iz(4, 'AKTIVNO'), iz(7, 'AKTIVNO'), iz(9, 'ZAVRSENO')], new Set())).toBe(7);
    // stari odgovor upita još kaže AKTIVNO za izvođenje koje je ugrađena publika već videla završeno
    expect(aktivnoIzvodjenje([iz(4, 'AKTIVNO'), iz(7, 'AKTIVNO')], new Set([7]))).toBe(4);
    expect(aktivnoIzvodjenje([iz(7, 'AKTIVNO')], new Set([7]))).toBeNull();
  });

  it('režim po prednosti: izvođenje, tabla, predavanje', () => {
    expect(rezimEkrana(5, true)).toEqual({ tip: 'izvodjenje', id: 5 });
    expect(rezimEkrana(null, true)).toEqual({ tip: 'tabla' });
    expect(rezimEkrana(null, false)).toEqual({ tip: 'predavanje' });
  });

  it('nagoveštaj kanala pobeđuje upit koji ga još ne vidi, ali samo kratko i nikad za završeno', () => {
    const n = { id: 8, vreme: 1_000, izbor: false };
    expect(posleUpita([], n, 1_000 + NAGOVESTAJ_MS - 1, new Set())).toBe(8);
    expect(posleUpita([iz(5, 'AKTIVNO')], n, 2_000, new Set())).toBe(8);
    expect(posleUpita([iz(8, 'AKTIVNO')], n, 2_000, new Set())).toBe(8);
    expect(posleUpita([iz(9, 'AKTIVNO')], n, 2_000, new Set())).toBe(9);           // odgovor na „pitaj” ne gazi novije
    expect(posleUpita([], n, 1_000 + NAGOVESTAJ_MS, new Set())).toBeNull();
    expect(posleUpita([], n, 2_000, new Set([8]))).toBeNull();
    expect(posleUpita([iz(8, 'ZAVRSENO')], n, 2_000, new Set())).toBeNull();      // upit ga već vidi završeno
    expect(posleUpita([iz(4, 'AKTIVNO')], null, 2_000, new Set())).toBe(4);
  });

  it('izbor nastavnika (konzola koju je poslednju koristio) ostaje i kad je starije, dok je aktivno', () => {
    const izbor = { id: 5, vreme: 1_000, izbor: true };
    const daleko = 1_000 + NAGOVESTAJ_MS * 10;
    expect(posleUpita([iz(5, 'AKTIVNO'), iz(7, 'AKTIVNO')], izbor, daleko, new Set())).toBe(5);
    expect(posleUpita([iz(5, 'AKTIVNO'), iz(7, 'AKTIVNO')], { ...izbor, izbor: false }, daleko, new Set())).toBe(7);
    expect(posleUpita([iz(5, 'ZAVRSENO'), iz(7, 'AKTIVNO')], izbor, daleko, new Set())).toBe(7);
    expect(posleUpita([iz(5, 'AKTIVNO'), iz(7, 'AKTIVNO')], izbor, daleko, new Set([5]))).toBe(7);
    // upit još ne vidi izabrano (tek pokrenuto): kratko pobeđuje i novije
    expect(posleUpita([iz(7, 'AKTIVNO')], izbor, 2_000, new Set())).toBe(5);
    expect(posleUpita([iz(7, 'AKTIVNO')], izbor, daleko, new Set())).toBe(7);
  });
});
