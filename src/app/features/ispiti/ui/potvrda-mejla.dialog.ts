import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle,
} from '@angular/material/dialog';
import { Observable } from 'rxjs';

export interface PotvrdaMejlaCfg {
  naslov: string;
  /** Pasusi poruke. */
  tekst: readonly string[];
  potvrdi: string;
  destruktivno?: boolean;
  /** Tekst kućice; podrazumevano „Pošalji mejl studentima”. */
  mejl?: string;
}

/** Šta je nastavnik izabrao; `undefined` = Odustani. */
export interface IzborPotvrde { posaljiMejl: boolean }

/**
 * Potvrda radnje koja obaveštava studente (Najavi, Objavi raspored, Otkaži, premeštanje posle objave): tekst i kućica „Pošalji
 * mejl studentima” (uključena; zvono i telefon idu uvek). Kao `ConfirmDialog` (`alertdialog`), samo sa kućicom.
 */
@Component({
  selector: 'app-potvrda-mejla-dialog',
  imports: [MatButton, MatCheckbox, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ cfg.naslov }}</h2>
    <mat-dialog-content id="potvrda-mejla-opis">
      @for (p of cfg.tekst; track $index) { <p>{{ p }}</p> }
      <mat-checkbox [checked]="mejl()" (change)="mejl.set($event.checked)" data-posalji-mejl>
        {{ cfg.mejl ?? 'Pošalji mejl studentima' }}
      </mat-checkbox>
      <p class="tiho">Zvono i obaveštenje na telefonu stižu svakako.</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" data-odustani [mat-dialog-close]="undefined">Odustani</button>
      <button matButton="filled" type="button" data-potvrdi [class.destruktivno]="cfg.destruktivno" (click)="potvrdi()">{{ cfg.potvrdi }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    p { margin: 0 0 10px; }
    .tiho { margin: 4px 0 0; color: var(--ink-2); font-size: 13px; }
    .destruktivno {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
})
export class PotvrdaMejlaDialog {
  protected readonly cfg = inject<PotvrdaMejlaCfg>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PotvrdaMejlaDialog, IzborPotvrde>);
  protected readonly mejl = signal(true);

  static otvori(dialog: MatDialog, cfg: PotvrdaMejlaCfg): Observable<IzborPotvrde | undefined> {
    return dialog.open<PotvrdaMejlaDialog, PotvrdaMejlaCfg, IzborPotvrde>(PotvrdaMejlaDialog, {
      data: cfg, width: '32rem', maxWidth: '96vw', role: 'alertdialog', ariaDescribedBy: 'potvrda-mejla-opis',
      autoFocus: cfg.destruktivno ? '[data-odustani]' : 'first-tabbable',
    }).afterClosed();
  }

  protected potvrdi(): void {
    this.ref.close({ posaljiMejl: this.mejl() });
  }
}
