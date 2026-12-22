import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA, MatDialog, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogRef, MatDialogTitle,
} from '@angular/material/dialog';
import { Observable } from 'rxjs';

import { KandidatIspita } from '../data-access/ispiti.models';

/**
 * „Dodaj studenta” na spisak ispita: kandidati sa servera (`GET ispiti/{id}/kandidati`: ko sme na ispit, a nije na spisku; i stariji
 * generacije), pretraga po imenu ili indeksu, izbor jednog. Vraća studenta ili `undefined`.
 */
@Component({
  selector: 'app-dodaj-studenta-dialog',
  imports: [MatButton, MatDialogActions, MatDialogClose, MatDialogContent, MatDialogTitle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>Dodaj studenta na spisak</h2>
    <mat-dialog-content>
      @if (kandidati.length === 0) {
        <p>Nema drugih studenata koji smeju na ovaj ispit.</p>
      } @else {
        <label class="pretraga">Traži (ime ili indeks)
          <input type="search" [value]="upit()" (input)="upit.set(tekst($event))" autocomplete="off" data-trazi-kandidata />
        </label>
        <ul class="lista" role="listbox" aria-label="Kandidati">
          @for (k of prikazani(); track k.studentId) {
            <li role="option" [attr.aria-selected]="izabran()?.studentId === k.studentId">
              <button type="button" [class.izabran]="izabran()?.studentId === k.studentId" (click)="izabran.set(k)"
                      [attr.data-kandidat]="k.studentId">
                {{ k.prezime }} {{ k.ime }} <span class="indeks">{{ k.indeks }}@if (k.godina) {/{{ k.godina }}}</span>
              </button>
            </li>
          } @empty {
            <li class="tiho">Nema poklapanja.</li>
          }
        </ul>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton type="button" [mat-dialog-close]="undefined">Odustani</button>
      <button matButton="filled" type="button" [disabled]="!izabran()" (click)="potvrdi()" data-dodaj-potvrdi>Dodaj</button>
    </mat-dialog-actions>
  `,
  styles: `
    .pretraga { display: flex; flex-direction: column; gap: 4px; margin: 0 0 8px; font-size: 13px; color: var(--ink-2); }
    .pretraga input { min-height: 40px; padding: 0 10px; border: 1px solid var(--line); border-radius: var(--radius-sm);
      background: var(--surface); color: var(--ink); font: inherit; }
    .lista { max-height: 50vh; overflow: auto; margin: 0; padding: 0; list-style: none; }
    .lista button { width: 100%; min-height: 40px; padding: 6px 10px; border: 2px solid transparent; border-radius: var(--radius-sm);
      background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .lista button:hover { background: var(--surface-2); }
    .lista button.izabran { border-color: var(--primary); }
    .lista button:focus-visible { outline: 3px solid var(--focus); outline-offset: -3px; }
    .indeks { color: var(--ink-2); font-family: var(--font-mono); }
    .tiho { color: var(--ink-2); padding: 6px 10px; }
  `,
})
export class DodajStudentaDialog {
  protected readonly kandidati = inject<KandidatIspita[]>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<DodajStudentaDialog, KandidatIspita>);
  protected readonly upit = signal('');
  protected readonly izabran = signal<KandidatIspita | null>(null);
  protected readonly prikazani = computed(() => {
    const q = this.upit().trim().toLocaleLowerCase('sr');
    return q
      ? this.kandidati.filter(k => `${k.ime} ${k.prezime} ${k.prezime} ${k.ime} ${k.indeks}`.toLocaleLowerCase('sr').includes(q))
      : this.kandidati;
  });

  static otvori(dialog: MatDialog, kandidati: KandidatIspita[]): Observable<KandidatIspita | undefined> {
    return dialog.open<DodajStudentaDialog, KandidatIspita[], KandidatIspita>(DodajStudentaDialog, {
      data: kandidati, width: '30rem', maxWidth: '96vw', autoFocus: 'first-tabbable',
    }).afterClosed();
  }

  protected tekst(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected potvrdi(): void {
    const k = this.izabran();
    if (k) this.ref.close(k);
  }
}
