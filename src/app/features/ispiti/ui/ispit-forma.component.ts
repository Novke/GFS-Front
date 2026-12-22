import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, OnInit, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDatepicker, MatDatepickerInput, MatDatepickerToggle } from '@angular/material/datepicker';
import { MatError, MatFormField, MatHint, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatTimepicker, MatTimepickerInput, MatTimepickerToggle } from '@angular/material/timepicker';
import { distinctUntilChanged, map, of, switchMap, catchError } from 'rxjs';

import { ReferenceStore } from '../../../core/state/reference.store';
import { hhmmIzVremena, isoIzDatuma, opcijeVremena, provideSrpskiDatum, vremeIzHhmm } from '../../../shared/forms/datum-vreme';
import { FormErrorBanner } from '../../../shared/forms/form-error-banner';
import { porukaValidacije } from '../../../shared/forms/poruke-validacije';
import { lokalniDatum } from '../../../shared/util/termin';
import { IspitiApi } from '../data-access/ispiti.api';
import {
  IspitDetails, MAX_MESTO, MAX_NAPOMENA_ISPITA, MAX_NAZIV_ISPITA, MAX_SMENA, MAX_TESTOVA, SacuvajIspitCmd,
} from '../data-access/ispiti.models';
import { cmdIspita, ponovljenoVreme, VrednostiIspita, vrednostiIzIspita, zakljucanoPosleTestova } from '../data-access/ispiti.pravila';

type TestGrupa = FormGroup<{
  id: FormControl<number | null>;
  tipTestaId: FormControl<number | null>;
  sablonId: FormControl<number | null>;
  trajanjeMin: FormControl<number | null>;
}>;
type SmenaGrupa = FormGroup<{
  id: FormControl<number | null>;
  pocetak: FormControl<Date | null>;
  kapacitet: FormControl<number | null>;
  mesto: FormControl<string>;
}>;

/**
 * Forma ispita (spec zakazivanja ispita 3.1): predmet, grupa, naziv, datum (može prazno = „Datum uskoro”), mesto, napomena za
 * studente, testovi ispita (tip testa predmeta, šablon online testa, trajanje; 1-4), smene (vreme, kapacitet, mesto smene; 1-6) i
 * prijava sa rokom. Ista forma za nov ispit i karticu „Podaci”. Predmet i grupa se ne menjaju posle najave; testovi i vremena smena
 * posle prve pripreme testova (kapacitet i mesto smene i dalje). Server proverava sve ponovo; njegova poruka ide u traku iznad forme.
 */
@Component({
  selector: 'app-ispit-forma',
  imports: [
    FormErrorBanner, MatButton, MatCheckbox, MatDatepicker, MatDatepickerInput, MatDatepickerToggle, MatError, MatFormField, MatHint,
    MatIcon, MatIconButton, MatInput, MatLabel, MatOption, MatProgressSpinner, MatSelect, MatSuffix, MatTimepicker, MatTimepickerInput,
    MatTimepickerToggle, ReactiveFormsModule,
  ],
  providers: [provideSrpskiDatum()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="forma" [formGroup]="forma" (ngSubmit)="posalji()" novalidate data-ispit-forma>
      <app-form-error-banner [poruka]="greska() ?? lokalnaGreska()" />

      <section class="kartica" aria-labelledby="if-osnovno">
        <h2 id="if-osnovno">Ispit</h2>
        <div class="red">
          <mat-form-field appearance="outline">
            <mat-label>Predmet</mat-label>
            <mat-select formControlName="predmetId" data-predmet>
              @for (p of reference.predmeti(); track p.id) { <mat-option [value]="p.id">{{ p.naziv }}</mat-option> }
            </mat-select>
            @if (poruka(forma.controls.predmetId, 'Predmet'); as m) { <mat-error>{{ m }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Grupa</mat-label>
            <mat-select formControlName="grupaId" data-grupa>
              @for (g of reference.grupe(); track g.id) { <mat-option [value]="g.id">{{ g.naziv }}</mat-option> }
            </mat-select>
            @if (poruka(forma.controls.grupaId, 'Grupa'); as m) { <mat-error>{{ m }}</mat-error> }
          </mat-form-field>
        </div>
        @if (najavljen()) {
          <p class="napomena">Predmet i grupa se ne menjaju posle najave.</p>
        }
        <div class="red">
          <mat-form-field appearance="outline" class="siroko">
            <mat-label>Naziv</mat-label>
            <input matInput formControlName="naziv" [maxlength]="maxNaziv" autocomplete="off" placeholder="npr. 1. kolokvijum" data-naziv />
            @if (poruka(forma.controls.naziv, 'Naziv'); as m) { <mat-error>{{ m }}</mat-error> }
          </mat-form-field>
        </div>
        <div class="red">
          <mat-form-field appearance="outline">
            <mat-label>Datum</mat-label>
            <input matInput [matDatepicker]="kalendar" formControlName="datum" placeholder="d. m. gggg." autocomplete="off"
                   (click)="kalendar.open()" data-datum />
            <mat-datepicker-toggle matIconSuffix [for]="kalendar" aria-label="Otvori kalendar: datum ispita" />
            <mat-datepicker #kalendar />
            <mat-hint>Prazno = studenti vide „Datum uskoro”.</mat-hint>
            @if (poruka(forma.controls.datum, 'Datum'); as m) { <mat-error>{{ m }}</mat-error> }
          </mat-form-field>
          <mat-form-field appearance="outline" class="siroko">
            <mat-label>Mesto (nije obavezno)</mat-label>
            <input matInput formControlName="mesto" [maxlength]="maxMesto" autocomplete="off" placeholder="npr. učionica 12" data-mesto />
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline" class="cela">
          <mat-label>Napomena za studente (nije obavezno)</mat-label>
          <textarea matInput rows="2" formControlName="napomena" [maxlength]="maxNapomena" data-napomena></textarea>
          <mat-hint align="end">{{ forma.controls.napomena.value.length }}/{{ maxNapomena }}</mat-hint>
        </mat-form-field>
      </section>

      <section class="kartica" aria-labelledby="if-testovi">
        <h2 id="if-testovi">Testovi ispita</h2>
        <p class="napomena">Npr. „teorija” i „zadaci”. Za svaku smenu i svaki test aplikacija pravi jedan online test iz šablona.
          @if (zakljucano()) { Testovi su već pripremljeni, pa se testovi ispita više ne menjaju. }</p>
        @if (!predmetId()) { <p class="napomena">Prvo izaberi predmet.</p> }
        <ol class="stavke" formArrayName="testovi">
          @for (t of testovi.controls; track t; let i = $index) {
            <li [formGroupName]="i" data-test-ispita>
              <mat-form-field appearance="outline">
                <mat-label>Tip testa</mat-label>
                <mat-select formControlName="tipTestaId" data-tip-testa>
                  @for (tip of tipovi(); track tip.id) { <mat-option [value]="tip.id">{{ tip.naziv }}</mat-option> }
                </mat-select>
                @if (poruka(t.controls.tipTestaId, 'Tip testa'); as m) { <mat-error>{{ m }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Šablon online testa</mat-label>
                <mat-select formControlName="sablonId" data-sablon>
                  <mat-option [value]="null">Bez šablona (test praviš ručno)</mat-option>
                  @for (s of sabloniTipa(t.controls.tipTestaId.value); track s.id) { <mat-option [value]="s.id">{{ s.naziv }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline" class="broj">
                <mat-label>Trajanje (min)</mat-label>
                <input matInput type="number" min="5" max="300" formControlName="trajanjeMin" data-trajanje />
                <mat-hint>Prazno: iz šablona</mat-hint>
                @if (poruka(t.controls.trajanjeMin, 'Trajanje'); as m) { <mat-error>{{ m }}</mat-error> }
              </mat-form-field>
              <button matIconButton type="button" class="ukloni" [disabled]="zakljucano() || otkazan() || testovi.length <= 1"
                      [attr.aria-label]="'Ukloni test ' + (i + 1)" (click)="ukloniTest(i)" data-ukloni-test>
                <mat-icon svgIcon="delete" aria-hidden="true" />
              </button>
            </li>
          }
        </ol>
        <button matButton="outlined" type="button" [disabled]="zakljucano() || otkazan() || testovi.length >= maxTestova" (click)="dodajTest()" data-dodaj-test>
          <mat-icon svgIcon="add" aria-hidden="true" />Dodaj test
        </button>
      </section>

      <section class="kartica" aria-labelledby="if-smene">
        <h2 id="if-smene">Smene</h2>
        <p class="napomena">Sve smene polažu iste testove. Kapacitet = broj računara (prazno = bez ograničenja). Mesto smene je potrebno
          samo kad se razlikuje od mesta ispita.</p>
        <ol class="stavke" formArrayName="smene">
          @for (s of smene.controls; track s; let i = $index) {
            <li [formGroupName]="i" class="smena" data-smena-forme>
              <span class="rb">Smena {{ i + 1 }}</span>
              <mat-form-field appearance="outline" class="vreme">
                <mat-label>Početak</mat-label>
                <input matInput [matTimepicker]="vremeSmene" formControlName="pocetak" placeholder="hh:mm" autocomplete="off" data-pocetak />
                <mat-timepicker-toggle matIconSuffix [for]="vremeSmene" [aria-label]="'Izaberi početak smene ' + (i + 1)" />
                <mat-timepicker #vremeSmene [options]="vremena" />
                @if (poruka(s.controls.pocetak, 'Vreme'); as m) { <mat-error>{{ m }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline" class="broj">
                <mat-label>Kapacitet</mat-label>
                <input matInput type="number" min="1" max="300" formControlName="kapacitet" data-kapacitet />
                @if (poruka(s.controls.kapacitet, 'Kapacitet'); as m) { <mat-error>{{ m }}</mat-error> }
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>Mesto smene</mat-label>
                <input matInput formControlName="mesto" [maxlength]="maxMesto" autocomplete="off" data-mesto-smene />
              </mat-form-field>
              <button matIconButton type="button" class="ukloni" [disabled]="zakljucano() || otkazan() || smene.length <= 1"
                      [attr.aria-label]="'Ukloni smenu ' + (i + 1)" (click)="ukloniSmenu(i)" data-ukloni-smenu>
                <mat-icon svgIcon="delete" aria-hidden="true" />
              </button>
            </li>
          }
        </ol>
        @if (ponovljeno(); as v) { <p class="greska-polja" role="alert">Dve smene počinju u {{ v }}; vremena moraju biti različita.</p> }
        <button matButton="outlined" type="button" [disabled]="zakljucano() || otkazan() || smene.length >= maxSmena" (click)="dodajSmenu()" data-dodaj-smenu>
          <mat-icon svgIcon="add" aria-hidden="true" />Dodaj smenu
        </button>
      </section>

      <section class="kartica" aria-labelledby="if-prijava">
        <h2 id="if-prijava">Prijava studenata</h2>
        <mat-checkbox formControlName="prijava" data-prijava>Studenti se prijavljuju i biraju testove</mat-checkbox>
        <p class="napomena">Bez prijave na spisak ulaze svi studenti grupe sa svim testovima ispita (pri najavi). Sa prijavom spisak je
          prazan dok se studenti ne prijave.@if (najavljen()) { Posle najave se prijava više ne uključuje ni isključuje. }</p>
        @if (forma.controls.prijava.value) {
          <div class="red">
            <mat-form-field appearance="outline">
              <mat-label>Rok prijave</mat-label>
              <input matInput [matDatepicker]="kalendarRoka" formControlName="rokDatum" placeholder="d. m. gggg." autocomplete="off"
                     (click)="kalendarRoka.open()" data-rok-datum />
              <mat-datepicker-toggle matIconSuffix [for]="kalendarRoka" aria-label="Otvori kalendar: rok prijave" />
              <mat-datepicker #kalendarRoka />
              @if (poruka(forma.controls.rokDatum, 'Rok'); as m) { <mat-error>{{ m }}</mat-error> }
            </mat-form-field>
            <mat-form-field appearance="outline" class="vreme">
              <mat-label>Do (vreme)</mat-label>
              <input matInput [matTimepicker]="vremeRoka" formControlName="rokVreme" placeholder="hh:mm" autocomplete="off" data-rok-vreme />
              <mat-timepicker-toggle matIconSuffix [for]="vremeRoka" aria-label="Izaberi vreme roka" />
              <mat-timepicker #vremeRoka [options]="vremenaRoka" />
              <mat-hint>Prazno = 23:59</mat-hint>
            </mat-form-field>
          </div>
        }
      </section>

      <div class="dugmad">
        <ng-content />
        <button matButton="filled" type="submit" [disabled]="salje() || otkazan()" data-sacuvaj>
          @if (salje()) { <mat-progress-spinner mode="indeterminate" diameter="18" aria-hidden="true" /> }
          Sačuvaj
        </button>
      </div>
    </form>
  `,
  styles: `
    :host { display: block; }
    .forma { display: flex; flex-direction: column; gap: 16px; }
    .kartica { padding: 16px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); box-shadow: var(--shadow); min-width: 0; }
    h2 { margin: 0 0 12px; font-size: 17px; }
    .red { display: flex; flex-wrap: wrap; gap: 8px 12px; margin-bottom: 8px; }
    .red mat-form-field { flex: 1 1 220px; }
    .siroko { flex: 2 1 320px; }
    .cela { width: 100%; }
    .napomena { margin: 0 0 12px; color: var(--ink-2); font-size: 14px; }
    .greska-polja { margin: 0 0 12px; color: var(--danger); font-size: 13px; }
    .stavke { margin: 0 0 12px; padding: 0; list-style: none; }
    .stavke li { display: grid; grid-template-columns: minmax(160px, 1fr) minmax(200px, 1.4fr) 150px auto; gap: 8px 10px; align-items: start;
      padding-top: 8px; border-top: 1px solid var(--line); }
    .stavke li.smena { grid-template-columns: 80px 140px 120px minmax(160px, 1fr) auto; }
    .stavke li:first-child { border-top: 0; }
    .rb { padding-top: 18px; font-weight: 600; }
    .ukloni { margin-top: 8px; }
    .dugmad { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
    .dugmad mat-progress-spinner { display: inline-block; margin-right: 8px; vertical-align: middle; }
    @media (max-width: 899.98px) {
      .stavke li, .stavke li.smena { grid-template-columns: 1fr 1fr; }
      .ukloni { justify-self: end; }
    }
  `,
})
export class IspitForma implements OnInit {
  protected readonly reference = inject(ReferenceStore);
  private readonly api = inject(IspitiApi);
  private readonly destroyRef = inject(DestroyRef);

  /** Sačuvan ispit (kartica Podaci) ili `null` (nov). */
  readonly ispit = input<IspitDetails | null>(null);
  readonly salje = input(false);
  /** Poruka servera posle neuspelog čuvanja. */
  readonly greska = input<string | null>(null);
  readonly sacuvaj = output<SacuvajIspitCmd>();

  protected readonly maxNaziv = MAX_NAZIV_ISPITA;
  protected readonly maxMesto = MAX_MESTO;
  protected readonly maxNapomena = MAX_NAPOMENA_ISPITA;
  protected readonly maxTestova = MAX_TESTOVA;
  protected readonly maxSmena = MAX_SMENA;
  protected readonly vremena = opcijeVremena(7, 21, 5);
  protected readonly vremenaRoka = opcijeVremena(7, 24, 30);
  protected readonly lokalnaGreska = signal<string | null>(null);

  readonly forma = new FormGroup({
    predmetId: new FormControl<number | null>(null, Validators.required),
    grupaId: new FormControl<number | null>(null, Validators.required),
    naziv: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(MAX_NAZIV_ISPITA), Validators.pattern(/\S/u)] }),
    datum: new FormControl<Date | null>(null),
    mesto: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(MAX_MESTO)] }),
    napomena: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(MAX_NAPOMENA_ISPITA)] }),
    prijava: new FormControl(false, { nonNullable: true }),
    rokDatum: new FormControl<Date | null>(null),
    rokVreme: new FormControl<Date | null>(null),
    testovi: new FormArray<TestGrupa>([]),
    smene: new FormArray<SmenaGrupa>([]),
  });
  protected readonly testovi = this.forma.controls.testovi;
  protected readonly smene = this.forma.controls.smene;

  protected readonly najavljen = computed(() => !!this.ispit()?.najavljen);
  protected readonly zakljucano = computed(() => zakljucanoPosleTestova(this.ispit()));
  /** Otkazan ispit se samo čita (server svaku izmenu odbija). */
  protected readonly otkazan = computed(() => !!this.ispit()?.otkazan);
  private readonly vrednost = toSignal(this.forma.valueChanges, { initialValue: null });
  protected readonly predmetId = toSignal(this.forma.controls.predmetId.valueChanges, { initialValue: null as number | null });
  protected readonly tipovi = computed(() => {
    const p = this.predmetId();
    return p ? this.reference.tipoviTesta(p)().filter(t => t.aktivan !== false) : [];
  });
  /** Šabloni izabranog predmeta (nearhivirani); bez predmeta ili posle greške prazno. */
  private readonly sabloni = toSignal(
    this.forma.controls.predmetId.valueChanges.pipe(
      distinctUntilChanged(),
      switchMap(p => (p ? this.api.sabloni(p, { tiho: true }).pipe(catchError(() => of([]))) : of([]))),
      map(l => l.filter(s => !s.arhiviran)),
    ),
    { initialValue: [] },
  );
  protected readonly ponovljeno = computed(() => {
    this.vrednost();
    return ponovljenoVreme(this.smene.controls.map(s => ({ pocetak: hhmmIzVremena(s.controls.pocetak.value) })));
  });

  constructor() {
    effect(() => {
      const d = this.ispit();
      untracked(() => this.postavi(d));
    });
  }

  ngOnInit(): void {
    this.reference.ucitaj();
    this.forma.controls.prijava.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.uskladiRok());
  }

  /** Šabloni tipa testa (šablon bez tipa važi za svaki tip). */
  protected sabloniTipa(tipId: number | null) {
    return this.sabloni().filter(s => tipId === null || s.tipTestaId === null || s.tipTestaId === tipId);
  }

  protected poruka(k: AbstractControl, labela: string): string | null {
    return k.touched || k.dirty ? porukaValidacije(k.errors, labela) : null;
  }

  protected dodajTest(): void {
    this.testovi.push(this.novTest({ id: null, tipTestaId: null, sablonId: null, trajanjeMin: null }));
    this.forma.markAsDirty();
  }

  protected ukloniTest(i: number): void {
    this.testovi.removeAt(i);
    this.forma.markAsDirty();
  }

  protected dodajSmenu(): void {
    this.smene.push(this.novaSmena({ id: null, pocetak: '', kapacitet: null, mesto: '' }));
    this.forma.markAsDirty();
  }

  protected ukloniSmenu(i: number): void {
    this.smene.removeAt(i);
    this.forma.markAsDirty();
  }

  imaIzmena(): boolean {
    return this.forma.dirty;
  }

  protected posalji(): void {
    this.forma.markAllAsTouched();
    if (this.forma.invalid || this.ponovljeno()) {
      this.lokalnaGreska.set('Proveri označena polja.');
      return;
    }
    const v = this.forma.getRawValue();
    if (v.prijava && !v.rokDatum) {
      this.lokalnaGreska.set('Uz prijavu upiši rok prijave.');
      return;
    }
    this.lokalnaGreska.set(null);
    const vrednosti: VrednostiIspita = {
      predmetId: v.predmetId, grupaId: v.grupaId, naziv: v.naziv, datum: isoIzDatuma(v.datum), mesto: v.mesto, napomena: v.napomena,
      prijava: v.prijava, rokDatum: isoIzDatuma(v.rokDatum), rokVreme: hhmmIzVremena(v.rokVreme),
      testovi: v.testovi,
      smene: v.smene.map(s => ({ id: s.id, pocetak: hhmmIzVremena(s.pocetak), kapacitet: s.kapacitet, mesto: s.mesto })),
    };
    this.sacuvaj.emit(cmdIspita(vrednosti));
  }

  /** Posle uspešnog čuvanja (roditelj zove): forma je opet „čista”. */
  oznaciSacuvano(): void {
    this.forma.markAsPristine();
  }

  private postavi(d: IspitDetails | null): void {
    this.testovi.clear();
    this.smene.clear();
    if (!d) {
      this.dodajTest();
      this.dodajSmenu();
      this.forma.markAsPristine();
      this.forma.markAsUntouched();
      return;
    }
    const v = vrednostiIzIspita(d);
    v.testovi.forEach(t => this.testovi.push(this.novTest(t)));
    v.smene.forEach(s => this.smene.push(this.novaSmena(s)));
    this.forma.patchValue({
      predmetId: v.predmetId, grupaId: v.grupaId, naziv: v.naziv, datum: lokalniDatum(v.datum), mesto: v.mesto, napomena: v.napomena,
      prijava: v.prijava, rokDatum: lokalniDatum(v.rokDatum), rokVreme: vremeIzHhmm(v.rokVreme),
    });
    const najavljen = !!d.najavljen;
    for (const k of [this.forma.controls.predmetId, this.forma.controls.grupaId, this.forma.controls.prijava]) {
      if (najavljen) k.disable({ emitEvent: false }); else k.enable({ emitEvent: false });
    }
    if (zakljucanoPosleTestova(d)) {
      this.testovi.controls.forEach(t => t.disable({ emitEvent: false }));
      this.smene.controls.forEach(s => s.controls.pocetak.disable({ emitEvent: false }));
    }
    this.uskladiRok();
    if (d.otkazan) this.forma.disable({ emitEvent: false });
    this.forma.markAsPristine();
    this.forma.markAsUntouched();
  }

  private uskladiRok(): void {
    const da = this.forma.controls.prijava.value;
    for (const k of [this.forma.controls.rokDatum, this.forma.controls.rokVreme]) {
      if (da) k.enable({ emitEvent: false }); else k.disable({ emitEvent: false });
    }
  }

  private novTest(t: VrednostiIspita['testovi'][number]): TestGrupa {
    return new FormGroup({
      id: new FormControl<number | null>(t.id),
      tipTestaId: new FormControl<number | null>(t.tipTestaId, Validators.required),
      sablonId: new FormControl<number | null>(t.sablonId),
      trajanjeMin: new FormControl<number | null>(t.trajanjeMin, [Validators.min(5), Validators.max(300)]),
    });
  }

  private novaSmena(s: VrednostiIspita['smene'][number]): SmenaGrupa {
    return new FormGroup({
      id: new FormControl<number | null>(s.id),
      pocetak: new FormControl<Date | null>(vremeIzHhmm(s.pocetak), Validators.required),
      kapacitet: new FormControl<number | null>(s.kapacitet, [Validators.min(1), Validators.max(300)]),
      mesto: new FormControl(s.mesto, { nonNullable: true, validators: [Validators.maxLength(MAX_MESTO)] }),
    });
  }
}
