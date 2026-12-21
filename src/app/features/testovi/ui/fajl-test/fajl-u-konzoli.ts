import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { FajlStudentaKonzole } from '../../data-access/fajl-test/fajl-test.models';
import { oznakePecata, tokFajla } from '../../data-access/fajl-test/fajl-test.pravila';

/** Preuzimanje, otpremanje i pečat jednog studenta (red konzole, kartica u učionici, Učionica uživo). */
@Component({
  selector: 'app-fajl-u-konzoli',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span data-tok-fajla>{{ tok() }}</span>
    @for (o of oznake(); track o) { <span class="znak" data-pecat>⚠ {{ o }}</span> }
    @if (fajl().bezPecataDozvoljeno) { <span class="dozvola" data-bez-pecata-dozvoljeno>dozvoljen bez pečata</span> }
  `,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font-size: 12.5px; }
    .znak { padding: 1px 6px; border: 1px solid var(--danger); border-radius: 999px; color: var(--danger); font-weight: 700; }
    .dozvola { color: var(--ink-2); }
  `,
})
export class FajlUKonzoli {
  readonly fajl = input.required<FajlStudentaKonzole>();
  protected readonly tok = computed(() => tokFajla(this.fajl()));
  protected readonly oznake = computed(() => oznakePecata(this.fajl()));
}
