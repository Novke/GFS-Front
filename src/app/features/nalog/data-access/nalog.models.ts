/*
 * DTO-i javnog naloga studenta (`api/public/nalog/*`, spec prijave 5.1). Imena polja su kao na serveru. Bez uvoza.
 */

/**
 * Student u zahtevima za kod, prijavu i "Ne stiže mi kod": kanonski indeks (`GD5`) i godina upisa. Server traži studenta
 * tačno po tom paru (broj indeksa se ponavlja iz generacije u generaciju).
 */
export interface IndeksIGodina {
  indeks: string;
  godina: number;
}

/** Odgovor na `POST api/public/nalog/kod`: uvek isti oblik, i za nepostojeći indeks (maska je tada lažna, ali stalna). */
export interface KodOdgovor {
  /** "Ako nalog postoji, kod je poslat." */
  poruka: string;
  /** Maska mejla, npr. `n***@gmail.com`. */
  maska: string;
}

/** `GET api/public/nalog/stanje` (anonimno). */
export interface StanjeNaloga {
  prijavljen: boolean;
  /**
   * Zahtev nosi važeću nastavničku sesiju (`gfs_nastavnik`; T21, `NalogStanjeInfo.nastavnik`). Strana `/test` na telefonu tada nudi
   * „Testovi” umesto studentske prijave. Opciono: stariji backend ga nema (znači `false`).
   */
  nastavnik?: boolean;
}

/** Način prijave uređaja: `KOD` kod na mejl, `LTI` Moodle, `RACUNAR` računar u učionici (QR ili „Imam kod“ na `/test`, 4 h). */
export type NacinPrijave = 'KOD' | 'LTI' | 'RACUNAR';

/** Prijavljeni uređaj studenta. Datumi su `LocalDateTime` bez zone. */
export interface UredjajInfo {
  id: number;
  opis: string;
  nacin: NacinPrijave;
  prviUlaz: string;
  poslednjiUlaz: string;
  /** Ovaj pregledač. */
  trenutni: boolean;
  /**
   * Kratka KOD sesija (prijava kodom bez kvačice „Zapamti me”, T21): do zatvaranja pregledača, najkasnije 12 h od prijave, bez
   * produžavanja. Stari backend ga ne šalje.
   */
  kratka?: boolean;
  /** Kraj važenja uređaja, `LocalDateTime` bez zone (npr. `2026-12-09T22:40:00`). Stari backend ga ne šalje. */
  istice?: string;
}

/** `GET api/public/nalog/ja` (`StudentJaInfo`): samo uz kolačić studenta, inače 401. */
export interface StudentJa {
  indeks: string;
  ime: string;
  prezime: string;
  maskaMejla: string | null;
  uredjaji: UredjajInfo[];
  moodlePovezan: boolean;
  /** Godina upisa (stari backend je ne šalje). */
  godina?: number;
  /** Naziv sopstvene grupe (studentski portal, faza 2; stari backend ga ne šalje). */
  grupa?: string | null;
  /** Generacija: godina upisa grupe (stari backend je ne šalje). */
  generacija?: number | null;
  /** Link WhatsApp grupe sopstvene grupe (Početna); prikazuje se samo kanonski (`waLinkZaPrikaz`). */
  waLink?: string | null;
  /**
   * Način prijave **ovog** uređaja (online testovi, faza 2): na `RACUNAR` sesiji nema ponude instalacije ni push-a, a ljuska
   * stalno piše „Prijavljen: Ime · Nisi ti? Odjavi“. Stari backend ga ne šalje.
   */
  nacin?: NacinPrijave;
  /** **Ovaj** uređaj je kratka KOD sesija (T21; traka „Odjavi se” u ljusci naloga). Stari backend ga ne šalje. */
  kratkaSesija?: boolean;
}

/** `POST api/public/nalog/pomoc`: uvek "Javili smo nastavniku." (stvarno obaveštenje najviše 1/h po indeksu). */
export interface PomocOdgovor {
  poruka: string;
}

/** `GET api/public/lti/povezivanje`: ime Moodle naloga iz ulaska (`null` kad ga Moodle nije podelio). */
export interface PovezivanjeOdgovor {
  ime: string | null;
}

/** `POST api/public/nalog/odjava-svuda`. */
export interface OdjavaSvudaOdgovor {
  odjavljeno: number;
}

/** Tekstovi koje server šalje (spec prijave 5.1); front ih koristi kad odgovor nema svoj tekst. */
export const PORUKA_KOD_POSLAT = 'Ako nalog postoji, kod je poslat.';
export const PORUKA_POMOC = 'Javili smo nastavniku.';

/** `POST api/public/lti/povezi` 410 i 409 (spec prijave 8.3, odluka R6): front ih koristi kad odgovor nema svoj tekst. */
export const PORUKA_POVEZIVANJE_ISTEKLO = 'Povezivanje je isteklo. Otvori GFS ponovo iz Moodle-a.';
export const PORUKA_VEC_POVEZAN = 'Ovaj Moodle nalog je već povezan sa drugim studentom. Javi se nastavniku.';
