import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { Subscription } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../core/api/api-error';
import { ZahteviUlazaApi, ZahtevUlaza } from '../../core/api/zahtevi-ulaza.api';
import { IzborTestovaUlazaDialog } from './izbor-testova-ulaza.dialog';

/** Koliko često traka pita za zahteve dok je strana vidljiva (isto kao konzola testa). */
export const ZAHTEVI_MS = 3_000;

/** `raspoređen u 11:40` / `nije na spisku` / `bez smene` (bez ijednog uvoza, za red trake). */
export function opisZahteva(z: Pick<ZahtevUlaza, 'naSpisku' | 'smenaStudenta'>): string {
  if (!z.naSpisku) return 'nije na spisku';
  return z.smenaStudenta ? `raspoređen u ${z.smenaStudenta}` : 'bez smene';
}

/**
 * Traka „Zahtevi za ulaz (N)” (spec zakazivanja ispita, odeljak 6): studenti koji su na računaru u smeni koja nije njihova (ili nisu
 * na spisku) i čekaju nastavnika. Sama pita `GET ispiti/zahtevi` na {@link ZAHTEVI_MS} dok je strana vidljiva i odmah kad se vrati;
 * bez zahteva ne crta ništa (ostaje samo prazna živa oblast `aria-live`; nije `role="status"`, da ne zaseni živu oblast strane
 * domaćina). „Pusti u ovu smenu” (student van spiska prvo bira testove ispita,
 * svi označeni) i „Odbij”; 409 (`Zahtev je već rešen.`, `Student je već radio test ovog ispita.`) piše poruku i osvežava spisak.
 * Konzola testa, Učionica uživo i ekran ispita je koriste isto; `ispitId` sužava na jedan ispit. Posle uspešne radnje javlja
 * `promena`, da roditelj osveži svoje stanje (konzola: novi primerak).
 */
@Component({
  selector: 'app-zahtevi-ulaza',
  imports: [MatButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div aria-live="polite" aria-atomic="true" class="najava" data-najava-zahteva>{{ najava() }}</div>
    @if (prikazani().length > 0) {
      <section class="traka" aria-labelledby="zahtevi-naslov" data-zahtevi-ulaza>
        <h2 id="zahtevi-naslov">Zahtevi za ulaz ({{ prikazani().length }})</h2>
        <ul>
          @for (z of prikazani(); track z.id) {
            <li [attr.data-zahtev]="z.id">
              <span class="ko">
                <strong>{{ z.prezime }} {{ z.ime }}</strong> <span class="indeks">{{ z.indeks }}</span>
                <span class="opis" [class.van]="!z.naSpisku">{{ opis(z) }}</span>
                <span class="tiho">{{ z.ispitNaziv }} · sada smena {{ z.trenutnaSmena }}</span>
              </span>
              <span class="dugmad">
                <button matButton="filled" type="button" [disabled]="radi() !== null" (click)="pusti(z)"
                        [attr.aria-label]="'Pusti u ovu smenu: ' + z.ime + ' ' + z.prezime" data-pusti>Pusti u ovu smenu</button>
                <button matButton="outlined" type="button" [disabled]="radi() !== null" (click)="odbij(z)"
                        [attr.aria-label]="'Odbij: ' + z.ime + ' ' + z.prezime" data-odbij>Odbij</button>
              </span>
            </li>
          }
        </ul>
      </section>
    }
    @if (greska(); as g) {
      <p class="greska" role="alert" data-zahtev-greska>{{ g }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    .najava { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .traka { margin: 0 0 12px; padding: 10px 14px; border: 2px solid var(--warn); border-radius: var(--radius); background: var(--surface); }
    h2 { margin: 0 0 6px; font-size: 16px; color: var(--ink); }
    ul { margin: 0; padding: 0; list-style: none; }
    li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; padding: 6px 0;
      border-top: 1px solid var(--line); }
    li:first-child { border-top: 0; }
    .ko { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; min-width: 0; }
    .indeks { font-family: var(--font-mono); color: var(--ink-2); }
    .opis { font-weight: 600; }
    .opis.van { color: var(--danger); }
    .tiho { color: var(--ink-2); font-size: 13px; }
    .dugmad { display: flex; flex-wrap: wrap; gap: 8px; }
    .greska { margin: 0 0 12px; color: var(--danger); }
  `,
})
export class ZahteviUlaza {
  /** Samo zahtevi jednog ispita (ekran ispita); bez njega svi današnji. */
  readonly ispitId = input<number | null>(null);
  readonly promena = output<ZahtevUlaza>();

  private readonly api = inject(ZahteviUlazaApi);
  private readonly dialog = inject(MatDialog);
  private readonly dokument = inject(DOCUMENT);

  protected readonly zahtevi = signal<ZahtevUlaza[]>([]);
  protected readonly radi = signal<number | null>(null);
  protected readonly greska = signal<string | null>(null);
  protected readonly prikazani = computed(() => {
    const id = this.ispitId();
    return this.zahtevi().filter(z => z.stanje === 'CEKA' && (id === null || z.ispitId === id));
  });
  /** Čitaču ekrana: samo broj, i samo kad se promeni. */
  protected readonly najava = computed(() => {
    const n = this.prikazani().length;
    return n === 0 ? '' : `Zahteva za ulaz: ${n}`;
  });
  protected readonly opis = opisZahteva;
  private upitVeza?: Subscription;

  constructor() {
    const upit = () => this.osvezi();
    const t = setInterval(upit, ZAHTEVI_MS);
    const vidljivost = () => upit();
    this.dokument.addEventListener('visibilitychange', vidljivost);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(t);
      this.dokument.removeEventListener('visibilitychange', vidljivost);
      this.upitVeza?.unsubscribe();
    });
    effect(() => {
      this.ispitId();
      queueMicrotask(upit);
    });
  }

  /** Jedan zahtev u isto vreme, samo dok je strana vidljiva; greška čitanja zadržava poslednji spisak. */
  osvezi(): void {
    if (this.dokument.visibilityState === 'hidden' || (this.upitVeza && !this.upitVeza.closed)) return;
    this.upitVeza = this.api.zahtevi().subscribe({ next: z => this.zahtevi.set(z ?? []), error: () => undefined });
  }

  protected pusti(z: ZahtevUlaza): void {
    if (this.radi() !== null) return;
    if (z.naSpisku) {
      this.posalji(z, () => this.api.pusti(z.id, null));
      return;
    }
    this.radi.set(z.id);
    this.api.testoviIspita(z.ispitId).subscribe({
      next: testovi => {
        this.radi.set(null);
        IzborTestovaUlazaDialog.otvori(this.dialog, { ime: `${z.ime} ${z.prezime}`, testovi }).subscribe(ids => {
          if (ids) this.posalji(z, () => this.api.pusti(z.id, ids));
        });
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  protected odbij(z: ZahtevUlaza): void {
    if (this.radi() !== null) return;
    this.posalji(z, () => this.api.odbij(z.id));
  }

  private posalji(z: ZahtevUlaza, poziv: () => ReturnType<ZahteviUlazaApi['odbij']>): void {
    this.radi.set(z.id);
    this.greska.set(null);
    poziv().subscribe({
      next: novi => {
        this.radi.set(null);
        this.zahtevi.update(l => l.map(x => (x.id === novi.id ? novi : x)));
        this.promena.emit(novi);
      },
      error: (e: unknown) => this.neuspeh(e),
    });
  }

  private neuspeh(e: unknown): void {
    this.radi.set(null);
    this.greska.set(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM);
    this.upitVeza?.unsubscribe();
    this.osvezi();
  }
}
