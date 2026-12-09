import { HttpClient, HttpContext } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, inject, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { LOCAL_ERRORS } from '../../core/api/api-error';
import { API_URL } from '../../core/api/api-url';
import { VRSTA_UREDJAJA } from '../util/vrsta-uredjaja';

/** Odgovor `GET api/public/nalog/test-u-toku` (backend `TestUTokuInfo`): samo da li je test „samo na računaru” u toku. */
export interface TestUTokuInfo {
  naRacunaru: boolean;
}

/** Na koliko se ponovo pita dok je strana vidljiva. */
export const TEST_U_TOKU_MS = 30_000;

/**
 * Kartica „Radiš test u učionici?” (spec „Prijava na računaru” 5.2, prevencija priče 6): student na računaru u učionici koji
 * je ukucao `gfs.trif.rs` (ili otvorio `/nalog`) umesto adrese `/test` dobija adresu i dugme do QR-a, ali samo dok je test
 * „samo na računaru” stvarno u toku.
 *
 * - Na **računaru** (`VRSTA_UREDJAJA`) pita `GET api/public/nalog/test-u-toku` odmah, pa na 30 s; otkucaj se preskače dok je
 *   strana skrivena, a povratak u prvi plan pita odmah. Na telefonu ne šalje ni jedan zahtev.
 * - Greške su tihe (`LOCAL_ERRORS`) i znače `false`: kartica se tada ne crta.
 * - Bez sesije (`uNalogu` false) dugme je link na `/test`. U nalogu (`uNalogu` true) dugme samo emituje `prijavi`, a ljuska
 *   naloga odjavljuje ovaj pregledač i vodi na `/test` (pregledač može da drži tuđu zaostalu sesiju, priča 7).
 *
 * Javne rute je uvoze (`JAVNO_DOZVOLJENO`), pa uvozi samo Angular, Material dugme, rxjs, `core/api/api-url`,
 * `core/api/api-error` i `shared/util/vrsta-uredjaja`, i zove samo `api/public/nalog/test-u-toku`. Ništa iz `features/`.
 */
@Component({
  selector: 'app-test-u-toku-kartica',
  imports: [MatButton, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (naRacunaru()) {
      <section class="tuk" data-test-u-toku aria-labelledby="test-u-toku-naslov">
        <h2 class="tuk-naslov" id="test-u-toku-naslov">Radiš test u učionici? Ovaj računar se prijavljuje samo preko adrese:</h2>
        <div class="tuk-red">
          <p class="tuk-adresa">{{ osnovaAdrese }}<strong>/test</strong></p>
          @if (uNalogu()) {
            <button type="button" matButton="filled" class="tuk-dugme" data-test-u-toku-dugme (click)="prijavi.emit()">
              Prijavi ovaj računar za test
            </button>
          } @else {
            <a matButton="filled" class="tuk-dugme" routerLink="/test" data-test-u-toku-dugme>Prijavi ovaj računar za test</a>
          }
        </div>
        <p class="tuk-sitno">
          {{ uNalogu() ? 'Odjavljuje se samo ovaj pregledač; telefon ostaje prijavljen.' : 'Prijava kodom na ovom računaru ne otvara test.' }}
        </p>
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .tuk { margin: 0 0 16px; padding: 10px 16px; border: 2px solid var(--accent); border-radius: var(--radius); background: var(--warn-soft);
      color: var(--ink); }
    .tuk-naslov { margin: 0 0 8px; font-size: 16px; line-height: 1.3; font-weight: 700; }
    /* Jedan red adrese i dugmeta u sadržaju javnog rasporeda (608 px, unutra 572): adresa 22 px („gfs.dev.trif.rs/test”
       286 px, „localhost:4302/test” 273 px) + razmak 12 + osnova dugmeta 248 (labela 195 + 2 x 24) = 546. Sa 26 px i osnovom
       240 se red prelamao i kartica je imala 180 px umesto najviše ~150 (spec 5.2); osnova ispod 243 px lomi labelu u dva reda. */
    .tuk-red { display: flex; flex-wrap: wrap; align-items: stretch; gap: 8px 12px; }
    .tuk-adresa { display: flex; align-items: center; flex: 0 1 auto; min-width: 0; min-height: 48px; margin: 0; padding: 0 12px;
      border: 1px solid var(--accent); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink);
      font-family: var(--font-mono); font-size: 22px; line-height: 1.1; overflow-wrap: anywhere; }
    .tuk-adresa strong { text-decoration: underline; text-decoration-color: var(--accent); text-decoration-thickness: 3px;
      text-underline-offset: 5px; }
    .tuk-dugme { flex: 1 1 248px; min-height: 48px; font-size: 16px; }
    .tuk-sitno { margin: 6px 0 0; font-size: 13px; line-height: 1.35; color: var(--ink-2); }
  `,
})
export class TestUTokuKartica {
  /** `true` u ljusci naloga: dugme emituje `prijavi` umesto linka na `/test`. */
  readonly uNalogu = input(false);
  /** Klik na „Prijavi ovaj računar za test” u nalogu (ljuska zove `PrelazNaRacunar.pokreni()`). */
  readonly prijavi = output<void>();

  private readonly dokument = inject(DOCUMENT);
  private readonly http = inject(HttpClient);
  /** `gfs.trif.rs/test` na produ, `gfs.dev.trif.rs/test` na stejdžingu: iz ovog prozora, bez šeme (kao `adresaTesta` drugde). */
  private readonly adresa = new URL('test', this.dokument.baseURI).href.replace(/^https?:\/\//u, '');
  /** Adresa bez završnog `/test`, koji se crta istaknuto. */
  protected readonly osnovaAdrese = this.adresa.slice(0, -'/test'.length);
  protected readonly naRacunaru = signal(false);

  private zahtev: Subscription | null = null;

  constructor() {
    if (inject(VRSTA_UREDJAJA) !== 'racunar') {
      return;
    }
    const naVidljivost = () => {
      if (!this.dokument.hidden) {
        this.pitaj();
      }
    };
    const tajmer = setInterval(() => this.pitaj(), TEST_U_TOKU_MS);
    this.dokument.addEventListener('visibilitychange', naVidljivost);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tajmer);
      this.dokument.removeEventListener('visibilitychange', naVidljivost);
      this.zahtev?.unsubscribe();
    });
    this.pitaj();
  }

  /** Jedan upit; preskače se dok je strana skrivena ili dok prethodni još čeka odgovor. */
  private pitaj(): void {
    if (this.dokument.hidden || (this.zahtev && !this.zahtev.closed)) {
      return;
    }
    this.zahtev = this.http
      .get<TestUTokuInfo>(`${API_URL}/public/nalog/test-u-toku`, { context: new HttpContext().set(LOCAL_ERRORS, true) })
      .subscribe({
        next: odgovor => this.naRacunaru.set(odgovor?.naRacunaru === true),
        error: () => this.naRacunaru.set(false),
      });
  }
}
