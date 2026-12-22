import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';

import { JE_ID } from '../../../../core/route-matchers';
import { ReferenceStore } from '../../../../core/state/reference.store';
import { FormErrorBanner } from '../../../../shared/forms/form-error-banner';
import { PageHeader } from '../../../../shared/ui/page-header';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { UvozFajlZadatka } from '../../data-access/fajl-test/fajl-test.models';
import { razlogGreske } from '../../data-access/fajl-test/fajl-test.pravila';
import { IzborFajla } from '../../ui/fajl-test/izbor-fajla';
import { UvozIzvestaj } from '../../ui/fajl-test/uvoz-izvestaj';

/** Uvoz zadatka: definicija, početni fajl i (po želji) rešenje; posle uvoza izveštaj za oba fajla (spec 8.1). */
@Component({
  selector: 'app-fajl-zadatak-uvoz',
  imports: [FormErrorBanner, IzborFajla, MatButton, PageHeader, RouterLink, UvozIzvestaj],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [naslov]="uvoz()?.zadatak?.naziv ?? 'Uvoz zadatka'" [podnaslov]="uvoz() ? 'Zadatak je uvezen. Proveri šta definicija meri.' : null">
      @if (uvoz(); as u) {
        <div akcije>
          <a matButton="outlined" [routerLink]="['/testovi/fajl-zadaci', u.zadatak.id]" data-otvori-zadatak>Otvori zadatak</a>
          <a matButton="filled" routerLink="/testovi/novo"
             [queryParams]="{ nacin: 'fajl', predmet: u.zadatak.predmetId, zadatak: u.zadatak.id }">Napravi test</a>
        </div>
      }
    </app-page-header>
    @if (uvoz(); as u) {
      <app-uvoz-izvestaj [uvoz]="u" />
    } @else {
      <div class="forma">
        <app-form-error-banner [poruka]="greska()" />
        <label>Predmet
          <select [value]="predmetId() ?? ''" (change)="predmetId.set(+$any($event.target).value || null)" data-uvoz-predmet>
            <option value="" [selected]="predmetId() === null">Izaberi predmet</option>
            @for (p of reference.predmeti(); track p.id) { <option [value]="p.id" [selected]="p.id === predmetId()">{{ p.naziv }}</option> }
          </select>
        </label>
        <app-izbor-fajla natpis="Definicija (.json)" prihvata=".json,application/json" oznaka="definicija" [izabran]="definicija()" (fajl)="definicija.set($event)" />
        <app-izbor-fajla natpis="Početni fajl (.docx)" oznaka="pocetni" [izabran]="pocetni()" (fajl)="pocetni.set($event)" />
        <app-izbor-fajla natpis="Rešenje (.docx), nije obavezno" oznaka="resenje" [izabran]="resenje()" (fajl)="resenje.set($event)" />
        <div><button matButton="filled" type="button" [disabled]="salje()" (click)="posalji()" data-uvezi>{{ salje() ? 'Uvozim…' : 'Uvezi' }}</button></div>
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    [akcije] { display: flex; flex-wrap: wrap; gap: 8px; }
    .forma { display: flex; flex-direction: column; align-items: flex-start; gap: 14px; }
    label { display: flex; flex-direction: column; gap: 4px; color: var(--ink-2); }
    select { min-height: 44px; min-width: 260px; max-width: 100%; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); font: inherit; }
  `,
})
export class FajlZadatakUvoz implements OnInit {
  readonly predmet = input<string>();
  protected readonly reference = inject(ReferenceStore);
  private readonly api = inject(FajlTestApi);
  private readonly izUrla = computed(() => {
    const p = this.predmet();
    return p !== undefined && JE_ID.test(p) ? Number(p) : null;
  });
  protected readonly predmetId = linkedSignal<number | null>(() => this.izUrla());
  protected readonly definicija = signal<File | null>(null);
  protected readonly pocetni = signal<File | null>(null);
  protected readonly resenje = signal<File | null>(null);
  protected readonly salje = signal(false);
  protected readonly greska = signal<string | null>(null);
  protected readonly uvoz = signal<UvozFajlZadatka | null>(null);

  ngOnInit(): void {
    this.reference.ucitaj();
  }

  protected posalji(): void {
    const [predmet, definicija, pocetni] = [this.predmetId(), this.definicija(), this.pocetni()];
    this.greska.set(!predmet ? 'Izaberi predmet.' : !definicija ? 'Izaberi definiciju.' : !pocetni ? 'Izaberi početni fajl.' : null);
    if (!predmet || !definicija || !pocetni) return;
    this.salje.set(true);
    this.api.uvezi(predmet, definicija, pocetni, this.resenje(), { tiho: true }).subscribe({
      next: u => { this.salje.set(false); this.uvoz.set(u); },
      error: (e: unknown) => { this.salje.set(false); this.greska.set(razlogGreske(e)); },
    });
  }
}
