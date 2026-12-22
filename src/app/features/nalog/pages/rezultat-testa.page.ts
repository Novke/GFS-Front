import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, numberAttribute, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { naPrijavu } from '../data-access/na-prijavu';
import { porukaGreske } from '../data-access/nalog.pravila';
import { status, trebaPrijava } from '../data-access/portal.pravila';
import { TestoviStudentaApi } from '../data-access/testovi-studenta.api';
import { RezultatTestaStudenta } from '../data-access/testovi-studenta.models';
import { PracenjePosete } from '../data-access/ucenje/pracenje-posete';
import { UcenjeApi } from '../data-access/ucenje/ucenje.api';
import { RezultatFajla } from '../ui/fajl-test/rezultat-fajla.component';
import { RezultatTesta } from '../ui/rezultat-testa.component';

/**
 * Rezultat testa (`student/test/:id/rezultat`, u ljusci tabova; spec online testova 14 i 24.4): zbir (do objave „privremeno“), a kad
 * server dozvoli poeni po zadatku i ✓ / ✗ po polju; tačne vrednosti i slika rešenja samo uz objavu sa „Pokaži tačne odgovore“.
 * Test na papiru: samo ukupni poeni. 404 dok rezultat nije dozvoljen.
 *
 * Podaci o učenju (spec 4.2): strana traži rezultat sa `?pregled=1` (server beleži da je student otvorio rezultat; zahtev posle
 * predaje na strani testa ga ne šalje) i posle uspeha pravi merač posete `REZULTAT_TESTA` (objekat = test).
 */
@Component({
  selector: 'app-rezultat-testa-page',
  imports: [RezultatFajla, RouterLink, RezultatTesta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="nazad" routerLink="/student/predmeti">← Predmeti</a>
    @if (greska(); as g) {
      <p class="greska" role="alert" data-greska>{{ g }}</p>
    } @else if (r(); as r) {
      @if (r.fajl) { <app-rezultat-fajla [rezultat]="r" (novo)="this.r.set($event)" /> } @else { <app-rezultat-testa [rezultat]="r" /> }
    } @else {
      <p class="tiho">Učitavam…</p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    .nazad { align-self: flex-start; color: var(--primary); font-weight: 600; }
    .tiho { margin: 0; color: var(--ink-2); }
    .greska { margin: 0; padding: 12px 16px; border: 1px solid var(--danger); border-radius: 8px; background: var(--danger-soft); }
  `,
})
export class RezultatTestaPage {
  readonly id = input.required({ transform: numberAttribute });

  private readonly api = inject(TestoviStudentaApi);
  private readonly router = inject(Router);
  private readonly ucenjeApi = inject(UcenjeApi);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly r = signal<RezultatTestaStudenta | null>(null);
  protected readonly greska = signal<string | null>(null);
  private zahtev?: Subscription;
  /** Merač posete prikazanog rezultata; najviše jedan živ (drugi test u istoj strani prvo završi stari). */
  private merac: PracenjePosete | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.zahtev?.unsubscribe());
    effect(() => {
      const id = this.id();
      untracked(() => {
        this.zahtev?.unsubscribe();
        this.merac?.zavrsi();
        this.merac = null;
        // Nov :id u istoj strani: ni greška ni rezultat prethodnog testa ne ostaju dok se učitava novi.
        this.greska.set(null);
        this.r.set(null);
        this.zahtev = this.api.rezultat(id, true).subscribe({
          next: r => {
            this.r.set(r);
            this.merac = new PracenjePosete({ vrsta: 'REZULTAT_TESTA', objekatId: id }, this.ucenjeApi, this.destroyRef);
          },
          error: (e: unknown) => {
            if (trebaPrijava(e)) {
              void naPrijavu(this.router, e);
            } else {
              this.greska.set(status(e) === 404 ? 'Rezultat još nije objavljen.' : porukaGreske(e));
            }
          },
        });
      });
    });
  }
}
