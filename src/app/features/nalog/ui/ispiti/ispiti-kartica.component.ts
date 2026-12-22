import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { filter } from 'rxjs';

import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog';
import { IspitiStudenta } from '../../data-access/ispiti/ispiti-studenta.store';
import { IspitStudenta } from '../../data-access/ispiti/ispiti-studenta.models';
import { datumIspita, mojiTestovi, tekstRoka, tekstSmene } from '../../data-access/ispiti/ispiti-studenta.pravila';

/**
 * Kartica „Ispiti” na Početnoj (spec zakazivanja ispita, odeljak 4): svaki najavljen ispit na čijem je spisku student ili na koji
 * sme da se prijavi: naziv, predmet, datum („Datum uskoro”), mesto, napomena, testovi koje polaže, **njegova smena** tek posle
 * objave rasporeda, rok prijave i „Prijavi se” / „Izmeni prijavu” / „Odjavi se” dok prijava traje (izbor testova kad ispit ima
 * više testova). Otkazan ispit stoji kao „Otkazan”. Samostalna: čita `IspitiStudenta` (isti spisak koristi kalendar), bez ulaza;
 * bez ispita ne crta ništa. Okvir u boji nosi stanje (otkazan, smena objavljena), pozadina ostaje.
 */
@Component({
  selector: 'app-ispiti-kartica',
  imports: [MatButton, MatCheckbox],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ispiti().length > 0) {
      <section class="kartica" aria-labelledby="naslov-ispita" data-ispiti-kartica>
        <h3 id="naslov-ispita">Ispiti</h3>
        <ul>
          @for (i of ispiti(); track i.id) {
            <li [class.otkazan]="i.otkazan" [class.smena]="!!i.smena && !i.otkazan" [attr.data-ispit-studenta]="i.id">
              <p class="naslov">
                <strong>{{ i.naziv }}</strong>
                @if (i.otkazan) { <span class="oznaka" data-otkazan>Otkazan</span> }
              </p>
              <p class="predmet">{{ i.predmet }}</p>
              <p class="kad" [class.uskoro]="!i.datum">{{ datum(i.datum) }}@if (i.mesto && !i.smena) { · {{ i.mesto }} }</p>
              @if (!i.otkazan) {
                @if (smena(i); as s) {
                  <p class="moja-smena" data-moja-smena>{{ s }}</p>
                } @else if (i.naSpisku && i.datum) {
                  <p class="tiho" data-smena-uskoro>Smena se objavljuje uskoro.</p>
                }
                @if (i.naSpisku && i.testovi.length > 1) {
                  <p class="tiho" data-moji-testovi>Polažeš: {{ moji(i) }}</p>
                }
              }
              @if (i.napomena) { <p class="napomena">{{ i.napomena }}</p> }

              @if (!i.otkazan && i.prijava; as p) {
                @if (p.otvorena) {
                  @if (rok(p.rok); as r) { <p class="tiho" data-rok>{{ r }}</p> }
                  @if (bira() === i.id) {
                    <fieldset class="izbor" data-izbor-testova>
                      <legend>Koje testove polažeš?</legend>
                      @for (t of i.testovi; track t.id) {
                        <mat-checkbox [checked]="izabrani().includes(t.id)" (change)="prekidac(t.id, $event.checked)"
                                      [attr.data-test-prijave]="t.id">{{ t.naziv }}</mat-checkbox>
                      }
                    </fieldset>
                    <div class="akcije">
                      <button type="button" matButton="filled" [disabled]="store.salje() !== null || izabrani().length === 0"
                              (click)="posalji(i)" data-posalji-prijavu>{{ i.naSpisku ? 'Sačuvaj' : 'Prijavi se' }}</button>
                      <button type="button" matButton (click)="bira.set(null)">Odustani</button>
                    </div>
                  } @else {
                    <div class="akcije">
                      @if (!i.naSpisku) {
                        <button type="button" matButton="filled" [disabled]="store.salje() !== null" (click)="prijava(i)"
                                [attr.aria-label]="'Prijavi se: ' + i.naziv" data-prijavi-se>Prijavi se</button>
                      } @else {
                        @if (i.testovi.length > 1) {
                          <button type="button" matButton="outlined" [disabled]="store.salje() !== null" (click)="prijava(i)"
                                  [attr.aria-label]="'Izmeni prijavu: ' + i.naziv" data-izmeni-prijavu>Izmeni prijavu</button>
                        }
                        <button type="button" matButton [disabled]="store.salje() !== null" (click)="odjava(i)"
                                [attr.aria-label]="'Odjavi se: ' + i.naziv" data-odjavi-se>Odjavi se</button>
                      }
                    </div>
                  }
                  @if (i.napomenaPrijave) { <p class="napomena-prijave" data-napomena-prijave>{{ i.napomenaPrijave }}</p> }
                } @else if (!i.naSpisku) {
                  <p class="tiho">Prijava je zatvorena.</p>
                }
              }
              @if (store.poruka(); as p) {
                @if (p.ispitId === i.id) {
                  <p class="poruka" [class.greska]="p.greska" [attr.role]="p.greska ? 'alert' : 'status'">{{ p.tekst }}</p>
                }
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .kartica { margin: 0 0 16px; }
    h3 { margin: 0 0 10px; font-size: 13px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
    ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
    li { padding: 12px 14px; border: 1px solid var(--line); border-left: 6px solid var(--accent); border-radius: var(--radius);
      background: var(--surface); }
    li.smena { border-color: var(--primary); }
    li.otkazan { border-color: var(--danger); }
    p { margin: 0; overflow-wrap: anywhere; }
    .naslov { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 17px; }
    .oznaka { padding: 1px 9px; border: 1px solid var(--danger); border-radius: 99px; color: var(--danger); font-size: 13px; font-weight: 700; }
    .otkazan .naslov strong, .otkazan .kad { text-decoration: line-through; color: var(--muted); }
    .predmet { color: var(--ink-2); font-size: 14px; }
    .kad { margin-top: 4px; font-weight: 600; }
    .kad.uskoro { color: var(--ink-2); font-weight: 500; }
    .moja-smena { margin-top: 6px; font-family: var(--font-mono); font-size: 16px; font-weight: 700; color: var(--primary); }
    .tiho { margin-top: 4px; color: var(--ink-2); font-size: 14px; }
    .napomena { margin-top: 6px; font-size: 14px; }
    .izbor { margin: 8px 0 0; padding: 6px 10px; border: 1px solid var(--line); border-radius: var(--radius-sm);
      display: flex; flex-direction: column; }
    legend { padding: 0 4px; font-size: 14px; color: var(--ink-2); }
    .akcije { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .akcije button { min-height: 44px; }
    .napomena-prijave { margin-top: 6px; color: var(--muted); font-size: 12.5px; }
    .poruka { margin-top: 6px; font-size: 14px; color: var(--ok); }
    .poruka.greska { color: var(--danger); }
  `,
})
export class IspitiKartica {
  protected readonly store = inject(IspitiStudenta);
  private readonly dialog = inject(MatDialog);

  protected readonly ispiti = computed(() => this.store.ispiti());
  /** Ispit čiji se testovi upravo biraju, i izbor. */
  protected readonly bira = signal<number | null>(null);
  protected readonly izabrani = signal<number[]>([]);

  protected readonly datum = datumIspita;
  protected readonly smena = tekstSmene;
  protected readonly rok = tekstRoka;
  protected readonly moji = mojiTestovi;

  constructor() {
    this.store.ucitajAkoTreba();
  }

  /** Jedan test: prijava odmah; više: izbor (svi označeni, a kod izmene oni koje već polaže). */
  protected prijava(i: IspitStudenta): void {
    if (i.testovi.length <= 1 && !i.naSpisku) {
      this.store.prijavi(i, i.testovi.map(t => t.id));
      return;
    }
    this.izabrani.set(i.naSpisku ? [...i.mojiTestovi] : i.testovi.map(t => t.id));
    this.bira.set(i.id);
  }

  protected prekidac(id: number, ukljucen: boolean): void {
    this.izabrani.update(l => (ukljucen ? [...new Set([...l, id])] : l.filter(x => x !== id)));
  }

  protected posalji(i: IspitStudenta): void {
    const ids = i.testovi.map(t => t.id).filter(id => this.izabrani().includes(id));
    if (ids.length === 0) return;
    this.bira.set(null);
    this.store.prijavi(i, ids);
  }

  protected odjava(i: IspitStudenta): void {
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Odjaviti se sa ispita?', potvrdi: 'Odjavi se', dnevni: true,
      tekst: `${i.naziv}: više nisi na spisku. Dok prijava traje, možeš ponovo da se prijaviš.`,
    }).pipe(filter(Boolean)).subscribe(() => this.store.odjavi(i));
  }
}
