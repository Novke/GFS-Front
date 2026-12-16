import type { UrlMatcher, UrlSegment } from '@angular/router';

import { REZERVISANE_SIFRE, uAdresu } from '../../../shared/util/sifra-predmeta';

/*
 * Adresa predmeta na nalogu studenta (spec šifre predmeta i adrese `/student`, 4.1-4.3): `/student/<predmet>[/<odeljak>]`, gde je
 * `<predmet>` šifra malim slovima (`uupr`) ili, za predmet bez šifre, njegov broj (`1`). Čiste funkcije i matcheri ruta, bez
 * Angular servisa (tipovi rutera samo kao tipovi). Stari oblik `/nalog/predmet/<id>?k=…&deo=…` prevodi {@link novaAdresa}.
 */

/** Koren studentskog dela u adresi (do 2026-12 `nalog`; stari prefiks i dalje radi kroz preusmerenje). */
export const STUDENT = '/student';

/** Segment predmeta u adresi: 1-6 slova i cifara (šifra ili broj), bez obzira na veličinu slova. */
const SEGMENT_PREDMETA = /^[A-Za-z0-9]{1,6}$/u;
const BROJ = /^[1-9]\d{0,14}$/u;

/** Kartice strane predmeta i delovi Materijala (isti nazivi kao `KarticaPredmeta` i `DeoMaterijala`). */
export type KarticaAdrese = 'materijali' | 'istorija' | 'ocena' | 'testovi';
export type DeoAdrese = 'casovi' | 'ispiti' | 'vezbanje';

/** Odeljci strane predmeta kao poslednji segment adrese; `casovi` je podrazumevan (adresa bez odeljka). */
export const ODELJCI_PREDMETA: readonly string[] = ['casovi', 'ispiti', 'vezbanje', 'istorija', 'ocena', 'testovi'];

/** Segment koji može biti predmet: 1-6 slova i cifara i nije rezervisana reč (`cas`, `ja`, `test`...). */
export function jeSegmentPredmeta(s: string | null | undefined): boolean {
  return typeof s === 'string' && SEGMENT_PREDMETA.test(s) && !REZERVISANE_SIFRE.includes(s.toUpperCase());
}

/** Predmet iz spiska po segmentu adrese: broj = id, inače šifra bez obzira na veličinu slova. Nema ga: `null`. */
export function nadjiPredmet<T extends { id: number; sifra?: string | null }>(lista: readonly T[], segment: string | number): T | null {
  const s = String(segment);
  if (BROJ.test(s)) {
    return lista.find(p => p.id === Number(s)) ?? null;
  }
  const sifra = s.toUpperCase();
  return lista.find(p => typeof p.sifra === 'string' && p.sifra.toUpperCase() === sifra) ?? null;
}

/** Kartica i deo Materijala iz odeljka adrese; nepoznato ili prazno = Materijali, Časovi. */
export function polozajIzOdeljka(odeljak: string | null | undefined): { kartica: KarticaAdrese; deo: DeoAdrese } {
  switch (odeljak) {
    case 'istorija':
    case 'ocena':
    case 'testovi':
      return { kartica: odeljak, deo: 'casovi' };
    case 'ispiti':
    case 'vezbanje':
      return { kartica: 'materijali', deo: odeljak };
    default:
      return { kartica: 'materijali', deo: 'casovi' };
  }
}

/** Odeljak adrese za karticu i deo; Materijali, Časovi su bez odeljka (`null`). */
export function odeljakPolozaja(kartica: KarticaAdrese, deo: DeoAdrese = 'casovi'): string | null {
  if (kartica !== 'materijali') {
    return kartica;
  }
  return deo === 'casovi' ? null : deo;
}

/** Kanonska adresa predmeta: `/student/uupr`, `/student/uupr/ispiti`, `/student/1/ocena` (predmet bez šifre). */
export function adresaPredmeta(p: { id: number; sifra?: string | null }, odeljak: string | null = null): string {
  const osnova = `${STUDENT}/${uAdresu(p.sifra, p.id)}`;
  return odeljak ? `${osnova}/${odeljak}` : osnova;
}

/** Stara adresa predmeta (`/nalog/predmet/<id>[/vezbanje/<tip>|/materijal/<fajl>]?k=…&deo=…&nivo=…`), razložena. */
export interface StaraAdresa {
  k?: string | null;
  deo?: string | null;
  tipId?: string | null;
  fajlId?: string | null;
  nivo?: string | null;
}

/**
 * Nova adresa za staru (spec 4.3): `?k=istorija|ocena|testovi` i `?deo=ispiti|vezbanje` postaju odeljak (kartica ima prednost,
 * kao na staroj strani), vežbanje jednog tipa nosi `?nivo=`, a HTML materijal `?deo=` (povratak u isti deo Materijala).
 */
export function novaAdresa(p: { id: number; sifra?: string | null }, stara: StaraAdresa): { putanja: string; upit: Record<string, string> } {
  const osnova = adresaPredmeta(p);
  if (stara.tipId && BROJ.test(stara.tipId)) {
    const upit: Record<string, string> = stara.nivo === '1' || stara.nivo === '2' || stara.nivo === '3' ? { nivo: stara.nivo } : {};
    return { putanja: `${osnova}/vezbanje/${stara.tipId}`, upit };
  }
  if (stara.fajlId && BROJ.test(stara.fajlId)) {
    const upit: Record<string, string> = stara.deo === 'ispiti' || stara.deo === 'vezbanje' ? { deo: stara.deo } : {};
    return { putanja: `${osnova}/materijal/${stara.fajlId}`, upit };
  }
  const k = stara.k === 'istorija' || stara.k === 'ocena' || stara.k === 'testovi' ? stara.k : 'materijali';
  const deo = stara.deo === 'ispiti' || stara.deo === 'vezbanje' ? stara.deo : 'casovi';
  return { putanja: adresaPredmeta(p, odeljakPolozaja(k, deo)), upit: {} };
}

/** Putanja bez upita i heša (`/student/uupr?x=1#a` -> `/student/uupr`). */
export function bezUpita(url: string): string {
  return url.split(/[?#]/u, 1)[0];
}

// ------------------------------------------------------------------------------------------------------------- matcheri

/** `<predmet>` ili `<predmet>/<odeljak>`: parametri `predmet` i `odeljak` (strana predmeta). */
export const predmetMatcher: UrlMatcher = (segmenti: UrlSegment[]) => {
  if (segmenti.length < 1 || segmenti.length > 2 || !jeSegmentPredmeta(segmenti[0].path)) {
    return null;
  }
  if (segmenti.length === 2 && !ODELJCI_PREDMETA.includes(segmenti[1].path)) {
    return null;
  }
  const posParams: Record<string, UrlSegment> = { predmet: segmenti[0] };
  if (segmenti.length === 2) {
    posParams['odeljak'] = segmenti[1];
  }
  return { consumed: segmenti, posParams };
};

/** `<predmet>/<reč>/<broj>`: parametri `predmet` i `ime` (npr. `vezbanje/:tipId`, `materijal/:fajlId`). */
export function predmetSaBrojem(rec: string, ime: string): UrlMatcher {
  return (segmenti: UrlSegment[]) =>
    segmenti.length === 3 && jeSegmentPredmeta(segmenti[0].path) && segmenti[1].path === rec && BROJ.test(segmenti[2].path)
      ? { consumed: segmenti, posParams: { predmet: segmenti[0], [ime]: segmenti[2] } }
      : null;
}

/** Vežbanje jednog tipa: `<predmet>/vezbanje/<tipId>`. */
export const vezbanjeMatcher = predmetSaBrojem('vezbanje', 'tipId');

/** HTML materijal: `<predmet>/materijal/<fajlId>`. */
export const materijalMatcher = predmetSaBrojem('materijal', 'fajlId');
