import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { bezProtokola, kodSaRazmakom } from './format';
import { QrKodComponent } from './qr-kod.component';

const MAKS_IMENA = 60;

/**
 * QR čekiranja na tabli izvođenja sa predavanja (`IzvodjenjeStore.cekiranjeQr`): broj čekiranih (bez imena) i datum
 * predavanja kad nije današnje (`14. 10.`, inače `null`).
 */
export interface CekiranjeQr {
  broj: number;
  datum: string | null;
  /** Server je odgovorio bez tokena (predavanje završeno dok izvođenje traje): QR-a više nema. */
  zatvoreno?: boolean;
}

/** Tekst na mestu QR-a dok ga nema: tokena još nema, ili ga više neće biti (predavanje je završeno). */
export const tekstBezQr = (c: CekiranjeQr): string => (c.zatvoreno ? 'Predavanje je završeno.' : 'Učitavam QR…');

/** Glavni red pored QR-a čekiranja: poziv na skeniranje, a kad je predavanje završeno, da čekiranja više nema. */
export const pozivCekiranja = (c: CekiranjeQr): string =>
  (c.zatvoreno ? 'Čekiranje je zatvoreno' : 'Skeniraj QR telefonom da potvrdiš prisustvo');

/** Imena za čekaonicu: najnovija prva, najviše `maks`; `jos` = koliko prijavljenih nije prikazano. */
export function imenaZaPrikaz(imena: readonly string[], broj: number, maks = MAKS_IMENA): { imena: string[]; jos: number } {
  const prikaz = imena.slice(-maks).reverse();
  return { imena: prikaz, jos: Math.max(imena.length, broj) - prikaz.length };
}

/**
 * Čekaonica (spec 2.2, 6.4) na 16:9 platnu: veliki QR, link bez protokola, kod u krupnim ciframa, broj i imena
 * prijavljenih. `imena` su u redosledu prijave (najstarije prvo). Širinu određuje roditelj.
 *
 * Izvođenje sa predavanja (`cekiranje` zadat, spec ekrana predavanja) ima jedan QR, čekiranje: veći QR, „Skeniraj QR
 * telefonom da potvrdiš prisustvo”, „Čekirano: N” i broj učesnika prezentacije, bez linka `/uzivo` i bez koda (gost tu ne
 * ulazi, a student ulazi kroz čekiranje). Dok tokena nema (`qr` prazan) mesto za QR stoji prazno uz „Učitavam QR…”, a kad ga
 * server više ne daje (`zatvoreno`, predavanje završeno) uz „Čekiranje je zatvoreno” i „Predavanje je završeno.” na mestu QR-a.
 */
@Component({
  selector: 'app-prijava-ekran',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [QrKodComponent],
  host: { class: 'uz-okvir' },
  styles: `
    .uz-prijava--cekiranje .uz-prijava-qr { width: 36cqw; }
    .uz-prijava-qr-mesto { position: relative; }
    .uz-prijava-ucitava { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; color: var(--muted);
      font-size: 2.2cqw; }
    .uz-prijava-ucitava[data-zatvoreno] { color: var(--ink); font-size: 3.2cqw; font-weight: 600; }
    .uz-prijava--cekiranje .uz-prijava-poziv--glavni { color: var(--ink); font-size: 3.4cqw; font-weight: 700; line-height: 1.15; }
    .uz-prijava-cekirano { margin: 1.6cqw 0 0; font-size: 3.2cqw; font-weight: 600; }
    .uz-prijava-cekirano strong { color: var(--primary); font-size: 7cqw; font-variant-numeric: tabular-nums; }
    .uz-prijava-datum { margin: 1.2cqw 0 0; padding: 0.8cqw 1.2cqw; border: 0.25cqw solid currentColor; border-radius: 0.8cqw;
      color: var(--warn); font-size: 2.2cqw; font-weight: 600; }
  `,
  template: `
    <section class="uz-platno uz-prijava" [class.uz-prijava--cekiranje]="!!cekiranje()"
             [attr.aria-label]="cekiranje() ? 'Čekiranje' : 'Prijava učesnika'">
      @if (cekiranje(); as c) {
        <div class="uz-prijava-qr uz-prijava-qr-mesto">
          <app-qr-kod [tekst]="qr()" [velicina]="900" />
          @if (!qr()) { <p class="uz-prijava-ucitava" role="status" [attr.data-zatvoreno]="c.zatvoreno ? '' : null">{{ bezQr(c) }}</p> }
        </div>
        <div class="uz-prijava-info" data-cekiranje>
          <p class="uz-prijava-poziv uz-prijava-poziv--glavni">{{ poziv(c) }}</p>
          <p class="uz-prijava-cekirano" data-cekirano>Čekirano: <strong>{{ c.broj }}</strong></p>
          @if (c.datum) {
            <p class="uz-prijava-datum" role="alert" data-drugi-datum>Ovo predavanje je od {{ c.datum }} Da li si hteo novo predavanje?</p>
          }
          <p class="uz-prijava-broj">
            @if (ukupno() > 0) { U prezentaciji: <strong>{{ ukupno() }}</strong> } @else { Čekamo prve učesnike… }
          </p>
        </div>
      } @else {
        <app-qr-kod class="uz-prijava-qr" [tekst]="qr() || link()" [velicina]="720" />
        <div class="uz-prijava-info">
          <p class="uz-prijava-poziv">Skeniraj QR kod ili otvori</p>
          <p class="uz-prijava-link">{{ linkPrikaz() }}</p>
          <p class="uz-prijava-poziv">Kod</p>
          <p class="uz-prijava-kod" [attr.aria-label]="'Kod ' + kod().split('').join(' ')">{{ kodPrikaz() }}</p>
          <p class="uz-prijava-broj">
            @if (ukupno() > 0) { Prijavljeno: <strong>{{ ukupno() }}</strong> } @else { Čekamo prve učesnike… }
          </p>
        </div>
      }
      @if (prikaz().imena.length) {
        <ul class="uz-prijava-imena" aria-label="Prijavljeni">
          @for (ime of prikaz().imena; track ime) { <li class="uz-cip">{{ ime }}</li> }
          @if (prikaz().jos > 0) { <li class="uz-cip uz-cip--jos">+{{ prikaz().jos }}</li> }
        </ul>
      }
    </section>
  `,
})
export class PrijavaEkranComponent {
  readonly kod = input.required<string>();
  /** Pun link za prijavu (`<origin><base>uzivo/<kod>`): tekst ispod QR-a, i sadržaj QR-a kad `qr` nije zadat. */
  readonly link = input.required<string>();
  /**
   * Sadržaj QR-a kad nije `link`. Uz `cekiranje` je to uvek link čekiranja (menja se na 10 s), a prazan znači da tokena još
   * nema (nikad `link`).
   */
  readonly qr = input<string>('');
  /** Izvođenje sa predavanja: jedan QR, čekiranje (`null` = ulaz kodom, kao pre). */
  readonly cekiranje = input<CekiranjeQr | null>(null);
  readonly imena = input<readonly string[]>([]);
  readonly broj = input<number>(0);

  protected readonly bezQr = tekstBezQr;
  protected readonly poziv = pozivCekiranja;
  protected readonly linkPrikaz = computed(() => bezProtokola(this.link()));
  protected readonly kodPrikaz = computed(() => kodSaRazmakom(this.kod()));
  protected readonly ukupno = computed(() => Math.max(this.broj(), this.imena().length));
  protected readonly prikaz = computed(() => imenaZaPrikaz(this.imena(), this.broj()));
}
