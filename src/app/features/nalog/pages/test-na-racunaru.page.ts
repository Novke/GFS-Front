import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { IspitiStudentaApi } from '../data-access/ispiti/ispiti-studenta.api';
import { UlazIspita } from '../data-access/ispiti/ispiti-studenta.models';
import { tekstUlaza, ULAZ_MS } from '../data-access/ispiti/ispiti-studenta.pravila';
import { NalogApi } from '../data-access/nalog.api';
import { porukaGreske } from '../data-access/nalog.pravila';
import { status } from '../data-access/portal.pravila';
import { SesijaStudenta } from '../data-access/sesija-studenta';
import { TestoviStudentaApi } from '../data-access/testovi-studenta.api';
import { IZBOR_TESTA_MS, NEMA_OTVORENOG_TESTA, testNaRacunaru } from '../data-access/testovi-studenta.pravila';
import { NalogOkvir } from '../ui/nalog-okvir.component';

type Korak = 'ucitavanje' | 'ceka' | 'ispit' | 'greska';

/**
 * Izbor testa na računaru u učionici (`student/test`, 9.12.2026): jedina strana naloga koju vidi sesija RACUNAR (ostale vraća
 * čuvar `samoTestNaRacunaru`). Pita spisak otvorenih testova (`GET testovi`) i odmah prelazi na jedan test
 * (`testNaRacunaru`: započet pa najmanji id sa otvorenim ulazom; kad su svi predati, poslednji predat, zbog rezultata i
 * same odjave); strana testa zatim sama ulazi. Bez otvorenog testa piše {@link NEMA_OTVORENOG_TESTA} i pita na
 * {@link IZBOR_TESTA_MS}, pa ulazi čim nastavnik otvori ulaz. Na strani su samo ime studenta i „Odjavi se“ (vraća na `/r`).
 * Sesija koja nije RACUNAR (telefon) ide na Početnu; bez sesije na `/r`. Zove samo `api/public/nalog/*`.
 * Zakazivanje ispita (spec, odeljak 6): pre spiska testova pita `GET ispiti/ulaz`; telo znači da je student u tuđoj smeni
 * (ili nije na spisku, ili ga je nastavnik odbio): strana piše zašto čeka i pita ponovo na {@link ULAZ_MS} (odbijen
 * tek na dugme); 204 = nastavlja
 * kao pre. Greška tog upita (osim 401) ne zaustavlja test: strana nastavlja na spisak testova.
 */
@Component({
  selector: 'app-test-na-racunaru-page',
  imports: [MatButton, NalogOkvir],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-nalog-okvir naslov="Test na računaru">
      @if (sesija.ja(); as s) {
        <p class="ko" data-prijavljen>Prijavljen: <strong>{{ s.ime }} {{ s.prezime }}</strong> ({{ s.indeks }})</p>
      }
      @switch (korak()) {
        @case ('ucitavanje') {
          <p class="tiho" role="status">Tražim tvoj test…</p>
        }
        @case ('ispit') {
          @if (ulaz(); as u) {
            <div class="okvir-ispita" role="status" data-ulaz-ispita [attr.data-stanje]="u.stanje">
              <p class="cekanje">{{ tekst(u).naslov }}</p>
              <p>{{ tekst(u).tekst }}</p>
            </div>
            @if (u.stanje === 'ODBIJEN') {
              <button mat-stroked-button type="button" class="dugme" (click)="ponovo()" data-ulaz-ponovo>Pokušaj ponovo</button>
            } @else {
              <p class="tiho">Ova strana sama ulazi u test kad te nastavnik pusti.</p>
            }
          }
        }
        @case ('ceka') {
          <p class="cekanje" role="status" data-nema-testa>{{ nemaTesta }}</p>
          <p class="tiho">Ova strana sama ulazi u test kad se ulaz otvori.</p>
        }
        @case ('greska') {
          <p class="poruka" role="alert" data-greska>{{ greska() }}</p>
          <p class="tiho">Pokušavam ponovo…</p>
        }
      }
      <button mat-stroked-button type="button" class="dugme" [disabled]="odjavljuje()" (click)="odjavi()" data-racunar-odjavi>
        Odjavi se
      </button>
    </app-nalog-okvir>
  `,
  styles: `
    .ko { margin: 0 0 12px; }
    .cekanje { margin: 0 0 8px; font-size: 18px; font-weight: 600; }
    .tiho { margin: 8px 0; color: var(--ink-2); }
    .dugme { width: 100%; min-height: 48px; margin-top: 16px; }
    .okvir-ispita { margin: 0 0 8px; padding: 12px 16px; border: 2px solid var(--warn); border-radius: var(--radius); }
    .okvir-ispita[data-stanje='ODBIJEN'] { border-color: var(--danger); }
    .okvir-ispita p { margin: 0 0 6px; }
    .poruka { margin: 0 0 12px; padding: 12px 16px; border: 1px solid var(--danger); border-radius: var(--radius-sm); background: var(--danger-soft); }
  `,
})
export class TestNaRacunaruPage {
  private readonly api = inject(TestoviStudentaApi);
  private readonly ispiti = inject(IspitiStudentaApi);
  private readonly nalog = inject(NalogApi);
  protected readonly sesija = inject(SesijaStudenta);
  private readonly router = inject(Router);

  protected readonly nemaTesta = NEMA_OTVORENOG_TESTA;
  protected readonly korak = signal<Korak>('ucitavanje');
  protected readonly greska = signal<string | null>(null);
  protected readonly odjavljuje = signal(false);
  protected readonly ulaz = signal<UlazIspita | null>(null);
  protected readonly tekst = tekstUlaza;

  private zahtev?: Subscription;
  private tajmer: ReturnType<typeof setTimeout> | null = null;
  private gotovo = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stani());
    if (this.sesija.ja()) {
      this.proveriNacin();
      return;
    }
    this.zahtev = this.nalog.ja().subscribe({
      next: ja => {
        this.sesija.ja.set(ja);
        this.proveriNacin();
      },
      error: (e: unknown) => this.greskaUpita(e),
    });
  }

  protected odjavi(): void {
    if (this.odjavljuje()) return;
    this.odjavljuje.set(true);
    this.stani();
    const kraj = () => {
      this.sesija.ja.set(null);
      this.sesija.oznaciRacunar(false);
      void this.router.navigateByUrl('r', { replaceUrl: true });
    };
    this.nalog.odjavi().subscribe({ next: kraj, error: kraj });
  }

  /** Odbijen student traži ulaz ponovo (ili je u međuvremenu počela njegova smena). */
  protected ponovo(): void {
    this.korak.set('ucitavanje');
    this.upit();
  }

  /** Samo računar bira test ovde; telefon (KOD, LTI) ide na svoju Početnu. */
  private proveriNacin(): void {
    if (this.sesija.ja()?.nacin !== 'RACUNAR') {
      // oznaka računara je zastarela (telefonska sesija u ovom pregledaču): skini je, inače bi čuvar vraćao ovde
      this.sesija.oznaciRacunar(false);
      this.idi('student/pocetna');
      return;
    }
    this.sesija.oznaciRacunar(true);
    this.upit();
  }

  /** Prvo ulaz ispita (čeka li student svoju smenu), pa spisak testova. */
  private upit(): void {
    if (this.gotovo) return;
    this.zahtev = this.ispiti.ulaz().subscribe({
      next: u => {
        if (!u) {
          this.ulaz.set(null);
          this.testovi();
          return;
        }
        this.ulaz.set(u);
        this.greska.set(null);
        this.korak.set('ispit');
        // odbijen ne pita sam: čitanje posle pauze pravi nov zahtev, pa bi nastavniku stizao bez kraja
        if (u.stanje !== 'ODBIJEN') this.zakazi(ULAZ_MS);
      },
      error: (e: unknown) => {
        if (status(e) === 401) {
          this.greskaUpita(e);
          return;
        }
        this.ulaz.set(null);
        this.testovi();
      },
    });
  }

  private testovi(): void {
    if (this.gotovo) return;
    this.zahtev = this.api.testovi().subscribe({
      next: lista => {
        const id = testNaRacunaru(lista ?? []);
        if (id !== null) {
          this.idi(`student/test/${id}`);
          return;
        }
        this.greska.set(null);
        this.korak.set('ceka');
        this.zakazi();
      },
      error: (e: unknown) => this.greskaUpita(e),
    });
  }

  private greskaUpita(e: unknown): void {
    if (status(e) === 401) {
      // sesija računara je istekla ili je odjavljena: nazad na prijavu računara
      this.sesija.ja.set(null);
      this.sesija.oznaciRacunar(false);
      this.idi('r');
      return;
    }
    this.greska.set(porukaGreske(e));
    this.korak.set('greska');
    if (this.sesija.ja()?.nacin === 'RACUNAR') {
      this.zakazi();
    } else if (!this.sesija.ja()) {
      // `GET ja` nije uspeo (mreža): pokušaj ponovo, odluka o načinu tek kad ga ima
      this.tajmer = setTimeout(() => {
        this.tajmer = null;
        this.zahtev = this.nalog.ja().subscribe({
          next: ja => {
            this.sesija.ja.set(ja);
            this.proveriNacin();
          },
          error: (g: unknown) => this.greskaUpita(g),
        });
      }, IZBOR_TESTA_MS);
    }
  }

  private zakazi(ms = IZBOR_TESTA_MS): void {
    if (this.gotovo) return;
    if (this.tajmer !== null) clearTimeout(this.tajmer);
    this.tajmer = setTimeout(() => {
      this.tajmer = null;
      this.upit();
    }, ms);
  }

  private idi(url: string): void {
    this.stani();
    void this.router.navigateByUrl(url, { replaceUrl: true });
  }

  private stani(): void {
    this.gotovo = true;
    this.zahtev?.unsubscribe();
    if (this.tajmer !== null) {
      clearTimeout(this.tajmer);
      this.tajmer = null;
    }
  }
}
