import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { Subscription, forkJoin, map } from 'rxjs';

import { JE_ID } from '../../../../core/route-matchers';
import { ReferenceStore } from '../../../../core/state/reference.store';
import { EmptyState, ErrorPanel, SkeletonRows } from '../../../../shared/ui/list-states';
import { PageHeader } from '../../../../shared/ui/page-header';
import { StatusChip } from '../../../../shared/ui/status-chip';
import { sRecju } from '../../../../shared/util/mnozina';
import { FajlTestApi } from '../../data-access/fajl-test/fajl-test.api';
import { FajlZadatakInfo } from '../../data-access/fajl-test/fajl-test.models';
import { razlogGreske } from '../../data-access/fajl-test/fajl-test.pravila';
import { formatPoena } from '../../data-access/online.pravila';

/** Zadaci sa fajlom (`/testovi/fajl-zadaci?predmet=`, spec 8.1). */
@Component({
  selector: 'app-fajl-zadaci-lista',
  imports: [EmptyState, ErrorPanel, MatButton, MatIcon, PageHeader, RouterLink, SkeletonRows, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header naslov="Zadaci sa fajlom" podnaslov="Student preuzme fajl, uredi ga u Wordu i otpremi; program pregleda zahteve.">
      <a akcije matButton="filled" routerLink="/testovi/fajl-zadaci/novo" [queryParams]="{ predmet: predmetId() }" data-uvezi-zadatak>
        <mat-icon svgIcon="upload_file" aria-hidden="true" />Uvezi zadatak
      </a>
    </app-page-header>
    <label class="izbor">Predmet
      <select [value]="predmetId() ?? ''" (change)="promeniPredmet($any($event.target).value)" data-filter-predmet>
        <option value="" [selected]="predmetId() === null">Svi predmeti</option>
        @for (p of reference.predmeti(); track p.id) { <option [value]="p.id" [selected]="p.id === predmetId()">{{ p.naziv }}</option> }
      </select>
    </label>
    @if (greska() ?? greskaPredmeta(); as g) {
      <app-error-panel naslov="Zadaci nisu učitani." [poruka]="g" (ponovo)="ucitaj()" />
    } @else if (zadaci(); as lista) {
      @if (!lista.length) {
        <app-empty-state ikona="description" naslov="Nema zadataka" tekst="Uvezi definiciju (.json) i početni fajl (.docx)." />
      } @else {
        <ul class="lista">
          @for (z of lista; track z.id) {
            <li [attr.data-fajl-zadatak]="z.id">
              <a [routerLink]="['/testovi/fajl-zadaci', z.id]">{{ z.naziv }}</a>
              @if (z.arhiviran) { <app-status-chip tekst="Arhiviran" /> }
              <span class="opis">{{ nazivPredmeta(z.predmetId) }}{{ zahteva(z.brojZahteva) }} · {{ poeni(z.maxPoena) }} poena · {{ z.trajanjeMin }} min · {{ koristi(z.brojTestova) }}</span>
            </li>
          }
        </ul>
      }
    } @else {
      <app-skeleton-rows [redovi]="3" />
    }
  `,
  styles: `
    :host { display: block; }
    .izbor { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 12px; color: var(--ink-2); }
    select { min-height: 40px; max-width: 100%; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); font: inherit; }
    .lista { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
    li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; padding: 12px 16px; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); }
    a:not([akcije]) { color: var(--primary); font-weight: 600; }
    .opis { flex-basis: 100%; color: var(--ink-2); font-size: 14px; }
  `,
})
export class FajlZadaciLista implements OnInit {
  readonly predmet = input<string>();

  protected readonly reference = inject(ReferenceStore);
  private readonly api = inject(FajlTestApi);
  private readonly router = inject(Router);
  protected readonly predmetId = computed(() => {
    const p = this.predmet();
    return p !== undefined && JE_ID.test(p) ? Number(p) : null;
  });
  protected readonly zadaci = signal<FajlZadatakInfo[] | null>(null);
  protected readonly greska = signal<string | null>(null);
  protected readonly poeni = formatPoena;
  /** Bez spiska predmeta nema ni upita za sve predmete. */
  protected readonly greskaPredmeta = computed(() => (this.predmetId() === null && !this.reference.predmeti().length ? this.reference.greska() : null));
  private zahtev?: Subscription;

  constructor() {
    effect(() => {
      if (this.predmetId() === null && !this.reference.predmeti().length) return;
      untracked(() => this.ucitaj());
    });
    inject(DestroyRef).onDestroy(() => this.zahtev?.unsubscribe());
  }

  ngOnInit(): void {
    this.reference.ucitaj();
  }

  protected ucitaj(): void {
    if (this.greskaPredmeta()) {
      this.reference.ucitaj();
      return;
    }
    this.zahtev?.unsubscribe();
    this.zadaci.set(null);
    this.greska.set(null);
    // server traži predmet, pa „Svi predmeti“ znači jedan upit po predmetu
    const id = this.predmetId();
    const predmeti = id === null ? this.reference.predmeti().map(p => p.id) : [id];
    this.zahtev = forkJoin(predmeti.map(p => this.api.zadaci(p, { tiho: true }))).pipe(map(l => l.flat())).subscribe({
      next: l => this.zadaci.set([...l].sort((a, b) => Number(a.arhiviran) - Number(b.arhiviran))),
      error: (e: unknown) => this.greska.set(razlogGreske(e)),
    });
  }

  protected promeniPredmet(v: string): void {
    void this.router.navigate([], { queryParams: { predmet: v || null }, replaceUrl: true });
  }

  protected nazivPredmeta(id: number): string {
    const p = this.reference.predmeti().find(x => x.id === id);
    return p ? `${p.naziv} · ` : '';
  }

  protected zahteva(n: number): string { return sRecju(n, 'zahtev', 'zahteva', 'zahteva'); }
  protected koristi(n: number): string { return n ? `koristi se u ${sRecju(n, 'testu', 'testa', 'testova')}` : 'još nije korišćen'; }
}
