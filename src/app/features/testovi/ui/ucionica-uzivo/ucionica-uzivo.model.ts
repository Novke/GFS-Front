import type { StanjeOnlineTesta, TestListItem } from '../../../../core/api/testovi.models';
import type { KonzolaTesta, StanjeOnline, StudentKonzole } from '../../data-access/online.models';
import { oznakeFajla, tokFajla } from '../../data-access/fajl-test/fajl-test.pravila';
import { PRAG_IZLASKA_S, formatPoena, jeVanTestaSada } from '../../data-access/online.pravila';
import { indeksCeka, jeUsao, skladiste } from '../ucionica/ucionica.model';

/*
 * Čista pravila strane „Učionica uživo“ (`/testovi/ucionica`): koji online testovi se prate, spajanje konzola više testova po
 * studentu, kratki nazivi testova, raspored mesta po studentu (jedan ključ za sve testove) i potvrda indeksa na svim testovima.
 */

/** Raspored mesta Učionice uživo: jedan za sve testove (mesto -> `studentId`), van ključa Učionice jednog testa. */
export const RASPORED_KLJUC = 'gfs.ucionica-uzivo.v1';
/** Izbor nastavnika „prati / ne prati“ po testu (samo ono što je on menjao; ostalo je podrazumevano). */
export const IZBOR_KLJUC = 'gfs.ucionica-uzivo.testovi.v1';
/** Spisak testova se osvežava ređe od konzola (konzole idu na `KONZOLA_MS`, kao u konzoli testa). */
export const SPISAK_MS = 30_000;
/** Najviše testova u jednom zahtevu spiska (backend dozvoljava do 100). */
export const VELICINA_SPISKA = 100;

/** Online test koji strana nudi (iz spiska testova; stanje se posle osvežava iz konzole). */
export interface TestUcionice {
  testId: number;
  naziv: string;
  predmet: string;
  grupa: string;
  datum: string | null;
  stanje: StanjeOnline;
}

const dva = (n: number) => String(n).padStart(2, '0');

/** Današnji dan kao `YYYY-MM-DD` po lokalnom vremenu (kao `datum` testa sa servera). */
export function danasIso(d = new Date()): string {
  return `${d.getFullYear()}-${dva(d.getMonth() + 1)}-${dva(d.getDate())}`;
}

const REDOSLED_STANJA: Record<StanjeOnline, number> = { U_TOKU: 0, ULAZ: 1, PRIPREMA: 2, ZAVRSEN: 3 };

/**
 * Testovi koje strana nudi, iz neevidentiranih testova (`GET test/pretraga?pregledan=false`): online testovi čiji je ulaz otvoren
 * ili su u toku (bilo kog datuma) i današnji u pripremi (dugme „Otvori ulaz“) ili završeni (potvrda indeksa posle smene). Spisak
 * nema filter po načinu ni stanju, pa se bira ovde. Redosled: u toku, ulaz, priprema, završen; pa po datumu i id-u.
 */
export function kandidatiIzSpiska(stavke: readonly TestListItem[], danas: string): TestUcionice[] {
  const izbor: TestUcionice[] = [];
  for (const t of stavke) {
    const stanje = t.stanjeOnline as StanjeOnlineTesta | null | undefined;
    if (t.nacin !== 'ONLINE' || !stanje) continue;
    const aktivan = stanje === 'ULAZ' || stanje === 'U_TOKU';
    if (!aktivan && t.datum !== danas) continue;
    izbor.push({
      testId: t.id, naziv: t.tipTesta?.naziv ?? 'Test', predmet: t.predmet?.naziv ?? '—', grupa: t.grupa?.naziv ?? '—', datum: t.datum,
      stanje,
    });
  }
  return izbor.sort((a, b) => REDOSLED_STANJA[a.stanje] - REDOSLED_STANJA[b.stanje] || (a.datum ?? '').localeCompare(b.datum ?? '')
    || a.testId - b.testId);
}

/** Izbor nastavnika po testu (`testId` -> prati); test kog nema u izboru prati se po `podrazumevanoPrati`. */
export type IzborTestova = Record<string, boolean>;

/**
 * Bez izbora nastavnika prate se testovi sa otvorenim ulazom ili u toku, i test koji je na ovoj strani viđen tako (smena mu se
 * završila dok je strana otvorena: ostaje, da se indeksi potvrde). Priprema i ranije završeni se ne prate dok ih nastavnik ne uključi.
 */
export function podrazumevanoPrati(stanje: StanjeOnline, videnAktivan: boolean): boolean {
  return stanje === 'ULAZ' || stanje === 'U_TOKU' || videnAktivan;
}

export function prati(t: TestUcionice, izbor: IzborTestova, videniAktivni: ReadonlySet<number>): boolean {
  const i = izbor[String(t.testId)];
  return typeof i === 'boolean' ? i : podrazumevanoPrati(t.stanje, videniAktivni.has(t.testId));
}

export function sirovoUIzbor(v: unknown): IzborTestova {
  const izbor: IzborTestova = {};
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return izbor;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (/^[1-9]\d{0,14}$/u.test(k) && typeof x === 'boolean') izbor[k] = x;
  }
  return izbor;
}

export function ucitajIzbor(s: Storage | null = skladiste()): IzborTestova {
  try {
    const t = s?.getItem(IZBOR_KLJUC);
    return t ? sirovoUIzbor(JSON.parse(t)) : {};
  } catch {
    return {};
  }
}

/** Pamti izbor samo za testove koje strana još nudi (stari testovi ispadaju, ključ ne raste). */
export function sacuvajIzbor(izbor: IzborTestova, ponudjeni: readonly number[], s: Storage | null = skladiste()): void {
  const zadrzi = new Set(ponudjeni.map(String));
  const ociscen = Object.fromEntries(Object.entries(izbor).filter(([k]) => zadrzi.has(k)));
  try {
    s?.setItem(IZBOR_KLJUC, JSON.stringify(ociscen));
  } catch {
    // pun ili zabranjen localStorage: izbor važi do zatvaranja taba
  }
}

/**
 * Kratak naziv testa za red na kartici: deo posle poslednje crte („1. kolokvijum – zadaci“ -> „Zadaci“), inače ceo naziv
 * skraćen na 18 znakova.
 */
export function kratakNaziv(naziv: string): string {
  const delovi = naziv.split(/\s+[–—-]\s+/u);
  const deo = (delovi.length > 1 ? delovi[delovi.length - 1] : naziv).trim();
  if (!deo) return naziv.trim() || 'Test';
  const veliko = deo.charAt(0).toLocaleUpperCase('sr') + deo.slice(1);
  return veliko.length > 18 ? `${veliko.slice(0, 17).trimEnd()}…` : veliko;
}

/**
 * Kratki nazivi praćenih testova: kad se dva poklope („1. kolokvijum – zadaci“ i „2. kolokvijum – zadaci“), uzima se ceo naziv;
 * ako se i on poklapa, dodaje se grupa, pa id, da se redovi na kartici uvek razlikuju.
 */
export function kratkiNazivi(testovi: readonly Pick<TestUcionice, 'testId' | 'naziv' | 'grupa'>[]): Map<number, string> {
  const jedinstveni = (lista: { t: Pick<TestUcionice, 'testId' | 'naziv' | 'grupa'>; k: string }[], dalje: (x: (typeof lista)[number]) => string) =>
    lista.map(x => ({ t: x.t, k: lista.filter(y => y.k === x.k).length > 1 ? dalje(x) : x.k }));
  let n = testovi.map(t => ({ t, k: kratakNaziv(t.naziv) }));
  n = jedinstveni(n, x => x.t.naziv.trim());
  n = jedinstveni(n, x => `${x.k} · ${x.t.grupa}`);
  n = jedinstveni(n, x => `${x.k} #${x.t.testId}`);
  return new Map(n.map(x => [x.t.testId, x.k]));
}

/** Jedan test na spojenoj kartici studenta. */
export interface RedTesta {
  testId: number;
  kratak: string;
  s: StudentKonzole;
  stanjeTesta: StanjeOnline;
  potvrdaIdentiteta: boolean;
  smenaZatvorena: boolean;
  maxPoena: number;
  /** rok primerka (individualni, inače osnovni rok smene), epoch ms servera */
  rokMs: number | null;
}

/** Student spojen preko svih praćenih testova (po `studentId`). */
export interface StudentUcionice {
  studentId: number;
  ime: string;
  prezime: string;
  indeks: string;
  /** redom praćenih testova */
  redovi: RedTesta[];
  /** ušao u bar jedan test (čeka, radi ili je predao; poništen se ne računa) */
  usao: boolean;
  /** zbir preko testova */
  napustanja: number;
  napustanjaSekundi: number;
}

export const usaoU = (s: Pick<StudentKonzole, 'stanje'>): boolean => s.stanje !== 'NIJE_USAO';

/** Spaja konzole praćenih testova (redom `testovi`) po studentu; studenti po prezimenu i imenu. Test bez konzole se preskače. */
export function spojiPoStudentu(
  testovi: readonly { testId: number; kratak: string }[],
  konzole: ReadonlyMap<number, KonzolaTesta>,
): StudentUcionice[] {
  const poId = new Map<number, StudentUcionice>();
  for (const t of testovi) {
    const k = konzole.get(t.testId);
    if (!k) continue;
    for (const s of k.studenti) {
      let st = poId.get(s.studentId);
      if (!st) {
        st = { studentId: s.studentId, ime: s.ime, prezime: s.prezime, indeks: s.indeks, redovi: [], usao: false, napustanja: 0, napustanjaSekundi: 0 };
        poId.set(s.studentId, st);
      }
      st.redovi.push({
        testId: t.testId, kratak: t.kratak, s, stanjeTesta: k.stanje, potvrdaIdentiteta: k.potvrdaIdentiteta,
        smenaZatvorena: !!k.smena.zatvorena, maxPoena: k.maxPoena, rokMs: s.rokMs ?? k.smena.rokMs,
      });
      st.usao ||= jeUsao(s);
      st.napustanja += s.napustanja;
      st.napustanjaSekundi += s.napustanjaSekundi;
    }
  }
  return [...poId.values()].sort((a, b) => a.prezime.localeCompare(b.prezime, 'sr') || a.ime.localeCompare(b.ime, 'sr')
    || a.studentId - b.studentId);
}

/** Narandžasta kartica: student je ukupno (zbir preko praćenih testova) bio van testa bar `PRAG_IZLASKA_S` sekundi. */
export function napoljuUkupno(st: Pick<StudentUcionice, 'napustanjaSekundi'>): boolean {
  return st.napustanjaSekundi >= PRAG_IZLASKA_S;
}

/** Crvena kartica: student je SADA van bar jednog svog testa (`napoljuOdMs` postavljen na nekom redu). */
export function vanSada(st: Pick<StudentUcionice, 'redovi'>): boolean {
  return st.redovi.some(r => jeVanTestaSada(r.s));
}

/** „grupa A“ ili „grupe A/B“ (grupe testa redom testova, bez ponavljanja); prazno kad nijedan test nema grupu. */
export function grupeStudenta(st: Pick<StudentUcionice, 'redovi'>): string {
  const g = [...new Set(st.redovi.map(r => r.s.grupaTesta).filter((x): x is string => !!x))];
  return g.length === 0 ? '' : g.length === 1 ? `grupa ${g[0]}` : `grupe ${g.join('/')}`;
}

/** Jedna oznaka indeksa: `ceka` kad bar jedan test na kome je ušao čeka potvrdu, `potvrdjen` kad su svi takvi potvrđeni. */
export function stanjeIndeksa(st: Pick<StudentUcionice, 'redovi'>): 'potvrdjen' | 'ceka' | null {
  const trazi = st.redovi.filter(r => r.potvrdaIdentiteta && usaoU(r.s) && r.s.stanje !== 'PONISTEN');
  if (!trazi.length) return null;
  return trazi.some(r => indeksCeka(r.s)) ? 'ceka' : 'potvrdjen';
}

/** Testovi na kojima „Potvrdi indeks“ treba da potvrdi: test traži potvrdu, student je ušao i nije potvrđen ni poništen. */
export function ciljeviPotvrde(st: Pick<StudentUcionice, 'redovi'>): RedTesta[] {
  return st.redovi.filter(r => r.potvrdaIdentiteta && indeksCeka(r.s));
}

/** Delovi reda testa na kartici (bez kratkog naziva): `7/13 · 23:10`, `predao · 18/20`, `nije ušao`. */
export function deloviReda(r: RedTesta, vreme: string): string[] {
  const s = r.s;
  switch (s.stanje) {
    case 'NIJE_USAO': return [s.biraTest ? 'na računaru, bira test' : 'nije ušao'];
    case 'PONISTEN': return ['poništen'];
    case 'CEKA': return ['čeka početak'];
    case 'RADI': return s.fajl ? [tokFajla(s.fajl), ...oznakeFajla(s.fajl).map(o => o.tekst), vreme] : [`${s.popunjeno}/${s.ukupnoPolja}`, vreme];
    case 'PREDAO': return ['predao', ...(s.fajl ? oznakeFajla(s.fajl).map(o => o.tekst) : []), s.poeni !== null ? `${formatPoena(s.poeni)}/${formatPoena(r.maxPoena)}` : s.fajl ? tokFajla(s.fajl) : `${s.popunjeno}/${s.ukupnoPolja}`];
  }
}

/** Ima li red ijednu radnju u meniju kartice (po testu). */
export function imaRadnji(r: RedTesta): boolean {
  return usaoU(r.s) && r.s.stanje !== 'PONISTEN';
}

/** Ishod potvrde indeksa na jednom testu (`greska` `null` = uspelo). */
export interface IshodPotvrde {
  testId: number;
  kratak: string;
  greska: string | null;
}

/** Poruka posle „Potvrdi indeks“ na svim testovima: uspeh ili greška koja imenuje test koji nije uspeo (i šta jeste). */
export function porukaPotvrde(ime: string, ishodi: readonly IshodPotvrde[]): { tip: 'uspeh' | 'greska'; tekst: string } {
  const ok = ishodi.filter(i => i.greska === null).map(i => i.kratak);
  const lose = ishodi.filter(i => i.greska !== null);
  if (!lose.length) return { tip: 'uspeh', tekst: `Indeks potvrđen: ${ime} (${ok.join(', ')}).` };
  const tacka = (t: string) => (/[.!?]$/u.test(t) ? t : `${t}.`);
  const opis = tacka(lose.map(i => `${i.kratak}: ${(i.greska ?? '').trim()}`).join('; '));
  const deo = ok.length ? ` Potvrđen je na: ${ok.join(', ')}.` : '';
  return { tip: 'greska', tekst: `Indeks nije potvrđen na ${lose.length === 1 ? 'testu' : 'testovima'} ${opis}${deo}` };
}

/** Brojači jednog testa (traka testa i traka režima „Proširi“). */
export interface ZbirTesta {
  testId: number;
  kratak: string;
  usli: number;
  predalo: number;
  ukupno: number;
  cekajuPotvrdu: number;
  potvrdaIdentiteta: boolean;
  izlazili: number;
}

export function zbirTesta(testId: number, kratak: string, k: KonzolaTesta): ZbirTesta {
  return {
    testId, kratak, usli: k.usli, predalo: k.predalo, ukupno: k.ukupno, cekajuPotvrdu: k.cekajuPotvrdu,
    potvrdaIdentiteta: k.potvrdaIdentiteta, izlazili: k.studenti.filter(s => s.napustanja > 0).length,
  };
}
