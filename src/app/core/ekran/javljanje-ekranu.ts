import { DestroyRef, Signal, effect, inject, untracked } from '@angular/core';

import { KanalEkrana, PorukaEkrana } from './kanal-ekrana';

/** Šta prozor javlja Ekranu kog predavanja; `null` = ne javlja ništa (kanal zatvoren). */
export interface JavljanjeEkranu { predavanjeId: number; poruka: PorukaEkrana; }

/** Jednakost za `computed` izvora: ista poruka istom predavanju se ne šalje ponovo. */
export const istoJavljanje = (a: JavljanjeEkranu | null, b: JavljanjeEkranu | null): boolean =>
  a === b || (!!a && !!b && a.predavanjeId === b.predavanjeId && JSON.stringify(a.poruka) === JSON.stringify(b.poruka));

/**
 * Javlja Ekranu predavanja `izvor().poruka` odmah, pri svakoj promeni i na Ekranovo `pitaj` (Ekran otvoren posle ovog
 * prozora). Kanal sledi predavanje iz izvora. `naOdlasku` ide pri `pagehide`, pri promeni predavanja i pri uništenju
 * (tabla: `prikazana: false`, da Ekran ne čeka zatvorenu tablu); posle povratka iz bfcache-a ponovo ide trenutna poruka.
 * Poziva se u injection kontekstu (konstruktor komponente).
 */
export function javljajEkranu(izvor: Signal<JavljanjeEkranu | null>, naOdlasku?: PorukaEkrana): void {
  let kanal: KanalEkrana | null = null;
  let predavanjeId: number | null = null;

  const zatvori = () => {
    if (kanal && naOdlasku) kanal.posalji(naOdlasku);
    kanal?.zatvori();
    kanal = null;
    predavanjeId = null;
  };

  effect(() => {
    const j = izvor();
    untracked(() => {
      if ((j?.predavanjeId ?? null) !== predavanjeId) {
        zatvori();
        if (j) {
          const k = new KanalEkrana(j.predavanjeId);
          k.naPoruku(p => {
            const t = p.tip === 'pitaj' ? untracked(izvor) : null;
            if (t) k.posalji(t.poruka);
          });
          kanal = k;
          predavanjeId = j.predavanjeId;
        }
      }
      if (j) kanal?.posalji(j.poruka);
    });
  });

  const odlazak = () => {
    if (kanal && naOdlasku) kanal.posalji(naOdlasku);
  };
  const povratak = (e: PageTransitionEvent) => {
    const j = e.persisted ? untracked(izvor) : null;
    if (j) kanal?.posalji(j.poruka);
  };
  window.addEventListener('pagehide', odlazak);
  window.addEventListener('pageshow', povratak);
  inject(DestroyRef).onDestroy(() => {
    window.removeEventListener('pagehide', odlazak);
    window.removeEventListener('pageshow', povratak);
    zatvori();
  });
}
