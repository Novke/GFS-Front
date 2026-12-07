import { ChangeDetectionStrategy, Component, ElementRef, effect, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';

import { isoIzDatuma, provideSrpskiDatum } from '../../../shared/forms/datum-vreme';
import { lokalniDatum } from '../../../shared/util/termin';

/** Najduži naziv ispita (isto kao kolona `prezentacije.ispit` i provera na serveru). */
export const MAX_NAZIV_ISPITA = 80;

/** Šta podešavanje šalje: `ispit: null` = prezentacija sa časa (tada je i `datum` `null`). */
export interface OznakaIspita {
  ispit: string | null;
  datum: string | null;
}

type Izbor = 'CAS' | 'ISPIT';

/**
 * Podešavanje „Na nalogu studenta” u editoru prezentacije (spec materijala 2026-12-07, odeljak 4): „Čas” (podrazumevano) ili
 * „Priprema za ispit” sa obaveznim nazivom (do 80) i datumom koji nije obavezan (isti kalendar kao raspored,
 * `provideSrpskiDatum`). Čuva kao broj vežbe: posle izmene polja (blur, Enter, izbor u kalendaru), pa „Priprema za ispit” bez
 * naziva ne šalje ništa dok naziv ne bude upisan; povratak na „Čas” odmah skida oznaku. Bez HTTP-a: šalje `promena`, a
 * stranica zove `EditorStore.postaviIspit`.
 */
@Component({
  selector: 'app-ispit-podesavanje',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatDatepickerModule, MatFormFieldModule, MatInputModule, MatRadioModule, ReactiveFormsModule],
  providers: [provideSrpskiDatum()],
  template: `
    <div class="ip-red">
      <span class="uz-ed-oznaka-grupe" id="uz-ed-nalog">Na nalogu studenta</span>
      <mat-radio-group aria-labelledby="uz-ed-nalog" aria-describedby="uz-ed-nalog-napomena" [value]="izbor()"
                       (change)="izaberi($event.value)" data-na-nalogu>
        <mat-radio-button value="CAS" data-na-nalogu-cas>Čas</mat-radio-button>
        <mat-radio-button value="ISPIT" data-na-nalogu-ispit>Priprema za ispit</mat-radio-button>
      </mat-radio-group>
    </div>
    @if (izbor() === 'ISPIT') {
      <div class="ip-polja">
        <mat-form-field appearance="outline" class="ip-naziv" subscriptSizing="dynamic">
          <mat-label>Naziv ispita</mat-label>
          <input #nazivPolje matInput [formControl]="naziv" [maxlength]="maxNaziv" required autocomplete="off"
                 placeholder="npr. 1. kolokvijum" (change)="sacuvaj()" (keydown.enter)="$any($event.target).blur()" data-ispit-naziv>
          @if (naziv.invalid && naziv.touched) {
            <mat-error>Upiši naziv ispita (do {{ maxNaziv }} znakova).</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline" class="ip-datum" subscriptSizing="dynamic">
          <mat-label>Datum ispita</mat-label>
          <input matInput [matDatepicker]="kalendar" [formControl]="datum" placeholder="d. m. gggg." autocomplete="off"
                 (click)="kalendar.open()" (dateChange)="sacuvaj()" data-ispit-datum>
          <mat-datepicker-toggle matIconSuffix [for]="kalendar" aria-label="Otvori kalendar: datum ispita" data-ispit-kalendar />
          <mat-datepicker #kalendar />
          @if (datum.invalid) {
            <mat-error>Datum u obliku d. m. gggg. (nije obavezan).</mat-error>
          } @else {
            <mat-hint>Nije obavezan.</mat-hint>
          }
        </mat-form-field>
      </div>
    }
    <span class="uz-ed-napomena" id="uz-ed-nalog-napomena">Fajlovi pripreme se odmah vide svim studentima predmeta. Slajdovi tek
      kad prezentaciju pustiš grupi.</span>
  `,
  // lenja stranica editora: stil uz komponentu, ne u globalni uzivo-editor.css (početni paket)
  styles: `
    :host { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
    .ip-red { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
    .ip-polja { display: flex; flex-wrap: wrap; gap: 8px 16px; }
    .ip-naziv { width: min(320px, 100%); }
    .ip-datum { width: 200px; }
  `,
})
export class IspitPodesavanjeComponent {
  /** Sačuvana oznaka (`PrezentacijaInfo.ispit`, `ispitDatum`); stariji backend = `null`. */
  readonly ispit = input<string | null | undefined>(null);
  readonly ispitDatum = input<string | null | undefined>(null);
  readonly promena = output<OznakaIspita>();

  protected readonly maxNaziv = MAX_NAZIV_ISPITA;
  protected readonly izbor = signal<Izbor>('CAS');
  protected readonly naziv = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(MAX_NAZIV_ISPITA), Validators.pattern(/\S/u)],
  });
  protected readonly datum = new FormControl<Date | null>(null);
  private readonly nazivPolje = viewChild<ElementRef<HTMLInputElement>>('nazivPolje');

  constructor() {
    // sačuvana vrednost (učitavanje, odgovor servera, vraćanje posle greške) postavlja polja; lokalni izbor „Priprema za
    // ispit” bez naziva ostaje dok se sačuvana vrednost ne promeni
    effect(() => {
      const ispit = this.ispit() ?? null;
      const datum = this.ispitDatum() ?? null;
      untracked(() => {
        this.naziv.setValue(ispit ?? '');
        this.naziv.markAsUntouched();
        this.datum.setValue(ispit === null ? null : lokalniDatum(datum));
        this.izbor.set(ispit === null ? 'CAS' : 'ISPIT');
      });
    });
  }

  protected izaberi(izbor: Izbor): void {
    this.izbor.set(izbor);
    if (izbor === 'CAS') {
      if ((this.ispit() ?? null) !== null) {
        this.promena.emit({ ispit: null, datum: null });
      }
      return;
    }
    if (this.naziv.value.trim()) {
      this.sacuvaj();
    } else {
      // polje se pojavljuje posle ovog ciklusa
      setTimeout(() => this.nazivPolje()?.nativeElement.focus());
    }
  }

  /** Posle izmene naziva ili datuma: šalje samo ispravnu oznaku (naziv obavezan, datum ispravan ili prazan). */
  protected sacuvaj(): void {
    if (this.izbor() !== 'ISPIT') {
      return;
    }
    const ispit = this.naziv.value.trim();
    if (!ispit || ispit.length > MAX_NAZIV_ISPITA) {
      this.naziv.markAsTouched();
      return;
    }
    if (this.datum.invalid) {
      return;
    }
    this.promena.emit({ ispit, datum: isoIzDatuma(this.datum.value) || null });
  }
}
