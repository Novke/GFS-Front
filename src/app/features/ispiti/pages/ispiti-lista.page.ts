import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { ReferenceStore } from '../../../core/state/reference.store';
import { EmptyState, ErrorPanel, SkeletonRows } from '../../../shared/ui/list-states';
import { PageHeader } from '../../../shared/ui/page-header';
import { StatusChip } from '../../../shared/ui/status-chip';
import { opcijeSkolskihGodina, tekucaSkolskaGodina } from '../../../shared/util/skolska-godina';
import { IspitiApi } from '../data-access/ispiti.api';
import { IspitInfo } from '../data-access/ispiti.models';
import { NAZIV_STANJA_ISPITA, opisDatuma, TON_STANJA_ISPITA } from '../data-access/ispiti.pravila';

const broj = (v: string | null | undefined): number | null => (v && /^\d+$/u.test(v) ? Number(v) : null);

/**
 * Ispiti (`/ispiti`, spec zakazivanja ispita 7): predmet, grupa, naziv, datum, smene i stanje (nacrt, najavljen, raspored
 * objavljen, testovi pripremljeni, održan, otkazan); filter po predmetu (`?predmet=`) i školskoj godini (`?godina=`, podrazumevano
 * tekuća). URL je izvor istine za filtere. „Zakaži ispit” vodi na `/ispiti/novi`.
 */
@Component({
  selector: 'app-ispiti-lista-page',
  imports: [EmptyState, ErrorPanel, MatButton, MatIcon, PageHeader, RouterLink, SkeletonRows, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header naslov="Ispiti" podnaslov="Kolokvijumi i ispiti: najava, prijava studenata, smene i testovi za dan ispita.">
      <a akcije matButton="filled" routerLink="/ispiti/novi" data-zakazi><mat-icon svgIcon="add" aria-hidden="true" />Zakaži ispit</a>
    </app-page-header>

    <div class="filteri" role="group" aria-label="Filteri">
      <label>Predmet
        <select [value]="predmetFilter() ?? ''" (change)="filtriraj('predmet', $event)" data-filter-predmet>
          <option value="">Svi predmeti</option>
          @for (p of reference.predmeti(); track p.id) { <option [value]="p.id" [selected]="p.id === predmetFilter()">{{ p.naziv }}</option> }
        </select>
      </label>
      <label>Školska godina
        <select (change)="filtriraj('godina', $event)" data-filter-godina>
          @for (g of godine; track g.vrednost) { <option [value]="g.vrednost" [selected]="g.vrednost === godinaFilter()">{{ g.labela }}</option> }
        </select>
      </label>
    </div>

    @if (status() === 'ucitavanje') {
      <app-skeleton-rows redovi="3" />
    } @else if (status() === 'greska') {
      <app-error-panel [poruka]="greska()" (ponovo)="ucitaj()" />
    } @else if (lista().length === 0) {
      <app-empty-state naslov="Nema ispita" ikona="school" tekst="Zakaži ispit: studenti ga vide na nalogu čim ga najaviš.">
        <a matButton="outlined" routerLink="/ispiti/novi">Zakaži ispit</a>
      </app-empty-state>
    } @else {
      <div class="tabela-okvir">
        <table class="tabela">
          <caption class="sr-only">Ispiti</caption>
          <thead>
            <tr><th scope="col">Ispit</th><th scope="col">Predmet · grupa</th><th scope="col">Datum</th><th scope="col">Smene</th>
              <th scope="col">Studenti</th><th scope="col">Stanje</th></tr>
          </thead>
          <tbody>
            @for (i of lista(); track i.id) {
              <tr [attr.data-ispit]="i.id">
                <td><a [routerLink]="['/ispiti', i.id]">{{ i.naziv }}</a></td>
                <td>{{ i.predmet.naziv }} · {{ i.grupa.naziv }}</td>
                <td>{{ datum(i) }}</td>
                <td class="mono">{{ i.smene.join(', ') || '—' }}</td>
                <td class="mono">{{ i.brojStudenata }}</td>
                <td><app-status-chip [tekst]="nazivStanja[i.stanje]" [ton]="tonStanja[i.stanje]" /></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .filteri { display: flex; flex-wrap: wrap; gap: 12px 20px; margin: 0 0 16px; }
    .filteri label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--ink-2); }
    .filteri select { min-height: 40px; min-width: 200px; padding: 0 8px; border: 1px solid var(--line); border-radius: var(--radius-sm);
      background: var(--surface); color: var(--ink); font: inherit; }
    .tabela-okvir { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
    .tabela { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tabela th { padding: 8px 12px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 12px; text-align: left; }
    .tabela td { padding: 10px 12px; border-bottom: 1px solid var(--line); }
    .tabela a { color: var(--primary); font-weight: 600; }
    .mono { font-family: var(--font-mono); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
})
export class IspitiListaPage {
  protected readonly reference = inject(ReferenceStore);
  private readonly api = inject(IspitiApi);
  private readonly router = inject(Router);

  readonly predmet = input<string>();
  readonly godina = input<string>();

  protected readonly godine = opcijeSkolskihGodina();
  protected readonly nazivStanja = NAZIV_STANJA_ISPITA;
  protected readonly tonStanja = TON_STANJA_ISPITA;
  protected readonly predmetFilter = computed(() => broj(this.predmet()));
  protected readonly godinaFilter = computed(() => broj(this.godina()) ?? tekucaSkolskaGodina());
  protected readonly status = signal<'ucitavanje' | 'greska' | 'ok'>('ucitavanje');
  protected readonly greska = signal<string | null>(null);
  protected readonly lista = signal<IspitInfo[]>([]);
  private veza?: Subscription;

  constructor() {
    this.reference.ucitaj();
    inject(DestroyRef).onDestroy(() => this.veza?.unsubscribe());
    effect(() => {
      this.predmetFilter();
      this.godinaFilter();
      untracked(() => this.ucitaj());
    });
  }

  protected ucitaj(): void {
    this.veza?.unsubscribe();
    this.status.set('ucitavanje');
    this.veza = this.api.lista(this.predmetFilter(), this.godinaFilter(), { tiho: true }).subscribe({
      next: l => {
        this.lista.set(l ?? []);
        this.status.set('ok');
      },
      error: (e: unknown) => {
        this.greska.set(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM);
        this.status.set('greska');
      },
    });
  }

  protected datum(i: IspitInfo): string {
    return opisDatuma(i.datum);
  }

  protected filtriraj(kljuc: 'predmet' | 'godina', e: Event): void {
    const v = (e.target as HTMLSelectElement).value;
    void this.router.navigate([], { queryParams: { [kljuc]: v || null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
