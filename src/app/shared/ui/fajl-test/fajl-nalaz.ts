import { decimalni } from '../../util/broj';

/*
 * Nalaz provere predatog `.docx`-a (spec testa sa fajlom 6.4 i 9): zajednički oblik za studenta, nastavnika i probu provere, i čista
 * pravila prikaza. Student nikad ne dobija `kljuc` ni `tezina`; `rucniPoeni` vidi samo nastavnik (studentu su već u `poeni`).
 */

export type StanjeZahteva = 'OCENJENO' | 'GRESKA_PROVERE' | 'NEMA_FAJLA';

export interface StavkaNalaza {
  kljuc?: string;
  naziv: string;
  tezina?: number;
  udeo: number;
  nadjeno: string | null;
  primeri: string[] | null;
}

export interface ZahtevNalaza {
  rb: number;
  naziv: string;
  opis: string | null;
  maxPoena: number;
  /** `null` dok rad nije predat. */
  stanje: StanjeZahteva | null;
  udeo: number | null;
  poeni: number | null;
  stavke: StavkaNalaza[];
  rucniPoeni?: number | null;
}

/** Boja okvira: pun, delimičan i nulti udeo, i zahtev koji čeka nastavnika. */
export type TonZahteva = 'pun' | 'deo' | 'nula' | 'ceka';

/** Važeći poeni: ručni pobeđuju automatske (spec 3.6). */
export function vazeciPoeni(z: Pick<ZahtevNalaza, 'poeni' | 'rucniPoeni'>): number | null {
  return z.rucniPoeni ?? z.poeni ?? null;
}

export function tonZahteva(z: Pick<ZahtevNalaza, 'poeni' | 'rucniPoeni' | 'maxPoena'>): TonZahteva {
  const p = vazeciPoeni(z);
  if (p === null) return 'ceka';
  if (p <= 0) return z.maxPoena <= 0 ? 'pun' : 'nula';
  return p >= z.maxPoena - 0.001 ? 'pun' : 'deo';
}

export function tonStavke(udeo: number): Exclude<TonZahteva, 'ceka'> {
  return udeo >= 0.999 ? 'pun' : udeo <= 0.001 ? 'nula' : 'deo';
}

export const ZNAK_TONA: Record<TonZahteva, string> = { pun: '✓', deo: '◐', nula: '✗', ceka: '?' };
export const TEKST_TONA: Record<TonZahteva, string> = { pun: 'tačno', deo: 'delimično', nula: 'nije urađeno', ceka: 'čeka pregled' };

/** `7.5` -> `7,5`; nema poena -> `—`. */
export function poeniTekst(p: number | null | undefined): string {
  return p === null || p === undefined || !Number.isFinite(p) ? '—' : decimalni(p);
}

/** Zbir važećih poena; zahtevi bez poena ne ulaze. */
export function zbirPoena(zahtevi: readonly Pick<ZahtevNalaza, 'poeni' | 'rucniPoeni'>[]): number {
  return Math.round(zahtevi.reduce((s, z) => s + (vazeciPoeni(z) ?? 0), 0) * 100) / 100;
}

/** Zahtev koji je na početku otvoren: prvi koji nema pun udeo; kad je sve puno, nijedan. */
export function prviZaOtvaranje(zahtevi: readonly ZahtevNalaza[]): number | null {
  return zahtevi.find(z => tonZahteva(z) !== 'pun')?.rb ?? null;
}
