import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';

/** Okvir koji se nije javio ovoliko dugo (skripte nisu stigle) je greška, ne večno „Učitavam“. */
const OKVIR_ISTICE_MS = 20_000;

/**
 * Sadržaj okvira. Skripte su gotovi fajlovi iz `assets/docx/` (`docx-preview` i `jszip` kopira `angular.json`): ne ulaze ni u jedan paket
 * aplikacije, a CSP okvira ne pušta ništa drugo, ni skripte u redu ni mrežu, pa ono što dokument nosi u sebi ne može da se izvrši.
 * Papir je uvek beo sa crnim slovima, i noću: to je student predao.
 */
export function sadrzajOkvira(osnova: string): string {
  const adresa = (f: string) => new URL(`assets/docx/${f}`, osnova).href;
  const skripte = ['jszip.min.js', 'docx-preview.min.js', 'prikaz.js'].map(adresa);
  return `<!doctype html><html lang="sr-Latn"><head><meta charset="utf-8"><title>Dokument</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${skripte.join(' ')}; style-src 'unsafe-inline'; img-src data:; font-src data:">
<style>body{margin:0;padding:12px 0;color:black;font-family:serif}
section{margin:0 auto 16px!important;background:white;outline:1px solid gray}a{color:inherit}</style>
</head><body><div id="stil"></div><main id="papir"></main>${skripte.map(s => `<script src="${s}"></script>`).join('')}</body></html>`;
}

/**
 * Iscrtan `.docx` (strane jedna ispod druge), isti za studenta, pregled nastavnika i probu provere. Tuđ dokument se crta u izolovanom okviru
 * (`sandbox="allow-scripts"`, spec 7.3): propust u biblioteci ne dolazi do sesije onoga ko gleda.
 */
@Component({
  selector: 'app-dokument-prikaz',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (stanje() === 'ucitava') { <p class="poruka" role="status">Učitavam dokument…</p> }
    @if (stanje() === 'greska') {
      <p class="poruka" role="alert" data-dokument-greska>Dokument ne može da se prikaže ovde. {{ preuzimanje() ? 'Preuzmi ga i otvori u Wordu.' : 'Na ocenu to ne utiče.' }}</p>
    }
    <div class="mesto" #mesto [class.skriveno]="stanje() !== 'spremno'" [attr.data-dokument]="stanje()"></div>
    @if (stanje() === 'spremno') { <p class="napomena">Prikaz može malo da odstupa od Worda.</p> }
  `,
  styles: `
    :host { position: relative; display: flex; flex-direction: column; gap: 6px; min-height: 0; }
    .mesto { flex: 1 1 auto; display: flex; min-height: 240px; border: 1px solid var(--line); border-radius: var(--radius-sm);
      background: var(--surface-2); overflow: hidden; }
    /* okvir mora da ima širinu dok crta (merenje strane), pa se ne gasi sa display: none */
    .mesto.skriveno { visibility: hidden; }
    .mesto ::ng-deep iframe { flex: 1; width: 100%; border: 0; }
    .mesto:focus-within { outline: 3px solid var(--focus); outline-offset: 2px; }
    .poruka { position: absolute; inset: 0 0 auto; margin: 0; padding: 24px 16px; border: 1px solid var(--line);
      border-radius: var(--radius-sm); color: var(--ink-2); }
    .napomena { margin: 0; color: var(--ink-2); font-size: 13px; }
  `,
})
export class DokumentPrikaz {
  readonly fajl = input.required<Blob | null>();
  readonly oznaka = input('Prikaz dokumenta');
  /** Na strani postoji dugme za preuzimanje, pa greška sme da uputi na njega. */
  readonly preuzimanje = input(false);

  protected readonly stanje = signal<'ucitava' | 'spremno' | 'greska'>('ucitava');
  private readonly dokument = inject(DOCUMENT);
  private readonly mesto = viewChild.required<ElementRef<HTMLElement>>('mesto');
  private ocisti: () => void = () => undefined;

  constructor() {
    effect(() => {
      const f = this.fajl();
      const mesto = this.mesto().nativeElement;
      untracked(() => this.prikazi(f, mesto));
    });
    inject(DestroyRef).onDestroy(() => this.ocisti());
  }

  /** Svaki fajl dobija nov okvir: zakasneo prikaz prethodnog nema gde da stigne. */
  private prikazi(f: Blob | null, mesto: HTMLElement): void {
    this.ocisti();
    this.stanje.set('ucitava');
    if (!f) return;
    const prozor = this.dokument.defaultView!;
    const okvir = this.dokument.createElement('iframe');
    okvir.setAttribute('sandbox', 'allow-scripts');
    okvir.title = this.oznaka();
    okvir.srcdoc = sadrzajOkvira(this.dokument.baseURI);
    const istek = setTimeout(() => this.stanje.set('greska'), OKVIR_ISTICE_MS);
    const kraj = (s: 'spremno' | 'greska') => {
      clearTimeout(istek);
      this.stanje.set(s);
    };
    const poruka = (e: MessageEvent) => {
      if (e.source !== okvir.contentWindow) return;
      const tip = (e.data as { gfsDocx?: unknown } | null)?.gfsDocx;
      if (tip === 'spreman') {
        f.arrayBuffer().then(b => okvir.contentWindow?.postMessage({ gfsDocx: 'crtaj', sadrzaj: b }, '*', [b])).catch(() => kraj('greska'));
      } else if (tip === 'nacrtan') {
        kraj('spremno');
      } else if (tip === 'greska') {
        kraj('greska');
      }
    };
    prozor.addEventListener('message', poruka);
    mesto.replaceChildren(okvir);
    this.ocisti = () => {
      clearTimeout(istek);
      prozor.removeEventListener('message', poruka);
      okvir.remove();
      this.ocisti = () => undefined;
    };
  }
}
