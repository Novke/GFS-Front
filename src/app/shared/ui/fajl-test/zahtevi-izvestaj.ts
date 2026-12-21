import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, computed, effect, input, signal, untracked } from '@angular/core';

import {
  poeniTekst, prviZaOtvaranje, TEKST_TONA, tonStavke, tonZahteva, vazeciPoeni, ZahtevNalaza, ZNAK_TONA,
} from './fajl-nalaz';

let brojac = 0;

/**
 * Izveštaj provere po zahtevima (student posle predaje, pregled nastavnika, proba provere). Stanje nosi leva ivica, ne pozadina; zahtev se
 * otvara animirano i pokazuje stavke sa rečenicom „nađeno“. `dodatak` je mesto ispod stavki (žalba, ručni poeni).
 */
@Component({
  selector: 'app-zahtevi-izvestaj',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (z of zahtevi(); track z.rb) {
      @let ton = tonZahteva(z);
      @let otvoren = otvoreni().has(z.rb);
      <section class="zahtev" [class]="ton" [attr.data-zahtev]="z.rb" [attr.data-ton]="ton">
        <h3>
          <button type="button" [id]="id + '-g-' + z.rb" [attr.aria-expanded]="otvoren" [attr.aria-controls]="id + '-t-' + z.rb"
                  (click)="promeni(z.rb)">
            <span class="znak" [class.pola]="ton === 'deo'" aria-hidden="true">{{ ton === 'deo' ? '' : znak[ton] }}</span>
            <span class="naziv">{{ z.rb }}. {{ z.naziv }}<span class="sr">, {{ tekst[ton] }},</span>
              @if (oznake()[z.rb]; as o) { <span class="oznaka">{{ o }}</span> }
            </span>
            <span class="poeni" data-zahtev-poeni>{{ poeni(vazeci(z)) }} / {{ poeni(z.maxPoena) }}</span>
            <span class="strela" [class.gore]="otvoren" aria-hidden="true">▾</span>
          </button>
        </h3>
        <div class="telo" [class.otvoreno]="otvoren" [id]="id + '-t-' + z.rb" role="region" [attr.aria-labelledby]="id + '-g-' + z.rb"
             [inert]="!otvoren">
          <div class="unutra">
            @if (z.opis) { <p class="opis">{{ z.opis }}</p> }
            @if (ton === 'ceka') { <p class="ceka-tekst" data-ceka-pregled>Čeka pregled nastavnika.</p> }
            @if (z.stanje === 'NEMA_FAJLA' && !z.stavke.length) { <p class="opis">Fajl nije predat.</p> }
            @if (z.stavke.length) {
              <ul>
                @for (s of z.stavke; track $index) {
                  @let ts = tonStavke(s.udeo);
                  <li [class]="ts" [attr.data-stavka-ton]="ts">
                    <span class="znak" [class.pola]="ts === 'deo'" aria-hidden="true">{{ ts === 'deo' ? '' : znak[ts] }}</span>
                    <div>
                      <p class="stavka-naziv">{{ s.naziv }}<span class="sr"> ({{ tekst[ts] }})</span></p>
                      @if (s.nadjeno) { <p class="nadjeno">{{ s.nadjeno }}</p> }
                      @for (p of s.primeri ?? []; track $index) { <p class="primer">{{ p }}</p> }
                    </div>
                  </li>
                }
              </ul>
            }
            @if (dodatak(); as d) { <ng-container [ngTemplateOutlet]="d" [ngTemplateOutletContext]="{ $implicit: z }" /> }
          </div>
        </div>
      </section>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .zahtev { --ton: var(--muted); border: 1px solid var(--line); border-left: 4px solid var(--ton); border-radius: var(--radius-sm);
      background: var(--surface); }
    .pun { --ton: var(--ok); }
    .deo { --ton: var(--warn); }
    .nula { --ton: var(--danger); }
    h3 { margin: 0; font-size: 16px; }
    button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 8px 12px; border: 0; border-radius: inherit;
      background: none; color: var(--ink); font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: -3px; }
    .znak { flex: none; width: 1.2em; color: var(--ton); font-weight: 700; text-align: center; }
    /* polukrug crtamo: znak ◐ nema u fontovima aplikacije */
    .znak.pola::before { content: ''; display: inline-block; box-sizing: border-box; width: .8em; height: .8em; border: 2px solid; border-radius: 50%;
      background: linear-gradient(90deg, currentColor 50%, transparent 50%); }
    .naziv { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .oznaka { display: inline-block; margin-left: 6px; padding: 0 8px; border: 1px solid var(--line); border-radius: 999px; font-size: 12px; }
    .poeni { flex: none; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
    .strela { flex: none; transition: transform .2s ease; }
    .strela.gore { transform: rotate(180deg); }
    .telo { display: grid; grid-template-rows: 0fr; visibility: hidden; transition: grid-template-rows .22s ease, visibility .22s; }
    .telo.otvoreno { grid-template-rows: 1fr; visibility: visible; }
    .unutra { display: flex; flex-direction: column; gap: 10px; min-height: 0; overflow: hidden; padding: 0 12px; }
    .otvoreno > .unutra { padding-bottom: 12px; }
    p { margin: 0; overflow-wrap: anywhere; }
    .opis, .primer { color: var(--ink-2); font-size: 14px; }
    .ceka-tekst { font-weight: 600; }
    ul { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
    li { --ton: var(--muted); display: flex; gap: 8px; }
    li.pun { --ton: var(--ok); }
    li.deo { --ton: var(--warn); }
    li.nula { --ton: var(--danger); }
    .stavka-naziv { font-weight: 500; }
    .nadjeno { font-size: 14px; }
    .primer { padding-left: 10px; border-left: 2px solid var(--line); font-style: italic; }
    @media (prefers-reduced-motion: reduce) { .telo, .strela { transition: none; } }
  `,
})
export class ZahteviIzvestaj {
  readonly zahtevi = input.required<readonly ZahtevNalaza[]>();
  readonly dodatak = input<TemplateRef<{ $implicit: ZahtevNalaza }> | null>(null);
  /** Kratka oznaka uz naziv po rednom broju zahteva (npr. „žalba“). */
  readonly oznake = input<Record<number, string>>({});
  /** Promena otvara početni zahtev iznova (drugi student, drugi test); osvežavanje istog ne dira šta je otvoreno. */
  readonly kljuc = input<unknown>(null);
  /** Zahtev koji se otvara spolja (npr. „sledeća žalba“). */
  readonly otvori = input<number | null>(null);

  protected readonly id = `izvestaj-${++brojac}`;
  protected readonly otvoreni = signal<ReadonlySet<number>>(new Set());
  protected readonly znak = ZNAK_TONA;
  protected readonly tekst = TEKST_TONA;
  protected readonly poeni = poeniTekst;
  protected readonly vazeci = vazeciPoeni;
  protected readonly tonZahteva = tonZahteva;
  protected readonly tonStavke = tonStavke;
  private readonly ima = computed(() => this.zahtevi().length > 0);

  constructor() {
    effect(() => {
      this.kljuc();
      const spolja = this.otvori();
      if (!this.ima()) return;
      const rb = spolja ?? untracked(() => prviZaOtvaranje(this.zahtevi()));
      this.otvoreni.set(new Set(rb === null ? [] : [rb]));
    });
  }

  protected promeni(rb: number): void {
    const s = new Set(this.otvoreni());
    if (!s.delete(rb)) s.add(rb);
    this.otvoreni.set(s);
  }
}
