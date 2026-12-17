import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { novaAdresa } from '../data-access/adresa-predmeta';
import { naPrijavu } from '../data-access/na-prijavu';
import { porukaGreske } from '../data-access/nalog.pravila';
import { idIzRute, trebaPrijava } from '../data-access/portal.pravila';
import { PredmetiStudenta } from '../data-access/predmeti-studenta';
import { NalogOkvir } from '../ui/nalog-okvir.component';

/**
 * Strana-prevodilac starih adresa predmeta (spec šifre predmeta i adrese `/student`, 4.3 i 4.4): `/student/predmet/:id`
 * (`?k=`, `?deo=`), `/student/predmet/:id/vezbanje/:tipId` (`?nivo=`) i `/student/predmet/:id/materijal/:fajlId`. Do nje vode
 * stari `/nalog/predmet/...` (preusmerenje u `app.routes.ts`), redovi zvona i push sa servera (`student/predmet/<id>`: broj je
 * stabilan i posle promene šifre), mejlovi i sačuvani obeleživači. Učita spisak predmeta i sa `replaceUrl` pređe na kanonsku
 * adresu (`novaAdresa`), pa Nazad ne vraća ovamo. Predmet koji student nema: „Predmet nije pronađen.“, kao na strani predmeta.
 */
@Component({
  selector: 'app-stara-adresa-predmeta-page',
  imports: [MatButton, MatProgressSpinner, NalogOkvir, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-nalog-okvir naslov="Predmet">
      <a class="nazad" routerLink="/student/predmeti">← Svi predmeti</a>
      <h2>Predmet</h2>
      @if (nema()) {
        <p class="poruka info" role="alert" data-nema>Predmet nije pronađen.</p>
      } @else if (greska(); as g) {
        <p class="poruka opasnost" role="alert">{{ g }}</p>
        <button type="button" mat-flat-button class="dugme" (click)="prevedi()">Pokušaj ponovo</button>
      } @else {
        <p class="stanje" role="status"><mat-progress-spinner mode="indeterminate" diameter="20" aria-hidden="true" />Učitavanje...</p>
      }
    </app-nalog-okvir>
  `,
  styles: `
    h2 { margin: 0 0 12px; font-size: 18px; }
    .nazad { display: inline-flex; align-items: center; min-height: 44px; margin: -8px 0 4px; color: var(--primary); font-weight: 600; }
    .stanje { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 0; padding: 24px 0; color: var(--muted); }
    .dugme { width: 100%; min-height: 48px; font-size: 16px; }
    .poruka { margin: 0 0 16px; padding: 12px 16px; border: 1px solid transparent; border-radius: var(--radius-sm); }
    .poruka.opasnost { background: var(--danger-soft); border-color: var(--danger); color: var(--danger); }
    .poruka.info { border-color: var(--line); }
  `,
})
export class StaraAdresaPredmetaPage implements OnInit {
  /** Parametri stare adrese (`withComponentInputBinding`). */
  readonly id = input<string | null | undefined>(null);
  readonly tipId = input<string | null | undefined>(null);
  readonly fajlId = input<string | null | undefined>(null);
  readonly k = input<string | null | undefined>(null);
  readonly deo = input<string | null | undefined>(null);
  readonly nivo = input<string | null | undefined>(null);

  private readonly predmeti = inject(PredmetiStudenta);
  private readonly router = inject(Router);
  protected readonly nema = signal(false);
  protected readonly greska = signal<string | null>(null);
  private zahtev?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.zahtev?.unsubscribe());
  }

  ngOnInit(): void {
    this.prevedi();
  }

  protected prevedi(): void {
    this.greska.set(null);
    const id = idIzRute(this.id());
    if (id === null) {
      this.nema.set(true);
      return;
    }
    this.zahtev?.unsubscribe();
    this.zahtev = this.predmeti.razresi(id).subscribe({
      next: p => {
        if (p === null) {
          this.nema.set(true);
          return;
        }
        const cilj = novaAdresa(p, { k: this.k(), deo: this.deo(), tipId: this.tipId(), fajlId: this.fajlId(), nivo: this.nivo() });
        const url = this.router.createUrlTree([cilj.putanja], { queryParams: cilj.upit });
        this.router.navigateByUrl(url, { replaceUrl: true }).catch(() => false);
      },
      error: (e: unknown) => {
        if (trebaPrijava(e)) {
          void naPrijavu(this.router, e);
        } else {
          this.greska.set(porukaGreske(e));
        }
      },
    });
  }
}
