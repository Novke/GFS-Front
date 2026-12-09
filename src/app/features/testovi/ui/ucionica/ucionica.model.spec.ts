import { describe, expect, it } from 'vitest';

import { StudentKonzole } from '../../data-access/online.models';
import { PRAG_IZLASKA_S, jeVanTestaSada, vanTestaTekst } from '../../data-access/online.pravila';
import {
  PRIKAZ_KLJUC, ORIJENTACIJE, dimenzijeEkrana, polozaj, rotiraj, nerasporedjeni, napoljuDugo, ogranici, postavi, prazanRaspored,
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
  it('preslikavanje (klupa, računar) u mesto na ekranu za sve četiri orijentacije (5 klupa × 3 računara)', () => {
    // prva klupa uvek uz tablu: levo kolona 0, dole poslednji red, desno poslednja kolona, gore red 0
    expect(polozaj('levo', 1, 1, 5, 3)).toEqual({ red: 0, kolona: 0 });
    expect(polozaj('levo', 5, 3, 5, 3)).toEqual({ red: 2, kolona: 4 });
    expect(polozaj('dole', 1, 1, 5, 3)).toEqual({ red: 4, kolona: 0 });
    expect(polozaj('dole', 5, 3, 5, 3)).toEqual({ red: 0, kolona: 2 });
    expect(polozaj('desno', 1, 1, 5, 3)).toEqual({ red: 2, kolona: 4 });
    expect(polozaj('desno', 5, 3, 5, 3)).toEqual({ red: 0, kolona: 0 });
    expect(polozaj('gore', 1, 1, 5, 3)).toEqual({ red: 0, kolona: 2 });
    expect(polozaj('gore', 5, 3, 5, 3)).toEqual({ red: 4, kolona: 0 });
    expect(dimenzijeEkrana('levo', 5, 3)).toEqual({ redova: 3, kolona: 5 });
    expect(dimenzijeEkrana('gore', 5, 3)).toEqual({ redova: 5, kolona: 3 });
  });

  it('svako preslikavanje je bijekcija na mrežu ekrana', () => {
    for (const o of ORIJENTACIJE) {
      const d = dimenzijeEkrana(o, 4, 6);
      const videni = new Set<string>();
      for (let k = 1; k <= 4; k++) for (let c = 1; c <= 6; c++) {
        const p = polozaj(o, k, c, 4, 6);
        expect(p.red).toBeGreaterThanOrEqual(0); expect(p.red).toBeLessThan(d.redova);
        expect(p.kolona).toBeGreaterThanOrEqual(0); expect(p.kolona).toBeLessThan(d.kolona);
        videni.add(`${p.red}-${p.kolona}`);
      }
      expect(videni.size).toBe(24);
    }
  });

  it('rotacija ide levo → dole → desno → gore → levo, a raspored studenata ostaje isti', () => {
    expect(['levo', 'dole', 'desno', 'gore'].map(o => rotiraj(o as never))).toEqual(['dole', 'desno', 'gore', 'levo']);
    const r = postavi(prazanRaspored(), '2-3', 5);
    const posle = { ...r, tabla: rotiraj(r.tabla) };
    expect(posle.mesta).toEqual(r.mesta);
    expect(nerasporedjeni([student(5)], posle)).toHaveLength(0);
  });

  it('podrazumevana tabla je levo i pamti se sa rasporedom', () => {
    expect(prazanRaspored().tabla).toBe('levo');
    const s = memorija();
    sacuvajRaspored(4, { redovi: 5, kolone: 3, tabla: 'gore', mesta: {} }, s);
    expect(ucitajRaspored(4, s).tabla).toBe('gore');
    expect(sirovoURaspored({ tabla: 'x' }).tabla).toBe('levo');
  });

  it('dimenzije su ograničene na 1–10', () => {
    expect([ogranici(0), ogranici(11), ogranici(4.7), ogranici(Number.NaN)]).toEqual([1, 10, 4, 1]);
  });

  it('narandžasti prag: tačno 10 s već važi, 9 s ne', () => {
    expect(napoljuDugo(student(1, PRAG_IZLASKA_S - 1))).toBe(false);
    expect(napoljuDugo(student(1, PRAG_IZLASKA_S))).toBe(true);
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
    sacuvajRaspored(1, { redovi: 6, kolone: 2, tabla: 'dole', mesta: { '1-2': 9 } }, s);
    expect(ucitajRaspored(1, s)).toEqual({ redovi: 6, kolone: 2, tabla: 'dole', mesta: { '1-2': 9 } });
    expect(ucitajRaspored(2, s)).toEqual(prazanRaspored());
  });

  it('pokvaren zapis daje prazan raspored, a loši unosi se odbacuju', () => {
    const s = memorija();
    s.setItem('gfs.ucionica.raspored.v1.3', '{nije json');
    expect(ucitajRaspored(3, s)).toEqual(prazanRaspored());
    expect(sirovoURaspored({ redovi: 99, kolone: 'x', mesta: { '1-1': 4, 'a': 5, '2-1': 4, '3-1': 'z' } }))
      .toEqual({ redovi: 10, kolone: 3, tabla: 'levo', mesta: { '1-1': 4 } });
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

  it('van testa SADA: samo kad je napoljuOdMs postavljen; tekst po satu servera', () => {
    expect(jeVanTestaSada({})).toBe(false);
    expect(jeVanTestaSada({ napoljuOdMs: null })).toBe(false);
    expect(jeVanTestaSada({ napoljuOdMs: 1000 })).toBe(true);
    expect(vanTestaTekst(1_000, 43_000)).toBe('Van testa 0:42');
    expect(vanTestaTekst(1_000, 61_000)).toBe('Van testa 1:00');
    expect(vanTestaTekst(5_000, 4_000)).toBe('Van testa 0:00'); // sat servera malo iza
  });
});
