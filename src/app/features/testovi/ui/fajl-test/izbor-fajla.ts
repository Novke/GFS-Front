import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';

/** Dugme za jedan fajl sa imenom izabranog; polje je skriveno, a natpis dugmeta je njegovo ime. */
@Component({
  selector: 'app-izbor-fajla',
  imports: [MatButton, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button matButton="outlined" type="button" [disabled]="iskljucen()" (click)="polje.click()">
      <mat-icon svgIcon="upload_file" aria-hidden="true" />{{ natpis() }}
    </button>
    <input #polje type="file" hidden [accept]="prihvata()" [attr.data-polje-fajla]="oznaka()" (change)="uzmi(polje)" />
    @if (izabran(); as f) { <span class="ime">{{ f.name }}</span> }
  `,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .ime { color: var(--ink-2); overflow-wrap: anywhere; }
  `,
})
export class IzborFajla {
  readonly natpis = input.required<string>();
  readonly prihvata = input('.docx');
  readonly oznaka = input<string | null>(null);
  readonly iskljucen = input(false);
  readonly izabran = input<File | null>(null);
  readonly fajl = output<File>();

  protected uzmi(polje: HTMLInputElement): void {
    const f = polje.files?.[0];
    polje.value = '';
    if (f) this.fajl.emit(f);
  }
}
