import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import type { StudentJa } from './nalog.models';
import { SesijaStudenta } from './sesija-studenta';

const ja = (dodatak: Partial<StudentJa> = {}): StudentJa => ({
  indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false, ...dodatak,
});

/** `SesijaStudenta.kratka` (T21, spec 5.7): prati `ja().kratkaSesija`; stari backend (bez polja) i bez `ja` je `false`. */
describe('SesijaStudenta.kratka', () => {
  let sesija: SesijaStudenta;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    sesija = TestBed.inject(SesijaStudenta);
  });

  it('prati ja().kratkaSesija', () => {
    expect(sesija.kratka()).toBe(false);
    sesija.ja.set(ja({ nacin: 'KOD', kratkaSesija: true }));
    expect(sesija.kratka()).toBe(true);
    sesija.ja.set(ja({ nacin: 'KOD', kratkaSesija: false }));
    expect(sesija.kratka()).toBe(false);
    sesija.ja.set(ja({ nacin: 'KOD' }));
    expect(sesija.kratka()).toBe(false);
    sesija.ja.set(ja({ nacin: 'KOD', kratkaSesija: true }));
    sesija.ja.set(null);
    expect(sesija.kratka()).toBe(false);
  });
});
