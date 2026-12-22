import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle,
} from '@angular/material/dialog';
import { Observable } from 'rxjs';

import type { TestZaUlaz } from '../../core/api/zahtevi-ulaza.api';

export interface IzborTestovaUlazaPodaci {
  ime: string;
  testovi: TestZaUlaz[];
  /** Označeni na početku (podrazumevano svi). */
  izabrani?: number[];
  naslov?: string;
  opis?: string;
  potvrdi?: string;
}

/**
 * Izbor testova ispita koje student polaže: „Pusti u ovu smenu” za studenta van spiska (dopuna ugovora; svi unapred označeni) i
 * „Testovi studenta” na spisku ispita (`izabrani`, svoj naslov). Bar jedan mora ostati. Vraća id-jeve ili `undefined` (Odustani).
 */
@Component({
  selector: 'app-izbor-testova-ulaza-dialog',
  imports: [MatButton, MatCheckbox, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ p.naslov ?? 'Pusti u ovu smenu' }}</h2>
    <mat-dialog-content>
      <p class="opis">{{ p.opis ?? p.ime + ' nije na spisku ispita. Koje testove polaže?' }}</p>
      @for (t of p.testovi; track t.id) {
        <mat-checkbox [checked]="izabrani().has(t.id)" (change)="prebaci(t.id, $event.checked)" [attr.data-test-ulaza]="t.id">
          {{ t.naziv }}
        </mat-checkbox>
      }
      @if (izabrani().size === 0) {
        <p class="greska" role="alert">Izaberi bar jedan test.</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="undefined">Odustani</button>
      <button matButton="filled" type="button" [disabled]="izabrani().size === 0" (click)="potvrdi()" data-pusti-potvrdi>{{ p.potvrdi ?? 'Pusti' }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    .opis { margin: 0 0 8px; }
    mat-checkbox { display: block; }
    .greska { margin: 8px 0 0; color: var(--danger); }
  `,
})
export class IzborTestovaUlazaDialog {
  protected readonly p = inject<IzborTestovaUlazaPodaci>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<IzborTestovaUlazaDialog, number[]>);
  protected readonly izabrani = signal(new Set(this.p.izabrani ?? this.p.testovi.map(t => t.id)));

  static otvori(dialog: MatDialog, p: IzborTestovaUlazaPodaci): Observable<number[] | undefined> {
    return dialog.open<IzborTestovaUlazaDialog, IzborTestovaUlazaPodaci, number[]>(IzborTestovaUlazaDialog, {
      data: p, width: '28rem', maxWidth: '96vw', autoFocus: 'first-tabbable',
    }).afterClosed();
  }

  protected prebaci(id: number, da: boolean): void {
    const s = new Set(this.izabrani());
    if (da) s.add(id); else s.delete(id);
    this.izabrani.set(s);
  }

  protected potvrdi(): void {
    if (this.izabrani().size > 0) this.ref.close(this.p.testovi.map(t => t.id).filter(id => this.izabrani().has(id)));
  }
}
