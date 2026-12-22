import { ChangeDetectionStrategy, Component, computed, ElementRef, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';

import { ReferenceStore } from '../../../core/state/reference.store';
import { isoIzDatuma, provideSrpskiDatum } from '../../../shared/forms/datum-vreme';
import { lokalniDatum } from '../../../shared/util/termin';

/** Najduži naziv ispita (isto kao kolona `prezentacije.ispit` i provera na serveru). */
export const MAX_NAZIV_ISPITA = 80;

/**
 * Šta podešavanje šalje: `ispit: null` = prezentacija sa časa (tada je i `datum` `null`). `tipTestaId` samo kad ga je nastavnik
 * promenio (`null` = bez tipa); izostavljen = ne menja se.
 */
export interface OznakaIspita {
  ispit: string | null;
  datum: string | null;
  tipTestaId?: number | null;
}

type Izbor = 'CAS' | 'ISPIT';

/**
 * Podešavanje „Na nalogu studenta” u editoru prezentacije (spec materijala 2026-12-07, odeljak 4): „Čas” (podrazumevano) ili
 * „Priprema za ispit” sa obaveznim nazivom (do 80) i datumom koji nije obavezan (isti kalendar kao raspored,
 * `provideSrpskiDatum`). Čuva kao broj vežbe: posle izmene polja (blur, Enter, izbor u kalendaru), pa „Priprema za ispit” bez
 * naziva ne šalje ništa dok naziv ne bude upisan; povratak na „Čas” odmah skida oznaku. Bez HTTP-a: šalje `promena`, a
 * stranica zove `EditorStore.postaviIspit`. Zakazivanje ispita (`T14`): uz pripremu opcioni **tip testa**; sa njim se priprema
 * studentima vidi tek kad zakažeš (najaviš) ispit sa testom tog tipa, i posle toga ostaje. Oznaka ispod kaže šta važi danas.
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
        <mat-form-field appearance="outline" class="ip-tip" subscriptSizing="dynamic">
          <mat-label>Tip testa</mat-label>
          <select matNativeControl [value]="tipTestaId()?.toString() ?? ''" (change)="izaberiTip($any($event.target).value)" data-ispit-tip>
            <option value="">bez tipa (vidi se odmah)</option>
            @for (t of tipovi(); track t.id) { <option [value]="t.id.toString()">{{ t.naziv }}</option> }
          </select>
          <mat-hint>Nije obavezan.</mat-hint>
        </mat-form-field>
      </div>
      @if (tipTestaId() !== null) {
        <span class="ip-vidljivost" [class.ip-ceka]="!ispitVidljiv()" data-ispit-vidljivost>
          {{ ispitVidljiv() ? 'Vidljivo studentima' : 'Vidi se kad zakažeš ' + nazivTipa() }}
        </span>
      }
    }
    <span class="uz-ed-napomena" id="uz-ed-nalog-napomena">Fajlovi pripreme se odmah vide svim studentima predmeta. Slajdovi tek
      kad prezentaciju pustiš grupi.@if (izbor() === 'ISPIT') { Sa tipom testa: tek kad zakažeš ispit sa tim testom.}</span>
  `,
  // lenja stranica editora: stil uz komponentu, ne u globalni uzivo-editor.css (početni paket)
  styles: `
    :host { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
    .ip-red { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
    .ip-polja { display: flex; flex-wrap: wrap; gap: 8px 16px; }
    .ip-naziv { width: min(320px, 100%); }
    .ip-datum { width: 200px; }
    .ip-tip { width: 220px; }
    .ip-vidljivost { padding: 2px 10px; border: 1px solid var(--ok); border-radius: 999px; font-size: 13px; }
    .ip-vidljivost.ip-ceka { border-color: var(--warn); }
  `,
})
export class IspitPodesavanjeComponent {
  /** Sačuvana oznaka (`PrezentacijaInfo.ispit`, `ispitDatum`); stariji backend = `null`. */
  readonly ispit = input<string | null | undefined>(null);
  readonly ispitDatum = input<string | null | undefined>(null);
  /** Predmet prezentacije (tipovi testa za izbor). */
  readonly predmetId = input<number | null>(null);
  /** Sačuvan tip testa pripreme i vidljivost (`PrezentacijaInfo.ispitTipTesta`, `ispitVidljiv`); stariji backend = `null`. */
  readonly ispitTipTesta = input<{ id: number; naziv: string } | null | undefined>(null);
  readonly ispitVidljiv = input<boolean | undefined>(true);
  readonly promena = output<OznakaIspita>();

  private readonly reference = inject(ReferenceStore);
  protected readonly tipovi = computed(() => {
    const id = this.predmetId();
    return id ? this.reference.tipoviTesta(id)() : [];
  });
  protected readonly tipTestaId = computed(() => this.ispitTipTesta()?.id ?? null);
  /** Naziv iz odgovora servera, a dok on ne stigne (optimistično) iz spiska tipova predmeta. */
  protected readonly nazivTipa = computed(() => {
    const t = this.ispitTipTesta();
    return t?.naziv || this.tipovi().find(x => x.id === t?.id)?.naziv || 'taj test';
  });

  protected readonly maxNaziv = MAX_NAZIV_ISPITA;
  protected readonly izbor = signal<Izbor>('CAS');
  protected readonly naziv = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(MAX_NAZIV_ISPITA), Validators.pattern(/\S/u)],
  });
  protected readonly datum = new FormControl<Date | null>(null);
  /** Tip izabran pre naziva: ide uz prvo slanje ispravne oznake. */
  private tipNaCekanju: number | null | undefined;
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

  /** Izbor tipa testa: šalje se odmah uz trenutni naziv i datum (bez naziva tek kad se naziv upiše). */
  protected izaberiTip(vrednost: string): void {
    const tip = vrednost ? Number(vrednost) : null;
    if (tip === this.tipTestaId()) return;
    this.sacuvaj(tip);
  }

  /** Posle izmene naziva ili datuma: šalje samo ispravnu oznaku (naziv obavezan, datum ispravan ili prazan). */
  protected sacuvaj(tipTestaId?: number | null): void {
    if (this.izbor() !== 'ISPIT') {
      return;
    }
    if (tipTestaId !== undefined) {
      this.tipNaCekanju = tipTestaId;
    }
    const ispit = this.naziv.value.trim();
    if (!ispit || ispit.length > MAX_NAZIV_ISPITA) {
      this.naziv.markAsTouched();
      return;
    }
    if (this.datum.invalid) {
      return;
    }
    const oznaka: OznakaIspita = { ispit, datum: isoIzDatuma(this.datum.value) || null };
    const tip = this.tipNaCekanju;
    this.tipNaCekanju = undefined;
    this.promena.emit(tip === undefined ? oznaka : { ...oznaka, tipTestaId: tip });
  }
}
