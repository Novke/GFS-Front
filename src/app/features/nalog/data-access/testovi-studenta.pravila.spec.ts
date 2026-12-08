import { describe, expect, it } from 'vitest';

import {
  cekaJosRezultata, formatPoena, formatSata, istiUnos, NAJKRACI_IZLAZAK_MS, ostaliRezultatiDana, procenat, ukupnoDana, zbirSaProcentom, odlaganjePonovo, popunjenost, popunjenoPolje, PORUKA_IZLASKA, praznihPolja,
  preostaloMs, serverNedostupan, upozoriPosleIzlaska, UPOZORENJE_IZLASKA_MS, vremeIzIso,
} from './testovi-studenta.pravila';

describe('upozorenje posle izlaska sa testa', () => {
  it('samo tokom testa i za izlazak od ~1 s naviše (treptaj ne plaši studenta)', () => {
    expect(NAJKRACI_IZLAZAK_MS).toBe(1_000);
    expect(upozoriPosleIzlaska('U_TOKU', 999)).toBe(false);
    expect(upozoriPosleIzlaska('U_TOKU', 1_000)).toBe(true);
    expect(upozoriPosleIzlaska('U_TOKU', 45_000)).toBe(true);
    for (const f of ['ULAZ', 'CEKANJE', 'PREDATO', 'ZAVRSEN'] as const) {
      expect(upozoriPosleIzlaska(f, 45_000)).toBe(false);
    }
    expect(upozoriPosleIzlaska(null, 45_000)).toBe(false);
  });

  it('tekst i trajanje trake', () => {
    expect(PORUKA_IZLASKA).toBe('Izašao si sa testa. Nastavnik vidi svaki izlazak i koliko je trajao.');
    expect(UPOZORENJE_IZLASKA_MS).toBeGreaterThanOrEqual(5_000);
  });
});

describe('testovi-studenta.pravila', () => {
  it('popunjenost polja po tipu', () => {
    expect(popunjenoPolje({ tip: 'BROJ' }, '  ')).toBe(false);
    expect(popunjenoPolje({ tip: 'BROJ' }, '0')).toBe(true);
    expect(popunjenoPolje({ tip: 'JEDAN_TACAN' }, 3)).toBe(true);
    expect(popunjenoPolje({ tip: 'VISE_TACNIH' }, [])).toBe(false);
    expect(popunjenoPolje({ tip: 'VISE_TACNIH' }, [1])).toBe(true);
  });

  it('popunjenost zadatka i broj praznih polja', () => {
    const z = { zadatakId: 1, polja: [{ kljuc: 'a', tip: 'BROJ' }, { kljuc: 'b', tip: 'TEKST' }] } as never;
    expect(popunjenost(z, null)).toBe('prazno');
    expect(popunjenost(z, { a: '1' })).toBe('zapoceto');
    expect(popunjenost(z, { a: '1', b: 'x' })).toBe('popunjeno');
    expect(praznihPolja([z], () => ({ a: '1' }))).toBe(1);
  });

  it('istiUnos ne gleda redosled ni prazne vrednosti', () => {
    expect(istiUnos({ a: '1', b: '' }, { a: '1' })).toBe(true);
    expect(istiUnos({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(istiUnos(null, {})).toBe(true);
  });

  it('sat po pomaku servera, nikad negativan', () => {
    expect(preostaloMs(null, 0, 0)).toBeNull();
    expect(preostaloMs(10_000, 2_000, 5_000)).toBe(3_000);
    expect(preostaloMs(10_000, 0, 20_000)).toBe(0);
    expect(formatSata(61_000)).toBe('1:01');
    expect(formatSata(3_725_000)).toBe('1:02:05');
    expect(formatSata(0)).toBe('0:00');
  });

  it('ponavljanje 2, 4, 8, 15 s; vreme i poeni za prikaz', () => {
    expect([1, 2, 3, 4, 9].map(odlaganjePonovo)).toEqual([2_000, 4_000, 8_000, 15_000, 15_000]);
    expect(vremeIzIso('2026-12-09T10:41:07.123')).toBe('10:41:07');
    expect(vremeIzIso('2026-12-09T10:41', false)).toBe('10:41');
    expect(formatPoena(2.5)).toBe('2,5');
    expect(formatPoena(null)).toBe('—');
  });

  it('server nedostupan: prekid mreže i 5xx da, 429 i 4xx ne', () => {
    expect(serverNedostupan(0)).toBe(true);
    expect(serverNedostupan(502)).toBe(true);
    expect(serverNedostupan(503)).toBe(true);
    expect(serverNedostupan(500)).toBe(true);
    expect(serverNedostupan(429)).toBe(false);
    expect(serverNedostupan(409)).toBe(false);
    expect(serverNedostupan(401)).toBe(false);
  });
});

describe('procenat i rezultati dana', () => {
  it('procenat: ceo broj, decimalni poeni, nikad NaN', () => {
    expect(procenat(20, 20)).toBe(100);
    expect(procenat(12.5, 20)).toBe(63);
    expect(procenat(0.4, 3)).toBe(13);
    expect(procenat(0, 0)).toBeNull();
    expect(procenat(5, 0)).toBeNull();
    expect(procenat(null, 20)).toBeNull();
    expect(procenat(Number.NaN, 20)).toBeNull();
    expect(zbirSaProcentom(20, 20)).toBe('20 od 20 · 100 %');
    expect(zbirSaProcentom(7.25, 10)).toBe('7,25 od 10 · 73 %');
    expect(zbirSaProcentom(0, 0)).toBe('0 od 0');
    expect(zbirSaProcentom(null, 10)).toBe('— od 10');
  });

  const kratko = (testId: number, datum: string, poeni: number | null, online = true) => ({
    testId, datum, tipTesta: `T${testId}`, poeni, maxPoena: 10, polozio: null, racunaSe: false, online, privremeno: true,
  });

  it('ostali testovi istog dana: bez trenutnog, bez drugih dana i papira, redom', () => {
    const svi = [kratko(9, '2026-12-09', 8), kratko(3, '2026-12-09', 5), kratko(5, '2026-12-08', 1), kratko(7, '2026-12-09', 2, false),
      kratko(4, '2026-12-09T00:00:00', 6)];
    expect(ostaliRezultatiDana(9, '2026-12-09', svi).map(r => r.testId)).toEqual([3, 4]);
  });

  it('čeka još rezultata: otvoren test istog dana i predmeta bez dostupnog rezultata', () => {
    const t = (testId: number, predmet = 'UPR', datum = '2026-12-09') => ({
      testId, naziv: 'x', predmet, datum, trajanjeMin: 45, faza: 'PREDATO' as const, trebaKod: false, samoRacunar: true,
    });
    expect(cekaJosRezultata(9, 'UPR', '2026-12-09', [t(9), t(3)], [3])).toBe(false);
    expect(cekaJosRezultata(9, 'UPR', '2026-12-09', [t(9), t(3)], [])).toBe(true);
    expect(cekaJosRezultata(9, 'UPR', '2026-12-09', [t(3, 'Drugi'), t(4, 'UPR', '2026-12-10')], [])).toBe(false);
  });

  it('ukupno samo za više testova i kad svi imaju poene', () => {
    expect(ukupnoDana([{ poeni: 13, maxPoena: 20 }, { poeni: 50, maxPoena: 50 }])).toEqual({ poeni: 63, maxPoena: 70 });
    expect(ukupnoDana([{ poeni: 0.1, maxPoena: 1 }, { poeni: 0.2, maxPoena: 1 }])).toEqual({ poeni: 0.3, maxPoena: 2 });
    expect(ukupnoDana([{ poeni: 13, maxPoena: 20 }])).toBeNull();
    expect(ukupnoDana([{ poeni: 13, maxPoena: 20 }, { poeni: null, maxPoena: 50 }])).toBeNull();
  });
});
