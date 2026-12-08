import { StudentKonzole } from '../../data-access/online.models';
import { PRAG_IZLASKA_S } from '../../data-access/online.pravila';


export const MIN_DIMENZIJA = 1;
export const MAX_DIMENZIJA = 10;
export const POCETNI_REDOVI = 5;
export const POCETNE_KOLONE = 3;

export type PrikazKonzole = 'tabela' | 'ucionica';

/** Ključ u localStorage; van `gfs.prefs.v1` (`PreferencesStore`), da postavka ne ulazi u početni paket aplikacije. */
export const PRIKAZ_KLJUC = 'gfs.konzola-prikaz.v1';
export const rasporedKljuc = (testId: number): string => `gfs.ucionica.raspored.v1.${testId}`;

/** Raspored jednog testa: `mesta` mapira „red-kolona“ (od 1) u `studentId`. Čuva se samo u pregledaču nastavnika. */
export interface Raspored {
  redovi: number;
  kolone: number;
  /** na kojoj strani ekrana je tabla; menja samo prikaz, ne mesta ni raspored */
  tabla: Orijentacija;
  mesta: Record<string, number>;
}

/** Strana ekrana na kojoj je tabla. Ekran je širi nego viši, pa je podrazumevano levo (klupe su vertikalne kolone). */
export type Orijentacija = 'levo' | 'dole' | 'desno' | 'gore';
export const ORIJENTACIJE: readonly Orijentacija[] = ['levo', 'dole', 'desno', 'gore'];
export const POCETNA_ORIJENTACIJA: Orijentacija = 'levo';
export const NAZIV_ORIJENTACIJE: Record<Orijentacija, string> = { levo: 'levo', dole: 'dole', desno: 'desno', gore: 'gore' };

/** Sledeća strana table pri „Rotiraj“: levo → dole → desno → gore → levo. */
export const rotiraj = (o: Orijentacija): Orijentacija => ORIJENTACIJE[(ORIJENTACIJE.indexOf(o) + 1) % ORIJENTACIJE.length];

export interface Polozaj { red: number; kolona: number; }

/** Dimenzije mreže na ekranu (redova, kolona): sa tablom levo ili desno klupe su kolone, računari idu odozgo nadole. */
export function dimenzijeEkrana(o: Orijentacija, redovi: number, kolone: number): { redova: number; kolona: number } {
  return o === 'levo' || o === 'desno' ? { redova: kolone, kolona: redovi } : { redova: redovi, kolona: kolone };
}

/**
 * (klupa, računar) → mesto u mreži na ekranu (od 0). Prva klupa je uvek najbliža tabli. Levo: klupe su kolone sleva nadesno,
 * računari odozgo nadole; dole: klupe su redovi odozdo nagore, računari sleva nadesno; desno i gore su okrenuti za 180°.
 */
export function polozaj(o: Orijentacija, klupa: number, racunar: number, redovi: number, kolone: number): Polozaj {
  switch (o) {
    case 'levo': return { red: racunar - 1, kolona: klupa - 1 };
    case 'desno': return { red: kolone - racunar, kolona: redovi - klupa };
    case 'dole': return { red: redovi - klupa, kolona: racunar - 1 };
    case 'gore': return { red: klupa - 1, kolona: kolone - racunar };
  }
}

export const prazanRaspored = (): Raspored => ({ redovi: POCETNI_REDOVI, kolone: POCETNE_KOLONE, tabla: POCETNA_ORIJENTACIJA, mesta: {} });

export const kljucMesta = (red: number, kolona: number): string => `${red}-${kolona}`;

export function ogranici(n: number): number {
  if (!Number.isFinite(n)) return MIN_DIMENZIJA;
  return Math.min(MAX_DIMENZIJA, Math.max(MIN_DIMENZIJA, Math.trunc(n)));
}

export const kolonePoRedu = (kolone: number): number[] => Array.from({ length: ogranici(kolone) }, (_, i) => i + 1);

export const nazivMesta = (red: number, kolona: number): string => `Klupa ${red} · ${kolona}`;

export function napoljuDugo(s: Pick<StudentKonzole, 'napustanjaSekundi'>): boolean {
  return s.napustanjaSekundi >= PRAG_IZLASKA_S;
}

function jeVidljivo(r: Raspored, kljuc: string): boolean {
  const [red, kolona] = kljuc.split('-').map(Number);
  return red >= 1 && red <= r.redovi && kolona >= 1 && kolona <= r.kolone;
}

/** Mesto studenta u vidljivoj mreži ili `null`. */
export function mestoStudenta(r: Raspored, studentId: number): string | null {
  for (const [k, id] of Object.entries(r.mesta)) {
    if (id === studentId && jeVidljivo(r, k)) return k;
  }
  return null;
}

/** Student je na mestu: bez ijednog drugog mesta. Zauzeto mesto drugog studenta se menja (taj ostaje bez mesta) ili, ako je student došao sa drugog mesta, zamenjuje. */
export function postavi(r: Raspored, kljuc: string, studentId: number): Raspored {
  const mesta = { ...r.mesta };
  const staro = Object.entries(mesta).find(([, id]) => id === studentId)?.[0] ?? null;
  const izbacen = mesta[kljuc];
  if (staro !== null) delete mesta[staro];
  mesta[kljuc] = studentId;
  if (staro !== null && izbacen !== undefined && izbacen !== studentId) mesta[staro] = izbacen;
  return { ...r, mesta };
}

export function ukloni(r: Raspored, kljuc: string): Raspored {
  const mesta = { ...r.mesta };
  delete mesta[kljuc];
  return { ...r, mesta };
}

/** Mesto u mreži sa studentom (ili `null`); isti oblik za karticu jednog testa i spojenu karticu Učionice uživo. */
export interface CelijaMreze<T> {
  /** klupa (red) i računar (kolona) kako ih numeriše oznaka mesta */
  red: number;
  kolona: number;
  /** mesto u mreži na ekranu, od 1 (zavisi od strane table) */
  ekranRed: number;
  ekranKolona: number;
  kljuc: string;
  naziv: string;
  student: T | null;
}

/** Sva vidljiva mesta po redosledu čitanja na ekranu (isti redosled je i redosled tastature). */
export function celijeMreze<T extends Pick<StudentKonzole, 'studentId'>>(r: Raspored, studenti: readonly T[]): CelijaMreze<T>[] {
  const poId = new Map(studenti.map(s => [s.studentId, s]));
  const sva: CelijaMreze<T>[] = [];
  for (let red = 1; red <= r.redovi; red++) {
    for (let kolona = 1; kolona <= r.kolone; kolona++) {
      const kljuc = kljucMesta(red, kolona);
      const p = polozaj(r.tabla, red, kolona, r.redovi, r.kolone);
      sva.push({ red, kolona, kljuc, naziv: nazivMesta(red, kolona), student: poId.get(r.mesta[kljuc]) ?? null,
        ekranRed: p.red + 1, ekranKolona: p.kolona + 1 });
    }
  }
  return sva.sort((a, b) => a.ekranRed - b.ekranRed || a.ekranKolona - b.ekranKolona);
}

/** Studenti bez mesta u vidljivoj mreži (i oni čije je mesto ostalo van mreže posle smanjenja). */
export function nerasporedjeni<T extends Pick<StudentKonzole, 'studentId'>>(studenti: readonly T[], r: Raspored): T[] {
  return studenti.filter(s => mestoStudenta(r, s.studentId) === null);
}

export function sirovoUPrikaz(v: unknown): PrikazKonzole {
  return v === 'ucionica' ? 'ucionica' : 'tabela';
}

export function sirovoURaspored(v: unknown): Raspored {
  if (typeof v !== 'object' || v === null) return prazanRaspored();
  const o = v as Record<string, unknown>;
  const mesta: Record<string, number> = {};
  if (typeof o['mesta'] === 'object' && o['mesta'] !== null) {
    const videni = new Set<number>();
    for (const [k, id] of Object.entries(o['mesta'] as Record<string, unknown>)) {
      if (/^\d{1,2}-\d{1,2}$/u.test(k) && typeof id === 'number' && Number.isInteger(id) && !videni.has(id)) {
        videni.add(id);
        mesta[k] = id;
      }
    }
  }
  return {
    redovi: typeof o['redovi'] === 'number' ? ogranici(o['redovi']) : POCETNI_REDOVI,
    kolone: typeof o['kolone'] === 'number' ? ogranici(o['kolone']) : POCETNE_KOLONE,
    tabla: ORIJENTACIJE.find(x => x === o['tabla']) ?? POCETNA_ORIJENTACIJA,
    mesta,
  };
}

export function skladiste(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // zabranjen localStorage: izbor važi do zatvaranja taba
  }
}

export function ucitajPrikaz(s: Storage | null = skladiste()): PrikazKonzole {
  try {
    return sirovoUPrikaz(s?.getItem(PRIKAZ_KLJUC));
  } catch {
    return 'tabela';
  }
}

export function sacuvajPrikaz(p: PrikazKonzole, s: Storage | null = skladiste()): void {
  try {
    s?.setItem(PRIKAZ_KLJUC, p);
  } catch {
    // pun ili zabranjen localStorage
  }
}

export function ucitajRaspored(testId: number, s: Storage | null = skladiste()): Raspored {
  return ucitajRasporedPoKljucu(rasporedKljuc(testId), s);
}

export function sacuvajRaspored(testId: number, r: Raspored, s: Storage | null = skladiste()): void {
  sacuvajRasporedPoKljucu(rasporedKljuc(testId), r, s);
}

/** Raspored pod bilo kojim ključem (Učionica jednog testa: `rasporedKljuc(testId)`; Učionica uživo: jedan ključ za sve testove). */
export function ucitajRasporedPoKljucu(kljuc: string, s: Storage | null = skladiste()): Raspored {
  try {
    const t = s?.getItem(kljuc);
    return t ? sirovoURaspored(JSON.parse(t)) : prazanRaspored();
  } catch {
    return prazanRaspored();
  }
}

export function sacuvajRasporedPoKljucu(kljuc: string, r: Raspored, s: Storage | null = skladiste()): void {
  try {
    s?.setItem(kljuc, JSON.stringify(r));
  } catch {
    // pun ili zabranjen localStorage
  }
}

/** Ušao, nije poništen, a indeks nije potvrđen (isto pravilo kao `cekaPotvrdu` u `online-konzola`, ovde da nema kružnog uvoza). */
export function indeksCeka(s: Pick<StudentKonzole, 'identitetPotvrdjen' | 'stanje'>): boolean {
  return s.identitetPotvrdjen === null && s.stanje !== 'NIJE_USAO' && s.stanje !== 'PONISTEN';
}

/**
 * Student je ušao u test (prijavio se i ušao u čekaonicu, radi ili je predao). Samo takvi idu u traku „Nisu raspoređeni“ i u
 * ponudu „Gde sedi?“; poništen primerak i onaj ko nije ušao se ne nude. Kad računar posle prijave odmah uđe u test, „ušao“ znači
 * „prijavio se na računaru“.
 */
export function jeUsao(s: Pick<StudentKonzole, 'stanje'>): boolean {
  return s.stanje === 'CEKA' || s.stanje === 'RADI' || s.stanje === 'PREDAO';
}

/** Ušli studenti bez mesta u vidljivoj mreži, redom spiska. */
export function usliBezMesta<T extends Pick<StudentKonzole, 'studentId' | 'stanje'>>(studenti: readonly T[], r: Raspored): T[] {
  return nerasporedjeni(studenti.filter(jeUsao), r);
}

/** Ima bar jedno mesto bez studenta sa spiska (mesto studenta kog nema na spisku je slobodno, kao u mreži). */
export function imaSlobodnihMesta(r: Raspored, studenti: readonly Pick<StudentKonzole, 'studentId'>[]): boolean {
  return celijeMreze(r, studenti).some(c => c.student === null);
}
