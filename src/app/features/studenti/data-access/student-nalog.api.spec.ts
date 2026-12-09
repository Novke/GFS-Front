import { describe, expect, it } from 'vitest';

import { oznakaUredjajaNastavnika, StudentUredjajInfo } from './student-nalog.api';

const uredjaj = (u: Partial<StudentUredjajInfo>): StudentUredjajInfo => ({
  id: 1, opis: 'Windows · Chrome', nacin: 'KOD', prviUlaz: '2026-12-09T10:40:00', poslednjiUlaz: '2026-12-09T10:40:00', ...u,
});

describe('oznakaUredjajaNastavnika (karton studenta, T21)', () => {
  it('LTI je Moodle', () => {
    expect(oznakaUredjajaNastavnika(uredjaj({ nacin: 'LTI' }))).toBe('Moodle');
  });

  it('RACUNAR je Računar (ranije se prikazivao kao Kod)', () => {
    expect(oznakaUredjajaNastavnika(uredjaj({ nacin: 'RACUNAR', istice: '2026-12-09T14:40:00' }))).toBe('Računar');
  });

  it('kratka KOD sesija pokazuje do kada važi (HH:mm iz istice, bez pretvaranja zone)', () => {
    expect(oznakaUredjajaNastavnika(uredjaj({ nacin: 'KOD', kratka: true, istice: '2026-12-09T22:40:00' })))
      .toBe('Kod · kratka, do 22:40');
  });

  it('obična KOD sesija je Kod', () => {
    expect(oznakaUredjajaNastavnika(uredjaj({ nacin: 'KOD' }))).toBe('Kod');
    expect(oznakaUredjajaNastavnika(uredjaj({ nacin: 'KOD', kratka: false, istice: '2027-12-09T10:40:00' }))).toBe('Kod');
  });
});
