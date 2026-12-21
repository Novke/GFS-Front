import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { ReferenceStore } from '../../../../core/state/reference.store';
import { FormErrorBanner } from '../../../../shared/forms/form-error-banner';
import { isoDatum } from '../../../../shared/util/termin';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { BezPecata, FajlZadatakInfo } from '../../data-access/fajl-test/fajl-test.models';
import { razlogGreske } from '../../data-access/fajl-test/fajl-test.pravila';
import { PodesavanjaTesta } from '../../data-access/online.models';
import { formatPoena } from '../../data-access/online.pravila';
import { IzborStudenata } from '../izbor-studenata';
import { PODRAZUMEVANA_PODESAVANJA, PodesavanjaTestaComponent } from '../podesavanja-testa';

/** Forma „Sa fajlom“ na `/testovi/novo?nacin=fajl` (spec 8.2): zadatak umesto šablona, ostalo kao online test. */
@Component({
  selector: 'app-novi-fajl-test',
  imports: [FormErrorBanner, IzborStudenata, MatButton, MatFormField, MatHint, MatInput, MatLabel, MatOption, MatProgressSpinner, MatSelect,
    PodesavanjaTestaComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="forma" data-fajl-forma>
      <app-form-error-banner [poruka]="greska()" />
      <div class="polja">
        <mat-form-field appearance="outline">
          <mat-label>Predmet</mat-label>
          <mat-select [value]="predmetId()" (selectionChange)="postaviPredmet($event.value)" data-o-predmet>
            @for (p of reference.predmeti(); track p.id) { <mat-option [value]="p.id" [attr.data-vrednost]="p.id">{{ p.naziv }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Zadatak</mat-label>
          <mat-select [value]="zadatakId()" (selectionChange)="postaviZadatak($event.value)" [disabled]="!zadaci().length" data-o-zadatak>
            @for (z of zadaci(); track z.id) {
              <mat-option [value]="z.id" [attr.data-vrednost]="z.id">{{ z.naziv }} ({{ poeni(z.maxPoena) }} p.)</mat-option>
            }
          </mat-select>
          @if (predmetId() === null) { <mat-hint>Prvo izaberi predmet.</mat-hint> }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Grupa</mat-label>
          <mat-select [value]="grupaId()" (selectionChange)="grupaId.set($event.value); dirnuto = true" data-o-grupa>
            @for (g of reference.grupe(); track g.id) { <mat-option [value]="g.id" [attr.data-vrednost]="g.id">{{ g.naziv }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Tip testa</mat-label>
          <mat-select [value]="tipId()" (selectionChange)="tipId.set($event.value); dirnuto = true" [disabled]="predmetId() === null" data-o-tip>
            @for (t of tipovi(); track t.id) { <mat-option [value]="t.id" [attr.data-vrednost]="t.id">{{ t.naziv }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Datum</mat-label>
          <input matInput type="date" [value]="datum()" (input)="datum.set($any($event.target).value); dirnuto = true" data-o-datum />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Trajanje (min)</mat-label>
          <input matInput type="number" inputmode="numeric" min="5" max="300" [value]="trajanje()"
                 (input)="trajanje.set(+$any($event.target).value); dirnuto = true" data-o-trajanje />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Prag prolaza (nije obavezno)</mat-label>
          <input matInput type="number" inputmode="numeric" min="0" [value]="prag()" (input)="prag.set($any($event.target).value); dirnuto = true"
                 data-o-prag />
          @if (zadatak(); as z) { <mat-hint>Od 0 do {{ poeni(z.maxPoena) }} poena.</mat-hint> }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Fajl bez pečata</mat-label>
          <mat-select [value]="bezPecata()" (selectionChange)="bezPecata.set($event.value); dirnuto = true" data-o-bez-pecata>
            <mat-option value="PRIMI_SA_OZNAKOM">primi sa oznakom</mat-option>
            <mat-option value="ODBIJ">odbij</mat-option>
          </mat-select>
          <mat-hint>Tuđ fajl se odbija uvek.</mat-hint>
        </mat-form-field>
      </div>
      @if (predmetId() !== null && ucitani() && !zadaci().length) {
        <p class="napomena">Nema zadataka sa fajlom za ovaj predmet.
          <a routerLink="/testovi/fajl-zadaci/novo" [queryParams]="{ predmet: predmetId() }">Uvezi zadatak</a>.</p>
      }
      <app-podesavanja-testa class="podesavanja" [vrednost]="podesavanja()" (promena)="promeniPodesavanja($event)" />
      <app-izbor-studenata [grupaId]="grupaId()" [predmetId]="predmetId()" (dirnuto)="dirnuto = true" (greska)="greska.set($event)" />
      <div class="dugmad">
        <a matButton routerLink="/testovi">Odustani</a>
        <button matButton="filled" type="button" [disabled]="salje()" (click)="napravi()" data-napravi>
          @if (salje()) { <mat-progress-spinner mode="indeterminate" diameter="18" aria-label="Pravljenje" /> }
          Napravi test
        </button>
      </div>
    </div>
  `,
  styles: `
    .forma { display: flex; flex-direction: column; gap: 4px; }
    .polja { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 4px 12px; }
    mat-form-field { width: 100%; }
    .podesavanja { margin: 12px 0; }
    .napomena { margin: 0; color: var(--ink-2); }
    .napomena a { color: var(--primary); }
    .dugmad { display: flex; justify-content: flex-end; gap: 8px; padding-bottom: 12px; }
    .dugmad mat-progress-spinner { display: inline-block; margin-right: 8px; }
  `,
})
export class NoviFajlTest {
  readonly pocetniPredmet = input<number | null>(null);
  readonly pocetnaGrupa = input<number | null>(null);
  /** `?zadatak=` (sa strane zadatka). */
  readonly pocetniZadatak = input<number | null>(null);

  protected readonly reference = inject(ReferenceStore);
  private readonly api = inject(FajlTestApi);
  private readonly router = inject(Router);
  private readonly izbor = viewChild.required(IzborStudenata);

  protected readonly predmetId = signal<number | null>(null);
  protected readonly grupaId = signal<number | null>(null);
  protected readonly tipId = signal<number | null>(null);
  protected readonly zadatakId = signal<number | null>(null);
  protected readonly datum = signal(isoDatum(new Date()));
  protected readonly trajanje = signal(45);
  protected readonly prag = signal('');
  protected readonly bezPecata = signal<BezPecata>('PRIMI_SA_OZNAKOM');
  protected readonly podesavanja = signal<PodesavanjaTesta>(PODRAZUMEVANA_PODESAVANJA);
  protected readonly zadaci = signal<FajlZadatakInfo[]>([]);
  protected readonly ucitani = signal(false);
  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);
  protected readonly poeni = formatPoena;
  /** Čuvar napuštanja. */
  dirnuto = false;
  protected readonly zadatak = computed(() => this.zadaci().find(z => z.id === this.zadatakId()) ?? null);
  protected readonly tipovi = computed(() => {
    const p = this.predmetId();
    return p === null ? [] : this.reference.tipoviTesta(p)();
  });
  private zahtev?: Subscription;

  constructor() {
    effect(() => {
      const p = this.pocetniPredmet();
      const g = this.pocetnaGrupa();
      untracked(() => {
        if (p !== null && this.predmetId() === null) this.predmetId.set(p);
        if (g !== null && this.grupaId() === null) this.grupaId.set(g);
      });
    });
    effect(onCleanup => {
      const p = this.predmetId();
      untracked(() => this.ucitajZadatke(p));
      onCleanup(() => this.zahtev?.unsubscribe());
    });
  }

  private ucitajZadatke(p: number | null): void {
    this.zadaci.set([]);
    this.ucitani.set(false);
    if (p === null) return;
    this.zahtev = this.api.zadaci(p, { tiho: true }).subscribe({
      next: l => {
        const zivi = l.filter(z => !z.arhiviran);
        this.zadaci.set(zivi);
        this.ucitani.set(true);
        const prvi = zivi.find(z => z.id === this.pocetniZadatak()) ?? (zivi.length === 1 ? zivi[0] : null);
        if (prvi) this.uzmi(prvi);
      },
      error: (e: unknown) => this.greska.set(razlogGreske(e)),
    });
  }

  private uzmi(z: FajlZadatakInfo): void {
    this.zadatakId.set(z.id);
    this.trajanje.set(z.trajanjeMin);
  }

  protected postaviPredmet(id: number): void {
    this.predmetId.set(id);
    this.tipId.set(null);
    this.zadatakId.set(null);
    this.dirnuto = true;
  }

  protected postaviZadatak(id: number): void {
    const z = this.zadaci().find(x => x.id === id);
    if (z) this.uzmi(z);
    this.dirnuto = true;
  }

  protected promeniPodesavanja(p: Partial<PodesavanjaTesta>): void {
    this.podesavanja.set({ ...this.podesavanja(), ...p });
    this.dirnuto = true;
  }

  protected napravi(): void {
    const [predmetId, zadatak, grupaId, tipTestaId] = [this.predmetId(), this.zadatak(), this.grupaId(), this.tipId()];
    const studentIds = [...this.izbor().izabrani()];
    const pragProlaza = this.prag() === '' ? null : Number(this.prag());
    const greska = predmetId === null ? 'Izaberi predmet.'
      : !zadatak ? 'Izaberi zadatak.'
      : grupaId === null ? 'Izaberi grupu.'
      : tipTestaId === null ? 'Izaberi tip testa.'
      : !/^\d{4}-\d{2}-\d{2}$/u.test(this.datum()) ? 'Unesi datum.'
      : !(this.trajanje() >= 5 && this.trajanje() <= 300) ? 'Trajanje je od 5 do 300 minuta.'
      : pragProlaza !== null && !(Number.isInteger(pragProlaza) && pragProlaza >= 0 && pragProlaza <= zadatak.maxPoena)
        ? `Prag je ceo broj od 0 do ${formatPoena(zadatak.maxPoena)}.`
      : !studentIds.length ? 'Izaberi bar jednog studenta.'
      : null;
    this.greska.set(greska);
    if (greska) return;
    this.salje.set(true);
    this.api.napravi({
      fajlZadatakId: zadatak!.id, predmetId: predmetId!, grupaId: grupaId!, tipTestaId: tipTestaId!, datum: this.datum(),
      trajanjeMin: this.trajanje(), studentIds, pragProlaza, bezPecata: this.bezPecata(), ...this.podesavanja(),
    }, { tiho: true }).subscribe({
      next: t => {
        this.dirnuto = false;
        void this.router.navigate(['/testovi', t.testId]);
      },
      error: (e: unknown) => {
        this.salje.set(false);
        this.greska.set(razlogGreske(e));
      },
    });
  }
}
