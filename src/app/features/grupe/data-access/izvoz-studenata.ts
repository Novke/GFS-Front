import { GrupaStudentStat, procenat } from '../../../core/api/grupe.models';
import { formatIndeks } from '../../../shared/util/indeks.pipe';

/**
 * Izvoz spiska studenata grupe (tab Studenti, "Izvezi studente"): format, polja i pravila zapisa. Sve se radi u
 * pregledaču nad redovima koje tab već ima; server ne učestvuje.
 */

export type FormatIzvoza = 'csv' | 'json' | 'xml';
export const FORMATI_IZVOZA: readonly FormatIzvoza[] = ['csv', 'json', 'xml'];

/** Razdvajač kolona CSV-a: `;` otvara Excel na srpskom u kolonama, `,` je standard, tab je za lepljenje u tabelu. */
export type RazdvajacCsv = ';' | ',' | '\t';
export const RAZDVAJACI_CSV: readonly RazdvajacCsv[] = [';', ',', '\t'];

export type GrupaPolja = 'Osnovno' | 'Kontakt' | 'Lično' | 'Nastava';
type Vrednost = string | number | null;

export interface PoljeIzvoza {
  /** Ključ u JSON-u i ime elementa u XML-u. */
  kljuc: string;
  /** Zaglavlje kolone CSV-a i oznaka u dijalogu. */
  oznaka: string;
  grupa: GrupaPolja;
  vrednost: (r: GrupaStudentStat, grupa: string) => Vrednost;
}

const tekst = (v: string | null | undefined): string | null => {
  const t = v?.trim();
  return t ? t : null;
};

/** Sva polja, redom kojim idu u izvoz (redosled kolona ne zavisi od redosleda klikova). */
export const POLJA_IZVOZA: readonly PoljeIzvoza[] = [
  { kljuc: 'ime', oznaka: 'Ime', grupa: 'Osnovno', vrednost: r => tekst(r.student.ime) },
  { kljuc: 'prezime', oznaka: 'Prezime', grupa: 'Osnovno', vrednost: r => tekst(r.student.prezime) },
  {
    kljuc: 'indeks', oznaka: 'Indeks', grupa: 'Osnovno',
    vrednost: r => (tekst(r.student.indeks) ? formatIndeks(r.student.indeks, r.student.godina) : null),
  },
  { kljuc: 'godinaUpisa', oznaka: 'Godina upisa', grupa: 'Osnovno', vrednost: r => r.student.godina ?? null },
  { kljuc: 'grupa', oznaka: 'Grupa', grupa: 'Osnovno', vrednost: (_, g) => tekst(g) },
  { kljuc: 'email', oznaka: 'Email', grupa: 'Kontakt', vrednost: r => tekst(r.student.email) },
  { kljuc: 'telefon', oznaka: 'Telefon', grupa: 'Kontakt', vrednost: r => tekst(r.student.brojTelefona) },
  { kljuc: 'datumRodjenja', oznaka: 'Datum rođenja', grupa: 'Lično', vrednost: r => tekst(r.student.datumRodjenja) },
  { kljuc: 'opstina', oznaka: 'Opština', grupa: 'Lično', vrednost: r => tekst(r.student.opstina) },
  { kljuc: 'prisutnostProcenat', oznaka: 'Prisutnost (%)', grupa: 'Nastava', vrednost: r => procenat(r.prisutan, r.predavanja) },
  {
    kljuc: 'prisustva', oznaka: 'Prisustva', grupa: 'Nastava',
    vrednost: r => (r.predavanja > 0 ? `${r.prisutan}/${r.predavanja}` : null),
  },
  {
    kljuc: 'domaci', oznaka: 'Domaći', grupa: 'Nastava',
    vrednost: r => (r.domaciUkupno > 0 ? `${r.domaciUradjeno}/${r.domaciUkupno}` : null),
  },
  {
    kljuc: 'poslednjiTest', oznaka: 'Poslednji test', grupa: 'Nastava',
    vrednost: r => {
      const t = r.poslednjiTest;
      if (!t) return null;
      const poeni = t.poeni === null ? '—' : t.maxPoena ? `${t.poeni}/${t.maxPoena}` : String(t.poeni);
      return [tekst(t.tip) ?? 'Test', tekst(t.datum), poeni].filter(Boolean).join(', ');
    },
  },
];

export const GRUPE_POLJA: readonly GrupaPolja[] = ['Osnovno', 'Kontakt', 'Lično', 'Nastava'];
const KLJUCEVI = POLJA_IZVOZA.map(p => p.kljuc);

/** Prečice u dijalogu; "Sve" je posebno dugme. */
export const PRECICE_POLJA: readonly { naziv: string; polja: readonly string[] }[] = [
  { naziv: 'Samo ime', polja: ['ime', 'prezime'] },
  { naziv: 'Ime i indeks', polja: ['ime', 'prezime', 'indeks'] },
  { naziv: 'Ime, indeks i kontakt', polja: ['ime', 'prezime', 'indeks', 'email', 'telefon'] },
];

export interface IzborIzvoza {
  format: FormatIzvoza;
  razdvajac: RazdvajacCsv;
  /** Ključevi izabranih polja. */
  polja: string[];
}

export const PODRAZUMEVAN_IZBOR: IzborIzvoza = { format: 'csv', razdvajac: ';', polja: ['ime', 'prezime', 'indeks'] };

/** Ključevi u kanonskom redosledu, bez nepoznatih i duplikata. */
export function sredjenaPolja(polja: readonly unknown[]): string[] {
  return KLJUCEVI.filter(k => polja.includes(k));
}

// ---------------------------------------------------------------------------------------------------- zapis

/**
 * Ćelija CSV-a. Vrednost koja počinje sa `=`, `+`, `-`, `@`, tabom ili CR dobija `'` ispred: Excel i Google tabele je
 * inače čitaju kao formulu (ime sa javne forme upisa može biti `=HYPERLINK(...)`), a telefon `+381...` kao broj bez
 * plusa. Navodnici kad ćelija sadrži razdvajač, navodnik ili prelom reda.
 */
export function celijaCsv(v: Vrednost, razdvajac: RazdvajacCsv): string {
  if (v === null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return s.includes(razdvajac) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Tekst za XML: bez znakova koje XML 1.0 ne dozvoljava, sa escape-om `& < > " '`. */
export function xmlTekst(v: string): string {
  return v
    .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Ceo izvoz kao tekst (bez BOM-a); prazan string kad nijedno polje nije izabrano. */
export function zapisiIzvoz(redovi: readonly GrupaStudentStat[], izbor: IzborIzvoza, grupa: string): string {
  const polja = POLJA_IZVOZA.filter(p => izbor.polja.includes(p.kljuc));
  if (polja.length === 0) return '';
  const vrednosti = redovi.map(r => polja.map(p => p.vrednost(r, grupa)));
  switch (izbor.format) {
    case 'json':
      return JSON.stringify(vrednosti.map(red => Object.fromEntries(polja.map((p, i) => [p.kljuc, red[i]]))), null, 2);
    case 'xml': {
      const studenti = vrednosti.map(red =>
        ['  <student>', ...polja.map((p, i) => (red[i] === null ? `    <${p.kljuc}/>` : `    <${p.kljuc}>${xmlTekst(String(red[i]))}</${p.kljuc}>`)), '  </student>'].join('\n'),
      );
      return ['<?xml version="1.0" encoding="UTF-8"?>', `<studenti grupa="${xmlTekst(grupa)}">`, ...studenti, '</studenti>'].join('\n');
    }
    default: {
      const s = izbor.razdvajac;
      return [polja.map(p => celijaCsv(p.oznaka, s)), ...vrednosti.map(red => red.map(v => celijaCsv(v, s)))].map(red => red.join(s)).join('\r\n');
    }
  }
}

export const MIME_IZVOZA: Record<FormatIzvoza, string> = {
  csv: 'text/csv;charset=utf-8',
  json: 'application/json;charset=utf-8',
  xml: 'application/xml;charset=utf-8',
};

/** `studenti-GD-2025-2026-12-08.csv`: ime grupe bez znakova koje sistemi fajlova ne vole. */
export function imeFajlaIzvoza(grupa: string, format: FormatIzvoza, danas: Date = new Date()): string {
  const g = grupa.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'dj').replace(/Đ/g, 'Dj')
    .replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  const d = `${danas.getFullYear()}-${String(danas.getMonth() + 1).padStart(2, '0')}-${String(danas.getDate()).padStart(2, '0')}`;
  return `studenti-${g ? g + '-' : ''}${d}.${format}`;
}

/** Sadržaj fajla: CSV dobija UTF-8 BOM, da Excel pravilno prikaže č, ć, đ. */
export function sadrzajFajla(tekstIzvoza: string, format: FormatIzvoza): string {
  return format === 'csv' ? '﻿' + tekstIzvoza : tekstIzvoza;
}

// --------------------------------------------------------------------------------------------- poslednji izbor

/** Ključ u localStorage; van `gfs.prefs.v1`, da izvoz ne ulazi u početni paket aplikacije. */
export const IZVOZ_KLJUC = 'gfs.izvoz-studenata.v1';

function skladiste(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Poslednji izbor u ovom pregledaču; nepoznat ili oštećen zapis je podrazumevani izbor. */
export function ucitajIzbor(): IzborIzvoza {
  try {
    const v: unknown = JSON.parse(skladiste()?.getItem(IZVOZ_KLJUC) ?? 'null');
    if (typeof v !== 'object' || v === null) return { ...PODRAZUMEVAN_IZBOR };
    const o = v as Record<string, unknown>;
    const polja = Array.isArray(o['polja']) ? sredjenaPolja(o['polja']) : [];
    return {
      format: FORMATI_IZVOZA.includes(o['format'] as FormatIzvoza) ? (o['format'] as FormatIzvoza) : PODRAZUMEVAN_IZBOR.format,
      razdvajac: RAZDVAJACI_CSV.includes(o['razdvajac'] as RazdvajacCsv) ? (o['razdvajac'] as RazdvajacCsv) : PODRAZUMEVAN_IZBOR.razdvajac,
      polja: polja.length > 0 ? polja : [...PODRAZUMEVAN_IZBOR.polja],
    };
  } catch {
    return { ...PODRAZUMEVAN_IZBOR };
  }
}

export function sacuvajIzbor(izbor: IzborIzvoza): void {
  try {
    skladiste()?.setItem(IZVOZ_KLJUC, JSON.stringify(izbor));
  } catch {
    // pun ili zabranjen localStorage: izbor važi do zatvaranja taba
  }
}
