import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

import { IzgledKartice, MERA_IKONICE, izgledKartice, tekstCipaIdentiteta } from './izgled-kartice';
import { MeraTeksta } from './mera-teksta';
import { KarticaPodaci, RedKartice } from './tekstovi-kartice';

/**
 * Kompaktna kartica mesta (spec 8.4, 8.6): glava prikačena za vrh (ugao, ime, indeks i grupa), testovi prikačeni za dno. Šta se
 * vidi i koliko je veliko računa `izgledKartice` iz veličine ćelije (pozivalac je meri jednim `ResizeObserver`-om na mreži), pa
 * komponenta ne čita DOM. Domaćin je `.mesto-sadrzaj` (ispunjava ćeliju `div.mesto` sa `position: relative`) i nosi CSS
 * promenljive izgleda. Kartica je `div[role=button]`, a „Potvrdi indeks“ je njen brat (axe `nested-interactive`). Prevlačenje i
 * povratak fokusa posle potvrde rade roditeljske mreže (`[data-mesto] .kartica`).
 */
@Component({
  selector: 'app-kartica-mesta',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mesto-sadrzaj', '[style]': 'promenljive()' },
  template: `
    @let z = izgled();
    @let p = podaci();
    <div class="kartica" [class]="'k' + z.korak + ' n' + z.nivo" [class.van]="p.van" [class.dugo]="p.dugoNapolju && !p.van"
         role="button" tabindex="0" [attr.aria-label]="oznakaKartice()" [attr.draggable]="prevlaciva() ? 'true' : null"
         (click)="otvori.emit()" (keydown.enter)="tipka($event)" (keydown.space)="tipka($event)">
      @if (z.korak <= 2) {
        <div class="ugao">
          @if (z.sporedno && z.ugao <= 4) {
            <span class="klupa" data-t data-sporedno>{{ z.ugao <= 2 ? p.klupa : p.klupaKratko }}</span>
          }
          @if (p.jos) { <span class="jos" data-t>+{{ p.jos }}</span> }
          <span class="razmak"></span>
          @if (z.dugme) {
            <span class="rezerva"></span>
          } @else if (p.identitet === 'potvrdjen') {
            <span class="identitet potvrdjen" data-t>✓@if (z.ugao === 1 && z.sporedno && p.potvrdjenU) {<span class="vreme" data-sporedno> {{ p.potvrdjenU }}</span>}</span>
          } @else if (p.identitet === 'ceka') {
            @if (z.ugao <= 3) {
              <span class="identitet ceka" data-t>nije potvrđen</span>
            } @else {
              <span class="identitet ceka" data-t title="indeks nije potvrđen"><span class="uzvik" aria-hidden="true">!</span><span class="sr-only">indeks nije potvrđen</span></span>
            }
          }
        </div>
      }
      <strong class="ime" data-t data-ime>{{ p.ime }}</strong>
      @if (z.korak <= 4) {
        <span class="indeks-red" data-t><span class="indeks-tekst">{{ indeksGrupa() }}</span>@if (z.korak >= 3) {
          @if (p.jos) { <span class="jos" data-t>+{{ p.jos }}</span> }
          @if (p.identitet === 'potvrdjen') {
            <span class="identitet potvrdjen" data-t>✓</span>
          } @else if (p.identitet === 'ceka') {
            <span class="identitet ceka" data-t title="indeks nije potvrđen"><span aria-hidden="true">!</span><span class="sr-only">indeks nije potvrđen</span></span>
          }
        }</span>
      }
      <div class="testovi">
        @if (z.korak >= 5 && cipIdentiteta(); as t) {
          <div class="red-testa cip-identiteta" data-t [class.ceka]="p.identitet === 'ceka'" [attr.title]="p.identitet === 'ceka' ? 'indeks nije potvrđen' : null">{{ t }}</div>
        }
        @for (red of vidljivi(); track red.testId) {
          @let t = red.nivoi[z.nivo];
          @let skracenoStanje = t.ikonica !== null || (z.nivo >= 1 && t.stanje !== red.pun.stanje);
          <div class="red-testa" [class.radi]="red.radi" data-t data-red>
            <span class="oznaka-testa" [attr.title]="z.nivo >= 2 ? red.pun.oznaka : null"><span [attr.aria-hidden]="z.nivo >= 2 ? 'true' : null">{{ t.oznaka }}</span>@if (z.nivo >= 2) {<span class="sr-only">{{ red.pun.oznaka }}</span>}</span>
            @if (z.korak <= 3 && t.znaci.length) {
              <span class="znaci">
                @for (znak of t.znaci; track $index) {
                  @let pun = red.pun.znaci[$index];
                  @let skraceno = z.nivo >= 1 && znak !== pun;
                  <span class="znak" [class.jak]="t.jak" [attr.title]="skraceno ? pun : null"><span [attr.aria-hidden]="skraceno ? 'true' : null">{{ znak }}</span>@if (skraceno) {<span class="sr-only">{{ pun }}</span>}</span>
                }
              </span>
            }
            <span class="stanje" data-stanje [attr.title]="skracenoStanje ? red.pun.stanje : null">@if (t.ikonica) {
              <mat-icon [svgIcon]="t.ikonica" aria-hidden="true" [style.width.em]="sirinaIkonice()" />
            } @else {<span [attr.aria-hidden]="skracenoStanje ? 'true' : null">{{ t.stanje }}</span>}@if (skracenoStanje) {<span class="sr-only">{{ red.pun.stanje }}</span>}</span>
          </div>
        }
        @if (skrivenih() > 0) {
          <div class="red-testa ostali" data-t>+{{ skrivenih() }}</div>
        }
      </div>
    </div>
    @if (z.dugme) {
      <button type="button" class="potvrdi-indeks" [attr.aria-label]="'Potvrdi indeks: ' + p.imeRecenica" (click)="potvrdiKlik($event)">{{ z.ugao >= 4 ? 'Potvrdi' : 'Potvrdi indeks' }}</button>
    }
  `,
  // Pretpostavke visine i širine iz `izgledKartice` (prored, margine reda, razmaci čipova, ivica 1 px / 3 px i levo 10 px): menjaju se zajedno.
  styles: `
    :host { position: absolute; inset: 0; display: block; font-size: var(--osnova); }
    .kartica { position: absolute; inset: 0; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; padding: var(--pady) var(--padx);
      border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); color: var(--ink); line-height: 1.2; text-align: left; cursor: pointer; }
    .kartica.van { border: 3px solid var(--danger); border-left-width: 10px; background: var(--danger-soft); }
    .kartica.dugo { border-color: var(--warn); background: var(--warn-soft); box-shadow: inset 6px 0 0 var(--warn); }
    .ugao { flex: none; display: flex; align-items: center; gap: .4em; height: var(--ugao); min-width: 0; white-space: nowrap; }
    .klupa, .vreme { font-size: var(--spor); color: var(--ink-2); }
    .jos { font-size: var(--prim); font-weight: 700; }
    .razmak { flex: 1 1 0; min-width: 0; }
    .identitet { flex: none; font-size: var(--prim); }
    .potvrdjen { color: var(--ok); }
    .ceka { padding: 0 .3em; border-radius: 999px; background: var(--warn-soft); color: var(--warn); font-weight: 600; }
    .uzvik { display: inline-block; width: 1.1em; text-align: center; font-weight: 700; }
    .rezerva { flex: none; width: var(--dugme-w); height: 1px; }
    .ime { flex: none; margin-top: var(--gg); font-size: var(--ime); line-height: 1.1; font-weight: 700; text-align: center;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
    .ime:first-child { margin-top: 0; }
    .k1 .ime, .k2 .ime, .k3 .ime, .k4 .ime, .k5 .ime, .k6 .ime { display: block; white-space: nowrap; text-overflow: ellipsis; }
    /* red indeksa izgledKartice ne meri: skraćuje se samo tekst indeksa i grupe, a „+N“ i identitet (S3-S4) ostaju celi (spec 8.4);
       „!“ je tu tekst bez čipa, kao u prototipu */
    .indeks-red { flex: none; display: flex; align-items: center; justify-content: safe center; gap: .3em; min-width: 0; margin-top: var(--gg); font-size: var(--prim);
      white-space: nowrap; overflow: hidden; }
    .indeks-tekst { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .indeks-red .jos { flex: none; }
    .indeks-red .ceka { padding: 0; background: none; }
    .testovi { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; justify-content: safe flex-end; gap: var(--gr); margin-top: var(--gt); }
    .red-testa { flex: 1 1 0; max-height: 2.5em; display: flex; align-items: center; gap: .4em; min-width: 0; font-size: var(--prim); line-height: 1.25;
      padding: .1em .35em; border-left: 3px solid transparent; border-radius: 4px; white-space: nowrap; box-sizing: border-box; }
    .red-testa.radi { border-left-color: var(--primary); background: var(--primary-soft); }
    .oznaka-testa { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
    .n2 .oznaka-testa, .n3 .oznaka-testa { flex: none; }
    .znaci { flex: 0 1 auto; min-width: 0; display: flex; gap: .3em; overflow: hidden; }
    .znak { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; padding: 0 .25em; border-radius: 999px; background: var(--warn-soft); }
    .znak.jak { background: var(--danger); color: var(--danger-ink); font-weight: 700; }
    .stanje { flex: none; margin-left: auto; font-variant-numeric: tabular-nums; }
    .stanje mat-icon { display: inline-block; height: 1em; font-size: inherit; vertical-align: -.125em; }
    .k2 .red-testa, .k3 .red-testa { line-height: 1.15; padding-block: 0; }
    .k2 .testovi, .k3 .testovi { gap: 1px; }
    .k4 .testovi, .k5 .testovi, .k6 .testovi { flex-direction: row; flex-wrap: wrap; align-content: safe flex-end; justify-content: center; gap: 1px 3px; }
    .k4 .red-testa, .k5 .red-testa, .k6 .red-testa { flex: none; max-height: none; line-height: 1.15; padding: 0 .3em; border: 1px solid var(--line); border-radius: 999px; gap: .25em; }
    .cip-identiteta { font-weight: 600; }
    .testovi .cip-identiteta.ceka { border-color: var(--warn); }
    .ostali { font-weight: 700; }
    /* pun tekst za čitač stoji uz levu ivicu kartice, ne na statičnom mestu iza skraćenog teksta, gde bi povećao scrollWidth kartice */
    .kartica .sr-only { left: 0; }
    .potvrdi-indeks { position: absolute; top: var(--pady-b); right: var(--padx-b); height: var(--ugao); width: var(--dugme-w); box-sizing: border-box; padding: 0 .6em;
      font: inherit; font-size: var(--prim); font-weight: 600; border: 0; border-radius: 6px; background: var(--primary); color: var(--primary-ink); white-space: nowrap; cursor: pointer; }
  `,
})
export class KarticaMesta {
  private readonly mera = inject(MeraTeksta);

  readonly podaci = input.required<KarticaPodaci>();
  /** visina i širina ćelije u px */
  readonly visina = input.required<number>();
  readonly sirina = input.required<number>();
  /** najveći broj redova testova na jednoj kartici mreže (ista osnova za sve u punom ekranu) */
  readonly nMax = input.required<number>();
  /** pun ekran: osnova iz veličine ćelije; inače stalne veličine */
  readonly pun = input(false);
  readonly prevlaciva = input(false);

  /** klik, Enter ili Space na kartici: otvori raširenu karticu */
  readonly otvori = output<void>();
  /** klik na „Potvrdi indeks“ */
  readonly potvrdi = output<void>();

  readonly izgled = computed<IzgledKartice>(() => {
    this.mera.verzija();
    return izgledKartice(this.visina(), this.sirina(), this.podaci(), this.nMax(), this.pun(), this.mera.mera);
  });

  protected readonly promenljive = computed(() => {
    const z = this.izgled();
    const px = (v: number) => `${v}px`;
    return {
      '--osnova': px(z.b), '--ime': px(z.ime), '--prim': px(z.prim), '--spor': px(z.spor), '--pady': px(z.padY), '--padx': px(z.padX),
      '--gg': px(z.gG), '--gt': px(z.gT), '--gr': px(z.gR), '--ugao': px(z.ugaoH), '--dugme-w': px(z.dugmeW),
      '--pady-b': px(z.padYDugme), '--padx-b': px(z.padXDugme),
    };
  });

  protected readonly oznakaKartice = computed(() => {
    const p = this.podaci();
    const ceka = p.identitet === 'ceka' ? ', indeks nije potvrđen' : '';
    const van = p.van ? ', sada van testa' : '';
    return `${p.klupa}: ${p.imeRecenica}${ceka}${van}. Otvori detalje`;
  });

  /** „GD123 · grupa A“ na N0-N1, „GD123 · A“ (samo slovo grupe) od N2 */
  protected readonly indeksGrupa = computed(() => {
    const p = this.podaci();
    const grupa = this.izgled().nivo >= 2 ? p.grupa.replace(/^grup[ae]\s+/u, '') : p.grupa;
    return grupa ? `${p.indeks} · ${grupa}` : p.indeks;
  });

  protected readonly cipIdentiteta = computed(() => tekstCipaIdentiteta(this.podaci()));

  protected readonly vidljivi = computed<RedKartice[]>(() => {
    const redovi = this.podaci().redovi;
    const z = this.izgled();
    return z.korak === 6 ? redovi.slice(0, z.vidljivih) : redovi;
  });

  protected readonly skrivenih = computed(() => this.podaci().redovi.length - this.vidljivi().length);

  /** ikonica stanja je široka kao `MERA_IKONICE` (tako je i merena) */
  protected readonly sirinaIkonice = computed(() => {
    this.mera.verzija();
    return this.mera.mera(MERA_IKONICE, 400);
  });

  protected tipka(e: Event): void {
    e.preventDefault();
    this.otvori.emit();
  }

  protected potvrdiKlik(e: Event): void {
    e.stopPropagation();
    this.potvrdi.emit();
  }
}
