import { beforeEach, describe, expect, it } from 'vitest';

import type { TestListItem } from '../../../../core/api/testovi.models';
import type { KonzolaTesta, StudentKonzole } from '../../data-access/online.models';
import {
  IZBOR_KLJUC, StudentUcionice, TestUcionice, bezMesta, ciljeviPotvrde, ciljniRed, deloviReda, grupeStudenta, kandidatiIzSpiska,
  kandidatiZaMesto, karticaPodaci, kratakNaziv, kratkiNazivi, mestaUcionice, mestoStudenta, napoljuUkupno, oznakaTesta, pocetakSmene, porukaPotvrde,
  prati, sacuvajIzbor, spojiPoStudentu, stanjeIndeksa, uDrugojUcionici, ucitajIzbor, vanSada, vodeciRed,
} from './ucionica-uzivo.model';
import { SADA_NAJGORE, konzolaTesta, mestoInfo, najgoraKartica, smena, stKonzole, ucionicaInfo } from './ucionica-uzivo.testing';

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
    // oznaka u konzoli: iz tipa testa; bez njega deo naziva konzole („{tip} · {predmet} · {grupa}“) pre prvog „ · “
    const nazivKonzole = '1. kolokvijum – teorija · Uvod u primenu računara · GD-2025';
    expect(kratakNaziv(nazivKonzole)).toBe('Teorija · Uvod u…');
    expect(oznakaTesta('1. kolokvijum – teorija', nazivKonzole)).toBe('Teorija');
    expect(oznakaTesta('', nazivKonzole)).toBe('Teorija');
    expect(oznakaTesta('  ', 'Kolokvijum 1')).toBe('Kolokvijum 1');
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

/*
 * Mesta sa servera (spec 8.3): vodeći i ciljni primerak, druga učionica, sukob na istom mestu, kandidati „Dodaj ko je ovde“.
 * Konzole se grade po testu; red studenta na testu nosi sopstveni `primerakId` (podrazumevani `id × 10` je isti na svim testovima).
 */
const DAN = '2026-12-09T';

interface TestKonzole { testId: number; studenti: StudentKonzole[]; k?: Partial<KonzolaTesta> }

/** Spaja konzole datih testova (redom) po studentu. */
function spoji(...testovi: TestKonzole[]): StudentUcionice[] {
  return spojiPoStudentu(testovi.map(t => ({ testId: t.testId, kratak: `T${t.testId}` })),
    new Map(testovi.map(t => [t.testId, konzolaTesta(t.testId, t.studenti, t.k)])));
}

/** Konzola sa zatvorenom smenom (test završen). */
const zatvoren = (zatvorena: string): Partial<KonzolaTesta> => ({ stanje: 'ZAVRSEN', smena: smena(0, `${DAN}10:10:00`, `${DAN}${zatvorena}`) });
const u = (red: number, kolona: number, vreme: string, ucionicaId = 1) => mestoInfo(ucionicaId, red, kolona, `${DAN}${vreme}`);
/** Jedan student na jednom testu (za spisak studenata u jednoj konzoli). */
const st = (id: number, primerakId: number, o: Partial<StudentKonzole> = {}) => stKonzole(id, { primerakId, ...o });
/** Učionice 1 i 2 kakve prikaz zna (10 × 10, pa sva mesta iz testova staju). */
const U1 = ucionicaInfo(1);
const U2 = ucionicaInfo(2);

describe('Učionica uživo: red testa sa servera', () => {
  it('red nosi mesto, zatvaranje i početak smene, primerak, način predaje i da li je test završen', () => {
    const mesto = u(2, 3, '10:12:00');
    const [s] = spoji(
      { testId: 1, studenti: [st(1, 11, { mesto })], k: { smena: { ...smena(1, `${DAN}10:10:00`), ulazOtvoren: `${DAN}10:05:00` } } },
      { testId: 2, studenti: [st(1, 12, { stanje: 'PREDAO', nacinPredaje: 'ISTEK' })], k: zatvoren('11:45:00') },
      { testId: 3, studenti: [st(1, 13, { stanje: 'NIJE_USAO' })], k: { stanje: 'ULAZ', smena: { ...smena(3, null), ulazOtvoren: `${DAN}11:35:00` } } },
      { testId: 4, studenti: [{ ...st(1, 14), mesto: undefined, nacinPredaje: undefined }] },
    );
    expect(s.redovi.map(r => [r.primerakId, r.mesto, r.zatvorena, r.pocetak, r.nacinPredaje, r.zavrsenTest])).toEqual([
      [11, mesto, null, `${DAN}10:10:00`, null, false],
      [12, null, `${DAN}11:45:00`, `${DAN}10:10:00`, 'ISTEK', true],
      [13, null, null, `${DAN}11:35:00`, null, false],
      // starija konzola: bez polja `mesto` i `nacinPredaje`
      [14, null, null, null, null, false],
    ]);
    expect(pocetakSmene(undefined)).toBeNull();
  });
});

describe('Učionica uživo: vodeći primerak', () => {
  it('tri nivoa: ušao sa otvorenom smenom, pa otvorena smena, pa poslednje zatvorena', () => {
    const zatvoren11 = { testId: 1, studenti: [st(1, 101, { stanje: 'PREDAO', mesto: u(1, 1, '11:30:00') })], k: zatvoren('11:00:00') };
    const otvorenNijeUsao = { testId: 2, studenti: [st(1, 102, { stanje: 'NIJE_USAO', mesto: u(2, 2, '11:20:00') })] };
    const otvorenRadi = { testId: 3, studenti: [st(1, 103, { mesto: u(3, 3, '10:00:00') })] };
    const zatvoren1150 = { testId: 4, studenti: [st(1, 104, { stanje: 'PREDAO', mesto: null })], k: zatvoren('11:50:00') };

    // novije mesto na nižem nivou ne pobeđuje
    expect(vodeciRed(spoji(zatvoren11, otvorenNijeUsao, otvorenRadi)[0])?.primerakId).toBe(103);
    expect(vodeciRed(spoji(zatvoren11, otvorenNijeUsao)[0])?.primerakId).toBe(102);
    // samo zatvorene: poslednje zatvorena, i kad nema mesto a ranija ga ima
    expect(vodeciRed(spoji(zatvoren11, zatvoren1150)[0])?.primerakId).toBe(104);
    expect(mestoStudenta(spoji(zatvoren11, zatvoren1150)[0])).toBeNull();
    // poništen nije „ušao“: otvorena smena, nivo 2
    const ponisten = { testId: 5, studenti: [st(1, 105, { stanje: 'PONISTEN', mesto: u(4, 1, '11:59:00') })] };
    expect(vodeciRed(spoji(ponisten, otvorenNijeUsao, otvorenRadi)[0])?.primerakId).toBe(103);
    expect(vodeciRed({ redovi: [] })).toBeNull();
  });

  it('u istom nivou: novije mesto, primerak bez mesta poslednji, isto vreme manji id primerka', () => {
    const t = (testId: number, primerakId: number, mesto: ReturnType<typeof u> | null): TestKonzole =>
      ({ testId, studenti: [st(1, primerakId, { mesto })] });
    expect(vodeciRed(spoji(t(1, 5, u(1, 1, '10:00:00')), t(2, 9, u(2, 2, '10:30:00')), t(3, 1, null))[0])?.primerakId).toBe(9);
    expect(vodeciRed(spoji(t(1, 1, null), t(2, 9, u(2, 2, '10:30:00')))[0])?.primerakId).toBe(9);
    expect(vodeciRed(spoji(t(1, 9, u(1, 1, '10:30:00')), t(2, 5, u(2, 2, '10:30:00')))[0])?.primerakId).toBe(5);
    expect(vodeciRed(spoji(t(1, 9, null), t(2, 5, null))[0])?.primerakId).toBe(5);
    // dve zatvorene smene zatvorene u isto vreme: novije mesto
    const z = (testId: number, primerakId: number, mesto: ReturnType<typeof u> | null): TestKonzole =>
      ({ testId, studenti: [st(1, primerakId, { stanje: 'PREDAO', mesto })], k: zatvoren('11:00:00') });
    expect(vodeciRed(spoji(z(1, 3, u(1, 1, '10:00:00')), z(2, 7, u(2, 2, '10:40:00')))[0])?.primerakId).toBe(7);
  });

  it('student sa različitim mestima na dva testa je na jednoj kartici: mesto vodećeg primerka', () => {
    const studenti = spoji(
      { testId: 1, studenti: [st(1, 11, { mesto: u(1, 1, '10:00:00') })] },
      { testId: 2, studenti: [st(1, 12, { stanje: 'PREDAO', mesto: u(2, 2, '10:40:00') })], k: zatvoren('11:00:00') },
    );
    expect(mestoStudenta(studenti[0])).toMatchObject({ red: 1, kolona: 1 });
    const mesta = mestaUcionice(studenti, U1);
    expect([...mesta.keys()]).toEqual(['1-1']);
    expect(mesta.get('1-1')?.prikazan.studentId).toBe(1);
  });
});

describe('Učionica uživo: druga učionica', () => {
  it('drugaUcionicaSamoVodeciPrimerak: mreža X ima samo vodeće u X; traka i „Gde sedi?“ samo bez mesta svuda', () => {
    const studenti = spoji(
      {
        testId: 1, studenti: [
          // Ana: vodeći (radi, otvorena smena) u učionici 2; staro mesto u učionici 1 je na zatvorenoj smeni testa 2
          st(1, 11, { prezime: 'Kiš', ime: 'Ana', mesto: u(3, 1, '10:50:00', 2) }),
          // Bora: ušao, bez mesta
          st(2, 21, { prezime: 'Babić', ime: 'Bora' }),
          // Ceca: sedi u učionici 1
          st(3, 31, { prezime: 'Cvetić', ime: 'Ceca', mesto: u(2, 2, '10:20:00') }),
          // Dejan: nije ušao, bez mesta
          st(4, 41, { prezime: 'Dejanović', ime: 'Dejan', stanje: 'NIJE_USAO' }),
        ],
      },
      { testId: 2, studenti: [st(1, 12, { prezime: 'Kiš', ime: 'Ana', stanje: 'PREDAO', mesto: u(1, 1, '09:00:00') })], k: zatvoren('10:00:00') },
    );
    expect([...mestaUcionice(studenti, U1).entries()].map(([k, m]) => [k, m.prikazan.studentId])).toEqual([['2-2', 3]]);
    expect([...mestaUcionice(studenti, U2).entries()].map(([k, m]) => [k, m.prikazan.studentId])).toEqual([['3-1', 1]]);
    expect(bezMesta(studenti, U1).map(s => s.studentId)).toEqual([2]);
    expect(bezMesta(studenti, U2).map(s => s.studentId)).toEqual([2]);
    expect([...uDrugojUcionici(studenti, 1).entries()].map(([id, l]) => [id, l.map(s => s.studentId)])).toEqual([[2, [1]]]);
    expect([...uDrugojUcionici(studenti, 2).entries()].map(([id, l]) => [id, l.map(s => s.studentId)])).toEqual([[1, [3]]]);
    expect(kandidatiZaMesto(studenti, U1, [])).toEqual({
      bezMesta: [studenti.find(s => s.studentId === 2)], drugaUcionica: [{ student: studenti.find(s => s.studentId === 1), ucionica: 'Učionica 2' }],
    });
  });
});

describe('Učionica uživo: mesto van veličine učionice', () => {
  it('mestoVanVelicineJeBezMesta: mesto u izabranoj učionici van redova × kolona koje prikaz zna vodi se kao bez mesta (spec 8.2)', () => {
    // drugi uređaj je povećao učionicu 1 na 6 × 3 i postavio Anu na Klupa 6 · 1; ovaj prikaz još zna 5 × 3
    const studenti = spoji({
      testId: 1, studenti: [
        st(1, 11, { prezime: 'Kiš', ime: 'Ana', mesto: u(6, 1, '10:30:00') }),
        st(2, 21, { prezime: 'Babić', ime: 'Bora', mesto: u(2, 2, '10:20:00') }),
        st(3, 31, { prezime: 'Cvetić', ime: 'Ceca', mesto: u(1, 4, '10:25:00') }),
        st(4, 41, { prezime: 'Dejanović', ime: 'Dejan', mesto: u(6, 1, '10:00:00', 2) }),
        st(5, 51, { prezime: 'Ilić', ime: 'Ema' }),
      ],
    });
    const mala = ucionicaInfo(1, 5, 3);
    expect([...mestaUcionice(studenti, mala).entries()].map(([k, m]) => [k, m.prikazan.studentId])).toEqual([['2-2', 2]]);
    expect(bezMesta(studenti, mala).map(s => s.studentId)).toEqual([3, 5, 1]);
    expect([...uDrugojUcionici(studenti, mala.id).entries()].map(([id, l]) => [id, l.map(s => s.studentId)])).toEqual([[2, [4]]]);
    const k = kandidatiZaMesto(studenti, mala, []);
    expect(k.bezMesta.map(s => s.studentId)).toEqual([3, 5, 1]);
    expect(k.drugaUcionica.map(x => x.student.studentId)).toEqual([4]);
    // posle osvežavanja spiska (6 × 3) Ana je na svojoj kartici
    const veca = ucionicaInfo(1, 6, 3);
    expect([...mestaUcionice(studenti, veca).keys()].sort()).toEqual(['2-2', '6-1']);
    expect(bezMesta(studenti, veca).map(s => s.studentId)).toEqual([3, 5]);
    // proverava se samo izabrana učionica: iz učionice 2 (5 × 3) Dejan je bez mesta, a Ana i Ceca se vode pod učionicom 1
    const druga = ucionicaInfo(2, 5, 3);
    expect(bezMesta(studenti, druga).map(s => s.studentId)).toEqual([4, 5]);
    expect([...uDrugojUcionici(studenti, druga.id).entries()].map(([id, l]) => [id, l.map(s => s.studentId)])).toEqual([[1, [2, 3, 1]]]);
  });
});

describe('Učionica uživo: sukob na istom mestu', () => {
  it('prikazan je najnoviji među nezavršenim testovima; isto vreme manji id primerka; „+N“ su ostali', () => {
    const studenti = spoji(
      { testId: 1, studenti: [st(1, 11, { mesto: u(1, 1, '10:00:00') })] },
      // najnovije postavljeno, ali vodeći test je završen
      { testId: 2, studenti: [st(2, 22, { stanje: 'PREDAO', mesto: u(1, 1, '11:00:00') })], k: zatvoren('11:10:00') },
      // isto vreme kao student 1, manji id primerka
      { testId: 3, studenti: [st(3, 7, { mesto: u(1, 1, '10:00:00') })] },
    );
    const m = mestaUcionice(studenti, U1).get('1-1')!;
    expect(m.prikazan.studentId).toBe(3);
    expect(m.ostali.map(s => s.studentId)).toEqual([1, 2]);
    expect(m.ostali.length).toBe(2);
  });

  it('kad su svi vodeći testovi završeni: najnovije postavljeno uopšte', () => {
    const studenti = spoji(
      { testId: 2, studenti: [st(2, 22, { stanje: 'PREDAO', mesto: u(1, 1, '11:00:00') })], k: zatvoren('11:10:00') },
      { testId: 4, studenti: [st(4, 44, { stanje: 'PREDAO', mesto: u(1, 1, '10:30:00') })], k: zatvoren('11:20:00') },
    );
    const m = mestaUcionice(studenti, U1).get('1-1')!;
    expect([m.prikazan.studentId, m.ostali.map(s => s.studentId)]).toEqual([2, [4]]);
  });
});

describe('Učionica uživo: ciljni primerak poziva', () => {
  const potvrdjen = `${DAN}10:12:00`;
  const t1 = { testId: 1, studenti: [st(1, 3, { identitetPotvrdjen: potvrdjen })] };
  const t2 = { testId: 2, studenti: [st(1, 9, { stanje: 'CEKA' })] };
  const t3 = { testId: 3, studenti: [st(1, 1)], k: { potvrdaIdentiteta: false } };
  const t4 = { testId: 4, studenti: [st(1, 2, { stanje: 'PREDAO' })], k: zatvoren('11:00:00') };
  const t5 = { testId: 5, studenti: [st(1, 0, { stanje: 'NIJE_USAO' })] };
  const t6 = { testId: 6, studenti: [st(1, 6, { stanje: 'PONISTEN' })] };

  it('tri nivoa: traži potvrdu i nije potvrđen, pa otvorena smena, pa bilo koji ušao; u nivou manji id primerka', () => {
    expect(ciljniRed(spoji(t1, t2, t3, t4, t5)[0])?.primerakId).toBe(9);
    expect(ciljniRed(spoji(t1, t3, t4, t5)[0])?.primerakId).toBe(1);
    expect(ciljniRed(spoji(t4, t5)[0])?.primerakId).toBe(2);
    // zatvorena smena koja čeka potvrdu nije nivo 1
    const t7 = { testId: 7, studenti: [st(1, 8, { stanje: 'PREDAO' })], k: zatvoren('11:30:00') };
    expect(ciljniRed(spoji(t7, t4)[0])?.primerakId).toBe(2);
  });

  it('nikad primerak u koji student nije ušao (ni poništen)', () => {
    expect(ciljniRed(spoji(t5)[0])).toBeNull();
    expect(ciljniRed(spoji(t5, t6)[0])).toBeNull();
  });
});

describe('Učionica uživo: oznake testova', () => {
  const t = (testId: number, naziv: string, grupa: string, pocetak?: string | null) => ({ testId, naziv, grupa, pocetak });

  it('isti kratak naziv dobija vreme početka smene („Teorija 10:10“); jedinstven ostaje kratak', () => {
    const n = kratkiNazivi([
      t(1, 'K – teorija', 'GD-1', `${DAN}10:10:00`), t(2, 'K – teorija', 'GD-2', `${DAN}11:40:00`), t(3, 'K – zadaci', 'GD-1', `${DAN}10:10:00`),
    ]);
    expect([n.get(1), n.get(2), n.get(3)]).toEqual(['Teorija 10:10', 'Teorija 11:40', 'Zadaci']);
  });

  it('isto vreme, bez vremena ili vreme samo za neke: današnje pravilo (pun naziv, grupa, #id)', () => {
    const isto = kratkiNazivi([t(1, 'K – teorija', 'GD-1', `${DAN}10:10:00`), t(2, 'K – teorija', 'GD-2', `${DAN}10:10:30`)]);
    expect([isto.get(1), isto.get(2)]).toEqual(['K – teorija · GD-1', 'K – teorija · GD-2']);
    const bez = kratkiNazivi([t(1, 'K – teorija', 'GD-1', null), t(2, 'K – teorija', 'GD-2')]);
    expect([bez.get(1), bez.get(2)]).toEqual(['K – teorija · GD-1', 'K – teorija · GD-2']);
    const delom = kratkiNazivi([t(1, '1. kol – teorija', 'G', `${DAN}10:10:00`), t(2, '2. kol – teorija', 'G', null)]);
    expect([delom.get(1), delom.get(2)]).toEqual(['1. kol – teorija', '2. kol – teorija']);
  });
});

describe('Učionica uživo: kandidati za „Dodaj ko je ovde“', () => {
  it('prvo ušli bez mesta (red ponude, pa prezime i ime), zatim iz druge učionice (prezime i ime, sa nazivom); ko sedi ovde nije kandidat', () => {
    const studenti = spoji({
      testId: 1, studenti: [
        st(1, 11, { prezime: 'Kiš', ime: 'Ana' }),
        st(2, 21, { prezime: 'Babić', ime: 'Bora' }),
        st(3, 31, { prezime: 'Adamović', ime: 'Ceca' }),
        st(4, 41, { prezime: 'Živić', ime: 'Dana', mesto: u(1, 2, '10:00:00', 2) }),
        st(5, 51, { prezime: 'Ćirić', ime: 'Ema', mesto: u(2, 1, '10:00:00', 3) }),
        st(6, 61, { prezime: 'Popović', ime: 'Filip', mesto: u(1, 1, '10:00:00') }),
        st(7, 71, { prezime: 'Adamović', ime: 'Goran', stanje: 'NIJE_USAO' }),
        st(8, 81, { prezime: 'Babić', ime: 'Hana', stanje: 'PONISTEN' }),
      ],
    });
    const k = kandidatiZaMesto(studenti, U1, [1, 99]);
    expect(k.bezMesta.map(s => s.studentId)).toEqual([1, 3, 2]);
    expect(k.drugaUcionica.map(x => [x.student.studentId, x.ucionica])).toEqual([[5, 'Učionica 3'], [4, 'Učionica 2']]);
    expect(kandidatiZaMesto(studenti, U2, []).drugaUcionica.map(x => x.student.studentId)).toEqual([5, 6]);
  });
});

describe('Učionica uživo: podaci kartice', () => {
  const sada = SADA_NAJGORE;
  const oznake = new Map([[1, 'Teorija'], [2, 'Zadaci']]);
  const slova = new Map([[1, 'T'], [2, 'Z']]);

  it('glava: ime i rečenica, indeks i grupa, klupa, „+N“, boje; redovi sa vremenom po satu servera', () => {
    const [s] = spoji(
      { testId: 1, studenti: [st(1, 11, { prezime: 'Kiš', ime: 'Ana', indeks: 'GD1', popunjeno: 7, ukupnoPolja: 13, rokMs: sada + 1_390_000,
        napoljuOdMs: sada - 42_000, napustanja: 2, napustanjaSekundi: 9 })] },
      { testId: 2, studenti: [st(1, 12, { prezime: 'Kiš', ime: 'Ana', indeks: 'GD1', grupaTesta: 'B', stanje: 'PREDAO', nacinPredaje: 'STUDENT',
        predato: `${DAN}11:42:00`, poeni: 18.5, napustanja: 1, napustanjaSekundi: 3 })] },
    );
    const k = karticaPodaci(s, { red: 2, kolona: 3 }, 1, oznake, slova, sada);
    expect(k).toMatchObject({
      studentId: 1, ime: 'Kiš Ana', imeRecenica: 'Ana Kiš', indeks: 'GD1', grupa: 'grupe A/B', klupa: 'Klupa 2 · 3', klupaKratko: '2 · 3', jos: 1,
      van: true, dugoNapolju: true,
    });
    expect(k.redovi.map(r => [r.testId, r.primerakId, r.nivoi[0].oznaka, r.nivoi[2].oznaka, r.nivoi[0].stanje])).toEqual([
      [1, 11, 'Teorija', 'T', '7/13 · 23:10'], [2, 12, 'Zadaci', 'Z', 'predao 11:42 · 18,5/20'],
    ]);
    expect(k.redovi[0].nivoi[0].znaci).toEqual(['● napolju 0:42 · 2×']);
    // nema oznake ni slova za test: kratak naziv reda i njegovo slovo
    const bez = karticaPodaci(s, { red: 1, kolona: 1 }, 0, new Map(), new Map(), sada);
    expect(bez.redovi.map(r => [r.nivoi[0].oznaka, r.nivoi[3].oznaka])).toEqual([['T1', 'T'], ['T2', 'T']]);
    expect(bez.jos).toBe(0);
  });

  it('red koji radi bez roka nema vreme; ko nije napolju nema „● napolju“', () => {
    const [s] = spoji({ testId: 1, studenti: [st(1, 11, { popunjeno: 3, ukupnoPolja: 5, rokMs: null })] });
    const k = karticaPodaci(s, { red: 1, kolona: 1 }, 0, oznake, slova, sada);
    expect(k.redovi[0].nivoi[0]).toMatchObject({ stanje: '3/5', znaci: [], jak: false });
    expect(k).toMatchObject({ van: false, dugoNapolju: false });
  });

  it('identitet: čeka kad ima ciljeva potvrde; potvrđen sa najranijim vremenom kad test traži; inače ništa', () => {
    const ceka = spoji(
      { testId: 1, studenti: [st(1, 11, { identitetPotvrdjen: `${DAN}10:14:00` })] },
      { testId: 2, studenti: [st(1, 12)] },
    )[0];
    expect(karticaPodaci(ceka, { red: 1, kolona: 1 }, 0, oznake, slova, sada)).toMatchObject({ identitet: 'ceka', potvrdjenU: null });

    const potvrdjen = spoji(
      { testId: 1, studenti: [st(1, 11, { identitetPotvrdjen: `${DAN}10:20:00` })] },
      { testId: 2, studenti: [st(1, 12, { stanje: 'PREDAO', identitetPotvrdjen: `${DAN}10:14:30` })] },
      // ne traži potvrdu: ranije vreme se ne računa
      { testId: 3, studenti: [st(1, 13, { identitetPotvrdjen: `${DAN}09:00:00` })], k: { potvrdaIdentiteta: false } },
    )[0];
    expect(karticaPodaci(potvrdjen, { red: 1, kolona: 1 }, 0, oznake, slova, sada)).toMatchObject({ identitet: 'potvrdjen', potvrdjenU: '10:14' });

    const nista = spoji({ testId: 1, studenti: [st(1, 11)], k: { potvrdaIdentiteta: false } })[0];
    expect(karticaPodaci(nista, { red: 1, kolona: 1 }, 0, oznake, slova, sada)).toMatchObject({ identitet: 'nista', potvrdjenU: null });
    const nijeUsao = spoji({ testId: 1, studenti: [st(1, 11, { stanje: 'NIJE_USAO' })] })[0];
    expect(karticaPodaci(nijeUsao, { red: 1, kolona: 1 }, 0, oznake, slova, sada).identitet).toBe('nista');
    // poništen se ne računa kao ušao: potvrda sa poništenog primerka se ne prikazuje (kao `stanjeIndeksa`)
    const ponisten = spoji({ testId: 1, studenti: [st(1, 11, { stanje: 'PONISTEN', identitetPotvrdjen: `${DAN}10:14:00` })] })[0];
    expect(karticaPodaci(ponisten, { red: 1, kolona: 1 }, 0, oznake, slova, sada)).toMatchObject({ identitet: 'nista', potvrdjenU: null });
    expect(stanjeIndeksa(ponisten)).toBeNull();
    // ni njegovo ranije vreme ne ulazi u „najranije“
    const iPonisten = spoji(
      { testId: 1, studenti: [st(1, 11, { stanje: 'PONISTEN', identitetPotvrdjen: `${DAN}09:00:00` })] },
      { testId: 2, studenti: [st(1, 12, { identitetPotvrdjen: `${DAN}10:14:00` })] },
    )[0];
    expect(karticaPodaci(iPonisten, { red: 1, kolona: 1 }, 0, oznake, slova, sada)).toMatchObject({ identitet: 'potvrdjen', potvrdjenU: '10:14' });
  });
});

describe('Učionica uživo: najgora kartica (spec 8.4)', () => {
  it.each([1, 2, 3, 4] as const)('n = %i: dugo ime, „+2“, indeks čeka potvrdu, redovi iz spec 8.4', n => {
    const { podaci, oznake, slova, studenti } = najgoraKartica(n);
    expect(podaci).toMatchObject({
      ime: 'Radovanović-Stojković Aleksandra', imeRecenica: 'Aleksandra Radovanović-Stojković', indeks: 'GD123', grupa: 'grupa A',
      klupa: 'Klupa 10 · 10', klupaKratko: '10 · 10', jos: 2, identitet: 'ceka', van: true, dugoNapolju: true,
    });
    expect([...oznake.values()]).toEqual(['Teorija 10:10', 'Teorija 11:40', 'Zadaci 10:10', 'Zadaci 11:40']);
    expect([...slova.values()]).toEqual(['T1', 'T2', 'Z1', 'Z2']);
    expect(podaci.redovi.map(r => r.nivoi[0].stanje)).toEqual(
      ['7/13 · 23:10', 'predao 11:42 · 18,5/20', 'isteklo 11:45 · 12/20', 'zatvoren 11:50 · 12/20'].slice(0, n));
    expect(podaci.redovi.map(r => r.nivoi[3].oznaka)).toEqual(['T1', 'T2', 'Z1', 'Z2'].slice(0, n));
    expect(podaci.redovi[0].nivoi.map(t => t.znaci)).toEqual([['● napolju 0:42 · 12×', 'prepisivao'], ['● 0:42 · 12×', 'P'], ['● 0:42', 'P'], ['12×', 'P']]);
    if (n > 1) expect(podaci.redovi[1].nivoi[0].znaci).toEqual(['izašao 12× (125 s)', 'prepisivao']);
    // kartica pokazuje najgoreg studenta; druga dva su u „Na ovom mestu je i“
    const m = mestaUcionice(studenti, U1).get('10-10')!;
    expect([m.prikazan.prezime, m.ostali.map(s => s.prezime)]).toEqual(['Radovanović-Stojković', ['Babić', 'Kiš']]);
  });
});
