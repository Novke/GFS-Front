import type { UcionicaInfo } from '../../../../core/api/ucionice.models';
import { KonzolaTesta, MestoInfo, SmenaTesta, StudentKonzole } from '../../data-access/online.models';
import { KarticaPodaci, slovaTestova } from '../kartica-mesta/tekstovi-kartice';
import { StudentUcionice, karticaPodaci, kratakNaziv, kratkiNazivi, mestaUcionice, pocetakSmene, spojiPoStudentu } from './ucionica-uzivo.model';

/* Podaci za specove Učionice uživo (samo testovi; nijedan deo aplikacije ovo ne uvozi). */

export function stKonzole(id: number, o: Partial<StudentKonzole> = {}): StudentKonzole {
  return {
    primerakId: id * 10, studentId: id, ime: `Ime${id}`, prezime: `Prez${id}`, indeks: `GD${id}`, grupaTesta: 'A', stanje: 'RADI', popunjeno: 2,
    ukupnoPolja: 5, rokMs: null, produzenjeMin: 0, predato: null, racunar: true, promenaUredjaja: 0, napustanja: 0, napustanjaSekundi: 0,
    drugaMreza: false, prepisivao: false, poeni: null, identitetPotvrdjen: null, mesto: null, nacinPredaje: null, ...o,
  };
}

export function konzolaTesta(testId: number, studenti: StudentKonzole[], o: Partial<KonzolaTesta> = {}): KonzolaTesta {
  return {
    testId, stanje: 'U_TOKU', serverVremeMs: Date.now(), maxPoena: 20, usli: studenti.filter(s => s.stanje !== 'NIJE_USAO').length,
    predalo: studenti.filter(s => s.stanje === 'PREDAO').length, ukupno: studenti.length, studenti, potvrdaIdentiteta: true, cekajuPotvrdu: 0,
    trajanjeMin: 45, najkasnijiRokMs: null,
    smena: { id: testId, ulazniKod: null, ulazOtvoren: null, pokrenuta: null, rokMs: null, zatvorena: null }, ...o,
  };
}

/** Mesto u smeni; učionica 1 je „Glavna učionica“, ostale „Učionica {id}“ (osim kad je naziv dat). */
export function mestoInfo(ucionicaId: number, red: number, kolona: number, postavljeno: string, o: Partial<MestoInfo> = {}): MestoInfo {
  return {
    ucionicaId, ucionica: ucionicaId === 1 ? 'Glavna učionica' : `Učionica ${ucionicaId}`, red, kolona, postavio: 'NASTAVNIK', postavljeno, ...o,
  };
}

/** Učionica kakvu prikaz zna (`GET ucionice`); id 1 je glavna, nazivi kao u `mestoInfo`, podrazumevano 10 × 10 (najveća). */
export function ucionicaInfo(id: number, redovi = 10, kolone = 10, o: Partial<UcionicaInfo> = {}): UcionicaInfo {
  return { id, naziv: id === 1 ? 'Glavna učionica' : `Učionica ${id}`, redovi, kolone, glavna: id === 1, racunara: 0, ...o };
}

/** Smena sa početkom (`pokrenuta`) i, po želji, zatvaranjem. */
export function smena(id: number, pokrenuta: string | null, zatvorena: string | null = null): SmenaTesta {
  return { id, ulazniKod: null, ulazOtvoren: null, pokrenuta, rokMs: null, zatvorena };
}

/** Sat servera najgore kartice: 9. 12. 2026. u 11:55 po lokalnom vremenu. */
export const SADA_NAJGORE = new Date(2026, 11, 9, 11, 55, 0).getTime();

/** Sve što treba za najgoru karticu iz spec 8.4. */
export interface NajgoraKartica {
  /** četiri praćena testa istog dana, redom praćenja: Teorija 10:10, Teorija 11:40, Zadaci 10:10, Zadaci 11:40 */
  testovi: { testId: number; naziv: string; kratak: string; pocetak: string }[];
  konzole: Map<number, KonzolaTesta>;
  /** svi studenti spojeni preko četiri testa (najgori i dva druga studenta na istom mestu) */
  studenti: StudentUcionice[];
  /** „Radovanović-Stojković Aleksandra“ */
  student: StudentUcionice;
  /** Klupa 10 · 10 u glavnoj učionici (id 1) */
  mesto: MestoInfo;
  sadaMs: number;
  /** oznake i slova preko sva četiri testa („Teorija 10:10“, „T1“) */
  oznake: Map<number, string>;
  slova: Map<number, string>;
  /** `karticaPodaci` najgoreg studenta, sa „+2“ iz `mestaUcionice` */
  podaci: KarticaPodaci;
}

/**
 * Najgora kartica iz spec 8.4: „Radovanović-Stojković Aleksandra“, „+2“, indeks čeka potvrdu, i `n` redova od „Teorija 10:10“ (radi, sada
 * van testa 0:42, još 23:10), „Teorija 11:40“ (predao 11:42 · 18,5/20), „Zadaci 10:10“ (isteklo 11:45 · 12/20), „Zadaci 11:40“
 * (zatvoren 11:50 · 12/20), svaki sa 12 izlazaka (125 s) i „prepisivao“. Prate se sva četiri testa (zato oznake nose vreme i za n < 4);
 * student je samo na prvih `n`. Na istom mestu su još Ana Kiš (zatvorena smena Zadaci 10:10) i Bora Babić (zatvorena smena Zadaci 11:40).
 */
export function najgoraKartica(n: 1 | 2 | 3 | 4): NajgoraKartica {
  const dan = '2026-12-09T';
  const mesto = mestoInfo(1, 10, 10, `${dan}10:12:00`);
  const testovi = [
    { testId: 1, naziv: '1. kolokvijum – teorija', pocetak: `${dan}10:10:00` },
    { testId: 2, naziv: '1. kolokvijum – teorija', pocetak: `${dan}11:40:00` },
    { testId: 3, naziv: '1. kolokvijum – zadaci', pocetak: `${dan}10:10:00` },
    { testId: 4, naziv: '1. kolokvijum – zadaci', pocetak: `${dan}11:40:00` },
  ].map(t => ({ ...t, kratak: kratakNaziv(t.naziv) }));
  const zajednicko: Partial<StudentKonzole> = {
    ime: 'Aleksandra', prezime: 'Radovanović-Stojković', indeks: 'GD123', grupaTesta: 'A', popunjeno: 7, ukupnoPolja: 13, napustanja: 12,
    napustanjaSekundi: 125, prepisivao: true,
  };
  const najgori: StudentKonzole[] = [
    stKonzole(1, { ...zajednicko, primerakId: 11, stanje: 'RADI', rokMs: SADA_NAJGORE + (23 * 60 + 10) * 1000, napoljuOdMs: SADA_NAJGORE - 42_000, mesto }),
    stKonzole(1, { ...zajednicko, primerakId: 12, stanje: 'PREDAO', nacinPredaje: 'STUDENT', predato: `${dan}11:42:00`, poeni: 18.5, mesto }),
    stKonzole(1, { ...zajednicko, primerakId: 13, stanje: 'PREDAO', nacinPredaje: 'ISTEK', predato: `${dan}11:45:00`, poeni: 12 }),
    stKonzole(1, { ...zajednicko, primerakId: 14, stanje: 'PREDAO', nacinPredaje: 'NASTAVNIK', predato: `${dan}11:50:00`, poeni: 12 }),
  ];
  const ana = stKonzole(2, { ime: 'Ana', prezime: 'Kiš', primerakId: 23, stanje: 'PREDAO', nacinPredaje: 'STUDENT', predato: `${dan}11:20:00`, poeni: 15,
    identitetPotvrdjen: `${dan}10:14:00`, mesto: { ...mesto, postavljeno: `${dan}10:05:00` } });
  const bora = stKonzole(3, { ime: 'Bora', prezime: 'Babić', primerakId: 34, stanje: 'PREDAO', nacinPredaje: 'STUDENT', predato: `${dan}11:48:00`, poeni: 9,
    identitetPotvrdjen: `${dan}11:43:00`, mesto: { ...mesto, postavljeno: `${dan}11:41:00` } });
  const studentiTesta = [[najgori[0]], [najgori[1]], [najgori[2], ana], [najgori[3], bora]].map((l, i) => l.filter(s => s.studentId !== 1 || i < n));
  const zatvorena = [null, null, `${dan}11:45:00`, `${dan}11:50:00`];
  const konzole = new Map(testovi.map((t, i) => [t.testId, konzolaTesta(t.testId, studentiTesta[i], {
    stanje: zatvorena[i] ? 'ZAVRSEN' : 'U_TOKU', serverVremeMs: SADA_NAJGORE, smena: smena(t.testId, t.pocetak, zatvorena[i]),
  })]));
  const sPocetkom = testovi.map(t => ({ ...t, grupa: 'GD-2026', pocetak: pocetakSmene(konzole.get(t.testId)) }));
  const oznake = kratkiNazivi(sPocetkom);
  const slova = slovaTestova(sPocetkom);
  const studenti = spojiPoStudentu(testovi.map(t => ({ testId: t.testId, kratak: oznake.get(t.testId) ?? t.kratak })), konzole);
  const student = studenti.find(s => s.studentId === 1)!;
  const jos = mestaUcionice(studenti, ucionicaInfo(1)).get('10-10')?.ostali.length ?? 0;
  return {
    testovi, konzole, studenti, student, mesto, sadaMs: SADA_NAJGORE, oznake, slova,
    podaci: karticaPodaci(student, { red: 10, kolona: 10 }, jos, oznake, slova, SADA_NAJGORE),
  };
}
