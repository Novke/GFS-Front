import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { IspitStore } from '../data-access/ispit.store';
import { NapravljenTest } from '../data-access/ispiti.models';
import { NAZIV_STANJA_TESTA, opisSmene } from '../data-access/ispiti.pravila';

interface GrupaTestova { smenaId: number; naslov: string; testovi: NapravljenTest[] }

/**
 * Kartica „Testovi” (spec zakazivanja ispita 3.6): „Pripremi testove” pravi po jedan online test za svaki par (test ispita, smena)
 * koji još ne postoji, sa studentima te smene; napravljeni testovi stoje po smenama sa linkom na konzolu. Preskočeni testovi
 * poslednje pripreme i upozorenja servera stoje iznad spiska.
 */
@Component({
  selector: 'app-testovi-ispita',
  imports: [MatButton, MatIcon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let i = store.ispit()!;
    <div class="vrh">
      <p class="tiho">
        Za svaki test ispita i svaku smenu pravi se poseban online test sa studentima te smene. Ponovo pritisni posle premeštanja:
        dodaje ono što fali, napravljene ne dira.
      </p>
      @if (!i.otkazan) {
        <button matButton="filled" type="button" [disabled]="store.radi() !== null || !mozePripremiti()" (click)="store.pripremiTestove()"
                data-pripremi-testove>
          <mat-icon svgIcon="play_arrow" aria-hidden="true" />Pripremi testove
        </button>
      }
    </div>
    @if (!mozePripremiti() && !i.otkazan) {
      <p class="tiho" data-razlog-pripreme>{{ razlogPripreme() }}</p>
    }
    @if (store.preskoceno().length > 0) {
      <div class="okvir upozorenje" role="status" data-preskoceno>
        <strong>Preskočeno:</strong>
        <ul>@for (p of store.preskoceno(); track $index) { <li>{{ p }}</li> }</ul>
      </div>
    }
    @if (i.upozorenja.length > 0) {
      <div class="okvir upozorenje" data-upozorenja>
        <ul>@for (u of i.upozorenja; track $index) { <li>{{ u }}</li> }</ul>
      </div>
    }

    @if (grupe().length > 0) {
      <div class="smene">
        @for (g of grupe(); track g.smenaId) {
          <section class="smena" [attr.data-smena-testova]="g.smenaId" [attr.aria-label]="g.naslov">
            <h3>{{ g.naslov }}</h3>
            <ul>
              @for (t of g.testovi; track t.testId) {
                <li [attr.data-napravljen-test]="t.testId">
                  <a [routerLink]="['/testovi', t.testId]">{{ t.opis }}</a>
                  <span class="stanje" [attr.data-stanje]="t.stanje">{{ nazivStanja[t.stanje] }}</span>
                </li>
              }
            </ul>
          </section>
        }
      </div>
      <p class="tiho">Ulaz, potvrda identiteta i rezultati su u konzoli svakog testa, kao kod svakog online testa.
        Sve smene odjednom: <a routerLink="/testovi/ucionica">Učionica uživo</a>.</p>
    } @else {
      <p class="tiho" data-nema-testova>Testovi još nisu napravljeni.</p>
    }
  `,
  styles: `
    :host { display: block; }
    .vrh { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px; margin-bottom: 12px; justify-content: space-between; }
    .tiho { margin: 0 0 12px; color: var(--ink-2); font-size: 14px; max-width: 72ch; }
    .okvir { margin: 0 0 12px; padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid var(--line); }
    .upozorenje { border-color: var(--warn); border-left-width: 4px; }
    .okvir ul { margin: 4px 0 0; padding-left: 20px; }
    .smene { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-bottom: 12px; }
    .smena { border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
    h3 { margin: 0; padding: 10px 12px; border-bottom: 1px solid var(--line); font-size: 14px; }
    ul { margin: 0; padding: 4px 0; list-style: none; }
    li { display: flex; justify-content: space-between; gap: 8px; padding: 6px 12px; font-size: 14px; }
    .stanje { color: var(--ink-2); font-size: 12.5px; white-space: nowrap; }
    .stanje[data-stanje='ULAZ'], .stanje[data-stanje='U_TOKU'] { color: var(--primary); font-weight: 600; }
  `,
})
export class TestoviIspita {
  protected readonly store = inject(IspitStore);
  protected readonly nazivStanja = NAZIV_STANJA_TESTA;

  /** Bez testova ili smena nema šta da se pravi; ostalo (svako ima smenu, šabloni) proverava server i vraća poruku (spec 3.6). */
  protected readonly razlogPripreme = computed(() => {
    const i = this.store.ispit();
    if (!i) return '';
    if (i.testovi.length === 0) return 'Ispit nema nijedan test.';
    if (i.smene.length === 0) return 'Ispit nema nijednu smenu.';
    return '';
  });
  protected readonly mozePripremiti = computed(() => this.razlogPripreme() === '');

  protected readonly grupe = computed<GrupaTestova[]>(() => {
    const i = this.store.ispit();
    if (!i) return [];
    const smene = [...i.smene].sort((a, b) => a.rb - b.rb);
    const rbTesta = new Map(i.testovi.map(t => [t.id, t.rb]));
    return smene
      .map(s => ({
        smenaId: s.id,
        naslov: opisSmene(s),
        testovi: i.napravljeniTestovi.filter(t => t.smenaId === s.id)
          .sort((a, b) => (rbTesta.get(a.ispitTestId) ?? 0) - (rbTesta.get(b.ispitTestId) ?? 0)),
      }))
      .filter(g => g.testovi.length > 0);
  });
}
