import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { javnoNazad, KOD, PORUKA_ODJAVI_NASTAVNIKA, porukaGreske, putanjaCilja, samoCifreKoda } from './nalog.pravila';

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

  it.each(['uzivo', 'uzivo/ABC123', 'upis/tok_en-1', 'nalog', 'nalog/moodle', 'nalog?x=1', 'uzivo?kod=1', 'test', 'test?x=1'])(
    'javnoNazad(%s): javna ruta prolazi',
    v => expect(javnoNazad(v)).toBe(v),
  );

  it.each([
    'predavanja/3', 'studenti', '', 'prijava?nazad=nalog', 'nalozi', 'uzivox/1', 'upisi', 'uzivo%2F1', '//evil.com', 'https://x',
    '/\\evil', 'javascript:alert(1)', 'nalog/../predavanja',
    'nalog/%2e%2e/x', 'uzivo/%2F%2Fevil', null, undefined,
    // `test` je samo tačna strana prijave računara (T21): `test/3`, `test/new` su stara nastavnička preusmerenja na `/testovi`
    'test/3', 'test/new', 'test/', 'testovi', 'testx', 'test%3Fx',
  ])('javnoNazad(%s): nastavnička ili nebezbedna putanja je null (kao da je nema)', v => {
    expect(javnoNazad(v)).toBeNull();
  });

  it('putanjaCilja: bez query-ja i završne kose crte', () => {
    expect(putanjaCilja('nalog')).toBe('nalog');
    expect(putanjaCilja('nalog/?x=1')).toBe('nalog');
    expect(putanjaCilja('nalog/moodle?greska=x')).toBe('nalog/moodle');
  });

  it('PORUKA_ODJAVI_NASTAVNIKA je tekst servera (409 na POST racunar/zahtev)', () => {
    expect(PORUKA_ODJAVI_NASTAVNIKA).toBe('Odjavi se kao nastavnik.');
  });
});
