import type { UcionicaInfo } from '../../../../core/api/ucionice.models';
import { MestoInfo, StudentKonzole } from '../../data-access/online.models';
import { PRAG_IZLASKA_S } from '../../data-access/online.pravila';


export const MIN_DIMENZIJA = 1;
export const MAX_DIMENZIJA = 10;
export const POCETNI_REDOVI = 5;
export const POCETNE_KOLONE = 3;

export type PrikazKonzole = 'tabela' | 'ucionica';

/** Ključ u localStorage; van `gfs.prefs.v1` (`PreferencesStore`), da postavka ne ulazi u početni paket aplikacije. */
export const PRIKAZ_KLJUC = 'gfs.konzola-prikaz.v1';
/** Izabrana učionica u ovom pregledaču (id kao tekst); nema je ili je obrisana → glavna. */
export const IZBOR_KLJUC = 'gfs.ucionica.izbor.v1';
/** Strana table po učionici (`{ "<ucionicaId>": "levo" }`); samo prikaz, zato u pregledaču. */
export const TABLA_KLJUC = 'gfs.ucionica.tabla.v1';
/** Stari ključevi rasporeda iz pregledača (pre mesta na serveru); `preseliStareRasporede` ih jednom prenese i obriše. */
const STARI_UZIVO = 'gfs.ucionica-uzivo.v1';
const STARI_PREFIKS = 'gfs.ucionica.raspored.v1.';

/**
 * Prikaz mreže jedne učionice: veličina učionice sa servera, strana table iz pregledača i `mesta` („red-kolona“ od 1 → `studentId`)
 * izvedena iz mesta studenata u konzoli (`rasporedIzServera`). Ne čuva se nigde; mesto menja samo server (`PUT …/mesto`).
 */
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

/** Studenti bez mesta u ovoj mreži (bez mesta, u drugoj učionici ili van njene veličine). */
export function nerasporedjeni<T extends Pick<StudentKonzole, 'studentId'>>(studenti: readonly T[], r: Raspored): T[] {
  return studenti.filter(s => mestoStudenta(r, s.studentId) === null);
}

export function sirovoUPrikaz(v: unknown): PrikazKonzole {
  return v === 'ucionica' ? 'ucionica' : 'tabela';
}

/** Stari zapis rasporeda iz pregledača (pre mesta na serveru); čita ga samo `preseliStareRasporede`. */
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

function procitajJson(kljuc: string, s: Storage): unknown {
  const t = s.getItem(kljuc);
  return t === null ? null : JSON.parse(t);
}

export function ucitajIzbor(s: Storage | null = skladiste()): number | null {
  try {
    const t = s?.getItem(IZBOR_KLJUC) ?? null;
    return t !== null && /^\d{1,15}$/u.test(t) ? Number(t) : null;
  } catch {
    return null;
  }
}

export function sacuvajIzbor(id: number, s: Storage | null = skladiste()): void {
  try {
    s?.setItem(IZBOR_KLJUC, String(id));
  } catch {
    // pun ili zabranjen localStorage: izbor važi do zatvaranja taba
  }
}

/** Izabrana učionica; nepoznat izbor (obrisana učionica, prvi put) daje glavnu. `null` dok spisak nije učitan. */
export function izabranaUcionica(ucionice: readonly UcionicaInfo[], izbor: number | null): UcionicaInfo | null {
  return ucionice.find(u => u.id === izbor) ?? ucionice.find(u => u.glavna) ?? ucionice[0] ?? null;
}

function sveTable(s: Storage): Record<string, unknown> {
  try {
    const v = procitajJson(TABLA_KLJUC, s);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function tablaIz(v: unknown): Orijentacija | null {
  return ORIJENTACIJE.find(o => o === v) ?? null;
}

export function ucitajTablu(ucionicaId: number, s: Storage | null = skladiste()): Orijentacija {
  return (s && tablaIz(sveTable(s)[String(ucionicaId)])) ?? POCETNA_ORIJENTACIJA;
}

export function sacuvajTablu(ucionicaId: number, o: Orijentacija, s: Storage | null = skladiste()): void {
  if (!s) return;
  try {
    s.setItem(TABLA_KLJUC, JSON.stringify({ ...sveTable(s), [String(ucionicaId)]: o }));
  } catch {
    // pun ili zabranjen localStorage
  }
}

/** Učionica koliko je prikaz zna (id i veličina; `UcionicaInfo` je takva). */
export type GraniceUcionice = Pick<UcionicaInfo, 'id' | 'redovi' | 'kolone'>;

/**
 * Mesto je u učionici `u` i unutar njene veličine (redovi × kolone koje prikaz zna). Mesto van veličine ne bi trebalo da postoji (smanjenje
 * ga briše), ali ga drugi uređaj može upisati u učionicu koju je upravo povećao dok ovaj prikaz zna staru veličinu: tada se vodi kao „bez
 * mesta“ (spec 8.2), a ne pod ključem koji mreža ne crta.
 */
export function mestoUUcionici(m: Pick<MestoInfo, 'ucionicaId' | 'red' | 'kolona'> | null | undefined, u: GraniceUcionice): boolean {
  return !!m && m.ucionicaId === u.id && m.red >= 1 && m.red <= u.redovi && m.kolona >= 1 && m.kolona <= u.kolone;
}

/**
 * Mreža učionice `u` iz mesta studenata sa servera: samo mesta u toj učionici i unutar njene veličine; svi ostali (bez mesta, u drugoj
 * učionici, van veličine, starija konzola bez polja `mesto`) su za ovu mrežu „bez mesta“ (`nerasporedjeni`). Dva studenta na istom
 * mestu (server to u jednoj smeni ne dozvoljava) rešava novije `postavljeno`, pa manji `studentId`.
 */
export function rasporedIzServera(
  u: UcionicaInfo, tabla: Orijentacija, studenti: readonly { studentId: number; mesto?: MestoInfo | null }[],
): Raspored {
  const mesta: Record<string, number> = {};
  const kad = new Map<string, string>();
  for (const { studentId, mesto: m } of studenti) {
    if (!m || !mestoUUcionici(m, u)) continue;
    const k = kljucMesta(m.red, m.kolona);
    const pre = mesta[k];
    const novije = pre === undefined || m.postavljeno > kad.get(k)! || (m.postavljeno === kad.get(k) && studentId < pre);
    if (novije) {
      mesta[k] = studentId;
      kad.set(k, m.postavljeno);
    }
  }
  return { redovi: u.redovi, kolone: u.kolone, tabla, mesta };
}

/** Stari ključevi rasporeda (`gfs.ucionica-uzivo.v1` i `gfs.ucionica.raspored.v1.<testId>`), po `testId` opadajuće. */
function stariKljucevi(s: Storage): string[] {
  const kljucevi: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k !== null && (k === STARI_UZIVO || k.startsWith(STARI_PREFIKS))) kljucevi.push(k);
  }
  const broj = (k: string) => (k === STARI_UZIVO ? Number.POSITIVE_INFINITY : Number(k.slice(STARI_PREFIKS.length)) || 0);
  return kljucevi.sort((a, b) => broj(b) - broj(a));
}

function stariRaspored(kljuc: string, s: Storage): Raspored | null {
  try {
    const v = procitajJson(kljuc, s);
    return v === null ? null : sirovoURaspored(v);
  } catch {
    return null;
  }
}

/** Raspored Učionice uživo, a bez njega najveća mreža po testu (iste veličine: noviji test). */
function izvorStarog(s: Storage): Raspored | null {
  const uzivo = stariRaspored(STARI_UZIVO, s);
  if (uzivo) return uzivo;
  let najveci: Raspored | null = null;
  for (const k of stariKljucevi(s)) {
    const r = k === STARI_UZIVO ? null : stariRaspored(k, s);
    if (r && (!najveci || r.redovi * r.kolone > najveci.redovi * najveci.kolone)) najveci = r;
  }
  return najveci;
}

/**
 * Jednom posle izdanja (spec 8.8), pri prvom otvaranju prikaza učionice: strana table iz starog rasporeda prelazi u `TABLA_KLJUC` za
 * glavnu (ako tamo još nema vrednost). Vraća ponudu veličine samo kad je glavna i dalje 5 × 3, a stari raspored druge veličine; tada
 * stari ključevi ostaju dok pozivalac posle „Postavi“ ili „Ne“ ne pozove `obrisiStareRasporede`. Bez ponude ih briše odmah. Ključeve
 * `gfs.konzola-prikaz.v1`, `gfs.ucionica-uzivo.testovi.v1`, `gfs-racunar` i `gfs-mesto` ne dira.
 */
export function preseliStareRasporede(glavna: UcionicaInfo, s: Storage | null = skladiste()): { redovi: number; kolone: number } | null {
  if (!s) return null;
  try {
    if (stariKljucevi(s).length === 0) return null;
    const stari = izvorStarog(s);
    if (stari && tablaIz(sveTable(s)[String(glavna.id)]) === null) sacuvajTablu(glavna.id, stari.tabla, s);
    const posadjena = glavna.redovi === POCETNI_REDOVI && glavna.kolone === POCETNE_KOLONE;
    if (stari && posadjena && (stari.redovi !== glavna.redovi || stari.kolone !== glavna.kolone)) {
      return { redovi: stari.redovi, kolone: stari.kolone };
    }
    obrisiStareRasporede(s);
  } catch {
    // zabranjen localStorage: nema šta da se prenese
  }
  return null;
}

/** Briše stare ključeve rasporeda (8.8, korak 3); pozivalac ga zove posle „Postavi“ ili „Ne“ na ponudi veličine. */
export function obrisiStareRasporede(s: Storage | null = skladiste()): void {
  if (!s) return;
  try {
    for (const k of stariKljucevi(s)) s.removeItem(k);
  } catch {
    // zabranjen localStorage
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

/**
 * Ušli studenti „bez mesta“ za izabranu učionicu `u`, redom spiska: `mesto == null` iz konzole, ili mesto u `u` van njene veličine koju prikaz
 * zna (spec 8.2). Ko sedi u drugoj učionici nije „bez mesta“ (ispod trake ga broji „U učionici „…“: N“). Pre prvog spiska učionica (`u == null`)
 * važi samo `mesto == null`.
 */
export function usliBezMesta<T extends Pick<StudentKonzole, 'studentId' | 'stanje'> & { mesto?: MestoInfo | null }>(
  studenti: readonly T[], u: GraniceUcionice | null,
): T[] {
  return studenti.filter(s => jeUsao(s) && (s.mesto == null || (!!u && s.mesto.ucionicaId === u.id && !mestoUUcionici(s.mesto, u))));
}

/** Ima bar jedno mesto učionice `u` bez studenta (broje se različita mesta u `u` i unutar njene veličine; ostala mesta se ne broje). */
export function imaSlobodnihMesta(u: GraniceUcionice, studenti: readonly { mesto?: MestoInfo | null }[]): boolean {
  const zauzeta = new Set(studenti.filter(s => mestoUUcionici(s.mesto, u)).map(s => kljucMesta(s.mesto!.red, s.mesto!.kolona)));
  return zauzeta.size < u.redovi * u.kolone;
}
