import type { CrtezTrenutni } from '../crtanje/crtanje.models';
import type { Platno, Potez, Tema } from './platno.models';
import type { VrstaPrezentacije } from '../../../core/api/redosled-prezentacija';
import type { FajlKratko, FajloviSlajda } from '../../../shared/util/fajlovi';

export type { Tema } from './platno.models';
export type TipSlajda = 'INFO' | 'PITANJE' | 'PLATNO' | 'ZADATAK';
export type TipPitanja = 'JEDAN_TACAN' | 'VISE_TACNIH' | 'ANKETA' | 'TACNO_NETACNO' | 'KRATAK_TEKST' | 'BROJ' | 'SKALA';
export type TelefonPrikaz = 'DUGMAD' | 'PITANJE';
export type OdstupanjeTip = 'APSOLUTNO' | 'PROCENAT';
export type TekstPrikaz = 'LISTA' | 'OBLAK';
export type StatusIzvodjenja = 'AKTIVNO' | 'ZAVRSENO';
export type Prikaz = 'PRIJAVA' | 'SLAJD' | 'KRAJ';
export type Faza = 'CEKA' | 'OTVORENO' | 'ZATVORENO';
export type Ekran = 'NORMALAN' | 'CRN' | 'BEO';
/** Prelaz na slajd (faza 5, odluka 11): FADE "Postepeno", GURANJE (Push), BRISANJE (Wipe). */
export type TipPrelaza = 'FADE' | 'GURANJE' | 'BRISANJE';
/** Strana sa koje dolazi novi slajd (kao `smer` ULET-a); FADE nema smer. */
export type SmerPrelaza = 'LEVO' | 'DESNO' | 'GORE' | 'DOLE';
/** Prelaz pri ulasku na slajd bilo kog tipa (`null` = bez prelaza); `trajanjeMs` 100-5000. */
export interface Prelaz { efekat: TipPrelaza; smer: SmerPrelaza | null; trajanjeMs: number; }
export type TipKomande = 'SLEDECI' | 'PRETHODNI' | 'IDI_NA' | 'OTVORI_ZATVORI' | 'REZULTATI' | 'TACAN' | 'RANG_LISTA'
  | 'PONOVI' | 'TAJMER' | 'TAJMER_PLUS' | 'TAJMER_MINUS' | 'TELEFON_PRIKAZ' | 'DETALJI' | 'EKRAN_CRN' | 'EKRAN_BEO'
  | 'QR' | 'ZAVRSI'
  /**
   * Zadatak slajd: prekidač rešenja (uključenje posle zatvaranja), broj različitih varijanti i nivo varijanti za sledeće
   * otvaranje (oba samo u CEKA).
   */
  | 'RESENJE' | 'BROJ_VARIJANTI' | 'NIVO'
  /**
   * Rang tačnosti celog predavanja na projektoru (Shift+L; `RANG_LISTA` (L) je rang ovog izvođenja) i koliko redova
   * projektor prikazuje (`RANG_BROJ`, `vrednost` 0 ili `null` = svi, 1-30).
   */
  | 'RANG_PREDAVANJA' | 'RANG_BROJ'
  /** Traka sa linkom fajlova na trenutnom slajdu ili prijavi (K): pali ili gasi do sledeće promene slajda. */
  | 'FAJLOVI'
  /** Sledeći slajd bez otvaranja runde (Shift+→, „Preskoči” na daljinskom): preskočeno pitanje ili zadatak se ne računa. */
  | 'PRESKOCI';

export interface MedijInfo { id: string; naziv: string; mime: string; velicina: number; }
export interface PredmetKratko { id: number; naziv: string; }
export interface GrupaKratko { id: number; naziv: string; }
export interface OpcijaDetails { id: number; rb: number; tekst: string; tacna: boolean; }
export interface PitanjeDetails {
  id: number; tip: TipPitanja; tekst: string; slika: MedijInfo | null; vremeSekunde: number | null;
  opcije: OpcijaDetails[]; brojTacno: number | null; brojOdstupanje: number | null; odstupanjeTip: OdstupanjeTip | null;
  jedinica: string | null; tekstPrikaz: TekstPrikaz | null; prihvatljiviOdgovori: string[] | null;
  skalaMinOznaka: string | null; skalaMaxOznaka: string | null;
}
export interface SlajdDetails {
  id: number; rb: number; tip: TipSlajda; naslov: string | null; sadrzaj: string | null; slika: MedijInfo | null;
  beleske: string | null; postepeno: boolean; pitanje: PitanjeDetails | null; platno: Platno | null;
  /** PUT je puna zamena: komanda bez prelaza ga briše, pa svaki PUT nosi postojeći (`slajdUCmd`). */
  prelaz: Prelaz | null;
  /** Samo ZADATAK (inače `null`; stari odgovori i fixture-i bez polja). */
  zadatak?: ZadatakSlajdaInfo | null;
  /** Raste samo sa Klodovim upisom kroz MCP, nikad sa nastavnikovim `PUT`-om (stari odgovori i fixture-i bez polja). */
  verzija?: number;
}
/**
 * Potezi jednog CRTEZ sloja (`GET slajdovi/{id}/potezi`, redom slojeva). Snimak izvođenja ih ne nosi (`CrtezSloj.potezi`
 * je tamo `null`); `sirina`/`visina` su veličina sloja u dokumentu, `potezi` je `null` kad crtež nema vektor (samo slika).
 */
export interface PoteziSloja { slojId: string; medijId: string; sirina: number; visina: number; potezi: Potez[] | null; }
export interface PrezentacijaInfo {
  id: number; naziv: string; opis: string | null; predmet: PredmetKratko; brojSlajdova: number; brojPitanja: number;
  izmenjeno: string; tema: Tema; takmicenje: boolean; telefonPrikaz: TelefonPrikaz; detaljiDozvoljeni: boolean;
  brojIzvodjenja: number; aktivnoIzvodjenjeId: number | null;
  /** Redni broj vežbe 0-99 (`null` = bez broja); menja se samo kroz `PATCH prezentacije/{id}/vezba`. */
  vezba: number | null;
  /** Iz slajdova: ZADACI = bar jedan ZADATAK, PITANJA = bar jedno pitanje, inače GRADIVO. */
  vrsta: VrstaPrezentacije; brojZadataka: number; kreirano: string;
  /** Početak najnovijeg izvođenja (bilo koje grupe) ili `null`. */
  poslednjePustanje: string | null;
  /** Fajlovi uz prezentaciju (uz celu i uz slajdove); stariji backend ga ne šalje. */
  brojFajlova?: number;
  /**
   * Naziv ispita za koji je prezentacija priprema (`null` = prezentacija sa časa), menja se samo kroz
   * `PATCH prezentacije/{id}/ispit` (spec materijala 2026-12-07, odeljak 4). Stariji backend ga ne šalje (= `null`).
   */
  ispit?: string | null;
  /** Datum ispita `2026-12-09`, samo uz `ispit`; nije obavezan. */
  ispitDatum?: string | null;
  /**
   * Tip testa pripreme (zakazivanje ispita, `T14`): sa njim se priprema studentu vidi tek kad postoji najavljen ispit tog predmeta
   * sa testom tog tipa, i ostaje vidljiva. `null` = bez tipa (vidi se odmah). Stariji backend ga ne šalje.
   */
  ispitTipTesta?: { id: number; naziv: string } | null;
  /** Da li bi se priprema danas videla studentima (bez tipa `true`). Stariji backend ga ne šalje. */
  ispitVidljiv?: boolean;
}
export interface PrezentacijaDetails extends PrezentacijaInfo { slajdovi: SlajdDetails[]; }
export interface CreatePrezentacijaCmd { predmetId: number; naziv: string; opis?: string | null; tema?: Tema | null; vezba?: number | null; }
export interface UpdatePrezentacijaCmd { naziv: string; opis: string | null; tema: Tema; takmicenje: boolean; telefonPrikaz: TelefonPrikaz; detaljiDozvoljeni: boolean; }
export interface OpcijaCmd { tekst: string; tacna: boolean; }
export interface PitanjeCmd {
  tip: TipPitanja; tekst: string; slikaId: string | null; vremeSekunde: number | null; opcije: OpcijaCmd[];
  brojTacno: number | null; brojOdstupanje: number | null; odstupanjeTip: OdstupanjeTip | null; jedinica: string | null;
  tekstPrikaz: TekstPrikaz | null; prihvatljiviOdgovori: string[]; skalaMinOznaka: string | null; skalaMaxOznaka: string | null;
}
export interface SlajdCmd {
  tip: TipSlajda; naslov: string | null; sadrzaj: string | null; slikaId: string | null; beleske: string | null; postepeno: boolean;
  pitanje: PitanjeCmd | null; platno: Platno | null; prelaz: Prelaz | null;
  /** Obavezan za ZADATAK, `null` za ostale tipove. */
  zadatak?: ZadatakSlajda | null;
  /**
   * Samo `PUT slajdovi/{id}`: `verzija` učitanog slajda (dodaje je `EditorStore` pri slanju); `null` = bez provere. Druga
   * vrednost na serveru je 409 `Slajd je u međuvremenu izmenjen.`. `POST`, uvoz i dupliranje je ne šalju.
   */
  verzija?: number | null;
}
/** Uvoz više slajdova odjednom (PowerPoint): `posle` = id slajda posle kog se ubacuju, `null` = na kraj. */
export interface UvozSlajdovaCmd { posle: number | null; slajdovi: SlajdCmd[]; }
export interface PredavanjeZaPokretanje { id: number; rb: number; datum: string; tema: string | null; zavrseno: boolean | null; grupa: GrupaKratko | null; }
/** `boduje` (samo uz predavanje): run upisuje prisustvo i rešene zadatke; traži prijavu studenata (409 dok je nema). */
export interface PokreniCmd { cuvanje: boolean; grupaId: number | null; predavanjeId: number | null; boduje?: boolean; }
export interface PredavanjeKratko { id: number; rb: number; datum: string; tema: string | null; }
export interface IzvodjenjeInfo {
  id: number; prezentacija: { id: number; naziv: string; predmetId: number }; kod: string; status: StatusIzvodjenja;
  cuvanje: boolean; grupa: GrupaKratko | null; predavanje: PredavanjeKratko | null; pocetak: string; kraj: string | null;
  brojUcesnika: number; brojPitanja: number;
  /** Bodovan run (upisuje prisustvo i rešene zadatke). */
  boduje?: boolean;
}
export interface KomandaCmd { tip: TipKomande; vrednost?: number | null; }
export interface RezultatOpcija { id: number; tekst: string | null; broj: number; tacna: boolean | null; }
/** Uneta vrednost (tačno ista vrednost = jedna stavka); `tacan` `null` kod procene ili dok tačnost nije vidljiva. */
export interface BrojStavka { vrednost: number; broj: number; tacan: boolean | null; }
/** Sve različite unete vrednosti, najčešće prve (bez medijane: prikaz su čipovi). */
export interface RezultatBrojevi { vrednosti: BrojStavka[]; }
export interface RezultatTekst { kljuc: string; tekst: string; broj: number; sakriven: boolean; tacan: boolean | null; }
export interface RezultatSkala { raspodela: number[]; prosek: number | null; }
/**
 * `tacnih`: koliko od `ukupno` je tačno; `null` kad pitanje nema tačan odgovor (anketa, skala, procena, otvoren kratak
 * tekst) ili tačnost još nije vidljiva (javni rezultat pre `TACAN`). Nastavnički rezultat ga ima uvek kad tačan postoji.
 */
export interface Rezultat {
  tip: TipPitanja; ukupno: number; opcije: RezultatOpcija[] | null; brojevi: RezultatBrojevi | null;
  tekstovi: RezultatTekst[] | null; skala: RezultatSkala | null; tacnih: number | null;
  /** VISE_TACNIH (delimično tačno; stari backend ih nema): broj delimičnih i zbir udela (decimalno, 0.01). */
  delimicnih?: number | null; zbirUdela?: number | null;
}
export interface RangStavka { mesto: number; ucesnikId: number | null; ime: string; poeni: number; }
export interface RundaInfo { id: number; redniBroj: number; rokMs: number | null; preostaloMs: number | null; tajmerRadi: boolean; }
/**
 * `varijantaId` važi za trenutnu Zadatak rundu (dodeljena varijanta). `tacno`, `vremeMs` i `odgovor` (kratak prikaz:
 * slova opcija, broj, tekst do 40 znakova, polja zadatka) važe za odgovor u trenutnoj rundi, inače `null`;
 * `odgovorSakriven` = nastavnik je sakrio tekstualni odgovor. Stari backend (tokom izdanja) nema poslednja tri polja.
 */
export interface UcesnikStanje {
  id: number; ime: string; poeni: number; povezan: boolean; odgovorio: boolean; varijantaId?: number | null; tacno?: boolean | null;
  vremeMs?: number | null; odgovor?: string | null; odgovorSakriven?: boolean;
  /**
   * Moderacija (samo konzola; stari backend ih nema): `utisan` do kraja izvođenja, `oznacen` = student već ima oznaku
   * ponašanja na ovom predavanju (narandžast red), `brojOznaka` = sve oznake na kartonu (gost 0), `student` = prijavljen
   * student (ima karton).
   */
  utisan?: Utisanje | null; oznacen?: boolean; brojOznaka?: number; student?: boolean;
  /** Udeo tačnog u trenutnom odgovoru (0-1, VISE_TACNIH; ostali tipovi 1/0), `null` bez odgovora. */
  udeo?: number | null;
}
/** Utišan učesnik: `PITALICE` ne odgovara na pitanja, `SVE` ni na zadatke. */
export type Utisanje = 'PITALICE' | 'SVE';
/** Koji rang tačnosti je na projektoru: ovog izvođenja (L) ili celog predavanja (Shift+L). */
export type RangPrikaz = 'IZVODJENJE' | 'PREDAVANJE';
/** Red ranga tačnosti na projektoru (bez id-jeva; isti oblik kao `RangTacnostiStavka` iz `core/api/rang.api`). */
export interface JavnaRangTacnostiStavka {
  mesto: number | null; ime: string; gost: boolean; tacnih: number; dugovanih: number; odgovorenih: number;
  procenat: number | null; prosekMs: number | null; zvezdice: number; poeni: number | null;
}
/**
 * Snimak za nastavnika. `rezultat` i `rangLista` su nastavnički (tačnost i poeni trenutne runde uživo, samo konzola);
 * projektor prikazuje `javniRezultat` i `javnaRangLista`, koje server gradi istim kodom kao `JavnoStanje.rezultat` i
 * `JavnoStanje.rangLista` (null dok nisu prikazani).
 */
export interface NastavnickoStanje {
  izvodjenje: IzvodjenjeInfo; verzija: number; serverVremeMs: number; prikaz: Prikaz; korak: number; brojStavki: number;
  indeks: number; brojSlajdova: number; trenutniSlajd: SlajdDetails | null; sledeciSlajd: SlajdDetails | null;
  faza: Faza | null; runda: RundaInfo | null; rezultatiPrikazani: boolean; tacanPrikazan: boolean;
  rangListaPrikazana: boolean; ekran: Ekran; qrPrikazan: boolean; telefonPrikaz: TelefonPrikaz; detaljiDozvoljeni: boolean;
  takmicenje: boolean; tema: Tema; rezultat: Rezultat | null; brojOdgovora: number; brojPovezanih: number;
  ucesnici: UcesnikStanje[]; rangLista: RangStavka[]; javniRezultat: Rezultat | null; javnaRangLista: RangStavka[] | null;
  /** Početak izvođenja, epoch ms (server računa iz `izvodjenje.pocetak` u svojoj zoni); osnova štoperice. */
  pocetakMs: number;
  /** Zadatak slajd (`null` van njega). */
  zadatak?: NastavnickiZadatak | null;
  /**
   * Imenilac "predalo x od y": neizbačeni učesnici plus studenti čekirani na predavanju izvođenja koji još nisu ušli.
   * Nema ga kod starog backenda (tokom izdanja), pa važi broj učesnika.
   */
  brojOcekivanih?: number;
  /** Broj studenata na času predavanja izvođenja; `null` kad izvođenje nema predavanje. */
  brojCekiranih?: number | null;
  /**
   * Rang tačnosti na projektoru (prvih `rangBroj`, a bez njega svi do 30; kratka imena "Ana K."; `null` dok nije
   * prikazan; u takmičenju rang izvođenja ostaje `javnaRangLista` po poenima). Trenutna runda ne ulazi pre TACAN.
   * `rangPrikaz`: koji rang je prikazan (`null` = nijedan).
   */
  javniRangTacnosti?: JavnaRangTacnostiStavka[] | null;
  rangPrikaz?: RangPrikaz | null;
  /** Predavanje ima još izvođenja sa rundama, pa rang predavanja ima smisla (Shift+L). */
  imaRangPredavanja?: boolean;
  /** Koliko redova ranga projektor prikazuje (`RANG_BROJ`); `null` = svi. */
  rangBroj?: number | null;
  /**
   * Kratak link `gfs.trif.rs/f/1234` i fajlovi trenutnog mesta (na slajdu njegovi i oni uz celu prezentaciju, na prijavi
   * samo oni uz celu prezentaciju; spisak može biti prazan). `null` kad prezentacija nema fajlova, kod ne važi ili je kraj;
   * stari backend ga ne šalje.
   */
  fajlovi?: FajloviSlajda | null;
  /**
   * Traka sa linkom na projektoru: sama na slajdu sa svojim fajlovima, a za fajlove uz celu prezentaciju na prijavi i
   * prvom slajdu; `K` je pali ili gasi do sledeće promene slajda. Stari backend ga ne šalje (tada traka prati `fajlovi`).
   */
  fajloviNaTabli?: boolean;
  /**
   * Trenutna strana crteža (crtanje u izvođenju): slajd na ekranu (i na crnom ekranu, kad se sloj ne crta), na belom
   * ekranu bela strana slajda na kom je uključen; `null` na prijavi i kraju bez belog ekrana. Stari backend ga ne šalje.
   */
  crtez?: CrtezTrenutni | null;
}
export interface JavnaOpcija { id: number; tekst: string | null; }
export interface JavnoPitanje {
  tip: TipPitanja; faza: Faza; rundaId: number | null; brojOpcija: number | null; opcije: JavnaOpcija[] | null;
  tekst: string | null; slikaId: string | null; jedinica: string | null; skalaMinOznaka: string | null;
  skalaMaxOznaka: string | null; rokMs: number | null; preostaloMs: number | null;
  tacneOpcije: number[] | null; tacanBroj: number | null; prihvatljiviOdgovori: string[] | null;
}
export interface JavnoStanje {
  izvodjenjeId: number; verzija: number; serverVremeMs: number; status: StatusIzvodjenja; naziv: string; kod: string;
  prikaz: Prikaz; slajdTip: TipSlajda | null; ekran: Ekran; takmicenje: boolean; telefonPrikaz: TelefonPrikaz;
  detaljiDozvoljeni: boolean; brojUcesnika: number; pitanje: JavnoPitanje | null; rezultat: Rezultat | null;
  rangLista: RangStavka[] | null; zadatak?: JavniZadatak | null;
  /** Fajlovi trenutnog slajda (za „Pošalji mi na mejl”); prazno ili bez polja kod starog backenda. */
  fajlovi?: FajlKratko[];
}
/** `izabrane` = ids izabranih opcija (posle "Tačno"), `udeo` = 0-1 (VISE_TACNIH); stari backend ih nema. */
export interface LicniOdgovor {
  rundaId: number; primljen: boolean; tacno: boolean | null; poeni: number | null;
  izabrane?: number[] | null; udeo?: number | null;
}
/**
 * `tacnih` od `dugovanih`: sopstvena tačnost po pravilu ranga tačnosti (pitanja sa tačnim odgovorom i zadaci sa poljima,
 * propušteno je netačno; `tacnih` je decimalan zbir udela, zaokružen na 0.01); trenutna runda ulazi tek posle "Tačno". Stari backend ih ne šalje.
 */
export interface LicnoStanje {
  verzija: number; ucesnikId: number; ime: string; poeni: number; mesto: number | null; brojUcesnika: number;
  izbacen: boolean; odgovor: LicniOdgovor | null; zadatak?: LicniZadatak | null; tacnih?: number; dugovanih?: number;
  /** Nastavnik je isključio odgovaranje do kraja izvođenja (telefon umesto polja pokazuje poruku). */
  utisan?: Utisanje | null;
}
export interface PocetnoStanje { javno: JavnoStanje; licno: LicnoStanje; }
export interface UcesnikInfo { ucesnikId: number; ime: string; izvodjenjeId: number; }
/** `prijavaObavezna` (bodovan run): bez prijavljenog studenta telefon ide na `student?nazad=uzivo/<kod>`. */
/** `godinaUpisa`: godina upisa grupe predavanja izvođenja (predlog godine na `/student`), `null` bez predavanja ili grupe. */
export interface JavnoIzvodjenjeInfo {
  naziv: string; prijavaObavezna?: boolean; prijavljenStudent?: boolean; godinaUpisa?: number | null;
}
/**
 * Odgovor sa telefona. Za zadatak `polja`: BROJ i TEKST string, JEDAN_TACAN lista sa jednim id-jem opcije, VISE_TACNIH lista
 * id-jeva; `varijantaId` se ne šalje (server uzima dodelu).
 */
export interface OdgovorCmd {
  rundaId: number; opcije?: number[]; broj?: string; tekst?: string; skala?: number; polja?: Record<string, string | number[]>;
}
export interface PitanjeSnimak {
  pitanjeId: number; slajdId: number | null; tip: TipPitanja; tekst: string; slikaId: string | null; vremeSekunde: number | null;
  opcije: { id: number; rb: number; tekst: string; tacna: boolean }[]; brojTacno: number | null; brojOdstupanje: number | null;
  odstupanjeTip: OdstupanjeTip | null; jedinica: string | null; tekstPrikaz: TekstPrikaz | null;
  prihvatljiviOdgovori: string[] | null; skalaMinOznaka: string | null; skalaMaxOznaka: string | null;
}
/**
 * Runda u pregledu; za Zadatak rundu `pitanje` i `rezultat` su `null`, a sve je u `zadatak`. `poslednjaRunda`: runda koja važi
 * za svoj slajd (samo nju nastavnik može da isključi); `neRacunaSe`: isključena iz ranga tačnosti, „Tačno x od y” i poena.
 * Oba nedostaju kod starijeg backenda.
 */
export interface RezultatPitanja {
  rundaId: number; slajdId: number | null; rbSlajda: number | null; redniBroj: number; pitanje: PitanjeSnimak | null;
  rezultat: Rezultat | null; brojOdgovora: number; procenatTacnih: number | null; zadatak?: PregledZadatka | null;
  poslednjaRunda?: boolean; neRacunaSe?: boolean;
}
/** `takmicenje`: podešavanje izvođenja zapamćeno pri pokretanju (pregled po tome prikazuje poene i rang-listu). */
export interface IzvodjenjeRezultati {
  izvodjenje: IzvodjenjeInfo; takmicenje: boolean; pitanja: RezultatPitanja[]; rangLista: RangStavka[];
}

// ------------------------------------------------------------------ Zadatak slajd (banka zadataka na času)
/*
 * Tipovi banke (`dto/banka`) koje Zadatak slajd nosi, ogledani ovde jer `features/uzivo` ne sme da uvozi banka `data-access`
 * (`gfs/granice-featurea`); ključevi isti kao na serveru.
 */
/** Jedan korak putanje grupe (od korena do same grupe). */
export interface GrupaPutanja { id: number; naziv: string; }
export type TipPoljaZadatka = 'BROJ' | 'TEKST' | 'JEDAN_TACAN' | 'VISE_TACNIH';
/**
 * Polje šeme odgovora grupe: `odstupanje`/`odstupanjeTip` za BROJ, `zanemariVelicinu`/`zanemariRazmake`/`zanemariVodeceNule` za TEKST, `opcije` za
 * JEDAN_TACAN i VISE_TACNIH (tekst opcije sme da ima `$formule$`). Šema bez polja = rad na papiru.
 */
export interface PoljeZadatka {
  kljuc: string; oznaka: string; tip: TipPoljaZadatka; odstupanje: number | null; odstupanjeTip: OdstupanjeTip | null;
  jedinica: string | null; zanemariVelicinu: boolean | null; zanemariRazmake: boolean | null; opcije: { id: number; tekst: string }[] | null;
  /** TEKST: vodeće nule se ne računaju (`true`); `null`/izostavljeno = računaju se (stari snimak runde). */
  zanemariVodeceNule?: boolean | null;
}
/** Tačan odgovor jednog polja: postavljeno je samo svojstvo tipa polja (BROJ `broj`, TEKST `prihvatljivi`, JEDAN `tacna`, VISE `tacne`). */
export interface OdgovorPolja { broj: number | null; prihvatljivi: string[] | null; tacna: number | null; tacne: number[] | null; }
/**
 * Zadatak na slajdu (komanda): `vremeSekunde` 5-600 ili `null` (bez tajmera), `brojVarijanti` 1-50 ili `null` (sve aktivne),
 * `nivo` 1-3 ili `null` (svi nivoi). `PUT` slajda je puna zamena, pa se `nivo` šalje uvek.
 */
export interface ZadatakSlajda { grupaId: number | null; vremeSekunde: number | null; brojVarijanti: number | null; nivo: number | null; }
/**
 * Zadatak na slajdu sa opisom sa servera. `grupaId` je `null` kad je grupa obrisana; `nivo` = izabrani nivo slajda (`null` = svi);
 * `brojAktivnihVarijanti` = kandidati (AKTIVNE sa SVG-om u listovima koji se izvlače) izabranog nivoa (`nivo` `null` = zbir);
 * `brojAktivnihPoNivou` = isti kandidati po nivoima, tačno tri broja (nivo 1, 2, 3; server ih uvek šalje, `null` je samo lokalni opis
 * dok server ne odgovori); `polja` je šema lista (`null` za unutrašnji
 * čvor); `upozorenja` su tekstovi servera, redom.
 */
export interface ZadatakSlajdaInfo {
  grupaId: number | null; vremeSekunde: number | null; brojVarijanti: number | null; nivo: number | null; grupaNaziv: string | null;
  putanja: GrupaPutanja[]; list: boolean; brojAktivnihVarijanti: number; brojAktivnihPoNivou: number[] | null; polja: PoljeZadatka[] | null;
  iskljucena: boolean; iskljucenePodgrupe: GrupaPutanja[]; upozorenja: string[];
  /**
   * SVG teksta jedne varijante koju bi izvlačenje dalo (prvi list redom stabla, najmanji id, nivo slajda), samo za primer u
   * editoru; `null` bez kandidata. Opciono jer ga stariji server ne šalje.
   */
  primerSvgId?: string | null;
}
/**
 * Izvučena varijanta trenutne runde (konzola): slika zadatka i rešenja, brojevi dodela, odgovora i tačnih i `nivo` varijante iz
 * snimka runde (`null` za rundu od pre nivoa).
 */
export interface VarijantaRunde {
  varijantaId: number; naziv: string | null; svgId: string; resenjeSvgId: string | null; dodeljeno: number; odgovorilo: number;
  tacnih: number; nivo: number | null;
}
/**
 * Rezultat jednog polja varijante: `vrednosti` (BROJ, TEKST; grupisane, najviše 10) ili `opcije` (JEDAN_TACAN, VISE_TACNIH).
 * U javnom rezultatu `vrednosti` su `null` dok rezultati nisu prikazani, a `tacno` (i `tacan`/`tacna` unutra) dok `TACAN` nije vidljiv.
 */
export interface RezultatPolja {
  kljuc: string; oznaka: string; tip: TipPoljaZadatka; jedinica: string | null; vrednosti: RezultatTekst[] | null;
  opcije: RezultatOpcija[] | null; tacno: OdgovorPolja | null;
}
/** Rezultat varijante; `tacnih` je `null` dok `TACAN` nije vidljiv, `resenjeSvgId` dok `RESENJE` nije uključen (javni rezultat). */
export interface RezultatVarijante {
  varijantaId: number; naziv: string | null; svgId: string; resenjeSvgId: string | null; dodeljeno: number; odgovorilo: number;
  tacnih: number | null; polja: RezultatPolja[];
}
/** Rezultat Zadatak runde po varijanti; `odgovoriPrikazani` false = bez brojeva i traka (brojevi su 0, vrednosti `null`). */
export interface ZadatakRezultat { ukupno: number; varijante: RezultatVarijante[]; odgovoriPrikazani: boolean; }
/**
 * Zadatak u nastavničkom snimku (`null` van Zadatak slajda). `izmenaBrojaVarijanti`: izbor iz konzole za ovu rundu (`null` = kao na
 * slajdu, `0` = sve); `izmenaNivoa` isto za nivo (`null` = kao na slajdu, `0` = svi, `1..3`); `nivoZaOtvaranje` = važeći nivo
 * (izmena ili nivo slajda, `null` = svi); `brojZaOtvaranje` = koliko će se izvući; `varijante` `null` dok runde nema; `rezultat` je
 * konzolin (sve vidljivo), `javniRezultat` projektorov (po pravilima vidljivosti, `null` dok nijedan od rezultata, `TACAN` i
 * `RESENJE` nije uključen; bez nivoa).
 */
export interface NastavnickiZadatak {
  slajd: ZadatakSlajdaInfo; izmenaBrojaVarijanti: number | null; izmenaNivoa: number | null; nivoZaOtvaranje: number | null;
  brojZaOtvaranje: number; resenjePrikazano: boolean;
  varijante: VarijantaRunde[] | null; rezultat: ZadatakRezultat | null; javniRezultat: ZadatakRezultat | null;
}
/** Zadatak u javnom snimku: samo faza, rok i brojevi, bez sadržaja; `brojVarijanti` u CEKA koliko će se izvući, posle koliko jeste. */
export interface JavniZadatak {
  faza: Faza; rundaId: number | null; rokMs: number | null; preostaloMs: number | null; brojVarijanti: number;
  grupaNaziv: string | null; resenjePrikazano: boolean;
}
/**
 * Svoja varijanta na telefonu (`null` u CEKA i bez dodele; nikad podaci druge varijante). `ishod` i `tacno` posle zatvaranja kad je
 * odgovorio; `tacneVrednosti` samo uz vidljiv `TACAN`, `resenjeSvgId` samo uz `RESENJE`.
 */
export interface LicniZadatak {
  rundaId: number; varijantaId: number; svgId: string; polja: PoljeZadatka[]; faza: Faza; primljen: boolean;
  ishod: Record<string, boolean> | null; tacno: boolean | null; tacneVrednosti: Record<string, OdgovorPolja> | null;
  resenjeSvgId: string | null;
}
/**
 * Učesnik Zadatak runde u pregledu izvođenja: dodeljena varijanta, ishod po polju (`polja`) i ukupno, i šta je uneo po polju
 * (`uneto`: tekst za prikaz sa servera, BROJ sa jedinicom, opcije njihovim tekstom); bez odgovora oba `null`. Samo nastavnik.
 */
export interface UcesnikZadatka {
  ucesnikId: number; ime: string; varijantaId: number | null; varijantaNaziv: string | null; odgovorio: boolean;
  tacno: boolean | null; polja: Record<string, boolean> | null; uneto: Record<string, string> | null;
}
/**
 * Zadatak runda u pregledu (sve vidljivo); `slajdId` iz snimka ostaje i kad slajda više nema (`RezultatPitanja.slajdId` je tada
 * `null`). `nivo` = nivo runde (`null` = svi nivoi ili runda od pre nivoa), `nivoi` = varijantaId -> nivo varijante (prazno za
 * rundu od pre nivoa).
 */
export interface PregledZadatka {
  slajdId: number; grupaNaziv: string; putanja: GrupaPutanja[]; rezultat: ZadatakRezultat; ucesnici: UcesnikZadatka[];
  nivo: number | null; nivoi: Record<string, number>;
}

export const medijUrl = (id: string) => `api/public/mediji/${encodeURIComponent(id)}`;
