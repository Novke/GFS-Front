import { beforeEach, describe, expect, it } from 'vitest';

import type { TestListItem } from '../../../../core/api/testovi.models';
import { postavi, rasporedKljuc, sacuvajRasporedPoKljucu, ucitajRaspored, ucitajRasporedPoKljucu } from '../ucionica/ucionica.model';
import {
  IZBOR_KLJUC, RASPORED_KLJUC, TestUcionice, ciljeviPotvrde, deloviReda, grupeStudenta, kandidatiIzSpiska, kratakNaziv, kratkiNazivi,
  napoljuUkupno, vanSada, porukaPotvrde, prati, sacuvajIzbor, spojiPoStudentu, stanjeIndeksa, ucitajIzbor,
} from './ucionica-uzivo.model';
import { konzolaTesta, stKonzole } from './ucionica-uzivo.testing';

const DANAS = '2026-12-09';

function stavka(id: number, o: Partial<TestListItem> = {}): TestListItem {
  return {
    id, datum: DANAS, tipTesta: { id: 1, naziv: `Test ${id}` } as TestListItem['tipTesta'], maxPoena: 20, pragProlaza: null, pregledan: false,
    predmet: { id: 1, naziv: 'Uvod' } as TestListItem['predmet'], grupa: { id: 1, naziv: 'GD-2026' } as TestListItem['grupa'], brojPolaganja: 0,
    prosek: null, procenatProlaznosti: null, nacin: 'ONLINE', stanjeOnline: 'U_TOKU', ...o,
  };
}

describe('Učionica uživo: izbor testova', () => {
  beforeEach(() => localStorage.clear());

  it('nudi online testove sa otvorenim ulazom ili u toku (bilo kog dana) i današnje u pripremi ili završene; papir nikad', () => {
    const lista = kandidatiIzSpiska([
      stavka(1, { stanjeOnline: 'ZAVRSEN' }),
      stavka(2, { stanjeOnline: 'PRIPREMA' }),
      stavka(3, { stanjeOnline: 'ULAZ', datum: '2026-12-01' }),
      stavka(4),
      stavka(5, { nacin: 'PAPIR', stanjeOnline: null }),
      stavka(6, { stanjeOnline: 'PRIPREMA', datum: '2026-12-10' }),
      stavka(7, { stanjeOnline: 'ZAVRSEN', datum: '2026-12-08' }),
      stavka(8, { nacin: undefined, stanjeOnline: undefined }),
    ], DANAS);
    expect(lista.map(t => [t.testId, t.stanje])).toEqual([[4, 'U_TOKU'], [3, 'ULAZ'], [2, 'PRIPREMA'], [1, 'ZAVRSEN']]);
    expect(lista[0]).toMatchObject({ naziv: 'Test 4', predmet: 'Uvod', grupa: 'GD-2026' });
  });

  it('podrazumevano prati ulaz i u toku (i test viđen aktivan); izbor nastavnika ima prednost i pamti se', () => {
    const t = (testId: number, stanje: TestUcionice['stanje']): TestUcionice =>
      ({ testId, stanje, naziv: 'x', predmet: 'p', grupa: 'g', datum: DANAS });
    expect(prati(t(1, 'U_TOKU'), {}, new Set())).toBe(true);
    expect(prati(t(1, 'ULAZ'), {}, new Set())).toBe(true);
    expect(prati(t(1, 'PRIPREMA'), {}, new Set())).toBe(false);
    expect(prati(t(1, 'ZAVRSEN'), {}, new Set())).toBe(false);
    expect(prati(t(1, 'ZAVRSEN'), {}, new Set([1]))).toBe(true);
    expect(prati(t(1, 'U_TOKU'), { 1: false }, new Set())).toBe(false);
    expect(prati(t(1, 'PRIPREMA'), { 1: true }, new Set())).toBe(true);

    sacuvajIzbor({ 1: false, 2: true, 99: true }, [1, 2]);
    expect(JSON.parse(localStorage.getItem(IZBOR_KLJUC)!)).toEqual({ 1: false, 2: true });
    expect(ucitajIzbor()).toEqual({ 1: false, 2: true });
    localStorage.setItem(IZBOR_KLJUC, '{"3":"da","x":true,"4":true}');
    expect(ucitajIzbor()).toEqual({ 4: true });
    localStorage.setItem(IZBOR_KLJUC, 'nije json');
    expect(ucitajIzbor()).toEqual({});
  });

  it('kratak naziv: deo posle crte, inače ceo (skraćen); isti nazivi dobijaju grupu', () => {
    expect(kratakNaziv('1. kolokvijum – zadaci')).toBe('Zadaci');
    expect(kratakNaziv('1. kolokvijum - teorija')).toBe('Teorija');
    expect(kratakNaziv('Kolokvijum 1')).toBe('Kolokvijum 1');
    expect(kratakNaziv('Veoma dugačak naziv testa bez crte')).toBe('Veoma dugačak naz…');
    const n = kratkiNazivi([
      { testId: 1, naziv: 'K – zadaci', grupa: 'GD-1' }, { testId: 2, naziv: 'K – zadaci', grupa: 'GD-2' }, { testId: 3, naziv: 'K – teorija', grupa: 'GD-1' },
      { testId: 4, naziv: '1. kol – x', grupa: 'G' }, { testId: 5, naziv: '2. kol – x', grupa: 'G' },
    ]);
    expect([n.get(1), n.get(2), n.get(3), n.get(4), n.get(5)]).toEqual(['K – zadaci · GD-1', 'K – zadaci · GD-2', 'Teorija', '1. kol – x', '2. kol – x']);
  });
});

describe('Učionica uživo: spajanje po studentu', () => {
  const testovi = [{ testId: 1, kratak: 'Zadaci' }, { testId: 2, kratak: 'Teorija' }];

  it('jedna kartica po studentu sa redom za svaki test, redom testova; zbir izlazaka; studenti po prezimenu', () => {
    const konzole = new Map([
      [1, konzolaTesta(1, [stKonzole(2, { napustanja: 1, napustanjaSekundi: 6 }), stKonzole(1, { rokMs: 1000 })], { smena: { id: 1, ulazniKod: null, ulazOtvoren: null, pokrenuta: null, rokMs: 500, zatvorena: null } })],
      [2, konzolaTesta(2, [stKonzole(2, { stanje: 'PREDAO', poeni: 18, napustanja: 2, napustanjaSekundi: 6, grupaTesta: 'B' }), stKonzole(3, { stanje: 'NIJE_USAO' })])],
    ]);
    const s = spojiPoStudentu(testovi, konzole);
    expect(s.map(x => x.studentId)).toEqual([1, 2, 3]);
    const ana = s[1];
    expect(ana.redovi.map(r => [r.testId, r.kratak, r.s.stanje])).toEqual([[1, 'Zadaci', 'RADI'], [2, 'Teorija', 'PREDAO']]);
    expect(ana).toMatchObject({ usao: true, napustanja: 3, napustanjaSekundi: 12 });
    expect(grupeStudenta(ana)).toBe('grupe A/B');
    expect(grupeStudenta(s[0])).toBe('grupa A');
    expect(s[2].usao).toBe(false);
    // individualni rok primerka, inače osnovni rok smene
    expect(s[0].redovi[0].rokMs).toBe(1000);
    expect(ana.redovi[0].rokMs).toBe(500);
    // test bez konzole se preskače
    expect(spojiPoStudentu([{ testId: 9, kratak: 'X' }], konzole)).toEqual([]);
  });

  it('crveno: student je SADA van bar jednog od svojih testova', () => {
    const k = (a: number | null, b: number | null) => spojiPoStudentu(testovi, new Map([
      [1, konzolaTesta(1, [stKonzole(1, { napoljuOdMs: a })])],
      [2, konzolaTesta(2, [stKonzole(1, { napoljuOdMs: b })])],
    ]))[0];
    expect(vanSada(k(null, null))).toBe(false);
    expect(vanSada(k(null, 5_000))).toBe(true);
    expect(vanSada(k(5_000, null))).toBe(true);
  });

  it('narandžasto preko oba testa: 6 s + 6 s je preko praga, 4 s + 5 s nije', () => {
    const k = (a: number, b: number) => spojiPoStudentu(testovi, new Map([
      [1, konzolaTesta(1, [stKonzole(1, { napustanja: 1, napustanjaSekundi: a })])],
      [2, konzolaTesta(2, [stKonzole(1, { napustanja: 1, napustanjaSekundi: b })])],
    ]))[0];
    expect(napoljuUkupno(k(6, 6))).toBe(true);
    expect(napoljuUkupno(k(4, 5))).toBe(false);
    expect(napoljuUkupno(k(10, 0))).toBe(true);
  });

  it('indeks: jedna oznaka i ciljevi potvrde samo na testovima gde je ušao, a nije potvrđen', () => {
    const st = spojiPoStudentu(testovi, new Map([
      [1, konzolaTesta(1, [stKonzole(1)])],
      [2, konzolaTesta(2, [stKonzole(1, { stanje: 'PREDAO' })])],
    ]))[0];
    expect(stanjeIndeksa(st)).toBe('ceka');
    expect(ciljeviPotvrde(st).map(r => r.testId)).toEqual([1, 2]);
    st.redovi[0].s = { ...st.redovi[0].s, identitetPotvrdjen: '2026-12-09T10:12:00' };
    expect(ciljeviPotvrde(st).map(r => r.testId)).toEqual([2]);
    st.redovi[1].s = { ...st.redovi[1].s, identitetPotvrdjen: '2026-12-09T10:13:00' };
    expect(stanjeIndeksa(st)).toBe('potvrdjen');
    st.redovi[1].s = { ...st.redovi[1].s, identitetPotvrdjen: null, stanje: 'NIJE_USAO' };
    expect(ciljeviPotvrde(st)).toEqual([]);
    st.redovi.forEach(r => (r.potvrdaIdentiteta = false));
    expect(stanjeIndeksa(st)).toBeNull();
  });

  it('red na kartici: popunjenost i vreme dok radi, poeni posle predaje, „nije ušao“', () => {
    const [ana] = spojiPoStudentu(testovi, new Map([
      [1, konzolaTesta(1, [stKonzole(1, { popunjeno: 7, ukupnoPolja: 13 })])],
      [2, konzolaTesta(2, [stKonzole(1, { stanje: 'PREDAO', poeni: 18 })])],
    ]));
    expect(deloviReda(ana.redovi[0], '23:10')).toEqual(['7/13', '23:10']);
    expect(deloviReda(ana.redovi[1], '')).toEqual(['predao', '18/20']);
    expect(deloviReda({ ...ana.redovi[1], s: stKonzole(1, { stanje: 'NIJE_USAO' }) }, '')).toEqual(['nije ušao']);
    expect(deloviReda({ ...ana.redovi[1], s: stKonzole(1, { stanje: 'NIJE_USAO', biraTest: true }) }, '')).toEqual(['na računaru, bira test']);
    expect(deloviReda({ ...ana.redovi[1], s: stKonzole(1, { stanje: 'PREDAO', poeni: null, popunjeno: 4 }) }, '')).toEqual(['predao', '4/5']);
  });

  it('poruka potvrde imenuje test koji nije uspeo i one koji jesu', () => {
    expect(porukaPotvrde('Ana Kiš', [{ testId: 1, kratak: 'Zadaci', greska: null }, { testId: 2, kratak: 'Teorija', greska: null }]))
      .toEqual({ tip: 'uspeh', tekst: 'Indeks potvrđen: Ana Kiš (Zadaci, Teorija).' });
    expect(porukaPotvrde('Ana Kiš', [
      { testId: 1, kratak: 'Zadaci', greska: null }, { testId: 2, kratak: 'Teorija', greska: 'Primerak je poništen.' },
    ])).toEqual({ tip: 'greska', tekst: 'Indeks nije potvrđen na testu Teorija: Primerak je poništen. Potvrđen je na: Zadaci.' });
  });
});

describe('Učionica uživo: raspored po studentu', () => {
  beforeEach(() => localStorage.clear());

  it('jedan ključ za sve testove (mesto -> studentId, dimenzije, tabla); ključ testa ostaje netaknut', () => {
    const r = postavi({ ...ucitajRasporedPoKljucu(RASPORED_KLJUC), redovi: 4, tabla: 'dole' }, '1-2', 7);
    sacuvajRasporedPoKljucu(RASPORED_KLJUC, r);
    expect(RASPORED_KLJUC).toBe('gfs.ucionica-uzivo.v1');
    expect(JSON.parse(localStorage.getItem(RASPORED_KLJUC)!)).toEqual({ redovi: 4, kolone: 3, tabla: 'dole', mesta: { '1-2': 7 } });
    expect(ucitajRasporedPoKljucu(RASPORED_KLJUC)).toEqual(r);
    expect(localStorage.getItem(rasporedKljuc(1))).toBeNull();
    expect(ucitajRaspored(1).mesta).toEqual({});
    // drugi termin: novi student se samo dopuni, stari ostaju
    const posle = postavi(ucitajRasporedPoKljucu(RASPORED_KLJUC), '2-1', 9);
    expect(posle.mesta).toEqual({ '1-2': 7, '2-1': 9 });
  });
});
