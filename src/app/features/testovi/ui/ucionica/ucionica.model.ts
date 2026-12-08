import { StudentKonzole } from '../../data-access/online.models';

/** Student koji je ukupno napolju bar toliko sekundi dobija narandžastu karticu (spec učionice, „izlazio“). */
export const PRAG_NAPOLJU_SEKUNDI = 10;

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
  mesta: Record<string, number>;
}

export const prazanRaspored = (): Raspored => ({ redovi: POCETNI_REDOVI, kolone: POCETNE_KOLONE, mesta: {} });

export const kljucMesta = (red: number, kolona: number): string => `${red}-${kolona}`;

export function ogranici(n: number): number {
  if (!Number.isFinite(n)) return MIN_DIMENZIJA;
  return Math.min(MAX_DIMENZIJA, Math.max(MIN_DIMENZIJA, Math.trunc(n)));
}

/**
 * Redovi odozgo nadole kako se crtaju: nastavnik gleda prema studentima, a tabla je ispod mreže, pa je red 1 (prva klupa,
 * najbliža tabli) na dnu: n, n-1, … 1.
 */
export function redoviOdozgo(redovi: number): number[] {
  return Array.from({ length: ogranici(redovi) }, (_, i) => ogranici(redovi) - i);
}

export const kolonePoRedu = (kolone: number): number[] => Array.from({ length: ogranici(kolone) }, (_, i) => i + 1);

export const nazivMesta = (red: number, kolona: number): string => `Klupa ${red} · ${kolona}`;

export function napoljuDugo(s: Pick<StudentKonzole, 'napustanjaSekundi'>): boolean {
  return s.napustanjaSekundi >= PRAG_NAPOLJU_SEKUNDI;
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

/** Studenti bez mesta u vidljivoj mreži (i oni čije je mesto ostalo van mreže posle smanjenja). */
export function nerasporedjeni(studenti: readonly StudentKonzole[], r: Raspored): StudentKonzole[] {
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
    mesta,
  };
}

function skladiste(): Storage | null {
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
  try {
    const t = s?.getItem(rasporedKljuc(testId));
    return t ? sirovoURaspored(JSON.parse(t)) : prazanRaspored();
  } catch {
    return prazanRaspored();
  }
}

export function sacuvajRaspored(testId: number, r: Raspored, s: Storage | null = skladiste()): void {
  try {
    s?.setItem(rasporedKljuc(testId), JSON.stringify(r));
  } catch {
    // pun ili zabranjen localStorage
  }
}

/** Ušao, nije poništen, a indeks nije potvrđen (isto pravilo kao `cekaPotvrdu` u `online-konzola`, ovde da nema kružnog uvoza). */
export function indeksCeka(s: Pick<StudentKonzole, 'identitetPotvrdjen' | 'stanje'>): boolean {
  return s.identitetPotvrdjen === null && s.stanje !== 'NIJE_USAO' && s.stanje !== 'PONISTEN';
}
