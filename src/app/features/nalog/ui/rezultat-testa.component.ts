import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { DatumPipe } from '../../../shared/util/datum.pipe';
import { tacnoPolja } from '../../uzivo/ui/polja-zadatka';
import { TekstFormuleComponent } from '../../uzivo/ui/tekst-formule.component';
import { PoljeRezultata, RezultatTestaStudenta } from '../data-access/testovi-studenta.models';
import { formatPoena, procenat } from '../data-access/testovi-studenta.pravila';
import { SlikaZadatka } from './slika-zadatka.component';

/** Ishod polja za studenta: ✓ ceo udeo, ✗ nula, inače delimično (spec 24.4: bez tačnih vrednosti pre objave sa tačnima). */
export type IshodPolja = 'tacno' | 'delimicno' | 'netacno';

export function ishodPolja(udeo: number | null | undefined): IshodPolja {
  const u = udeo ?? 0;
  return u >= 0.999 ? 'tacno' : u <= 0 ? 'netacno' : 'delimicno';
}

/**
 * Rezultat testa studenta (spec online testova 14 i 24.4), deljen između ekrana posle predaje na računaru i strane rezultata u
 * nalogu. Zbir uvek; do objave natpis „Privremeno“ i poeni koji čekaju pregled; po zadatku poeni i ✓ / ✗ po polju sa njegovim
 * unosom kad server kaže `detaljiVidljivi`; tačne vrednosti i rešenje samo uz objavu sa „Pokaži tačne odgovore“.
 * Zbir je izdvojen u manjoj kartici: krupno „20 od 20“ i procenat („· 100 %“, ceo broj; bez procenta kad je maksimum 0).
 * Sadržaj između elemenata (`<ng-content />`) ide odmah ispod zbira: ekran posle predaje tu stavlja ostale testove tog dana.
 */
@Component({
  selector: 'app-rezultat-testa',
  imports: [DatumPipe, SlikaZadatka, TekstFormuleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = rezultat();
    <section class="kartica" data-rezultat>
      <p class="nad">{{ r.predmet }} · {{ r.datum | datum }}
        @if (r.privremeno) { <span class="oznaka" data-privremeno>privremeno</span> }
      </p>
      <h2>{{ r.tipTesta }}</h2>
      @let pr = procenat(r.poeni, r.maxPoena);
      <div class="zbir">
        <p class="ukupno" data-ukupno><span class="tiho">Osvojio si </span><strong class="broj">{{ poeni(r.poeni) }} od {{ poeni(r.maxPoena) }}</strong>@if (pr !== null) {<span class="broj" data-procenat> · {{ pr }} %</span>}</p>
        @if (r.polozio !== null) {
          <p class="polozio" [class.ok]="r.polozio" data-polozio>{{ r.polozio ? 'položeno' : 'nije položeno' }}</p>
        }
      </div>
      @if (r.privremeno) {
        <p class="tiho" data-privremeno-natpis>Privremeno: konačan rezultat stiže kad nastavnik objavi.</p>
      }
      @if (r.cekaPregled > 0) {
        <p class="tiho" data-ceka-pregled>Još {{ poeni(r.cekaPregled) }} {{ r.cekaPregled === 1 ? 'poen čeka' : 'poena čeka' }} pregled.</p>
      }
      @if (r.zadaci.length && !r.tacniPrikazani) {
        <p class="tiho">Tačni odgovori se ne prikazuju; vidiš svoje odgovore i šta je prošlo.</p>
      }
    </section>
    <ng-content />
    @for (z of r.zadaci; track z.rb) {
      <section class="kartica" [attr.data-zadatak]="z.rb">
        <header class="glava">
          <h3>{{ z.rb }}. {{ z.naziv }}</h3>
          <span class="poeni">{{ poeni(z.poeni) }} / {{ poeni(z.maxPoena) }}</span>
        </header>
        @if (saSlikom()) { <app-slika-zadatka [svgId]="z.svgId" oznaka="zadatak" /> }
        @if (z.polja.length) {
          <dl class="polja">
            @for (p of z.polja; track p.kljuc) {
              @let ish = ishod(p.udeo);
              <div class="polje" [attr.data-ishod]="ish">
                <dt>{{ p.oznaka }}</dt>
                <dd>
                  <span data-uneto>Tvoj odgovor: @if (uneto(p); as u) { <app-tekst-formule [tekst]="u" /> } @else { <em>prazno</em> }</span>
                  <span class="ishod" [class.tacno]="ish === 'tacno'" [class.netacno]="ish === 'netacno'" [class.delimicno]="ish === 'delimicno'"
                        data-znak>{{ znak(ish) }}</span>
                  @if (r.tacniPrikazani && tacno(p); as t) {
                    <span class="tacno" data-tacno>Tačno: <app-tekst-formule [tekst]="t" /></span>
                  }
                </dd>
              </div>
            }
          </dl>
        }
        @if (r.tacniPrikazani && z.resenjeSvgId; as id) {
          <app-slika-zadatka [svgId]="id" naziv="Rešenje" oznaka="resenje" />
        }
      </section>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    .kartica { display: flex; flex-direction: column; gap: 10px; padding: 16px; border: 1px solid var(--line); border-radius: var(--radius);
      background: var(--surface); }
    .nad { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; color: var(--ink-2); font-size: 14px; }
    .oznaka { padding: 2px 8px; border-radius: 999px; background: var(--warn-soft); color: var(--ink); font-size: 12px; font-weight: 600; }
    h2, h3 { margin: 0; }
    .zbir { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; padding: 12px 16px; border: 2px solid var(--primary);
      border-radius: var(--radius-sm); background: var(--primary-soft); color: var(--primary-soft-ink); }
    .ukupno { margin: 0; font-size: 16px; }
    .ukupno .tiho { color: inherit; }
    .broj { font-family: var(--font-mono); font-size: 32px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .polozio { margin: 0; font-size: 18px; font-weight: 700; }
    .ok { color: var(--ok); }
    .tiho { margin: 0; color: var(--ink-2); }
    .glava { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
    .poeni { flex: none; font-family: var(--font-mono); color: var(--ink-2); }
    .polja { display: flex; flex-direction: column; gap: 8px; margin: 0; }
    .polje { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; }
    dt { font-weight: 600; }
    dd { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 0; overflow-wrap: anywhere; }
    .ishod { font-weight: 600; }
    .ishod.tacno { color: var(--ok); }
    .ishod.netacno { color: var(--danger); }
    .ishod.delimicno { color: var(--ink-2); }
    .tacno { color: var(--ok); }
  `,
})
export class RezultatTesta {
  readonly rezultat = input.required<RezultatTestaStudenta>();
  /** Slika zadatka uz polja (strana rezultata da; ekran posle predaje na računaru ne, da tabela stane). */
  readonly saSlikom = input(true);

  protected readonly poeni = formatPoena;
  protected readonly procenat = procenat;
  protected readonly ishod = ishodPolja;

  protected znak(i: IshodPolja): string {
    return i === 'tacno' ? '✓ tačno' : i === 'netacno' ? '✗ netačno' : '◐ delimično';
  }

  protected uneto(p: PoljeRezultata): string {
    const v = p.uneto;
    if (v === null || v === undefined || v === '') return '';
    if (p.tip === 'JEDAN_TACAN' || p.tip === 'VISE_TACNIH') {
      const ids = Array.isArray(v) ? v : [v];
      return (p.opcije ?? []).filter(o => ids.includes(o.id)).map(o => o.tekst).join(', ');
    }
    return String(v) + (p.jedinica ? ' ' + p.jedinica : '');
  }

  protected tacno(p: PoljeRezultata): string {
    return tacnoPolja({ ...p, odstupanje: null, odstupanjeTip: null, zanemariVelicinu: null, zanemariRazmake: null }, p.tacno ?? null);
  }
}
