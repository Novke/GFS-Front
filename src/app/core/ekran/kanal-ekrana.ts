// Kanal Ekrana predavanja (spec ekrana predavanja u deploy repou): `BroadcastChannel('gfs-ekran-<predavanjeId>')` između
// prozora istog pregledača. Konzola javlja izvođenje ovog predavanja čim ga učita, tabla da li je na Ekranu; Ekran po
// otvaranju pita. Server ne vidi ove poruke: Ekran aktivno izvođenje proverava i upitom, ovo je samo da prelaz bude odmah.

export type PorukaEkrana =
  /**
   * Konzola: izvođenje `id` ovog predavanja je aktivno (po učitavanju, kad prozor konzole dobije fokus i na `pitaj`).
   * `odgovor: true` = samo odgovor na `pitaj` (nastavnik ništa nije uradio), pa ne menja izbor na Ekranu.
   */
  | { tip: 'izvodjenje'; id: number; odgovor?: true }
  /** Tabla predavanja: da li treba da bude na Ekranu (otvorena tabla, dugme „Skloni sa Ekrana”, zatvaranje). */
  | { tip: 'tabla'; prikazana: boolean }
  /** Ekran: javite šta je otvoreno. */
  | { tip: 'pitaj' }
  /** Konzola ili tabla pre „Na monitor”: da li je Ekran već otvoren (tada se samo fokusira, ne učitava ponovo). */
  | { tip: 'ima-ekrana' }
  /** Ekran: odgovor na `ima-ekrana`. */
  | { tip: 'ekran' };

/** Koliko konzola ili tabla čeka odgovor Ekrana na `ima-ekrana` (isti pregledač: odgovor stiže za par milisekundi). */
export const EKRAN_ODGOVOR_MS = 250;

export const kanalEkrana = (predavanjeId: number): string => `gfs-ekran-${predavanjeId}`;

/** Putanja Ekrana predavanja (relativno na `<base href>`). */
export const ekranPredavanja = (id: number | string): string => `predavanja/${id}/ekran`;

/** Poruka sa kanala, ili `null` za sve što nije tačno jedan od oblika iz {@link PorukaEkrana}. */
export function procitajPoruku(p: unknown): PorukaEkrana | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  switch (o['tip']) {
    case 'izvodjenje':
      if (!Number.isSafeInteger(o['id']) || (o['id'] as number) <= 0) return null;
      return o['odgovor'] === true ? { tip: 'izvodjenje', id: o['id'] as number, odgovor: true } : { tip: 'izvodjenje', id: o['id'] as number };
    case 'tabla':
      return typeof o['prikazana'] === 'boolean' ? { tip: 'tabla', prikazana: o['prikazana'] } : null;
    case 'pitaj':
    case 'ima-ekrana':
    case 'ekran':
      return { tip: o['tip'] };
    default:
      return null;
  }
}

/** `BroadcastChannel` uz proveru da postoji (stari pregledač, testovi bez kanala: ništa se ne šalje ni ne prima). */
export class KanalEkrana {
  private kanal: BroadcastChannel | null;

  constructor(predavanjeId: number) {
    this.kanal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(kanalEkrana(predavanjeId));
  }

  posalji(p: PorukaEkrana): void {
    try {
      this.kanal?.postMessage(p);
    } catch {
      // zatvoren kanal: Ekran se ionako oslanja i na upit
    }
  }

  naPoruku(cb: (p: PorukaEkrana) => void): void {
    this.kanal?.addEventListener('message', (e: MessageEvent) => {
      const p = procitajPoruku(e.data);
      if (p) cb(p);
    });
  }

  zatvori(): void {
    this.kanal?.close();
    this.kanal = null;
  }
}

/**
 * Da li je Ekran predavanja otvoren u ovom pregledaču: `ima-ekrana`, pa čeka `ekran` najviše `cekajMs`. Bez
 * `BroadcastChannel`-a `false` (konzola i tabla tada otvaraju prozor kao pre).
 */
export function ekranOtvoren(predavanjeId: number, cekajMs = EKRAN_ODGOVOR_MS): Promise<boolean> {
  return new Promise(resolve => {
    const k = new KanalEkrana(predavanjeId);
    let gotovo = false;
    const kraj = (odgovor: boolean) => {
      if (gotovo) return;
      gotovo = true;
      clearTimeout(tajmer);
      k.zatvori();
      resolve(odgovor);
    };
    const tajmer = setTimeout(() => kraj(false), cekajMs);
    k.naPoruku(p => {
      if (p.tip === 'ekran') kraj(true);
    });
    k.posalji({ tip: 'ima-ekrana' });
  });
}
