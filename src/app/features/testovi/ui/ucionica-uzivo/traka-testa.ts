import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';

import { StatusChip } from '../../../../shared/ui/status-chip';
import { formatDatum } from '../../../../shared/util/datum.pipe';
import { KonzolaTesta } from '../../data-access/online.models';
import { NAZIV_STANJA } from '../../data-access/online.pravila';
import { TestUcionice } from './ucionica-uzivo.model';

const dva = (n: number) => String(n).padStart(2, '0');

/**
 * Traka jednog ponuđenog testa na strani „Učionica uživo“: „Prati“ (uključuje test u mrežu), naziv (vodi na konzolu testa), stanje,
 * brojači iz konzole (ušlo, predalo, čekaju potvrdu, izlazili) i dugmad toka tog testa: Otvori ulaz (uz „Ulazni kod“), Pokreni,
 * Produži svima, Završi smenu. Sama ne zove server: radnje javlja strani, koja ih izvršava istim dijalozima kao konzola.
 */
@Component({
  selector: 'app-traka-testa',
  imports: [MatButton, MatCheckbox, MatIcon, RouterLink, StatusChip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let t = test();
    <div class="traka" [class.iskljucen]="!prati()" [attr.data-traka-testa]="t.testId">
      <mat-checkbox [checked]="prati()" (change)="pracenje.emit($event.checked)" [aria-label]="'Prati u učionici: ' + t.naziv"
                    data-prati>Prati</mat-checkbox>
      <div class="naslov">
        <a [routerLink]="['/testovi', t.testId]" class="naziv" data-naziv-testa>{{ t.naziv }}</a>
        <span class="tiho">{{ kratak() }} · {{ t.predmet }} · {{ t.grupa }}@if (t.datum !== danas()) { · {{ datum(t.datum) }} }</span>
      </div>
      <app-status-chip [tekst]="nazivStanja()" [ton]="t.stanje === 'U_TOKU' ? 'uToku' : t.stanje === 'ZAVRSEN' ? 'ok' : t.stanje === 'ULAZ' ? 'info' : 'neutral'"
                       data-stanje-testa />
      @if (konzola(); as k) {
        @if (prati()) {
          <span class="brojaci" data-brojaci>
            <span>Ušlo {{ k.usli }} · predalo {{ k.predalo }} od {{ k.ukupno }}</span>
            @if (k.potvrdaIdentiteta) { <span [class.upozorenje]="k.cekajuPotvrdu > 0">Čekaju potvrdu: {{ k.cekajuPotvrdu }}</span> }
            <span [class.upozorenje]="izlazili() > 0">Izlazili: {{ izlazili() }}</span>
            @if (t.stanje === 'U_TOKU' && k.najkasnijiRokMs !== null) { <span>Poslednji do {{ satnica(k.najkasnijiRokMs) }}</span> }
          </span>
        }
      }
      @if (kod(); as kod) { <span class="kod" data-ulazni-kod>Ulazni kod: <strong>{{ kod }}</strong></span> }
      <span class="razmak"></span>
      <div class="dugmad">
        @switch (t.stanje) {
          @case ('PRIPREMA') {
            <mat-checkbox [checked]="saKodom()" (change)="saKodom.set($event.checked)" data-sa-kodom>Ulazni kod</mat-checkbox>
            <button matButton="filled" type="button" [disabled]="radi()" (click)="otvoriUlaz.emit(saKodom())" data-otvori-ulaz>
              <mat-icon svgIcon="lock_open" aria-hidden="true" />Otvori ulaz
            </button>
          }
          @case ('ULAZ') {
            <button matButton="filled" type="button" [disabled]="radi()" (click)="pokreni.emit()" data-pokreni>
              <mat-icon svgIcon="play_arrow" aria-hidden="true" />Pokreni
            </button>
          }
          @case ('U_TOKU') {
            <button matButton="outlined" type="button" [disabled]="radi()" (click)="produziSvima.emit()" data-produzi-svima>
              <mat-icon svgIcon="timer" aria-hidden="true" />Produži svima
            </button>
            <button matButton="filled" type="button" class="destruktivno" [disabled]="radi()" (click)="zavrsi.emit()" data-zavrsi-smenu>
              <mat-icon svgIcon="stop_circle" aria-hidden="true" />Završi smenu
            </button>
          }
        }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .traka { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 8px 12px; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); color: var(--ink); }
    .traka.iskljucen { background: transparent; border-style: dashed; }
    .naslov { display: flex; flex-direction: column; min-width: 0; }
    .naziv { color: var(--ink); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
    .naziv:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .tiho { color: var(--ink-2); font-size: 13px; }
    .brojaci { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 14px; }
    .upozorenje { padding: 0 6px; border-radius: 999px; background: var(--warn-soft); font-weight: 600; }
    .kod { font-family: var(--font-mono); }
    .razmak { flex: 1; }
    .dugmad { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .destruktivno { --mat-button-filled-container-color: var(--mat-sys-error); --mat-button-filled-label-text-color: var(--mat-sys-on-error); }
  `,
})
export class TrakaTesta {
  readonly test = input.required<TestUcionice>();
  readonly kratak = input('');
  readonly prati = input(false);
  readonly konzola = input<KonzolaTesta | null>(null);
  /** radnja toka ovog testa je u toku */
  readonly radi = input(false);
  readonly danas = input('');
  readonly pracenje = output<boolean>();
  readonly otvoriUlaz = output<boolean>();
  readonly pokreni = output<void>();
  readonly produziSvima = output<void>();
  readonly zavrsi = output<void>();

  protected readonly saKodom = signal(false);
  protected readonly datum = formatDatum;
  protected readonly nazivStanja = computed(() => NAZIV_STANJA[this.test().stanje]);
  protected readonly izlazili = computed(() => this.konzola()?.studenti.filter(s => s.napustanja > 0).length ?? 0);
  protected readonly kod = computed(() => (this.test().stanje === 'ZAVRSEN' ? null : this.konzola()?.smena.ulazniKod ?? null));

  protected satnica(ms: number): string {
    const d = new Date(ms);
    return `${dva(d.getHours())}:${dva(d.getMinutes())}`;
  }
}
