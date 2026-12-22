import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { NotificationStore } from '../../../core/state/notification.store';
import { NemaNesacuvanih } from '../../../shared/forms/unsaved-changes.guard';
import { PageHeader } from '../../../shared/ui/page-header';
import { IspitiApi } from '../data-access/ispiti.api';
import { SacuvajIspitCmd } from '../data-access/ispiti.models';
import { IspitForma } from '../ui/ispit-forma.component';

/**
 * Zakaži ispit (`/ispiti/novi`, spec zakazivanja ispita 3.1): sačuvan ispit je **nacrt** (studenti ga ne vide dok ga nastavnik ne
 * najavi), pa stranica vodi na `/ispiti/:id`, gde su „Najavi” i ostale kartice.
 */
@Component({
  selector: 'app-ispit-novi-page',
  imports: [IspitForma, MatButton, PageHeader, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header naslov="Zakaži ispit" podnaslov="Sačuvan ispit je nacrt: studenti ga vide tek kad ga najaviš." />
    <app-ispit-forma [salje]="salje()" [greska]="greska()" (sacuvaj)="sacuvaj($event)">
      <a matButton routerLink="/ispiti">Odustani</a>
    </app-ispit-forma>
  `,
})
export class IspitNoviPage implements NemaNesacuvanih {
  private readonly api = inject(IspitiApi);
  private readonly router = inject(Router);
  private readonly poruke = inject(NotificationStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly forma = viewChild.required(IspitForma);

  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);
  private napustanje = false;

  imaNesacuvanihIzmena(): boolean {
    return !this.napustanje && this.forma().imaIzmena();
  }

  protected sacuvaj(cmd: SacuvajIspitCmd): void {
    if (this.salje()) return;
    this.salje.set(true);
    this.greska.set(null);
    this.api.kreiraj(cmd, { tiho: true }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: d => {
        this.salje.set(false);
        this.napustanje = true;
        this.poruke.uspeh('Ispit je sačuvan kao nacrt. Najavi ga kad treba da ga studenti vide.');
        void this.router.navigate(['/ispiti', d.id], { queryParams: { k: 'podaci' } });
      },
      error: (e: unknown) => {
        this.salje.set(false);
        this.greska.set(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM);
      },
    });
  }
}
