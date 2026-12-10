import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { Observable, take } from 'rxjs';

import { toApiError } from '../../../../core/api/api-error';
import type { UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { NotificationStore } from '../../../../core/state/notification.store';
import { FormErrorBanner } from '../../../../shared/forms/form-error-banner';
import { MAX_DIMENZIJA, MIN_DIMENZIJA, POCETNE_KOLONE, POCETNI_REDOVI } from './ucionica.model';

/** Greške u polju pre slanja (spec 8.7). */
export const NAZIV_OBAVEZAN = 'Naziv učionice je obavezan.';
export const VELICINA_VAN_OPSEGA = 'Broj klupa i računara u redu je od 1 do 10.';

/** Ulaz dijaloga: `POST ucionice` sa `{tiho: true}` (greška servera ide u formu), npr. `UcioniceStanje.napravi`. */
export interface NovaUcionicaPodaci {
  napravi: (cmd: UcionicaCmd) => Observable<UcionicaInfo>;
}

function dimenzija(t: string): number | null {
  const n = Number(t.trim());
  return t.trim() !== '' && Number.isInteger(n) && n >= MIN_DIMENZIJA && n <= MAX_DIMENZIJA ? n : null;
}

/**
 * „Nova učionica“ (spec 8.7; meni izbora učionice u mreži, strana Učionice): „Naziv“, „Redova (klupa)“ (5), „Računara u redu“ (3), „Napravi“
 * i „Odustani“. Greške polja pre slanja; greška servera (npr. „Učionica „…“ već postoji.“) u traci forme. Posle uspeha snackbar „Napravljena
 * je učionica „{naziv}“.“ i zatvaranje sa novom učionicom.
 */
@Component({
  selector: 'app-nova-ucionica-dialog',
  imports: [FormErrorBanner, MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatFormField, MatHint, MatInput, MatLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Nova učionica</h2>
    <form (submit)="$event.preventDefault(); napravi()" novalidate>
      <mat-dialog-content>
        <app-form-error-banner [poruka]="greskaServera()" />
        <mat-form-field appearance="outline" class="polje">
          <mat-label>Naziv</mat-label>
          <input matInput [value]="naziv()" (input)="naziv.set($any($event.target).value); greske.set({})" autocomplete="off" maxlength="60"
                 [attr.aria-invalid]="!!greske().naziv" data-naziv />
          @if (greske().naziv; as g) { <mat-hint class="greska" role="alert" data-greska-naziv>{{ g }}</mat-hint> }
        </mat-form-field>
        <div class="dva">
          <mat-form-field appearance="outline">
            <mat-label>Redova (klupa)</mat-label>
            <input matInput type="number" inputmode="numeric" [min]="MIN" [max]="MAX" [value]="redovi()"
                   (input)="redovi.set($any($event.target).value); greske.set({})" [attr.aria-invalid]="!!greske().redovi" data-nova-redovi />
            @if (greske().redovi; as g) { <mat-hint class="greska" role="alert" data-greska-redovi>{{ g }}</mat-hint> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Računara u redu</mat-label>
            <input matInput type="number" inputmode="numeric" [min]="MIN" [max]="MAX" [value]="kolone()"
                   (input)="kolone.set($any($event.target).value); greske.set({})" [attr.aria-invalid]="!!greske().kolone" data-nova-kolone />
            @if (greske().kolone; as g) { <mat-hint class="greska" role="alert" data-greska-kolone>{{ g }}</mat-hint> }
          </mat-form-field>
        </div>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" mat-dialog-close data-odustani>Odustani</button>
        <button matButton="filled" type="submit" [disabled]="salje()" data-napravi>Napravi</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .polje { width: 100%; }
    .dva { display: flex; flex-wrap: wrap; gap: 0 12px; }
    .dva mat-form-field { flex: 1 1 10rem; }
    .greska { color: var(--danger); }
  `,
})
export class NovaUcionicaDialog {
  private readonly p = inject<NovaUcionicaPodaci>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<NovaUcionicaDialog, UcionicaInfo>>(MatDialogRef);
  private readonly obavestenja = inject(NotificationStore);
  protected readonly MIN = MIN_DIMENZIJA;
  protected readonly MAX = MAX_DIMENZIJA;
  protected readonly naziv = signal('');
  protected readonly redovi = signal(String(POCETNI_REDOVI));
  protected readonly kolone = signal(String(POCETNE_KOLONE));
  protected readonly greske = signal<{ naziv?: string; redovi?: string; kolone?: string }>({});
  protected readonly greskaServera = signal<string | null>(null);
  protected readonly salje = signal(false);

  protected napravi(): void {
    if (this.salje()) return;
    const naziv = this.naziv().trim();
    const redovi = dimenzija(String(this.redovi()));
    const kolone = dimenzija(String(this.kolone()));
    const g = {
      naziv: naziv ? undefined : NAZIV_OBAVEZAN,
      redovi: redovi === null ? VELICINA_VAN_OPSEGA : undefined,
      kolone: kolone === null ? VELICINA_VAN_OPSEGA : undefined,
    };
    if (g.naziv || g.redovi || g.kolone) {
      this.greske.set(g);
      return;
    }
    this.salje.set(true);
    this.greskaServera.set(null);
    this.p.napravi({ naziv, redovi: redovi!, kolone: kolone! }).pipe(take(1)).subscribe({
      next: u => {
        this.obavestenja.uspeh(`Napravljena je učionica „${u.naziv}“.`);
        this.ref.close(u);
      },
      error: (e: unknown) => {
        this.salje.set(false);
        this.greskaServera.set(e instanceof HttpErrorResponse ? toApiError(e).reason : 'Učionica nije napravljena.');
      },
    });
  }

  static otvori(dialog: MatDialog, podaci: NovaUcionicaPodaci): Observable<UcionicaInfo | undefined> {
    return dialog.open<NovaUcionicaDialog, NovaUcionicaPodaci, UcionicaInfo>(NovaUcionicaDialog, {
      data: podaci, width: '30rem', maxWidth: 'calc(100vw - 32px)', autoFocus: 'input[data-naziv]',
    }).afterClosed();
  }
}
