import { KonzolaTesta, StudentKonzole } from '../../data-access/online.models';

/* Podaci za specove Učionice uživo (samo testovi; nijedan deo aplikacije ovo ne uvozi). */

export function stKonzole(id: number, o: Partial<StudentKonzole> = {}): StudentKonzole {
  return {
    primerakId: id * 10, studentId: id, ime: `Ime${id}`, prezime: `Prez${id}`, indeks: `GD${id}`, grupaTesta: 'A', stanje: 'RADI', popunjeno: 2,
    ukupnoPolja: 5, rokMs: null, produzenjeMin: 0, predato: null, racunar: true, promenaUredjaja: 0, napustanja: 0, napustanjaSekundi: 0,
    drugaMreza: false, prepisivao: false, poeni: null, identitetPotvrdjen: null, ...o,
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
