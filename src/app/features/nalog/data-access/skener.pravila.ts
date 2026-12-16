/**
 * Skener QR-a unutar aplikacije (spec „Aplikacija i obaveštenja“ 4.5) u dva režima:
 * - `cas` (tab Čas): prihvata **samo** našu adresu čekiranja, isti origin i putanju `student/cas/<token>` ispod `<base href>`;
 * - `racunar` (kartica testa „samo na računaru“): prihvata **samo** QR prijave računara sa `/r`, putanju `student/racunar/<token>`.
 * Stari prefiks `nalog/...` (QR-ovi i ekrani pre adrese `/student`, 2026-12) prolazi isto, a pogodak uvek vodi pod `/student`.
 * Upit i heš se odbacuju; sve ostalo je „Ovo nije QR za čekiranje.“, odnosno „Ovo nije QR sa računara.“.
 */

export type RezimSkenera = 'cas' | 'racunar';

/** Token iz QR-a (`<predavanjeId>.<22 znaka>` za čekiranje danas; ovde samo bezbedan skup znakova, server proverava ostalo). */
const TOKEN = /^[A-Za-z0-9._~-]{1,200}$/u;

/** Putanja ispod `<base href>` na koju pogodak vodi (bez kose crte na kraju; posle nje tačno jedan segment, token). */
const PUTANJA: Record<RezimSkenera, string> = { cas: 'student/cas', racunar: 'student/racunar' };

/** Putanje koje režim prihvata u QR-u: nova i stara (`nalog/...`). */
const PRIHVATA: Record<RezimSkenera, readonly string[]> = {
  cas: ['student/cas', 'nalog/cas'],
  racunar: ['student/racunar', 'nalog/racunar'],
};

function tokenIzPutanje(tekst: string, baseUri: string, putanje: readonly string[]): string | null {
  let url: URL;
  let osnova: URL;
  try {
    url = new URL(tekst.trim());
    osnova = new URL('./', baseUri);
  } catch {
    return null;
  }
  if (url.origin !== osnova.origin || !url.pathname.startsWith(osnova.pathname)) {
    return null;
  }
  const ostatak = url.pathname.slice(osnova.pathname.length);
  const putanja = putanje.find(p => ostatak.startsWith(`${p}/`));
  if (putanja === undefined) {
    return null;
  }
  const segment = ostatak.slice(putanja.length + 1);
  if (segment === '' || segment.includes('/')) {
    return null;
  }
  let token: string;
  try {
    token = decodeURIComponent(segment);
  } catch {
    return null;
  }
  return TOKEN.test(token) ? token : null;
}

/** QR čekiranja sa table: token iz `student/cas/<token>` (ili starog `nalog/cas/<token>`), inače `null`. */
export function tokenIzQr(tekst: string, baseUri: string): string | null {
  return tokenIzPutanje(tekst, baseUri, PRIHVATA.cas);
}

/** QR prijave računara sa `/r`: token iz `student/racunar/<token>` (ili starog `nalog/racunar/<token>`), inače `null`. */
export function racunarTokenIzQr(tekst: string, baseUri: string): string | null {
  return tokenIzPutanje(tekst, baseUri, PRIHVATA.racunar);
}

/** Token za režim skenera (`cas` ili `racunar`), ili `null` kad QR nije onaj koji režim traži. */
export function tokenZaRezim(rezim: RezimSkenera, tekst: string, baseUri: string): string | null {
  return rezim === 'racunar' ? racunarTokenIzQr(tekst, baseUri) : tokenIzQr(tekst, baseUri);
}

/** Ruta aplikacije na koju vodi pogodak: čekiranje ili postojeća strana odobrenja računara. */
export function adresaPogotka(rezim: RezimSkenera, token: string): string {
  return `/${PUTANJA[rezim]}/${encodeURIComponent(token)}`;
}

export const PORUKA_NIJE_NAS_QR = 'Ovo nije QR za čekiranje.';
export const PORUKA_NIJE_QR_RACUNARA = 'Ovo nije QR sa računara.';

/** Tekstovi skenera po režimu. `cas` su tačno tekstovi koje je skener imao pre režima `racunar`. */
export interface TekstoviSkenera {
  dugme: string;
  preDozvole: string;
  bezKamereTekst: string;
  dozvolaSluzi: string;
  slikaj: string;
  video: string;
  nijeNas: string;
  nemaQrNaSlici: string;
  slikaNecitljiva: string;
  citacNedostupan: string;
}

export const TEKSTOVI_SKENERA: Record<RezimSkenera, TekstoviSkenera> = {
  cas: {
    dugme: 'Skeniraj QR sa table',
    preDozvole: 'Treba nam kamera samo za QR sa table. Slobodno dozvoli.',
    bezKamereTekst: 'Ovaj browser ne može da koristi kameru ovde. Slikaj tablu, pa ćemo pročitati QR sa slike.',
    dozvolaSluzi: 'Služi samo za QR sa table.',
    slikaj: 'Slikaj tablu',
    video: 'Kamera: usmeri je na QR sa table',
    nijeNas: PORUKA_NIJE_NAS_QR,
    nemaQrNaSlici: 'Na slici nema QR-a. Slikaj ponovo izbliza, ili otvori kameru telefona i skeniraj QR sa table.',
    slikaNecitljiva: 'Slika ne može da se pročita. Otvori kameru telefona i skeniraj QR sa table.',
    citacNedostupan: 'Čitač QR-a nije dostupan. Otvori kameru telefona i skeniraj QR sa table.',
  },
  racunar: {
    dugme: 'Skeniraj QR sa računara',
    preDozvole: 'Treba nam kamera samo za QR sa ekrana računara. Slobodno dozvoli.',
    bezKamereTekst: 'Ovaj browser ne može da koristi kameru ovde. Slikaj ekran računara, pa ćemo pročitati QR sa slike.',
    dozvolaSluzi: 'Služi samo za QR sa ekrana računara.',
    slikaj: 'Slikaj ekran',
    video: 'Kamera: usmeri je na QR sa ekrana računara',
    nijeNas: PORUKA_NIJE_QR_RACUNARA,
    nemaQrNaSlici: 'Na slici nema QR-a. Slikaj ponovo izbliza, ili otvori kameru telefona i skeniraj QR sa računara.',
    slikaNecitljiva: 'Slika ne može da se pročita. Otvori kameru telefona i skeniraj QR sa računara.',
    citacNedostupan: 'Čitač QR-a nije dostupan. Otvori kameru telefona i skeniraj QR sa računara.',
  },
};

/** Uputstvo kad je kamera odbijena, po telefonu (iPhone: Safari/aplikacija; Android: katanac pored adrese). */
export function uputstvoZaKameru(uredjaj: 'iphone' | 'android' | 'racunar'): string {
  if (uredjaj === 'iphone') {
    return 'iPhone: Settings (Podešavanja) → Apps → Safari → Camera (Kamera) → Allow (Dozvoli), pa se vrati ovde.';
  }
  if (uredjaj === 'android') {
    return 'Android: dodirni katanac ili ⓘ levo od adrese → Dozvole → Kamera → Dozvoli. U aplikaciji: dugo pritisni ikonicu GFS → ⓘ → Dozvole.';
  }
  return 'Dozvoli kameru u podešavanjima sajta (ikonica levo od adrese), pa pokušaj ponovo.';
}
