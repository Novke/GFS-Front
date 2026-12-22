import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { filter, Observable, Subscription, switchMap } from 'rxjs';

import { NotificationStore } from '../../../../core/state/notification.store';
import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog';
import { DokumentPrikaz } from '../../../../shared/ui/fajl-test/dokument-prikaz';
import { poeniTekst } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { ZahteviIzvestaj } from '../../../../shared/ui/fajl-test/zahtevi-izvestaj';
import { ErrorPanel, SkeletonRows } from '../../../../shared/ui/list-states';
import { PageHeader } from '../../../../shared/ui/page-header';
import { StatusChip } from '../../../../shared/ui/status-chip';
import { formatDatum } from '../../../../shared/util/datum.pipe';
import { sacuvajNaDisk } from '../../../../shared/util/preuzimanje';
import { renderMarkdown } from '../../../uzivo/ui/markdown';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { FajlZadatakDetails, IzvestajProvere, UvozFajlZadatka } from '../../data-access/fajl-test/fajl-test.models';
import { parametriTekst, poeniDela, razlogGreske } from '../../data-access/fajl-test/fajl-test.pravila';
import { IzborFajla } from '../../ui/fajl-test/izbor-fajla';
import { UvozIzvestaj } from '../../ui/fajl-test/uvoz-izvestaj';

/** Zadatak sa fajlom (spec 8.1): zahtevi sa parametrima po kojima se ocenjuje, izmena definicije i početnog fajla, proba provere. */
@Component({
  selector: 'app-fajl-zadatak',
  imports: [DokumentPrikaz, ErrorPanel, IzborFajla, MatButton, MatIcon, PageHeader, RouterLink, SkeletonRows, StatusChip, UvozIzvestaj, ZahteviIzvestaj],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (greskaUcitavanja(); as g) {
      <app-error-panel naslov="Zadatak nije učitan." [poruka]="g" (ponovo)="ucitaj()" />
    } @else if (zadatak(); as z) {
      <app-page-header [naslov]="z.naziv" [podnaslov]="poeni(z.maxPoena) + ' poena · ' + z.trajanjeMin + ' min · izmenjen ' + datum(z.izmenjen)">
        @if (z.arhiviran) { <div kontekst><app-status-chip tekst="Arhiviran" /></div> }
        <div akcije>
          @if (!z.arhiviran) {
            <button matButton type="button" class="opasno" (click)="obrisi(z)" data-obrisi-zadatak>{{ z.brojTestova ? 'Arhiviraj' : 'Obriši' }}</button>
            <a matButton="filled" routerLink="/testovi/novo" [queryParams]="{ nacin: 'fajl', predmet: z.predmetId, zadatak: z.id }">Napravi test</a>
          }
        </div>
      </app-page-header>
      @if (greska(); as g) { <p class="greska" role="alert" data-zadatak-greska>{{ g }}</p> }

      <section class="kartica" data-proba-provere>
        <h2>Proba provere</h2>
        <p class="tiho">Otpremi bilo koji .docx: dobijaš isti izveštaj kao u pregledu. Ništa se ne čuva.</p>
        <app-izbor-fajla natpis="Izaberi .docx" oznaka="proba" [izabran]="fajlProbe()" [iskljucen]="radi()" (fajl)="probaj($event)" />
        @if (proba(); as p) {
          <p class="zbir" role="status" data-proba-zbir>{{ poeni(p.poeni) }} / {{ poeni(p.maxPoena) }} poena</p>
          <div class="dvoje">
            <app-dokument-prikaz [fajl]="fajlProbe()" oznaka="Dokument probe" />
            <app-zahtevi-izvestaj [zahtevi]="p.zahtevi" [kljuc]="p" />
          </div>
        } @else if (radi()) { <p role="status">Radim…</p> }
      </section>

      <section class="kartica">
        <h2>Fajlovi zadatka</h2>
        <p class="tiho">Izmene ne diraju već napravljene testove; pravila se na test prenose dugmetom „Oceni ponovo“.</p>
        <div class="fajlovi">
          <button matButton="outlined" type="button" (click)="preuzmi(z)" data-preuzmi-pocetni>
            <mat-icon svgIcon="download" aria-hidden="true" />Početni fajl ({{ z.pocetni.naziv }})
          </button>
          <app-izbor-fajla natpis="Zameni početni fajl" oznaka="zameni-pocetni" [iskljucen]="radi()" (fajl)="zameni($event)" />
        </div>
        <div class="fajlovi">
          <app-izbor-fajla natpis="Rešenje za proveru, nije obavezno" oznaka="izmena-resenje" [izabran]="resenje()" [iskljucen]="radi()" (fajl)="resenje.set($event)" />
          <app-izbor-fajla natpis="Uvezi novu definiciju (.json)" prihvata=".json,application/json" oznaka="izmena-definicija" [iskljucen]="radi()" (fajl)="izmeni($event)" />
        </div>
        @if (uvoz(); as u) { <app-uvoz-izvestaj [uvoz]="u" /> }
      </section>

      <section class="kartica">
        <h2>Zahtevi</h2>
        <ol class="zahtevi">
          @for (q of z.zahtevi; track q.rb) {
            <li [attr.data-zahtev-zadatka]="q.rb">
              <h3>{{ q.rb }}. {{ q.naziv }} <span class="tiho">{{ poeni(q.poeni) }} p@if (q.zvezdica) { · ★ za višu ocenu }</span></h3>
              <p>{{ q.opis }}</p>
              @for (d of q.delovi; track $index) {
                <dl [attr.aria-label]="'Ocenjuje se po (' + d.provera + ')'">
                  <dt>provera</dt><dd>{{ d.provera }}@if (q.delovi.length > 1) { · {{ poeni(poeniDela(q, d)) }} p }</dd>
                  <dt>stavke</dt><dd>{{ d.stavke.join(', ') }}</dd>
                  @for (p of parametri(d.parametri); track p[0]) { <dt>{{ p[0] }}</dt><dd>{{ p[1] }}</dd> }
                </dl>
              }
            </li>
          }
        </ol>
      </section>

      <section class="kartica">
        <h2>Uputstvo za studenta</h2>
        <div class="uputstvo" [innerHTML]="uputstvo()"></div>
        <details><summary>Sidra (delovi teksta koje provera traži)</summary><pre tabindex="0">{{ sidra() }}</pre></details>
      </section>
    } @else {
      <app-skeleton-rows [redovi]="5" />
    }
  `,
  styles: `
    :host { display: block; }
    [akcije] { display: flex; flex-wrap: wrap; gap: 8px; }
    .kartica { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; padding: 16px; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); }
    h2, h3, p, dl, dd { margin: 0; }
    h2 { font-size: 18px; }
    h3 { font-size: 16px; }
    .tiho { color: var(--ink-2); font-weight: 400; }
    .zbir { font-size: 20px; font-weight: 700; }
    .fajlovi { display: flex; flex-wrap: wrap; gap: 10px; }
    .dvoje { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 16px; align-items: start; }
    .dvoje app-dokument-prikaz { height: 75dvh; }
    .zahtevi { display: flex; flex-direction: column; gap: 16px; margin: 0; padding: 0; list-style: none; }
    dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 2px 12px; margin-top: 6px; padding-left: 10px;
      border-left: 3px solid var(--line); font-size: 13.5px; }
    dt { color: var(--ink-2); }
    dd { font-family: var(--font-mono); overflow-wrap: anywhere; }
    pre { overflow: auto; font-size: 13px; }
    summary { min-height: 32px; cursor: pointer; }
    .greska { margin-bottom: 12px; padding: 10px 12px; border: 1px solid var(--danger); border-radius: var(--radius-sm); }
    .opasno { color: var(--danger); }
    @media (max-width: 959.98px) { .dvoje { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class FajlZadatak {
  readonly id = input.required<string>();

  private readonly api = inject(FajlTestApi);
  private readonly dialog = inject(MatDialog);
  private readonly dokument = inject(DOCUMENT);
  private readonly poruke = inject(NotificationStore);
  private readonly router = inject(Router);

  protected readonly zadatak = signal<FajlZadatakDetails | null>(null);
  protected readonly greskaUcitavanja = signal<string | null>(null);
  protected readonly greska = signal<string | null>(null);
  protected readonly radi = signal(false);
  protected readonly fajlProbe = signal<File | null>(null);
  protected readonly proba = signal<IzvestajProvere | null>(null);
  protected readonly resenje = signal<File | null>(null);
  protected readonly uvoz = signal<UvozFajlZadatka | null>(null);
  protected readonly uputstvo = computed(() => renderMarkdown(this.zadatak()?.uputstvo ?? ''));
  protected readonly sidra = computed(() => JSON.stringify(this.zadatak()?.sidra ?? {}, null, 2));
  protected readonly poeni = poeniTekst;
  protected readonly datum = formatDatum;
  protected readonly parametri = parametriTekst;
  protected readonly poeniDela = poeniDela;
  private readonly idBroj = computed(() => Number(this.id()));
  private zahtev?: Subscription;

  constructor() {
    effect(onCleanup => {
      this.idBroj();
      untracked(() => {
        this.proba.set(null);
        this.fajlProbe.set(null);
        this.uvoz.set(null);
        this.ucitaj();
      });
      onCleanup(() => this.zahtev?.unsubscribe());
    });
  }

  protected ucitaj(): void {
    this.zadatak.set(null);
    this.greskaUcitavanja.set(null);
    this.zahtev = this.api.zadatak(this.idBroj(), { tiho: true }).subscribe({
      next: z => this.zadatak.set(z),
      error: (e: unknown) => this.greskaUcitavanja.set(razlogGreske(e)),
    });
  }

  protected probaj(f: File): void {
    this.fajlProbe.set(f);
    this.proba.set(null);
    this.uradi(this.api.proba(this.idBroj(), f, { tiho: true }), p => this.proba.set(p));
  }

  protected zameni(f: File): void {
    this.uradi(this.api.zameniPocetni(this.idBroj(), f, { tiho: true }), z => {
      this.zadatak.set(z);
      this.poruke.uspeh('Početni fajl je zamenjen.');
    });
  }

  protected izmeni(f: File): void {
    this.uradi(this.api.izmeni(this.idBroj(), f, this.resenje(), { tiho: true }), u => {
      this.uvoz.set(u);
      this.zadatak.set(u.zadatak);
      this.poruke.uspeh('Definicija je zamenjena.');
    });
  }

  protected preuzmi(z: FajlZadatakDetails): void {
    this.uradi(this.api.pocetni(z.id), f => sacuvajNaDisk(this.dokument, f));
  }

  protected obrisi(z: FajlZadatakDetails): void {
    const arhivira = z.brojTestova > 0;
    ConfirmDialog.otvori(this.dialog, {
      naslov: arhivira ? 'Arhivirati zadatak?' : 'Obrisati zadatak?',
      tekst: arhivira ? `„${z.naziv}“ se više ne nudi za nov test. Postojeći testovi ostaju.` : `„${z.naziv}“ se briše sa početnim fajlom.`,
      potvrdi: arhivira ? 'Arhiviraj' : 'Obriši', destruktivno: true,
    }).pipe(filter(Boolean), switchMap(() => this.api.obrisi(z.id, { tiho: true }))).subscribe({
      next: () => void this.router.navigate(['/testovi/fajl-zadaci'], { queryParams: { predmet: z.predmetId } }),
      error: (e: unknown) => this.greska.set(razlogGreske(e)),
    });
  }

  private uradi<T>(o: Observable<T>, uspeh: (v: T) => void): void {
    this.radi.set(true);
    this.greska.set(null);
    o.subscribe({
      next: v => { this.radi.set(false); uspeh(v); },
      error: (e: unknown) => { this.radi.set(false); this.greska.set(razlogGreske(e)); },
    });
  }
}
