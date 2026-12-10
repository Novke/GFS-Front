import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Subscription } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { UcioniceApi } from '../../../core/api/ucionice.api';
import type { UcionicaInfo } from '../../../core/api/ucionice.models';
import { ErrorPanel, SkeletonRows } from '../../../shared/ui/list-states';
import { PageHeader } from '../../../shared/ui/page-header';
import { NovaUcionicaDialog } from '../../testovi/ui/ucionica/nova-ucionica.dialog';
import { UcionicaKartica } from '../ui/ucionica-kartica';

type Status = 'ucitavanje' | 'greska' | 'ok';

/**
 * Podešavanja → Učionice (nastavnik, u ljusci; spec učionice i računara 8.7, 11.2): jedna kartica po učionici (`UcionicaKartica`:
 * naziv i veličina, „Glavna“, računari koji su naučili mesto, „Zaboravi računar“, „Obriši učionicu“) i „Nova učionica“ (isti dijalog kao
 * meni izbora učionice u mreži testa). Prvo učitavanje je tiho (panel sa „Pokušaj ponovo“); posle nove ili obrisane učionice spisak se
 * učitava ponovo bez skidanja kartica (brisanje može da promeni glavnu), a upisane, nesačuvane vrednosti drugih kartica ostaju.
 */
@Component({
  selector: 'app-ucionice-page',
  imports: [ErrorPanel, MatButton, MatIcon, PageHeader, SkeletonRows, UcionicaKartica],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header naslov="Učionice" podnaslov="Sale sa računarima: raspored klupa i računari koji su naučili svoje mesto.">
      <button akcije matButton="filled" type="button" (click)="nova()" data-nova-ucionica>
        <mat-icon svgIcon="add" aria-hidden="true" />Nova učionica
      </button>
    </app-page-header>

    @switch (status()) {
      @case ('ucitavanje') {
        <app-skeleton-rows redovi="3" />
      }
      @case ('greska') {
        <app-error-panel [poruka]="greska()" (ponovo)="ucitaj()" />
      }
      @default {
        @for (u of ucionice(); track u.id) {
          <app-ucionica-kartica [attr.data-ucionica]="u.id" [ucionica]="u" [poslednja]="ucionice().length <= 1"
                                (sacuvana)="zameni($event)" (obrisana)="ukloni($event)" />
        }
      }
    }
  `,
  styles: `:host { display: flex; flex-direction: column; gap: 16px; }`,
})
export class UcionicePage {
  private readonly api = inject(UcioniceApi);
  private readonly dialog = inject(MatDialog);

  protected readonly status = signal<Status>('ucitavanje');
  protected readonly greska = signal<string | null>(null);
  protected readonly ucionice = signal<UcionicaInfo[]>([]);

  private ucitavanje?: Subscription;
  private novaOtvorena = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.ucitavanje?.unsubscribe());
    this.ucitaj();
  }

  /** Prvo učitavanje i „Pokušaj ponovo“: tiho, greška u panelu. */
  protected ucitaj(): void {
    this.status.set('ucitavanje');
    this.greska.set(null);
    this.ucitavanje?.unsubscribe();
    this.ucitavanje = this.api.spisak({ tiho: true }).subscribe({
      next: lista => {
        this.ucionice.set(lista ?? []);
        this.status.set('ok');
      },
      error: (e: unknown) => {
        this.greska.set(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM);
        this.status.set('greska');
      },
    });
  }

  /** Posle nove ili obrisane učionice: kartice ostaju dok traje, greška ide u globalni snackbar (prikaz ostaje kakav je). */
  private osvezi(): void {
    this.ucitavanje?.unsubscribe();
    this.ucitavanje = this.api.spisak().subscribe({
      next: lista => {
        this.ucionice.set(lista ?? []);
        this.status.set('ok');
      },
      error: () => undefined,
    });
  }

  protected zameni(nova: UcionicaInfo): void {
    this.ucionice.update(l => l.map(u => (u.id === nova.id ? nova : u)));
  }

  protected ukloni(u: UcionicaInfo): void {
    this.ucionice.update(l => l.filter(x => x.id !== u.id));
    this.osvezi();
  }

  protected nova(): void {
    if (this.novaOtvorena) return;
    this.novaOtvorena = true;
    NovaUcionicaDialog.otvori(this.dialog, { napravi: cmd => this.api.napravi(cmd, { tiho: true }) }).subscribe(u => {
      this.novaOtvorena = false;
      if (u) this.osvezi();
    });
  }
}
