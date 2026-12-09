import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { forkJoin, map, of, Subscription, switchMap } from 'rxjs';

import { TestoviStudentaApi } from '../data-access/testovi-studenta.api';
import { RezultatTestaKratko, RezultatTestaStudenta } from '../data-access/testovi-studenta.models';
import { cekaJosRezultata, ostaliRezultatiDana, ukupnoDana, zbirSaProcentom } from '../data-access/testovi-studenta.pravila';

/**
 * Ostali testovi istog dana iz istog predmeta na ekranu posle predaje (npr. prvo teorija, pa zadaci na istom računaru): svaki u
 * maloj kartici (naziv, poeni, procenat), pa „Ukupno … · … %“ kad je više testova i svi rezultati su dostupni. Samo postojeći
 * API, jednom po testu: id predmeta iz rezultata (`predmetId`; stari backend: `GET predmeti` po nazivu), `GET predmeti/{id}/testovi` (samo dozvoljeni
 * rezultati, i za zatvorene smene) i `GET testovi` (otvorene smene: test tog dana bez rezultata znači da ukupnog nema).
 * Greške ćute: tada se vidi samo trenutni rezultat. Bez ostalih testova ne crta ništa.
 */
@Component({
  selector: 'app-rezultati-dana',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ostali().length) {
      <section class="dan" aria-label="Ostali testovi danas" data-rezultati-dana>
        @for (o of ostali(); track o.testId) {
          <p class="stavka" [attr.data-rezultat-dana]="o.testId">
            <span class="naziv">{{ o.tipTesta }}@if (o.privremeno) { <span class="oznaka">privremeno</span> }</span>
            <strong class="broj">{{ zbir(o.poeni, o.maxPoena) }}</strong>
          </p>
        }
        @if (ukupno(); as u) {
          <p class="stavka ukupno" data-ukupno-dana><span class="naziv">Ukupno</span><strong class="broj">{{ zbir(u.poeni, u.maxPoena) }}</strong></p>
        }
      </section>
    }
  `,
  styles: `
    .dan { display: flex; flex-direction: column; gap: 8px; }
    .stavka { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; margin: 0;
      padding: 10px 14px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); }
    .naziv { font-weight: 600; overflow-wrap: anywhere; }
    .oznaka { margin-left: 8px; padding: 2px 8px; border-radius: 999px; background: var(--warn-soft); font-size: 12px; }
    .broj { font-family: var(--font-mono); font-size: 20px; font-variant-numeric: tabular-nums; }
    .ukupno { border: 2px solid var(--primary); background: var(--primary-soft); color: var(--primary-soft-ink); }
  `,
})
export class RezultatiDana {
  /** trenutni rezultat (prikazan iznad, u `app-rezultat-testa`) */
  readonly rezultat = input.required<RezultatTestaStudenta>();
  /** posle ovog testa sledi još jedan (`PolaganjeStudenta.sledeci`): tada nema ukupnog */
  readonly josTestova = input(false);

  private readonly api = inject(TestoviStudentaApi);
  protected readonly ostali = signal<RezultatTestaKratko[]>([]);
  private readonly cekaJos = signal(true);
  protected readonly zbir = zbirSaProcentom;
  private zahtev?: Subscription;
  private ucitanZa: number | null = null;

  protected ukupno(): { poeni: number; maxPoena: number } | null {
    if (this.cekaJos() || this.josTestova()) return null;
    const r = this.rezultat();
    return ukupnoDana([r, ...this.ostali()]);
  }

  constructor() {
    effect(() => {
      const r = this.rezultat();
      if (r.testId === this.ucitanZa) return;
      this.ucitanZa = r.testId;
      untracked(() => this.ucitaj(r));
    });
    inject(DestroyRef).onDestroy(() => this.zahtev?.unsubscribe());
  }

  private ucitaj(r: RezultatTestaStudenta): void {
    this.zahtev?.unsubscribe();
    this.ostali.set([]);
    this.cekaJos.set(true);
    // id predmeta stiže uz rezultat (sesija RACUNAR ne vidi `GET predmeti`); stari backend ga ne šalje, pa po nazivu
    const idPredmeta = r.predmetId != null
      ? of(r.predmetId)
      : this.api.predmeti().pipe(map(predmeti => {
        const p = predmeti.filter(x => x.naziv === r.predmet);
        return p.length === 1 ? p[0].id : null;
      }));
    this.zahtev = forkJoin([idPredmeta, this.api.testovi()]).pipe(
      switchMap(([id, testovi]) =>
        forkJoin([id !== null ? this.api.testoviPredmeta(id) : of([] as RezultatTestaKratko[]), of(testovi ?? [])])),
    ).subscribe({
      next: ([rezultati, testovi]) => {
        const ostali = ostaliRezultatiDana(r.testId, r.datum, rezultati ?? []);
        this.ostali.set(ostali);
        this.cekaJos.set(cekaJosRezultata(r.testId, r.predmet, r.datum, testovi, ostali.map(o => o.testId)));
      },
      error: () => undefined,
    });
  }
}
