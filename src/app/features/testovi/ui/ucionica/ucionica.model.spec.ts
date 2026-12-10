import { describe, expect, it } from 'vitest';

import type { UcionicaInfo } from '../../../../core/api/ucionice.models';
import { MestoInfo, StudentKonzole } from '../../data-access/online.models';
import { PRAG_IZLASKA_S, jeVanTestaSada, vanTestaTekst } from '../../data-access/online.pravila';
import {
  IZBOR_KLJUC, PRIKAZ_KLJUC, ORIJENTACIJE, TABLA_KLJUC, celijeMreze, dimenzijeEkrana, izabranaUcionica, polozaj, rotiraj, nerasporedjeni,
  napoljuDugo, obrisiStareRasporede, ogranici, preseliStareRasporede, rasporedIzServera, sacuvajIzbor, sacuvajPrikaz, sacuvajTablu,
  sirovoURaspored, ucitajIzbor, ucitajPrikaz, ucitajTablu,
} from './ucionica.model';

function memorija(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null,
    getItem: k => m.get(k) ?? null, removeItem: k => void m.delete(k), setItem: (k, v) => void m.set(k, v),
  };
}

const student = (id: number, napustanjaSekundi = 0) => ({ studentId: id, napustanjaSekundi }) as StudentKonzole;

const GLAVNA: UcionicaInfo = { id: 1, naziv: 'Glavna učionica', redovi: 5, kolone: 3, glavna: true, racunara: 0 };
const NOVA: UcionicaInfo = { id: 2, naziv: 'Nova učionica', redovi: 4, kolone: 6, glavna: false, racunara: 3 };

function mesto(ucionicaId: number, red: number, kolona: number, postavljeno = '2026-12-09T10:12:00'): MestoInfo {
  return { ucionicaId, ucionica: ucionicaId === 1 ? GLAVNA.naziv : NOVA.naziv, red, kolona, postavio: 'NASTAVNIK', postavljeno };
}
const saMestom = (id: number, m: MestoInfo | null | undefined) => ({ studentId: id, mesto: m });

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
    const r = rasporedIzServera(GLAVNA, 'levo', [saMestom(5, mesto(1, 2, 3))]);
    const posle = rasporedIzServera(GLAVNA, rotiraj(r.tabla), [saMestom(5, mesto(1, 2, 3))]);
    expect(posle.tabla).toBe('dole');
    expect(posle.mesta).toEqual(r.mesta);
    expect(nerasporedjeni([student(5)], posle)).toHaveLength(0);
  });

  it('tabla se pamti po učionici, podrazumevano levo; pokvaren zapis daje levo', () => {
    const s = memorija();
    expect(ucitajTablu(1, s)).toBe('levo');
    sacuvajTablu(1, 'gore', s);
    sacuvajTablu(2, 'dole', s);
    expect(ucitajTablu(1, s)).toBe('gore');
    expect(ucitajTablu(2, s)).toBe('dole');
    expect(JSON.parse(s.getItem(TABLA_KLJUC)!)).toEqual({ 1: 'gore', 2: 'dole' });
    s.setItem(TABLA_KLJUC, JSON.stringify({ 1: 'koso', 2: 'desno' }));
    expect(ucitajTablu(1, s)).toBe('levo');
    expect(ucitajTablu(2, s)).toBe('desno');
    s.setItem(TABLA_KLJUC, '{nije json');
    expect(ucitajTablu(2, s)).toBe('levo');
    sacuvajTablu(3, 'desno', s);
    expect(JSON.parse(s.getItem(TABLA_KLJUC)!)).toEqual({ 3: 'desno' });
  });

  it('izbor učionice: id se pamti, nepoznata ili obrisana učionica daje glavnu', () => {
    const s = memorija();
    expect(ucitajIzbor(s)).toBeNull();
    sacuvajIzbor(2, s);
    expect(s.getItem(IZBOR_KLJUC)).toBe('2');
    expect(ucitajIzbor(s)).toBe(2);
    s.setItem(IZBOR_KLJUC, 'x');
    expect(ucitajIzbor(s)).toBeNull();
    expect(izabranaUcionica([GLAVNA, NOVA], 2)).toBe(NOVA);
    expect(izabranaUcionica([GLAVNA, NOVA], null)).toBe(GLAVNA);
    expect(izabranaUcionica([NOVA, GLAVNA], 9)).toBe(GLAVNA);
    expect(izabranaUcionica([], 2)).toBeNull();
  });

  it('dimenzije su ograničene na 1–10', () => {
    expect([ogranici(0), ogranici(11), ogranici(4.7), ogranici(Number.NaN)]).toEqual([1, 10, 4, 1]);
  });

  it('narandžasti prag: tačno 10 s već važi, 9 s ne', () => {
    expect(napoljuDugo(student(1, PRAG_IZLASKA_S - 1))).toBe(false);
    expect(napoljuDugo(student(1, PRAG_IZLASKA_S))).toBe(true);
  });

  it('mreža iz mesta sa servera: samo mesta izabrane učionice, unutar veličine; ostali su bez mesta', () => {
    const studenti = [
      saMestom(1, mesto(1, 2, 3)),
      saMestom(2, mesto(2, 1, 1)), // druga učionica: ne crta se ovde
      saMestom(3, mesto(1, 6, 1)), // van veličine 5 × 3: vodi se kao bez mesta
      saMestom(4, null),
      saMestom(5, undefined), // starija konzola bez polja
    ];
    const r = rasporedIzServera(GLAVNA, 'dole', studenti);
    expect(r).toEqual({ redovi: 5, kolone: 3, tabla: 'dole', mesta: { '2-3': 1 } });
    expect(nerasporedjeni(studenti, r).map(s => s.studentId)).toEqual([2, 3, 4, 5]);
    const celija = celijeMreze(r, studenti).find(c => c.kljuc === '2-3')!;
    expect(celija.student?.studentId).toBe(1);
    expect(celija.naziv).toBe('Klupa 2 · 3');

    const druga = rasporedIzServera(NOVA, 'levo', studenti);
    expect(druga).toEqual({ redovi: 4, kolone: 6, tabla: 'levo', mesta: { '1-1': 2 } });
  });

  it('dva studenta na istom mestu (stari podaci): mesto dobija novije postavljanje, isto vreme manji id studenta', () => {
    const r = rasporedIzServera(GLAVNA, 'levo', [
      saMestom(7, mesto(1, 1, 1, '2026-12-09T10:12:00')),
      saMestom(8, mesto(1, 1, 1, '2026-12-09T10:14:00')),
      saMestom(4, mesto(1, 2, 2, '2026-12-09T10:00:00')),
      saMestom(3, mesto(1, 2, 2, '2026-12-09T10:00:00')),
    ]);
    expect(r.mesta).toEqual({ '1-1': 8, '2-2': 3 });
  });

  it('pokvaren stari zapis se čita kao prazan raspored, a loši unosi se odbacuju', () => {
    expect(sirovoURaspored('nije objekat')).toEqual({ redovi: 5, kolone: 3, tabla: 'levo', mesta: {} });
    expect(sirovoURaspored({ redovi: 99, kolone: 'x', mesta: { '1-1': 4, 'a': 5, '2-1': 4, '3-1': 'z' } }))
      .toEqual({ redovi: 10, kolone: 3, tabla: 'levo', mesta: { '1-1': 4 } });
  });

  describe('stari rasporedi iz pregledača (8.8)', () => {
    const OSTALI = { 'gfs-racunar': 'r1', 'gfs-mesto': '2-3', [PRIKAZ_KLJUC]: 'ucionica', 'gfs.ucionica-uzivo.testovi.v1': '{"7":true}' };
    const stari = (redovi: number, kolone: number, tabla = 'levo') => JSON.stringify({ redovi, kolone, tabla, mesta: { '1-1': 4 } });

    function saOstalima(): Storage {
      const s = memorija();
      for (const [k, v] of Object.entries(OSTALI)) s.setItem(k, v);
      return s;
    }

    function ostaliNetaknuti(s: Storage): void {
      for (const [k, v] of Object.entries(OSTALI)) expect(s.getItem(k)).toBe(v);
    }

    it('tabla iz gfs.ucionica-uzivo.v1, ponuda veličine za glavnu 5 × 3; stari ključevi ostaju do odgovora', () => {
      const s = saOstalima();
      s.setItem('gfs.ucionica-uzivo.v1', stari(8, 4, 'gore'));
      s.setItem('gfs.ucionica.raspored.v1.12', stari(10, 10, 'desno'));
      expect(preseliStareRasporede(GLAVNA, s)).toEqual({ redovi: 8, kolone: 4 });
      expect(ucitajTablu(1, s)).toBe('gore');
      expect(s.getItem('gfs.ucionica-uzivo.v1')).not.toBeNull();
      expect(s.getItem('gfs.ucionica.raspored.v1.12')).not.toBeNull();

      obrisiStareRasporede(s);
      expect(s.getItem('gfs.ucionica-uzivo.v1')).toBeNull();
      expect(s.getItem('gfs.ucionica.raspored.v1.12')).toBeNull();
      ostaliNetaknuti(s);
      // posle odgovora nema više ničega da se nudi
      expect(preseliStareRasporede(GLAVNA, s)).toBeNull();
      expect(ucitajTablu(1, s)).toBe('gore');
    });

    it('bez rasporeda Učionice uživo: tabla i veličina iz najveće mreže po testu (isto: noviji test)', () => {
      const s = saOstalima();
      s.setItem('gfs.ucionica.raspored.v1.3', stari(4, 3, 'gore'));
      s.setItem('gfs.ucionica.raspored.v1.12', stari(6, 4, 'dole'));
      s.setItem('gfs.ucionica.raspored.v1.15', stari(8, 3, 'desno'));
      s.setItem('gfs.ucionica.raspored.v1.9', stari(3, 8, 'gore'));
      s.setItem('gfs.ucionica.raspored.v1.20', stari(2, 2, 'gore')); // noviji, ali manji
      expect(preseliStareRasporede(GLAVNA, s)).toEqual({ redovi: 8, kolone: 3 });
      expect(ucitajTablu(1, s)).toBe('desno');
    });

    it('tabla se ne prepisuje kad glavna već ima vrednost', () => {
      const s = saOstalima();
      sacuvajTablu(1, 'dole', s);
      s.setItem('gfs.ucionica-uzivo.v1', stari(8, 4, 'gore'));
      preseliStareRasporede(GLAVNA, s);
      expect(ucitajTablu(1, s)).toBe('dole');
    });

    it('bez ponude (glavna nije 5 × 3, ili stari raspored iste veličine) briše stare ključeve odmah', () => {
      const s = saOstalima();
      s.setItem('gfs.ucionica-uzivo.v1', stari(8, 4, 'gore'));
      s.setItem('gfs.ucionica.raspored.v1.12', stari(6, 4));
      expect(preseliStareRasporede({ ...GLAVNA, redovi: 6 }, s)).toBeNull();
      expect(ucitajTablu(1, s)).toBe('gore');
      expect(s.getItem('gfs.ucionica-uzivo.v1')).toBeNull();
      expect(s.getItem('gfs.ucionica.raspored.v1.12')).toBeNull();
      ostaliNetaknuti(s);

      const t = saOstalima();
      t.setItem('gfs.ucionica.raspored.v1.4', stari(5, 3, 'desno'));
      expect(preseliStareRasporede(GLAVNA, t)).toBeNull();
      expect(ucitajTablu(1, t)).toBe('desno');
      expect(t.getItem('gfs.ucionica.raspored.v1.4')).toBeNull();
      ostaliNetaknuti(t);
    });

    it('bez starih ključeva ne menja ništa', () => {
      const s = saOstalima();
      expect(preseliStareRasporede(GLAVNA, s)).toBeNull();
      expect(s.getItem(TABLA_KLJUC)).toBeNull();
      expect(s.length).toBe(Object.keys(OSTALI).length);
    });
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
