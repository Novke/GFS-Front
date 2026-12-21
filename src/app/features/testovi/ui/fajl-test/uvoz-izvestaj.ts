import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { poeniTekst } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { ZahteviIzvestaj } from '../../../../shared/ui/fajl-test/zahtevi-izvestaj';
import { UvozFajlZadatka } from '../../data-access/fajl-test/fajl-test.models';

/** Posle uvoza: koliko dobija početni fajl, a koliko rešenje (spec 8.1), pa se vidi da li definicija meri ono što treba. */
@Component({
  selector: 'app-uvoz-izvestaj',
  imports: [ZahteviIzvestaj],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let u = uvoz();
    <section data-proba-pocetnog>
      <h2>Početni fajl: {{ poeni(u.probaPocetnog.poeni) }} / {{ poeni(u.probaPocetnog.maxPoena) }}</h2>
      <p>Ovoliko dobija student koji ništa ne uradi.</p>
      <app-zahtevi-izvestaj [zahtevi]="u.probaPocetnog.zahtevi" [kljuc]="u" />
    </section>
    @if (u.probaResenja; as r) {
      <section data-proba-resenja>
        <h2>Rešenje: {{ poeni(r.poeni) }} / {{ poeni(r.maxPoena) }}</h2>
        <p>Rešenje treba da ima sve poene; gde nema, definicija ili rešenje nisu tačni.</p>
        <app-zahtevi-izvestaj [zahtevi]="r.zahtevi" [kljuc]="u" />
      </section>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); gap: 20px; align-items: start; }
    h2 { margin: 0; font-size: 18px; }
    p { margin: 4px 0 10px; color: var(--ink-2); }
  `,
})
export class UvozIzvestaj {
  readonly uvoz = input.required<UvozFajlZadatka>();
  protected readonly poeni = poeniTekst;
}
