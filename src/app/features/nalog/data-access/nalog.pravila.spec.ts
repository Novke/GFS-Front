import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import type { NacinPrijave, StudentJa, UredjajInfo } from './nalog.models';
import { javnoNazad, KOD, opisSesije, oznakaUredjaja, PORUKA_ODJAVI_NASTAVNIKA, porukaGreske, putanjaCilja, samoCifreKoda } from './nalog.pravila';

describe('nalog.pravila', () => {
  it('samoCifreKoda: nalepljen kod sa razmacima, crticom ili tekstom oko njega', () => {
    expect(samoCifreKoda(' 123 456 ')).toBe('123456');
    expect(samoCifreKoda('123-456')).toBe('123456');
    expect(samoCifreKoda('Kod: 654321.')).toBe('654321');
    expect(samoCifreKoda('12345678')).toBe('123456');
    expect(KOD.test('123456')).toBe(true);
    expect(KOD.test('12345')).toBe(false);
  });

  it('porukaGreske: 401/429/503 doslovno, mreža i ostale 5xx opšte', () => {
    const e = (status: number, error: unknown) => new HttpErrorResponse({ status, error });
    expect(porukaGreske(e(401, { reason: 'Kod nije ispravan ili je istekao.' }))).toBe('Kod nije ispravan ili je istekao.');
    expect(porukaGreske(e(429, { reason: 'Previše pokušaja. Pokušaj ponovo kasnije.' }))).toBe('Previše pokušaja. Pokušaj ponovo kasnije.');
    expect(porukaGreske(e(503, { reason: 'Slanje koda trenutno nije moguće. Javi se nastavniku.' })))
      .toBe('Slanje koda trenutno nije moguće. Javi se nastavniku.');
    expect(porukaGreske(e(503, 'x'))).toBe('Sistemska greška. Pokušaj ponovo.');
    expect(porukaGreske(e(500, { reason: 'detalj servera' }))).toBe('Sistemska greška. Pokušaj ponovo.');
    expect(porukaGreske(e(0, null))).toBe('Nema veze sa serverom.');
    expect(porukaGreske(new Error('x'))).toBe('Sistemska greška. Pokušaj ponovo.');
  });

  it.each(['uzivo', 'uzivo/ABC123', 'upis/tok_en-1', 'nalog', 'nalog/moodle', 'nalog?x=1', 'uzivo?kod=1'])(
    'javnoNazad(%s): javna ruta prolazi',
    v => expect(javnoNazad(v)).toBe(v),
  );

  it.each([
    'predavanja/3', 'studenti', '', 'prijava?nazad=nalog', 'nalozi', 'uzivox/1', 'upisi', 'uzivo%2F1', '//evil.com', 'https://x',
    '/\\evil', 'javascript:alert(1)', 'nalog/../predavanja',
    'nalog/%2e%2e/x', 'uzivo/%2F%2Fevil', null, undefined,
  ])('javnoNazad(%s): nastavnička ili nebezbedna putanja je null (kao da je nema)', v => {
    expect(javnoNazad(v)).toBeNull();
  });

  it('putanjaCilja: bez query-ja i završne kose crte', () => {
    expect(putanjaCilja('nalog')).toBe('nalog');
    expect(putanjaCilja('nalog/?x=1')).toBe('nalog');
    expect(putanjaCilja('nalog/moodle?greska=x')).toBe('nalog/moodle');
  });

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

  it('PORUKA_ODJAVI_NASTAVNIKA je tekst servera (409 na POST racunar/zahtev)', () => {
    expect(PORUKA_ODJAVI_NASTAVNIKA).toBe('Odjavi se kao nastavnik.');
  });
});
