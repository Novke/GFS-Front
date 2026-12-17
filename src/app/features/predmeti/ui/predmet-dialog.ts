import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Observable } from 'rxjs';

import { FormErrorBanner } from '../../../shared/forms/form-error-banner';
import { porukaValidacije } from '../../../shared/forms/poruke-validacije';
import { kanonskaSifra, osnovaAdreseStudenta, predlogSifre } from '../../../shared/util/sifra-predmeta';
import { PredmetiApi } from '../data-access/predmeti.api';
import { PredmetInfo } from '../data-access/predmeti.models';
import { greskaServeraZaSifru, kontrolaSifre, porukaGreskeForme, porukaSifre } from '../data-access/sifra-forma';

/**
 * "Nov predmet" (`POST predmeti`): naziv do 100 znakova i obavezna **šifra** (spec šifre predmeta 3.3), odmah ispod naziva. Dok
 * nastavnik kuca naziv, šifra se predlaže od početnih slova reči (`predlogSifre`: „Uvod u primenu računara“ -> `UUPR`), dok je
 * sam ne izmeni. Unos se prikazuje velikim slovima, ispod polja je adresa za studente (`gfs.trif.rs/student/uupr`), a greška
 * servera za šifru (zauzeta, rezervisana) stoji ispod polja. Vraća napravljen predmet ili `undefined` (Odustani).
 */
@Component({
  selector: 'app-predmet-dialog',
  imports: [
    FormErrorBanner, MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle, MatError, MatFormField,
    MatHint, MatInput, MatLabel, MatProgressSpinner, ReactiveFormsModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Nov predmet</h2>
    <form [formGroup]="forma" (ngSubmit)="sacuvaj()" novalidate>
      <mat-dialog-content>
        <app-form-error-banner [poruka]="greska()" />
        <mat-form-field appearance="outline" class="puno">
          <mat-label>Naziv</mat-label>
          <input matInput formControlName="naziv" maxlength="100" autocomplete="off" placeholder="npr. Statika" data-naziv />
          @if (porukaNaziva(); as m) {
            <mat-error>{{ m }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline" class="puno">
          <mat-label>Šifra</mat-label>
          <input matInput formControlName="sifra" maxlength="6" autocomplete="off" class="velika-slova" placeholder="npr. UUPR"
                 (input)="sifraRucno = true" data-sifra />
          <mat-hint data-adresa-studenta>Adresa za studente: {{ adresa() }}</mat-hint>
          @if (porukaSifre(); as m) {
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
          Kreiraj predmet
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .puno { width: 100%; }
    .velika-slova { text-transform: uppercase; }
    button mat-progress-spinner { display: inline-block; margin-right: 8px; }
  `,
})
export class PredmetDialog {
  private readonly ref = inject<MatDialogRef<PredmetDialog, PredmetInfo>>(MatDialogRef);
  private readonly api = inject(PredmetiApi);

  private readonly dokument = inject(DOCUMENT);

  protected readonly naziv = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] });
  protected readonly sifra = kontrolaSifre();
  protected readonly forma = new FormGroup({ naziv: this.naziv, sifra: this.sifra });
  /** Nastavnik je sam kucao šifru: predlog iz naziva je više ne menja. */
  protected sifraRucno = false;
  private readonly vrednostSifre = toSignal(this.sifra.valueChanges, { initialValue: '' });
  /** `gfs.trif.rs/student/uupr` (bez šifre još ništa posle `student/`). */
  protected readonly adresa = computed(() => osnovaAdreseStudenta(this.dokument.baseURI) + kanonskaSifra(this.vrednostSifre()).toLowerCase());
  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);

  static otvori(dialog: MatDialog): Observable<PredmetInfo | undefined> {
    return dialog.open<PredmetDialog, undefined, PredmetInfo>(PredmetDialog, { width: '28rem', maxWidth: '96vw' }).afterClosed();
  }

  constructor() {
    this.naziv.valueChanges.pipe(takeUntilDestroyed()).subscribe(v => {
      if (!this.sifraRucno) {
        this.sifra.setValue(predlogSifre(v));
      }
    });
  }

  protected porukaNaziva(): string | null {
    return porukaValidacije(this.naziv.errors, 'Naziv');
  }

  protected porukaSifre(): string | null {
    return porukaSifre(this.sifra.errors);
  }

  protected sacuvaj(): void {
    if (this.salje()) {
      return;
    }
    this.naziv.setValue(this.naziv.value.trim(), { emitEvent: false });
    this.sifra.setValue(kanonskaSifra(this.sifra.value));
    this.forma.markAllAsTouched();
    if (this.forma.invalid) {
      return;
    }
    this.salje.set(true);
    this.greska.set(null);
    this.api.create({ naziv: this.naziv.value, sifra: this.sifra.value }, { tiho: true }).subscribe({
      next: t => this.ref.close(t),
      error: (e: unknown) => {
        this.salje.set(false);
        const zaPolje = greskaServeraZaSifru(e);
        if (zaPolje) {
          this.sifra.setErrors({ server: zaPolje });
          this.sifra.markAsTouched();
        } else {
          this.greska.set(porukaGreskeForme(e));
        }
      },
    });
  }
}
