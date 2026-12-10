import { describe, expect, it } from 'vitest';

import type { NacinPrijave, StudentJa, UredjajInfo } from './nalog.models';
import { opisSesije, oznakaUredjaja } from './uredjaj.pravila';

describe('uredjaj.pravila', () => {
  /** Tab Ja (T21, spec 5.8): oznaka uređaja po načinu prijave; kratka KOD sesija sa vremenom iz `istice` (HH:mm, bez pretvaranja zone). */
  describe('oznakaUredjaja', () => {
    const u = (nacin: NacinPrijave, dodatak: Partial<UredjajInfo> = {}): UredjajInfo => ({
      id: 1, opis: 'Chrome na Windows', nacin, prviUlaz: '2026-12-09T10:40:00', poslednjiUlaz: '2026-12-09T10:40:00', trenutni: false,
      ...dodatak,
    });

    it('LTI je Moodle', () => expect(oznakaUredjaja(u('LTI'))).toBe('Moodle'));
    it('RACUNAR je računar u učionici', () => expect(oznakaUredjaja(u('RACUNAR'))).toBe('Računar u učionici'));
    it('kratka KOD sesija: do zatvaranja pregledača, najkasnije do HH:mm', () => {
      expect(oznakaUredjaja(u('KOD', { kratka: true, istice: '2026-12-09T22:40:00' })))
        .toBe('Kod · do zatvaranja pregledača, najkasnije do 22:40');
    });
    it('KOD bez kratka (i stari backend) je kod na mejl', () => {
      expect(oznakaUredjaja(u('KOD'))).toBe('Kod na mejl');
      expect(oznakaUredjaja(u('KOD', { kratka: false, istice: '2027-12-09T10:40:00' }))).toBe('Kod na mejl');
    });
    it('kratka KOD sesija bez istice: bez vremena', () => {
      expect(oznakaUredjaja(u('KOD', { kratka: true }))).toBe('Kod · do zatvaranja pregledača');
    });
  });

  /** Traka „Odjavi se” u ljusci naloga (T21, spec 5.7): opis sesije ili `null` kad trake nema. */
  describe('opisSesije', () => {
    const ja = (dodatak: Partial<StudentJa> = {}): StudentJa => ({
      indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false, ...dodatak,
    });

    it('bez studenta nema trake', () => {
      expect(opisSesije(null, 'racunar')).toBeNull();
      expect(opisSesije(null, 'telefon')).toBeNull();
    });

    it('RACUNAR sesija ima svoju traku, ne ovu', () => {
      expect(opisSesije(ja({ nacin: 'RACUNAR' }), 'racunar')).toBeNull();
      expect(opisSesije(ja({ nacin: 'RACUNAR' }), 'telefon')).toBeNull();
      expect(opisSesije(ja({ nacin: 'RACUNAR', kratkaSesija: true }), 'racunar')).toBeNull();
    });

    it.each(['telefon', 'racunar'] as const)('kratka sesija (%s): do zatvaranja pregledača', vrsta => {
      expect(opisSesije(ja({ nacin: 'KOD', kratkaSesija: true }), vrsta)).toBe('do zatvaranja pregledača');
    });

    it('LTI na računaru: Moodle, 12 sati bez korišćenja; na telefonu nema trake', () => {
      expect(opisSesije(ja({ nacin: 'LTI' }), 'racunar')).toBe('preko Moodle-a (odjavljuje se posle 12 sati bez korišćenja)');
      expect(opisSesije(ja({ nacin: 'LTI' }), 'telefon')).toBeNull();
    });

    it('duga KOD sesija (i stari backend bez nacin) na računaru: zapamćen; na telefonu nema trake', () => {
      expect(opisSesije(ja({ nacin: 'KOD' }), 'racunar')).toBe('zapamćen na ovom računaru');
      expect(opisSesije(ja({ nacin: 'KOD', kratkaSesija: false }), 'racunar')).toBe('zapamćen na ovom računaru');
      expect(opisSesije(ja(), 'racunar')).toBe('zapamćen na ovom računaru');
      expect(opisSesije(ja({ nacin: 'KOD' }), 'telefon')).toBeNull();
      expect(opisSesije(ja(), 'telefon')).toBeNull();
    });
  });
});
