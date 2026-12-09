import { DOCUMENT, Injectable, InjectionToken, Signal, inject, signal } from '@angular/core';

/*
 * Merenje širine teksta kartice mesta (spec 8.4): canvas `measureText` sa „IBM Plex Sans“ na 100 px, rezultat u em, keš po
 * (težina, tekst). Cifre u stanju menja pozivalac (`cifreUNule` u `izgledKartice`), ne ovo merilo. Kad se fontovi učitaju
 * (`document.fonts.ready`), keš se prazni i `verzija` raste, pa raspored koji je čita računa ponovo.
 */

/** Širina teksta u em za težinu 400, 600 ili 700. */
export type Mera = (tekst: string, tezina: 400 | 600 | 700) => number;

/** Pravi 2D kontekst za merenje; `null` kad canvasa nema (jsdom), pa važi zamena 0,6 em po znaku. */
export const KONTEKST_MERENJA = new InjectionToken<() => CanvasRenderingContext2D | null>('KONTEKST_MERENJA', {
  providedIn: 'root',
  factory: () => {
    const d = inject(DOCUMENT);
    return () => d.createElement('canvas').getContext('2d');
  },
});

const FONT = '"IBM Plex Sans"';
const TEZINE = [400, 600, 700] as const;
/** Širina znaka bez canvasa (jsdom): blizu proseka „IBM Plex Sans“, cifre su tačno 0,6 em. */
const ZAMENA_EM = 0.6;
/**
 * Tekst za `document.fonts.load`: lica imaju `unicode-range` (`src/styles/_fonts.scss`, podskupovi latin i latin-ext), a
 * bez drugog argumenta `load` uzima " ", pa bi učitao samo latin. Uzorak ima znakove oba podskupa.
 */
const UZORAK_PODSKUPOVA = 'AaČčĆćĐđŠšŽž';

const font = (tezina: number) => `${tezina} 100px ${FONT}`;

@Injectable({ providedIn: 'root' })
export class MeraTeksta {
  private readonly napravi = inject(KONTEKST_MERENJA);
  private readonly kes = new Map<string, number>();
  private kontekst: CanvasRenderingContext2D | null | undefined;
  private readonly brojac = signal(0);
  /** raste posle svakog pražnjenja keša (fontovi učitani); raspored je čita da bi se ponovo računao */
  readonly verzija: Signal<number> = this.brojac.asReadonly();

  readonly mera: Mera = (tekst, tezina) => {
    const kljuc = `${tezina}|${tekst}`;
    const upamceno = this.kes.get(kljuc);
    if (upamceno !== undefined) return upamceno;
    if (this.kontekst === undefined) this.kontekst = this.napravi();
    let sirina: number;
    if (this.kontekst) {
      this.kontekst.font = font(tezina);
      sirina = this.kontekst.measureText(tekst).width / 100;
    } else {
      sirina = tekst.length * ZAMENA_EM;
    }
    this.kes.set(kljuc, sirina);
    return sirina;
  };

  constructor() {
    const fontovi = (inject(DOCUMENT) as Partial<Pick<Document, 'fonts'>>).fonts;
    if (!fontovi) return;
    // canvas sam ne traži font koji stranica još nije upotrebila: zatraži sve tri težine (oba podskupa), pa sačekaj da se
    // učitavanje smiri
    const ucitaj = typeof fontovi.load === 'function'
      ? Promise.all(TEZINE.map(t => fontovi.load(font(t), UZORAK_PODSKUPOVA))).catch(() => undefined)
      : Promise.resolve();
    ucitaj.then(() => fontovi.ready).then(() => {
      this.kes.clear();
      this.brojac.update(v => v + 1);
    }, () => undefined);
  }
}
