import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

/**
 * Pločica prezentacije u kartici Materijali (nalog studenta, spec materijala 2026-12-07, odeljak 7): broj vežbe ako postoji,
 * inače znak prezentacije; priprema za ispit ima tamnu pločicu sa kapom. Nastavnička `app-plocica-prezentacije` nije na
 * javnoj allow-listi (uvozi `core/api/redosled-prezentacija`), a student ionako ne dobija vrstu prezentacije. Ukras: naziv
 * pored nje nosi informaciju, pa je skrivena od čitača.
 */
@Component({
  selector: 'app-plocica-materijala',
  imports: [MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[class.ispit]': 'ispit()' },
  template: `
    @if (ispit()) {
      <mat-icon svgIcon="school" />
    } @else if (vezba() !== null) {
      <span class="broj" data-broj-vezbe>{{ vezba() }}</span>
    } @else {
      <mat-icon svgIcon="co_present" />
    }
  `,
  styles: `
    :host { flex: none; display: inline-grid; place-items: center; width: 40px; height: 40px; border: 1.5px solid var(--line);
      border-radius: var(--radius); background: var(--surface); color: var(--ink-2); line-height: 1; }
    :host(.ispit) { border-color: transparent; background: var(--side-bg); color: var(--accent); }
    .broj { font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
    mat-icon { width: 22px; height: 22px; font-size: 22px; }
  `,
})
export class PlocicaMaterijala {
  readonly vezba = input<number | null>(null);
  readonly ispit = input(false);
}
