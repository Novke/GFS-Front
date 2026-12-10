import type { StanjeOnlineTesta, TestListItem } from '../../../../core/api/testovi.models';
import type { KonzolaTesta, MestoInfo, NacinPredaje, StanjeOnline, StudentKonzole } from '../../data-access/online.models';
import { PRAG_IZLASKA_S, formatPoena, formatSata, jeVanTestaSada, vremeIzIso } from '../../data-access/online.pravila';
import { KarticaPodaci, redKartice, slovaTestova } from '../kartica-mesta/tekstovi-kartice';
import { GraniceUcionice, indeksCeka, jeUsao, kljucMesta, mestoUUcionici, nazivMesta, skladiste } from '../ucionica/ucionica.model';

/*
 * Čista pravila strane „Učionica uživo“ (`/testovi/ucionica`): koji online testovi se prate, spajanje konzola više testova po
 * studentu, kratki nazivi testova, mesta sa servera (vodeći i ciljni primerak, sukob na istom mestu, kandidati „Dodaj ko je ovde“,
 * spec 8.3 i 8.6) i potvrda indeksa na svim testovima.
 */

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
 * Oznaka testa u Učionici jednog testa i u porukama konzole (spec 8.: ista kao u Učionici uživo): kratak naziv **tipa** testa
 * („1. kolokvijum – teorija“ -> „Teorija“). Bez tipa uzima deo naziva konzole pre prvog „ · “, jer strana šalje
 * „{tip} · {predmet} · {grupa}“, a ceo taj naziv bi dao „Teorija · Uvod u…“.
 */
export function oznakaTesta(tipTesta: string, naziv: string): string {
  return kratakNaziv(tipTesta.trim() || naziv.split(' · ')[0]);
}

/** Test za `kratkiNazivi`: `pocetak` je početak smene (`pocetakSmene`), `null` ili bez njega dok konzola nije stigla. */
export type TestZaOznaku = Pick<TestUcionice, 'testId' | 'naziv' | 'grupa'> & { pocetak?: string | null };

/**
 * Kratki nazivi (oznake) praćenih testova (spec 8.). Kad se kratki nazivi poklope, svaki iz te grupe dobija vreme početka smene
 * `HH:mm` („Teorija 10:10“, „Teorija 11:40“), ali samo kad ga svi u grupi imaju i vremena su različita. Inače (vreme još nije poznato,
 * isto vreme) važi staro pravilo za celu grupu: ceo naziv („1. kolokvijum – zadaci“), ako se i on poklapa grupa, pa id, da se redovi
 * na kartici uvek razlikuju.
 */
export function kratkiNazivi(testovi: readonly TestZaOznaku[]): Map<number, string> {
  const jedinstveni = (lista: { t: TestZaOznaku; k: string }[], dalje: (x: (typeof lista)[number]) => string) =>
    lista.map(x => ({ t: x.t, k: lista.filter(y => y.k === x.k).length > 1 ? dalje(x) : x.k }));
  let n = testovi.map(t => ({ t, k: kratakNaziv(t.naziv) }));
  n = n.map(x => {
    const isti = n.filter(y => y.k === x.k);
    if (isti.length < 2) return x;
    const vremena = isti.map(y => vremeIzIso(y.t.pocetak));
    if (vremena.some(v => !v) || new Set(vremena).size !== vremena.length) return x;
    return { t: x.t, k: `${x.k} ${vremeIzIso(x.t.pocetak)}` };
  });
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
  /** mesto primerka u smeni (`StudentKonzole.mesto`); `null` bez mesta ili od starije konzole */
  mesto: MestoInfo | null;
  /** kada je smena zatvorena (ISO, `konzola.smena.zatvorena`); `null` = smena je otvorena */
  zatvorena: string | null;
  /** početak smene (ISO): „Pokreni“, a pre njega otvaranje ulaza (`pocetakSmene`) */
  pocetak: string | null;
  primerakId: number;
  /** kako je predat (`null` dok nije predat ili od starije konzole) */
  nacinPredaje: NacinPredaje | null;
  /** test je završen (`KonzolaTesta.stanje === 'ZAVRSEN'`): sukob na istom mestu ga stavlja iza nezavršenih */
  zavrsenTest: boolean;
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

/** Početak smene testa (ISO): `smena.pokrenuta`, a pre „Pokreni“ `smena.ulazOtvoren`; `null` bez konzole ili pre otvaranja ulaza. */
export function pocetakSmene(k?: Pick<KonzolaTesta, 'smena'> | null): string | null {
  return k?.smena.pokrenuta ?? k?.smena.ulazOtvoren ?? null;
}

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
        smenaZatvorena: !!k.smena.zatvorena, maxPoena: k.maxPoena, rokMs: s.rokMs ?? k.smena.rokMs, mesto: s.mesto ?? null,
        zatvorena: k.smena.zatvorena, pocetak: pocetakSmene(k), primerakId: s.primerakId, nacinPredaje: s.nacinPredaje ?? null,
        zavrsenTest: k.stanje === 'ZAVRSEN',
      });
      st.usao ||= jeUsao(s);
      st.napustanja += s.napustanja;
      st.napustanjaSekundi += s.napustanjaSekundi;
    }
  }
  return [...poId.values()].sort((a, b) => a.prezime.localeCompare(b.prezime, 'sr') || a.ime.localeCompare(b.ime, 'sr')
    || a.studentId - b.studentId);
}

/** Novije `postavljeno` prvo; red bez mesta je poslednji (ISO istog oblika se poredi kao tekst). */
function porediPostavljeno(a: MestoInfo | null, b: MestoInfo | null): number {
  if (a?.postavljeno === b?.postavljeno) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.postavljeno > b.postavljeno ? -1 : 1;
}

const otvorena = (r: Pick<RedTesta, 'zatvorena'>): boolean => r.zatvorena === null;

/** Nivo vodećeg primerka: 0 ušao sa otvorenom smenom, 1 otvorena smena, 2 zatvorena smena. */
function nivoVodeceg(r: RedTesta): number {
  if (!otvorena(r)) return 2;
  return jeUsao(r.s) ? 0 : 1;
}

/**
 * Vodeći primerak studenta (spec 8.3): određuje kartica i mesto. Nivoi: primerak u koji je ušao, sa otvorenom smenom; pa primerak sa
 * otvorenom smenom; pa primerak sa poslednje zatvorenom smenom. U istom nivou novije `mesto.postavljeno` (bez mesta poslednji), pa
 * manji id primerka. `null` samo kad student nema nijedan red.
 */
export function vodeciRed(st: Pick<StudentUcionice, 'redovi'>): RedTesta | null {
  let najbolji: RedTesta | null = null;
  for (const r of st.redovi) {
    if (!najbolji) {
      najbolji = r;
      continue;
    }
    const a = nivoVodeceg(r);
    const b = nivoVodeceg(najbolji);
    const razlika = a - b
      || (a === 2 ? porediOpadajuce(r.zatvorena, najbolji.zatvorena) : 0)
      || porediPostavljeno(r.mesto, najbolji.mesto)
      || r.primerakId - najbolji.primerakId;
    if (razlika < 0) najbolji = r;
  }
  return najbolji;
}

/** Novije ISO prvo (`null` poslednje). */
function porediOpadajuce(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a > b ? -1 : 1;
}

/** Mesto studenta = mesto vodećeg primerka (spec 8.3); `null` kad ga nema, i kad ga ima neki drugi (stariji) primerak. */
export function mestoStudenta(st: Pick<StudentUcionice, 'redovi'>): MestoInfo | null {
  return vodeciRed(st)?.mesto ?? null;
}

/**
 * Ciljni primerak poziva (smeštanje, „Premesti…“, „Dodaj ko je ovde“; spec 8.3): uvek primerak u koji je student ušao. Nivoi: otvorena
 * smena, test traži potvrdu i indeks nije potvrđen; pa otvorena smena; pa bilo koji ušao. U istom nivou manji id primerka (isto na
 * svakom uređaju). `null` kad nije ušao ni u jedan test.
 */
export function ciljniRed(st: Pick<StudentUcionice, 'redovi'>): RedTesta | null {
  const nivo = (r: RedTesta) => (!otvorena(r) ? 2 : r.potvrdaIdentiteta && indeksCeka(r.s) ? 0 : 1);
  const usli = st.redovi.filter(r => jeUsao(r.s));
  return usli.sort((a, b) => nivo(a) - nivo(b) || a.primerakId - b.primerakId)[0] ?? null;
}

/** Studenti na jednom mestu učionice: `prikazan` je na kartici, `ostali` u „Na ovom mestu je i“ (kartica nosi „+{ostali.length}“). */
export interface NaMestu {
  prikazan: StudentUcionice;
  ostali: StudentUcionice[];
}

/**
 * Mesta jedne učionice (ključ `kljucMesta`): samo studenti čiji je vodeći primerak u njoj, unutar veličine koju prikaz zna (spec 8.3; van
 * nje je student „bez mesta“, `bezMesta`). Sukob na istom mestu: prikazan je onaj sa najnovijim `postavljeno` među studentima čiji vodeći
 * test nije završen; ako takvih nema, najnovije `postavljeno` uopšte; isto vreme: manji id primerka. Ostali su istim redom.
 */
export function mestaUcionice(studenti: readonly StudentUcionice[], ucionica: GraniceUcionice): Map<string, NaMestu> {
  const poMestu = new Map<string, { st: StudentUcionice; r: RedTesta & { mesto: MestoInfo } }[]>();
  for (const st of studenti) {
    const r = vodeciRed(st);
    if (!r?.mesto || !mestoUUcionici(r.mesto, ucionica)) continue;
    const kljuc = kljucMesta(r.mesto.red, r.mesto.kolona);
    const lista = poMestu.get(kljuc) ?? [];
    lista.push({ st, r: r as RedTesta & { mesto: MestoInfo } });
    poMestu.set(kljuc, lista);
  }
  const ishod = new Map<string, NaMestu>();
  for (const [kljuc, lista] of poMestu) {
    const redom = lista.sort((a, b) => Number(a.r.zavrsenTest) - Number(b.r.zavrsenTest)
      || porediPostavljeno(a.r.mesto, b.r.mesto) || a.r.primerakId - b.r.primerakId);
    ishod.set(kljuc, { prikazan: redom[0].st, ostali: redom.slice(1).map(x => x.st) });
  }
  return ishod;
}

/** Mesto vodećeg primerka je u izabranoj učionici, ali van veličine koju prikaz zna (prikaz ga vodi kao „bez mesta“, spec 8.2). */
function vanVelicine(m: MestoInfo, ucionica: GraniceUcionice): boolean {
  return m.ucionicaId === ucionica.id && !mestoUUcionici(m, ucionica);
}

/**
 * Traka „Nisu raspoređeni“ i ponuda „Gde sedi?“ (spec 8.3): ušli studenti čiji vodeći primerak nema mesto ni u jednoj učionici, ili ga ima
 * u izabranoj učionici van njene veličine (spec 8.2: npr. drugi uređaj je povećao učionicu, a ovaj još zna staru veličinu). Ko sedi u
 * drugoj učionici nije ovde (`uDrugojUcionici`); veličina druge učionice se ovde ne proverava.
 */
export function bezMesta(studenti: readonly StudentUcionice[], ucionica: GraniceUcionice): StudentUcionice[] {
  return studenti.filter(st => {
    if (!st.usao) return false;
    const m = mestoStudenta(st);
    return m === null || vanVelicine(m, ucionica);
  });
}

/** Studenti čiji vodeći primerak sedi u nekoj drugoj učionici, po id-u učionice (za „U učionici „{naziv}“: {N}“ ispod trake). */
export function uDrugojUcionici(studenti: readonly StudentUcionice[], ucionicaId: number): Map<number, StudentUcionice[]> {
  const ishod = new Map<number, StudentUcionice[]>();
  for (const st of studenti) {
    const m = mestoStudenta(st);
    if (!m || m.ucionicaId === ucionicaId) continue;
    ishod.set(m.ucionicaId, [...(ishod.get(m.ucionicaId) ?? []), st]);
  }
  return ishod;
}

/** Kandidati dijaloga „Dodaj ko je ovde“ (spec 8.6). */
export interface KandidatiZaMesto {
  /** ušli bez mesta: prvo redom ponude „Gde sedi?“, pa po prezimenu i imenu */
  bezMesta: StudentUcionice[];
  /** ušli koji sede u drugoj učionici (po prezimenu i imenu), sa nazivom te učionice */
  drugaUcionica: { student: StudentUcionice; ucionica: string }[];
}

const poImenu = (a: StudentUcionice, b: StudentUcionice): number =>
  a.prezime.localeCompare(b.prezime, 'sr') || a.ime.localeCompare(b.ime, 'sr') || a.studentId - b.studentId;

/**
 * Kandidati za prazno mesto učionice `ucionica`: samo ušli studenti; ko već sedi u ovoj učionici nije kandidat (on je na svojoj kartici),
 * a ko je u njoj van veličine koju prikaz zna je među studentima bez mesta (`bezMesta`). `redPonude`: `studentId` redom ponude „Gde sedi?“
 * (oni idu prvi među studentima bez mesta).
 */
export function kandidatiZaMesto(studenti: readonly StudentUcionice[], ucionica: GraniceUcionice, redPonude: readonly number[]): KandidatiZaMesto {
  const mestoUPonudi = (st: StudentUcionice) => {
    const i = redPonude.indexOf(st.studentId);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const bez = bezMesta(studenti, ucionica).sort((a, b) => mestoUPonudi(a) - mestoUPonudi(b) || poImenu(a, b));
  const druga = studenti
    .filter(st => st.usao)
    .map(st => ({ student: st, mesto: mestoStudenta(st) }))
    .filter((x): x is { student: StudentUcionice; mesto: MestoInfo } => !!x.mesto && x.mesto.ucionicaId !== ucionica.id)
    .sort((a, b) => poImenu(a.student, b.student))
    .map(x => ({ student: x.student, ucionica: x.mesto.ucionica }));
  return { bezMesta: bez, drugaUcionica: druga };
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
    case 'NIJE_USAO': return ['nije ušao'];
    case 'PONISTEN': return ['poništen'];
    case 'CEKA': return ['čeka početak'];
    case 'RADI': return [`${s.popunjeno}/${s.ukupnoPolja}`, vreme];
    case 'PREDAO': return ['predao', s.poeni !== null ? `${formatPoena(s.poeni)}/${formatPoena(r.maxPoena)}` : `${s.popunjeno}/${s.ukupnoPolja}`];
  }
}

/** Ima li red ijednu radnju u meniju kartice (po testu). */
export function imaRadnji(r: RedTesta): boolean {
  return usaoU(r.s) && r.s.stanje !== 'PONISTEN';
}

/**
 * Podaci kompaktne kartice (most između modela i `kartica-mesta`, spec 8.4). `jos` = broj ostalih na istom mestu (`NaMestu.ostali`);
 * `oznake` i `slova` po testu (test bez njih: kratak naziv reda i njegovo prvo slovo); `sadaMs` je sat servera (vreme do roka, koliko
 * je sada napolju). Identitet: `ceka` kad bar jedan test čeka potvrdu (`ciljeviPotvrde`); `potvrdjen` kad je indeks potvrđen na bar
 * jednom testu koji traži potvrdu i na kome je student ušao (sa najranijim vremenom potvrde; poništen primerak se ne računa, kao u
 * `stanjeIndeksa`); inače `nista`.
 */
export function karticaPodaci(
  st: StudentUcionice,
  mesto: { red: number; kolona: number },
  jos: number,
  oznake: ReadonlyMap<number, string>,
  slova: ReadonlyMap<number, string>,
  sadaMs: number,
): KarticaPodaci {
  const potvrde = st.redovi.filter(r => r.potvrdaIdentiteta && jeUsao(r.s) && r.s.identitetPotvrdjen)
    .map(r => r.s.identitetPotvrdjen as string).sort();
  const identitet = ciljeviPotvrde(st).length ? 'ceka' : potvrde.length ? 'potvrdjen' : 'nista';
  const redovi = st.redovi.map(r => {
    const napolju = r.s.napoljuOdMs != null ? formatSata(sadaMs - r.s.napoljuOdMs) : null;
    const vreme = r.s.stanje === 'RADI' && r.rokMs !== null ? formatSata(r.rokMs - sadaMs) : '';
    const slovo = slova.get(r.testId) ?? slovaTestova([{ testId: r.testId, kratak: r.kratak, pocetak: null }]).get(r.testId) ?? '?';
    return redKartice(r, oznake.get(r.testId) ?? r.kratak, slovo, napolju, vreme);
  });
  return {
    studentId: st.studentId, ime: `${st.prezime} ${st.ime}`, imeRecenica: `${st.ime} ${st.prezime}`, indeks: st.indeks, grupa: grupeStudenta(st),
    klupa: nazivMesta(mesto.red, mesto.kolona), klupaKratko: `${mesto.red} · ${mesto.kolona}`, jos, identitet,
    potvrdjenU: identitet === 'potvrdjen' ? vremeIzIso(potvrde[0]) : null, van: vanSada(st), dugoNapolju: napoljuUkupno(st), redovi,
  };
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
  /** test je završen (`KonzolaTesta.stanje === 'ZAVRSEN'`): u traci punog ekrana ide na kraj kao „{oznaka}: završen“ */
  zavrsen: boolean;
}

export function zbirTesta(testId: number, kratak: string, k: KonzolaTesta): ZbirTesta {
  return {
    testId, kratak, usli: k.usli, predalo: k.predalo, ukupno: k.ukupno, cekajuPotvrdu: k.cekajuPotvrdu,
    potvrdaIdentiteta: k.potvrdaIdentiteta, izlazili: k.studenti.filter(s => s.napustanja > 0).length, zavrsen: k.stanje === 'ZAVRSEN',
  };
}
