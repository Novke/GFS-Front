import type { UcionicaCmd } from '../src/app/core/api/ucionice.models';
import type {
  GrupaTesta, IdentitetCmd, IspravkaCmd, IzvorStavke, MestoCmd, NacinPredaje, NoviOnlineTestCmd, PodesavanjaTesta, PodesavanjaTestaCmd,
  PostavioMesto, PrikazPoena, RacunarCmd, Rezim, SablonCmd, StanjeOnline, StanjePrimerka, StudentKonzole, UredjajPrimerka,
} from '../src/app/features/testovi/data-access/online.models';
import type { CuvanjeCmd, DogadjajCmd, FazaTesta, UlazCmd } from '../src/app/features/nalog/data-access/testovi-studenta.models';

import type { Podaci } from './mock-api';

/*
 * Mok online testova (plan online testova, faze 1 i 2, odeljci 4 i 5): šabloni, pravljenje, priprema, tok, konzola, rezultati,
 * ispravke i objava (nastavnik, `api/sabloni-testa*`, `api/test/online*`, `api/test/:id/online/*`, `api/test/:id/objava`), i
 * strana studenta (`api/public/nalog/testovi*`, `api/public/nalog/predmeti/:id/testovi`, prijava računara
 * `api/public/nalog/racunar/*`). Pravila kao na serveru, koliko e2e proverava:
 * - student vidi test tek od ULAZ, zadatke tek posle „Pokreni“ i ulaska; nikad ključ ni rešenje pre objave sa `tacni`;
 * - čuvanje sa `rev`: drugačiji `rev` je 409 `Zastarela izmena.`, posle predaje 409 `Test je predat.`;
 * - `drugiUredjaj` (postavlja test): ulaz bez `preuzmi` je 409 `Test je otvoren na drugom uređaju.`;
 * - uređaji kao na serveru (9.12.2026): svaka prijava (kod, odobren zahtev računara, {@link MockOnlineTestovi.novUredjaj}) je nov
 *   uređaj; primerak u čekaonici ili radu pripada uređaju koji je ušao, pa stanje, čuvanje i predaja sa drugog uređaja daju 409, a
 *   ulaz sa `preuzmi` ga prebacuje (promena uređaja u konzoli);
 * - `sledeci`: prvo započet, pa otvoren ulaz, pa najmanji id (`sledeciPoId`: kao server pre 9.12., samo najmanji id);
 * - zahtev računara: odobren zahtev na sledećem čitanju prijavljuje studenta sa načinom RACUNAR i troši se;
 * - dorada 4.12. (spec 24): „samo računar“ (403 iz sesije koja nije RACUNAR), potvrda indeksa (bez nje nema rezultata), rezultat
 *   odmah ili tek na objavi, ✓ / ✗ posle zatvaranja smene, `sledeci` (drugi test istog dana), nastavnik prijavljuje računar.
 *   `napravi()` podrazumevano daje test bez novih pravila (kao pre dorade), da stari scenariji ostanu isti.
 * - učionice i mesta (paket A, spec `2026-12-09-ucionica-racunari-design.md` u `Novke/GFS-deploy`, 5.1, 5.3, 5.6, 7.1-7.3): učionice
 *   (`ucionice`, glavna 5 × 3), računari koji su naučili mesto (`racunari`; mok ne uči, test ih dodaje sam), mesto po (smena, primerak)
 *   sa zamenom, izbacivanjem i prenosom na testove istog dana, `…/detalji` i polja konzole `mesto`, `nacinPredaje`, `napoljuOdMs`.
 *   Stanje je jedno po moku, pa dve stranice nad istim mokom (`mock.instaliraj(druga)`) vide iste učionice i mesta.
 * Rute registruje `mock-api.ts` (`online.nastavnickeRute`, `online.studentskeRute`).
 */

interface Odgovor { status?: number; telo?: unknown }
type Rukovalac = (z: { telo: unknown; query: URLSearchParams }, p: Record<string, string>) => Odgovor;
type Ruta = (sablon: string, h: Rukovalac) => void;

/** Ono što mok online testova čita iz ostatka moka. */
export interface OkruzenjeOnline {
  studentPrijavljen(): boolean;
  /** Prijava studenta iz fiksture (`nalogStudenta`) sa načinom uređaja (zahtev računara). */
  prijaviStudenta(nacin: 'KOD' | 'RACUNAR'): void;
  nacinStudenta(): 'KOD' | 'LTI' | 'RACUNAR';
  /** Id prijavljenog studenta u `studenti` (Ana, GD1). */
  idStudenta(): number;
  student(id: number): { id: number; ime: string; prezime: string; indeks: string; godina: number | null; grupaId: number | null } | null;
  studentiGrupe(grupaId: number): number[];
  predmet(id: number): string;
  grupa(id: number): string;
  tipTesta(id: number): string;
  /** Red u `podaci.testovi` (lista i detalj testa), da online test ima isti id i u spisku. */
  dodajTest(t: { id: number; datum: string; tipTestaId: number; predmetId: number; grupaId: number; studentIds: number[] }): void;
  azurirajTest(id: number, izmena: { stanjeOnline?: StanjeOnline; objavljeno?: string | null; objavaTacni?: boolean; pregledan?: boolean }): void;
}

/*
 * Podaci ostatka moka koje traže {@link MockOnlineTestovi.cetiriTesta} i {@link MockOnlineTestovi.najgoraKartica}. Scenario ih upisuje
 * sam u `mock.podaci` ovim pomoćnicima i predaje id-jeve: `mock-api.ts` (i `OkruzenjeOnline` koje on puni) menja samo paket B (spec A,
 * 15.), pa paket A tamo ne dodaje ništa.
 */

/** Tipovi testa „1. kolokvijum – teorija“ i „1. kolokvijum – zadaci“ (oznake Učionice uživo). */
export interface TipoviKolokvijuma { tipTeorija: number; tipZadaci: number }
/** Tri studenta najgore kartice (spec 8.4). */
export interface StudentiNajgoreKartice { aleksandra: number; anaKis: number; boraBabic: number }

/** Id tipa testa predmeta 1 sa tim nazivom; pravi ga u `tipoviTesta` ako ga nema. */
function tipTestaPoNazivu(podaci: Pick<Podaci, 'tipoviTesta'>, naziv: string): number {
  const postojeci = podaci.tipoviTesta.find(x => x.naziv === naziv);
  if (postojeci) return postojeci.id;
  const id = Math.max(0, ...podaci.tipoviTesta.map(x => x.id)) + 1;
  podaci.tipoviTesta.push({ id, naziv, predmetId: 1, aktivan: true });
  return id;
}

/** Nov student grupe 1 u `studenti`; vraća id. */
function dodajStudenta(podaci: Pick<Podaci, 'studenti'>, s: { ime: string; prezime: string; indeks: string }): number {
  const id = Math.max(0, ...podaci.studenti.map(x => x.id)) + 1;
  podaci.studenti.push({
    id, ime: s.ime, prezime: s.prezime, indeks: s.indeks, godina: null, email: null, brojTelefona: null, grupaId: 1, datumRodjenja: null, opstina: null,
  });
  return id;
}

/** Tipovi testa za {@link MockOnlineTestovi.cetiriTesta} u `mock.podaci` (postojeći istog naziva se koristi). */
export function tipoviKolokvijuma(podaci: Pick<Podaci, 'tipoviTesta'>): TipoviKolokvijuma {
  return { tipTeorija: tipTestaPoNazivu(podaci, '1. kolokvijum – teorija'), tipZadaci: tipTestaPoNazivu(podaci, '1. kolokvijum – zadaci') };
}

/** Studenti najgore kartice u `mock.podaci` (grupa 1): Radovanović-Stojković Aleksandra (GD123), Kiš Ana (GD124), Babić Bora (GD125). */
export function studentiNajgoreKartice(podaci: Pick<Podaci, 'studenti'>): StudentiNajgoreKartice {
  return {
    aleksandra: dodajStudenta(podaci, { ime: 'Aleksandra', prezime: 'Radovanović-Stojković', indeks: 'GD123' }),
    anaKis: dodajStudenta(podaci, { ime: 'Ana', prezime: 'Kiš', indeks: 'GD124' }),
    boraBabic: dodajStudenta(podaci, { ime: 'Bora', prezime: 'Babić', indeks: 'GD125' }),
  };
}

/** Učionica moka (`GET ucionice`): glavna je ona sa najmanjim `id`. */
export interface UcionicaM { id: number; naziv: string; redovi: number; kolone: number }
/** Računar koji je naučio mesto (`GET ucionice/{id}/racunari`); mok ne uči, scenario ga dodaje u `racunari`. */
export interface RacunarM {
  id: number; ucionicaId: number; red: number; kolona: number; opis: string | null; naucio: string; poslednjiPut: string;
}
/** Mesto primerka u smeni (u moku test ima jednu smenu, pa je to mesto primerka). */
export interface MestoM { ucionicaId: number; red: number; kolona: number; postavio: PostavioMesto; postavljeno: string }

interface StavkaM {
  naziv: string; poeni: number; broj: number; nivoi: number[]; istiTip: boolean; rucno: boolean; izvori: number[];
}
interface SablonM {
  id: number; predmetId: number; tipTestaId: number | null; naziv: string; opis: string | null; trajanjeMin: number; rezim: Rezim;
  brojGrupa: number; pragProlaza: number | null; arhiviran: boolean; izmenjeno: string; stavke: StavkaM[];
  potvrdaIdentiteta: boolean; prikazPoena: PrikazPoena; prikazNetacnih: boolean;
}
interface PrimerakM {
  primerakId: number; studentId: number; grupaTesta: GrupaTesta | null; stanje: StanjePrimerka;
  uneto: Record<number, Record<string, unknown>>; rev: Record<number, number>; sacuvano: Record<number, string>;
  rucni: Record<number, number | null>; predato: string | null; prepisivao: boolean; produzenjeMin: number; usao: string | null;
  identitetPotvrdjen: string | null;
  /** uređaj koji drži primerak u čekaonici ili radu (`null` dok student nije ušao) */
  aktivniUredjaj: number | null;
  promenaUredjaja: number;
  dogadjaji: { vreme: string; vrsta: string; detalj: string | null }[];
  /** mesto u učionici (`null` = nema) */
  mesto: MestoM | null;
  /** kako je predat; `null` dok nije predat i posle „Vrati u rad“ */
  nacinPredaje: NacinPredaje | null;
  /** aktivni uređaj za `…/detalji` (`null` = nema) */
  uredjaj: UredjajPrimerka | null;
  /** brojevi konzole koje scenario zadaje mimo zadataka moka (najgora kartica: 7/13 polja, 18,5 poena) */
  prikaz: Partial<Pick<StudentKonzole, 'popunjeno' | 'ukupnoPolja' | 'poeni'>>;
}
interface TestM {
  testId: number; predmetId: number; grupaId: number; tipTestaId: number; datum: string; stanje: StanjeOnline; rezim: Rezim;
  brojGrupa: number; trajanjeMin: number; sablonId: number | null; ulazniKod: string | null; ulazOtvoren: string | null;
  pokrenuta: string | null; rokMs: number | null; zatvorena: string | null; objavljeno: string | null; objavaTacni: boolean;
  pregledan: boolean; primerci: PrimerakM[]; podesavanja: PodesavanjaTesta;
  ispravke: { id: number; varijantaId: number; polje: string; vrsta: string; vrednost: string | null; kreirano: string }[];
  /** maksimum poena u konzoli (najgora kartica: 20); bez njega zbir zadataka moka */
  maxPoena: number | null;
}

/** Test Učionice uživo iz {@link MockOnlineTestovi.cetiriTesta}. */
export interface CetiriTesta { teorija1010: number; zadaci1010: number; teorija1140: number; zadaci1140: number }
/** {@link MockOnlineTestovi.najgoraKartica}: testovi, studenti i mesto. */
export interface NajgoraKartica extends CetiriTesta { aleksandra: number; anaKis: number; boraBabic: number; red: number; kolona: number }

/** Dva zadatka svakog primerka (isti za sve grupe testa; mok ne izvlači). */
const ZADACI = [
  {
    rb: 1, naziv: 'Binarni u dekadni', maxPoena: 3, varijantaId: 801, tipId: 2, tip: '2 → 10', nivo: 2, svgId: 'svg-ot-1', resenjeSvgId: 'svg-ot-r1',
    polje: { kljuc: 'a', oznaka: 'a', tip: 'BROJ' as const, opcije: null }, tacno: { broj: 13, prihvatljivi: null, tacna: null, tacne: null },
  },
  {
    rb: 2, naziv: 'Tačna tvrdnja', maxPoena: 2, varijantaId: 802, tipId: 3, tip: '16 → 2', nivo: 1, svgId: 'svg-ot-2', resenjeSvgId: null,
    polje: { kljuc: 'a', oznaka: 'a', tip: 'JEDAN_TACAN' as const, opcije: [{ id: 1, tekst: 'Prva' }, { id: 2, tekst: 'Druga' }] },
    tacno: { broj: null, prihvatljivi: null, tacna: 2, tacne: null },
  },
];
const MAX_POENA = ZADACI.reduce((z, x) => z + x.maxPoena, 0);
const GRUPE: GrupaTesta[] = ['A', 'B', 'C', 'D'];

/** Glavna učionica posle migracije (spec 4: `Glavna učionica`, 5 × 3). */
const GLAVNA: UcionicaM = { id: 1, naziv: 'Glavna učionica', redovi: 5, kolone: 3 };
const NAJVISE_UCIONICA = 20;
/** Znaci prisustva za `napoljuOdMs` (kao `OnlineTestService.napoljuOdMs`). */
const ZNACI_PRISUSTVA = new Set(['NAPUSTIO', 'VRATIO', 'USAO', 'PREUZEO']);
/** „Smena u toku“ za proveru učionice (spec 5.6): ulaz otvoren u poslednjih 12 sati, smena nije zatvorena. */
const DVANAEST_SATI_MS = 12 * 3_600_000;

const ok = (telo: unknown): Odgovor => ({ telo });
const greska = (status: number, reason: string): Odgovor => ({ status, telo: { reason, time: new Date().toISOString() } });
const NEMA = () => greska(404, 'Nije pronađeno.');
const SAMO_RACUNAR = 'Test se radi na računaru u učionici.';
/** Test kakav je bio pre dorade 4.12. (stari e2e scenariji). */
export const KLASICNA_PODESAVANJA: PodesavanjaTesta = { samoRacunar: false, potvrdaIdentiteta: false, prikazPoena: 'NA_OBJAVI', prikazNetacnih: true };
/** Podrazumevano novog testa posle dorade 4.12. */
export const NOVA_PODESAVANJA: PodesavanjaTesta = { samoRacunar: true, potvrdaIdentiteta: true, prikazPoena: 'ODMAH', prikazNetacnih: true };
const dva = (n: number) => String(n).padStart(2, '0');
const lokalno = (d = new Date()) =>
  `${d.getFullYear()}-${dva(d.getMonth() + 1)}-${dva(d.getDate())}T${dva(d.getHours())}:${dva(d.getMinutes())}:${dva(d.getSeconds())}`;
const danas = () => lokalno().slice(0, 10);
/** `LocalDateTime` sa milisekundama, kao `postavljeno` mesta na serveru. */
const lokalnoMs = (d = new Date()) => `${lokalno(d)}.${String(d.getMilliseconds()).padStart(3, '0')}`;
/** Naziv učionice za proveru jedinstvenosti (kolacija `utf8mb4_0900_ai_ci`: bez velikih slova i dijakritika). */
const kljucNaziva = (n: string) => n.trim().toLocaleLowerCase('sr').normalize('NFD').replace(/\p{M}/gu, '');
const celo = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const istoMesto = (a: { ucionicaId: number; red: number; kolona: number }, b: { ucionicaId: number; red: number; kolona: number }) =>
  a.ucionicaId === b.ucionicaId && a.red === b.red && a.kolona === b.kolona;
/** Trajanje u detalju `VRATIO`: ms (kao server), a stari zapis „N s“ moka kao sekunde. */
function msIzlaska(detalj: string | null): number {
  if (detalj === null) return 0;
  if (/^\d{1,15}$/u.test(detalj)) return Number(detalj);
  const s = /^(\d+) s$/u.exec(detalj);
  return s ? Number(s[1]) * 1000 : 0;
}
const zadatakId = (p: PrimerakM, rb: number) => p.primerakId * 10 + rb;

/** Polje kakvo vidi student (bez ključa), sa delom poena. */
function poljeTesta(z: (typeof ZADACI)[number]) {
  return {
    ...z.polje, odstupanje: null, odstupanjeTip: null, jedinica: null, zanemariVelicinu: null, zanemariRazmake: null,
    poeniPolja: z.maxPoena,
  };
}

function tacnoUneto(z: (typeof ZADACI)[number], v: unknown): boolean {
  if (v === undefined || v === null || v === '') return false;
  return z.polje.tip === 'BROJ' ? Number(String(v).replace(',', '.')) === z.tacno.broj : Number(v) === z.tacno.tacna;
}

export class MockOnlineTestovi {
  /** Ulazni kod koji mok daje kad nastavnik uključi „Ulazni kod“. */
  static readonly KOD_ULAZA = '4821';
  /** Token iz QR-a strane `/r` (32 znaka) i četvorocifren broj ispod. */
  static readonly TOKEN_RACUNARA = 'RacunarToken0123456789abcdefghij';
  static readonly BROJ_RACUNARA = '4417';

  readonly sabloni: SablonM[] = [{
    id: 1, predmetId: 1, tipTestaId: 1, naziv: 'Kolokvijum 1 – online', opis: null, trajanjeMin: 45, rezim: 'GRUPE', brojGrupa: 2,
    pragProlaza: null, arhiviran: false, izmenjeno: '2026-11-20T10:00:00',
    stavke: [{ naziv: 'Konverzije', poeni: 3, broj: 1, nivoi: [], istiTip: false, rucno: false, izvori: [2] },
      { naziv: 'Tvrdnje', poeni: 2, broj: 1, nivoi: [1, 2], istiTip: false, rucno: false, izvori: [3] }],
    potvrdaIdentiteta: true, prikazPoena: 'ODMAH', prikazNetacnih: true,
  }];
  readonly testovi = new Map<number, TestM>();
  /** Test zadat drugom uređaju (ulaz bez `preuzmi` je 409). */
  drugiUredjaj = false;
  /** Uređaj trenutne prijave studenta; svaka nova prijava je nov uređaj (kao `studentski_uredjaji` na serveru). */
  private uredjaj = 1;
  /** `sledeci` kao server pre 9.12.2026: najmanji id i kad mu ulaz nije otvoren. */
  sledeciPoId = false;
  /** Zahtev strane `/r`: `null` dok računar ne zatraži. */
  zahtev: { stanje: 'CEKA' | 'ODOBREN' | 'ISTEKAO'; broj: string } | null = null;
  /** „Prijavi računar umesto studenta“ redom (telo zahteva). */
  readonly racunarOdNastavnika: RacunarCmd[] = [];
  /** Meki znaci studenta (`dogadjaj`), redom. */
  readonly dogadjaji: { vrsta: string; trajanjeMs: number | null }[] = [];
  /** Učionice (`GET ucionice`, po `id`); scenario menja veličinu ili dodaje učionicu pre `goto`. */
  readonly ucionice: UcionicaM[] = [{ ...GLAVNA }];
  /** Računari koji su naučili mesto (spec 5.4); mok ih ne uči sam. */
  readonly racunari: RacunarM[] = [];
  /** Koliko sledećih `PUT`/`DELETE …/mesto` odgovara 409 `Mesto se upravo menja; pokušaj ponovo.` (zaključavanje, spec 5.1 korak 3). */
  sukobMesta = 0;
  /**
   * Sledeći `PUT …/mesto` sa `potvrdi: true` upisuje mesto, a potvrdu ne radi: odgovor nosi `potvrda.greska` sa ovom porukom
   * (spec 5.1 korak 10, „Mesto je sačuvano; indeks nije potvrđen: …“). Troši se jednim takvim zahtevom.
   */
  greskaPotvrdeMesta: string | null = null;
  private sledeciId = 900;

  constructor(private readonly o: OkruzenjeOnline) {}

  /** Online test za grupu 1 (predmet 1, tip 1) u datom stanju; prijavljeni student (Ana) je među studentima. */
  napravi(stanje: StanjeOnline = 'PRIPREMA', izmena: Partial<Pick<TestM, 'ulazniKod' | 'objavljeno' | 'objavaTacni' | 'tipTestaId'>> = {},
    podesavanja: PodesavanjaTesta = KLASICNA_PODESAVANJA): number {
    const t = this.novTest({ sablonId: 1, grupaId: 1, tipTestaId: izmena.tipTestaId ?? 1, datum: danas(), trajanjeMin: 45, rezim: 'GRUPE', brojGrupa: 2,
      studentIds: this.o.studentiGrupe(1).slice(0, 4), ...podesavanja }, 1);
    Object.assign(t, izmena);
    if (stanje !== 'PRIPREMA') this.otvori(t, t.ulazniKod !== null);
    if (stanje === 'U_TOKU' || stanje === 'ZAVRSEN') this.pokreni(t);
    if (stanje === 'ZAVRSEN') this.zavrsi(t);
    this.o.azurirajTest(t.testId, { stanjeOnline: t.stanje, objavljeno: t.objavljeno, objavaTacni: t.objavaTacni });
    return t.testId;
  }

  /** Primerak prijavljenog studenta (stanje, uneto) za proveru u testu. */
  primerakStudenta(testId: number): PrimerakM | null {
    return this.testovi.get(testId)?.primerci.find(p => p.studentId === this.o.idStudenta()) ?? null;
  }

  /** Nastavnik je pritisnuo „Pokreni“ (test iz čekaonice). */
  pokreniTest(testId: number): void {
    const t = this.testovi.get(testId)!;
    this.pokreni(t);
    this.o.azurirajTest(t.testId, { stanjeOnline: t.stanje });
  }

  /** Izmena sa druge kartice istog uređaja: server već ima `rev` i vrednost za zadatak `rb` prijavljenog studenta. */
  izmenaSaStrane(testId: number, rb: number, rev: number, uneto: Record<string, unknown>): number {
    const p = this.primerakStudenta(testId)!;
    const id = zadatakId(p, rb);
    p.rev[id] = rev;
    p.uneto[id] = uneto;
    p.sacuvano[id] = lokalno();
    return id;
  }

  /** Server je posle zastoja (spot prekid) pomerio rok smene za `ms` (nadoknada zastoja). */
  pomeriRok(testId: number, ms: number): void {
    const t = this.testovi.get(testId)!;
    t.rokMs = (t.rokMs ?? Date.now()) + ms;
  }

  /** Unos prijavljenog studenta po rednom broju zadatka (provera u testu). */
  unetoStudenta(testId: number, rb: number): Record<string, unknown> | null {
    const p = this.primerakStudenta(testId);
    return p ? (p.uneto[zadatakId(p, rb)] ?? null) : null;
  }

  /** Student je već predao (rezultat): `uneto` po rednom broju zadatka. */
  predaoStudent(testId: number, uneto: Record<number, unknown>): void {
    const p = this.primerakStudenta(testId)!;
    p.stanje = 'PREDAO';
    p.predato = lokalno();
    p.nacinPredaje = 'STUDENT';
    for (const [rb, v] of Object.entries(uneto)) p.uneto[zadatakId(p, Number(rb))] = { a: v };
  }

  /** Prijavljeni student je ušao u test i radi (ili čeka „Pokreni“ dok test nije u toku). */
  usaoStudent(testId: number): void {
    const t = this.testovi.get(testId)!;
    const p = this.primerakStudenta(testId)!;
    p.stanje = t.stanje === 'U_TOKU' ? 'RADI' : 'CEKA';
    p.usao = lokalno();
  }

  /** Nastavnik je pritisnuo „Završi smenu“. */
  zavrsiTest(testId: number): void {
    const t = this.testovi.get(testId)!;
    this.zavrsi(t);
    this.o.azurirajTest(t.testId, { stanjeOnline: t.stanje });
  }

  /** Nastavnik je pritisnuo „Otvori ulaz“ (drugi test istog termina). */
  otvoriUlaz(testId: number): void {
    const t = this.testovi.get(testId)!;
    this.otvori(t, false);
    this.o.azurirajTest(t.testId, { stanjeOnline: t.stanje });
  }

  /** Nastavnik je potvrdio indeks prijavljenog studenta (kao dugme „Potvrdi“ u konzoli). */
  potvrdiIdentitet(testId: number): void {
    this.primerakStudenta(testId)!.identitetPotvrdjen = lokalno();
  }

  /**
   * Student (podrazumevano prijavljeni) je izašao sa testa i vratio se posle `sekundi`: NAPUSTIO pre `sekundi` i VRATIO sada sa
   * trajanjem u ms, kao sa strane testa.
   */
  izasaoStudent(testId: number, sekundi: number, studentId = this.o.idStudenta()): void {
    const p = this.primerakZa(testId, studentId);
    const sada = Date.now();
    p.dogadjaji.push({ vreme: lokalno(new Date(sada - sekundi * 1000)), vrsta: 'NAPUSTIO', detalj: null },
      { vreme: lokalno(new Date(sada)), vrsta: 'VRATIO', detalj: String(sekundi * 1000) });
  }

  /** Student je SADA van testa (poslednji znak prisustva je NAPUSTIO pre `sekundi`): konzola nosi `napoljuOdMs` dok radi. */
  napoljeStudent(testId: number, sekundi: number, studentId = this.o.idStudenta()): void {
    this.primerakZa(testId, studentId).dogadjaji.push({ vreme: lokalno(new Date(Date.now() - sekundi * 1000)), vrsta: 'NAPUSTIO', detalj: null });
  }

  /** Student (ne nužno prijavljeni) je ušao u test: čekaonica ili rad. */
  usaoNaTest(testId: number, studentId: number): void {
    const t = this.testovi.get(testId)!;
    const p = this.primerakZa(testId, studentId);
    p.stanje = t.stanje === 'U_TOKU' ? 'RADI' : 'CEKA';
    p.usao = lokalno();
  }

  /** Mesto studenta na testu (kao da ga je postavio nastavnik ili računar), bez prenosa na druge testove. */
  postaviMesto(testId: number, studentId: number, red: number, kolona: number,
    opcije: { ucionicaId?: number; postavio?: PostavioMesto; postavljeno?: string } = {}): void {
    this.primerakZa(testId, studentId).mesto = {
      ucionicaId: opcije.ucionicaId ?? this.glavna().id, red, kolona, postavio: opcije.postavio ?? 'NASTAVNIK', postavljeno: opcije.postavljeno ?? lokalnoMs(),
    };
  }

  /** Mesto studenta na testu (`null` = nema). */
  mestoStudenta(testId: number, studentId = this.o.idStudenta()): MestoM | null {
    return this.primerakZa(testId, studentId).mesto;
  }

  /**
   * Četiri online testa istog dana iste grupe (spec 5.3 i 8.): „1. kolokvijum – teorija“ i „1. kolokvijum – zadaci“ u terminu 10:10 i
   * u terminu 11:40 (`pokrenuta` danas u to vreme, rok od sada), sa novim pravilima (potvrda indeksa). Termin 10:10 dobija `termin1010`,
   * 11:40 `termin1140` (podrazumevano prva dva i druga dva studenta grupe 1), pa student jednog termina nema primerak na drugom. Sva
   * četiri su u toku; scenario dalje menja stanja (`usaoNaTest`, `zavrsiTest`). Tipove daje {@link tipoviKolokvijuma}`(mock.podaci)`.
   */
  cetiriTesta(opcije: TipoviKolokvijuma & { termin1010?: number[]; termin1140?: number[] }): CetiriTesta {
    const grupa = this.o.studentiGrupe(1);
    const termin1010 = opcije.termin1010 ?? grupa.slice(0, 2);
    const termin1140 = opcije.termin1140 ?? grupa.slice(2, 4);
    const teorija = opcije.tipTeorija;
    const zadaci = opcije.tipZadaci;
    const jedan = (tipTestaId: number, studentIds: number[], vreme: string) => {
      const t = this.novTest({ sablonId: 1, grupaId: 1, tipTestaId, datum: danas(), trajanjeMin: 45, rezim: 'GRUPE', brojGrupa: 2, studentIds,
        ...NOVA_PODESAVANJA }, 1);
      this.otvori(t, false);
      this.pokreni(t);
      const [h, m] = vreme.split(':').map(Number);
      t.ulazOtvoren = `${t.datum}T${dva(m < 5 ? h - 1 : h)}:${dva((m + 55) % 60)}:00`;
      t.pokrenuta = `${t.datum}T${vreme}:00`;
      this.o.azurirajTest(t.testId, { stanjeOnline: t.stanje });
      return t.testId;
    };
    return {
      teorija1010: jedan(teorija, termin1010, '10:10'), zadaci1010: jedan(zadaci, termin1010, '10:10'),
      teorija1140: jedan(teorija, termin1140, '11:40'), zadaci1140: jedan(zadaci, termin1140, '11:40'),
    };
  }

  /**
   * Najgora kartica (spec 8.4, kao `najgoraKartica` u `ucionica-uzivo.testing.ts`): „Radovanović-Stojković Aleksandra“ (GD123) na
   * {@link cetiriTesta} (svima, na prvih `n` ima primerak), na mestu `red · kolona` glavne učionice (podrazumevano poslednje mesto),
   * indeks čeka potvrdu: „Teorija 10:10“ radi i SADA je van testa (42 s), „Teorija 11:40“ predao (18,5/20), „Zadaci 10:10“ isteklo i
   * „Zadaci 11:40“ zatvoren (12/20, smene zatvorene u 11:45 i 11:50, bez mesta), svaki 7/13 polja, 12 izlazaka (125 s) i „prepisivao“.
   * Na istom mestu su Ana Kiš (Zadaci 10:10) i Bora Babić (Zadaci 11:40), predali i potvrđeni: kartica nosi „+2“. Događaji svakog
   * primerka (`…/detalji`) imaju sve krajeve izlaska: vratio se, prešao na drugi uređaj, „kraj nije zabeležen“, test završen, a na
   * „Teorija 10:10“ poslednji izlazak traje sada. Tipove i studente daju {@link tipoviKolokvijuma} i {@link studentiNajgoreKartice}
   * (`mock.podaci`).
   */
  najgoraKartica(opcije: TipoviKolokvijuma & StudentiNajgoreKartice & { n?: 1 | 2 | 3 | 4; red?: number; kolona?: number }): NajgoraKartica {
    const n = opcije.n ?? 4;
    const g = this.glavna();
    const red = opcije.red ?? g.redovi;
    const kolona = opcije.kolona ?? g.kolone;
    const { aleksandra, anaKis, boraBabic } = opcije;
    const prvih = (i: number) => (i < n ? [aleksandra] : []);
    const c = this.cetiriTesta({ tipTeorija: opcije.tipTeorija, tipZadaci: opcije.tipZadaci, termin1010: [], termin1140: [] });
    const redom = [c.teorija1010, c.teorija1140, c.zadaci1010, c.zadaci1140];
    redom.forEach((id, i) => {
      const t = this.testovi.get(id)!;
      for (const s of prvih(i)) t.primerci.push(this.primerak(s, 'A'));
      if (id === c.zadaci1010) t.primerci.push(this.primerak(anaKis, 'B'));
      if (id === c.zadaci1140) t.primerci.push(this.primerak(boraBabic, 'B'));
      t.maxPoena = 20;
      this.o.azurirajTest(id, { stanjeOnline: t.stanje });
    });
    const dan = `${danas()}T`;
    const zatvori = (id: number, vreme: string) => {
      const t = this.testovi.get(id)!;
      t.stanje = 'ZAVRSEN';
      t.zatvorena = `${dan}${vreme}:00`;
      this.o.azurirajTest(id, { stanjeOnline: t.stanje });
    };
    zatvori(c.zadaci1010, '11:45');
    zatvori(c.zadaci1140, '11:50');
    const sada = Date.now();
    redom.forEach((id, i) => {
      if (i >= n) return;
      const p = this.primerakZa(id, aleksandra);
      p.stanje = i === 0 ? 'RADI' : 'PREDAO';
      p.usao = `${dan}${i % 2 === 0 ? '10:12' : '11:41'}:00`;
      p.prepisivao = true;
      p.prikaz = { popunjeno: 7, ukupnoPolja: 13, poeni: i === 0 ? null : i === 1 ? 18.5 : 12 };
      p.uredjaj = { nacin: 'RACUNAR', opis: 'Chrome na Windowsu', racunar: { ucionicaId: g.id, ucionica: g.naziv, red, kolona }, kratka: false };
      if (i === 0) {
        p.produzenjeMin = 0;
        this.testovi.get(id)!.rokMs = sada + (23 * 60 + 10) * 1000;
      } else {
        p.predato = `${dan}${['', '11:42', '11:45', '11:50'][i]}:00`;
        p.nacinPredaje = (['STUDENT', 'STUDENT', 'ISTEK', 'NASTAVNIK'] as const)[i];
      }
      if (i < 2) p.mesto = { ucionicaId: g.id, red, kolona, postavio: 'NASTAVNIK', postavljeno: `${dan}10:12:00` };
      p.dogadjaji = this.izlasciNajgore(sada, i === 0 ? 'sada' : p.nacinPredaje!);
    });
    const predaoIPotvrdjen = (id: number, s: number, predato: string, potvrdjen: string, postavljeno: string, poeni: number) => {
      const p = this.primerakZa(id, s);
      Object.assign(p, {
        stanje: 'PREDAO', usao: `${dan}${postavljeno}:00`, predato: `${dan}${predato}:00`, nacinPredaje: 'STUDENT', identitetPotvrdjen: `${dan}${potvrdjen}:00`,
        prikaz: { poeni },
        mesto: { ucionicaId: g.id, red, kolona, postavio: 'NASTAVNIK', postavljeno: `${dan}${postavljeno}:00` },
      });
    };
    predaoIPotvrdjen(c.zadaci1010, anaKis, '11:20', '10:14', '10:05', 15);
    predaoIPotvrdjen(c.zadaci1140, boraBabic, '11:48', '11:43', '11:41', 9);
    return { ...c, aleksandra, anaKis, boraBabic, red, kolona };
  }

  /**
   * 12 izlazaka sa svim krajevima (spec 8.5): vratio se 9 puta (125 s ukupno u `VRATIO`), prešao na drugi uređaj (`PREUZEO`), „kraj
   * nije zabeležen“ (NAPUSTIO pa opet NAPUSTIO) i poslednji: traje SADA (od pre 42 s) ili ga završava predaja (`PREDAO`, `ISTEK`; za
   * nastavnika `PREDAO` sa detaljem „nastavnik“, kao `OnlineTestService.predaj`).
   */
  private izlasciNajgore(sadaMs: number, kraj: 'sada' | NacinPredaje): PrimerakM['dogadjaji'] {
    const d: PrimerakM['dogadjaji'] = [];
    const u = (minutaPre: number, sekundi = 0) => lokalno(new Date(sadaMs - minutaPre * 60_000 + sekundi * 1000));
    // 9 povrataka: 8 × 13 s + 21 s = 125 s
    for (let i = 0; i < 9; i++) {
      const s = i === 8 ? 21 : 13;
      d.push({ vreme: u(50 - i * 3), vrsta: 'NAPUSTIO', detalj: null }, { vreme: u(50 - i * 3, s), vrsta: 'VRATIO', detalj: String(s * 1000) });
    }
    d.push({ vreme: u(18), vrsta: 'NAPUSTIO', detalj: null }, { vreme: u(17), vrsta: 'PREUZEO', detalj: null });
    d.push({ vreme: u(12), vrsta: 'NAPUSTIO', detalj: null });
    if (kraj === 'sada') {
      d.push({ vreme: lokalno(new Date(sadaMs - 42_000)), vrsta: 'NAPUSTIO', detalj: null });
    } else {
      d.push({ vreme: u(8), vrsta: 'NAPUSTIO', detalj: null },
        { vreme: u(5), vrsta: kraj === 'ISTEK' ? 'ISTEK' : 'PREDAO', detalj: kraj === 'NASTAVNIK' ? 'nastavnik' : null });
    }
    return d;
  }

  /** Nova prijava studenta (drugi računar, odjava pa prijava): nov uređaj. */
  novUredjaj(): void {
    this.uredjaj += 1;
  }

  /** Student je ušao u test sa drugog uređaja (drugi računar ili prijava pre odjave): čekaonica ili rad, tuđ uređaj. */
  usaoNaDrugomUredjaju(testId: number): void {
    const t = this.testovi.get(testId)!;
    const p = this.primerakStudenta(testId)!;
    p.stanje = t.stanje === 'U_TOKU' ? 'RADI' : 'CEKA';
    p.usao = lokalno();
    p.aktivniUredjaj = -this.uredjaj;
  }

  /** Telefon je odobrio zahtev (prijava računara bez drugog pregledača u testu). */
  odobriZahtev(): void {
    if (this.zahtev) this.zahtev.stanje = 'ODOBREN';
  }

  // ------------------------------------------------------------------------------------------- stanje

  private novTest(cmd: NoviOnlineTestCmd, predmetId: number): TestM {
    const testId = this.sledeciId++;
    const grupe = cmd.rezim === 'GRUPE' ? GRUPE.slice(0, cmd.brojGrupa) : [null];
    const t: TestM = {
      testId, predmetId, grupaId: cmd.grupaId, tipTestaId: cmd.tipTestaId, datum: cmd.datum, stanje: 'PRIPREMA', rezim: cmd.rezim,
      brojGrupa: cmd.rezim === 'GRUPE' ? cmd.brojGrupa : 1, trajanjeMin: cmd.trajanjeMin, sablonId: cmd.sablonId, ulazniKod: null,
      ulazOtvoren: null, pokrenuta: null, rokMs: null, zatvorena: null, objavljeno: null, objavaTacni: false, pregledan: false,
      primerci: [], ispravke: [], maxPoena: null,
      podesavanja: {
        samoRacunar: cmd.samoRacunar ?? true, potvrdaIdentiteta: cmd.potvrdaIdentiteta ?? true, prikazPoena: cmd.prikazPoena ?? 'ODMAH',
        prikazNetacnih: cmd.prikazNetacnih ?? true,
      },
    };
    cmd.studentIds.forEach((s, i) => t.primerci.push(this.primerak(s, grupe[i % grupe.length])));
    this.testovi.set(testId, t);
    this.o.dodajTest({ id: testId, datum: cmd.datum, tipTestaId: cmd.tipTestaId, predmetId, grupaId: cmd.grupaId, studentIds: cmd.studentIds });
    this.o.azurirajTest(testId, { stanjeOnline: 'PRIPREMA' });
    return t;
  }

  private primerak(studentId: number, grupaTesta: GrupaTesta | null): PrimerakM {
    return {
      primerakId: this.sledeciId++, studentId, grupaTesta, stanje: 'NIJE_USAO', uneto: {}, rev: {}, sacuvano: {}, rucni: {},
      predato: null, prepisivao: false, produzenjeMin: 0, usao: null, identitetPotvrdjen: null, aktivniUredjaj: null, promenaUredjaja: 0,
      dogadjaji: [], mesto: null, nacinPredaje: null, uredjaj: null, prikaz: {},
    };
  }

  private primerakZa(testId: number, studentId: number): PrimerakM {
    const p = this.testovi.get(testId)?.primerci.find(x => x.studentId === studentId);
    if (!p) throw new Error(`mok: student ${studentId} nema primerak na testu ${testId}`);
    return p;
  }

  private glavna(): UcionicaM {
    return [...this.ucionice].sort((a, b) => a.id - b.id)[0];
  }

  private otvori(t: TestM, kod: boolean): void {
    t.stanje = 'ULAZ';
    t.ulazniKod = kod ? MockOnlineTestovi.KOD_ULAZA : null;
    t.ulazOtvoren = lokalno();
  }

  private pokreni(t: TestM): void {
    t.stanje = 'U_TOKU';
    t.pokrenuta = lokalno();
    t.rokMs = Date.now() + t.trajanjeMin * 60_000;
    t.primerci.filter(p => p.stanje === 'CEKA').forEach(p => (p.stanje = 'RADI'));
  }

  private zavrsi(t: TestM): void {
    t.stanje = 'ZAVRSEN';
    t.zatvorena = lokalno();
    t.primerci.filter(p => p.stanje === 'RADI').forEach(p => {
      p.stanje = 'PREDAO';
      p.predato = lokalno();
      p.nacinPredaje = 'NASTAVNIK';
    });
  }

  private rok(t: TestM, p: PrimerakM): number | null {
    return t.rokMs === null ? null : t.rokMs + p.produzenjeMin * 60_000;
  }

  private poeniZadatka(t: TestM, p: PrimerakM, z: (typeof ZADACI)[number]): number | null {
    if (p.stanje !== 'PREDAO' && t.stanje !== 'ZAVRSEN') return null;
    const id = zadatakId(p, z.rb);
    if (p.rucni[id] !== undefined && p.rucni[id] !== null) return p.rucni[id];
    const ponisteno = t.ispravke.some(i => i.varijantaId === z.varijantaId && i.vrsta === 'PONISTI');
    if (ponisteno) return 0;
    return tacnoUneto(z, p.uneto[id]?.['a']) ? z.maxPoena : 0;
  }

  private poeni(t: TestM, p: PrimerakM): number | null {
    if (p.stanje === 'PONISTEN') return 0;
    const delovi = ZADACI.map(z => this.poeniZadatka(t, p, z));
    return delovi.some(x => x === null) ? null : delovi.reduce<number>((a, b) => a + (b ?? 0), 0);
  }

  /** Potvrda koja važi: sopstvena (mok ne modeluje nasleđivanje sa drugog testa). */
  private potvrdjen(t: TestM, p: PrimerakM): boolean {
    return !t.podesavanja.potvrdaIdentiteta || p.identitetPotvrdjen !== null;
  }

  private cekajuPotvrdu(t: TestM): number {
    if (!t.podesavanja.potvrdaIdentiteta) return 0;
    return t.primerci.filter(p => p.stanje !== 'NIJE_USAO' && p.stanje !== 'PONISTEN' && p.identitetPotvrdjen === null).length;
  }

  private popunjeno(p: PrimerakM): number {
    return ZADACI.filter(z => {
      const v = p.uneto[zadatakId(p, z.rb)]?.['a'];
      return v !== undefined && v !== null && v !== '';
    }).length;
  }

  // ------------------------------------------------------------------------------------------- nastavnik: DTO-i

  private izvor(id: number): IzvorStavke {
    return { grupaId: id, naziv: id === 2 ? '2 → 10' : id === 3 ? '16 → 2' : `Tip ${id}`, putanja: ['Konverzije brojeva'], obrisan: false };
  }

  private sablonInfo(s: SablonM) {
    return {
      id: s.id, predmetId: s.predmetId, tipTestaId: s.tipTestaId, tipTesta: s.tipTestaId === null ? null : this.o.tipTesta(s.tipTestaId),
      naziv: s.naziv, trajanjeMin: s.trajanjeMin, rezim: s.rezim, brojGrupa: s.brojGrupa,
      maxPoena: s.stavke.reduce((z, x) => z + x.poeni * x.broj, 0), brojStavki: s.stavke.length, arhiviran: s.arhiviran, izmenjeno: s.izmenjeno,
    };
  }

  private sablonDetails(s: SablonM, id: number | null = s.id) {
    const info: Partial<ReturnType<MockOnlineTestovi['sablonInfo']>> = this.sablonInfo(s);
    delete info.brojStavki;
    return {
      ...info, id: id ?? 0, opis: s.opis, pragProlaza: s.pragProlaza,
      stavke: s.stavke.map((x, i) => ({
        id: id === null ? null : i + 1, rb: i + 1, naziv: x.naziv, poeni: x.poeni, broj: x.broj, nivoi: x.nivoi, istiTip: x.istiTip,
        rucno: x.rucno, izvori: x.izvori.map(v => this.izvor(v)),
        kandidati: { ukupno: 6 * x.izvori.length, poNivou: [2, 2, 2].map(n => n * x.izvori.length) as [number, number, number], tipova: x.izvori.length },
        upozorenja: x.broj > 6 * x.izvori.length ? ['Nema dovoljno zadataka za ovaj broj.'] : [],
      })),
      upozorenja: [],
      potvrdaIdentiteta: s.potvrdaIdentiteta, prikazPoena: s.prikazPoena, prikazNetacnih: s.prikazNetacnih,
    };
  }

  private izSablonCmd(cmd: SablonCmd, s: Partial<SablonM> = {}): SablonM | Odgovor {
    if (!cmd.naziv?.trim()) return greska(400, 'Unesi naziv šablona.');
    if (!Array.isArray(cmd.stavke) || cmd.stavke.length < 1 || cmd.stavke.length > 30) return greska(400, 'Šablon ima od 1 do 30 stavki.');
    if (cmd.stavke.some(x => !x.izvori?.length)) return greska(400, 'Svaka stavka mora imati izvor iz banke.');
    return {
      id: s.id ?? this.sledeciId++, predmetId: cmd.predmetId, tipTestaId: cmd.tipTestaId, naziv: cmd.naziv.trim(), opis: cmd.opis,
      trajanjeMin: cmd.trajanjeMin, rezim: cmd.rezim, brojGrupa: cmd.brojGrupa, pragProlaza: cmd.pragProlaza, arhiviran: s.arhiviran ?? false,
      izmenjeno: lokalno(), stavke: cmd.stavke.map(x => ({ ...x })),
      potvrdaIdentiteta: cmd.potvrdaIdentiteta ?? true, prikazPoena: cmd.prikazPoena ?? 'ODMAH', prikazNetacnih: cmd.prikazNetacnih ?? true,
    };
  }

  private onlineTest(t: TestM) {
    const sablon = this.sabloni.find(s => s.id === t.sablonId);
    const grupe = t.rezim === 'GRUPE' ? GRUPE.slice(0, t.brojGrupa) : [null];
    return {
      testId: t.testId, tipTesta: this.o.tipTesta(t.tipTestaId), predmetId: t.predmetId, predmet: this.o.predmet(t.predmetId),
      grupaId: t.grupaId, grupa: this.o.grupa(t.grupaId), datum: t.datum, stanje: t.stanje, rezim: t.rezim, brojGrupa: t.brojGrupa,
      trajanjeMin: t.trajanjeMin, maxPoena: MAX_POENA, pragProlaza: null, pregledan: t.pregledan, objavljeno: t.objavljeno,
      objavaTacni: t.objavaTacni, sablonId: t.sablonId,
      smena: { id: t.testId, ulazniKod: t.ulazniKod, ulazOtvoren: t.ulazOtvoren, pokrenuta: t.pokrenuta, rokMs: t.rokMs, zatvorena: t.zatvorena },
      serverVremeMs: Date.now(),
      stavke: (sablon?.stavke ?? []).map((x, i) => ({
        id: i + 1, rb: i + 1, naziv: x.naziv, poeni: x.poeni, broj: x.broj, nivoi: x.nivoi, izabraniNivo: null, istiTip: x.istiTip,
        rucno: x.rucno, izvori: x.izvori.map(v => this.izvor(v)), tipovi: x.izvori.map(v => ({ tipId: v, naziv: this.izvor(v).naziv })),
      })),
      izbor: grupe.map(g => ({
        grupaTesta: g, studenata: t.primerci.filter(p => p.grupaTesta === g).length,
        zadaci: ZADACI.map((z, i) => ({
          stavkaId: i + 1, mesto: 1, varijantaId: z.varijantaId, tipId: z.tipId, tip: z.tip, nivo: z.nivo, svgId: z.svgId,
          resenjeSvgId: z.resenjeSvgId, polja: [{ ...poljeTesta(z), poeniPolja: undefined }], odgovori: { a: z.tacno }, maxPoena: z.maxPoena,
          studenata: t.primerci.filter(p => p.grupaTesta === g).length,
        })),
      })),
      studenti: t.primerci.length,
      upozorenja: [],
      ...t.podesavanja,
    };
  }

  private konzola(t: TestM) {
    const studenti = t.primerci.map(p => {
      const s = this.o.student(p.studentId);
      return {
        primerakId: p.primerakId, studentId: p.studentId, ime: s?.ime ?? '?', prezime: s?.prezime ?? '?', indeks: s?.indeks ?? '?',
        grupaTesta: p.grupaTesta, stanje: p.stanje, popunjeno: this.popunjeno(p), ukupnoPolja: ZADACI.length, rokMs: this.rok(t, p),
        produzenjeMin: p.produzenjeMin, predato: p.predato, racunar: false, promenaUredjaja: p.promenaUredjaja,
        napustanja: p.dogadjaji.filter(d => d.vrsta === 'NAPUSTIO').length,
        napustanjaSekundi: Math.floor(p.dogadjaji.filter(d => d.vrsta === 'VRATIO').reduce((z, d) => z + msIzlaska(d.detalj), 0) / 1000),
        drugaMreza: false,
        prepisivao: p.prepisivao, poeni: this.poeni(t, p), identitetPotvrdjen: p.identitetPotvrdjen,
        napoljuOdMs: this.napoljuOd(p), mesto: this.mestoInfo(p), nacinPredaje: p.nacinPredaje,
        ...p.prikaz,
      };
    });
    return {
      testId: t.testId, stanje: t.stanje,
      smena: { id: t.testId, ulazniKod: t.ulazniKod, ulazOtvoren: t.ulazOtvoren, pokrenuta: t.pokrenuta, rokMs: t.rokMs, zatvorena: t.zatvorena },
      serverVremeMs: Date.now(), maxPoena: t.maxPoena ?? MAX_POENA, usli: t.primerci.filter(p => p.stanje !== 'NIJE_USAO').length,
      predalo: t.primerci.filter(p => p.stanje === 'PREDAO').length, ukupno: t.primerci.length, studenti,
      potvrdaIdentiteta: t.podesavanja.potvrdaIdentiteta, cekajuPotvrdu: this.cekajuPotvrdu(t),
      trajanjeMin: t.trajanjeMin, najkasnijiRokMs: this.najkasnijiRok(t),
    };
  }

  /** Epoch ms poslednjeg znaka prisustva ako je to NAPUSTIO, dok primerak radi (kao `OnlineTestService.napoljuOdMs`). */
  private napoljuOd(p: PrimerakM): number | null {
    if (p.stanje !== 'RADI') return null;
    const znaci = p.dogadjaji.filter(d => ZNACI_PRISUSTVA.has(d.vrsta));
    const poslednji = znaci[znaci.length - 1];
    return poslednji?.vrsta === 'NAPUSTIO' ? Date.parse(poslednji.vreme) : null;
  }

  private mestoInfo(p: PrimerakM) {
    const m = p.mesto;
    const u = m ? this.ucionice.find(x => x.id === m.ucionicaId) : undefined;
    return m && u ? { ucionicaId: m.ucionicaId, ucionica: u.naziv, red: m.red, kolona: m.kolona, postavio: m.postavio, postavljeno: m.postavljeno } : null;
  }

  /** Najkasniji rok među onima koji rade (individualno vreme; mok ne modeluje kasni ulaz, pa je to rok + najveće produženje). */
  private najkasnijiRok(t: TestM): number | null {
    const roci = t.primerci.filter(p => p.stanje === 'RADI').map(p => this.rok(t, p)).filter((r): r is number => r !== null);
    return roci.length ? Math.max(...roci) : null;
  }

  private rezultati(t: TestM) {
    return {
      testId: t.testId, maxPoena: MAX_POENA, pragProlaza: null,
      stavke: ZADACI.map(z => {
        const poeni = t.primerci.map(p => this.poeniZadatka(t, p, z)).filter((x): x is number => x !== null);
        return {
          rb: z.rb, naziv: z.naziv, maxPoena: z.maxPoena, prosek: poeni.length ? poeni.reduce((a, b) => a + b, 0) / poeni.length : null,
          tacnost: poeni.length ? poeni.filter(x => x === z.maxPoena).length / poeni.length : null,
        };
      }),
      studenti: t.primerci.map(p => {
        const s = this.o.student(p.studentId);
        return {
          primerakId: p.primerakId, studentId: p.studentId, ime: s?.ime ?? '?', prezime: s?.prezime ?? '?', indeks: s?.indeks ?? '?',
          grupaTesta: p.grupaTesta, stanje: p.stanje, poeni: this.poeni(t, p),
          zadaci: ZADACI.map(z => ({ rb: z.rb, poeni: this.poeniZadatka(t, p, z), maxPoena: z.maxPoena, rucno: p.rucni[zadatakId(p, z.rb)] != null })),
          prepisivao: p.prepisivao, znaci: p.dogadjaji.some(d => d.vrsta === 'NAPUSTIO') ? ['Napuštao stranu'] : [],
          identitetPotvrdjen: p.identitetPotvrdjen,
        };
      }),
    };
  }

  private primerakNastavnika(t: TestM, p: PrimerakM) {
    const s = this.o.student(p.studentId);
    return {
      primerakId: p.primerakId, studentId: p.studentId, ime: s?.ime ?? '?', prezime: s?.prezime ?? '?', indeks: s?.indeks ?? '?',
      grupaTesta: p.grupaTesta, stanje: p.stanje, usao: p.usao, predato: p.predato, nacinPredaje: p.nacinPredaje,
      poeni: this.poeni(t, p), maxPoena: MAX_POENA,
      zadaci: ZADACI.map(z => {
        const id = zadatakId(p, z.rb);
        const auto = this.poeniZadatka(t, p, z);
        return {
          zadatakId: id, rb: z.rb, naziv: z.naziv, tip: z.tip, nivo: z.nivo, varijantaId: z.varijantaId, svgId: z.svgId,
          resenjeSvgId: z.resenjeSvgId, polja: [{ ...poljeTesta(z), poeniPolja: undefined }], odgovori: { a: z.tacno }, uneto: p.uneto[id] ?? null,
          ocena: { a: { udeo: tacnoUneto(z, p.uneto[id]?.['a']) ? 1 : 0, izvor: 'AUTO' } }, maxPoena: z.maxPoena, autoPoeni: auto,
          rucniPoeni: p.rucni[id] ?? null, poeni: auto, napomena: null, sacuvano: p.sacuvano[id] ?? null,
        };
      }),
      dogadjaji: p.dogadjaji,
    };
  }

  private odgovori(t: TestM) {
    return {
      varijante: ZADACI.map(z => {
        const grupe = new Map<string, number>();
        let prazno = 0;
        t.primerci.forEach(p => {
          const v = p.uneto[zadatakId(p, z.rb)]?.['a'];
          if (v === undefined || v === null || v === '') prazno++;
          else grupe.set(String(v), (grupe.get(String(v)) ?? 0) + 1);
        });
        const prihvaceni = new Set(t.ispravke.filter(i => i.varijantaId === z.varijantaId && i.vrsta === 'PRIHVATI').map(i => i.vrednost));
        return {
          varijantaId: z.varijantaId, stavkaRb: z.rb, naziv: z.naziv, tip: z.tip, nivo: z.nivo,
          grupeTesta: t.rezim === 'GRUPE' ? GRUPE.slice(0, t.brojGrupa) : [], svgId: z.svgId, resenjeSvgId: z.resenjeSvgId,
          primeraka: t.primerci.length,
          polja: [{
            kljuc: 'a', oznaka: 'a', tip: z.polje.tip, poeni: z.maxPoena, konacno: true, opcije: z.polje.opcije, tacno: z.tacno,
            ponisteno: t.ispravke.some(i => i.varijantaId === z.varijantaId && i.vrsta === 'PONISTI'), prazno,
            grupe: [...grupe].map(([kljuc, broj]) => ({
              kljuc, prikaz: z.polje.opcije?.find(o => String(o.id) === kljuc)?.tekst ?? kljuc, broj,
              tacno: tacnoUneto(z, kljuc) || prihvaceni.has(kljuc), prihvacen: prihvaceni.has(kljuc),
            })),
          }],
        };
      }),
      ispravke: t.ispravke,
    };
  }

  // ------------------------------------------------------------------------------------------- student: DTO-i

  private faza(t: TestM, p: PrimerakM): FazaTesta {
    if (p.stanje === 'PREDAO' || p.stanje === 'PONISTEN') return 'PREDATO';
    if (t.stanje === 'ZAVRSEN') return 'ZAVRSEN';
    if (p.stanje === 'NIJE_USAO') return 'ULAZ';
    return p.stanje === 'CEKA' ? 'CEKANJE' : 'U_TOKU';
  }

  private polaganje(t: TestM, p: PrimerakM) {
    const s = this.o.student(p.studentId);
    const faza = this.faza(t, p);
    return {
      testId: t.testId, naziv: this.o.tipTesta(t.tipTestaId), predmet: this.o.predmet(t.predmetId), faza, ime: s?.ime ?? '?',
      prezime: s?.prezime ?? '?', indeks: s?.indeks ?? '?', grupaTesta: p.grupaTesta, rokMs: faza === 'U_TOKU' ? this.rok(t, p) : null,
      serverVremeMs: Date.now(), maxPoena: MAX_POENA,
      zadaci: faza === 'U_TOKU' || faza === 'PREDATO'
        ? ZADACI.map(z => {
            const id = zadatakId(p, z.rb);
            return {
              zadatakId: id, rb: z.rb, naziv: z.naziv, maxPoena: z.maxPoena, svgId: z.svgId, rucno: false, polja: [poljeTesta(z)],
              uneto: (p.uneto[id] as Record<string, string | number | number[]> | undefined) ?? null, rev: p.rev[id] ?? 0,
              sacuvano: p.sacuvano[id] ?? null,
            };
          })
        : null,
      predato: p.predato, racunar: this.o.nacinStudenta() === 'RACUNAR',
      potvrdaIdentiteta: t.podesavanja.potvrdaIdentiteta, identitetPotvrdjen: p.identitetPotvrdjen !== null,
      rezultatDostupan: faza === 'PREDATO' && this.rezultatDozvoljen(t, p),
      sledeci: faza === 'PREDATO' && p.stanje === 'PREDAO' ? this.sledeci(t, p) : null,
    };
  }

  private rezultatDozvoljen(t: TestM, p: PrimerakM): boolean {
    return p.stanje === 'PREDAO' && this.potvrdjen(t, p) && (t.objavljeno !== null || t.podesavanja.prikazPoena === 'ODMAH');
  }

  /** Drugi online test istog dana koji student još nije predao: prvo započet, pa otvoren ulaz, pa najmanji id (kao server). */
  private sledeci(t: TestM, p: PrimerakM) {
    const otvoren = (x: TestM) => x.stanje === 'ULAZ' || x.stanje === 'U_TOKU';
    const red = (x: TestM) => {
      if (this.sledeciPoId) return 0;
      const q = x.primerci.find(y => y.studentId === p.studentId)!;
      return q.stanje === 'CEKA' || q.stanje === 'RADI' ? 0 : otvoren(x) ? 1 : 2;
    };
    const d = [...this.testovi.values()].filter(x => x.testId !== t.testId && x.datum === t.datum && x.stanje !== 'ZAVRSEN'
      && x.primerci.some(q => q.studentId === p.studentId && (q.stanje === 'NIJE_USAO' || q.stanje === 'CEKA' || q.stanje === 'RADI')))
      .sort((a, b) => red(a) - red(b) || a.testId - b.testId)[0];
    return d ? { testId: d.testId, naziv: this.o.tipTesta(d.tipTestaId), ulazOtvoren: otvoren(d) } : null;
  }

  /** Primerak radi (čekaonica ili test) na uređaju koji nije uređaj ove prijave (server: 409 drugi uređaj). */
  private tudjUredjaj(t: TestM, pr: PrimerakM): boolean {
    return (pr.stanje === 'CEKA' || pr.stanje === 'RADI') && t.stanje !== 'ZAVRSEN' && pr.aktivniUredjaj !== null
      && pr.aktivniUredjaj !== this.uredjaj;
  }

  private rezultatStudenta(t: TestM, p: PrimerakM) {
    const poeni = this.poeni(t, p) ?? ZADACI.reduce((a, z) => a + (tacnoUneto(z, p.uneto[zadatakId(p, z.rb)]?.['a']) ? z.maxPoena : 0), 0);
    const objavljeno = t.objavljeno !== null;
    const tacni = objavljeno && t.objavaTacni;
    const detalji = tacni || (t.podesavanja.prikazNetacnih && (objavljeno || t.zatvorena !== null));
    return {
      testId: t.testId, tipTesta: this.o.tipTesta(t.tipTestaId), predmet: this.o.predmet(t.predmetId), predmetId: t.predmetId, datum: t.datum,
      poeni, maxPoena: MAX_POENA, polozio: null, tacniPrikazani: tacni,
      zadaci: !detalji ? [] : ZADACI.map(z => {
        const v = p.uneto[zadatakId(p, z.rb)]?.['a'] ?? null;
        // kao server (@JsonInclude NON_NULL): ključevi `resenjeSvgId` i `tacno` postoje samo uz objavu sa tačnim
        return {
          rb: z.rb, naziv: z.naziv, svgId: z.svgId, ...(tacni ? { resenjeSvgId: z.resenjeSvgId } : {}),
          poeni: tacnoUneto(z, v) ? z.maxPoena : 0, maxPoena: z.maxPoena,
          polja: [{ kljuc: 'a', oznaka: 'a', tip: z.polje.tip, opcije: z.polje.opcije, jedinica: null, uneto: v, udeo: tacnoUneto(z, v) ? 1 : 0,
            ...(tacni ? { tacno: z.tacno } : {}) }],
        };
      }),
      privremeno: !objavljeno, cekaPregled: 0, detaljiVidljivi: detalji,
    };
  }

  // ------------------------------------------------------------------------------------------- učionice i mesta

  /** Potvrda ili povlačenje indeksa (kao `OnlineTestService.identitet`); vraća grešku ili `null` posle izmene. */
  private identitet(t: TestM, p: PrimerakM, cmd: IdentitetCmd): Odgovor | null {
    if (t.pregledan) return greska(409, 'Evidentiranje je završeno.');
    if (p.stanje === 'PONISTEN') return greska(409, 'Primerak je poništen.');
    if (cmd.potvrdjen) {
      if (p.stanje === 'NIJE_USAO') return greska(409, 'Student još nije ušao u test.');
      if (t.zatvorena && !cmd.napomena?.trim()) return greska(400, 'Potvrda posle završetka testa traži napomenu.');
      p.identitetPotvrdjen = lokalno();
    } else {
      p.identitetPotvrdjen = null;
    }
    return null;
  }

  /** Ciljni testovi (spec 5.1 korak 1): online testovi istog dana na kojima student ima primerak, bilo kog stanja, sa tim primerkom. */
  private ciljni(t: TestM, studentId: number): [TestM, PrimerakM][] {
    return [...this.testovi.values()].filter(x => x.datum === t.datum).flatMap(x => {
      const q = x.primerci.find(o => o.studentId === studentId);
      return q ? [[x, q] as [TestM, PrimerakM]] : [];
    });
  }

  /**
   * Spec 5.1 korak 7, po testu: na ciljnom testu uvek, na ostalim ciljnim testovima samo dok smena nije zatvorena, test nije pregledan i
   * primerak nije poništen. X ide na S; ako je S zauzeo Y, a X je imao staro mesto u istoj učionici, Y prelazi tamo (zadržava svoje
   * `postavio` i `postavljeno`), inače Y ostaje bez mesta; X dobija `NASTAVNIK` i `postavljeno` = sada. Mok ne uči računare (5.4).
   */
  private smestiNaCiljne(t: TestM, pr: PrimerakM, cilj: { ucionicaId: number; red: number; kolona: number }): void {
    const sada = lokalnoMs();
    for (const [x, q] of this.ciljni(t, pr.studentId)) {
      if (x !== t && (x.zatvorena !== null || x.pregledan || q.stanje === 'PONISTEN')) continue;
      const staro = q.mesto;
      const y = x.primerci.find(o => o !== q && o.mesto !== null && istoMesto(o.mesto, cilj));
      if (y?.mesto) y.mesto = staro && staro.ucionicaId === cilj.ucionicaId ? { ...y.mesto, red: staro.red, kolona: staro.kolona } : null;
      q.mesto = { ...cilj, postavio: 'NASTAVNIK', postavljeno: sada };
    }
  }

  /** Mesta u učionici na smenama u toku (spec 5.6: ulaz otvoren u poslednjih 12 sati, smena nije zatvorena). */
  private mestaUToku(ucionicaId: number): MestoM[] {
    const granica = Date.now() - DVANAEST_SATI_MS;
    return [...this.testovi.values()]
      .filter(t => t.ulazOtvoren !== null && t.zatvorena === null && Date.parse(t.ulazOtvoren) > granica)
      .flatMap(t => t.primerci.map(q => q.mesto).filter((m): m is MestoM => m?.ucionicaId === ucionicaId));
  }

  private izbaciRacunare(uslov: (r: RacunarM) => boolean): void {
    for (let i = this.racunari.length - 1; i >= 0; i--) if (uslov(this.racunari[i])) this.racunari.splice(i, 1);
  }

  private ucioniceInfo() {
    const glavna = this.glavna().id;
    return [...this.ucionice].sort((a, b) => a.id - b.id).map(u => ({
      id: u.id, naziv: u.naziv, redovi: u.redovi, kolone: u.kolone, glavna: u.id === glavna,
      racunara: this.racunari.filter(r => r.ucionicaId === u.id).length,
    }));
  }

  private ucionicaCmd(telo: unknown): UcionicaCmd | Odgovor {
    const c = (telo ?? {}) as Partial<UcionicaCmd>;
    const naziv = typeof c.naziv === 'string' ? c.naziv.trim() : '';
    if (!naziv) return greska(400, 'Naziv učionice je obavezan.');
    if (naziv.length > 60) return greska(400, 'Naziv je predugačak (najviše 60 znakova).');
    if (!celo(c.redovi) || !celo(c.kolone) || c.redovi < 1 || c.redovi > 10 || c.kolone < 1 || c.kolone > 10) {
      return greska(400, 'Broj klupa i računara u redu je od 1 do 10.');
    }
    return { naziv, redovi: c.redovi, kolone: c.kolone };
  }

  private istiNaziv(naziv: string, osim: number | null): Odgovor | null {
    return this.ucionice.some(u => u.id !== osim && kljucNaziva(u.naziv) === kljucNaziva(naziv))
      ? greska(409, `Učionica „${naziv}“ već postoji.`) : null;
  }

  // ------------------------------------------------------------------------------------------- rute

  nastavnickeRute(get: Ruta, post: Ruta, put: Ruta, patch: Ruta, del: Ruta): void {
    const sablon = (p: Record<string, string>) => this.sabloni.find(s => s.id === Number(p['id']));
    const test = (p: Record<string, string>) => this.testovi.get(Number(p['id']));
    const saTestom = (h: (t: TestM, z: { telo: unknown; query: URLSearchParams }, p: Record<string, string>) => Odgovor): Rukovalac =>
      (z, p) => {
        const t = test(p);
        return t ? h(t, z, p) : greska(404, 'Test ne postoji.');
      };
    const saPrimerkom = (h: (t: TestM, pr: PrimerakM, z: { telo: unknown }) => Odgovor): Rukovalac =>
      saTestom((t, z, p) => {
        const pr = t.primerci.find(x => x.primerakId === Number(p['pid']));
        return pr ? h(t, pr, z) : greska(404, 'Primerak ne postoji.');
      });
    const osvezi = (t: TestM) => this.o.azurirajTest(t.testId, { stanjeOnline: t.stanje, objavljeno: t.objavljeno, objavaTacni: t.objavaTacni });

    // šabloni (4.1); `provera` pre `:id`
    get('sabloni-testa', z => {
      const predmet = z.query.get('predmetId');
      const arhivirani = z.query.get('arhivirani') === 'true';
      return ok(this.sabloni
        .filter(s => predmet === null || s.predmetId === Number(predmet))
        .filter(s => arhivirani || !s.arhiviran)
        .map(s => this.sablonInfo(s)));
    });
    post('sabloni-testa/provera', z => {
      const s = this.izSablonCmd(z.telo as SablonCmd, { id: 0 });
      return 'stavke' in s ? ok(this.sablonDetails(s, null)) : s;
    });
    post('sabloni-testa', z => {
      const s = this.izSablonCmd(z.telo as SablonCmd);
      if (!('stavke' in s)) return s;
      this.sabloni.push(s);
      return { status: 201, telo: this.sablonDetails(s) };
    });
    get('sabloni-testa/:id', (_z, p) => {
      const s = sablon(p);
      return s ? ok(this.sablonDetails(s)) : NEMA();
    });
    put('sabloni-testa/:id', (z, p) => {
      const s = sablon(p);
      if (!s) return NEMA();
      const nov = this.izSablonCmd(z.telo as SablonCmd, s);
      if (!('stavke' in nov)) return nov;
      Object.assign(s, nov);
      return ok(this.sablonDetails(s));
    });
    post('sabloni-testa/:id/kopija', (_z, p) => {
      const s = sablon(p);
      if (!s) return NEMA();
      const k: SablonM = { ...structuredClone(s), id: this.sledeciId++, naziv: `${s.naziv} (kopija)`, izmenjeno: lokalno() };
      this.sabloni.push(k);
      return { status: 201, telo: this.sablonDetails(k) };
    });
    patch('sabloni-testa/:id/arhiviran', (z, p) => {
      const s = sablon(p);
      if (!s) return NEMA();
      s.arhiviran = (z.telo as { arhiviran: boolean }).arhiviran;
      return ok(this.sablonDetails(s));
    });
    del('sabloni-testa/:id', (_z, p) => {
      const i = this.sabloni.findIndex(s => s.id === Number(p['id']));
      if (i < 0) return NEMA();
      this.sabloni.splice(i, 1);
      return { status: 204 };
    });

    // pravljenje i priprema (4.2)
    get('test/online/kandidati-studenti', z => {
      const grupaId = Number(z.query.get('grupaId'));
      const kratko = (id: number, stariji: boolean) => {
        const s = this.o.student(id)!;
        return { id: s.id, ime: s.ime, prezime: s.prezime, indeks: s.indeks, godina: s.godina ?? 0, stariji };
      };
      return ok({
        grupa: this.o.studentiGrupe(grupaId).map(id => kratko(id, false)),
        stariji: grupaId === 1 ? this.o.studentiGrupe(3).slice(0, 2).map(id => kratko(id, true)) : [],
      });
    });
    post('test/online', z => {
      const cmd = z.telo as NoviOnlineTestCmd;
      const s = this.sabloni.find(x => x.id === cmd.sablonId);
      if (!s) return greska(404, 'Šablon ne postoji.');
      if (!cmd.studentIds?.length) return greska(400, 'Izaberi bar jednog studenta.');
      return { status: 201, telo: this.onlineTest(this.novTest(cmd, s.predmetId)) };
    });
    get('test/:id/online', saTestom(t => ok(this.onlineTest(t))));
    post('test/:id/online/izvuci', saTestom(t => (t.stanje === 'PRIPREMA' || t.stanje === 'ULAZ' ? ok(this.onlineTest(t)) : greska(409, 'Test je već počeo.'))));
    post('test/:id/online/studenti', saTestom((t, z) => {
      const id = (z.telo as { studentId: number }).studentId;
      if (!t.primerci.some(p => p.studentId === id)) t.primerci.push(this.primerak(id, t.rezim === 'GRUPE' ? 'A' : null));
      return ok(this.onlineTest(t));
    }));
    del('test/:id/online/studenti/:sid', saTestom((t, _z, p) => {
      t.primerci = t.primerci.filter(x => x.studentId !== Number(p['sid']));
      return ok(this.onlineTest(t));
    }));

    // tok i konzola (4.3)
    post('test/:id/online/otvori-ulaz', saTestom((t, z) => {
      if (t.stanje !== 'PRIPREMA') return greska(409, 'Ulaz je već otvoren.');
      this.otvori(t, (z.telo as { ulazniKod: boolean }).ulazniKod);
      osvezi(t);
      return ok(this.onlineTest(t));
    }));
    post('test/:id/online/pokreni', saTestom(t => {
      if (t.stanje !== 'ULAZ') return greska(409, 'Prvo otvori ulaz.');
      this.pokreni(t);
      osvezi(t);
      return ok(this.onlineTest(t));
    }));
    post('test/:id/online/zavrsi', saTestom(t => {
      if (t.stanje !== 'U_TOKU') return greska(409, 'Test nije u toku.');
      this.zavrsi(t);
      osvezi(t);
      return ok(this.onlineTest(t));
    }));
    get('test/:id/online/konzola', saTestom(t => ok(this.konzola(t))));
    post('test/:id/online/produzi', saTestom((t, z) => {
      const cmd = z.telo as { minuti: number; primerakId: number | null };
      t.primerci.filter(p => cmd.primerakId === null || p.primerakId === cmd.primerakId).forEach(p => (p.produzenjeMin += cmd.minuti));
      return ok(this.konzola(t));
    }));
    post('test/:id/online/primerci/:pid/vrati', saPrimerkom((t, p) => {
      p.stanje = 'RADI';
      p.predato = null;
      p.nacinPredaje = null;
      return ok(this.konzola(t));
    }));
    post('test/:id/online/primerci/:pid/ponisti', saPrimerkom((t, p) => {
      p.stanje = 'PONISTEN';
      return ok(this.konzola(t));
    }));
    patch('test/:id/online/primerci/:pid/prepisivao', saPrimerkom((t, p, z) => {
      p.prepisivao = (z.telo as { prepisivao: boolean }).prepisivao;
      return ok(this.konzola(t));
    }));
    // dorada 4.12. (spec 24.3, 24.4)
    post('test/:id/online/primerci/:pid/identitet', saPrimerkom((t, p, z) => this.identitet(t, p, z.telo as IdentitetCmd) ?? ok(this.konzola(t))));

    // mesto u učionici i detalji primerka (paket A, spec 5.1, 7.1, 7.3); greške redom kao na serveru
    const primerakTesta = (p: Record<string, string>) => {
      const t = test(p);
      const pr = t?.primerci.find(x => x.primerakId === Number(p['pid']));
      return t && pr ? { t, pr } : null;
    };
    const sukob = (): Odgovor | null => {
      if (this.sukobMesta <= 0) return null;
      this.sukobMesta -= 1;
      return greska(409, 'Mesto se upravo menja; pokušaj ponovo.');
    };
    put('test/:id/online/primerci/:pid/mesto', (z, p) => {
      const cmd = (z.telo ?? {}) as Partial<MestoCmd>;
      if (!celo(cmd.ucionicaId) || !celo(cmd.red) || !celo(cmd.kolona)) return greska(400, 'Učionica, red i kolona su obavezni.');
      if (typeof cmd.napomena === 'string' && cmd.napomena.length > 200) return greska(400, 'Napomena je predugačka.');
      const tp = primerakTesta(p);
      if (!tp) return greska(404, 'Primerak ne postoji.');
      if (tp.t.pregledan) return greska(409, 'Evidentiranje je završeno.');
      const u = this.ucionice.find(x => x.id === cmd.ucionicaId);
      if (!u) return greska(404, 'Učionica ne postoji.');
      if (cmd.red < 1 || cmd.kolona < 1 || cmd.red > u.redovi || cmd.kolona > u.kolone) {
        return greska(400, `Klupa ${cmd.red} · ${cmd.kolona} je van učionice „${u.naziv}“ (${u.redovi} × ${u.kolone}).`);
      }
      if (tp.pr.stanje === 'PONISTEN') return greska(409, 'Primerak je poništen.');
      const s = sukob();
      if (s) return s;
      this.smestiNaCiljne(tp.t, tp.pr, { ucionicaId: u.id, red: cmd.red, kolona: cmd.kolona });
      // potvrda posle upisa mesta: neuspeh ne poništava mesto, nego ide u `potvrda.greska` (5.1 korak 10)
      if (cmd.potvrdi && this.greskaPotvrdeMesta !== null) {
        const reason = this.greskaPotvrdeMesta;
        this.greskaPotvrdeMesta = null;
        return ok({ konzola: this.konzola(tp.t), potvrda: { greska: reason } });
      }
      const g = cmd.potvrdi ? this.identitet(tp.t, tp.pr, { potvrdjen: true, napomena: cmd.napomena ?? null }) : null;
      return ok({ konzola: this.konzola(tp.t), potvrda: g ? { greska: (g.telo as { reason: string }).reason } : null });
    });
    del('test/:id/online/primerci/:pid/mesto', (_z, p) => {
      const tp = primerakTesta(p);
      if (!tp) return greska(404, 'Primerak ne postoji.');
      if (tp.t.pregledan) return greska(409, 'Evidentiranje je završeno.');
      if (tp.pr.stanje === 'PONISTEN') return greska(409, 'Primerak je poništen.');
      const s = sukob();
      if (s) return s;
      const m = tp.pr.mesto;
      if (m) {
        // ciljni primerak uvek; ostali testovi istog dana samo kad student tamo sedi na istom mestu i smena nije zatvorena (5.1)
        for (const [x, q] of this.ciljni(tp.t, tp.pr.studentId)) {
          if (q === tp.pr || (x.zatvorena === null && q.mesto !== null && istoMesto(q.mesto, m))) q.mesto = null;
        }
      }
      return ok(this.konzola(tp.t));
    });
    get('test/:id/online/primerci/:pid/detalji', (_z, p) => {
      const tp = primerakTesta(p);
      if (!tp) return greska(404, 'Primerak ne postoji.');
      const { pr } = tp;
      return ok({
        primerakId: pr.primerakId, usao: pr.usao, predato: pr.predato, nacinPredaje: pr.nacinPredaje, uredjaj: pr.uredjaj,
        dogadjaji: pr.dogadjaji.map(d => ({ ...d })),
      });
    });

    // učionice i računari (spec 5.6, 7.2)
    const ucionica = (p: Record<string, string>) => this.ucionice.find(u => u.id === Number(p['id']));
    get('ucionice', () => ok(this.ucioniceInfo()));
    post('ucionice', z => {
      const cmd = this.ucionicaCmd(z.telo);
      if (!('naziv' in cmd)) return cmd;
      if (this.ucionice.length >= NAJVISE_UCIONICA) return greska(409, 'Najviše 20 učionica.');
      const isti = this.istiNaziv(cmd.naziv, null);
      if (isti) return isti;
      const u: UcionicaM = { id: Math.max(0, ...this.ucionice.map(x => x.id)) + 1, ...cmd };
      this.ucionice.push(u);
      return { status: 201, telo: this.ucioniceInfo().find(x => x.id === u.id) };
    });
    put('ucionice/:id', (z, p) => {
      const cmd = this.ucionicaCmd(z.telo);
      if (!('naziv' in cmd)) return cmd;
      const u = ucionica(p);
      if (!u) return greska(404, 'Učionica ne postoji.');
      const isti = this.istiNaziv(cmd.naziv, u.id);
      if (isti) return isti;
      const van = (m: { ucionicaId?: number; red: number; kolona: number }) => (m.red > cmd.redovi || m.kolona > cmd.kolone);
      const uToku = this.mestaUToku(u.id).filter(van).sort((a, b) => a.red - b.red || a.kolona - b.kolona)[0];
      if (uToku) return greska(409, `Van nove veličine sedi student na testu koji je u toku (Klupa ${uToku.red} · ${uToku.kolona}). Prvo ga premesti.`);
      for (const t of this.testovi.values()) {
        for (const q of t.primerci) if (q.mesto?.ucionicaId === u.id && van(q.mesto)) q.mesto = null;
      }
      this.izbaciRacunare(r => r.ucionicaId === u.id && van(r));
      Object.assign(u, cmd);
      return ok(this.ucioniceInfo().find(x => x.id === u.id));
    });
    del('ucionice/:id', (_z, p) => {
      const u = ucionica(p);
      if (!u) return greska(404, 'Učionica ne postoji.');
      if (this.ucionice.length === 1) return greska(409, 'Mora da postoji bar jedna učionica.');
      if (this.mestaUToku(u.id).length) return greska(409, 'U ovoj učionici sedi student na testu koji je u toku.');
      for (const t of this.testovi.values()) {
        for (const q of t.primerci) if (q.mesto?.ucionicaId === u.id) q.mesto = null;
      }
      this.izbaciRacunare(r => r.ucionicaId === u.id);
      this.ucionice.splice(this.ucionice.indexOf(u), 1);
      return { status: 204 };
    });
    get('ucionice/:id/racunari', (_z, p) => {
      const u = ucionica(p);
      if (!u) return greska(404, 'Učionica ne postoji.');
      return ok(this.racunari.filter(r => r.ucionicaId === u.id).sort((a, b) => a.red - b.red || a.kolona - b.kolona)
        .map(r => ({ id: r.id, red: r.red, kolona: r.kolona, opis: r.opis, naucio: r.naucio, poslednjiPut: r.poslednjiPut })));
    });
    del('ucionice/:id/racunari/:rid', (_z, p) => {
      const u = ucionica(p);
      if (!u) return greska(404, 'Učionica ne postoji.');
      const r = this.racunari.find(x => x.id === Number(p['rid']) && x.ucionicaId === u.id);
      if (!r) return greska(404, 'Računar ne postoji.');
      this.izbaciRacunare(x => x === r);
      return { status: 204 };
    });
    post('test/:id/online/racunar', saTestom((t, z) => {
      const cmd = z.telo as RacunarCmd;
      if (!/^\d{4}$/u.test(cmd.broj ?? '')) return greska(400, 'Broj računara ima četiri cifre.');
      if (t.stanje === 'ZAVRSEN') return greska(409, 'Test je završen.');
      const p = t.primerci.find(x => x.studentId === cmd.studentId);
      if (!p) return greska(404, 'Student nije na testu.');
      if (this.zahtev?.stanje !== 'CEKA' || this.zahtev.broj !== cmd.broj) {
        return greska(404, 'Nema računara sa tim brojem. Osveži stranu /test na računaru.');
      }
      this.zahtev.stanje = 'ODOBREN';
      this.racunarOdNastavnika.push(cmd);
      if (cmd.identitet !== false && p.stanje !== 'NIJE_USAO') p.identitetPotvrdjen = lokalno();
      return ok(this.konzola(t));
    }));
    patch('test/:id/online/podesavanja', saTestom((t, z) => {
      const cmd = z.telo as PodesavanjaTestaCmd;
      for (const k of Object.keys(t.podesavanja) as (keyof PodesavanjaTesta)[]) {
        const v = cmd[k];
        if (v !== null && v !== undefined) (t.podesavanja as unknown as Record<string, unknown>)[k] = v;
      }
      return ok(this.onlineTest(t));
    }));

    // rezultati, ispravke, objava (4.4)
    get('test/:id/online/rezultati', saTestom(t => ok(this.rezultati(t))));
    get('test/:id/online/primerci/:pid', saPrimerkom((t, p) => ok(this.primerakNastavnika(t, p))));
    put('test/:id/online/zadaci/:zid/rucni-poeni', saTestom((t, z, p) => {
      const zid = Number(p['zid']);
      const pr = t.primerci.find(x => Math.floor(zid / 10) === x.primerakId);
      if (!pr) return NEMA();
      pr.rucni[zid] = (z.telo as { poeni: number | null }).poeni;
      return ok(this.primerakNastavnika(t, pr));
    }));
    get('test/:id/online/odgovori', saTestom(t => ok(this.odgovori(t))));
    post('test/:id/online/ispravke', saTestom((t, z) => {
      const cmd = z.telo as IspravkaCmd;
      t.ispravke.push({ id: this.sledeciId++, varijantaId: cmd.varijantaId, polje: cmd.polje, vrsta: cmd.vrsta, vrednost: cmd.vrednost, kreirano: lokalno() });
      return ok(this.odgovori(t));
    }));
    del('test/:id/online/ispravke/:iid', saTestom((t, _z, p) => {
      t.ispravke = t.ispravke.filter(i => i.id !== Number(p['iid']));
      return ok(this.odgovori(t));
    }));
    post('test/:id/objava', (z, p) => {
      const t = test(p);
      const tacni = (z.telo as { tacni?: boolean } | null)?.tacni ?? false;
      if (t) {
        t.objavljeno = lokalno();
        t.objavaTacni = tacni;
        osvezi(t);
      } else {
        this.o.azurirajTest(Number(p['id']), { objavljeno: lokalno(), objavaTacni: tacni });
      }
      return { status: 204 };
    });
    del('test/:id/objava', (_z, p) => {
      const t = test(p);
      if (t) {
        t.objavljeno = null;
        t.objavaTacni = false;
        osvezi(t);
      } else {
        this.o.azurirajTest(Number(p['id']), { objavljeno: null, objavaTacni: false });
      }
      return { status: 204 };
    });
  }

  studentskeRute(get: Ruta, post: Ruta, put: Ruta): void {
    const naRacunaru = (t: TestM) => !t.podesavanja.samoRacunar || this.o.nacinStudenta() === 'RACUNAR';
    const student = (h: Rukovalac): Rukovalac => (z, p) => (this.o.studentPrijavljen() ? h(z, p) : greska(401, 'Potrebna je prijava.'));
    const moj = (h: (t: TestM, pr: PrimerakM, z: { telo: unknown }, p: Record<string, string>) => Odgovor): Rukovalac =>
      student((z, p) => {
        const t = this.testovi.get(Number(p['id']));
        const pr = t?.primerci.find(x => x.studentId === this.o.idStudenta());
        return t && pr && t.stanje !== 'PRIPREMA' ? h(t, pr, z, p) : NEMA();
      });

    get('public/nalog/testovi', student(() => ok([...this.testovi.values()]
      .filter(t => t.stanje === 'ULAZ' || t.stanje === 'U_TOKU')
      .flatMap(t => {
        const pr = t.primerci.find(x => x.studentId === this.o.idStudenta());
        return pr ? [{
          testId: t.testId, naziv: this.o.tipTesta(t.tipTestaId), predmet: this.o.predmet(t.predmetId), datum: t.datum,
          trajanjeMin: t.trajanjeMin, faza: this.faza(t, pr), trebaKod: t.ulazniKod !== null, samoRacunar: t.podesavanja.samoRacunar,
        }] : [];
      }))));
    post('public/nalog/testovi/:id/ulaz', moj((t, pr, z) => {
      const cmd = z.telo as UlazCmd;
      if (t.stanje === 'ZAVRSEN') return greska(409, 'Vreme je isteklo.');
      if (!naRacunaru(t)) return greska(403, SAMO_RACUNAR);
      if (t.ulazniKod !== null && cmd.kod !== t.ulazniKod) return greska(403, 'Pogrešan ulazni kod.');
      if (this.drugiUredjaj && !cmd.preuzmi) return greska(409, 'Test je otvoren na drugom uređaju.');
      this.drugiUredjaj = false;
      if (pr.stanje === 'NIJE_USAO') {
        pr.stanje = t.stanje === 'U_TOKU' ? 'RADI' : 'CEKA';
        pr.usao = lokalno();
        pr.aktivniUredjaj = this.uredjaj;
      } else if (this.tudjUredjaj(t, pr)) {
        if (!cmd.preuzmi) return greska(409, 'Test je otvoren na drugom uređaju.');
        pr.aktivniUredjaj = this.uredjaj;
        pr.promenaUredjaja += 1;
      }
      return ok(this.polaganje(t, pr));
    }));
    get('public/nalog/testovi/:id', moj((t, pr) => {
      const f = this.faza(t, pr);
      if (f !== 'PREDATO' && f !== 'ZAVRSEN' && !naRacunaru(t)) return greska(403, SAMO_RACUNAR);
      return this.tudjUredjaj(t, pr) ? greska(409, 'Test je otvoren na drugom uređaju.') : ok(this.polaganje(t, pr));
    }));
    put('public/nalog/testovi/:id/zadaci/:zid', moj((t, pr, z, p) => {
      const zid = Number(p['zid']);
      if (!ZADACI.some(x => zadatakId(pr, x.rb) === zid)) return NEMA();
      if (!naRacunaru(t)) return greska(403, SAMO_RACUNAR);
      if (this.drugiUredjaj) return greska(409, 'Test je otvoren na drugom uređaju.');
      if (pr.stanje === 'PREDAO' || pr.stanje === 'PONISTEN') return greska(409, 'Test je predat.');
      if (this.tudjUredjaj(t, pr)) return greska(409, 'Test je otvoren na drugom uređaju.');
      const rok = this.rok(t, pr);
      if (t.stanje === 'ZAVRSEN' || (rok !== null && Date.now() > rok + 10_000)) return greska(409, 'Vreme je isteklo.');
      const cmd = z.telo as CuvanjeCmd;
      if ((pr.rev[zid] ?? 0) !== cmd.rev) return greska(409, 'Zastarela izmena.');
      pr.uneto[zid] = cmd.uneto;
      pr.rev[zid] = cmd.rev + 1;
      pr.sacuvano[zid] = lokalno();
      return ok({ rev: pr.rev[zid], sacuvano: pr.sacuvano[zid] });
    }));
    post('public/nalog/testovi/:id/predaj', moj((t, pr) => {
      if (!naRacunaru(t)) return greska(403, SAMO_RACUNAR);
      if (pr.stanje !== 'RADI') return greska(409, 'Test je predat.');
      if (this.tudjUredjaj(t, pr)) return greska(409, 'Test je otvoren na drugom uređaju.');
      pr.stanje = 'PREDAO';
      pr.predato = lokalno();
      pr.nacinPredaje = 'STUDENT';
      return ok(this.polaganje(t, pr));
    }));
    post('public/nalog/testovi/:id/dogadjaj', moj((_t, pr, z) => {
      const cmd = z.telo as DogadjajCmd;
      this.dogadjaji.push({ vrsta: cmd.vrsta, trajanjeMs: cmd.trajanjeMs });
      // kao `PolaganjeOnlineTesta.dogadjaj`: trajanje samo uz VRATIO, u ms
      pr.dogadjaji.push({ vreme: lokalno(), vrsta: cmd.vrsta, detalj: cmd.vrsta === 'VRATIO' && cmd.trajanjeMs !== null ? String(cmd.trajanjeMs) : null });
      return { status: 204 };
    }));
    get('public/nalog/testovi/:id/rezultat', moj((t, pr) => (this.rezultatDozvoljen(t, pr) ? ok(this.rezultatStudenta(t, pr)) : NEMA())));
    get('public/nalog/predmeti/:id/testovi', student((_z, p) => ok([...this.testovi.values()]
      .filter(t => t.predmetId === Number(p['id']))
      .flatMap(t => {
        const pr = t.primerci.find(x => x.studentId === this.o.idStudenta());
        return pr && this.rezultatDozvoljen(t, pr) ? [{
          testId: t.testId, datum: t.datum, tipTesta: this.o.tipTesta(t.tipTestaId), poeni: this.rezultatStudenta(t, pr).poeni,
          maxPoena: MAX_POENA, polozio: null, racunaSe: t.objavljeno !== null, online: true, privremeno: t.objavljeno === null,
        }] : [];
      }))));

    // prijava računara (5.1): `zahtev` pre `:token`
    post('public/nalog/racunar/zahtev', () => {
      this.zahtev = { stanje: 'CEKA', broj: MockOnlineTestovi.BROJ_RACUNARA };
      const sada = Date.now();
      return ok({ token: MockOnlineTestovi.TOKEN_RACUNARA, broj: this.zahtev.broj, isticeMs: sada + 120_000, serverVremeMs: sada });
    });
    get('public/nalog/racunar/zahtev', () => {
      if (!this.zahtev) return ok({ stanje: 'ISTEKAO', broj: '' });
      const z = { ...this.zahtev };
      if (z.stanje === 'ODOBREN') {
        this.o.prijaviStudenta('RACUNAR');
        this.novUredjaj();
        this.zahtev = null;
      }
      return ok(z);
    });
    get('public/nalog/racunar/:token', student((_z, p) => {
      if (p['token'] !== MockOnlineTestovi.TOKEN_RACUNARA || this.zahtev?.stanje !== 'CEKA') {
        return greska(410, 'Prijava je istekla. Osveži stranu na računaru.');
      }
      const s = this.o.student(this.o.idStudenta())!;
      return ok({ broj: this.zahtev.broj, ime: s.ime, prezime: s.prezime, indeks: s.indeks });
    }));
    post('public/nalog/racunar/:token/odobri', student((_z, p) => {
      if (this.o.nacinStudenta() === 'RACUNAR') return greska(403, 'Računar se odobrava sa telefona.');
      if (p['token'] !== MockOnlineTestovi.TOKEN_RACUNARA || this.zahtev?.stanje !== 'CEKA') {
        return greska(410, 'Prijava je istekla. Osveži stranu na računaru.');
      }
      this.zahtev.stanje = 'ODOBREN';
      return { status: 204 };
    }));
  }
}
