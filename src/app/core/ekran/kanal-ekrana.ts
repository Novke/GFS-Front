// Kanal Ekrana predavanja (spec ekrana predavanja u deploy repou): `BroadcastChannel('gfs-ekran-<predavanjeId>')` između
// prozora istog pregledača. Konzola javlja izvođenje ovog predavanja čim ga učita, tabla da li je na Ekranu; Ekran po
// otvaranju pita. Server ne vidi ove poruke: Ekran aktivno izvođenje proverava i upitom, ovo je samo da prelaz bude odmah.

export type PorukaEkrana =
  /** Konzola: izvođenje `id` ovog predavanja je aktivno (po učitavanju i na `pitaj`). */
  | { tip: 'izvodjenje'; id: number }
  /** Tabla predavanja: da li treba da bude na Ekranu (otvorena tabla, dugme „Skloni sa Ekrana”, zatvaranje). */
  | { tip: 'tabla'; prikazana: boolean }
  /** Ekran: javite šta je otvoreno. */
  | { tip: 'pitaj' };

export const kanalEkrana = (predavanjeId: number): string => `gfs-ekran-${predavanjeId}`;

/** Putanja Ekrana predavanja (relativno na `<base href>`). */
export const ekranPredavanja = (id: number | string): string => `predavanja/${id}/ekran`;

/** Poruka sa kanala, ili `null` za sve što nije tačno jedan od oblika iz {@link PorukaEkrana}. */
export function procitajPoruku(p: unknown): PorukaEkrana | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  switch (o['tip']) {
    case 'izvodjenje':
      return Number.isSafeInteger(o['id']) && (o['id'] as number) > 0 ? { tip: 'izvodjenje', id: o['id'] as number } : null;
    case 'tabla':
      return typeof o['prikazana'] === 'boolean' ? { tip: 'tabla', prikazana: o['prikazana'] } : null;
    case 'pitaj':
      return { tip: 'pitaj' };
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
