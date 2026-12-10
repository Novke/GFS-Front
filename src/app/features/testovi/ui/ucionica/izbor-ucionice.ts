import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { EMPTY, finalize, map, of, switchMap } from 'rxjs';

import { UcioniceApi } from '../../../../core/api/ucionice.api';
import type { UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { UcioniceStanje } from './ucionice-stanje';
import { jeSmanjenje, potvrdiSmanjenje } from './uredjivanje-rasporeda';

/** Putanja strane „Učionice i računari“ (spec 8.7). */
export const PUTANJA_UCIONICA = '/podesavanja/ucionice';

/**
 * Izbor učionice u traci mreže (spec 8.1; Učionica jednog testa i Učionica uživo, i u traci punog ekrana): dugme „Učionica: {naziv}“
 * otvara meni sa učionicama (`menuitemradio`, kvačica na izabranoj), razdelnikom, „Nova učionica…“ i vezom „Učionice i računari“
 * (poslednja stavka, da traka punog ekrana ostane u jednom redu). Bez stanja: izbor i „Nova“ šalje strani.
 */
@Component({
  selector: 'app-izbor-ucionice',
  imports: [MatDivider, MatIcon, MatMenu, MatMenuItem, MatMenuTrigger, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="dugme" data-izbor-ucionice [matMenuTriggerFor]="meni" [disabled]="ucionice().length === 0">
      Učionica: {{ izabrana()?.naziv ?? '…' }}
    </button>
    <mat-menu #meni="matMenu">
      @for (u of ucionice(); track u.id) {
        <button
          mat-menu-item
          type="button"
          role="menuitemradio"
          data-ucionica
          [attr.aria-checked]="u.id === izabrana()?.id"
          (click)="izaberi.emit(u.id)"
        >
          @if (u.id === izabrana()?.id) {
            <mat-icon svgIcon="check" aria-hidden="true" />
          } @else {
            <span class="mesto-kvacice" aria-hidden="true"></span>
          }
          <span class="naziv">{{ u.naziv }}</span><span class="velicina"> {{ u.redovi }} × {{ u.kolone }}</span>
        </button>
      }
      <mat-divider />
      <button mat-menu-item type="button" data-nova-ucionica (click)="nova.emit()">Nova učionica…</button>
      <a mat-menu-item [routerLink]="putanja" data-ucionice-veza>
        <mat-icon svgIcon="computer" aria-hidden="true" />Učionice i računari
      </a>
    </mat-menu>
  `,
  styles: `
    :host { display: inline-flex; }
    .dugme { padding: 4px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface);
      color: var(--ink); font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; }
    .dugme:disabled { cursor: default; color: var(--muted); }
    .mesto-kvacice { display: inline-block; width: 24px; margin-right: 16px; }
    .velicina { margin-left: 8px; color: var(--muted); font-variant-numeric: tabular-nums; }
  `,
})
export class IzborUcionice {
  readonly ucionice = input.required<readonly UcionicaInfo[]>();
  readonly izabrana = input.required<UcionicaInfo | null>();
  readonly izaberi = output<number>();
  readonly nova = output<void>();
  protected readonly putanja = PUTANJA_UCIONICA;
}

/**
 * Jednom posle izdanja (spec 8.8, korak 2): kad je ovaj pregledač pamtio raspored druge veličine, a glavna učionica je i dalje 5 × 3,
 * nudi tu veličinu. „Postavi“ prvo čita sveže stanje (`UcioniceStanje.sveza`, kao polja u traci): naziv ide sa servera, veličina koju
 * server već ima samo zatvara ponudu, a manja veličina od sveže prvo traži potvrdu smanjenja; pa menja glavnu učionicu na serveru. „Ne“
 * samo zatvara ponudu; oba brišu stare ključeve (`UcioniceStanje.zatvoriPonudu`). Greška ili „Odustani“ ostavljaju ponudu.
 */
@Component({
  selector: 'app-traka-starog-rasporeda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ponuda(); as p) {
      <div class="traka" data-stari-raspored>
        <p role="status">
          Ovaj pregledač je pamtio raspored {{ p.redovi }} × {{ p.kolone }} (klupa × računara u redu).
          Postavi „{{ glavna()?.naziv }}“ na {{ p.redovi }} × {{ p.kolone }}?
        </p>
        <button type="button" class="dugme" data-stari-postavi [disabled]="salje()" (click)="postavi(p)">Postavi</button>
        <button type="button" class="dugme" data-stari-ne [disabled]="salje()" (click)="ne()">Ne</button>
      </div>
    }
  `,
  styles: `
    .traka { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 8px 12px; border: 1px solid var(--line);
      border-radius: var(--radius-sm); background: var(--primary-soft); color: var(--ink); }
    p { margin: 0; flex: 1 1 24rem; font-size: 14px; }
    .dugme { padding: 4px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface);
      color: var(--ink); font: inherit; font-size: 13px; cursor: pointer; }
  `,
})
export class TrakaStarogRasporeda {
  private readonly stanje = inject(UcioniceStanje);
  private readonly dialog = inject(MatDialog);
  private readonly api = inject(UcioniceApi);
  private readonly unistena = inject(DestroyRef);

  protected readonly ponuda = computed(() => (this.glavna() ? this.stanje.ponudaVelicine() : null));
  protected readonly glavna = computed(() => this.stanje.ucionice().find(u => u.glavna) ?? null);
  protected readonly salje = signal(false);

  protected postavi(p: { redovi: number; kolone: number }): void {
    const g = this.glavna();
    if (!g || this.salje()) return;
    this.salje.set(true);
    this.stanje.sveza(g.id).pipe(
      // obrisana na drugom uređaju: PUT dobija 404 (poruka servera), ponuda ostaje
      map(s => s ?? g),
      switchMap(sveza => {
        const cmd: UcionicaCmd = { naziv: sveza.naziv, redovi: p.redovi, kolone: p.kolone };
        if (sveza.redovi === p.redovi && sveza.kolone === p.kolone) return of(sveza);
        return (jeSmanjenje(sveza, cmd) ? potvrdiSmanjenje(this.dialog, this.api, sveza, cmd) : of(true)).pipe(
          switchMap(da => (da ? this.stanje.izmeni(g.id, cmd) : EMPTY)),
        );
      }),
      finalize(() => this.salje.set(false)),
      takeUntilDestroyed(this.unistena),
    ).subscribe({
      next: () => this.stanje.zatvoriPonudu(),
      error: () => undefined,
    });
  }

  protected ne(): void {
    this.stanje.zatvoriPonudu();
  }
}
