import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { oznakaDalje, oznakaOtvoriZatvori, oznakaTajmera } from '../data-access/izvodjenje-pravila';
import { NastavnickoStanje, TipKomande } from '../data-access/uzivo.models';
import { pustiFokusPosleKlika } from './precice';
import type { NazivIkone } from '../../../core/layout/icons';

/** `vrednost: null` je smislena za `BROJ_VARIJANTI` i `NIVO` ("kao na slajdu"); server je i inače dobija kao `null`. */
export interface KomandaZahtev { tip: TipKomande; vrednost?: number | null; }

interface Dugme {
  tip: TipKomande; vrednost?: number; oznaka: string; taster: string; ikona: NazivIkone;
  /** `null` = nije prekidač; inače da li je uključen (aria-pressed). */
  ukljuceno: boolean | null; glavno?: boolean;
}

interface Grupa { naslov: string; dugmad: Dugme[]; }

/** Taster kako piše na dugmetu: `Shift+R` -> `⇧R` (uže, staje pored kratke reči); `aria-keyshortcuts` ostaje pun naziv. */
export function prikazTastera(taster: string): string {
  return taster.replace(/^Shift\+/, '⇧');
}

/**
 * Velika dugmad za svaku komandu iz tabele prečica (spec 6.4), sa prečicom u oznaci. Onemogućena su kad server komandu
 * u ovoj fazi ne bi prihvatio (`dozvoljene`, ista pravila kao server); prekidači pokazuju stanje (`aria-pressed`).
 */
@Component({
  selector: 'app-konzola-kontrole',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, MatIconModule],
  host: { class: 'uz-kon-kontrole' },
  // na uključenom prekidaču (svetla podloga) prigušen taster (`.uz-kbd`, opacity 0.75) pada ispod 4.5:1. Dugačak taster
  // (`Space`, `⇧R`) pluta u gornjem desnom uglu oznake: kratka prva reč staje pored njega, duža ide red niže, a ostale reči
  // koriste celu širinu. Tako ne prekriva oznaku, a dugme ne raste više nego ranije (konzola 1366x768 bez skrola).
  styles: `
    .uz-kon-dugme--ukljuceno .uz-kbd { opacity: 1; }
    .uz-kbd--ugao { float: right; margin: 0 0 2px 8px; line-height: 1.2; }
  `,
  template: `
    @for (g of grupe(); track g.naslov) {
      <section class="uz-kon-grupa" [attr.aria-label]="g.naslov">
        <h3 class="uz-kon-grupa-naslov">{{ g.naslov }}</h3>
        <div class="uz-kon-dugmad">
          @for (d of g.dugmad; track $index) {
            @let dug = d.taster.length > 4;
            <button type="button" class="uz-kon-dugme" [class.uz-kon-dugme--glavno]="d.glavno"
                    [class.uz-kon-dugme--ukljuceno]="d.ukljuceno === true"
                    [attr.aria-pressed]="d.ukljuceno === null ? null : d.ukljuceno"
                    [attr.aria-keyshortcuts]="d.taster" [disabled]="!dozvoljene().has(d.tip)"
                    (click)="pustiFokus($event); komanda.emit({ tip: d.tip, vrednost: d.vrednost })">
              <mat-icon aria-hidden="true" [svgIcon]="d.ikona" />
              <span class="uz-kon-dugme-tekst">@if (dug) {<kbd class="uz-kbd uz-kbd--ugao" aria-hidden="true">{{ prikaz(d.taster) }}</kbd>}{{ d.oznaka }}</span>
              @if (!dug) { <kbd class="uz-kbd" aria-hidden="true">{{ d.taster }}</kbd> }
            </button>
          }
        </div>
      </section>
    }
  `,
})
export class KonzolaKontroleComponent {
  readonly stanje = input.required<NastavnickoStanje>();
  readonly dozvoljene = input.required<ReadonlySet<TipKomande>>();
  readonly komanda = output<KomandaZahtev>();

  protected readonly pustiFokus = pustiFokusPosleKlika;
  protected readonly prikaz = prikazTastera;

  protected readonly grupe = computed<Grupa[]>(() => {
    const s = this.stanje();
    const zadatak = s.trenutniSlajd?.tip === 'ZADATAK';
    return [
      {
        naslov: 'Kretanje',
        dugmad: [
          { tip: 'PRETHODNI', oznaka: 'Nazad', taster: '←', ikona: 'arrow_back', ukljuceno: null },
          { tip: 'SLEDECI', oznaka: oznakaDalje(s), taster: '→', ikona: 'arrow_forward', ukljuceno: null, glavno: true },
          { tip: 'IDI_NA', vrednost: -1, oznaka: 'Prijava', taster: 'Home', ikona: 'qr_code_2', ukljuceno: null },
          { tip: 'IDI_NA', vrednost: Math.max(s.brojSlajdova - 1, -1), oznaka: 'Poslednji slajd', taster: 'End', ikona: 'last_page', ukljuceno: null },
        ],
      },
      {
        naslov: 'Pitanje',
        dugmad: [
          { tip: 'OTVORI_ZATVORI', oznaka: oznakaOtvoriZatvori(s), taster: 'O', ikona: s.faza === 'OTVORENO' ? 'lock' : 'lock_open', ukljuceno: null },
          { tip: 'REZULTATI', oznaka: 'Rezultati', taster: 'Space', ikona: 'bar_chart', ukljuceno: s.rezultatiPrikazani },
          { tip: 'TACAN', oznaka: 'Tačan odgovor', taster: 'C', ikona: 'check_circle', ukljuceno: s.tacanPrikazan },
          // rešenje Zadatak runde (prekidač); na pitanju je uvek onemogućeno
          { tip: 'RESENJE', oznaka: 'Rešenje', taster: 'Shift+R', ikona: 'task_alt', ukljuceno: s.zadatak?.resenjePrikazano ?? false },
          { tip: 'RANG_LISTA', oznaka: 'Rang-lista', taster: 'L', ikona: 'leaderboard', ukljuceno: s.rangListaPrikazana && s.rangPrikaz !== 'PREDAVANJE' },
          { tip: 'RANG_PREDAVANJA', oznaka: 'Rang predavanja', taster: 'Shift+L', ikona: 'leaderboard', ukljuceno: s.rangListaPrikazana && s.rangPrikaz === 'PREDAVANJE' },
          { tip: 'PONOVI', oznaka: zadatak ? 'Ponovi zadatak' : 'Ponovi pitanje', taster: 'R', ikona: 'replay', ukljuceno: null },
          // bez runde na sledeći slajd, preskočeno se ne računa (samo pre otvaranja); ovde i kratko, jer bi novi red ili duža
          // oznaka (dva reda) povećali konzolu preko 768 px na 1366 (e2e uzivo-formule-tekst, konzola 1366)
          { tip: 'PRESKOCI', oznaka: 'Preskoči', taster: 'Shift+→', ikona: 'redo', ukljuceno: null },
        ],
      },
      {
        naslov: 'Tajmer',
        dugmad: [
          { tip: 'TAJMER', oznaka: oznakaTajmera(s), taster: 'T', ikona: oznakaTajmera(s) === 'Pauziraj tajmer' ? 'pause' : 'timer', ukljuceno: null },
          { tip: 'TAJMER_PLUS', oznaka: '+10 s', taster: '+', ikona: 'add', ukljuceno: null },
          { tip: 'TAJMER_MINUS', oznaka: '−10 s', taster: '-', ikona: 'remove', ukljuceno: null },
        ],
      },
      {
        naslov: 'Ekran i telefoni',
        dugmad: [
          { tip: 'TELEFON_PRIKAZ', oznaka: s.telefonPrikaz === 'PITANJE' ? 'Telefon: celo pitanje' : 'Telefon: samo dugmad', taster: 'Shift+M', ikona: 'mobile', ukljuceno: null },
          { tip: 'DETALJI', oznaka: 'Dozvoli „Detalje“', taster: 'Shift+D', ikona: 'description', ukljuceno: s.detaljiDozvoljeni },
          { tip: 'QR', oznaka: 'QR preko ekrana', taster: 'Q', ikona: 'qr_code', ukljuceno: s.qrPrikazan },
          // link za fajlove na tabli (kasnioci); gasi se sam pri promeni slajda, onemogućen kad prezentacija nema fajlova
          { tip: 'FAJLOVI', oznaka: 'Link za fajlove', taster: 'K', ikona: 'download', ukljuceno: !!s.fajlovi && (s.fajloviNaTabli ?? true) },
          { tip: 'EKRAN_CRN', oznaka: 'Crn ekran', taster: 'B', ikona: 'brightness_2', ukljuceno: s.ekran === 'CRN' },
          { tip: 'EKRAN_BEO', oznaka: 'Beo ekran', taster: 'W', ikona: 'brightness_7', ukljuceno: s.ekran === 'BEO' },
        ],
      },
    ];
  });
}
