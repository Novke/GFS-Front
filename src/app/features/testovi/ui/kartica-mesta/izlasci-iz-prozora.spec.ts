import { describe, expect, it } from 'vitest';

import type { DogadjajTesta } from '../../data-access/online.models';
import { Izlazak, izlasciIzProzora } from './izlasci-iz-prozora';

/** Događaj u 11:mm:ss istog dana (server šalje `LocalDateTime` bez zone). */
const d = (vreme: string, vrsta: string, detalj: string | null = null): DogadjajTesta => ({ vreme: `2026-12-09T11:${vreme}`, vrsta, detalj });
const ms = (vreme: string) => Date.parse(`2026-12-09T11:${vreme}`);

interface Test { dogadjaji: DogadjajTesta[]; radi?: boolean; napoljuOdMs?: number | null }
const jedan = (t: Test, sadaMs = ms('59:00')) =>
  izlasciIzProzora([{ testId: 5, oznaka: 'Teorija 10:10', radi: false, napoljuOdMs: null, ...t }], sadaMs);
const krajevi = (x: Izlazak[]) => x.map(i => [i.kraj, i.trajanjeMs]);

describe('Raširena kartica: niz izlazaka iz prozora (spec 8.5)', () => {
  type Slucaj = [string, Test, (string | number | null)[][]];
  // [opis, događaji testa, očekivano [kraj, trajanjeMs] najnoviji prvi]
  const slucajevi: Slucaj[] = [
    ['VRATIO sa ispravnim brojem u detalju: trajanje je detalj (ms)',
      { dogadjaji: [d('31:07', 'NAPUSTIO'), d('31:20', 'VRATIO', '8000')] }, [['vratio', 8000]]],
    ['VRATIO sa neispravnim detaljem: razlika vremena',
      { dogadjaji: [d('31:07', 'NAPUSTIO'), d('31:20', 'VRATIO', 'abc')] }, [['vratio', 13_000]]],
    ['VRATIO bez detalja: razlika vremena',
      { dogadjaji: [d('31:07', 'NAPUSTIO'), d('31:20', 'VRATIO')] }, [['vratio', 13_000]]],
    ['VRATIO sa negativnim ili decimalnim detaljem: razlika vremena',
      { dogadjaji: [d('31:07', 'NAPUSTIO'), d('31:20', 'VRATIO', '-5'), d('32:00', 'NAPUSTIO'), d('32:02', 'VRATIO', '1.5')] },
      [['vratio', 2_000], ['vratio', 13_000]]],
    ['USAO posle NAPUSTIO: prešao na drugi uređaj',
      { dogadjaji: [d('02:10', 'NAPUSTIO'), d('03:25', 'USAO')] }, [['drugi-uredjaj', 75_000]]],
    ['PREUZEO posle NAPUSTIO: prešao na drugi uređaj',
      { dogadjaji: [d('02:10', 'NAPUSTIO'), d('03:25', 'PREUZEO')] }, [['drugi-uredjaj', 75_000]]],
    ['PREDAO završava izlazak: trajanje do predaje',
      { dogadjaji: [d('40:00', 'NAPUSTIO'), d('42:30', 'PREDAO')] }, [['test-zavrsen', 150_000]]],
    ['ISTEK završava izlazak',
      { dogadjaji: [d('40:00', 'NAPUSTIO'), d('45:00', 'ISTEK')] }, [['test-zavrsen', 300_000]]],
    ['PONISTEN završava izlazak',
      { dogadjaji: [d('40:00', 'NAPUSTIO'), d('40:30', 'PONISTEN')] }, [['test-zavrsen', 30_000]]],
    ['dva NAPUSTIO zaredom: prvi bez zabeleženog kraja i bez trajanja',
      { dogadjaji: [d('10:00', 'NAPUSTIO'), d('11:00', 'NAPUSTIO'), d('11:05', 'VRATIO', '5000')] },
      [['vratio', 5_000], ['nije-zabelezen', null]]],
    ['otvoren dok radi, sa napoljuOdMs: sada, trajanje teče do sadaMs',
      { dogadjaji: [d('31:07', 'NAPUSTIO')], radi: true, napoljuOdMs: ms('31:07') }, [['sada', 42_000]]],
    ['otvoren posle predaje: kraj nije zabeležen',
      { dogadjaji: [d('31:07', 'NAPUSTIO')], radi: false, napoljuOdMs: null }, [['nije-zabelezen', null]]],
    ['otvoren, ne radi (npr. istekao, neobrađen), a server kaže da je napolju: kraj nije zabeležen',
      { dogadjaji: [d('31:07', 'NAPUSTIO')], radi: false, napoljuOdMs: ms('31:07') }, [['nije-zabelezen', null]]],
    ['otvoren dok radi, ali server ne kaže da je napolju: kraj nije zabeležen',
      { dogadjaji: [d('31:07', 'NAPUSTIO')], radi: true, napoljuOdMs: null }, [['nije-zabelezen', null]]],
    ['ostali događaji ne ulaze u niz i ne završavaju izlazak', {
      dogadjaji: [
        d('00:00', 'USAO'), d('10:00', 'NAPUSTIO'), d('10:01', 'PRODUZENJE', '5'), d('10:02', 'VRACEN'), d('10:03', 'IDENTITET_POTVRDJEN', 'bez lične'),
        d('10:04', 'IDENTITET_POVUCEN'), d('10:05', 'RACUNAR_OD_NASTAVNIKA'), d('10:20', 'VRATIO', '20000'),
      ],
    }, [['vratio', 20_000]]],
    ['bez izlazaka: prazan niz', { dogadjaji: [d('00:00', 'USAO'), d('40:00', 'PREDAO')] }, []],
  ];

  it.each(slucajevi)('%s', (_opis, t, ocekivano) => {
    expect(krajevi(jedan(t, ms('31:49')))).toEqual(ocekivano);
  });

  it('izlazak nosi vreme izlaska, test, oznaku i indeks u nizu servera', () => {
    const x = jedan({ dogadjaji: [d('00:00', 'USAO'), d('31:07', 'NAPUSTIO'), d('31:20', 'VRATIO', '8000')] });
    expect(x).toEqual([{ vremeMs: ms('31:07'), testId: 5, oznaka: 'Teorija 10:10', trajanjeMs: 8000, kraj: 'vratio', redosled: 1 }]);
  });

  it('najnoviji prvi', () => {
    const x = jedan({ dogadjaji: [d('10:00', 'NAPUSTIO'), d('10:05', 'VRATIO', '5000'), d('20:00', 'NAPUSTIO'), d('20:08', 'VRATIO', '8000')] });
    expect(x.map(i => i.vremeMs)).toEqual([ms('20:00'), ms('10:00')]);
  });

  it('isto vreme: noviji je izlazak sa većim indeksom u nizu servera', () => {
    const x = jedan({ dogadjaji: [d('10:00', 'NAPUSTIO'), d('10:00', 'VRATIO', '0'), d('10:00', 'NAPUSTIO'), d('10:03', 'VRATIO', '3000')] });
    expect(x.map(i => [i.redosled, i.trajanjeMs])).toEqual([[2, 3000], [0, 0]]);
  });

  it('sada: trajanje teče sa sadaMs', () => {
    const t: Test = { dogadjaji: [d('31:07', 'NAPUSTIO')], radi: true, napoljuOdMs: ms('31:07') };
    expect(jedan(t, ms('31:49'))[0].trajanjeMs).toBe(42_000);
    expect(jedan(t, ms('33:07'))[0].trajanjeMs).toBe(120_000);
  });

  it('dva testa se spajaju u jedan niz, najnoviji prvi', () => {
    const x = izlasciIzProzora([
      { testId: 5, oznaka: 'Teorija 10:10', radi: true, napoljuOdMs: ms('31:07'),
        dogadjaji: [d('02:10', 'NAPUSTIO'), d('03:25', 'PREUZEO'), d('31:07', 'NAPUSTIO')] },
      { testId: 9, oznaka: 'Zadaci 10:10', radi: false, napoljuOdMs: null,
        dogadjaji: [d('24:51', 'NAPUSTIO'), d('24:59', 'VRATIO', '8000'), d('40:00', 'PREDAO')] },
    ], ms('31:49'));
    expect(x.map(i => [i.oznaka, i.kraj, i.trajanjeMs])).toEqual([
      ['Teorija 10:10', 'sada', 42_000],
      ['Zadaci 10:10', 'vratio', 8_000],
      ['Teorija 10:10', 'drugi-uredjaj', 75_000],
    ]);
  });

  it('dva testa sa istim vremenom izlaska: redom praćenih testova', () => {
    const x = izlasciIzProzora([
      { testId: 5, oznaka: 'Teorija 10:10', radi: false, napoljuOdMs: null, dogadjaji: [d('10:00', 'NAPUSTIO'), d('10:02', 'VRATIO', '2000')] },
      { testId: 9, oznaka: 'Zadaci 10:10', radi: false, napoljuOdMs: null, dogadjaji: [d('10:00', 'NAPUSTIO'), d('10:04', 'VRATIO', '4000')] },
    ], ms('59:00'));
    expect(x.map(i => i.testId)).toEqual([5, 9]);
  });

  it('bez testova: prazan niz', () => {
    expect(izlasciIzProzora([], 0)).toEqual([]);
  });
});
