import { oblik, sRecju } from '../../../shared/util/mnozina';
import type {
  FazaTesta, PolaganjeStudenta, PoljeTesta, RezultatTestaKratko, TestNaNalogu, UnetoPolja, ZadatakTesta,
} from './testovi-studenta.models';

/*
 * Čista pravila online testa na nalogu studenta (bez Angular-a i HTTP-a): popunjenost, sat, ponavljanje čuvanja, kopija
 * nesačuvanog u `sessionStorage`. Front ne ocenjuje: nema povratne informacije tačno/netačno (plan, odstupanja).
 */

/** Zadržavanje pre automatskog čuvanja zadatka (plan 6: ~800 ms). */
export const ZADRZAVANJE_CUVANJA_MS = 800;
/** Čekaonica pita na 5 s (spec 17), kartica testa na Početnoj i Času na 20 s. */
export const CEKAONICA_MS = 5_000;
export const KARTICA_TESTA_MS = 20_000;
/** Na RACUNAR sesiji se ekran „Predato“ sam odjavljuje posle 2 min (spec 11). */
export const SAMOSTALNA_ODJAVA_MS = 120_000;
/** Server prima izmenu do 10 s posle roka (spec 12); posle toga front čita stanje. */
export const POSLE_ROKA_MS = 11_000;
/**
 * Čuvanje i čitanje stanja tokom testa bez odgovora ovoliko je isto što i server koji ne odgovara (hibernacija mašine:
 * veza ne puca nego stoji): obaveštenje i uobičajeno ponavljanje. Zakasneli original je bezopasan: čitanje ništa ne menja,
 * a čuvanje nosi `rev` (server zaključava primerak i odbija drugi sa istim `rev` kao „Zastarela izmena.“, posle čega se
 * stanje čita i šalje poslednje uneto).
 */
export const ZAHTEV_ISTICE_MS = 15_000;
/**
 * Tokom testa (vidljiva kartica) stanje se čita najviše jednom u 30 s, uz rasipanje do 5 s da ceo razred ne pita u istoj
 * sekundi: rok pomeren posle zastoja servera (nadoknada) ili produženjem nastavnika stiže i studentu koji ništa ne kuca.
 */
export const OSVEZAVANJE_TESTA_MS = 30_000;
export const RASIPANJE_OSVEZAVANJA_MS = 5_000;

/**
 * Upozorenje posle izlaska sa testa (prozor u pozadini ili druga aplikacija): „Izašao si sa testa…“ ostaje dok ga student ne
 * zatvori („U redu“) ili najduže `UPOZORENJE_IZLASKA_MS`; za izlazak kraći od `NAJKRACI_IZLAZAK_MS` (treptaj) ga nema.
 * Događaj NAPUSTIO/VRATIO se šalje i za kratke izlaske.
 */
export const NAJKRACI_IZLAZAK_MS = 1_000;
export const UPOZORENJE_IZLASKA_MS = 8_000;
export const PORUKA_IZLASKA = 'Izašao si sa testa. Nastavnik vidi svaki izlazak i koliko je trajao.';

export function upozoriPosleIzlaska(faza: FazaTesta | null, trajanjeMs: number): boolean {
  return faza === 'U_TOKU' && trajanjeMs >= NAJKRACI_IZLAZAK_MS;
}

/** Ponavljanje posle greške mreže ili 429: 2, 4, 8, pa najviše 15 s. */
export function odlaganjePonovo(pokusaj: number): number {
  return Math.min(15_000, 2_000 * 2 ** Math.max(0, pokusaj - 1));
}

/** Server se ne vidi (prekid mreže, 502/503/504 dok backend ili mašina ne rade, ostale 5xx); 429 znači da server radi. */
export function serverNedostupan(status: number): boolean {
  return status === 0 || status >= 500;
}

/** Polje je popunjeno kad tekst nije prazan, odnosno kad je izabrana bar jedna opcija. */
export function popunjenoPolje(p: Pick<PoljeTesta, 'tip'>, v: UnetoPolja | undefined | null): boolean {
  if (p.tip === 'BROJ' || p.tip === 'TEKST') return typeof v === 'string' && v.trim().length > 0;
  if (p.tip === 'JEDAN_TACAN') return typeof v === 'number' || (Array.isArray(v) && v.length > 0);
  return Array.isArray(v) && v.length > 0;
}

export type Popunjenost = 'prazno' | 'zapoceto' | 'popunjeno';

/** Oznaka zadatka u spisku: prazno, započeto, popunjeno (zadatak bez polja je uvek „prazno“: radi se na papiru). */
export function popunjenost(z: Pick<ZadatakTesta, 'polja'>, uneto: Record<string, UnetoPolja> | null | undefined): Popunjenost {
  const n = z.polja.filter(p => popunjenoPolje(p, uneto?.[p.kljuc])).length;
  return n === 0 ? 'prazno' : n === z.polja.length ? 'popunjeno' : 'zapoceto';
}

/** Broj praznih polja na celom testu (za „Predaj“). */
export function praznihPolja(zadaci: readonly Pick<ZadatakTesta, 'polja' | 'zadatakId'>[], uneto: (zadatakId: number) => Record<string, UnetoPolja> | null): number {
  return zadaci.reduce((z, t) => z + t.polja.filter(p => !popunjenoPolje(p, uneto(t.zadatakId)?.[p.kljuc])).length, 0);
}

/** Jednakost dva unosa (redosled ključeva nebitan; liste po redu). */
export function istiUnos(a: Record<string, UnetoPolja> | null | undefined, b: Record<string, UnetoPolja> | null | undefined): boolean {
  const ka = Object.keys(a ?? {}).filter(k => !prazno(a![k]));
  const kb = Object.keys(b ?? {}).filter(k => !prazno(b![k]));
  if (ka.length !== kb.length) return false;
  return ka.every(k => JSON.stringify(a![k]) === JSON.stringify(b?.[k]));
}

function prazno(v: UnetoPolja | undefined): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

/** Pomak serverskog sata: `serverVremeMs - sada` u trenutku prijema (pozitivan kad server žuri). */
export function pomakSata(serverVremeMs: number, sada: number): number {
  return serverVremeMs - sada;
}

/** Preostalo vreme do roka po serverskom satu; `null` bez roka, nikad negativno. */
export function preostaloMs(rokMs: number | null, pomak: number, sada: number): number | null {
  return rokMs === null ? null : Math.max(0, rokMs - (sada + pomak));
}

/** `31:12`, `1:05:09`; `0:00` na isteku. */
export function formatSata(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Vreme iz serverskog `LocalDateTime` (`2026-12-09T10:41:07.123`) kao `10:41:07` (ili `10:41` bez sekundi). */
export function vremeIzIso(iso: string | null | undefined, saSekundama = true): string {
  const m = /T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(iso ?? '');
  if (!m) return '';
  return saSekundama ? `${m[1]}:${m[2]}:${m[3] ?? '00'}` : `${m[1]}:${m[2]}`;
}

/** Ključ kopije nesačuvanog odgovora u `sessionStorage` (po testu i zadatku). */
export function kljucKopije(testId: number, zadatakId: number): string {
  return `gfs-test-${testId}-${zadatakId}`;
}

/** Faza u kojoj strana pokazuje zadatke. */
export function radi(f: FazaTesta | undefined): boolean {
  return f === 'U_TOKU';
}

/** Tekst faze na kartici testa. */
export function opisFaze(f: FazaTesta): string {
  switch (f) {
    case 'ULAZ': return 'Ulaz je otvoren';
    case 'CEKANJE': return 'Čeka se početak';
    case 'U_TOKU': return 'Test je u toku';
    case 'PREDATO': return 'Predato';
    case 'ZAVRSEN': return 'Završen';
  }
}

/** Poeni sa najviše dve decimale, zarez kao decimalni znak: `5`, `2,5`, `0,33`. */
export function formatPoena(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  return String(Math.round(p * 100) / 100).replace('.', ',');
}

/** Procenat osvojenih poena, zaokružen na ceo broj; `null` kad poena nema ili je maksimum 0 (nikad NaN). */
export function procenat(poeni: number | null | undefined, maxPoena: number | null | undefined): number | null {
  if (poeni === null || poeni === undefined || !Number.isFinite(poeni) || !maxPoena || !Number.isFinite(maxPoena) || maxPoena <= 0) {
    return null;
  }
  return Math.round((poeni / maxPoena) * 100);
}

/** „20 od 20 · 100 %“ (bez procenta kad ga nema). */
export function zbirSaProcentom(poeni: number | null | undefined, maxPoena: number): string {
  const pr = procenat(poeni, maxPoena);
  return `${formatPoena(poeni)} od ${formatPoena(maxPoena)}` + (pr === null ? '' : ` · ${pr} %`);
}

/** Isti dan (datum testa je `YYYY-MM-DD`, ponekad sa vremenom). */
function istiDan(a: string, b: string): boolean {
  return a.slice(0, 10) === b.slice(0, 10);
}

/**
 * Ostali online testovi istog dana iz istog predmeta čiji je rezultat dostupan (iz `GET predmeti/{id}/testovi`, koji vraća samo
 * dozvoljene rezultate), bez trenutnog, redom kako su rađeni.
 */
export function ostaliRezultatiDana(testId: number, datum: string, rezultati: RezultatTestaKratko[]): RezultatTestaKratko[] {
  return rezultati.filter(r => r.online && r.testId !== testId && istiDan(r.datum, datum)).sort((a, b) => a.testId - b.testId);
}

/** Ima li tog dana iz tog predmeta test sa otvorenom smenom čiji rezultat (još) nije dostupan: tada nema ukupnog zbira. */
export function cekaJosRezultata(testId: number, predmet: string, datum: string, testovi: TestNaNalogu[], dostupni: number[]): boolean {
  return testovi.some(t => t.testId !== testId && t.predmet === predmet && istiDan(t.datum, datum) && !dostupni.includes(t.testId));
}

/** Ukupno za dan: samo kad je više testova i svi imaju poene (inače `null`). */
export function ukupnoDana(stavke: { poeni: number | null; maxPoena: number }[]): { poeni: number; maxPoena: number } | null {
  if (stavke.length < 2 || stavke.some(s => s.poeni === null || !Number.isFinite(s.poeni))) return null;
  const zbir = (f: (s: { poeni: number | null; maxPoena: number }) => number) => Math.round(stavke.reduce((z, s) => z + f(s), 0) * 100) / 100;
  return { poeni: zbir(s => s.poeni ?? 0), maxPoena: zbir(s => s.maxPoena) };
}

// ------------------------------------------------------------------------------- računar u učionici: samo test (9.12.2026)

/** Strana izbora testa na računaru (`student/test`) pita spisak testova na ovoliko (dok nijedan nije otvoren, i dok student bira). */
export const IZBOR_TESTA_MS = 5_000;

/** Tekst kad računar nema otvoren test. */
export const NEMA_OTVORENOG_TESTA = 'Nemaš otvoren test. Sačekaj da nastavnik otvori ulaz.';

/** Više nepredatih otvorenih testova: računar ne ulazi sam ni u jedan, student bira na strani izbora (`student/test`). */
export const IZBOR_TESTA = 'izbor';

type TestZaIzbor = Pick<TestNaNalogu, 'testId' | 'faza'>;

const nepredat = (t: Pick<TestNaNalogu, 'faza'>) => t.faza === 'ULAZ' || t.faza === 'CEKANJE' || t.faza === 'U_TOKU';
const najmanjiId = (testovi: readonly TestZaIzbor[]) => (testovi.length ? Math.min(...testovi.map(t => t.testId)) : null);

/**
 * Test u koji računar (sesija RACUNAR) ulazi sam. Test koji studentu već **teče** ima apsolutnu prednost (čekaonica ga nikad ne
 * pobeđuje); inače jedini nepredat; kad ih je više {@link IZBOR_TESTA} (22.12.2026: računar je sam ulazio u čekaonicu starog
 * testa, a do pokrenutog se moglo samo kucanjem adrese). Bez nepredatog: `null`.
 */
export function testZaUlazNaRacunaru(testovi: readonly TestZaIzbor[]): number | typeof IZBOR_TESTA | null {
  const teku = testovi.filter(t => t.faza === 'U_TOKU');
  if (teku.length) return najmanjiId(teku);
  const otvoreni = testovi.filter(nepredat);
  return otvoreni.length > 1 ? IZBOR_TESTA : najmanjiId(otvoreni);
}

/**
 * Posle predaje (9.12.2026): kuda strana „Predato“ prelazi sama, iz spiska otvorenih (`GET testovi`), bez trenutnog. Računar po
 * istom pravilu kao izbor testa ({@link testZaUlazNaRacunaru}; test koji teče na drugom uređaju se ovde nastavlja), pa uz više
 * preostalih na izbor. Telefon bez testova „samo na računaru“ (u njih ne može): test koji teče, pa čekaonica, pa otvoren ulaz,
 * najmanji id. Ne zavisi od `sledeci` servera: server pre 9.12. bira najmanji id i kad mu ulaz nije otvoren, pa
 * je otvoren test ostajao iza „Sledi: … Sačekaj da nastavnik otvori ulaz“.
 */
export function drugiTestZaUlaz(testovi: readonly Pick<TestNaNalogu, 'testId' | 'faza' | 'samoRacunar'>[], trenutniId: number,
  racunar: boolean): number | typeof IZBOR_TESTA | null {
  const drugi = testovi.filter(t => t.testId !== trenutniId && (racunar || !t.samoRacunar));
  if (racunar) return testZaUlazNaRacunaru(drugi);
  const saFazom = (faza: FazaTesta) => najmanjiId(drugi.filter(t => t.faza === faza));
  return saFazom('U_TOKU') ?? saFazom('CEKANJE') ?? saFazom('ULAZ');
}

/** Ima li student, osim ovog, još nepredatih otvorenih testova (čekaonica ih tada pokazuje). */
export function imaDrugihTestova(testovi: readonly TestZaIzbor[], trenutniId: number): boolean {
  return testovi.some(t => t.testId !== trenutniId && nepredat(t));
}

/** Stanje testa na izboru. Bez `pokrenut` (stariji server) se ne zna da li otvoren test čeka „Pokreni“. */
export function stanjeNaIzboru(t: Pick<TestNaNalogu, 'faza' | 'pokrenut'>): string {
  switch (t.faza) {
    case 'ULAZ': return t.pokrenut === undefined ? 'Ulaz je otvoren' : t.pokrenut ? 'Možeš da počneš' : 'Čeka početak';
    case 'CEKANJE': return 'Čeka početak';
    case 'U_TOKU': return 'U toku';
    default: return 'Predat';
  }
}

/** Dugme testa na izboru: samo pokrenut test može da počne; uz stariji server ulaz ostaje moguć. */
export function dugmeNaIzboru(t: Pick<TestNaNalogu, 'faza' | 'pokrenut'>): 'Počni' | 'Uđi' | null {
  if (t.faza !== 'ULAZ' || t.pokrenut === false) return null;
  return t.pokrenut ? 'Počni' : 'Uđi';
}

/** Naslov potvrde pre odjave dok čeka još jedan test istog dana (`sledeci`). */
export function josTestNaslov(naziv: string): string {
  return `Imaš još test: ${naziv}`;
}
export const JOS_TEST_TEKST = 'Ne odjavljuj se. Ova strana sama prelazi na taj test čim nastavnik otvori ulaz.';

/**
 * Kuda računar ide sa strane izbora: test za ulaz ili izbor ({@link testZaUlazNaRacunaru}); kad su svi predati (smena još
 * traje), poslednji predat (najveći id), da se vidi rezultat i da teče sama odjava. `null`: nijedan test nije otvoren.
 */
export function testNaRacunaru(testovi: readonly TestZaIzbor[]): number | typeof IZBOR_TESTA | null {
  const ulaz = testZaUlazNaRacunaru(testovi);
  if (ulaz !== null) return ulaz;
  const predati = testovi.filter(t => t.faza === 'PREDATO' || t.faza === 'ZAVRSEN').map(t => t.testId);
  return predati.length ? Math.max(...predati) : null;
}

/**
 * Strana testa na računaru ulazi sama (jednom po testu): sesija RACUNAR, faza ULAZ, test je **jedini** nepredat na spisku otvorenih
 * i ne traži ulazni kod (kod se kuca ručno). Tako konzola odmah vidi da je student ušao.
 */
export function udjiSamNaRacunaru(p: Pick<PolaganjeStudenta, 'testId' | 'faza' | 'racunar'> | null,
  testovi: readonly Pick<TestNaNalogu, 'testId' | 'faza' | 'trebaKod'>[], vecProbao: boolean): boolean {
  if (!p?.racunar || p.faza !== 'ULAZ' || vecProbao || testZaUlazNaRacunaru(testovi) !== p.testId) return false;
  return !testovi.some(t => t.testId === p.testId && t.trebaKod);
}

/**
 * Sama odjava računara posle testa (2 min) sme da krene: sesija RACUNAR, test je predat ili završen, ne čeka se potvrda indeksa,
 * nema sledećeg nepredatog testa istog dana (`sledeci`, i kad mu ulaz još nije otvoren) i dozvoljen rezultat je već na ekranu.
 */
export function samaOdjavaKrece(p: Pick<PolaganjeStudenta, 'racunar' | 'faza' | 'sledeci' | 'rezultatDostupan'> | null,
  cekaPotvrdu: boolean, rezultatNaEkranu: boolean): boolean {
  if (!p?.racunar || (p.faza !== 'PREDATO' && p.faza !== 'ZAVRSEN')) return false;
  if (cekaPotvrdu || p.sledeci) return false;
  return !(p.faza === 'PREDATO' && p.rezultatDostupan && !rezultatNaEkranu);
}

// -------------------------------------------------------------------------- prekid servera: istinita stanja slanja (17.12.2026)
//
// „Sačuvano na ovom računaru“ znači samo lokalno (memorija + `sessionStorage`), „poslato“ znači da je server potvrdio.

/** Tekst ispod zadatka kad čuvanje ne uspe zbog mreže ili servera (`status` `greska`; ostale greške imaju svoju poruku). */
export const PORUKA_NIJE_SACUVANO = 'Nije sačuvano. Proveri internet; pokušavam ponovo.';
/** Predaja odbijena jer neki zadatak još nije poslat. */
export const PORUKA_PREDAJA_CEKA = 'Neki odgovori još nisu poslati. Sačekaj da se pošalju, pa predaj ponovo.';

export type StatusSlanja = 'cisto' | 'ceka' | 'cuva' | 'greska';

export interface StanjeSlanja {
  status: StatusSlanja;
  poruka: string | null;
  sacuvano: string | null;
}

/** Zadatak čeka vezu: server ne odgovara, a odgovor je samo lokalan (ostale greške se prikazuju kao i pre). */
export function zadatakCekaVezu(nedostupan: boolean, z: Pick<StanjeSlanja, 'status' | 'poruka'> | undefined): boolean {
  if (!nedostupan || !z) return false;
  return z.status === 'ceka' || z.status === 'cuva' || (z.status === 'greska' && z.poruka === PORUKA_NIJE_SACUVANO);
}

export const tekstCekaVezu = (naRacunaru: boolean) =>
  `Sačuvano ${naRacunaru ? 'na ovom računaru' : 'na ovom uređaju'}; šalje se kad se veza vrati.`;

/** Tekst ispod zadatka (`data-cuvanje`); `greska` je crvena, ostalo tiho. */
export function tekstSlanja(nedostupan: boolean, z: StanjeSlanja, naRacunaru = true): { tekst: string; greska: boolean } {
  if (zadatakCekaVezu(nedostupan, z)) return { tekst: tekstCekaVezu(naRacunaru), greska: false };
  switch (z.status) {
    case 'ceka':
    case 'cuva':
      return { tekst: 'Šaljem…', greska: false };
    case 'greska':
      return { tekst: z.poruka ?? 'Nije sačuvano.', greska: true };
    default:
      return { tekst: z.sacuvano ? `Poslato ${vremeIzIso(z.sacuvano)}` : 'Još ništa nije uneto.', greska: false };
  }
}

export type OznakaSpiska = Popunjenost | 'ceka';

/** Oznaka u spisku zadataka: „čeka slanje“ ima prednost nad urađen/započet. */
export function oznakaSpiska(p: Popunjenost, cekaVezu: boolean): OznakaSpiska {
  return cekaVezu ? 'ceka' : p;
}

export function tekstOznakeSpiska(o: OznakaSpiska): string {
  switch (o) {
    case 'ceka': return 'čeka slanje';
    case 'popunjeno': return 'urađen';
    case 'zapoceto': return 'započet';
    default: return 'prazan';
  }
}

/** „1 zadatak“, „2 zadatka“, „5 zadataka“, „21 zadatak“, „22 zadatka“. */
export function zadataka(n: number): string {
  const d = n % 10;
  const s = n % 100;
  return `${n} ${d === 1 && s !== 11 ? 'zadatak' : d >= 2 && d <= 4 && (s < 12 || s > 14) ? 'zadatka' : 'zadataka'}`;
}

/** Potvrda predaje: „Prazno je još 1 polje.“, „Prazna su još 3 polja.“, „Prazno je još 5 polja.“. */
export function praznaPoljaTekst(n: number): string {
  return `${oblik(n, 'Prazno je', 'Prazna su', 'Prazno je')} još ${sRecju(n, 'polje', 'polja', 'polja')}.`;
}

/** Donja traka: tokom prekida samo ono što se zna (šta čeka slanje), nikad „Šaljem…“ ni „Sve je poslato.“. */
export function tekstTrake(nedostupan: boolean, cekaVezuBroj: number, cuvaSe: boolean, imaGresku: boolean): string {
  if (nedostupan) return cekaVezuBroj > 0 ? `Čeka slanje: ${zadataka(cekaVezuBroj)}.` : 'Ništa ne čeka slanje.';
  return cuvaSe ? 'Šaljem…' : imaGresku ? 'Nije sve poslato.' : 'Sve je poslato.';
}

/** Obaveštenje dok server ne odgovara; na telefonu „na ovom uređaju“. */
export function porukaBezVeze(naRacunaru: boolean): { naslov: string; tekst: string } {
  const gde = naRacunaru ? 'na ovom računaru' : 'na ovom uređaju';
  return {
    naslov: 'Server ne odgovara.',
    tekst: `Radi dalje: odgovori ostaju ${gde} i šalju se sami čim se veza vrati. Ne zatvaraj i ne osvežavaj stranicu. `
      + 'Sat stoji; zastoj servera duži od minuta ti se ne računa u vreme.',
  };
}

/** Aria-oznaka sata (`stoji`: server ne odgovara, prikaz je zamrznut). */
export function ariaSata(sat: string, stoji: boolean): string {
  return stoji ? `Preostalo vreme ${sat}, sat stoji dok server ne odgovara` : `Preostalo vreme ${sat}`;
}
