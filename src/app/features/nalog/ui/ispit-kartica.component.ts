import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { FajloviSpisakComponent } from '../../../shared/ui/fajlovi-spisak.component';
import { FajlKratko, nazivBezHtml, oznakaVrste, velicinaFajla } from '../../../shared/util/fajlovi';
import type { PorukaFajla } from '../../../shared/util/fajlovi-mejl';
import type { KarticaIspita } from '../data-access/materijali.pravila';
import { PlocicaMaterijala } from './plocica-materijala.component';

/**
 * Kartica pripreme za ispit u delu Ispiti (spec materijala 2026-12-07, odeljak 7): naslov je naziv ispita, ispod datum
 * („sreda 9. 12. · za 2 dana”) i sitnije naziv prezentacije; HTML materijali su velika dugmad „Otvori” (stranica materijala
 * sa `?deo=ispiti`, da „Nazad na predmet” vrati ovde), ostali fajlovi idu kroz `app-fajlovi-spisak`, a „Pogledaj
 * prezentaciju” samo kad je priprema održana grupi studenta. Prošli ispit je smiren (bez ćilibarnog okvira) i ima `h4` pod
 * naslovom „Prošli ispiti”. Prezentacioni: bez HTTP-a.
 */
@Component({
  selector: 'app-ispit-kartica',
  imports: [FajloviSpisakComponent, MatIcon, PlocicaMaterijala, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.prosao]': 'kartica().prosao', '[attr.data-ispit]': 'kartica().s.id' },
  template: `
    @let i = kartica();
    <article [attr.aria-labelledby]="'ispit-' + i.s.id">
      <div class="glava">
        <app-plocica-materijala [ispit]="true" />
        <div class="tekst">
          @if (i.prosao) {
            <h4 class="naslov" [id]="'ispit-' + i.s.id">{{ i.s.ispit }}</h4>
          } @else {
            <h3 class="naslov" [id]="'ispit-' + i.s.id">{{ i.s.ispit }}</h3>
          }
          @if (i.kada) { <p class="kada" data-kada>{{ i.kada }}</p> }
          <p class="opis">{{ i.s.naziv }}</p>
        </div>
      </div>
      @for (f of i.html; track f.id) {
        <a class="veliko" [routerLink]="otvoriZa()(f)" [queryParams]="{ deo: 'ispiti' }" [attr.data-otvori-veliko]="f.id">
          <mat-icon svgIcon="article" />
          <span class="tekst">
            <span class="naziv">{{ nazivBezHtml(f.naziv) }}</span>
            <span class="opis">{{ oznaka(f.vrsta) }} · {{ velicina(f.velicina) }}</span>
          </span>
          <span class="akcija">Otvori</span>
        </a>
      }
      @if (i.ostali.length) {
        <app-fajlovi-spisak [fajlovi]="i.ostali" [hrefZa]="hrefZa()" [otvoriZa]="otvoriZa()" [mejl]="true" [poruke]="poruke()"
                            (posaljiMejl)="posaljiMejl.emit($event)" />
      }
      @if (i.s.pregled) {
        <a class="prez-link" [routerLink]="['/student/prezentacija', i.s.id]" [attr.data-prezentacija]="i.s.id">
          <mat-icon svgIcon="slideshow" />Pogledaj prezentaciju
        </a>
      }
    </article>
  `,
  styles: `
    :host { display: block; margin: 0 0 12px; }
    article { display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1.5px solid var(--accent);
      border-radius: var(--radius); background: var(--warn-soft); color: var(--ink); }
    :host(.prosao) article { border-color: var(--line); background: var(--surface); }
    .glava { display: flex; align-items: flex-start; gap: 12px; }
    .tekst { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
    .naslov { margin: 0; color: var(--ink); font-size: 17px; font-weight: 700; overflow-wrap: anywhere; }
    .kada { margin: 0; color: var(--warn); font-size: 14px; font-weight: 600; }
    :host(.prosao) .kada { color: var(--ink-2); }
    p.opis { margin: 0; }
    .naziv { font-weight: 600; overflow-wrap: anywhere; }
    .opis { color: var(--ink-2); font-size: 14px; overflow-wrap: anywhere; }
    .veliko { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 10px 12px; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); color: var(--ink); text-decoration: none; }
    .veliko:hover { border-color: var(--primary); }
    .veliko > mat-icon { flex: none; width: 36px; height: 36px; padding: 6px; box-sizing: border-box; border-radius: var(--radius-sm);
      background: var(--primary-soft); color: var(--primary); font-size: 24px; }
    .akcija { flex: none; color: var(--primary); font-weight: 700; }
    .prez-link { display: inline-flex; align-items: center; align-self: flex-start; gap: 8px; min-height: 44px; color: var(--primary);
      font-weight: 600; text-decoration: none; }
    .prez-link mat-icon { width: 20px; height: 20px; font-size: 20px; }
    .veliko:focus-visible, .prez-link:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  `,
})
export class IspitKartica {
  readonly kartica = input.required<KarticaIspita>();
  readonly hrefZa = input<((f: FajlKratko) => string) | null>(null);
  /** Stranica materijala za HTML (obavezna: velika dugmad su linkovi na nju). */
  readonly otvoriZa = input.required<(f: FajlKratko) => string>();
  readonly poruke = input<Record<number, PorukaFajla>>({});
  readonly posaljiMejl = output<FajlKratko>();

  protected readonly nazivBezHtml = nazivBezHtml;
  protected readonly oznaka = oznakaVrste;
  protected readonly velicina = velicinaFajla;
}
