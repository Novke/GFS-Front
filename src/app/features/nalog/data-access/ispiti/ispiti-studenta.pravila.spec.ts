import { describe, expect, it } from 'vitest';

import type { UlazIspita } from './ispiti-studenta.models';
import { datumIspita, mojiTestovi, opisUKalendaru, tekstRoka, tekstSmene, tekstUlaza, uKalendaru } from './ispiti-studenta.pravila';

const ulaz = (p: Partial<UlazIspita> = {}): UlazIspita =>
  ({ ispitId: 3, naziv: '1. kolokvijum', mesto: 'učionica 12', mojaSmena: '11:40', trenutnaSmena: '10:10', stanje: 'DRUGA_SMENA', ...p });

describe('ispiti studenta: pravila', () => {
  it('datum, smena, rok, testovi', () => {
    expect(datumIspita(null)).toBe('Datum uskoro');
    expect(datumIspita('2026-12-22')).toBe('utorak 22. 12.');
    expect(tekstSmene({ smena: '10:10', mesto: 'učionica 12' })).toBe('Tvoja smena 10:10 · učionica 12');
    expect(tekstSmene({ smena: null, mesto: 'x' })).toBeNull();
    expect(tekstRoka('2026-12-20T20:00:00')).toBe('Prijava do nedelja 20. 12. u 20:00');
    expect(mojiTestovi({ testovi: [{ id: 1, naziv: 'Teorija' }, { id: 2, naziv: 'Zadaci' }], mojiTestovi: [2] })).toBe('Zadaci');
  });

  it('kalendar: samo neotkazan sa datumom; opis sa smenom ili bez nje', () => {
    expect(uKalendaru({ datum: '2026-12-22', otkazan: false })).toBe(true);
    expect(uKalendaru({ datum: null, otkazan: false })).toBe(false);
    expect(uKalendaru({ datum: '2026-12-22', otkazan: true })).toBe(false);
    expect(opisUKalendaru({ naziv: 'K1', smena: '10:10', mesto: 'učionica 12', naSpisku: true })).toBe('K1 · 10:10 · učionica 12');
    expect(opisUKalendaru({ naziv: 'K1', smena: null, mesto: null, naSpisku: true })).toBe('K1 · smena se objavljuje uskoro');
    expect(opisUKalendaru({ naziv: 'K1', smena: null, mesto: null, naSpisku: false })).toBe('K1 · prijava je otvorena');
  });

  it('ekran čekanja na računaru (spec 6)', () => {
    expect(tekstUlaza(ulaz())).toEqual({
      naslov: 'Tvoja smena je u 11:40 (učionica 12).', tekst: 'Sada je smena 10:10. Nastavnik je obavešten; sačekaj.',
    });
    expect(tekstUlaza(ulaz({ mojaSmena: '08:40' })).naslov).toBe('Tvoja smena je bila u 08:40 (učionica 12).');
    expect(tekstUlaza(ulaz({ stanje: 'NIJE_NA_SPISKU', mojaSmena: null })).naslov).toBe('Nisi na spisku za 1. kolokvijum.');
    expect(tekstUlaza(ulaz({ stanje: 'ODBIJEN' }))).toEqual({
      naslov: 'Nastavnik te nije pustio u ovu smenu.', tekst: 'Dođi u svoju smenu u 11:40 (učionica 12).',
    });
    expect(tekstUlaza(ulaz({ mesto: null })).naslov).toBe('Tvoja smena je u 11:40.');
  });
});
