/*
 * Šifra predmeta (spec šifre predmeta i adrese `/student`, 3.1): 2 do 6 znakova, samo A-Z i 0-9, bar jedno slovo. Kanonski oblik
 * je velikim slovima (`UUPR`), u adresi malim (`/student/uupr`). Isto pravilo i isti spisak rezervisanih ima backend
 * (`Sifra.REZERVISANE`); server je jedini sudija, front samo ranije kaže šta ne valja. Bez uvoza: koristi ga i nalog studenta
 * (javna ruta, allow-lista `gfs/javna-ruta-uvozi`) i nastavnik (dijalog predmeta, zaglavlje predmeta).
 */

/** Pravilo na kanonskom obliku: 2-6 znakova A-Z i 0-9, bar jedno slovo (šifra od samih cifara bi se mešala sa brojem predmeta). */
export const PRAVILO_SIFRE = /^(?=.*[A-Z])[A-Z0-9]{2,6}$/u;

/**
 * Rezervisane reči: segmenti studentskog dela kraći od 7 znakova (`CAS`, `JA`, `MOODLE`, `TEST`) i reči koje bi to mogle
 * postati. `pocetna`, `predmeti`, `predmet`, `racunar` i `prezentacija` su duži od 6 znakova, pa ne mogu biti šifra.
 */
export const REZERVISANE_SIFRE: readonly string[] = ['CAS', 'JA', 'MOODLE', 'NALOG', 'UPIS', 'UZIVO', 'POMOC', 'ODJAVA', 'TEST'];

/** Najviše znakova u šifri (i u predlogu). */
export const NAJVISE_ZNAKOVA = 6;

export const PORUKA_OBLIK_SIFRE = 'Šifra ima 2 do 6 znakova: slova A-Z i cifre, bar jedno slovo.';

/** Kanonski oblik unosa: bez razmaka na krajevima, velikim slovima (`' uupr '` -> `UUPR`). */
export function kanonskaSifra(v: string | null | undefined): string {
  return (v ?? '').trim().toUpperCase();
}

/** Poruka greške za unos (kao na serveru) ili `null` kad je šifra ispravna. Prazan unos je „Šifra je obavezna.“. */
export function greskaSifre(v: string | null | undefined): string | null {
  const s = kanonskaSifra(v);
  if (s === '') {
    return 'Šifra je obavezna.';
  }
  if (!PRAVILO_SIFRE.test(s)) {
    return PORUKA_OBLIK_SIFRE;
  }
  return REZERVISANE_SIFRE.includes(s) ? `Šifra ${s} je rezervisana.` : null;
}

/** Latinica bez dijakritika (`Č` -> `C`, `Đ` -> `D`); ostali znaci ostaju. */
function bezDijakritika(v: string): string {
  return v.normalize('NFD').replace(/\p{M}/gu, '').replace(/Đ/gu, 'D').replace(/đ/gu, 'd');
}

/**
 * Predlog šifre iz naziva: početna slova reči, bez dijakritika, najviše {@link NAJVISE_ZNAKOVA}, velikim slovima
 * („Uvod u primenu računara“ -> `UUPR`). Reč je niz slova i cifara; sve ostalo (crtica, zagrada, tačka) ih deli. Kad iz reči
 * ispadne manje od 2 znaka (naziv od jedne reči, „Fizika“), predlog je početak naziva (`FIZI`). Prazan naziv daje `''`.
 * Predlog može biti rezervisan ili zauzet: to kaže provera, kao i za ručni unos.
 */
export function predlogSifre(naziv: string | null | undefined): string {
  const reci = bezDijakritika(naziv ?? '').toUpperCase().match(/[A-Z0-9]+/gu) ?? [];
  const pocetna = reci.map(r => r[0]).join('').slice(0, NAJVISE_ZNAKOVA);
  if (pocetna.length >= 2 && /[A-Z]/u.test(pocetna)) {
    return pocetna;
  }
  return reci.join('').slice(0, 4);
}

/**
 * Segment adrese predmeta na nalogu studenta: šifra malim slovima, a predmet bez šifre svoj broj
 * (`uAdresu('UUPR', 1)` -> `uupr`, `uAdresu(null, 1)` -> `1`).
 */
export function uAdresu(sifra: string | null | undefined, id: number): string {
  const s = kanonskaSifra(sifra);
  return s === '' ? String(id) : s.toLowerCase();
}

/** Početak adrese za studente kako se piše ljudima, bez šeme: `gfs.trif.rs/student/` (pod drugim `<base href>` i sa njim). */
export function osnovaAdreseStudenta(baseUri: string): string {
  const osnova = new URL('./', baseUri);
  return `${osnova.host}${osnova.pathname}student/`;
}

/**
 * Adresa predmeta za studente kako se piše ljudima, bez šeme (`gfs.trif.rs/student/uupr`; pod drugim `<base href>` i sa
 * njim: `x.rs/gfs/student/uupr`). `baseUri` je `document.baseURI`.
 */
export function adresaZaStudente(baseUri: string, sifra: string | null | undefined, id: number): string {
  return osnovaAdreseStudenta(baseUri) + uAdresu(sifra, id);
}
