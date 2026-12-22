import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { FajlPolaganja, VrstaPredatog } from '../../data-access/fajl-test/fajl-test.models';
import { kljucKvacica, KRAJ_BLIZU_MS, PORUKA_KRAJ_BLIZU } from '../../data-access/fajl-test/fajl-test.pravila';
import { RadSaFajlomStore } from '../../data-access/fajl-test/rad-sa-fajlom.store';
import { PolaganjeStudenta } from '../../data-access/testovi-studenta.models';
import { vremeIzIso } from '../../data-access/testovi-studenta.pravila';
import { Otpremanje } from './otpremanje.component';
import { UputstvoZahtevi } from './uputstvo-zahtevi.component';

/**
 * Rad na testu sa fajlom (spec 7.2): levo uputstvo i zahtevi, desno četiri koraka (preuzmi, uredi u Wordu, otpremi, predaj). Student mora u
 * Word, pa napuštanje prozora ovde nije ni prekršaj ni upozorenje. Potvrdu predaje i samu predaju radi strana testa.
 */
@Component({
  selector: 'app-rad-sa-fajlom',
  imports: [Otpremanje, UputstvoZahtevi],
  providers: [RadSaFajlomStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // fajl ispušten pored zone: pregledač bi ga otvorio umesto testa
    '(document:dragover)': '$event.preventDefault()',
    '(document:drop)': '$event.preventDefault()',
    '(window:beforeunload)': 'preIzlaska($event)',
  },
  template: `
    @let f = fajl();
    <div role="status" aria-live="polite">
      @if (krajBlizu()) { <p class="traka" data-kraj-blizu>{{ porukaKraja }}</p> }
    </div>
    <div class="rad">
      <div class="levo" tabindex="0" role="region" aria-label="Uputstvo i zahtevi">
        <app-uputstvo-zahtevi [fajl]="f" [kljuc]="kljuc()" />
      </div>
      <ol class="koraci" aria-label="Koraci">
        <li [class.gotov]="f.preuzet" data-korak="1">
          <span class="broj" aria-hidden="true">{{ f.preuzet ? '✓' : 1 }}</span>
          <div class="sadrzaj">
            <h2>Preuzmi fajl</h2>
            <button type="button" class="dugme" [class.glavno]="!f.preuzet" [disabled]="store.preuzima() || blokirano()"
                    (click)="store.preuzmi(testId())" data-preuzmi>
              {{ store.preuzima() ? 'Preuzimam…' : f.preuzet ? 'Preuzmi ponovo' : 'Preuzmi fajl' }}
            </button>
            @if (f.preuzet) { <p class="tiho" data-preuzeto>preuzeto {{ vreme(f.preuzet) }}</p> }
            <div role="status">@if (store.porukaPreuzimanja(); as t) { <p class="tiho" data-poruka-preuzimanja>{{ t }}</p> }</div>
            @if (store.greskaPreuzimanja(); as g) { <p class="greska" role="alert" data-greska-preuzimanja>{{ g }}</p> }
          </div>
        </li>
        <li data-korak="2">
          <span class="broj" aria-hidden="true">2</span>
          <div class="sadrzaj">
            <h2>Uredi ga u Wordu</h2>
            <p>Klikni <b>Enable Editing</b>, pa radi. Čuvaj sa <b>Ctrl + S</b>.</p>
          </div>
        </li>
        <li [class.gotov]="f.docx" data-korak="3">
          <span class="broj" aria-hidden="true">{{ f.docx ? '✓' : 3 }}</span>
          <div class="sadrzaj">
            <h2>Otpremi fajl</h2>
            <p class="tiho">Možeš više puta; važi poslednji.</p>
            <app-otpremanje vrsta="DOCX" [primljen]="f.docx" [salje]="store.salje() === 'DOCX'" [napredak]="store.napredak()"
                            [glavno]="!!f.preuzet && !f.docx" [iskljuceno]="store.salje() !== null || blokirano()"
                            [greska]="tekst(store.greska(), 'DOCX')" [upozorenje]="tekst(store.upozorenje(), 'DOCX')"
                            [mozePonovo]="store.neposlato()?.vrsta === 'DOCX'" (izbor)="otpremi('DOCX', $event)"
                            (ponovi)="store.ponovi(testId())" />
            @if (f.traziPdf) {
              <h3>Otpremi PDF (File → Save As → PDF)</h3>
              <app-otpremanje vrsta="PDF" [primljen]="f.pdf" [salje]="store.salje() === 'PDF'" [napredak]="store.napredak()"
                              [iskljuceno]="store.salje() !== null || blokirano()" [greska]="tekst(store.greska(), 'PDF')"
                              [upozorenje]="tekst(store.upozorenje(), 'PDF')" [mozePonovo]="store.neposlato()?.vrsta === 'PDF'"
                              (izbor)="otpremi('PDF', $event)" (ponovi)="store.ponovi(testId())" />
            }
          </div>
        </li>
        <li data-korak="4">
          <span class="broj" aria-hidden="true">4</span>
          <div class="sadrzaj">
            <h2>Predaj test</h2>
            <button type="button" class="dugme opasno" [disabled]="!f.docx || store.salje() !== null || predaje() || blokirano()"
                    (click)="predaj.emit()" [attr.aria-describedby]="f.docx ? null : 'prvo-otpremi'" data-predaj>Predaj test</button>
            @if (!f.docx) { <p class="tiho" id="prvo-otpremi" data-prvo-otpremi>Prvo otpremi fajl</p> }
          </div>
        </li>
      </ol>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 12px; }
    p, h2, h3 { margin: 0; }
    .traka { padding: 12px 16px; border: 2px solid var(--warn); border-radius: 8px; font-weight: 600; }
    .rad { display: grid; grid-template-columns: minmax(0, 1fr) minmax(320px, 400px); gap: 16px; align-items: start; }
    .levo { box-sizing: border-box; max-height: max(420px, calc(100dvh - 190px)); padding: 20px; overflow: auto; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); }
    .levo:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .koraci { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
    .koraci > li { display: flex; gap: 12px; padding: 10px 14px; border: 1px solid var(--line); border-left: 4px solid var(--line);
      border-radius: var(--radius); background: var(--surface); transition: border-color .2s ease; }
    .koraci > li.gotov { border-left-color: var(--ok); }
    .broj { flex: none; display: grid; place-items: center; width: 30px; height: 30px; border: 2px solid var(--line); border-radius: 50%;
      font-weight: 700; }
    .gotov .broj { border-color: var(--ok); color: var(--ok); }
    .sadrzaj { display: flex; flex: 1; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0; }
    .sadrzaj > app-otpremanje { align-self: stretch; }
    h2 { font-size: 17px; line-height: 30px; }
    h3 { margin-top: 6px; font-size: 15px; }
    .tiho { color: var(--ink-2); font-size: 14px; overflow-wrap: anywhere; }
    .greska { padding: 8px 12px; border: 1px solid var(--danger); border-radius: 8px; }
    .dugme { min-height: 48px; padding: 0 16px; border: 1px solid var(--primary); border-radius: 8px; background: var(--surface);
      color: var(--primary); font: inherit; font-weight: 600; cursor: pointer; }
    .glavno { background: var(--primary); color: var(--primary-ink); }
    .opasno { border-color: var(--danger); background: var(--danger); color: var(--danger-ink); }
    .dugme:disabled { opacity: .6; cursor: default; }
    .dugme:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    @media (max-width: 900px) {
      .rad { grid-template-columns: minmax(0, 1fr); }
      .koraci { position: sticky; top: 0; z-index: 1; order: -1; max-height: 55dvh; overflow: auto; background: var(--bg); }
      .levo { max-height: none; }
    }
  `,
})
export class RadSaFajlom {
  readonly polaganje = input.required<PolaganjeStudenta>();
  readonly fajl = input.required<FajlPolaganja>();
  readonly preostalo = input<number | null>(null);
  readonly predaje = input(false);
  /** Test je na drugom uređaju. */
  readonly blokirano = input(false);
  readonly predaj = output<void>();

  protected readonly store = inject(RadSaFajlomStore);
  protected readonly porukaKraja = PORUKA_KRAJ_BLIZU;
  protected readonly testId = computed(() => this.polaganje().testId);
  protected readonly kljuc = computed(() => kljucKvacica(this.polaganje().testId, this.polaganje().indeks));
  protected readonly krajBlizu = computed(() => (this.preostalo() ?? Infinity) <= KRAJ_BLIZU_MS);
  protected readonly vreme = (iso: string) => vremeIzIso(iso, false);

  protected tekst(p: { vrsta: VrstaPredatog; tekst: string } | null, vrsta: VrstaPredatog): string | null {
    return p?.vrsta === vrsta ? p.tekst : null;
  }

  protected otpremi(vrsta: VrstaPredatog, f: File): void {
    void this.store.otpremi(this.testId(), vrsta, f, this.fajl().maxVelicina);
  }

  /** Zatvaranje taba usred slanja ili sa neposlatim fajlom: pregledač pita. */
  protected preIzlaska(e: BeforeUnloadEvent): void {
    if (this.store.salje() || this.store.neposlato()) e.preventDefault();
  }
}
