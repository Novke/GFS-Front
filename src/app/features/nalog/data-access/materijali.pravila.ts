import { FajlKratko, FajloviPrezentacije, jeHtml } from '../../../shared/util/fajlovi';
import { parseDatum } from '../../../shared/util/datum.pipe';
import { danIDatum, lokalniDatum, zaKoliko } from '../../../shared/util/termin';
import type { PrezentacijaStudenta, TemaVezbanja } from './portal.models';

/*
 * Kartica Materijali na strani predmeta (spec „Materijali studenta: Časovi, Ispiti, Vežbanje” 2026-12-07, odeljci 6 i 7):
 * unija dva spiska po prezentaciji, podela na Časove i Ispite i redosled. Čista pravila, bez Angular-a i HTTP-a; koristi ih
 * samo strana predmeta (ne `portal.pravila`, koja su u zatvorenju pregleda prezentacije i stranice materijala).
 */

/** Deo kartice Materijali (`?deo=`); nepoznata vrednost je `casovi` (URL se ne ispravlja). */
export type DeoMaterijala = 'casovi' | 'ispiti' | 'vezbanje';

export function deoIzUpita(v: string | null | undefined): DeoMaterijala {
  return v === 'ispiti' || v === 'vezbanje' ? v : 'casovi';
}

/** Jedna prezentacija predmeta kako je vidi kartica Materijali (unija `prezentacije` i `fajlovi`). */
export interface StavkaMaterijala {
  id: number;
  naziv: string;
  /** Broj vežbe za pločicu; `null` = bez broja (i stariji backend). */
  vezba: number | null;
  /** Naziv ispita za koji je ovo priprema; `null` = prezentacija sa časa. */
  ispit: string | null;
  /** `2026-12-09`, samo uz `ispit`. */
  ispitDatum: string | null;
  odrzana: string | null;
  /** Broj slajdova iz spiska prezentacija; `null` kad je prezentacija samo u spisku fajlova. */
  slajdova: number | null;
  /** Prezentacija je u spisku prezentacija, pa postoji „Pogledaj prezentaciju” (pravilo „ni ranije” je na serveru). */
  pregled: boolean;
  fajlovi: FajlKratko[];
}

/** Ispiti razdvojeni prema današnjem danu. */
export interface IspitiPoVremenu {
  predstojeci: StavkaMaterijala[];
  prosli: StavkaMaterijala[];
}

/** Oznaka ispita: tekst bez razmaka na krajevima; prazno, razmaci i sve što nije string su `null` (stariji backend). */
function oznakaIspita(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** ISO dan (`2026-12-09`) ili `null`; neispravan i nepostojeći dan su `null`. */
function isoDan(v: unknown): string | null {
  return typeof v === 'string' && lokalniDatum(v) ? v : null;
}

function brojVezbe(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;
}

/**
 * Unija dva spiska po id-u prezentacije (spec 7, Časovi). Spisak prezentacija ima prednost za naziv, datum i broj vežbe;
 * oznaka ispita važi iz bilo kog spiska (oba dolaze iz iste kolone). Polja koja stariji backend ne šalje su `null`.
 * Redosled izlaza je redosled pojavljivanja; Časovi i Ispiti slažu sami.
 */
export function spojiMaterijale(
  prezentacije: readonly PrezentacijaStudenta[] | null | undefined,
  fajlovi: readonly FajloviPrezentacije[] | null | undefined,
): StavkaMaterijala[] {
  const poId = new Map<number, { p?: PrezentacijaStudenta; f?: FajloviPrezentacije }>();
  for (const p of prezentacije ?? []) {
    poId.set(p.id, { ...poId.get(p.id), p });
  }
  for (const f of fajlovi ?? []) {
    poId.set(f.prezentacijaId, { ...poId.get(f.prezentacijaId), f });
  }
  return [...poId.entries()].map(([id, { p, f }]) => {
    const ispit = oznakaIspita(p?.ispit) ?? oznakaIspita(f?.ispit);
    return {
      id,
      naziv: p?.naziv ?? f?.naziv ?? '',
      vezba: brojVezbe(p?.vezba) ?? brojVezbe(f?.vezba),
      ispit,
      ispitDatum: ispit === null ? null : isoDan(p?.ispitDatum) ?? isoDan(f?.ispitDatum),
      odrzana: p?.odrzana ?? f?.odrzana ?? null,
      slajdova: p ? p.slajdova : null,
      pregled: p !== undefined,
      fajlovi: f?.fajlovi ?? [],
    };
  });
}

/** Vreme održavanja za poređenje; neodržano (`null`) i neispravno su `null`. */
function vremeOdrzavanja(s: StavkaMaterijala): number | null {
  return parseDatum(s.odrzana)?.getTime() ?? null;
}

/** Časovi: prezentacije bez oznake ispita, od najnovije održane; neodržane na kraj, pa noviji id prvi. */
export function casovi(stavke: readonly StavkaMaterijala[]): StavkaMaterijala[] {
  return stavke
    .filter(s => s.ispit === null)
    .sort((a, b) => {
      const [ta, tb] = [vremeOdrzavanja(a), vremeOdrzavanja(b)];
      if (ta !== tb) {
        return ta === null ? 1 : tb === null ? -1 : tb - ta;
      }
      return b.id - a.id;
    });
}

/**
 * Ispiti (spec 7): predstojeći su sa datumom danas ili kasnije i bez datuma, po datumu (bez datuma posle njih, pa id);
 * prošli su sa datumom pre `danas`, od najnovijeg. `danas` je lokalni ISO dan (`isoDatum(new Date())`).
 */
export function ispiti(stavke: readonly StavkaMaterijala[], danas: string): IspitiPoVremenu {
  const svi = stavke.filter(s => s.ispit !== null);
  const predstojeci = svi
    .filter(s => s.ispitDatum === null || s.ispitDatum >= danas)
    .sort((a, b) => {
      if (a.ispitDatum !== b.ispitDatum) {
        return a.ispitDatum === null ? 1 : b.ispitDatum === null ? -1 : a.ispitDatum < b.ispitDatum ? -1 : 1;
      }
      return a.id - b.id;
    });
  const prosli = svi
    .filter(s => s.ispitDatum !== null && s.ispitDatum < danas)
    .sort((a, b) => (a.ispitDatum !== b.ispitDatum ? (a.ispitDatum! < b.ispitDatum! ? 1 : -1) : b.id - a.id));
  return { predstojeci, prosli };
}

/** Kartica pripreme pod Ispitima: HTML materijali su velika dugmad „Otvori”, ostali fajlovi idu u spisak. */
export interface KarticaIspita {
  s: StavkaMaterijala;
  html: FajlKratko[];
  ostali: FajlKratko[];
  /** `sreda 9. 12. · za 2 dana`; prazno bez datuma. */
  kada: string;
  prosao: boolean;
  /** Prva prošla: ispred nje naslov „Prošli ispiti”. */
  prviProsli: boolean;
}

/** Kartice Ispita redom (predstojeći, pa prošli), sa podelom fajlova i tekstom datuma prema `danas`. */
export function karticeIspita(stavke: readonly StavkaMaterijala[], danas: string): KarticaIspita[] {
  const { predstojeci, prosli } = ispiti(stavke, danas);
  const kartica = (s: StavkaMaterijala, prosao: boolean, prviProsli: boolean): KarticaIspita => ({
    s,
    html: s.fajlovi.filter(jeHtml),
    ostali: s.fajlovi.filter(f => !jeHtml(f)),
    kada: kadaJeIspit(s.ispitDatum, danas),
    prosao,
    prviProsli,
  });
  return [...predstojeci.map(s => kartica(s, false, false)), ...prosli.map((s, i) => kartica(s, true, i === 0))];
}

/** Datum ispita na kartici: `sreda 9. 12. · za 2 dana` (`danas`, `sutra`); prošli samo dan i datum; bez datuma prazno. */
export function kadaJeIspit(datum: string | null, danas: string): string {
  if (datum === null) {
    return '';
  }
  const kada = zaKoliko(datum, danas);
  return kada ? `${danIDatum(datum)} · ${kada}` : danIDatum(datum);
}

/** Broj na dugmetu Vežbanje: koliko tipova je otvoreno (isto što tab Predmeti piše kao „n tipova za vežbanje”). */
export function brojTipova(teme: readonly TemaVezbanja[] | null | undefined): number {
  return (teme ?? []).reduce((n, t) => n + (t.tipovi?.length ?? 0), 0);
}

/** `1 slajd`, `3 slajda`, `5 slajdova`, `21 slajd`, `12 slajdova`. */
export function slajdova(n: number): string {
  return `${n} ${oblik(n, 'slajd', 'slajda', 'slajdova')}`;
}

/** Za čitač uz broj na spajalici: `fajl`, `fajla`, `fajlova`. */
export function fajlova(n: number): string {
  return oblik(n, 'fajl', 'fajla', 'fajlova');
}

function oblik(n: number, jedan: string, dvaDoCetiri: string, ostalo: string): string {
  const [d, s] = [n % 10, n % 100];
  if (d === 1 && s !== 11) {
    return jedan;
  }
  return d >= 2 && d <= 4 && (s < 12 || s > 14) ? dvaDoCetiri : ostalo;
}
