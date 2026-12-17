import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Observable } from 'rxjs';

import { FormErrorBanner } from '../../../shared/forms/form-error-banner';
import { kanonskaSifra, osnovaAdreseStudenta, predlogSifre, uAdresu } from '../../../shared/util/sifra-predmeta';
import { PredmetiApi } from '../data-access/predmeti.api';
import { PredmetInfo } from '../data-access/predmeti.models';
import { greskaServeraZaSifru, kontrolaSifre, porukaGreskeForme, porukaSifre } from '../data-access/sifra-forma';

/**
 * „Dodaj šifru“ / „Promeni šifru“ postojećeg predmeta (`PATCH predmeti/{id}/sifra`, spec šifre predmeta 3.3): jedno polje. Za
 * predmet bez šifre predlog je iz naziva (`predlogSifre`); izmena upozorava da linkovi sa starom šifrom prestaju da rade (linkovi
 * iz obaveštenja i mejlova nose broj predmeta, pa rade i dalje). Vraća predmet sa novom šifrom ili `undefined` (Odustani).
 */
@Component({
  selector: 'app-sifra-dialog',
  imports: [
    FormErrorBanner, MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatError, MatFormField,
    MatHint, MatInput, MatLabel, MatProgressSpinner, ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ stara ? 'Promeni šifru' : 'Dodaj šifru' }}</h2>
    <form [formGroup]="forma" (ngSubmit)="sacuvaj()" novalidate>
      <mat-dialog-content>
        <app-form-error-banner [poruka]="greska()" />
        @if (stara) {
          <p class="upozorenje" data-upozorenje-sifre>
            Linkovi sa starom šifrom (/student/{{ staraUAdresi }}) prestaju da rade. Linkovi iz obaveštenja i mejlova rade i dalje.
          </p>
        }
        <mat-form-field appearance="outline" class="puno">
          <mat-label>Šifra</mat-label>
          <input matInput formControlName="sifra" maxlength="6" autocomplete="off" class="velika-slova" data-sifra />
          <mat-hint data-adresa-studenta>Adresa za studente: {{ adresa() }}</mat-hint>
          @if (poruka(); as m) {
            <mat-error data-greska-sifre>{{ m }}</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button matButton type="button" [mat-dialog-close]="undefined" data-odustani>Odustani</button>
        <button matButton="filled" type="submit" [disabled]="salje()" data-sacuvaj>
          @if (salje()) {
            <mat-progress-spinner mode="indeterminate" diameter="18" aria-label="Čuvanje" />
          }
          Sačuvaj
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .puno { width: 100%; }
    .velika-slova { text-transform: uppercase; }
    .upozorenje { margin: 0 0 16px; padding: 10px 12px; border: 1px solid var(--warn); border-radius: var(--radius-sm);
      background: var(--warn-soft); color: var(--ink); }
    button mat-progress-spinner { display: inline-block; margin-right: 8px; }
  `,
})
export class SifraDialog {
  private readonly ref = inject<MatDialogRef<SifraDialog, PredmetInfo>>(MatDialogRef);
  private readonly api = inject(PredmetiApi);
  private readonly dokument = inject(DOCUMENT);
  private readonly predmet = inject<PredmetInfo>(MAT_DIALOG_DATA);

  /** Trenutna šifra (`null` = dodavanje). */
  protected readonly stara = this.predmet.sifra ? kanonskaSifra(this.predmet.sifra) : null;
  protected readonly staraUAdresi = uAdresu(this.stara, this.predmet.id);
  protected readonly sifra = kontrolaSifre(this.stara ?? predlogSifre(this.predmet.naziv));
  protected readonly forma = new FormGroup({ sifra: this.sifra });
  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);
  private readonly vrednost = toSignal(this.sifra.valueChanges, { initialValue: this.sifra.value });
  protected readonly adresa = computed(() => osnovaAdreseStudenta(this.dokument.baseURI) + kanonskaSifra(this.vrednost()).toLowerCase());

  static otvori(dialog: MatDialog, predmet: PredmetInfo): Observable<PredmetInfo | undefined> {
    return dialog
      .open<SifraDialog, PredmetInfo, PredmetInfo>(SifraDialog, { data: predmet, width: '28rem', maxWidth: '96vw' })
      .afterClosed();
  }

  protected poruka(): string | null {
    return porukaSifre(this.sifra.errors);
  }

  protected sacuvaj(): void {
    if (this.salje()) {
      return;
    }
    this.sifra.setValue(kanonskaSifra(this.sifra.value));
    this.sifra.markAsTouched();
    if (this.sifra.invalid) {
      return;
    }
    this.salje.set(true);
    this.greska.set(null);
    this.api.sifra(this.predmet.id, { sifra: this.sifra.value }, { tiho: true }).subscribe({
      next: p => this.ref.close(p),
      error: (e: unknown) => {
        this.salje.set(false);
        const zaPolje = greskaServeraZaSifru(e);
        if (zaPolje) {
          this.sifra.setErrors({ server: zaPolje });
        } else {
          this.greska.set(porukaGreskeForme(e));
        }
      },
    });
  }
}
