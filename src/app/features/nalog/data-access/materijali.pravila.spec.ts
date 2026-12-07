import { describe, expect, it } from 'vitest';

import type { FajloviPrezentacije } from '../../../shared/util/fajlovi';
import {
  StavkaMaterijala, brojTipova, casovi, deoIzUpita, fajlova, ispiti, kadaJeIspit, karticeIspita, slajdova, spojiMaterijale,
} from './materijali.pravila';
import type { PrezentacijaStudenta, TemaVezbanja } from './portal.models';

const fajl = (id: number) => ({ id, naziv: `f${id}.docx`, vrsta: 'DOCX' as const, velicina: 100 });

function stavka(id: number, s: Partial<StavkaMaterijala> = {}): StavkaMaterijala {
  return {
    id, naziv: `P${id}`, vezba: null, ispit: null, ispitDatum: null, odrzana: null, slajdova: null, pregled: false, fajlovi: [], ...s,
  };
}

describe('materijali.pravila', () => {
  it.each([
    ['ispiti', 'ispiti'],
    ['vezbanje', 'vezbanje'],
    ['casovi', 'casovi'],
    [null, 'casovi'],
    [undefined, 'casovi'],
    ['', 'casovi'],
    ['ISPITI', 'casovi'],
    ['kolokvijum', 'casovi'],
  ] as const)('deoIzUpita(%s) = %s', (v, deo) => {
    expect(deoIzUpita(v)).toBe(deo);
  });

  describe('spojiMaterijale', () => {
    it('stariji backend (bez vezba, ispit, ispitDatum): sve je čas, polja su null', () => {
      const prez: PrezentacijaStudenta[] = [{ id: 7, naziv: 'Konverzije', odrzana: '2026-10-20T10:00:00', slajdova: 3 }];
      const fajl7: FajloviPrezentacije[] = [{ prezentacijaId: 7, naziv: 'Konverzije', odrzana: '2026-10-20T10:00:00', fajlovi: [fajl(1)] }];
      expect(spojiMaterijale(prez, fajl7)).toEqual([{
        id: 7, naziv: 'Konverzije', vezba: null, ispit: null, ispitDatum: null, odrzana: '2026-10-20T10:00:00', slajdova: 3,
        pregled: true, fajlovi: [fajl(1)],
      }]);
    });

    it('unija po id-u: samo u prezentacijama (bez fajlova), samo u fajlovima (bez pregleda), u oba (jedna stavka)', () => {
      const s = spojiMaterijale(
        [
          { id: 1, naziv: 'Samo slajdovi', odrzana: '2026-10-01T10:00:00', slajdova: 5 },
          { id: 2, naziv: 'Oba', odrzana: '2026-10-08T10:00:00', slajdova: 9, vezba: 2 },
        ],
        [
          { prezentacijaId: 2, naziv: 'Oba (fajlovi)', odrzana: '2026-10-08T11:00:00', fajlovi: [fajl(20)], vezba: 3 },
          { prezentacijaId: 3, naziv: 'Samo fajlovi', odrzana: '2026-10-15T10:00:00', fajlovi: [fajl(30)], vezba: 4 },
        ],
      );
      expect(s.map(x => [x.id, x.naziv, x.pregled, x.slajdova, x.fajlovi.length, x.vezba, x.odrzana])).toEqual([
        [1, 'Samo slajdovi', true, 5, 0, null, '2026-10-01T10:00:00'],
        // spisak prezentacija ima prednost za naziv, datum i broj vežbe
        [2, 'Oba', true, 9, 1, 2, '2026-10-08T10:00:00'],
        [3, 'Samo fajlovi', false, null, 1, 4, '2026-10-15T10:00:00'],
      ]);
    });

    it('oznaka ispita iz bilo kog spiska, trimovana; prazna je null, a datum važi samo uz oznaku i samo ispravan', () => {
      const s = spojiMaterijale(
        [
          { id: 1, naziv: 'A', odrzana: '2026-12-02T10:00:00', slajdova: 3, ispit: '  1. kolokvijum ', ispitDatum: '2026-12-09' },
          { id: 2, naziv: 'B', odrzana: '2026-12-02T10:00:00', slajdova: 3, ispit: '   ', ispitDatum: '2026-12-09' },
          { id: 3, naziv: 'C', odrzana: null, slajdova: 3, ispit: null, ispitDatum: '2026-12-09' },
        ],
        [
          { prezentacijaId: 4, naziv: 'D', odrzana: null, fajlovi: [], ispit: 'Teorija', ispitDatum: '2026-02-30' },
          { prezentacijaId: 5, naziv: 'E', odrzana: null, fajlovi: [], ispit: 'Ispit', ispitDatum: null },
          // spisak prezentacija bez oznake (npr. stariji odgovor u kešu), spisak fajlova sa njom
          { prezentacijaId: 3, naziv: 'C', odrzana: null, fajlovi: [], ispit: '2. kolokvijum', ispitDatum: '2027-01-13' },
        ],
      );
      expect(s.map(x => [x.id, x.ispit, x.ispitDatum])).toEqual([
        [1, '1. kolokvijum', '2026-12-09'],
        [2, null, null],
        [3, '2. kolokvijum', '2026-12-09'],
        [4, 'Teorija', null],
        [5, 'Ispit', null],
      ]);
    });

    it('prazni i nedostajući spiskovi', () => {
      expect(spojiMaterijale(null, undefined)).toEqual([]);
      expect(spojiMaterijale([], [])).toEqual([]);
    });
  });

  it('casovi: bez ispita, od najnovije održane; neodržane na kraj, isti datum noviji id prvi', () => {
    const s = [
      stavka(1, { odrzana: '2026-10-14T10:00:00' }),
      stavka(2, { odrzana: '2026-12-02T10:00:00' }),
      stavka(3, { odrzana: null }),
      stavka(4, { odrzana: '2026-11-18T10:00:00', ispit: '1. kolokvijum' }),
      stavka(5, { odrzana: '2026-11-11T10:00:00' }),
      stavka(6, { odrzana: '2026-11-11T10:00:00' }),
      stavka(7, { odrzana: '2026-11-11' }),
    ];
    expect(casovi(s).map(x => x.id)).toEqual([2, 6, 5, 7, 1, 3]);
  });

  it('ispiti: predstojeći po datumu (danas ulazi), bez datuma posle njih; prošli od najnovijeg', () => {
    const s = [
      stavka(1, { ispit: 'Teorija', ispitDatum: null }),
      stavka(2, { ispit: '2. kolokvijum', ispitDatum: '2027-01-13' }),
      stavka(3, { ispit: '1. kolokvijum', ispitDatum: '2026-12-09' }),
      stavka(4, { ispit: 'Stari rok', ispitDatum: '2026-06-10' }),
      stavka(5, { ispit: 'Juče', ispitDatum: '2026-12-06' }),
      stavka(6, { ispit: 'Danas', ispitDatum: '2026-12-07' }),
      stavka(7, { ispit: null, odrzana: '2026-12-02T10:00:00' }),
      stavka(8, { ispit: 'Bez datuma 2', ispitDatum: null }),
    ];
    const { predstojeci, prosli } = ispiti(s, '2026-12-07');
    expect(predstojeci.map(x => x.id)).toEqual([6, 3, 2, 1, 8]);
    expect(prosli.map(x => x.id)).toEqual([5, 4]);
  });

  it('ispiti: ništa', () => {
    expect(ispiti([stavka(1)], '2026-12-07')).toEqual({ predstojeci: [], prosli: [] });
  });

  it('karticeIspita: predstojeći pa prošli, HTML odvojen od ostalih fajlova, „Prošli ispiti” ispred prve prošle', () => {
    const html = { id: 31, naziv: 'Skripta.html', vrsta: 'HTML' as const, velicina: 10 };
    const k = karticeIspita([
      stavka(1, { ispit: 'Junski rok', ispitDatum: '2026-06-10' }),
      stavka(2, { ispit: '1. kolokvijum', ispitDatum: '2026-12-09', fajlovi: [html, fajl(32)] }),
      stavka(3, { ispit: 'Stari', ispitDatum: '2026-01-20' }),
      stavka(4),
    ], '2026-12-07');
    expect(k.map(x => [x.s.id, x.prosao, x.prviProsli, x.kada])).toEqual([
      [2, false, false, 'sreda 9. 12. · za 2 dana'],
      [1, true, true, 'sreda 10. 6.'],
      [3, true, false, 'utorak 20. 1.'],
    ]);
    expect(k[0].html).toEqual([html]);
    expect(k[0].ostali).toEqual([fajl(32)]);
  });

  it.each([
    ['2026-12-07', 'ponedeljak 7. 12. · danas'],
    ['2026-12-08', 'utorak 8. 12. · sutra'],
    ['2026-12-09', 'sreda 9. 12. · za 2 dana'],
    ['2026-12-28', 'ponedeljak 28. 12. · za 21 dan'],
    ['2026-12-18', 'petak 18. 12. · za 11 dana'],
    ['2026-12-06', 'nedelja 6. 12.'],
  ])('kadaJeIspit(%s, danas 2026-12-07) = %s', (datum, tekst) => {
    expect(kadaJeIspit(datum, '2026-12-07')).toBe(tekst);
  });

  it('kadaJeIspit bez datuma: prazno', () => {
    expect(kadaJeIspit(null, '2026-12-07')).toBe('');
  });

  it('brojTipova: zbir tipova po temama', () => {
    const teme = [{ naziv: 'A', tipovi: [{}, {}] }, { naziv: 'B', tipovi: [{}] }, { naziv: 'C', tipovi: [] }] as unknown as TemaVezbanja[];
    expect(brojTipova(teme)).toBe(3);
    expect(brojTipova([])).toBe(0);
    expect(brojTipova(null)).toBe(0);
  });

  it.each([
    [1, '1 slajd', 'fajl'], [2, '2 slajda', 'fajla'], [4, '4 slajda', 'fajla'], [5, '5 slajdova', 'fajlova'],
    [11, '11 slajdova', 'fajlova'], [12, '12 slajdova', 'fajlova'], [21, '21 slajd', 'fajl'], [22, '22 slajda', 'fajla'],
    [42, '42 slajda', 'fajla'], [0, '0 slajdova', 'fajlova'],
  ])('oblici za %i: %s, %s', (n, s, f) => {
    expect(slajdova(n)).toBe(s);
    expect(fajlova(n)).toBe(f);
  });
});
