import type { StanjeZahteva, ZahtevNalaza } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import type { PodesavanjaTesta, StanjePrimerka, StudentKratko } from '../online.models';

/* Test sa fajlom, nastavnik (spec `2026-12-21-word-test-design.md`, 9.1): DTO-i tačno po ugovoru. */

export type StanjePecata = 'SVOJ' | 'MESANO' | 'BEZ_PECATA';
export type BezPecata = 'PRIMI_SA_OZNAKOM' | 'ODBIJ';

export interface FajlZadatakInfo {
  id: number;
  predmetId: number;
  naziv: string;
  trajanjeMin: number;
  maxPoena: number;
  brojZahteva: number;
  traziPdf: boolean;
  arhiviran: boolean;
  brojTestova: number;
}

export interface ZahtevZadatka {
  rb: number;
  naziv: string;
  opis: string;
  poeni: number;
  zvezdica: boolean;
  /** Iz čega se zahtev ocenjuje; običan zahtev ima jedan deo. */
  delovi: DeoZahteva[];
}

/** Jedna provera sa svojim udelom u poenima; `parametri` su važeći, sa podrazumevanim vrednostima. */
export interface DeoZahteva { provera: string; tezina: number; stavke: string[]; parametri: Record<string, unknown>; }

export interface FajlZadatakDetails extends FajlZadatakInfo {
  uputstvo: string;
  zahtevi: ZahtevZadatka[];
  sidra: unknown;
  pocetni: { naziv: string; velicina: number; sha256: string };
  izmenjen: string;
}

export interface IzvestajProvere { poeni: number | null; maxPoena: number; zahtevi: ZahtevNalaza[]; pecat: StanjePecata | null; }

export interface UvozFajlZadatka { zadatak: FajlZadatakDetails; probaPocetnog: IzvestajProvere; probaResenja: IzvestajProvere | null; }

export interface NoviFajlTestCmd extends PodesavanjaTesta {
  fajlZadatakId: number;
  grupaId: number;
  predmetId: number;
  tipTestaId: number;
  /** YYYY-MM-DD */
  datum: string;
  trajanjeMin: number;
  studentIds: number[];
  pragProlaza: number | null;
  bezPecata: BezPecata;
}

/** `OnlineTest.fajl` */
export interface FajlOnlineTesta {
  zadatakId: number;
  naziv: string;
  traziPdf: boolean;
  bezPecata: BezPecata;
  /** Kad su pravila poslednji put prepisana iz zadatka na test. */
  prepisano: string;
  zadatakIzmenjen: string | null;
  zahtevi: { rb: number; naziv: string; poeni: number }[];
}

/** `KonzolaTesta.studenti[].fajl` */
export interface FajlStudentaKonzole {
  preuzet: string | null;
  otpremljeno: string | null;
  brojOtpremanja: number;
  pecat: StanjePecata | null;
  /** Otpremao je fajl drugog studenta (i odbijeno), ili mu je važeći fajl `MESANO`. */
  otpremioTudji: boolean;
  /** Njegov fajl je u otpremanju drugog studenta; to nije njegov prekršaj. */
  njegovFajlKodDrugog: boolean;
  bezPecataDozvoljeno: boolean;
}

export interface CelijaPregleda { rb: number; stanje: StanjeZahteva | null; udeo: number | null; poeni: number | null; rucniPoeni: number | null; }

export interface StudentPregleda {
  primerakId: number;
  student: StudentKratko;
  stanje: StanjePrimerka;
  identitetPotvrdjen: boolean;
  poeni: number | null;
  privremeno: boolean;
  /** Neki zahtev nema ni automatske ni ručne poene, pa `poeni` nisu ceo zbir. */
  nepotpuno: boolean;
  pecat: StanjePecata | null;
  otpremioTudji: boolean;
  njegovFajlKodDrugog: boolean;
  imaFajl: boolean;
  zalbeOtvorene: number;
  zahtevi: CelijaPregleda[];
}

export interface PregledFajlTesta {
  zahtevi: { rb: number; naziv: string; maxPoena: number }[];
  /** Broj nerešenih žalbi na testu. */
  zalbeOtvorene: number;
  studenti: StudentPregleda[];
}

export interface PredatiFajl {
  id: number;
  vrsta: 'DOCX' | 'PDF';
  naziv: string;
  velicina: number;
  otpremljen: string;
  izmenjenKodStudenta: string | null;
  otpremio: 'STUDENT' | 'NASTAVNIK';
  pecat: StanjePecata | null;
  vazeci: boolean;
}

export interface ZalbaZahteva {
  id: number;
  tekst: string;
  podneta: string;
  stanje: 'PODNETA' | 'USVOJENA' | 'ODBIJENA';
  odgovor: string | null;
  resena: string | null;
  poeniPre: number | null;
  poeniPosle: number | null;
}

export interface ZahtevPrimerka extends ZahtevNalaza { rucniPoeni: number | null; napomena: string | null; zalba: ZalbaZahteva | null; }

export interface MetapodaciFajla {
  autor: string | null;
  poslednjiIzmenio: string | null;
  napravljen: string | null;
  izmenjen: string | null;
  minutaUredjivanja: number | null;
  revizija: number | null;
}

/** Smer gledan iz ovog primerka: otpremio je njegov fajl, ili je on otpremio moj. */
export interface VezaFajla extends StudentKratko { smer: 'OTPREMIO_NJEGOV' | 'ON_OTPREMIO_MOJ'; }

export interface PrimerakFajlTesta {
  primerakId: number;
  student: StudentKratko;
  stanje: StanjePrimerka;
  poeni: number | null;
  pecat: StanjePecata | null;
  otpremioTudji: boolean;
  njegovFajlKodDrugog: boolean;
  /** Isti student može biti tu dva puta, po jednom za svaki smer. */
  pecatTudji: VezaFajla[];
  fajlovi: PredatiFajl[];
  metapodaci: MetapodaciFajla | null;
  zahtevi: ZahtevPrimerka[];
}

export interface RucnaOcenaCmd { rucniPoeni: number | null; napomena: string | null; }
export interface GrupnaOcenaCmd extends RucnaOcenaCmd { primerakIds: number[]; }
export interface OdgovorNaZalbuCmd { ishod: 'USVOJENA' | 'ODBIJENA'; odgovor: string | null; poeni?: number; }
export interface PreocenaCmd { proba: boolean; preuzmiIzZadatka: boolean; }

export interface PreocenaFajlTesta {
  primenjeno: boolean;
  pravilaIzZadatka: boolean;
  studenata: number;
  zahteva: number;
  poenaVise: number;
  poenaManje: number;
  promene: { primerakId: number; student: StudentKratko; rb: number; stariPoeni: number | null; noviPoeni: number | null }[];
}
