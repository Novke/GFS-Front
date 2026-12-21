import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { OznakaFajla } from '../../data-access/fajl-test/fajl-test.pravila';

/** Oznake rada sa fajlom (konzola, tabela pregleda, rad studenta): crvena je upozorenje, neutralna samo obaveštava. */
@Component({
  selector: 'app-oznake-fajla',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (o of oznake(); track o.tekst) {
    @if (o.neutralna) { <span class="znak neutralna" data-vlasnik>{{ o.tekst }}</span> } @else { <span class="znak" data-pecat>⚠ {{ o.tekst }}</span> }
  }`,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 2px 4px; font-size: 12.5px; }
    :host:empty { display: none; }
    .znak { padding: 1px 6px; border: 1px solid var(--danger); border-radius: 999px; color: var(--danger); font-weight: 700; }
    .neutralna { border-color: var(--muted); color: var(--ink-2); font-weight: 400; }
  `,
})
export class OznakeFajla {
  readonly oznake = input.required<readonly OznakaFajla[]>();
}
