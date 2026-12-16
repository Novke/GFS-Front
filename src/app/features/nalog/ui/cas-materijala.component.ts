import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { FajloviSpisakComponent } from '../../../shared/ui/fajlovi-spisak.component';
import type { FajlKratko } from '../../../shared/util/fajlovi';
import type { PorukaFajla } from '../../../shared/util/fajlovi-mejl';
import { formatDatum } from '../../../shared/util/datum.pipe';
import { StavkaMaterijala, fajlova, slajdova } from '../data-access/materijali.pravila';
import { PlocicaMaterijala } from './plocica-materijala.component';

/**
 * Jedan čas u delu Časovi (spec materijala 2026-12-07, odeljak 7): sklopiv red (`<details>`) sa pločicom, nazivom,
 * „održana 2. 12. · 42 slajda” i spajalicom sa brojem fajlova; otvoren nudi „Pogledaj prezentaciju” (samo kad je u spisku
 * prezentacija) i fajlove te prezentacije kroz deljeni `app-fajlovi-spisak`. Prezentacioni: bez HTTP-a (mejl šalje strana).
 */
@Component({
  selector: 'app-cas-materijala',
  imports: [FajloviSpisakComponent, MatIcon, PlocicaMaterijala, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = cas();
    <details [open]="otvoren()" [attr.data-cas]="c.id">
      <summary>
        <app-plocica-materijala [vezba]="c.vezba" />
        <span class="tekst">
          <span class="naziv">{{ c.naziv }}</span>
          @if (opis(); as o) { <span class="opis">{{ o }}</span> }
        </span>
        @if (c.fajlovi.length) {
          <span class="spajalica" data-broj-fajlova><mat-icon svgIcon="attach_file" />{{ c.fajlovi.length }}<span class="citac"> {{ fajlova(c.fajlovi.length) }}</span></span>
        }
        <mat-icon class="strelica" svgIcon="expand_more" />
      </summary>
      <div class="telo">
        @if (c.pregled) {
          <a class="prez-link" [routerLink]="['/student/prezentacija', c.id]" [attr.data-prezentacija]="c.id">
            <mat-icon svgIcon="slideshow" />Pogledaj prezentaciju
          </a>
        }
        @if (c.fajlovi.length) {
          <app-fajlovi-spisak [fajlovi]="c.fajlovi" [hrefZa]="hrefZa()" [otvoriZa]="otvoriZa()" [mejl]="true" [poruke]="poruke()"
                              (posaljiMejl)="posaljiMejl.emit($event)" />
        }
      </div>
    </details>
  `,
  styles: `
    details { border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); color: var(--ink); }
    summary { display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 10px 12px; border-radius: var(--radius);
      cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    summary:focus-visible, .prez-link:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .tekst { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
    .naziv { font-weight: 600; overflow-wrap: anywhere; }
    .opis { color: var(--ink-2); font-size: 14px; }
    .spajalica { display: inline-flex; flex: none; align-items: center; gap: 2px; padding: 2px 8px 2px 6px; border-radius: 999px;
      background: var(--primary-soft); color: var(--primary-soft-ink); font-size: 13px; font-weight: 600; }
    .spajalica mat-icon { width: 16px; height: 16px; font-size: 16px; }
    .citac { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .strelica { flex: none; color: var(--ink-2); transition: transform .15s; }
    details[open] .strelica { transform: rotate(180deg); }
    .telo { display: flex; flex-direction: column; gap: 8px; padding: 6px 12px 12px; border-top: 1px dashed var(--line); }
    .prez-link { display: inline-flex; align-items: center; align-self: flex-start; gap: 8px; min-height: 44px; color: var(--primary);
      font-weight: 600; text-decoration: none; }
    .prez-link mat-icon { width: 20px; height: 20px; font-size: 20px; }
  `,
})
export class CasMaterijala {
  readonly cas = input.required<StavkaMaterijala>();
  /** Početno stanje reda (najnoviji čas je otvoren); posle toga ga menja samo student. */
  readonly otvoren = input(false);
  readonly hrefZa = input<((f: FajlKratko) => string) | null>(null);
  readonly otvoriZa = input<((f: FajlKratko) => string) | null>(null);
  readonly poruke = input<Record<number, PorukaFajla>>({});
  readonly posaljiMejl = output<FajlKratko>();

  protected readonly fajlova = fajlova;
  /** `održana 2. 12. · 42 slajda` (delovi koje imamo). */
  protected readonly opis = computed(() => {
    const c = this.cas();
    const delovi: string[] = [];
    if (c.odrzana) {
      delovi.push(`održana ${formatDatum(c.odrzana, 'kratko')}`);
    }
    if (c.slajdova !== null) {
      delovi.push(slajdova(c.slajdova));
    }
    return delovi.join(' · ');
  });
}
