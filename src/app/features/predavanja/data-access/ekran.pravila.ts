import type { IzvodjenjeNaPredavanju } from '../../../core/api/prezentacije-predavanja.api';

/** Ekran pita za aktivno izvođenje predavanja ovoliko često (samo dok prozor nije skriven). */
export const EKRAN_PROVERA_MS = 3_000;
/** Upit koji visi duže od ovoga se odbacuje (sledeća provera pita ponovo). */
export const EKRAN_UPIT_ROK_MS = 10_000;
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
 * Poslednja poruka konzole o izvođenju: `izbor` = nastavnik je tu konzolu otvorio ili koristio (učitavanje, fokus prozora);
 * bez njega je to samo odgovor na `pitaj` Ekrana.
 */
export interface Nagovestaj { id: number; vreme: number; izbor: boolean }

/**
 * Izvođenje koje Ekran prikazuje posle odgovora upita (`lista` = sva izvođenja predavanja). Izbor nastavnika (konzola koju je
 * poslednju koristio) ostaje na Ekranu dok je na listi aktivan, i kad je starije od drugog aktivnog. Inače najnovije aktivno,
 * osim kad je nagoveštaj mlađi od {@link NAGOVESTAJ_MS}, a upit ga još ne vidi (krenuo je pre pokretanja): tada nagoveštaj,
 * ako je izbor ili noviji od najnovijeg. Završeno izvođenje (Ekran ga je video završeno ili ga upit vidi završeno) nikad.
 */
export function posleUpita(
  lista: readonly IzvodjenjeNaPredavanju[],
  nagovestaj: Nagovestaj | null,
  sada: number,
  zavrsena: ReadonlySet<number>,
): number | null {
  const najnovije = aktivnoIzvodjenje(lista, zavrsena);
  const n = nagovestaj && !zavrsena.has(nagovestaj.id) ? nagovestaj : null;
  if (!n) return najnovije;
  const uListi = lista.find(iz => iz.id === n.id);
  if (uListi) return uListi.status === 'AKTIVNO' && n.izbor ? n.id : najnovije;
  const svez = sada - n.vreme < NAGOVESTAJ_MS;
  return svez && (n.izbor || najnovije === null || najnovije < n.id) ? n.id : najnovije;
}
