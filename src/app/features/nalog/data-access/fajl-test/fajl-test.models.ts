import type { StanjeZahteva, StavkaNalaza } from '../../../../shared/ui/fajl-test/fajl-nalaz';

/* Test sa fajlom, student (spec `2026-12-21-word-test-design.md`, 9.2): DTO-i tačno po ugovoru. */

export type VrstaPredatog = 'DOCX' | 'PDF';

export interface ZahtevFajla { rb: number; naziv: string; opis: string; poeni: number; zvezdica: boolean; }

export interface OtpremljenFajl {
  naziv: string;
  velicina: number;
  otpremljen: string;
  /** Vreme izmene fajla na računaru studenta. */
  izmenjenKodStudenta: string | null;
}

/** Stiže tek posle „Pokreni“ i ulaska. */
export interface FajlPolaganja {
  naziv: string;
  uputstvo: string;
  zahtevi: ZahtevFajla[];
  traziPdf: boolean;
  maxVelicina: number;
  preuzet: string | null;
  docx: OtpremljenFajl | null;
  pdf: OtpremljenFajl | null;
}

export type StanjeZalbe = 'PODNETA' | 'USVOJENA' | 'ODBIJENA';

export interface ZalbaStudenta {
  tekst: string;
  podneta: string;
  stanje: StanjeZalbe;
  odgovor: string | null;
  resena: string | null;
  poeniPre: number | null;
  poeniPosle: number | null;
}

export interface PredatFajlStudenta { id: number; vrsta: VrstaPredatog; naziv: string; velicina: number; otpremljen: string; }

export interface ZahtevRezultata {
  rb: number;
  naziv: string;
  opis: string;
  maxPoena: number;
  stanje: StanjeZahteva;
  udeo: number | null;
  /** Važeći poeni (ručni već uračunati). */
  poeni: number | null;
  stavke: StavkaNalaza[];
  napomena: string | null;
  zalba: ZalbaStudenta | null;
  mozeZalba: boolean;
}

export interface RezultatFajlTesta {
  fajlovi: PredatFajlStudenta[];
  /** Žalbe se primaju. */
  zalbeOtvorene: boolean;
  /** Prazno dok podešavanja testa ne dozvole prikaz. */
  zahtevi: ZahtevRezultata[];
}
