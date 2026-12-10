/*
 * Pravila merača posete (spec podataka o učenju 4.2): čiste funkcije, vreme je broj milisekundi, bez Angular-a i bez DOM-a
 * (osim `crypto` za id posete). Merač (`pracenje-posete.ts`) ih zove na svaki tik i događaj.
 */

/** Posle poslednjeg znaka aktivnosti (dodir, klik, taster, skrol, točkić; na HTML materijalu i fokus u okviru) sekunda se još 2 minuta računa kao aktivna. */
export const AKTIVNOST_MS = 120_000;
/** Strana skrivena duže od ovoga (telefon zaključan, druga aplikacija): kad se vrati, počinje nova poseta. */
export const NOVA_POSETA_MS = 1_800_000;
/** Slajd je viđen kad je bar polovina na ekranu ovoliko neprekidno, dok je kartica vidljiva. */
export const SLAJD_VIDJEN_MS = 2_000;
/** Sažetak na ovoliko, samo dok aktivno vreme raste. */
export const SAZETAK_MS = 60_000;
/**
 * Vidljiva strana bez tika duže od ovoga: sistem je spavao (zatvoren laptop često ne javi `visibilitychange`, a tajmeri stoje), pa merač
 * to računa kao skrivanje od poslednjeg tika. Redovan tik je na 1 s; 30 s pokriva i zagušenu nit i usporene tajmere.
 */
export const PREKID_TIKOVA_MS = 30_000;
/** Najviše id-jeva u listi sažetka (server odbija listu dužu od 200). */
export const NAJVISE_ID = 200;

/** Stanje za jednu sekundu: vidljivost kartice, poslednji znak aktivnosti i (samo HTML materijal) fokus u okviru materijala. */
export interface StanjeSekunde {
  vidljivo: boolean;
  poslednjiZnakMs: number;
  fokusUOkviru?: boolean;
}

/**
 * Aktivna sekunda = kartica vidljiva **i** znak aktivnosti u poslednjih 120 s (granica uključena). Fokus u okviru HTML materijala je
 * znak dok traje (klikovi unutra se iz naloga ne vide); merač posle njegovog odlaska broji još 2 minuta od poslednje sekunde sa fokusom.
 */
export function aktivnaSekunda(s: StanjeSekunde, sadaMs: number): boolean {
  if (!s.vidljivo) {
    return false;
  }
  return s.fokusUOkviru === true || sadaMs - s.poslednjiZnakMs <= AKTIVNOST_MS;
}

/** Strana skrivena duže od 30 minuta (strogo) počinje novu posetu kad se vrati; `null` = nije skrivena. */
export function novaPoseta(skrivenoOdMs: number | null, sadaMs: number): boolean {
  return skrivenoOdMs !== null && sadaMs - skrivenoOdMs > NOVA_POSETA_MS;
}

/** Od poslednjeg tika vidljive strane prošlo je više od 30 s (strogo): sistem je spavao, strana je od tog tika bila "skrivena". */
export function prekidTikova(poslednjiTikMs: number, sadaMs: number): boolean {
  return sadaMs - poslednjiTikMs > PREKID_TIKOVA_MS;
}

/** Slajd na ekranu (bar 50 %, vidljiva kartica) od `vidljivOdMs` je viđen posle 2 s neprekidno; `null` = trenutno nije na ekranu. */
export function slajdVidjen(vidljivOdMs: number | null, sadaMs: number): boolean {
  return vidljivOdMs !== null && sadaMs - vidljivOdMs >= SLAJD_VIDJEN_MS;
}

/** 64 znaka, pa jedan bajt (0-255) daje tačno jedan znak bez pristrasnosti (`b & 63`). */
const ABECEDA_ID = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const DUZINA_ID = 22;

/** Slučajan id posete: 22 znaka `[A-Za-z0-9_-]` (132 bita) iz `crypto.getRandomValues`; server prima `[A-Za-z0-9_-]{8,40}`. */
export function noviIdPosete(): string {
  const bajtovi = crypto.getRandomValues(new Uint8Array(DUZINA_ID));
  let id = '';
  for (const b of bajtovi) {
    id += ABECEDA_ID[b & 63];
  }
  return id;
}
