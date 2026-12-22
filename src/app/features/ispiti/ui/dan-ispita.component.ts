import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { ZahteviUlaza } from '../../../shared/ui/zahtevi-ulaza';
import { hhmm } from '../../../shared/util/termin';
import { IspitStore } from '../data-access/ispit.store';
import { SmenaDana } from '../data-access/ispiti.models';
import { NAZIV_STANJA_TESTA, opisDatuma } from '../data-access/ispiti.pravila';

/** Koliko često kartica „Dan ispita” osvežava stanja testova (samo dok je strana vidljiva). */
export const DAN_ISPITA_MS = 10_000;

/**
 * Kartica „Dan ispita” (spec zakazivanja ispita 3.7): smene sa testovima i stanjem, trenutna smena istaknuta okvirom, dugme
 * „Otvori ulaz u smenu N” (svim testovima smene koji su u pripremi) i traka zahteva za ulaz ovog ispita. Pokretanje, završetak i
 * potvrda indeksa ostaju u konzoli svakog testa.
 */
@Component({
  selector: 'app-dan-ispita',
  imports: [MatButton, MatIcon, RouterLink, ZahteviUlaza],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let i = store.ispit()!;
    <app-zahtevi-ulaza [ispitId]="i.id" (promena)="store.ucitajDan()" />
    @if (store.dan(); as d) {
      <p class="tiho">{{ opisDatuma(d.datum) }} · Ulaz otvori kad studenti smene sednu; ostalo radiš u konzoli testa.</p>
      @if (d.smene.length === 0 || nemaTestova()) {
        <p class="tiho" data-dan-prazan>Testovi još nisu napravljeni (kartica „Testovi”, „Pripremi testove”).</p>
      }
      <div class="smene">
        @for (s of d.smene; track s.id) {
          <section class="smena" [class.trenutna]="s.trenutna" [attr.data-smena-dana]="s.id" [attr.aria-current]="s.trenutna ? 'true' : null"
                   [attr.aria-label]="'Smena ' + s.rb">
            <h3>
              <span>Smena {{ s.rb }} · {{ vreme(s) }}</span>
              @if (s.trenutna) { <span class="oznaka" data-trenutna>u toku</span> }
            </h3>
            <ul>
              @for (t of s.testovi; track t.testId) {
                <li [attr.data-test-dana]="t.testId">
                  <a [routerLink]="['/testovi', t.testId]">{{ t.opis }}</a>
                  <span class="stanje">{{ nazivStanja[t.stanje] }}</span>
                </li>
              } @empty {
                <li class="prazno">Nema napravljenih testova.</li>
              }
            </ul>
            @if (uPripremi(s) > 0 && !i.otkazan) {
              <div class="dno">
                <button matButton="filled" type="button" [disabled]="store.radi() !== null" (click)="store.otvoriUlaz(s.id)"
                        [attr.data-otvori-ulaz]="s.id">
                  <mat-icon svgIcon="lock_open" aria-hidden="true" />Otvori ulaz u smenu {{ s.rb }}
                </button>
              </div>
            }
          </section>
        }
      </div>
    } @else {
      <p class="tiho">Učitavanje…</p>
    }
  `,
  styles: `
    :host { display: block; }
    .tiho { margin: 8px 0 12px; color: var(--ink-2); font-size: 14px; }
    .smene { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .smena { border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); display: flex; flex-direction: column; }
    .smena.trenutna { border: 2px solid var(--primary); }
    h3 { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 0; padding: 10px 12px;
      border-bottom: 1px solid var(--line); font-size: 15px; }
    .oznaka { border: 1px solid var(--primary); color: var(--primary); border-radius: 999px; padding: 1px 8px; font-size: 12px; }
    ul { margin: 0; padding: 4px 0; list-style: none; flex: 1; }
    li { display: flex; justify-content: space-between; gap: 8px; padding: 6px 12px; font-size: 14px; }
    .stanje { color: var(--ink-2); font-size: 12.5px; white-space: nowrap; }
    .prazno { color: var(--muted); }
    .dno { padding: 8px 12px 12px; }
  `,
})
export class DanIspita {
  protected readonly store = inject(IspitStore);
  protected readonly nazivStanja = NAZIV_STANJA_TESTA;
  protected readonly opisDatuma = opisDatuma;
  protected readonly nemaTestova = computed(() => (this.store.dan()?.smene ?? []).every(s => s.testovi.length === 0));

  constructor() {
    this.store.ucitajDan();
    const id = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') this.store.ucitajDan();
    }, DAN_ISPITA_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }

  protected vreme(s: SmenaDana): string {
    return hhmm(s.pocetak);
  }

  protected uPripremi(s: SmenaDana): number {
    return s.testovi.filter(t => t.stanje === 'PRIPREMA').length;
  }
}
