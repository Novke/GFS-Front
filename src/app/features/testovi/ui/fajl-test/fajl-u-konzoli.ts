import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { FajlStudentaKonzole } from '../../data-access/fajl-test/fajl-test.models';
import { oznakeFajla, tokFajla } from '../../data-access/fajl-test/fajl-test.pravila';
import { OznakeFajla } from './oznake-fajla';

/** Preuzimanje, otpremanje i pečat jednog studenta (red konzole, kartica u učionici, Učionica uživo). */
@Component({
  selector: 'app-fajl-u-konzoli',
  imports: [OznakeFajla],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span data-tok-fajla>{{ tok() }}</span>
    <app-oznake-fajla [oznake]="oznake()" />
    @if (fajl().bezPecataDozvoljeno) { <span class="dozvola" data-bez-pecata-dozvoljeno>dozvoljen bez pečata</span> }
  `,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font-size: 12.5px; }
    .dozvola { color: var(--ink-2); }
  `,
})
export class FajlUKonzoli {
  readonly fajl = input.required<FajlStudentaKonzole>();
  protected readonly tok = computed(() => tokFajla(this.fajl()));
  protected readonly oznake = computed(() => oznakeFajla(this.fajl()));
}
