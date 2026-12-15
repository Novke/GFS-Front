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

  it('nagoveštaj kanala pobeđuje stariji odgovor upita, ali samo kratko i nikad za završeno', () => {
    const n = { id: 8, vreme: 1_000 };
    expect(posleUpita(null, n, 1_000 + NAGOVESTAJ_MS - 1, new Set())).toBe(8);
    expect(posleUpita(5, n, 2_000, new Set())).toBe(8);
    expect(posleUpita(8, n, 2_000, new Set())).toBe(8);
    expect(posleUpita(9, n, 2_000, new Set())).toBe(9);
    expect(posleUpita(null, n, 1_000 + NAGOVESTAJ_MS, new Set())).toBeNull();
    expect(posleUpita(null, n, 2_000, new Set([8]))).toBeNull();
    expect(posleUpita(4, null, 2_000, new Set())).toBe(4);
  });
});
