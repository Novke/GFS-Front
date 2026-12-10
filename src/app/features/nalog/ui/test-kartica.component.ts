import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { VRSTA_UREDJAJA } from '../../../shared/util/vrsta-uredjaja';
import { SesijaStudenta } from '../data-access/sesija-studenta';
import { TestoviStudentaApi } from '../data-access/testovi-studenta.api';
import { TestNaNalogu } from '../data-access/testovi-studenta.models';
import { KARTICA_TESTA_MS, opisFaze } from '../data-access/testovi-studenta.pravila';
import { SkenerQr } from './skener-qr.component';

/**
 * Kartica „Test je otvoren · Uđi“ na Početnoj i tabu Čas (online testovi, plan 6): sama pita `GET api/public/nalog/testovi`
 * na 20 s dok je strana vidljiva (i odmah kad se vrati u prvi plan). Bez otvorenog testa ne crta ništa; greške ćute (sledeći
 * upit redovno). Test „samo na računaru“ (spec 24.2) na uređaju koji nije prijavljen računar nema dugme za ulaz:
 * - na **telefonu** (`VRSTA_UREDJAJA`) uputstvo „Radi se na računaru: otvori gfs.trif.rs/test i skeniraj kod“ i dugme „Skeniraj
 *   QR sa računara“ (skener u aplikaciji, režim `racunar`: prihvata samo QR sa `/test` i vodi na `nalog/racunar/<token>`, pa se
 *   broj potvrđuje u aplikaciji umesto u browseru u koji bi odvela kamera telefona);
 * - na **računaru** (T21, spec 5.4) samo tekst „Test se radi na računaru prijavljenom preko gfs.trif.rs/test.“, bez dugmeta i
 *   skenera (računar u učionici nema kameru): dugme do QR-a daje kartica „Radiš test u učionici?” u ljusci naloga, koja je
 *   na računaru uvek iznad, pa nema dva ista dugmeta.
 *
 * Predat test i dalje ima „Pogledaj“ (rezultat se čita odasvud).
 *
 * Više testova „samo na računaru“ odjednom (npr. zadaci i teorija, 9.12.2026): **jedna** kartica „Testovi na računaru“ sa
 * spiskom i jednim dugmetom za skeniranje (na računaru jednim tekstom), jer QR sa `/test` prijavljuje računar, a ne test
 * (računar zatim sam bira test).
 */
@Component({
  selector: 'app-test-kartica',
  imports: [RouterLink, SkenerQr],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let rac = naRacunaru();
    @if (rac.length) {
      <!-- QR prijavljuje računar, ne test: jedno dugme za sve testove koji se rade na računaru -->
      <section class="tk" aria-labelledby="test-kartica-racunar" data-test-kartica [attr.data-test-id]="rac[0].testId" data-test-racunar-kartica>
        <p class="tk-oznaka">{{ rac.length === 1 ? opis(rac[0]) : 'Testovi na računaru' }}</p>
        <h2 class="tk-naslov" id="test-kartica-racunar">{{ nazivi(rac) }}</h2>
        @if (rac.length === 1) {
          <p class="tk-opis">{{ rac[0].predmet }} · {{ rac[0].trajanjeMin }} min</p>
        } @else {
          <ul class="tk-spisak">
            @for (t of rac; track t.testId) {
              <li [attr.data-test-stavka]="t.testId">{{ t.naziv }} · {{ t.trajanjeMin }} min · {{ opis(t) }}</li>
            }
          </ul>
        }
        @if (telefon) {
          <p class="tk-racunar" data-test-racunar>Radi se na računaru: otvori <strong>{{ adresaTesta }}</strong> i skeniraj kod.@if (rac.length > 1) { Jedna prijava je za sve testove.}</p>
          <div class="tk-skener" data-test-skener><app-skener-qr rezim="racunar" /></div>
        } @else if (rac.length === 1) {
          <p class="tk-racunar" data-samo-racunar-tekst>Test se radi na računaru prijavljenom preko {{ adresaTesta }}.</p>
        } @else {
          <p class="tk-racunar" data-samo-racunar-tekst>Testovi se rade na računaru prijavljenom preko {{ adresaTesta }}. Jedna prijava je za sve testove.</p>
        }
      </section>
    }
    @for (t of ostali(); track t.testId) {
      <section class="tk" [attr.aria-labelledby]="'test-kartica-' + t.testId" data-test-kartica [attr.data-test-id]="t.testId">
        <p class="tk-oznaka">{{ opis(t) }}</p>
        <h2 class="tk-naslov" [id]="'test-kartica-' + t.testId">{{ t.naziv }}</h2>
        <p class="tk-opis">{{ t.predmet }} · {{ t.trajanjeMin }} min</p>
        <div class="tk-dno">
          <a class="tk-dugme" [routerLink]="['/nalog/test', t.testId]" data-test-udji>
            {{ t.faza === 'ULAZ' ? 'Uđi' : t.faza === 'PREDATO' ? 'Pogledaj' : 'Nastavi' }}
          </a>
        </div>
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .tk { margin: 0 0 16px; padding: 14px 16px; border: 2px solid var(--primary); border-radius: var(--radius-sm); background: var(--primary-soft); }
    .tk-oznaka { margin: 0 0 4px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--primary); }
    .tk-naslov { margin: 0 0 4px; font-size: 17px; overflow-wrap: anywhere; }
    .tk-opis { margin: 0; font-size: 14px; color: var(--ink-2); }
    .tk-racunar { margin: 10px 0 0; font-size: 15px; overflow-wrap: anywhere; }
    .tk-spisak { margin: 6px 0 0; padding-left: 20px; font-size: 14px; color: var(--ink-2); }
    .tk-skener { margin-top: 10px; }
    .tk-dno { display: flex; justify-content: flex-end; margin-top: 10px; }
    .tk-dugme { display: inline-flex; align-items: center; min-height: 44px; padding: 0 20px; border-radius: 999px; background: var(--primary);
      color: var(--primary-ink); font-weight: 700; text-decoration: none; }
    .tk-dugme:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  `,
})
export class TestKarticaComponent {
  private readonly api = inject(TestoviStudentaApi);
  private readonly dokument = inject(DOCUMENT);
  protected readonly sesija = inject(SesijaStudenta);
  /** Telefon dobija uputstvo i skener; računar samo tekst (T21, spec 5.4). */
  protected readonly telefon = inject(VRSTA_UREDJAJA) === 'telefon';
  /** `gfs.trif.rs/test` na produ, `gfs.dev.trif.rs/test` na stejdžingu: adresa iz ovog prozora, bez šeme. */
  protected readonly adresaTesta = new URL('test', this.dokument.baseURI).href.replace(/^https?:\/\//u, '');
  protected readonly testovi = signal<TestNaNalogu[]>([]);
  protected readonly opis = (t: TestNaNalogu) => (t.faza === 'ULAZ' ? 'Test je otvoren' : opisFaze(t.faza));
  protected readonly nazivi = (l: readonly TestNaNalogu[]) => l.map(t => t.naziv).join(', ');
  /**
   * Testovi koje ovaj uređaj ne otvara jer se rade na računaru prijavljenom preko `/test`: jedna kartica, na telefonu sa jednim
   * skeniranjem, na računaru samo tekst (isti uslov, razlikuje se samo sadržaj kartice).
   */
  protected readonly naRacunaru = computed(() => this.testovi().filter(t => this.seRadiNaRacunaru(t)));
  protected readonly ostali = computed(() => this.testovi().filter(t => !this.seRadiNaRacunaru(t)));
  private seRadiNaRacunaru(t: TestNaNalogu): boolean {
    return t.samoRacunar && t.faza !== 'PREDATO' && !this.sesija.racunar();
  }
  private zahtev: Subscription | null = null;

  constructor() {
    const upit = () => {
      if (this.dokument.visibilityState === 'hidden' || (this.zahtev && !this.zahtev.closed)) return;
      this.zahtev = this.api.testovi().subscribe({
        next: l => this.testovi.set((l ?? []).filter(t => t.faza !== 'ZAVRSEN')),
        error: () => undefined,
      });
    };
    const slusalac = () => upit();
    const tajmer = setInterval(upit, KARTICA_TESTA_MS);
    this.dokument.addEventListener('visibilitychange', slusalac);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tajmer);
      this.dokument.removeEventListener('visibilitychange', slusalac);
      this.zahtev?.unsubscribe();
    });
    upit();
  }
}
