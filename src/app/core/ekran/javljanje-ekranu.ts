import { DestroyRef, Signal, effect, inject, untracked } from '@angular/core';

import { KanalEkrana, PorukaEkrana } from './kanal-ekrana';

/** Najmanji razmak između dva javljanja zbog klika ili tastera u istom prozoru. */
export const RADNJA_MS = 1000;

/** Šta prozor javlja Ekranu kog predavanja; `null` = ne javlja ništa (kanal zatvoren). */
export interface JavljanjeEkranu { predavanjeId: number; poruka: PorukaEkrana; }

/** Jednakost za `computed` izvora: ista poruka istom predavanju se ne šalje ponovo. */
export const istoJavljanje = (a: JavljanjeEkranu | null, b: JavljanjeEkranu | null): boolean =>
  a === b || (!!a && !!b && a.predavanjeId === b.predavanjeId && JSON.stringify(a.poruka) === JSON.stringify(b.poruka));

/**
 * Javlja Ekranu predavanja `izvor().poruka` odmah, pri svakoj promeni, kad prozor dobije fokus ili postane vidljiv, pri
 * kliku ili tasteru u prozoru (najviše jednom u {@link RADNJA_MS}), i na
 * Ekranovo `pitaj` (Ekran otvoren posle ovog prozora; izvođenje tada ide sa `odgovor: true`). Kanal sledi predavanje iz izvora. `naOdlasku` ide pri `pagehide`, pri promeni predavanja i pri uništenju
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
            if (t) k.posalji(t.poruka.tip === 'izvodjenje' ? { ...t.poruka, odgovor: true } : t.poruka);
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
  /** Prozor u kom nastavnik radi (fokus, vidljiva kartica) ponovo javlja svoje: od dve konzole istog predavanja na Ekranu je ona poslednja korišćena. */
  const fokus = () => {
    const j = document.hidden ? null : untracked(izvor);
    if (j) kanal?.posalji(j.poruka);
  };
  /**
   * Klik ili taster u prozoru znači isto što i fokus, i kad pregledač fokus nije javio (prozor bez fokusa sistema, prelaz
   * kartice bez `visibilitychange`; viđeno u pravom Chrome-u). Najviše jednom u {@link RADNJA_MS}, bez provere `hidden`.
   */
  let poslednjaRadnja = Number.NEGATIVE_INFINITY;
  const radnja = () => {
    const sada = Date.now();
    if (sada - poslednjaRadnja < RADNJA_MS) return;
    poslednjaRadnja = sada;
    const j = untracked(izvor);
    if (j) kanal?.posalji(j.poruka);
  };
  const opcijeRadnje: AddEventListenerOptions = { capture: true, passive: true };
  window.addEventListener('pagehide', odlazak);
  window.addEventListener('pageshow', povratak);
  window.addEventListener('focus', fokus);
  document.addEventListener('visibilitychange', fokus);
  window.addEventListener('pointerdown', radnja, opcijeRadnje);
  window.addEventListener('keydown', radnja, opcijeRadnje);
  inject(DestroyRef).onDestroy(() => {
    window.removeEventListener('pagehide', odlazak);
    window.removeEventListener('pageshow', povratak);
    window.removeEventListener('focus', fokus);
    document.removeEventListener('visibilitychange', fokus);
    window.removeEventListener('pointerdown', radnja, opcijeRadnje);
    window.removeEventListener('keydown', radnja, opcijeRadnje);
    zatvori();
  });
}
