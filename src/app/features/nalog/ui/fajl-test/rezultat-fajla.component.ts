import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { poeniTekst } from '../../../../shared/ui/fajl-test/fajl-nalaz';
import { FajlRada, RadStudenta } from '../../../../shared/ui/fajl-test/rad-studenta';
import { ZahteviIzvestaj } from '../../../../shared/ui/fajl-test/zahtevi-izvestaj';
import { DatumPipe } from '../../../../shared/util/datum.pipe';
import { FajlTestStudentaApi } from '../../data-access/fajl-test/fajl-test.api';
import { ZahtevRezultata } from '../../data-access/fajl-test/fajl-test.models';
import { RezultatTestaStudenta } from '../../data-access/testovi-studenta.models';
import { Zalba } from './zalba.component';

/**
 * Rezultat testa sa fajlom (spec 7.3): levo predat rad, desno zahtevi sa nalazom i žalbom; na užem mestu zahtevi prvo, rad ispod i
 * sklopiv. Deli ga ekran posle predaje i strana rezultata u nalogu (raspored prati širinu svog mesta, ne prozora).
 */
@Component({
  selector: 'app-rezultat-fajla',
  imports: [DatumPipe, RadStudenta, ZahteviIzvestaj, Zalba],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = rezultat();
    <div class="mesto" data-rezultat-fajla>
      <div class="raspored">
        <section class="desno" aria-label="Rezultat">
          <div class="zbir" data-rezultat>
            <p class="tiho">{{ r.tipTesta }} · {{ r.datum | datum }}</p>
            @if (r.poeni !== null) {
              <p><span class="tiho">Zbir </span><strong class="broj" data-ukupno>{{ poeni(r.poeni) }} / {{ poeni(r.maxPoena) }}</strong>
                @if (r.privremeno) { <span class="oznaka" data-privremeno>privremeno</span> }</p>
              @if (r.privremeno) { <p class="tiho">Konačan rezultat stiže kad nastavnik završi pregled.</p> }
            } @else {
              <p data-bez-zbira>Zbir ćeš videti kad ga nastavnik objavi.</p>
            }
            @if (r.polozio !== null) { <p data-polozio><strong>{{ r.polozio ? 'položeno' : 'nije položeno' }}</strong></p> }
          </div>
          <ng-content />
          @if (zahtevi().length) {
            <app-zahtevi-izvestaj [zahtevi]="zahtevi()" [dodatak]="dodatak" [oznake]="oznake()" [kljuc]="r.testId" />
          }
        </section>
        <section class="levo" aria-label="Tvoj rad">
          <button type="button" class="sklopi" [attr.aria-expanded]="radOtvoren()" (click)="radOtvoren.set(!radOtvoren())" data-tvoj-rad>
            Tvoj rad <span aria-hidden="true">{{ radOtvoren() ? '▴' : '▾' }}</span>
          </button>
          <div class="rad" [class.sklopljen]="!radOtvoren()">
            <app-rad-studenta [fajlovi]="fajlovi()" [ucitaj]="ucitaj()"><h2>Tvoj rad</h2></app-rad-studenta>
          </div>
        </section>
      </div>
    </div>
    <ng-template #dodatak let-z><app-zalba [testId]="r.testId" [zahtev]="kaoStudent(z)" (poslata)="novo.emit($event)" /></ng-template>
  `,
  styles: `
    :host { display: block; }
    .mesto { container-type: inline-size; }
    .raspored { display: flex; flex-direction: column; gap: 16px; }
    .desno, .levo { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    p, h2 { margin: 0; }
    h2 { font-size: 18px; }
    .zbir { display: flex; flex-direction: column; gap: 4px; padding: 12px 16px; border: 2px solid var(--primary); border-radius: var(--radius);
      background: var(--surface); }
    .broj { font-family: var(--font-mono); font-size: 28px; font-variant-numeric: tabular-nums; }
    .oznaka { margin-left: 8px; padding: 2px 8px; border: 1px solid var(--warn); border-radius: 999px; font-size: 13px; font-weight: 600; }
    .tiho { color: var(--ink-2); font-size: 14px; }
    .sklopi { min-height: 48px; padding: 0 16px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--primary);
      font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
    .sklopi:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .rad { display: flex; height: 80vh; }
    .rad.sklopljen { display: none; }
    app-rad-studenta { flex: 1; min-width: 0; }
    @container (min-width: 860px) {
      .raspored { display: grid; grid-template-columns: minmax(0, 1fr) minmax(360px, 420px); align-items: start; }
      .levo { position: sticky; top: 8px; order: -1; }
      .sklopi { display: none; }
      .rad, .rad.sklopljen { display: flex; height: calc(100vh - 32px); max-height: 1100px; }
    }
  `,
})
export class RezultatFajla {
  readonly rezultat = input.required<RezultatTestaStudenta>();
  /** Posle žalbe server vraća ceo rezultat. */
  readonly novo = output<RezultatTestaStudenta>();

  private readonly api = inject(FajlTestStudentaApi);
  protected readonly poeni = poeniTekst;
  protected readonly radOtvoren = signal(false);
  protected readonly zahtevi = computed(() => this.rezultat().fajl?.zahtevi ?? []);
  protected readonly fajlovi = computed<FajlRada[]>(() => this.rezultat().fajl?.fajlovi ?? []);
  private readonly testId = computed(() => this.rezultat().testId);
  protected readonly ucitaj = computed(() => {
    const id = this.testId();
    return (f: FajlRada) => this.api.predati(id, f.id, f.naziv);
  });
  protected readonly oznake = computed(() => Object.fromEntries(
    this.zahtevi().filter(z => z.zalba).map(z => [z.rb, z.zalba?.stanje === 'PODNETA' ? 'žalba poslata' : 'žalba rešena'])));

  /** Izveštaj vraća isti objekat koji je dobio. */
  protected readonly kaoStudent = (z: unknown) => z as ZahtevRezultata;
}
