import { describe, expect, it } from 'vitest';

import type { IspitDetails, IspitStudent } from './ispiti.models';
import {
  brojPoTestu, cmdIspita, karticaIzUpita, mozeRasporediti, opisDatuma, opisSmene, ponovljenoVreme, uticajIzmene, porukaObavestavanja, razlogBezObjave,
  studentiPoSmeni, vrednostiIzIspita, zakljucanoPosleTestova,
} from './ispiti.pravila';

function student(id: number, d: Partial<IspitStudent> = {}): IspitStudent {
  return {
    studentId: id, ime: `Ime${id}`, prezime: `Prezime${id}`, indeks: `GD${id}`, godina: 2026, smenaId: null, testIds: [1],
    izvor: 'SPISAK', prijavljen: null, primerci: [], ...d,
  };
}

function ispit(d: Partial<IspitDetails> = {}): IspitDetails {
  return {
    id: 3, predmet: { id: 1, naziv: 'Uvod' }, grupa: { id: 2, naziv: 'GD-2026' }, naziv: '1. kolokvijum', datum: '2026-12-22',
    mesto: 'učionica 12', stanje: 'NAJAVLJEN', prijava: false, rokPrijave: null, brojStudenata: 2, napomena: null,
    najavljen: '2026-12-17T10:00:00', rasporedObjavljen: null, otkazan: null,
    testovi: [{ id: 1, rb: 1, tipTesta: { id: 5, naziv: 'Teorija' }, sablon: { id: 9, naziv: 'T' }, trajanjeMin: 45 }],
    smene: [{ id: 7, rb: 1, pocetak: '10:10:00', kapacitet: 20, mesto: null, brojStudenata: 1 }],
    napravljeniTestovi: [], upozorenja: [], obavesteno: null, neposlato: null, ...d,
  };
}

describe('ispiti.pravila', () => {
  it('kartica: iz upita, inače po stanju (dan ispita samo na sam dan)', () => {
    expect(karticaIzUpita('testovi', ispit(), '2026-12-17')).toBe('testovi');
    expect(karticaIzUpita('xyz', null, '2026-12-17')).toBe('podaci');
    expect(karticaIzUpita(undefined, ispit({ stanje: 'NACRT' }), '2026-12-17')).toBe('podaci');
    expect(karticaIzUpita(undefined, ispit({ stanje: 'NAJAVLJEN' }), '2026-12-17')).toBe('studenti');
    expect(karticaIzUpita(undefined, ispit({ stanje: 'TESTOVI_PRIPREMLJENI' }), '2026-12-17')).toBe('testovi');
    expect(karticaIzUpita(undefined, ispit({ stanje: 'TESTOVI_PRIPREMLJENI' }), '2026-12-22')).toBe('dan');
  });

  it('datum i smena', () => {
    expect(opisDatuma(null)).toBe('Datum uskoro');
    expect(opisDatuma('2026-12-22')).toContain('22. 12.');
    expect(opisSmene({ rb: 2, pocetak: '11:40:00', mesto: null })).toBe('Smena 2 · 11:40');
    expect(opisSmene({ rb: 2, pocetak: '11:40', mesto: ' učionica 5 ' })).toBe('Smena 2 · 11:40 · učionica 5');
  });

  it('studenti po smeni (po prezimenu) i broj po testu', () => {
    const sp = { studenti: [student(2, { smenaId: 7, prezime: 'B' }), student(1, { smenaId: 7, prezime: 'A', testIds: [1, 2] }), student(3)] };
    const po = studentiPoSmeni(sp);
    expect(po.get(7)!.map(s => s.studentId)).toEqual([1, 2]);
    expect(po.get(null)!.map(s => s.studentId)).toEqual([3]);
    expect([...brojPoTestu(sp)]).toEqual([[1, 3], [2, 1]]);
  });

  it('rasporediti i objaviti', () => {
    expect(mozeRasporediti({ rasporedObjavljen: false, studenti: [student(1)], smene: ispit().smene })).toBe(true);
    expect(mozeRasporediti({ rasporedObjavljen: true, studenti: [student(1)], smene: ispit().smene })).toBe(false);
    expect(razlogBezObjave(ispit({ najavljen: null }), { studenti: [] })).toBe('Prvo najavi ispit.');
    expect(razlogBezObjave(ispit({ datum: null }), { studenti: [student(1, { smenaId: 7 })] })).toBe('Ispit nema datum.');
    expect(razlogBezObjave(ispit(), { studenti: [student(1)] })).toBe('1 student nema smenu.');
    expect(razlogBezObjave(ispit(), { studenti: [student(1), student(2)] })).toBe('2 studenata nema smenu.');
    expect(razlogBezObjave(ispit(), { studenti: [student(1, { smenaId: 7 })] })).toBeNull();
  });

  it('poruka obaveštavanja', () => {
    expect(porukaObavestavanja({ obavesteno: 23, neposlato: 0 }, true)).toEqual({ tekst: 'Mejl je poslat: 23.', greska: false });
    expect(porukaObavestavanja({ obavesteno: 21, neposlato: 2 }, true).greska).toBe(true);
    expect(porukaObavestavanja({ obavesteno: null, neposlato: null }, false).tekst).toContain('nije slat');
  });

  it('forma <-> zahtev: rok prijave, prazna polja, vremena', () => {
    const v = vrednostiIzIspita(ispit({ prijava: true, rokPrijave: '2026-12-20T20:00:00' }));
    expect(v.rokDatum).toBe('2026-12-20');
    expect(v.rokVreme).toBe('20:00');
    expect(v.smene[0].pocetak).toBe('10:10');
    const cmd = cmdIspita({ ...v, napomena: '  ', rokVreme: '' });
    expect(cmd.napomena).toBeNull();
    expect(cmd.rokPrijave).toBe('2026-12-20T23:59');
    expect(cmd.smene[0]).toEqual({ id: 7, pocetak: '10:10', kapacitet: 20, mesto: null });
    expect(cmdIspita({ ...v, prijava: false }).rokPrijave).toBeNull();
  });

  it('ponovljeno vreme i zaključavanje posle testova', () => {
    expect(ponovljenoVreme([{ pocetak: '10:10' }, { pocetak: '' }, { pocetak: '10:10' }])).toBe('10:10');
    expect(ponovljenoVreme([{ pocetak: '10:10' }, { pocetak: '11:40' }])).toBeNull();
    expect(zakljucanoPosleTestova(ispit())).toBe(false);
    expect(zakljucanoPosleTestova(ispit({ napravljeniTestovi: [{ testId: 1, ispitTestId: 1, smenaId: 7, opis: 'x', stanje: 'PRIPREMA' }] })))
      .toBe(true);
  });

  it('uticajIzmene: kome server javlja izmenu (isto pravilo kao server)', () => {
    const i = ispit({ najavljen: '2026-12-17T10:00:00', rasporedObjavljen: '2026-12-18T10:00:00' });
    i.smene = i.smene.map(s => ({ ...s, brojStudenata: 2 }));
    const cmd = cmdIspita(vrednostiIzIspita(i));
    expect(uticajIzmene(i, cmd)).toBeNull();
    expect(uticajIzmene(i, { ...cmd, datum: '2026-12-29' })).toBe('SVI');
    expect(uticajIzmene(i, { ...cmd, mesto: 'amfiteatar' })).toBe('SVI');
    const novaSmena = { ...cmd, smene: cmd.smene.map((s, n) => (n === 0 ? { ...s, pocetak: '09:00' } : s)) };
    expect(uticajIzmene(i, novaSmena)).toBe('SMENA');
    expect(uticajIzmene({ ...i, rasporedObjavljen: null }, novaSmena)).toBeNull();
    expect(uticajIzmene({ ...i, najavljen: null }, { ...cmd, datum: null })).toBeNull();
    expect(uticajIzmene({ ...i, smene: i.smene.map(s => ({ ...s, brojStudenata: 0 })) }, novaSmena)).toBeNull();
  });
});
