import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, ElementRef, OnInit, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Subscription } from 'rxjs';

import { AnketaTrakeComponent } from '../../../shared/ui/anketa-trake.component';
import { glasovaTekst, odbrojavanje, preostaloMs } from '../../../shared/util/ankete';
import { AnketeStudentaApi } from '../data-access/ankete-studenta.api';
import { AnketaStudentu } from '../data-access/ankete-studenta.models';
import { izborZaSlanje } from '../data-access/ankete-studenta.pravila';
import { AnketeStudentaStore } from '../data-access/ankete-studenta.store';
import { odlaganjePosle429, sledeciUpitMs } from '../data-access/cas.pravila';
import { status } from '../data-access/portal.pravila';

/**
 * Prozor brze ankete (spec brze ankete 6.3; izgled "C" izabran 14.12.2026): modalni `<dialog>` nasred ekrana sa zatamnjenom
 * pozadinom, plavo zaglavlje sa pitanjem, dugmad odgovora (za više odgovora kućice i "Pošalji") i na dnu "Kasnije" (posle
 * glasa "Zatvori"). Izvorni `showModal` drži fokus i zaključava stranicu ispod; Escape je "Kasnije". "Kasnije" sklanja prozor
 * do sledeće nove ankete (kartica i crvena traka ljuske ostaju).
 *
 * `izvor="nalog"`: ljuska tabova (podatke donose ljuska i tab Čas). `izvor="uzivo"`: telefon u prezentaciji
 * (`/uzivo/<kod>?sa=cas`): sam pita `GET public/nalog/ankete` na 10 s ± 2 s, odmah kad se stranica vrati u prvi plan (i na
 * push, kroz store); 401 zaustavlja, 429 odlaže.
 */
@Component({
  selector: 'app-anketa-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnketaTrakeComponent, MatButton],
  template: `
    @if (store.list(); as a) {
      <dialog #prozor class="al" aria-labelledby="anketa-list-pitanje" data-anketa-list [attr.data-anketa-id]="a.id"
              (cancel)="$event.preventDefault(); store.skloni()">
        <!-- fokus na okvir prozora, da ga Enter ili razmak odmah po iskakanju ne bi pretvorili u glas -->
        <div class="al-okvir" tabindex="-1" autofocus>
          <header class="al-glava">
            <span class="al-znak" aria-hidden="true">?</span>
            <h2 id="anketa-list-pitanje" class="al-pitanje">{{ a.pitanje }}</h2>
            <p class="al-oznake">
              Anketa · anonimno@if (a.publika === 'GRUPA') { · cela grupa }
              @if (a.otvorena && preostalo(a); as p) { · <span class="al-rok" data-anketa-rok>{{ p }}</span> }
              @if (!a.otvorena) { · zatvorena }
            </p>
          </header>
          <div class="al-telo">
            @if (a.viseOdgovora) {
              <fieldset class="al-odgovori" [disabled]="!a.otvorena || store.salje() !== null">
                <legend class="al-sr">Izaberi jedan ili više odgovora</legend>
                @for (o of a.opcije; track $index; let i = $index) {
                  <label class="al-glas al-kucica" [class.al-glas--izabran]="izabrano(a).includes(i)">
                    <input type="checkbox" [checked]="izabrano(a).includes(i)" (change)="store.izaberi(a, i)" data-anketa-odgovor>
                    <span>{{ o }}</span>
                  </label>
                }
              </fieldset>
              @if (a.otvorena) {
                <button mat-flat-button type="button" class="al-posalji" [disabled]="!zaSlanje(a) || store.salje() !== null" (click)="posalji(a)" data-anketa-posalji>
                  {{ a.mojGlas ? 'Promeni glas' : 'Pošalji' }}
                </button>
              }
            } @else {
              <div class="al-odgovori" role="group" aria-labelledby="anketa-list-pitanje">
                @for (o of a.opcije; track $index; let i = $index) {
                  <button type="button" class="al-glas" [class.al-glas--izabran]="izabrano(a).includes(i)" [attr.aria-pressed]="izabrano(a).includes(i)"
                          [disabled]="!a.otvorena || store.salje() !== null" (click)="store.glasaj(a, [i])" data-anketa-odgovor>{{ o }}</button>
                }
              </div>
            }
            @if (a.rezultat; as r) {
              <div class="al-rezultat" data-anketa-rezultat>
                <p class="al-rezultat-naslov">Rezultat · {{ glasova(r.brojGlasalo) }}</p>
                <app-anketa-trake [opcije]="a.opcije" [glasovi]="r.glasovi" [brojGlasalo]="r.brojGlasalo" />
              </div>
            }
            <p class="al-stanje" role="status" data-anketa-stanje>
              @if (store.greska(); as g) {
                <span class="al-greska">{{ g }}</span>
              } @else if (store.salje() === a.id) {
                Šaljem…
              } @else if (!a.otvorena) {
                Anketa je zatvorena.
              } @else if (a.mojGlas) {
                Glas je zabeležen ✓ · možeš da ga promeniš dok je otvoreno
              }
            </p>
            <button mat-stroked-button type="button" class="al-skloni" (click)="store.skloni()" data-anketa-skloni>{{ a.mojGlas || !a.otvorena ? 'Zatvori' : 'Kasnije' }}</button>
          </div>
        </div>
      </dialog>
    }
  `,
  styles: `
    :host { display: contents; }
    .al {
      width: min(420px, calc(100% - 32px)); max-height: calc(100dvh - 32px); overflow: auto; padding: 0; border: 0;
      border-radius: 18px; background: var(--surface); color: var(--ink); box-shadow: 0 24px 60px rgb(0 0 0 / 50%);
    }
    .al::backdrop { background: rgb(8 14 28 / 66%); }
    .al-okvir:focus { outline: none; }
    .al-glava { padding: 20px 16px 16px; background: var(--hero-bg); color: var(--hero-ink); text-align: center; }
    .al-znak {
      display: inline-grid; place-items: center; width: 52px; height: 52px; margin-bottom: 8px; border-radius: 50%;
      background: var(--hero-ink); color: var(--hero-btn-ink); font-size: 26px; font-weight: 700;
    }
    .al-pitanje { margin: 0; color: var(--hero-ink); font-size: 21px; line-height: 1.3; font-weight: 600; overflow-wrap: anywhere; }
    .al-oznake { margin: 8px 0 0; font-size: 13px; }
    .al-rok { font-weight: 700; font-variant-numeric: tabular-nums; }
    .al-telo { padding: 16px; }
    .al-odgovori { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; border: 0; min-width: 0; }
    .al-glas {
      display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 10px 14px; border: 2px solid var(--line);
      border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; font-size: 16px; text-align: left;
      cursor: pointer; overflow-wrap: anywhere; touch-action: manipulation;
    }
    .al-glas--izabran { border-color: var(--primary); background: var(--primary-soft); color: var(--primary-soft-ink); font-weight: 600; }
    .al-glas:disabled, .al-odgovori:disabled .al-glas { cursor: default; }
    .al-glas:focus-visible, .al-kucica:focus-within { outline: 3px solid var(--focus); outline-offset: 2px; }
    .al-kucica input { width: 20px; height: 20px; margin: 0; accent-color: var(--primary); }
    .al-posalji { width: 100%; min-height: 48px; margin-top: 10px; font-size: 16px; }
    .al-rezultat { margin-top: 14px; }
    .al-rezultat-naslov { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: var(--ink-2); }
    .al-stanje { margin: 10px 0; font-size: 13px; color: var(--muted); text-align: center; }
    .al-stanje:empty { margin: 8px 0 0; }
    .al-greska { color: var(--danger); }
    .al-skloni { width: 100%; min-height: 48px; }
    .al-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  `,
})
export class AnketaListComponent implements OnInit {
  readonly izvor = input<'nalog' | 'uzivo'>('nalog');

  protected readonly store = inject(AnketeStudentaStore);
  private readonly api = inject(AnketeStudentaApi);
  private readonly dokument = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly prozor = viewChild<ElementRef<HTMLDialogElement>>('prozor');
  /** Lokalni sat za odbrojavanje (svake sekunde, samo dok prozor postoji). */
  private readonly sada = signal(Date.now());
  private readonly prikazanRok = computed(() => this.store.list()?.rokMs ?? null);

  constructor() {
    effect(() => {
      const d = this.prozor()?.nativeElement;
      if (d && !d.open) {
        // jsdom (testovi) nema showModal
        if (typeof d.showModal === 'function') {
          d.showModal();
        } else {
          d.setAttribute('open', '');
        }
      }
    });
    const t = setInterval(() => {
      if (this.prikazanRok() !== null) {
        this.sada.set(Date.now());
      }
    }, 1000);
    this.destroyRef.onDestroy(() => clearInterval(t));
  }

  ngOnInit(): void {
    if (this.izvor() === 'uzivo') {
      this.pratiAnkete();
    }
  }

  protected izabrano(a: AnketaStudentu): number[] {
    return (a.viseOdgovora ? this.store.izbor()[a.id] : undefined) ?? a.mojGlas ?? [];
  }

  protected zaSlanje(a: AnketaStudentu): number[] | null {
    return izborZaSlanje(this.izabrano(a), a);
  }

  protected posalji(a: AnketaStudentu): void {
    const izbor = this.zaSlanje(a);
    if (izbor) {
      this.store.glasaj(a, izbor);
    }
  }

  protected preostalo(a: AnketaStudentu): string | null {
    const ms = preostaloMs(a.rokMs, a.sadaMs, this.store.primljenoMs(), this.sada());
    return ms === null ? null : odbrojavanje(ms);
  }

  protected glasova(n: number): string {
    return glasovaTekst(n);
  }

  /** Telefon u prezentaciji: `GET ankete` na 10 s ± 2 s i odmah po povratku u prvi plan; 401 zaustavlja, 429 odlaže. */
  private pratiAnkete(): void {
    let zahtev: Subscription | null = null;
    let tajmer: ReturnType<typeof setTimeout> | null = null;
    let gotovo = false;
    let broj429 = 0;
    const zakazi = (ms: number) => {
      if (tajmer !== null) {
        clearTimeout(tajmer);
      }
      tajmer = gotovo ? null : setTimeout(upit, ms);
    };
    const upit = () => {
      if (gotovo || this.dokument.visibilityState === 'hidden' || (zahtev && !zahtev.closed)) {
        return;
      }
      zahtev = this.api.ankete().subscribe({
        next: l => {
          broj429 = 0;
          this.store.primi(l);
          zakazi(sledeciUpitMs(Math.random()));
        },
        error: (e: unknown) => {
          if (status(e) === 401) {
            gotovo = true; // nije prijavljen student: list ostaje prazan
            return;
          }
          broj429 = status(e) === 429 ? broj429 + 1 : 0;
          zakazi(broj429 > 0 ? odlaganjePosle429(broj429) : sledeciUpitMs(Math.random()));
        },
      });
    };
    const vidljivost = () => {
      if (this.dokument.visibilityState === 'visible') {
        upit();
      }
    };
    this.dokument.addEventListener('visibilitychange', vidljivost);
    this.destroyRef.onDestroy(() => {
      gotovo = true;
      this.dokument.removeEventListener('visibilitychange', vidljivost);
      if (tajmer !== null) {
        clearTimeout(tajmer);
      }
      zahtev?.unsubscribe();
    });
    upit();
  }
}
