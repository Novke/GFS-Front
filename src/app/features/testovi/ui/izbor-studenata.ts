import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { Subscription } from 'rxjs';

import { PORUKA_SISTEM, toApiError } from '../../../core/api/api-error';
import { StudentPicker } from '../../../shared/ui/student-picker';
import { OnlineTestoviApi } from '../data-access/online-testovi.api';
import { StudentKratko } from '../data-access/online.models';

/** Studenti novog online testa: grupa čekirana, stariji nečekirani, „Dodaj studenta“ zajedničkim biračem (spec 8.1). */
@Component({
  selector: 'app-izbor-studenata',
  imports: [MatButton, MatCheckbox, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="studenti" data-o-studenti>
      <header class="glava">
        <strong>Studenti ({{ izabrani().size }})</strong>
        <button matButton="outlined" type="button" [disabled]="grupaId() === null" (click)="dodaj()" data-o-dodaj-studenta>
          <mat-icon svgIcon="person_add" aria-hidden="true" />Dodaj studenta
        </button>
      </header>
      @if (grupaId() === null) {
        <p class="napomena">Izaberi grupu i predmet.</p>
      }
      <ul class="lista">
        @for (s of studenti(); track s.id) {
          <li>
            <mat-checkbox [checked]="izabrani().has(s.id)" (change)="prebaci(s.id)" [attr.data-o-student]="s.id">
              {{ s.prezime }} {{ s.ime }} <span class="tiho">{{ s.indeks }}/{{ s.godina }}@if (s.stariji) { · stariji }</span>
            </mat-checkbox>
          </li>
        }
      </ul>
    </section>
  `,
  styles: `
    .studenti { margin: 8px 0; }
    .napomena { margin: 0; color: var(--ink-2); }
    .glava { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .lista { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 0 12px; margin: 6px 0 0; padding: 0; list-style: none; }
    .tiho { color: var(--ink-2); }
  `,
})
export class IzborStudenata {
  readonly grupaId = input<number | null>(null);
  readonly predmetId = input<number | null>(null);
  readonly dirnuto = output<void>();
  readonly greska = output<string>();

  private readonly api = inject(OnlineTestoviApi);
  private readonly dialog = inject(MatDialog);
  protected readonly studenti = signal<StudentKratko[]>([]);
  /** Id-jevi čekiranih; roditelj ih čita pri slanju. */
  readonly izabrani = signal<ReadonlySet<number>>(new Set());
  private zahtev?: Subscription;

  constructor() {
    effect(onCleanup => {
      const g = this.grupaId();
      const p = this.predmetId();
      untracked(() => this.ucitaj(g, p));
      onCleanup(() => this.zahtev?.unsubscribe());
    });
  }

  private ucitaj(g: number | null, p: number | null): void {
    if (g === null || p === null) {
      this.studenti.set([]);
      this.izabrani.set(new Set());
      return;
    }
    this.zahtev = this.api.kandidatiStudenti(g, p, { tiho: true }).subscribe({
      next: k => {
        this.studenti.set([...k.grupa, ...k.stariji]);
        this.izabrani.set(new Set(k.grupa.map(s => s.id)));
      },
      error: (e: unknown) => this.greska.emit(e instanceof HttpErrorResponse ? toApiError(e).reason : PORUKA_SISTEM),
    });
  }

  protected prebaci(id: number): void {
    const s = new Set(this.izabrani());
    if (!s.delete(id)) s.add(id);
    this.izabrani.set(s);
    this.dirnuto.emit();
  }

  protected dodaj(): void {
    const g = this.grupaId();
    if (g === null) return;
    StudentPicker.otvori(this.dialog, { grupaId: g, iskljuci: this.studenti().map(s => s.id), naslov: 'Dodaj studenta', pocetniRezim: 'stariji' })
      .subscribe(lista => {
        const novi: StudentKratko[] = lista.map(s => ({
          id: s.id, ime: s.ime, prezime: s.prezime, indeks: s.indeks, godina: s.godina ?? 0, stariji: true,
        }));
        this.studenti.update(l => [...l, ...novi.filter(n => !l.some(x => x.id === n.id))]);
        this.izabrani.update(s => new Set([...s, ...novi.map(n => n.id)]));
      });
  }
}
