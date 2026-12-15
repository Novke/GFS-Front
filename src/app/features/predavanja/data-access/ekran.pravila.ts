import type { IzvodjenjeNaPredavanju } from '../../../core/api/prezentacije-predavanja.api';

/** Ekran pita za aktivno izvođenje predavanja ovoliko često (samo dok prozor nije skriven). */
export const EKRAN_PROVERA_MS = 3_000;
/**
 * Konzola je javila izvođenje kroz kanal: toliko dugo odgovor upita koji ga ne sadrži ne vraća Ekran na predavanje (upit je
 * možda krenuo pre nego što je izvođenje pokrenuto).
 */
export const NAGOVESTAJ_MS = 8_000;

/** Izvođenje završeno sa ekrana kraja (postolje, „Hvala!”): toliko ostaje na Ekranu pre povratka na predavanje. */
export const KRAJ_NA_EKRANU_MS = 20_000;

/** Šta je na Ekranu: prezentacija sa predavanja, tabla predavanja, ili naslov predavanja sa QR-om za čekiranje. */
export type RezimEkrana = { tip: 'izvodjenje'; id: number } | { tip: 'tabla' } | { tip: 'predavanje' };

/** Najnovije (najveći id) aktivno izvođenje sa liste, osim onih za koja Ekran već zna da su završena. */
export function aktivnoIzvodjenje(lista: readonly IzvodjenjeNaPredavanju[], zavrsena: ReadonlySet<number>): number | null {
  let id: number | null = null;
  for (const iz of lista) {
    if (iz.status === 'AKTIVNO' && !zavrsena.has(iz.id) && (id === null || iz.id > id)) id = iz.id;
  }
  return id;
}

/** Prednost: prezentacija u toku, pa tabla, pa predavanje. */
export function rezimEkrana(izvodjenje: number | null, tablaPrikazana: boolean): RezimEkrana {
  if (izvodjenje !== null) return { tip: 'izvodjenje', id: izvodjenje };
  return tablaPrikazana ? { tip: 'tabla' } : { tip: 'predavanje' };
}

/**
 * Izvođenje koje Ekran prikazuje posle odgovora upita (`izUpita`), uz nagoveštaj kanala: nagoveštaj mlađi od
 * {@link NAGOVESTAJ_MS} pobeđuje odgovor koji ga ne vidi; završeno izvođenje se nikad ne vraća.
 */
export function posleUpita(
  izUpita: number | null,
  nagovestaj: { id: number; vreme: number } | null,
  sada: number,
  zavrsena: ReadonlySet<number>,
): number | null {
  const svez = nagovestaj && !zavrsena.has(nagovestaj.id) && sada - nagovestaj.vreme < NAGOVESTAJ_MS ? nagovestaj.id : null;
  if (svez !== null && (izUpita === null || izUpita < svez)) return svez;
  return izUpita;
}
