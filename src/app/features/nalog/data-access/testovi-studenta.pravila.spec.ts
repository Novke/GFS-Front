import { describe, expect, it } from 'vitest';

import {
  ariaSata, oznakaSpiska, PORUKA_NIJE_SACUVANO, porukaBezVeze, tekstOznakeSpiska, tekstSlanja, tekstTrake, zadataka, zadatakCekaVezu,
  cekaJosRezultata, drugiTestZaUlaz, dugmeNaIzboru, imaDrugihTestova, IZBOR_TESTA, stanjeNaIzboru, formatPoena, josTestNaslov, formatSata, istiUnos, NAJKRACI_IZLAZAK_MS, ostaliRezultatiDana, procenat, ukupnoDana, zbirSaProcentom, odlaganjePonovo, popunjenost, popunjenoPolje, PORUKA_IZLASKA, praznihPolja,
  preostaloMs, samaOdjavaKrece, serverNedostupan, testNaRacunaru, testZaUlazNaRacunaru, udjiSamNaRacunaru, upozoriPosleIzlaska,
  UPOZORENJE_IZLASKA_MS, vremeIzIso, praznaPoljaTekst,
} from './testovi-studenta.pravila';
import type { FazaTesta, PolaganjeStudenta, SledeciTest } from './testovi-studenta.models';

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

describe('računar u učionici: samo test (9.12.2026)', () => {
  const t = (testId: number, faza: FazaTesta) => ({ testId, faza });

  it('računar ulazi sam samo u jedini nepredat test; kad ih je više, student bira', () => {
    expect(testZaUlazNaRacunaru([])).toBeNull();
    expect(testZaUlazNaRacunaru([t(11, 'ULAZ')])).toBe(11);
    expect(testZaUlazNaRacunaru([t(12, 'ULAZ'), t(11, 'ULAZ')])).toBe(IZBOR_TESTA);
    // 22.12.2026: čekaonica starog testa ne sme da sakrije pokrenut test
    expect(testZaUlazNaRacunaru([t(81, 'CEKANJE'), t(98, 'ULAZ')])).toBe(IZBOR_TESTA);
    // predat se preskače: sledeći nepredat
    expect(testZaUlazNaRacunaru([t(11, 'PREDATO'), t(12, 'ULAZ')])).toBe(12);
    expect(testZaUlazNaRacunaru([t(11, 'ZAVRSEN'), t(12, 'ULAZ')])).toBe(12);
    // test koji teče ima prednost nad svime (ne pali se drugi sat)
    expect(testZaUlazNaRacunaru([t(11, 'ULAZ'), t(12, 'U_TOKU')])).toBe(12);
    expect(testZaUlazNaRacunaru([t(11, 'ULAZ'), t(13, 'CEKANJE'), t(12, 'U_TOKU')])).toBe(12);
    expect(testZaUlazNaRacunaru([t(11, 'PREDATO'), t(12, 'PREDATO')])).toBeNull();
  });

  it('posle predaje: drugi test sa spiska, bez trenutnog; započet (i na drugom uređaju) pa otvoren ulaz; telefon bez „samo računar“', () => {
    const s = (testId: number, faza: FazaTesta, samoRacunar = true) => ({ testId, faza, samoRacunar });
    // stejdžing 9.12.: predati zadaci 15, teorija 17 u toku (zaboravljena 16 nikad nije otvorena, pa je nema na spisku)
    expect(drugiTestZaUlaz([s(15, 'PREDATO'), s(17, 'U_TOKU')], 15, true)).toBe(17);
    expect(drugiTestZaUlaz([s(15, 'PREDATO'), s(17, 'CEKANJE')], 15, true)).toBe(17);
    expect(drugiTestZaUlaz([s(15, 'PREDATO'), s(17, 'ULAZ'), s(18, 'U_TOKU')], 15, true)).toBe(18);
    expect(drugiTestZaUlaz([s(15, 'PREDATO'), s(17, 'ULAZ'), s(16, 'ULAZ')], 15, true)).toBe(IZBOR_TESTA);
    expect(drugiTestZaUlaz([s(15, 'PREDATO', false), s(17, 'ULAZ', false), s(16, 'ULAZ', false)], 15, false)).toBe(16);
    // trenutni se nikad ne bira, ni kad bi po fazi mogao
    expect(drugiTestZaUlaz([s(15, 'U_TOKU')], 15, true)).toBeNull();
    expect(drugiTestZaUlaz([s(15, 'PREDATO'), s(16, 'PREDATO')], 15, true)).toBeNull();
    expect(drugiTestZaUlaz([], 15, true)).toBeNull();
    // telefon: test „samo na računaru“ ne može da otvori
    expect(drugiTestZaUlaz([s(15, 'PREDATO', false), s(17, 'ULAZ')], 15, false)).toBeNull();
    expect(drugiTestZaUlaz([s(15, 'PREDATO', false), s(17, 'ULAZ', false)], 15, false)).toBe(17);
  });

  it('stanje i dugme na izboru; stariji server bez „pokrenut“ ostavlja „Uđi“', () => {
    expect(stanjeNaIzboru({ faza: 'ULAZ', pokrenut: true })).toBe('Možeš da počneš');
    expect(dugmeNaIzboru({ faza: 'ULAZ', pokrenut: true })).toBe('Počni');
    for (const faza of ['ULAZ', 'CEKANJE'] as const) {
      expect(stanjeNaIzboru({ faza, pokrenut: false })).toBe('Čeka početak');
      expect(dugmeNaIzboru({ faza, pokrenut: false })).toBeNull();
    }
    expect(stanjeNaIzboru({ faza: 'U_TOKU', pokrenut: true })).toBe('U toku');
    expect(stanjeNaIzboru({ faza: 'PREDATO', pokrenut: true })).toBe('Predat');
    expect(dugmeNaIzboru({ faza: 'PREDATO', pokrenut: true })).toBeNull();
    expect(stanjeNaIzboru({ faza: 'ULAZ' })).toBe('Ulaz je otvoren');
    expect(dugmeNaIzboru({ faza: 'ULAZ' })).toBe('Uđi');
  });

  it('čekaonica pokazuje ostale testove samo dok ima drugih nepredatih', () => {
    expect(imaDrugihTestova([t(11, 'CEKANJE'), t(12, 'ULAZ')], 11)).toBe(true);
    expect(imaDrugihTestova([t(11, 'CEKANJE'), t(12, 'PREDATO')], 11)).toBe(false);
    expect(imaDrugihTestova([t(11, 'CEKANJE')], 11)).toBe(false);
  });

  it('potvrda odjave dok čeka još jedan test', () => {
    expect(josTestNaslov('Teorija')).toBe('Imaš još test: Teorija');
  });

  it('kad su svi predati: poslednji predat (rezultat i sama odjava); bez ijednog: nema testa', () => {
    expect(testNaRacunaru([t(11, 'PREDATO'), t(12, 'PREDATO')])).toBe(12);
    expect(testNaRacunaru([t(11, 'PREDATO'), t(12, 'ULAZ')])).toBe(12);
    expect(testNaRacunaru([t(12, 'ZAVRSEN')])).toBe(12);
    expect(testNaRacunaru([t(10, 'PREDATO'), t(11, 'ULAZ'), t(12, 'ULAZ')])).toBe(IZBOR_TESTA);
    expect(testNaRacunaru([])).toBeNull();
  });

  it('sam ulazak: samo računar, faza ULAZ, test na spisku bez ulaznog koda, jednom po testu', () => {
    const p = { testId: 11, faza: 'ULAZ' as FazaTesta, racunar: true };
    const stavka = (testId: number, faza: FazaTesta = 'ULAZ', trebaKod = false) => ({ testId, faza, trebaKod });
    const naSpisku = [stavka(11), stavka(9, 'PREDATO')];
    expect(udjiSamNaRacunaru(p, naSpisku, false)).toBe(true);
    expect(udjiSamNaRacunaru(p, naSpisku, true)).toBe(false);
    expect(udjiSamNaRacunaru({ ...p, racunar: false }, naSpisku, false)).toBe(false);
    expect(udjiSamNaRacunaru({ ...p, faza: 'CEKANJE' }, naSpisku, false)).toBe(false);
    expect(udjiSamNaRacunaru(p, [stavka(11, 'ULAZ', true)], false)).toBe(false);
    expect(udjiSamNaRacunaru(p, [], false)).toBe(false);
    expect(udjiSamNaRacunaru(p, [stavka(12)], false)).toBe(false);
    // više nepredatih: ni u jedan sam
    expect(udjiSamNaRacunaru(p, [stavka(11), stavka(12)], false)).toBe(false);
    expect(udjiSamNaRacunaru(p, [stavka(11), stavka(12, 'CEKANJE')], false)).toBe(false);
    expect(udjiSamNaRacunaru(null, naSpisku, false)).toBe(false);
  });

  it('sama odjava ne prekida sledeći test, potvrdu indeksa ni rezultat koji se učitava', () => {
    const sledeci = (ulazOtvoren: boolean): SledeciTest => ({ testId: 12, naziv: 'Zadaci', ulazOtvoren });
    const p = (d: Partial<PolaganjeStudenta> = {}) =>
      ({ racunar: true, faza: 'PREDATO' as FazaTesta, sledeci: null, rezultatDostupan: false, ...d });
    expect(samaOdjavaKrece(p(), false, false)).toBe(true);
    expect(samaOdjavaKrece(p({ faza: 'ZAVRSEN' }), false, false)).toBe(true);
    // sledeći test istog dana: i kad mu ulaz još nije otvoren
    expect(samaOdjavaKrece(p({ sledeci: sledeci(false) }), false, false)).toBe(false);
    expect(samaOdjavaKrece(p({ sledeci: sledeci(true) }), false, true)).toBe(false);
    expect(samaOdjavaKrece(p(), true, false)).toBe(false);
    expect(samaOdjavaKrece(p({ rezultatDostupan: true }), false, false)).toBe(false);
    expect(samaOdjavaKrece(p({ rezultatDostupan: true }), false, true)).toBe(true);
    expect(samaOdjavaKrece(p({ racunar: false }), false, false)).toBe(false);
    for (const faza of ['ULAZ', 'CEKANJE', 'U_TOKU'] as const) {
      expect(samaOdjavaKrece(p({ faza }), false, false)).toBe(false);
    }
    expect(samaOdjavaKrece(null, false, false)).toBe(false);
  });
});

describe('prekid servera: istinita stanja slanja', () => {
  type St = 'cisto' | 'ceka' | 'cuva' | 'greska';
  const stanje = (status: St, poruka: string | null = null, sacuvano: string | null = null) => ({ status, poruka, sacuvano });

  it('ispod zadatka: tabela iz specifikacije', () => {
    const lokalno = { tekst: 'Sačuvano na ovom računaru; šalje se kad se veza vrati.', greska: false };
    for (const st of ['ceka', 'cuva'] as const) {
      expect(tekstSlanja(true, stanje(st))).toEqual(lokalno);
      expect(tekstSlanja(false, stanje(st))).toEqual({ tekst: 'Šaljem…', greska: false });
    }
    expect(tekstSlanja(true, stanje('greska', PORUKA_NIJE_SACUVANO))).toEqual(lokalno);
    // telefon: isto kao obaveštenje, „na ovom uređaju“
    expect(tekstSlanja(true, stanje('ceka'), false).tekst).toBe('Sačuvano na ovom uređaju; šalje se kad se veza vrati.');
    expect(tekstSlanja(false, stanje('greska', PORUKA_NIJE_SACUVANO))).toEqual({ tekst: PORUKA_NIJE_SACUVANO, greska: true });
    // ostale greške se prikazuju kao i pre, i dok je server nedostupan
    expect(tekstSlanja(true, stanje('greska', 'Unesi broj.'))).toEqual({ tekst: 'Unesi broj.', greska: true });
    expect(tekstSlanja(false, stanje('cisto', null, '2026-12-16T19:45:40.123'))).toEqual({ tekst: 'Poslato 19:45:40', greska: false });
    expect(tekstSlanja(false, stanje('cisto'))).toEqual({ tekst: 'Još ništa nije uneto.', greska: false });
  });

  it('nijedna kombinacija sa nedostupnim serverom ne daje „Šaljem…“ ni „Sve je poslato.“', () => {
    for (const status of ['cisto', 'ceka', 'cuva', 'greska'] as const) {
      for (const poruka of [null, PORUKA_NIJE_SACUVANO, 'Unesi broj.']) {
        expect(tekstSlanja(true, stanje(status, poruka, '2026-12-16T19:45:40')).tekst).not.toContain('Šaljem');
      }
    }
    for (const n of [0, 1, 2, 5]) {
      for (const cuvaSe of [false, true]) {
        for (const imaGresku of [false, true]) {
          const t = tekstTrake(true, n, cuvaSe, imaGresku);
          expect(t).not.toContain('Šaljem');
          expect(t).not.toContain('Sve je poslato');
        }
      }
    }
  });

  it('čeka vezu samo dok server ne odgovara', () => {
    expect(zadatakCekaVezu(false, stanje('ceka'))).toBe(false);
    expect(zadatakCekaVezu(true, stanje('cisto'))).toBe(false);
    expect(zadatakCekaVezu(true, stanje('greska', 'Unesi broj.'))).toBe(false);
    expect(zadatakCekaVezu(true, undefined)).toBe(false);
    expect(zadatakCekaVezu(true, stanje('greska', PORUKA_NIJE_SACUVANO))).toBe(true);
  });

  it('spisak: „čeka slanje“ ima prednost nad urađen i započet', () => {
    expect(tekstOznakeSpiska(oznakaSpiska('popunjeno', true))).toBe('čeka slanje');
    expect(tekstOznakeSpiska(oznakaSpiska('zapoceto', true))).toBe('čeka slanje');
    expect(tekstOznakeSpiska(oznakaSpiska('popunjeno', false))).toBe('urađen');
    expect(tekstOznakeSpiska(oznakaSpiska('zapoceto', false))).toBe('započet');
    expect(tekstOznakeSpiska(oznakaSpiska('prazno', false))).toBe('prazan');
  });

  it('donja traka i množina', () => {
    expect(tekstTrake(true, 0, false, false)).toBe('Ništa ne čeka slanje.');
    expect(tekstTrake(true, 1, true, true)).toBe('Čeka slanje: 1 zadatak.');
    expect(tekstTrake(false, 0, true, false)).toBe('Šaljem…');
    expect(tekstTrake(false, 0, false, true)).toBe('Nije sve poslato.');
    expect(tekstTrake(false, 0, false, false)).toBe('Sve je poslato.');
    expect([1, 2, 5, 11, 12, 21, 22, 25].map(zadataka)).toEqual([
      '1 zadatak', '2 zadatka', '5 zadataka', '11 zadataka', '12 zadataka', '21 zadatak', '22 zadatka', '25 zadataka',
    ]);
  });

  it('obaveštenje: računar i uređaj, sat stoji, obećanje samo za zastoj servera duži od minuta', () => {
    const racunar = porukaBezVeze(true);
    expect(racunar.naslov).toBe('Server ne odgovara.');
    expect(`${racunar.naslov} ${racunar.tekst}`).toBe(
      'Server ne odgovara. Radi dalje: odgovori ostaju na ovom računaru i šalju se sami čim se veza vrati. '
      + 'Ne zatvaraj i ne osvežavaj stranicu. Sat stoji; zastoj servera duži od minuta ti se ne računa u vreme.',
    );
    expect(porukaBezVeze(false).tekst).toContain('odgovori ostaju na ovom uređaju');
    expect(porukaBezVeze(false).tekst).not.toContain('računaru');
    expect(ariaSata('17:44', true)).toBe('Preostalo vreme 17:44, sat stoji dok server ne odgovara');
    expect(ariaSata('17:44', false)).toBe('Preostalo vreme 17:44');
  });
});

describe('praznaPoljaTekst („Predaj“)', () => {
  it.each([
    [1, 'Prazno je još 1 polje.'], [21, 'Prazno je još 21 polje.'], [31, 'Prazno je još 31 polje.'],
    [2, 'Prazna su još 2 polja.'], [3, 'Prazna su još 3 polja.'], [4, 'Prazna su još 4 polja.'], [22, 'Prazna su još 22 polja.'],
    [24, 'Prazna su još 24 polja.'],
    [5, 'Prazno je još 5 polja.'], [11, 'Prazno je još 11 polja.'], [12, 'Prazno je još 12 polja.'], [14, 'Prazno je još 14 polja.'],
    [20, 'Prazno je još 20 polja.'], [25, 'Prazno je još 25 polja.'], [30, 'Prazno je još 30 polja.'],
  ])('%i', (n, tekst) => expect(praznaPoljaTekst(n)).toBe(tekst));
});
