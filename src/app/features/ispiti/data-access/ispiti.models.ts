/*
 * Zakazivanje ispita, nastavnik (plan `2026-12-17-zakazivanje-ispita.md`, odeljak 1.3 u `Novke/GFS-deploy`): DTO-i tačno po
 * ugovoru API-ja (imena polja kao na serveru), uz dopunu posle pregleda odluka (mesto po smeni). Putanje `api/ispiti/*`
 * (ADMIN, nikad pod `api/public`). Datumi `yyyy-MM-dd`, vremena smena `HH:mm` (server sme da pošalje i `HH:mm:ss`).
 * Zahtevi za ulaz (`ZahtevUlaza`) su u `core/api/zahtevi-ulaza.api`, jer ih prikazuju i konzola testa i Učionica uživo.
 */
import type { ZahtevUlaza } from '../../../core/api/zahtevi-ulaza.api';

export type StanjeIspita = 'NACRT' | 'NAJAVLJEN' | 'RASPORED_OBJAVLJEN' | 'TESTOVI_PRIPREMLJENI' | 'ODRZAN' | 'OTKAZAN';
export type IzvorNaSpisku = 'SPISAK' | 'PRIJAVA' | 'NASTAVNIK';
/** `StanjeOnline` napravljenog online testa (isti nazivi kao u feature-u testova). */
export type StanjeTestaIspita = 'PRIPREMA' | 'ULAZ' | 'U_TOKU' | 'ZAVRSEN';

export interface IdNaziv { id: number; naziv: string }

export interface IspitInfo {
  id: number;
  predmet: IdNaziv;
  grupa: IdNaziv;
  naziv: string;
  datum: string | null;
  mesto: string | null;
  stanje: StanjeIspita;
  prijava: boolean;
  /** ISO `LocalDateTime` (bez zone). */
  rokPrijave: string | null;
  brojStudenata: number;
  /** Vremena smena redom (`10:10`). */
  smene: string[];
}

export interface IspitTest {
  id: number;
  rb: number;
  tipTesta: IdNaziv;
  sablon: IdNaziv | null;
  trajanjeMin: number | null;
}

export interface IspitSmena {
  id: number;
  rb: number;
  pocetak: string;
  kapacitet: number | null;
  /** Mesto smene (dopuna ugovora); `null` = mesto ispita. Stariji backend ga ne šalje. */
  mesto?: string | null;
  brojStudenata: number;
}

export interface NapravljenTest {
  testId: number;
  ispitTestId: number;
  smenaId: number;
  /** `<tip testa> · smena <rb> (<pocetak>)`. */
  opis: string;
  stanje: StanjeTestaIspita;
}

/** `smene` su ovde puni redovi (u `IspitInfo` samo vremena). */
export interface IspitDetails extends Omit<IspitInfo, 'smene'> {
  napomena: string | null;
  najavljen: string | null;
  rasporedObjavljen: string | null;
  otkazan: string | null;
  testovi: IspitTest[];
  smene: IspitSmena[];
  napravljeniTestovi: NapravljenTest[];
  upozorenja: string[];
  /** Mejlova stavljeno u red (samo kad je zahtev slao obaveštenje, inače `null`). */
  obavesteno: number | null;
  neposlato: number | null;
}

/** Testovi i smene u zahtevu: red sa `id` čuva postojeći, bez `id` je nov, izostavljen se briše. */
export interface IspitTestCmd { id: number | null; tipTestaId: number; sablonId: number | null; trajanjeMin: number | null }
export interface IspitSmenaCmd { id: number | null; pocetak: string; kapacitet: number | null; mesto: string | null }

export interface SacuvajIspitCmd {
  predmetId: number;
  grupaId: number;
  naziv: string;
  datum: string | null;
  mesto: string | null;
  napomena: string | null;
  prijava: boolean;
  /** `yyyy-MM-ddTHH:mm`, samo uz `prijava`. */
  rokPrijave: string | null;
  testovi: IspitTestCmd[];
  smene: IspitSmenaCmd[];
  /** Samo kad izmena najavljenog ispita menja datum ili mesto (obaveštava spisak); izostavljeno = server šalje mejl. */
  posaljiMejl?: boolean;
}

export interface PrimerakNaSpisku { testId: number; stanje: string }

export interface IspitStudent {
  studentId: number;
  ime: string;
  prezime: string;
  indeks: string;
  godina: number | null;
  smenaId: number | null;
  /** Id-jevi testova ispita (`IspitTest.id`) koje student polaže. */
  testIds: number[];
  izvor: IzvorNaSpisku;
  prijavljen: string | null;
  primerci: PrimerakNaSpisku[];
}

export interface SpisakIspita {
  ispitId: number;
  rasporedObjavljen: boolean;
  smene: IspitSmena[];
  studenti: IspitStudent[];
  obavesteno: number | null;
  neposlato: number | null;
}

export interface KandidatIspita { studentId: number; ime: string; prezime: string; indeks: string; godina: number | null }

export interface PripremaTestova { napravljeno: number; preskoceno: string[]; ispit: IspitDetails }

export interface SmenaDana {
  id: number;
  rb: number;
  pocetak: string;
  trenutna: boolean;
  testovi: NapravljenTest[];
}

export interface DanIspita {
  ispitId: number;
  naziv: string;
  datum: string | null;
  smene: SmenaDana[];
  /** Zahtevi za ulaz ovog ispita (`ZahtevUlaza`, `core/api`); ekran ih čita kroz zajedničku traku. */
  zahtevi: ZahtevUlaza[];
}

/** Telo `PUT ispiti/{id}/studenti/{studentId}`. */
export interface IzmenaStudentaCmd { smenaId: number | null; testIds: number[]; posaljiMejl: boolean }

/** Deo `SablonInfo` (`GET sabloni-testa`) koji treba formi ispita. */
export interface SablonZaIspit { id: number; naziv: string; tipTestaId: number | null; trajanjeMin: number; arhiviran?: boolean }

export const MAX_NAZIV_ISPITA = 80;
export const MAX_MESTO = 80;
export const MAX_NAPOMENA_ISPITA = 500;
export const MAX_TESTOVA = 4;
export const MAX_SMENA = 6;
