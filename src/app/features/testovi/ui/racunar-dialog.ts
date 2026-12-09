import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle,
} from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { Observable } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { OnlineTestoviApi } from '../data-access/online-testovi.api';
import { KonzolaTesta, StudentKonzole } from '../data-access/online.models';

export interface RacunarDialogCfg {
  testId: number;
  /** studenti koji smeju da dobiju računar (nisu poništeni) */
  studenti: StudentKonzole[];
  /** test traži potvrdu indeksa: tada se nudi kućica „Indeks proveren“ */
  potvrdaIdentiteta: boolean;
}

/**
 * „Prijavi računar umesto studenta“ (spec 24.3): student bez telefona; nastavnik izabere studenta i upiše broj od četiri cifre sa
 * strane `/test` tog računara. Kućica „Indeks proveren“ (uključena) odmah potvrđuje identitet. Greške servera (nema računara sa tim
 * brojem, dva računara sa istim brojem) ostaju u dijalogu; uspeh vraća novu konzolu.
 */
@Component({
  selector: 'app-racunar-dialog',
  imports: [MatButton, MatCheckbox, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatFormField, MatHint, MatInput, MatLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Prijavi računar umesto studenta</h2>
    <form (submit)="$event.preventDefault(); potvrdi()">
      <mat-dialog-content class="sadrzaj">
        <p>Za studenta bez telefona: na računaru otvori <strong>/test</strong> i upiši broj od četiri cifre sa tog ekrana.</p>
        <mat-form-field appearance="outline" class="polje">
          <mat-label>Student</mat-label>
          <select matNativeControl [value]="studentId() ?? ''" (change)="izaberi($any($event.target).value)" data-racunar-student>
            <!-- selected: pregledač inače prikaže prvog studenta (preskače isključenu opciju), a vrednost ostaje prazna -->
            <option value="" disabled [selected]="studentId() === null">Izaberi studenta</option>
            @for (s of cfg.studenti; track s.primerakId) {
              <option [value]="s.studentId">{{ s.prezime }} {{ s.ime }} · {{ s.indeks }}</option>
            }
          </select>
        </mat-form-field>
        <mat-form-field appearance="outline" class="polje">
          <mat-label>Broj računara</mat-label>
          <input matInput inputmode="numeric" autocomplete="off" maxlength="4" [value]="broj()"
                 (input)="broj.set($any($event.target).value); greska.set(null)" data-racunar-broj />
          <mat-hint>Četiri cifre sa strane /test.</mat-hint>
        </mat-form-field>
        @if (cfg.potvrdaIdentiteta) {
          <mat-checkbox [checked]="identitet()" (change)="identitet.set($event.checked)" data-racunar-identitet>Indeks proveren</mat-checkbox>
        }
        @if (greska(); as g) { <p class="greska" role="alert" data-racunar-greska>{{ g }}</p> }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" [mat-dialog-close]="null" data-odustani>Odustani</button>
        <button matButton="filled" type="submit" [disabled]="salje()" data-potvrdi>Prijavi računar</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .sadrzaj { display: flex; flex-direction: column; gap: 8px; }
    .polje { width: 100%; }
    .greska { margin: 0; color: var(--danger); }
  `,
})
export class RacunarDialog {
  protected readonly cfg = inject<RacunarDialogCfg>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<RacunarDialog, KonzolaTesta | null>>(MatDialogRef);
  private readonly api = inject(OnlineTestoviApi);
  protected readonly studentId = signal<number | null>(null);
  protected readonly broj = signal('');
  protected readonly identitet = signal(true);
  protected readonly greska = signal<string | null>(null);
  protected readonly salje = signal(false);

  protected izaberi(v: string): void {
    this.studentId.set(v ? Number(v) : null);
    this.greska.set(null);
  }

  protected potvrdi(): void {
    const studentId = this.studentId();
    const broj = this.broj().trim();
    if (studentId === null) {
      this.greska.set('Izaberi studenta.');
      return;
    }
    if (!/^\d{4}$/u.test(broj)) {
      this.greska.set('Broj računara ima četiri cifre.');
      return;
    }
    this.salje.set(true);
    this.api.racunar(this.cfg.testId, { studentId, broj, identitet: this.cfg.potvrdaIdentiteta && this.identitet() }, { tiho: true })
      .subscribe({
        next: k => this.ref.close(k),
        error: (e: unknown) => {
          this.salje.set(false);
          this.greska.set(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM);
        },
      });
  }

  static otvori(dialog: MatDialog, cfg: RacunarDialogCfg): Observable<KonzolaTesta | null | undefined> {
    return dialog.open<RacunarDialog, RacunarDialogCfg, KonzolaTesta | null>(RacunarDialog, {
      data: cfg, width: '30rem', maxWidth: '92vw', autoFocus: 'first-tabbable',
    }).afterClosed();
  }
}
