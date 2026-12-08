import { describe, expect, it } from 'vitest';

import { StudentKonzole } from '../../data-access/online.models';
import {
  PRAG_NAPOLJU_SEKUNDI, PRIKAZ_KLJUC, nerasporedjeni, napoljuDugo, ogranici, postavi, prazanRaspored, redoviOdozgo,
  sacuvajPrikaz, sacuvajRaspored, sirovoURaspored, ucitajPrikaz, ucitajRaspored, ukloni,
} from './ucionica.model';

function memorija(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null,
    getItem: k => m.get(k) ?? null, removeItem: k => void m.delete(k), setItem: (k, v) => void m.set(k, v),
  };
}

const student = (id: number, napustanjaSekundi = 0) => ({ studentId: id, napustanjaSekundi }) as StudentKonzole;

describe('učionica: model', () => {
  it('red 1 (prva klupa) je na dnu, uz tablu', () => {
    expect(redoviOdozgo(5)).toEqual([5, 4, 3, 2, 1]);
    expect(redoviOdozgo(5).at(-1)).toBe(1);
  });

  it('dimenzije su ograničene na 1–10', () => {
    expect([ogranici(0), ogranici(11), ogranici(4.7), ogranici(Number.NaN)]).toEqual([1, 10, 4, 1]);
  });

  it('narandžasti prag: tačno 10 s već važi, 9 s ne', () => {
    expect(PRAG_NAPOLJU_SEKUNDI).toBe(10);
    expect(napoljuDugo(student(1, 9))).toBe(false);
    expect(napoljuDugo(student(1, 10))).toBe(true);
  });

  it('dodela: student ima jedno mesto, premeštanje oslobađa staro, zauzeto se menja', () => {
    let r = postavi(prazanRaspored(), '1-1', 7);
    r = postavi(r, '2-2', 7);
    expect(r.mesta).toEqual({ '2-2': 7 });
    r = postavi(r, '1-1', 8);
    r = postavi(r, '1-1', 7); // 7 sa 2-2 na zauzeto 1-1: zamena
    expect(r.mesta).toEqual({ '1-1': 7, '2-2': 8 });
  });

  it('uklanjanje vraća studenta među nerasporedjene', () => {
    const studenti = [student(1), student(2)];
    let r = postavi(prazanRaspored(), '1-1', 1);
    expect(nerasporedjeni(studenti, r).map(s => s.studentId)).toEqual([2]);
    r = ukloni(r, '1-1');
    expect(nerasporedjeni(studenti, r).map(s => s.studentId)).toEqual([1, 2]);
  });

  it('smanjenje mreže: student van mreže je opet nerasporedjen, a mesto se vraća sa povećanjem', () => {
    const r = postavi(prazanRaspored(), '5-3', 1);
    const manja = { ...r, redovi: 4 };
    expect(nerasporedjeni([student(1)], manja)).toHaveLength(1);
    expect(nerasporedjeni([student(1)], { ...manja, redovi: 5 })).toHaveLength(0);
  });

  it('raspored se čuva i čita po testu', () => {
    const s = memorija();
    sacuvajRaspored(1, { redovi: 6, kolone: 2, mesta: { '1-2': 9 } }, s);
    expect(ucitajRaspored(1, s)).toEqual({ redovi: 6, kolone: 2, mesta: { '1-2': 9 } });
    expect(ucitajRaspored(2, s)).toEqual(prazanRaspored());
  });

  it('pokvaren zapis daje prazan raspored, a loši unosi se odbacuju', () => {
    const s = memorija();
    s.setItem('gfs.ucionica.raspored.v1.3', '{nije json');
    expect(ucitajRaspored(3, s)).toEqual(prazanRaspored());
    expect(sirovoURaspored({ redovi: 99, kolone: 'x', mesta: { '1-1': 4, 'a': 5, '2-1': 4, '3-1': 'z' } }))
      .toEqual({ redovi: 10, kolone: 3, mesta: { '1-1': 4 } });
  });

  it('prekidač prikaza: podrazumevano tabela, izbor se pamti', () => {
    const s = memorija();
    expect(ucitajPrikaz(s)).toBe('tabela');
    sacuvajPrikaz('ucionica', s);
    expect(s.getItem(PRIKAZ_KLJUC)).toBe('ucionica');
    expect(ucitajPrikaz(s)).toBe('ucionica');
    s.setItem(PRIKAZ_KLJUC, 'nesto');
    expect(ucitajPrikaz(s)).toBe('tabela');
  });
});
