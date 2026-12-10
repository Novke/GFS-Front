import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { VRSTA_UREDJAJA } from '../../../shared/util/vrsta-uredjaja';
import { PrelazNaRacunar } from '../data-access/prelaz-na-racunar';
import { SkenerQr } from './skener-qr.component';

/**
 * Strana testa na 403 „Test se radi na računaru u učionici.” (T21, spec 5.5). Strana testa (`nalog/test/:id`) nije u ljusci
 * naloga, pa nema karticu „Radiš test u učionici?”; ova komponenta je njeno jedino dugme do QR-a:
 * - **računar** (`VRSTA_UREDJAJA`): „Prijavi ovaj računar” = {@link PrelazNaRacunar.pokreni} (odjava samo ovog pregledača, pa
 *   `/test`, gde računar bez sesije odmah dobija QR); pregledač može da drži tuđu zaostalu sesiju, pa se u njoj nikad ne nastavlja;
 * - **telefon**: uputstvo „Na računaru otvori gfs.trif.rs/test …” (adresa iz `baseURI`, na stejdžingu `gfs.dev.trif.rs/test`) i
 *   skener u režimu `racunar` (QR sa `/test` vodi na `nalog/racunar/<token>`); telefon se ne odjavljuje.
 *
 * Bez ulaza i bez HTTP-a (odjavu radi servis).
 */
@Component({
  selector: 'app-prijavi-racunar',
  imports: [SkenerQr],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (telefon) {
      <p class="pr-tekst" data-racunar-uputstvo>Na računaru otvori <strong>{{ adresaTesta }}</strong> i skeniraj QR ovim telefonom.</p>
      <app-skener-qr rezim="racunar" />
    } @else {
      <button type="button" class="pr-dugme" (click)="prelaz.pokreni()" data-prijavi-ovaj-racunar>Prijavi ovaj računar</button>
      <p class="pr-sitno">Odjavljuje se samo ovaj pregledač; telefon ostaje prijavljen.</p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
    .pr-tekst { margin: 0; font-size: 16px; overflow-wrap: anywhere; }
    .pr-tekst strong { font-family: var(--font-mono); }
    .pr-dugme { display: inline-flex; align-items: center; min-height: 48px; padding: 0 20px; border: 1px solid var(--primary);
      border-radius: 8px; background: var(--primary); color: var(--primary-ink); font: inherit; font-weight: 600; cursor: pointer; }
    .pr-dugme:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .pr-sitno { margin: 0; font-size: 13px; line-height: 1.35; color: var(--ink-2); }
  `,
})
export class PrijaviRacunar {
  protected readonly prelaz = inject(PrelazNaRacunar);
  /** Telefon dobija uputstvo i skener; računar dugme (spec 5.5). */
  protected readonly telefon = inject(VRSTA_UREDJAJA) === 'telefon';
  /** `gfs.trif.rs/test` na produ, `gfs.dev.trif.rs/test` na stejdžingu: adresa iz ovog prozora, bez šeme (kao `test-kartica`). */
  protected readonly adresaTesta = new URL('test', inject(DOCUMENT).baseURI).href.replace(/^https?:\/\//u, '');
}
