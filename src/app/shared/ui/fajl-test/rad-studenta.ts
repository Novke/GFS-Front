import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer } from '@angular/platform-browser';
import { Observable, Subscription } from 'rxjs';

import { PreuzetFajl, razlogIzBloba, sacuvajNaDisk } from '../../util/preuzimanje';
import { DokumentPrikaz } from './dokument-prikaz';

export interface FajlRada { id: number; vrsta: 'DOCX' | 'PDF'; naziv: string; }

/**
 * Predat rad sa jezičcima „Dokument“ i „PDF“ (spec 7.3 i 8.4), isti kod studenta i nastavnika. Fajl se čita tek kad je
 * njegov jezičak otvoren; `ucitaj` daje feature (student zove samo `api/public/*`).
 */
@Component({
  selector: 'app-rad-studenta',
  imports: [DokumentPrikaz],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="traka">
      <ng-content />
      @if (fajlovi().length > 1) {
        <div class="jezicci" role="group" aria-label="Predati fajl">
          @for (f of fajlovi(); track f.id) {
            <button type="button" [attr.aria-pressed]="f.id === izabran()?.id" (click)="izaberi(f.id)" [attr.data-jezicak]="f.vrsta">
              {{ f.vrsta === 'PDF' ? 'PDF' : 'Dokument' }}
            </button>
          }
        </div>
      }
      @if (preuzimanje()) {
        <button type="button" class="preuzmi" [disabled]="!sadrzaj()" (click)="preuzmi()" data-preuzmi-rad>⬇ Preuzmi</button>
      }
    </div>
    @if (greska(); as g) {
      <div class="greska" role="alert" data-rad-greska><p>{{ g }}</p>
        <button type="button" (click)="ponovo()">Pokušaj ponovo</button></div>
    } @else if (izabran()?.vrsta === 'PDF') {
      @if (pdf(); as url) { <iframe [src]="url" title="Predati PDF" data-pdf></iframe> } @else { <p class="tiho" role="status">Učitavam PDF…</p> }
    } @else if (izabran()) {
      <app-dokument-prikaz [fajl]="sadrzaj()?.blob ?? null" oznaka="Predati dokument" [preuzimanje]="preuzimanje()" />
    } @else {
      <p class="tiho" data-bez-fajla>Fajl nije predat.</p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
    .traka, .jezicci { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .preuzmi { margin-left: auto; }
    button { min-height: 40px; padding: 0 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--primary);
      font: inherit; font-weight: 600; cursor: pointer; }
    button[aria-pressed='true'] { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary); }
    button:disabled { opacity: .6; cursor: default; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    app-dokument-prikaz, iframe { flex: 1 1 auto; min-height: 0; }
    iframe { width: 100%; min-height: 60vh; border: 1px solid var(--line); border-radius: var(--radius-sm); }
    p { margin: 0; }
    .tiho { color: var(--ink-2); }
    .greska { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px; border: 1px solid var(--danger);
      border-radius: var(--radius-sm); }
  `,
})
export class RadStudenta {
  readonly fajlovi = input.required<readonly FajlRada[]>();
  /** Dugme „Preuzmi“: ima ga samo nastavnik, student svoj rad ovde gleda. */
  readonly preuzimanje = input(false);
  readonly ucitaj = input.required<(f: FajlRada) => Observable<PreuzetFajl>>();

  private readonly dokument = inject(DOCUMENT);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly rucno = signal<number | null>(null);
  protected readonly izabran = computed(() => {
    const l = this.fajlovi();
    return l.find(f => f.id === this.rucno()) ?? l.find(f => f.vrsta === 'DOCX') ?? l[0] ?? null;
  }, { equal: (a, b) => a?.id === b?.id });
  protected readonly sadrzaj = signal<PreuzetFajl | null>(null);
  protected readonly greska = signal<string | null>(null);
  private readonly adresaPdf = signal<string | null>(null);
  /** Adresa je uvek naš `blob:` sa nametnutim tipom PDF, pa sadržaj fajla ne može da se otvori kao HTML. */
  protected readonly pdf = computed(() => {
    const a = this.adresaPdf();
    return a ? this.sanitizer.bypassSecurityTrustResourceUrl(`${a}#navpanes=0&view=FitH`) : null;
  });
  private zahtev?: Subscription;

  constructor() {
    effect(() => {
      const f = this.izabran();
      untracked(() => this.citaj(f));
    });
    inject(DestroyRef).onDestroy(() => this.ocisti());
  }

  protected izaberi(id: number): void {
    this.rucno.set(id);
  }

  protected ponovo(): void {
    this.citaj(this.izabran());
  }

  protected preuzmi(): void {
    const s = this.sadrzaj();
    const f = this.izabran();
    if (s && f) sacuvajNaDisk(this.dokument, { blob: s.blob, naziv: f.naziv || s.naziv });
  }

  private citaj(f: FajlRada | null): void {
    this.ocisti();
    this.sadrzaj.set(null);
    this.greska.set(null);
    if (!f) return;
    this.zahtev = this.ucitaj()(f).subscribe({
      next: s => {
        this.sadrzaj.set(s);
        if (f.vrsta === 'PDF') this.adresaPdf.set(URL.createObjectURL(new Blob([s.blob], { type: 'application/pdf' })));
      },
      error: async (e: unknown) => {
        const r = e instanceof HttpErrorResponse ? await razlogIzBloba(e) : null;
        if (this.izabran()?.id === f.id) this.greska.set(r ?? 'Fajl nije učitan. Proveri internet.');
      },
    });
  }

  private ocisti(): void {
    this.zahtev?.unsubscribe();
    const a = this.adresaPdf();
    if (a) URL.revokeObjectURL(a);
    this.adresaPdf.set(null);
  }
}
