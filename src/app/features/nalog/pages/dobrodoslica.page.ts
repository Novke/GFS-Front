import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { FormErrorBanner } from '../../../shared/forms/form-error-banner';
import { NalogApi } from '../data-access/nalog.api';
import { porukaGreske } from '../data-access/nalog.pravila';
import { status } from '../data-access/portal.pravila';
import { NalogOkvir } from '../ui/nalog-okvir.component';

/** Oblik tokena iz mejla (32 znaka, url-safe); sve drugo se tretira kao link bez tokena. */
const TOKEN = /^[A-Za-z0-9_-]{32}$/;
const PORUKA_ISTEKAO = 'Ovaj link je istekao ili je već iskorišćen.';

/**
 * Javna stranica `student/dobrodoslica#<token>` (link iz mejla dobrodošlice, spec 2026-12-16). Token je u **fragmentu**: ne ide
 * serveru pri otvaranju, ne ostaje u logu nginx-a ni u `Referer`-u. Stranica ga pročita i odmah ukloni iz adrese, ali ga **ne
 * troši**: skeneri pošte otvaraju linkove, a ne pritiskaju dugmad. Tek klik na „Uđi u GFS“ šalje `POST api/public/nalog/poziv`
 * (204 + kolačić → Početna; 410 ili bez tokena → „Prijavi se kodom“; ostalo → razlog servera i ponovni pokušaj).
 * Zove samo `api/public/nalog/poziv` (`NalogApi`).
 */
@Component({
  selector: 'app-dobrodoslica-page',
  imports: [FormErrorBanner, MatButton, NalogOkvir, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-nalog-okvir naslov="Nalog studenta">
      @if (istekao()) {
        <h2 tabindex="-1">Link ne radi</h2>
        <p class="poruka" role="alert" data-istekao>{{ porukaIstekao }}</p>
        <a matButton="filled" class="dugme" routerLink="/student" data-kodom>Prijavi se kodom</a>
      } @else {
        <h2 tabindex="-1">Dobrodošao/la u GFS</h2>
        <app-form-error-banner [poruka]="greska()" />
        <p class="uvod">Pritisni dugme da uđeš. Ovaj telefon ili računar će te pamtiti godinu dana.</p>
        <button type="button" mat-flat-button class="dugme" [disabled]="salje()" (click)="udji()" data-udji>
          {{ salje() ? 'Ulazim…' : 'Uđi u GFS' }}
        </button>
      }
    </app-nalog-okvir>
  `,
  styles: `
    h2 { margin: 0 0 8px; font-size: 20px; }
    .uvod { margin: 0 0 16px; color: var(--ink-2); }
    .dugme { width: 100%; min-height: 48px; margin-top: 8px; }
    .poruka { margin: 0 0 12px; padding: 12px 16px; border: 1px solid var(--danger); border-radius: var(--radius-sm); background: var(--danger-soft); }
  `,
})
export class DobrodoslicaPage {
  protected readonly porukaIstekao = PORUKA_ISTEKAO;

  private readonly api = inject(NalogApi);
  private readonly router = inject(Router);
  private readonly token: string | null;
  private zahtev?: Subscription;

  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);
  protected readonly istekao = signal(false);

  constructor() {
    const fragment = inject(ActivatedRoute).snapshot.fragment;
    this.token = fragment && TOKEN.test(fragment) ? fragment : null;
    if (fragment !== null) {
      // token ne sme da ostane u adresi (istorija, deljenje ekrana); ruta ostaje ista
      void this.router.navigate([], { replaceUrl: true, fragment: undefined, relativeTo: inject(ActivatedRoute) });
    }
    if (this.token === null) {
      this.istekao.set(true);
    }
    inject(DestroyRef).onDestroy(() => this.zahtev?.unsubscribe());
  }

  protected udji(): void {
    if (this.salje() || this.token === null) return;
    this.salje.set(true);
    this.greska.set(null);
    this.zahtev = this.api.poziv(this.token).subscribe({
      next: () => void this.router.navigateByUrl('/student/pocetna', { replaceUrl: true }),
      error: (e: unknown) => {
        this.salje.set(false);
        if (status(e) === 410) {
          this.istekao.set(true);
        } else {
          this.greska.set(porukaGreske(e));
        }
      },
    });
  }
}
