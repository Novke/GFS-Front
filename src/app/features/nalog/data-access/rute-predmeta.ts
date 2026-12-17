import type { UrlMatcher, UrlSegment } from '@angular/router';

/*
 * Matcheri ruta predmeta na nalogu studenta (spec šifre predmeta i adrese `/student`, 4.1): `/student/<predmet>[/<odeljak>]`,
 * `/student/<predmet>/vezbanje/<tipId>` i `/student/<predmet>/materijal/<fajlId>`. Namerno **bez uvoza** (osim tipova rutera):
 * tabela ruta naloga (`nalog.routes.ts`) je svoj lenji paket, a sve što ona uvozi rollup stavlja uz nju; kad bi ovaj fajl uvozio
 * `adresa-predmeta` ili `shared/util/sifra-predmeta`, strane predmeta bi vukle celu tabelu ruta (sa čuvarima) u svoj paket
 * (budžet `e2e/lenji-pregled.spec.ts`). Zato su ovde kopije provere segmenta i rezervisanih reči; spec proverava da su iste.
 */

/** Rezervisane reči (kopija `REZERVISANE_SIFRE` iz `shared/util/sifra-predmeta`; `rute-predmeta.spec.ts` proverava jednakost). */
export const REZERVISANO_U_RUTI: readonly string[] = ['CAS', 'JA', 'MOODLE', 'NALOG', 'UPIS', 'UZIVO', 'POMOC', 'ODJAVA', 'TEST'];

/** Odeljci strane predmeta kao poslednji segment adrese; `casovi` je podrazumevan (kanonska adresa je bez njega). */
export const ODELJCI_PREDMETA: readonly string[] = ['casovi', 'ispiti', 'vezbanje', 'istorija', 'ocena', 'testovi'];

const SEGMENT_PREDMETA = /^[A-Za-z0-9]{1,6}$/u;
const BROJ = /^[1-9]\d{0,14}$/u;

/** Segment koji može biti predmet: 1-6 slova i cifara, nije rezervisana reč (isto što `jeSegmentPredmeta`). */
function segmentPredmeta(s: string): boolean {
  return SEGMENT_PREDMETA.test(s) && !REZERVISANO_U_RUTI.includes(s.toUpperCase());
}

/** `<predmet>` ili `<predmet>/<odeljak>`: parametri `predmet` i `odeljak` (strana predmeta). */
export const predmetMatcher: UrlMatcher = (segmenti: UrlSegment[]) => {
  if (segmenti.length < 1 || segmenti.length > 2 || !segmentPredmeta(segmenti[0].path)) {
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
function predmetSaBrojem(rec: string, ime: string): UrlMatcher {
  return (segmenti: UrlSegment[]) =>
    segmenti.length === 3 && segmentPredmeta(segmenti[0].path) && segmenti[1].path === rec && BROJ.test(segmenti[2].path)
      ? { consumed: segmenti, posParams: { predmet: segmenti[0], [ime]: segmenti[2] } }
      : null;
}

/** Vežbanje jednog tipa: `<predmet>/vezbanje/<tipId>`. */
export const vezbanjeMatcher = predmetSaBrojem('vezbanje', 'tipId');

/** HTML materijal: `<predmet>/materijal/<fajlId>`. */
export const materijalMatcher = predmetSaBrojem('materijal', 'fajlId');
