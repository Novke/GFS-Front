import { describe, expect, it } from 'vitest';

import type { NacinPredaje, StudentKonzole } from '../../data-access/online.models';
import { RedTesta, spojiPoStudentu } from '../ucionica-uzivo/ucionica-uzivo.model';
import { konzolaTesta, stKonzole } from '../ucionica-uzivo/ucionica-uzivo.testing';
import { IkonicaStanja, cifreUNule, redKartice, slovaTestova } from './tekstovi-kartice';

/** Jedan red testa kakav pravi Učionica uživo (spojena kartica), test 5 sa 20 poena. */
function red(o: Partial<StudentKonzole> = {}): RedTesta {
  const k = konzolaTesta(5, [stKonzole(1, { primerakId: 41, popunjeno: 7, ukupnoPolja: 13, ...o })], { maxPoena: 20 });
  return spojiPoStudentu([{ testId: 5, kratak: 'Teorija' }], new Map([[5, k]]))[0].redovi[0];
}

const tekst = (r: RedTesta, napolju: string | null = null) => redKartice(r, 'Teorija 10:10', 'T1', napolju, '23:10');

describe('Kartica mesta: slova testova', () => {
  it('prvo slovo kratkog naziva, veliko: Teorija T, Zadaci Z, Word W, Excel E', () => {
    const s = slovaTestova([
      { testId: 1, kratak: 'Teorija', pocetak: null }, { testId: 2, kratak: 'zadaci', pocetak: null },
      { testId: 3, kratak: 'Word', pocetak: null }, { testId: 4, kratak: 'Excel', pocetak: null }, { testId: 6, kratak: 'Čitanje', pocetak: null },
    ]);
    expect([...s.entries()]).toEqual([[1, 'T'], [2, 'Z'], [3, 'W'], [4, 'E'], [6, 'Č']]);
  });

  it('isto slovo dobija broj po početku smene: T1, T2', () => {
    const s = slovaTestova([
      { testId: 7, kratak: 'Teorija', pocetak: '2026-12-09T11:40:00' },
      { testId: 9, kratak: 'Zadaci', pocetak: '2026-12-09T10:10:00' },
      { testId: 5, kratak: 'Teorija', pocetak: '2026-12-09T10:10:00' },
    ]);
    expect(s.get(5)).toBe('T1');
    expect(s.get(7)).toBe('T2');
    expect(s.get(9)).toBe('Z');
  });

  it('isto vreme početka: manji id testa je prvi; test bez početka je poslednji', () => {
    const s = slovaTestova([
      { testId: 9, kratak: 'Teorija', pocetak: '2026-12-09T10:10:00' },
      { testId: 3, kratak: 'Teorija', pocetak: null },
      { testId: 4, kratak: 'Tabele', pocetak: '2026-12-09T10:10:00' },
    ]);
    expect([s.get(4), s.get(9), s.get(3)]).toEqual(['T1', 'T2', 'T3']);
  });
});

describe('Kartica mesta: stanje reda po nivou', () => {
  type Slucaj = [string, Partial<StudentKonzole>, string, string, string, IkonicaStanja | null, string];
  const predao = (nacinPredaje: NacinPredaje | null | undefined, predato: string, poeni: number | null): Partial<StudentKonzole> =>
    ({ stanje: 'PREDAO', nacinPredaje, predato, poeni });
  // [opis, primerak, N0, N1 i N2, N3 tekst, N3 ikonica, pun tekst]
  const slucajevi: Slucaj[] = [
    ['nije ušao', { stanje: 'NIJE_USAO' }, 'nije ušao', 'nije ušao', '', 'remove', 'nije ušao'],
    ['čeka', { stanje: 'CEKA' }, 'čeka početak', 'čeka', '', 'pause', 'čeka početak'],
    ['radi', { stanje: 'RADI' }, '7/13 · 23:10', '23:10', '23:10', null, '7/13 · 23:10'],
    ['predao sam', predao('STUDENT', '2026-12-09T11:42:07', 18.5), 'predao 11:42 · 18,5/20', 'predao 11:42', '', 'check_circle', 'predao u 11:42 · 18,5/20'],
    ['predao, poena još nema', predao('STUDENT', '2026-12-09T11:42:07', null), 'predao 11:42 · 7/13', 'predao 11:42', '', 'check_circle', 'predao u 11:42 · 7/13'],
    ['isteklo', predao('ISTEK', '2026-12-09T11:45:00', 12), 'isteklo 11:45 · 12/20', 'isteklo 11:45', '', 'timer', 'isteklo u 11:45 · 12/20'],
    ['zatvoren', predao('NASTAVNIK', '2026-12-09T11:50:00', 12), 'zatvoren 11:50 · 12/20', 'zatvoren 11:50', '', 'stop_circle', 'zatvoren u 11:50 · 12/20'],
    ['predao, starija konzola (bez načina)', predao(undefined, '2026-12-09T11:42:07', 18.5), 'predao 11:42 · 18,5/20', 'predao 11:42', '', 'check_circle',
      'predao u 11:42 · 18,5/20'],
    ['predao, način null', predao(null, '2026-12-09T11:42:07', 18.5), 'predao 11:42 · 18,5/20', 'predao 11:42', '', 'check_circle', 'predao u 11:42 · 18,5/20'],
    ['poništen', { stanje: 'PONISTEN' }, 'poništen', 'poništen', '', 'cancel', 'poništen'],
  ];

  it.each(slucajevi)('%s', (_opis, o, n0, n12, n3, ikonica, pun) => {
    const k = tekst(red(o));
    expect(k.nivoi.map(n => n.stanje)).toEqual([n0, n12, n12, n3]);
    expect(k.nivoi.map(n => n.ikonica)).toEqual([null, null, null, ikonica]);
    expect(k.pun.stanje).toBe(pun);
  });

  it('red nosi test, primerak i da li student sada radi', () => {
    expect(tekst(red())).toMatchObject({ testId: 5, primerakId: 41, radi: true });
    expect(tekst(red({ stanje: 'PREDAO', nacinPredaje: 'STUDENT', predato: '2026-12-09T11:42:07' })).radi).toBe(false);
  });

  it('oznaka: puna na N0 i N1, slovo na N2 i N3; pun tekst je puna oznaka', () => {
    const k = tekst(red());
    expect(k.nivoi.map(n => n.oznaka)).toEqual(['Teorija 10:10', 'Teorija 10:10', 'T1', 'T1']);
    expect(k.pun.oznaka).toBe('Teorija 10:10');
  });
});

describe('Kartica mesta: znaci reda', () => {
  it('sada napolju: jako, sa vremenom i brojem izlazaka; prepisivao je „P“ posle N0', () => {
    const k = tekst(red({ napustanja: 12, napustanjaSekundi: 125, prepisivao: true, napoljuOdMs: 1 }), '0:42');
    expect(k.nivoi.map(n => n.znaci)).toEqual([
      ['● napolju 0:42 · 12×', 'prepisivao'],
      ['● 0:42 · 12×', 'P'],
      ['● 0:42', 'P'],
      ['12×', 'P'],
    ]);
    expect(k.nivoi.every(n => n.jak)).toBe(true);
    expect(k.pun.znaci).toEqual(['napolju 0:42, izašao 12 puta, 125 s', 'prepisivao']);
  });

  it('izlasci dok nije napolju: obični (ne jaki) znaci', () => {
    const k = tekst(red({ napustanja: 12, napustanjaSekundi: 125 }));
    expect(k.nivoi.map(n => n.znaci)).toEqual([['izašao 12× (125 s)'], ['izašao 12×'], ['12×'], ['12×']]);
    expect(k.nivoi.some(n => n.jak)).toBe(false);
    expect(k.pun.znaci).toEqual(['izašao 12 puta, 125 s']);
  });

  it('jedan izlazak: „izašao 1 put“ u punom tekstu', () => {
    expect(tekst(red({ napustanja: 1, napustanjaSekundi: 8 })).pun.znaci).toEqual(['izašao 1 put, 8 s']);
    expect(tekst(red({ napustanja: 21, napustanjaSekundi: 300 })).pun.znaci).toEqual(['izašao 21 put, 300 s']);
    expect(tekst(red({ napustanja: 11, napustanjaSekundi: 90 })).pun.znaci).toEqual(['izašao 11 puta, 90 s']);
  });

  it('samo prepisivao', () => {
    const k = tekst(red({ prepisivao: true }));
    expect(k.nivoi.map(n => n.znaci)).toEqual([['prepisivao'], ['P'], ['P'], ['P']]);
    expect(k.pun.znaci).toEqual(['prepisivao']);
  });

  it('bez izlazaka i bez prepisivanja nema znakova', () => {
    const k = tekst(red());
    expect(k.nivoi.map(n => n.znaci)).toEqual([[], [], [], []]);
    expect(k.pun.znaci).toEqual([]);
  });
});

describe('Kartica mesta: cifre u nule', () => {
  it('svaka cifra postaje „0“, ostalo ostaje', () => {
    expect(cifreUNule('7/13 · 23:10')).toBe('0/00 · 00:00');
    expect(cifreUNule('predao 11:42 · 18,5/20')).toBe('predao 00:00 · 00,0/00');
    expect(cifreUNule('nije ušao')).toBe('nije ušao');
  });
});
