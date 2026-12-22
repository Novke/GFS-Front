import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, numberAttribute, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { obrisiKvacice, obrisiNacrteZalbi, porukaBezVezeFajl, tekstPredaje } from '../data-access/fajl-test/fajl-test.pravila';
import { NalogApi } from '../data-access/nalog.api';
import { PolaganjeStore } from '../data-access/polaganje.store';
import { SlikeTesta } from '../data-access/slike-testa';
import { putanjaPrijave } from '../data-access/portal.pravila';
import { SesijaStudenta } from '../data-access/sesija-studenta';
import { TestoviStudentaApi } from '../data-access/testovi-studenta.api';
import { RezultatTestaStudenta } from '../data-access/testovi-studenta.models';
import {
  ariaSata, CEKAONICA_MS, drugiTestZaUlaz, formatPoena, formatSata, IZBOR_TESTA, JOS_TEST_TEKST, josTestNaslov, OSVEZAVANJE_TESTA_MS, popunjenost,
  PORUKA_IZLASKA, porukaBezVeze, POSLE_ROKA_MS, praznaPoljaTekst, preostaloMs, RASIPANJE_OSVEZAVANJA_MS, samaOdjavaKrece, SAMOSTALNA_ODJAVA_MS,
  oznakaSpiska, tekstOznakeSpiska, tekstTrake, udjiSamNaRacunaru, upozoriPosleIzlaska, UPOZORENJE_IZLASKA_MS, vremeIzIso,
  zadatakCekaVezu,
} from '../data-access/testovi-studenta.pravila';
import { OstaliTestovi } from '../ui/ostali-testovi.component';
import { RezultatTesta } from '../ui/rezultat-testa.component';
import { RezultatiDana } from '../ui/rezultati-dana.component';
import { RadSaFajlom } from '../ui/fajl-test/rad-sa-fajlom.component';
import { RezultatFajla } from '../ui/fajl-test/rezultat-fajla.component';
import { IzmenaPolja, TestZadatak } from '../ui/test-zadatak.component';

/** Razmak (px) između polja u fokusu i donje trake („Prethodni“, „Sledeći“, „Predaj test“; N6). */
const RAZMAK_IZNAD_TRAKE = 12;

/**
 * Polaganje online testa (`student/test/:id`, van ljuske tabova, cela širina; spec online testova 11 i 17). Faze sa servera:
 * ULAZ (dugme „Uđi“, ulazni kod kad ga test traži), CEKANJE (čekaonica, pita na 5 s), U_TOKU (spisak zadataka levo, na telefonu
 * traka; zadatak desno; sat od `rokMs` po satu servera; „Predaj“ sa brojem praznih polja), PREDATO i ZAVRSEN. Posle predaje
 * (spec 24.3, 24.4, 24.14): dok nastavnik ne potvrdi indeks ceo ekran „Predato u … · Pozovi nastavnika i pokaži indeks“ (provera
 * na 5 s); zatim rezultat kad ga server dozvoli (`rezultatDostupan`); uz `sledeci` „Sledi: …“ i sam prelaz na ulaz drugog testa.
 * Na RACUNAR sesiji sama odjava 2 min od prikaza rezultata, nikad dok se čeka potvrda ili sledeći test; ručna odjava dok sledi
 * još jedan test traži potvrdu („Imaš još test: …“). Posle predaje strana pita i spisak otvorenih testova (`GET testovi`, na
 * 5 s) i prelazi na započet ili otvoren drugi test i kad `sledeci` servera nudi test bez otvorenog ulaza (9.12.2026).
 *
 * Test u toku na drugom uređaju (409 i na prvo čitanje: nova prijava računara je uvek nov uređaj, drugi računar, telefon):
 * strana nikad nije prazna, nego nudi „Nastavi na ovom računaru“ (`ulaz` sa `preuzmi`; nastavnik vidi promenu uređaja). Meki znaci:
 * `visibilitychange` i `blur` prozora šalju `dogadjaj` (napustio/vratio se). Tokom testa nikakva povratna informacija o tačnosti.
 * Zove samo `api/public/nalog/*` i slike.
 *
 * Zastoj servera (spot prekid mašine): slike svih zadataka su preuzete unapred ({@link SlikeTesta}), student kuca dalje,
 * obaveštenje kaže da se odgovori šalju sami; stanje se čita na ~30 s tokom testa i odmah posle povratka veze, pa sat dobija
 * rok pomeren nadoknadom zastoja (backend `NadoknadaZastoja`) ili produženjem; na 0:00 bez veze strana čita dok server ne odgovori.
 */
@Component({
  selector: 'app-test-page',
  imports: [OstaliTestovi, RadSaFajlom, RezultatFajla, RouterLink, RezultatTesta, RezultatiDana, TestZadatak],
  providers: [PolaganjeStore, SlikeTesta],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:visibilitychange)': 'vidljivost()',
    '(window:blur)': 'napusti()',
    '(window:focus)': 'vrati()',
    '(window:beforeunload)': 'preIzlaska($event)',
    '(window:resize)': 'promenaSirine()',
    '(document:pointerdown)': 'aktivnost()',
    '(document:keydown)': 'aktivnost()',
    '(document:wheel)': 'aktivnost()',
  },
  template: `
    @let p = store.polaganje();
    <div class="strana" [class.siroka]="saFajlom()">
      <header class="vrh" [class.s-obavestenjem]="!!bezVeze()">
        <div class="naslov">
          <p class="nad">{{ p?.predmet ?? 'Online test' }}</p>
          <h1>{{ p?.naziv ?? 'Test' }}</h1>
          @if (p) {
            <p class="ko" data-ko><span class="ko-ime">{{ p.ime }} {{ p.prezime }}</span> · <span class="ko-indeks">{{ p.indeks }}</span>@if (p.grupaTesta) { · grupa {{ p.grupaTesta }} }</p>
          }
        </div>
        <!-- živi region je u zaglavlju uvek (prazan kad nema prekida), da čitač javi tekst koji se upiše -->
        <div class="obavestenje" role="status" aria-live="polite" data-obavestenje>
          @if (bezVeze(); as por) {
            <p class="bez-veze" data-bez-veze><strong>{{ por.naslov }}</strong> {{ por.tekst }}</p>
          }
        </div>
        @if (p?.faza === 'U_TOKU') {
          <div class="satblok">
            <div class="sat" [class.malo]="malo()" role="timer" aria-live="off" [attr.aria-label]="ariaSata(sat(), satStoji())" data-sat>
              {{ sat() }}
            </div>
            @if (satStoji()) { <span class="sat-stoji" data-sat-stoji>sat stoji</span> }
          </div>
        }
      </header>

      @if (store.greska(); as g) {
        <p class="baner greska" role="alert" data-greska>{{ g }}</p>
      }

      @if (store.zakljucano() && (!p || p.faza === 'ULAZ' || p.faza === 'CEKANJE' || p.faza === 'U_TOKU')) {
        <div class="baner upozorenje" role="alert" data-drugi-uredjaj>
          <p>Test je otvoren na drugom uređaju. Ako si to ti (nova prijava ili drugi računar), nastavi ovde: sačuvani odgovori
            ostaju, a nastavnik vidi promenu uređaja.</p>
          <button type="button" class="dugme glavno" [disabled]="salje()" (click)="nastaviOvde()" data-nastavi-ovde>
            {{ naRacunaru() ? 'Nastavi na ovom računaru' : 'Nastavi na ovom uređaju' }}
          </button>
        </div>
      }
      @if (!p) {
        @if (store.ucitava()) { <p class="tiho">Učitavam test…</p> }
        @else if (store.greska()) {
          <p><a routerLink="/student/pocetna" class="dugme">Nazad na nalog</a></p>
        }
      } @else {
        @switch (p.faza) {
          @case ('ULAZ') {
            <section class="kartica" data-ulaz>
              <h2>Ulaz u test</h2>
              <p>Trajanje: {{ trajanje() }} min · najviše {{ poeni(p.maxPoena) }}. Vreme ti teče od ulaska; ako test još nije počeo, od trenutka kad ga nastavnik pokrene.</p>
              <form class="ulaz" (submit)="$event.preventDefault(); udji()">
                @if (trebaKod()) {
                  <label for="ulazni-kod">Ulazni kod sa table</label>
                  <input id="ulazni-kod" class="unos kod" inputmode="numeric" autocomplete="off" maxlength="8"
                         [value]="kod()" (input)="kod.set($any($event.target).value)" data-kod />
                }
                <button type="submit" class="dugme glavno" [disabled]="salje()" data-udji>Uđi u test</button>
              </form>
            </section>
          }
          @case ('CEKANJE') {
            <section class="kartica" data-cekaonica>
              <h2>Čekaonica</h2>
              <p>Ušao si. Test počinje kad ga nastavnik pokrene; ova strana se sama osvežava.</p>
              <p class="tiho">Ne zatvaraj stranu.</p>
            </section>
          }
          @case ('U_TOKU') {
            @if (p.fajl; as f) {
              <app-rad-sa-fajlom [polaganje]="p" [fajl]="f" [preostalo]="preostaloPrikaz()" [predaje]="store.predaje()"
                                 [blokirano]="store.zakljucano()" (predaj)="predajFajl()" />
            } @else {
            <div class="veza" role="status" aria-live="polite">
              @if (izasao()) {
                <div class="baner upozorenje" data-izasao>
                  <p>{{ porukaIzlaska }}</p>
                  <button type="button" class="dugme" (click)="zatvoriIzlazak()" data-izasao-u-redu>U redu</button>
                </div>
              }
            </div>
            @if (store.imaGresku() && !store.zakljucano() && !store.nedostupan()) {
              <p class="baner greska" role="alert" data-nesacuvano>
                Neki odgovori nisu sačuvani. Ne zatvaraj stranu; pokušavam ponovo, a uneto ostaje i ako se strana osveži.
              </p>
            }
            <div class="rad">
              <nav class="spisak" aria-label="Zadaci">
                @for (z of store.zadaciTesta(); track z.zadatakId; let i = $index) {
                  @let st = oznakaZadatka(z.zadatakId);
                  <button type="button" class="stavka" [class.aktivna]="i === izabran()" [attr.aria-current]="i === izabran() ? 'step' : null"
                          [attr.data-stavka]="z.rb" (click)="idiNa(i)">
                    <span class="rb">{{ z.rb }}</span>
                    <span class="sz" [attr.data-popunjenost]="st">{{ tekstOznake(st) }}</span>
                  </button>
                }
              </nav>
              <main class="zadatak" #zadatakEl [style.min-height.px]="najvisiZadatak() || null" [style.--visina-trake]="visinaTrake() + 'px'"
                    (focusin)="iznadTrake($event)">
                @if (trenutni(); as z) {
                  @let s = store.zadaci()[z.zadatakId];
                  <app-test-zadatak [zadatak]="z" [uneto]="s?.uneto ?? {}" [status]="s?.status ?? 'cisto'" [poruka]="s?.poruka ?? null"
                                    [sacuvano]="s?.sacuvano ?? null" [zakljucano]="store.zakljucano()" [nedostupan]="store.nedostupan()" [naRacunaru]="naRacunaru()" [slika]="slike.adresa(z.svgId)"
                                    (izmena)="unesi(z.zadatakId, $event)" />
                }
              </main>
            </div>
            <!-- jedna lepljiva traka: stanje čuvanja levo, kretanje u sredini, „Predaj test“ skroz desno iza crte -->
            <footer class="dno" #dno>
              <span class="tiho">{{ traka() }}</span>
              <div class="kretanje">
                <button type="button" class="dugme" [disabled]="izabran() === 0" (click)="idiNa(izabran() - 1)" data-prethodni>Prethodni</button>
                <button type="button" class="dugme glavno" [disabled]="izabran() >= store.zadaciTesta().length - 1"
                        (click)="idiNa(izabran() + 1)" data-sledeci>Sledeći</button>
              </div>
              <div class="zavrsi">
                <button type="button" class="dugme glavno opasno" [disabled]="store.predaje() || store.zakljucano()" (click)="predaj()" data-predaj>
                  Predaj test
                </button>
              </div>
            </footer>
            }
          }
          @default {
            @if (cekaPotvrdu()) {
              <section class="potvrda" role="status" data-ceka-potvrdu>
                <p class="potvrda-vreme">{{ p.predato ? 'Predato u ' + vreme(p.predato) : 'Test je završen' }}</p>
                <p class="potvrda-ime">{{ p.ime }} {{ p.prezime }}</p>
                <p class="potvrda-indeks" data-indeks>{{ p.indeks }}</p>
                <p class="potvrda-poziv">Pozovi nastavnika i pokaži indeks. Rezultat stiže čim nastavnik potvrdi.</p>
              </section>
            } @else {
              <section class="kartica" [class.siroka]="!!rezultat()?.fajl" data-predato>
                @if (p.predato) { <h2>Predato u {{ vreme(p.predato) }}</h2> } @else { <h2>Test je završen</h2> }
                @if (p.rezultatDostupan) {
                  @if (rezultat(); as r) {
                    @if (r.fajl) {
                      <app-rezultat-fajla [rezultat]="r" (novo)="noviRezultat($event)">
                        <app-rezultati-dana [rezultat]="r" [josTestova]="!!p.sledeci" />
                      </app-rezultat-fajla>
                    } @else {
                      <app-rezultat-testa [rezultat]="r" [saSlikom]="false">
                        <app-rezultati-dana [rezultat]="r" [josTestova]="!!p.sledeci" />
                      </app-rezultat-testa>
                    }
                  } @else {
                    <p class="tiho">Učitavam rezultat…</p>
                  }
                } @else if (saFajlom()) {
                  <p>{{ p.predato ? 'Tvoj fajl je sačuvan.' : 'Vreme je isteklo; važi poslednji fajl koji si otpremio.' }} Rezultate ćeš videti kad ih nastavnik objavi.</p>
                } @else if (p.predato) {
                  <p>Tvoji odgovori su sačuvani. Rezultate ćeš videti kad ih nastavnik objavi.</p>
                } @else {
                  <p>Vreme je isteklo; važe odgovori koji su bili sačuvani. Rezultate ćeš videti kad ih nastavnik objavi.</p>
                }
              </section>
            }
            @if (p.sledeci; as s) {
              <section class="kartica" role="status" data-sledeci>
                @if (s.ulazOtvoren) {
                  <a [routerLink]="['/student/test', s.testId]" [replaceUrl]="true" class="dugme glavno" data-sledeci-test>
                    Sledeći test: {{ s.naziv }}
                  </a>
                } @else {
                  <p class="sledi">Sledi: {{ s.naziv }}. Sačekaj da nastavnik otvori ulaz.</p>
                  <p class="tiho">Ova strana sama prelazi na test kad se ulaz otvori.</p>
                }
              </section>
            } @else if (p.racunar && krajOdjaveSignal() !== null) {
              <p class="tiho" data-sama-odjava>Ovaj računar se sam odjavljuje za {{ odjavaZa() }}.</p>
            }
            <div class="akcije">
              <button type="button" class="dugme" [class.glavno]="!p.sledeci" [disabled]="salje()" (click)="odjaviDugme()" data-odjavi>
                {{ p.racunar ? 'Odjavi se sa ovog računara' : 'Odjavi se sa ovog uređaja' }}
              </button>
              @if (!p.racunar) { <a routerLink="/student/pocetna" class="dugme">Nazad na nalog</a> }
            </div>
          }
        }
        @if (p.racunar && (p.faza === 'CEKANJE' || (p.faza === 'ULAZ' && spisakStigao()))) { <app-ostali-testovi [trenutni]="p.testId" /> }
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .strana { display: flex; flex-direction: column; gap: 16px; max-width: 1100px; margin: 0 auto; padding: 16px; }
    .strana.siroka { max-width: 1600px; }
    /* zaglavlje: naslov levo i sat desno uvek u istom redu; obaveštenje o prekidu je srednja kolona samo kad sve troje staje u
       jedan red (široka strana, viewport od 1084 px), inače svoj red ispod naslova i sata, celom širinom; prazan živi region je van toka */
    .vrh { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 16px;
      padding: 16px 20px; border-radius: var(--radius); background: var(--hero-bg); color: var(--hero-ink); }
    .naslov { grid-column: 1; grid-row: 1; min-width: 0; }
    .obavestenje { grid-column: 1 / -1; grid-row: 2; min-width: 0; }
    .obavestenje:empty { position: absolute; width: 0; height: 0; }
    @media (min-width: 1084px) {
      .vrh.s-obavestenjem { grid-template-columns: minmax(0, 1fr) minmax(0, 540px) auto; }
      .s-obavestenjem .obavestenje { grid-column: 2; grid-row: 1; }
      .s-obavestenjem .satblok { grid-column: 3; }
    }
    .bez-veze { margin: 0; padding: 8px 12px; border: 1px solid var(--warn); border-radius: 8px; background: var(--warn-soft);
      color: var(--ink); font-size: 14px; line-height: 1.3; }
    .bez-veze strong { font-weight: 700; }
    .satblok { grid-column: 2; grid-row: 1; margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
    .sat-stoji { font-size: 12px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
    .nad { margin: 0 0 4px; font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; opacity: .8; }
    h1 { margin: 0; color: inherit; font-size: 22px; overflow-wrap: anywhere; }
    .ko { margin: 6px 0 0; font-size: 22px; }
    .ko span, .potvrda-ime, .potvrda-indeks { font-weight: 700; }
    .ko-indeks, .potvrda-indeks { font-family: var(--font-mono); }
    .potvrda { display: grid; place-content: center; gap: 12px; min-height: 60vh; padding: 24px; border: 2px solid var(--warn);
      border-radius: var(--radius); background: var(--warn-soft); text-align: center; }
    .potvrda p { margin: 0; font-size: 20px; }
    .potvrda .potvrda-ime { font-size: 40px; overflow-wrap: anywhere; }
    .potvrda .potvrda-indeks { font-size: 48px; }
    .sledi { font-size: 20px; }
    .sat { flex: none; padding: 6px 12px; border-radius: 8px; background: var(--surface); color: var(--ink);
      font-family: var(--font-mono); font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums; }
    .sat.malo { background: var(--warn-soft); }
    .kartica, .zadatak { display: flex; flex-direction: column; border: 1px solid var(--line); border-radius: var(--radius);
      background: var(--surface); }
    .kartica { gap: 12px; max-width: 560px; padding: 20px; }
    .kartica.siroka { max-width: none; }
    .kartica h2 { margin: 0; font-size: 20px; }
    .kartica p, .baner p { margin: 0; }
    .ulaz { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
    .stavka, .unos, .dugme { border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--ink);
      font: inherit; }
    .unos { min-height: 48px; padding: 0 12px; font-size: 20px; }
    .kod { width: 10ch; font-family: var(--font-mono); letter-spacing: .2em; }
    .tiho { margin: 0; color: var(--ink-2); }
    .baner { margin: 0; padding: 12px 16px; border: 1px solid var(--line); border-radius: 8px; }
    .baner.greska { border-color: var(--danger); background: var(--danger-soft); color: var(--ink); }
    .veza:empty { display: none; }
    .baner.upozorenje { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
      border-color: var(--warn); background: var(--warn-soft); }
    .rad { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 16px; align-items: start; }
    .spisak { display: flex; flex-direction: column; gap: 6px; position: sticky; top: 8px; }
    .stavka { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 44px; padding: 0 10px;
      cursor: pointer; }
    .aktivna { border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary); }
    .stavka:focus-visible, .dugme:focus-visible, .unos:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .rb { font-weight: 700; font-family: var(--font-mono); }
    .sz { font-size: 13px; color: var(--ink-2); }
    .sz[data-popunjenost='popunjeno'] { color: var(--ok); font-weight: 600; }
    .sz[data-popunjenost='ceka'] { color: var(--warn); font-weight: 600; white-space: nowrap; }
    .zadatak { box-sizing: border-box; gap: 16px; min-width: 0; padding: 16px; }
    .kretanje, .akcije { display: flex; flex-wrap: wrap; gap: 8px; }
    .dno { position: sticky; bottom: 0; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
      gap: 12px; padding: 12px 16px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
    .zavrsi { justify-self: end; padding-left: 16px; border-left: 1px solid var(--line); }
    .dugme { display: inline-flex; align-items: center; min-height: 48px; padding: 0 16px; color: var(--primary); font-weight: 600;
      text-decoration: none; cursor: pointer; }
    .glavno { border-color: var(--primary); background: var(--primary); color: var(--primary-ink); }
    /* „Predaj test“: završna radnja, crvena (tokeni opasnosti, čitljivi danju i noću); „Sledeći“ je glavno dugme */
    .opasno { --primary: var(--danger); --primary-ink: var(--danger-ink); }
    .dugme:disabled { opacity: 0.6; cursor: default; }
    @media (max-width: 720px) {
      .strana { padding: 8px; }
      .vrh { row-gap: 8px; }
      .sat-stoji { font-size: 11px; }
      .rad { grid-template-columns: minmax(0, 1fr); }
      .spisak { flex-direction: row; overflow-x: auto; position: static; padding-bottom: 4px; }
      .stavka { flex: none; flex-direction: column; justify-content: center; gap: 0; min-width: 56px; padding: 4px 8px; }
      .sat { font-size: 22px; }
      .dno { grid-template-columns: auto auto; justify-content: space-between; gap: 8px; padding: 8px; }
      .dno > .tiho { grid-column: 1 / -1; }
      .dno .dugme { padding: 0 12px; }
      .zavrsi { padding-left: 8px; }
    }
  `,
})
export class TestPage {
  /** `:id` iz rute (`withComponentInputBinding`). */
  readonly id = input.required({ transform: numberAttribute });

  protected readonly store = inject(PolaganjeStore);
  protected readonly slike = inject(SlikeTesta);
  protected readonly ariaSata = ariaSata;
  protected readonly porukaIzlaska = PORUKA_IZLASKA;
  /** Traka „Izašao si sa testa…“ posle povratka (u `role="status"` oblasti, bez fokusa, ne pokriva polja). */
  protected readonly izasao = signal(false);
  private tajmerIzlaska?: ReturnType<typeof setTimeout>;
  private readonly api = inject(TestoviStudentaApi);
  private readonly nalog = inject(NalogApi);
  private readonly router = inject(Router);
  private readonly sesija = inject(SesijaStudenta);
  private readonly dialog = inject(MatDialog);
  private readonly dokument = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly izabran = signal(0);
  /**
   * Najveća visina kartice zadatka viđena na ovom testu (px; samo raste, najviše 1,5 visine ekrana). Služi kao `min-height`:
   * kraći zadatak (ili slika koja se još dekodira) ne skraćuje dokument, pa pregledač ne smanjuje `scrollY` i spisak zadataka
   * ne skače pod mišem pri prelasku sa zadatka na zadatak. Briše se na promenu testa i širine prozora.
   */
  protected readonly najvisiZadatak = signal(0);
  private sirinaProzora = this.dokument.defaultView?.innerWidth ?? 0;
  private ponovoIzmeri: (() => void) | null = null;
  private readonly dno = viewChild<ElementRef<HTMLElement>>('dno');
  /** Visina donje trake (px): iznad nje stoji lepljivi red o slanju ispod zadatka. */
  protected readonly visinaTrake = signal(0);
  private readonly zadatakEl = viewChild<ElementRef<HTMLElement>>('zadatakEl');
  protected readonly kod = signal('');
  protected readonly salje = signal(false);
  protected readonly trebaKod = signal(false);
  protected readonly trajanje = signal<number | null>(null);
  /** U fazi ULAZ: spisak je pročitan, pa se zna da li strana ulazi sama; tada ispod mogu da stoje ostali testovi. */
  protected readonly spisakStigao = signal(false);
  private readonly sada = signal(Date.now());
  private napustioMs: number | null = null;
  private potvrdaOtvorena = false;
  private osvezenoPosleRoka = false;
  private tajmerPosleRoka?: ReturnType<typeof setTimeout>;
  /** Sledeće čitanje stanja tokom testa (`Date.now()`), sa rasipanjem. */
  private sledeceCitanje = 0;
  private krajOdjave: number | null = null;
  /** Testovi u koje je računar već sam pokušao da uđe (jednom po testu; greška ostaje na ekranu, dalje dugme „Uđi“). */
  private readonly samUsao = new Set<number>();
  private zahtev?: Subscription;
  private zahtevRezultata?: Subscription;
  /** Spisak otvorenih testova posle predaje (drugi test). */
  private zahtevSpiska?: Subscription;
  /** rezultat posle predaje (kad ga server dozvoli) */
  protected readonly rezultat = signal<RezultatTestaStudenta | null>(null);

  protected readonly trenutni = computed(() => {
    const zadaci = this.store.zadaciTesta();
    return zadaci[this.izabran()] ?? zadaci[0] ?? null;
  });
  /** Pravo preostalo vreme (logika 0:00 radi po njemu, i dok je prikaz zamrznut). */
  private readonly preostalo = computed(() => {
    const p = this.store.polaganje();
    return p ? preostaloMs(p.rokMs, this.store.pomak(), this.sada()) : null;
  });
  /** Obaveštenje o prekidu servera (samo tokom rada na testu), ili `null`. */
  protected readonly bezVeze = computed(() =>
    this.store.faza() === 'U_TOKU' && this.store.nedostupan() && !this.store.zakljucano()
      ? this.store.polaganje()?.fajl ? porukaBezVezeFajl() : porukaBezVeze(this.naRacunaru()) : null);
  private readonly vidjenFajl = signal(false);
  /** Test sa fajlom (i posle predaje, kad stanje više ne nosi zahteve). */
  protected readonly saFajlom = computed(() => this.vidjenFajl() || !!this.store.polaganje()?.fajl || !!this.rezultat()?.fajl);
  /** Sat stoji od pojave obaveštenja do prvog novog stanja sa servera (prikaz; ne i logika roka). */
  protected readonly satStoji = computed(() => this.store.satStojiOd() !== null);
  /** Prikazano preostalo vreme: zamrznuto u trenutku prekida, pa vrednost iz novog stanja (rok pomeren nadoknadom). */
  protected readonly preostaloPrikaz = computed(() => {
    const p = this.store.polaganje();
    return p ? preostaloMs(p.rokMs, this.store.pomak(), this.store.satStojiOd() ?? this.sada()) : null;
  });
  protected readonly sat = computed(() => {
    const ms = this.preostaloPrikaz();
    return ms === null ? '—' : formatSata(ms);
  });
  protected readonly traka = computed(() => tekstTrake(this.store.nedostupan(), this.store.cekaVezu(), this.store.cuvaSe(), this.store.imaGresku()));
  /** Predato, a test traži potvrdu indeksa koje još nema (spec 24.3). */
  protected readonly cekaPotvrdu = computed(() => {
    const p = this.store.polaganje();
    return !!p && p.faza === 'PREDATO' && p.potvrdaIdentiteta && !p.identitetPotvrdjen;
  });
  /**
   * Tekst dugmeta preuzimanja: računar u učionici ili drugi uređaj (telefon). Bez učitanog stanja (409): poslednje stanje (prelaz
   * sa predatog testa), pa sesija i oznaka sa `/r`.
   */
  protected readonly naRacunaru = computed(() =>
    this.store.polaganje()?.racunar ?? this.store.racunar() ?? (this.sesija.racunar() || this.sesija.racunarUPregledacu()));
  /**
   * Id testa čija strana „Predato“ traži drugi test sa spiska: računar uvek, telefon dok `sledeci` postoji (kao pre). Broj, ne
   * objekat, da efekat ne kreće na svako osvežavanje stanja.
   */
  private readonly cekaDrugi = computed(() => {
    const p = this.store.polaganje();
    return p && p.testId === this.id() && (p.faza === 'PREDATO' || p.faza === 'ZAVRSEN') && (p.racunar || !!p.sledeci) ? p.testId : null;
  });
  protected readonly malo = computed(() => (this.preostaloPrikaz() ?? Infinity) <= 5 * 60_000);
  protected readonly odjavaZa = computed(() => formatSata(Math.max(0, (this.krajOdjaveSignal() ?? 0) - this.sada())));
  private readonly krajOdjaveSignal = signal<number | null>(null);

  protected readonly vreme = (iso: string) => vremeIzIso(iso, false);
  protected readonly poeni = (p: number) => `${formatPoena(p)} ${p === 1 ? 'poen' : 'poena'}`;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => {
        // isti komponent i za drugi test istog termina (prelaz sa „Sledi: …“)
        this.zahtevRezultata?.unsubscribe();
        this.zahtevRezultata = undefined;
        this.rezultat.set(null);
        // N1: izbor zadatka ne prelazi u sledeći test (drugi test može imati manje zadataka)
        this.izabran.set(0);
        this.vidjenFajl.set(false);
        this.spisakStigao.set(false);
        // povratak u test čiju je čekaonicu student napustio: opet sme sam da uđe
        this.samUsao.clear();
        this.najvisiZadatak.set(0);
        this.prekiniOdjavu();
        this.osvezenoPosleRoka = false;
        this.sledeceCitanje = 0;
        this.zahtevSpiska?.unsubscribe();
        this.zahtevSpiska = undefined;
        this.store.ucitaj(id);
      });
    });
    effect(() => {
      const p = this.store.polaganje();
      if (p?.testId !== this.id()) return;
      if (p.fajl) this.vidjenFajl.set(true);
      // računar deli više studenata: precrtani zahtevi ne ostaju posle predaje (ni posle isteka)
      if (p.faza === 'PREDATO' || p.faza === 'ZAVRSEN') obrisiKvacice(p.testId, p.indeks);
    });
    // merenje kartice zadatka: samo rast (vidi `najvisiZadatak`)
    effect(onCleanup => {
      const el = this.zadatakEl()?.nativeElement;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const izmeri = () => {
        const granica = (this.dokument.defaultView?.innerHeight ?? 0) * 1.5;
        const h = Math.min(Math.ceil(el.getBoundingClientRect().height), granica || Number.POSITIVE_INFINITY);
        if (h > this.najvisiZadatak()) this.najvisiZadatak.set(h);
      };
      const ro = new ResizeObserver(izmeri);
      ro.observe(el);
      this.ponovoIzmeri = izmeri;
      onCleanup(() => {
        ro.disconnect();
        this.ponovoIzmeri = null;
      });
    });
    effect(onCleanup => {
      const el = this.dno()?.nativeElement;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => this.visinaTrake.set(el.offsetHeight));
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    });
    // obaveštenje o prekidu menja visinu zaglavlja (telefon): polje u fokusu ostaje iznad donje trake
    effect(() => {
      this.bezVeze();
      untracked(() => afterNextRender(() => {
        const aktivno = this.dokument.activeElement as HTMLElement | null;
        if (aktivno && this.zadatakEl()?.nativeElement.contains(aktivno)) this.poljeIznadTrake(aktivno);
      }, { injector: this.injector }));
    });
    // istekla ili ugašena sesija: računar ide na svoju prijavu (QR), a izbor testa posle nje vraća u test koji teče
    effect(() => {
      if (!this.store.odjavljen()) return;
      untracked(() => {
        if (!this.naRacunaru()) {
          void this.router.navigateByUrl(putanjaPrijave(this.router.url));
          return;
        }
        this.sesija.ja.set(null);
        this.sesija.oznaciRacunar(false);
        void this.router.navigateByUrl('r', { replaceUrl: true });
      });
    });
    // ulazni kod i trajanje (PolaganjeStudenta ih nema): iz spiska otvorenih testova
    effect(() => {
      if (this.store.faza() === 'ULAZ') {
        const id = this.id();
        this.zahtev?.unsubscribe();
        this.zahtev = this.api.testovi().subscribe({
          next: l => {
            const t = l.find(x => x.testId === id);
            this.trebaKod.set(t?.trebaKod ?? false);
            this.trajanje.set(t?.trajanjeMin ?? null);
            this.spisakStigao.set(true);
            // računar u učionici sam ulazi u jedini test (konzola odmah vidi studenta); test sa ulaznim kodom čeka da ga student ukuca
            if (udjiSamNaRacunaru(this.store.polaganje(), l, this.samUsao.has(id))) {
              this.samUsao.add(id);
              void this.udji();
            }
          },
          error: () => undefined,
        });
      }
    });
    // rezultat posle predaje, čim ga server dozvoli (potvrđen indeks, „odmah“ ili objavljeno)
    effect(() => {
      const p = this.store.polaganje();
      if (p?.faza === 'PREDATO' && p.rezultatDostupan && p.testId === this.id()) {
        untracked(() => {
          if (this.rezultat() !== null || this.zahtevRezultata) return;
          this.zahtevRezultata = this.api.rezultat(p.testId).subscribe({
            next: r => this.rezultat.set(r),
            error: () => (this.zahtevRezultata = undefined),
          });
        });
      }
    });
    // drugi test istog termina: kad nastavnik otvori ulaz, pređi na njega (spec 24.14.2); računar odlučuje po spisku (`proveriDrugiTest`)
    effect(() => {
      const p = this.store.polaganje();
      const s = p?.sledeci;
      if (s?.ulazOtvoren && !p?.racunar && s.testId !== this.id()) {
        untracked(() => void this.router.navigateByUrl(`/student/test/${s.testId}`, { replaceUrl: true }));
      }
    });
    // posle predaje: drugi test sa spiska otvorenih odmah, pa na 5 s (interval ispod)
    effect(() => {
      if (this.cekaDrugi() !== null) untracked(() => this.proveriDrugiTest());
    });
    // samostalna odjava računara: od prikaza rezultata (ili poruke „Predato“ bez rezultata); nikad dok se čeka potvrda ili sledeći test
    effect(() => {
      const krece = samaOdjavaKrece(this.store.polaganje(), this.cekaPotvrdu(), this.rezultat() !== null);
      untracked(() => {
        if (!krece) {
          this.prekiniOdjavu();
        } else if (this.krajOdjave === null) {
          this.krajOdjave = Date.now() + SAMOSTALNA_ODJAVA_MS;
          this.krajOdjaveSignal.set(this.krajOdjave);
        }
      });
    });
    // slike unapred, čim je test u toku: slika zadatka koji student gleda odmah (i kad pređe na drugi), ostale u redu, jedna po
    // jedna (SlikeTesta: raspored za celu učionicu iza jedne adrese); zastoj servera ne sme da ostavi zadatak bez slike
    effect(() => {
      if (this.store.faza() === 'U_TOKU') {
        const tren = this.trenutni()?.svgId;
        const ids = this.store.zadaciTesta().map(z => z.svgId);
        untracked(() => {
          this.slike.trazi(tren);
          this.slike.ucitaj(ids);
        });
      }
    });
    // kraj zastoja: slika zadatka koji student gleda ide odmah, zajedno sa nestankom obaveštenja
    let bioNedostupan = false;
    effect(() => {
      const nedostupan = this.store.nedostupan();
      untracked(() => {
        if (bioNedostupan && !nedostupan) this.slike.vezaVracena(this.trenutni()?.svgId);
        bioNedostupan = nedostupan;
      });
    });
    const tik = setInterval(() => this.otkucaj(), 1_000);
    const cekaonica = setInterval(() => {
      const f = this.store.faza();
      const p = this.store.polaganje();
      const posle = f === 'PREDATO' && (this.cekaPotvrdu() || !!p?.sledeci);
      const vidljiva = this.dokument.visibilityState !== 'hidden';
      if ((f === 'CEKANJE' || f === 'ULAZ' || posle || (this.store.zakljucano() && f !== 'U_TOKU')) && vidljiva) {
        // i dok je test na drugom uređaju: kad ga tamo predaju ili se smena zatvori, ova strana to vidi
        this.store.osvezi();
      } else if (f === 'U_TOKU' && vidljiva && Date.now() >= this.sledeceCitanje) {
        // rok pomeren nadoknadom zastoja ili produženjem stiže i studentu koji ništa ne kuca (jedan mali GET na ~30 s)
        if (this.sledeceCitanje !== 0) this.store.osvezi();
        this.sledeceCitanje = Date.now() + OSVEZAVANJE_TESTA_MS + Math.floor(Math.random() * RASIPANJE_OSVEZAVANJA_MS);
      }
      if (this.cekaDrugi() !== null && vidljiva) this.proveriDrugiTest();
      this.osveziRezultat();
    }, CEKAONICA_MS);
    this.destroyRef.onDestroy(() => {
      clearInterval(tik);
      clearInterval(cekaonica);
      if (this.tajmerPosleRoka !== undefined) clearTimeout(this.tajmerPosleRoka);
      clearTimeout(this.tajmerIzlaska);
      this.zahtev?.unsubscribe();
      this.zahtevRezultata?.unsubscribe();
      this.zahtevSpiska?.unsubscribe();
    });
  }

  /**
   * Posle predaje: ima li drugi test u koji se ulazi (započet, i na drugom uređaju, pa otvoren ulaz; {@link drugiTestZaUlaz}).
   * Ima: pređi na njega (strana testa ulazi sama ili nudi „Nastavi na ovom računaru“), a sa više njih računar na izbor. Jedan
   * upit u letu.
   */
  private proveriDrugiTest(): void {
    if (this.zahtevSpiska && !this.zahtevSpiska.closed) return;
    const id = this.id();
    this.zahtevSpiska = this.api.testovi().subscribe({
      next: l => {
        const p = this.store.polaganje();
        if (!p || this.cekaDrugi() !== id || this.id() !== id) return;
        const drugi = drugiTestZaUlaz(l ?? [], id, p.racunar);
        if (drugi === null) return;
        void this.router.navigateByUrl(drugi === IZBOR_TESTA ? '/student/test' : `/student/test/${drugi}`, { replaceUrl: true });
      },
      error: () => undefined,
    });
  }

  /**
   * N2: rezultat bez detalja (smena još traje, ili čeka objavu) se čita ponovo na {@link CEKAONICA_MS}, da poeni po zadatku
   * i ✓ / ✗ stignu sami kad se smena zatvori. Prestaje kad detalji stignu ili se strana napusti (interval se gasi uz nju).
   */
  private osveziRezultat(): void {
    const r = this.rezultat();
    const p = this.store.polaganje();
    if (!r || r.detaljiVidljivi || r.fajl?.zahtevi.length || (this.zahtevRezultata && !this.zahtevRezultata.closed) || this.dokument.visibilityState === 'hidden') return;
    if (p?.testId !== this.id() || r.testId !== this.id()) return;
    const id = r.testId;
    this.zahtevRezultata = this.api.rezultat(id).subscribe({
      next: novi => {
        if (novi.testId === this.id()) this.rezultat.set(novi);
      },
      error: () => undefined,
    });
  }

  /** Rezultat posle žalbe; čitanje koje je još u letu nosi stanje od pre nje, pa se odbacuje. */
  protected noviRezultat(r: RezultatTestaStudenta): void {
    if (r.testId !== this.id()) return;
    this.zahtevRezultata?.unsubscribe();
    this.rezultat.set(r);
  }

  /** Test sa fajlom: student čita nalaz i piše žalbu, pa rok same odjave računara kreće iznova sa svakim znakom rada. */
  protected aktivnost(): void {
    if (this.krajOdjave === null || this.krajOdjave === Number.POSITIVE_INFINITY || !this.rezultat()?.fajl) return;
    const kraj = Date.now() + SAMOSTALNA_ODJAVA_MS;
    if (kraj - this.krajOdjave < 1_000) return;
    this.krajOdjave = kraj;
    this.krajOdjaveSignal.set(kraj);
  }

  private prekiniOdjavu(): void {
    if (this.krajOdjave === Number.POSITIVE_INFINITY) return; // odjava je već u toku
    this.krajOdjave = null;
    this.krajOdjaveSignal.set(null);
  }

  private otkucaj(): void {
    this.sada.set(Date.now());
    const ms = this.preostalo();
    if (this.store.faza() === 'U_TOKU' && ms !== null && ms > 0) {
      // rok je pomeren (nadoknada zastoja, produženje): sledeći 0:00 opet čuva i čita
      this.osvezenoPosleRoka = false;
    } else if (this.store.faza() === 'U_TOKU' && ms === 0 && !this.osvezenoPosleRoka) {
      // server prima izmene još 10 s posle roka; posle toga pročitaj kraj. Student i dalje kuca (ništa se ne zaključava na
      // klijentu); bez veze čitanje se ponavlja dok server ne odgovori (store), a rok pomeren za zastoj vraća sat
      this.osvezenoPosleRoka = true;
      void this.store.sacuvajSve();
      if (this.tajmerPosleRoka !== undefined) clearTimeout(this.tajmerPosleRoka);
      this.tajmerPosleRoka = setTimeout(() => {
        this.tajmerPosleRoka = undefined;
        this.store.osvezi();
      }, POSLE_ROKA_MS);
    }
    if (this.krajOdjave !== null && Date.now() >= this.krajOdjave && !this.salje()) {
      this.krajOdjave = Number.POSITIVE_INFINITY;
      this.odjavi();
    }
  }

  /**
   * Prelaz na drugi zadatak (spisak, „Prethodni“, „Sledeći“): kad je strana skrolovana ispod početka zadatka, vrati je na njegov
   * početak, da se tekst novog zadatka vidi (inače posle „Sledeći“ na niskom ekranu ostaje vidljiv samo donji deo).
   */
  protected idiNa(i: number): void {
    this.izabran.set(i);
    const el = this.zadatakEl()?.nativeElement;
    if (el && typeof el.scrollIntoView === 'function' && el.getBoundingClientRect().top < 0) {
      el.scrollIntoView({ block: 'start' });
    }
  }

  /**
   * N6: polje u fokusu (klik, Tab) nikad ne ostaje ispod lepljive trake „Predaj test“ ni ispod reda o slanju koji stoji na
   * njoj: ako je donja ivica polja (kod unosa i poruke „Unesi broj.“ ispod njega) niže, strana se pomeri tačno toliko (plus
   * mali razmak).
   */
  protected iznadTrake(e: FocusEvent): void {
    this.poljeIznadTrake(e.target as HTMLElement | null);
  }

  private poljeIznadTrake(polje: HTMLElement | null): void {
    const traka = this.dno()?.nativeElement;
    if (!polje || !traka || typeof polje.getBoundingClientRect !== 'function') return;
    const red = this.zadatakEl()?.nativeElement.querySelector<HTMLElement>('[data-cuvanje]');
    const granica = traka.getBoundingClientRect().top - (red?.getBoundingClientRect().height ?? 0);
    const celo = (polje.matches('input') && polje.closest('.polje')) || polje;
    const visak = celo.getBoundingClientRect().bottom + RAZMAK_IZNAD_TRAKE - granica;
    if (visak > 0) this.dokument.defaultView?.scrollBy({ top: visak });
  }

  /** Oznaka zadatka u spisku: „čeka slanje“ (server ne odgovara) ima prednost nad urađen/započet. */
  protected oznakaZadatka(zadatakId: number) {
    const z = this.store.zadaciTesta().find(x => x.zadatakId === zadatakId);
    const stanje = this.store.zadaci()[zadatakId];
    return oznakaSpiska(z ? popunjenost(z, stanje?.uneto) : 'prazno', zadatakCekaVezu(this.store.nedostupan(), stanje));
  }

  protected readonly tekstOznake = tekstOznakeSpiska;

  protected unesi(zadatakId: number, i: IzmenaPolja): void {
    this.store.unesi(zadatakId, i.kljuc, i.vrednost);
  }

  protected async udji(): Promise<void> {
    if (this.salje()) return;
    this.salje.set(true);
    const g = await this.store.udji(this.trebaKod() ? this.kod().trim() || null : null, false);
    this.salje.set(false);
    // drugi uređaj ima svoju traku sa „Nastavi ovde“
    if (g && !this.store.zakljucano()) patchGreska(this.store, g);
  }

  protected async nastaviOvde(): Promise<void> {
    if (this.salje()) return;
    this.salje.set(true);
    const g = await this.store.udji(this.kod().trim() || null, true);
    this.salje.set(false);
    if (g) patchGreska(this.store, g);
  }

  protected predaj(): void {
    if (this.potvrdaOtvorena || this.store.predaje()) return;
    this.potvrdaOtvorena = true;
    const n = this.store.prazno();
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Predati test?',
      tekst: n === 0
        ? 'Sva polja su popunjena. Posle predaje odgovori ne mogu da se menjaju.'
        : `${praznaPoljaTekst(n)} Posle predaje odgovori ne mogu da se menjaju.`,
      potvrdi: 'Predaj',
      dnevni: true,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async da => {
      this.potvrdaOtvorena = false;
      if (!da) return;
      const g = await this.store.predaj();
      if (g) patchGreska(this.store, g);
    });
  }

  /** Predaja testa sa fajlom (spec 7.2): potvrda kaže koji fajl se predaje i kad je primljen. */
  protected predajFajl(): void {
    const f = this.store.polaganje()?.fajl;
    if (!f?.docx || this.potvrdaOtvorena || this.store.predaje()) return;
    this.potvrdaOtvorena = true;
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Predati test?', tekst: tekstPredaje(f), potvrdi: 'Predaj', dnevni: true,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async da => {
      this.potvrdaOtvorena = false;
      if (!da) return;
      const g = await this.store.predaj();
      if (g) patchGreska(this.store, g);
    });
  }

  /** Dugme odjave: dok sledi još jedan test istog dana, prvo potvrda „Imaš još test: …“ (Odustani je podrazumevano). */
  protected odjaviDugme(): void {
    const s = this.store.polaganje()?.sledeci;
    if (!s) {
      this.odjavi();
      return;
    }
    if (this.potvrdaOtvorena) return;
    this.potvrdaOtvorena = true;
    ConfirmDialog.otvori(this.dialog, { naslov: josTestNaslov(s.naziv), tekst: JOS_TEST_TEKST, potvrdi: 'Ipak se odjavi', destruktivno: true, dnevni: true })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(da => {
        this.potvrdaOtvorena = false;
        if (da) this.odjavi();
      });
  }

  protected odjavi(): void {
    if (this.salje()) return;
    this.salje.set(true);
    this.nalog.odjavi().subscribe({
      next: () => this.odjavljen(),
      error: () => this.odjavljen(),
    });
  }

  private odjavljen(): void {
    const racunar = this.store.polaganje()?.racunar ?? false;
    obrisiNacrteZalbi();
    this.sesija.ja.set(null);
    this.sesija.oznaciRacunar(false);
    void this.router.navigateByUrl(racunar ? 'r' : 'student', { replaceUrl: true, state: { info: 'Odjavljen si sa ovog uređaja.' } });
  }

  // ------------------------------------------------------------------------------------------- meki znaci

  protected vidljivost(): void {
    if (this.dokument.visibilityState === 'hidden') {
      this.napusti();
    } else {
      this.vrati();
      this.store.osvezi();
    }
  }

  protected napusti(): void {
    // test sa fajlom se radi u Wordu: izlazak iz pregledača je deo posla
    if (this.napustioMs !== null || this.store.faza() !== 'U_TOKU' || this.store.polaganje()?.fajl) return;
    this.napustioMs = Date.now();
    this.store.dogadjaj('NAPUSTIO', null);
  }

  protected vrati(): void {
    if (this.napustioMs === null) return;
    const trajanje = Date.now() - this.napustioMs;
    this.napustioMs = null;
    this.store.dogadjaj('VRATIO', trajanje);
    if (upozoriPosleIzlaska(this.store.faza(), trajanje)) {
      this.izasao.set(true);
      clearTimeout(this.tajmerIzlaska);
      this.tajmerIzlaska = setTimeout(() => this.izasao.set(false), UPOZORENJE_IZLASKA_MS);
    }
  }

  /** Druga širina prozora = drugi prelomi teksta i slike: najveća visina se meri iznova. */
  protected promenaSirine(): void {
    const sirina = this.dokument.defaultView?.innerWidth ?? 0;
    if (sirina === this.sirinaProzora) return;
    this.sirinaProzora = sirina;
    this.najvisiZadatak.set(0);
    afterNextRender(() => this.ponovoIzmeri?.(), { injector: this.injector });
  }

  protected zatvoriIzlazak(): void {
    clearTimeout(this.tajmerIzlaska);
    this.izasao.set(false);
  }

  /** Neposlato pri zatvaranju taba: pregledač pita (vrednosti su i u sessionStorage). */
  protected preIzlaska(e: BeforeUnloadEvent): void {
    if (this.store.faza() === 'U_TOKU' && (this.store.cuvaSe() || this.store.imaGresku())) {
      e.preventDefault();
    }
  }
}

function patchGreska(store: InstanceType<typeof PolaganjeStore>, poruka: string): void {
  store.postaviGresku(poruka);
}
