import { BreakpointObserver } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, Subscription, filter, map, switchMap } from 'rxjs';

import { ConfirmDialog } from '../../../shared/ui/confirm-dialog';
import { ErrorPanel, SkeletonRows } from '../../../shared/ui/list-states';
import { PageHeader } from '../../../shared/ui/page-header';
import { StatusChip } from '../../../shared/ui/status-chip';
import { formatDatum } from '../../../shared/util/datum.pipe';
import { FajlTestApi } from '../data-access/fajl-test/fajl-test.api';
import { BezPecata } from '../data-access/fajl-test/fajl-test.models';
import { OnlineTestoviApi } from '../data-access/online-testovi.api';
import { OnlineTest, PodesavanjaTesta } from '../data-access/online.models';
import { NAZIV_REZIMA, NAZIV_STANJA, TabOnline, formatPoena, podrazumevaniTab, tabIzUpita, vremeIzIso } from '../data-access/online.pravila';
import { PregledFajlTestaComponent } from './fajl-test/pregled-fajl-testa';
import { ObjavaTesta } from './objava-testa';
import { OnlineKonzola } from './online-konzola';
import { OnlineOdgovori } from './online-odgovori';
import { OnlinePriprema } from './online-priprema';
import { OnlineRezultati } from './online-rezultati';
import { PodesavanjaTestaComponent } from './podesavanja-testa';
import { RadnjeTesta } from './radnje-testa';

/** Do ove širine konzola je „telefonska“ (meni reda u `online-konzola`). */
const USKO = '(max-width: 600px)';

const TABOVI: { id: TabOnline; naziv: string }[] = [
  { id: 'priprema', naziv: 'Priprema' },
  { id: 'uzivo', naziv: 'Uživo' },
  { id: 'studenti', naziv: 'Studenti' },
  { id: 'zadaci', naziv: 'Po zadacima' },
];

/** Test sa fajlom (spec 8.4): umesto rezultata po zadacima iz banke ima pregled po zahtevima. */
const TABOVI_FAJLA: typeof TABOVI = [TABOVI[0], TABOVI[1], { id: 'pregled', naziv: 'Pregled' }];

/**
 * Online test na `/testovi/:id` (plan 6, spec 7-14): zaglavlje sa stanjem i dugmadima toka (Otvori ulaz [ulazni kod], Pokreni,
 * Završi smenu, Završi evidentiranje, objava) i četiri taba: **Priprema** (izvučeno po grupi), **Uživo** (konzola na 3 s),
 * **Studenti** (rezultati, primerak, ručni poeni), **Po zadacima** (grupisani odgovori i ispravke ključa). Projektor je posebna
 * strana (`/testovi/:id/projektor`). Greške akcija idu u traku poruka (interceptor). Na tabovima Priprema i Uživo stoje
 * podešavanja „Šta student vidi“ i „Ko sme da radi test“ (spec 24.2-24.4): menjaju se odmah, i posle testa.
 */
@Component({
  selector: 'app-online-test',
  imports: [
    ErrorPanel, FormsModule, MatButton, MatCheckbox, MatIcon, ObjavaTesta, OnlineKonzola, OnlineOdgovori, OnlinePriprema,
    OnlineRezultati, PageHeader, PodesavanjaTestaComponent, PregledFajlTestaComponent, RouterLink, SkeletonRows, StatusChip,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (test(); as t) {
      <app-page-header [naslov]="t.tipTesta + ' · ' + datum(t.datum)" [podnaslov]="t.predmet + ' · ' + t.grupa + ' · ' + opis()">
        <div kontekst class="kontekst">
          <app-status-chip [tekst]="t.fajl ? 'Sa fajlom' : 'Online'" ton="info" />
          <app-status-chip [tekst]="nazivStanja()" [ton]="t.stanje === 'U_TOKU' ? 'uToku' : t.stanje === 'ZAVRSEN' ? 'ok' : 'neutral'" data-stanje />
          @if (t.pregledan) { <app-status-chip tekst="Evidentiran" ton="ok" /> }
          @if (t.smena.ulazniKod; as kod) { <span class="kod" data-ulazni-kod>Ulazni kod: <strong>{{ kod }}</strong></span> }
        </div>
        <div akcije class="akcije">
          <a matButton="outlined" [routerLink]="['/testovi', t.testId, 'projektor']" target="_blank" data-projektor>
            <mat-icon svgIcon="tv" aria-hidden="true" />Projektor
          </a>
          <a matButton="outlined" routerLink="/testovi/ucionica" data-ucionica-uzivo>
            <mat-icon svgIcon="computer" aria-hidden="true" />Učionica uživo
          </a>
          @switch (t.stanje) {
            @case ('PRIPREMA') {
              <button matButton type="button" [disabled]="radi()" (click)="obrisi()" data-obrisi>
                <mat-icon svgIcon="delete" aria-hidden="true" />Obriši
              </button>
              <mat-checkbox [(ngModel)]="ulazniKod" data-sa-kodom>Ulazni kod</mat-checkbox>
              <button matButton="filled" type="button" [disabled]="radi()" (click)="otvoriUlaz()" data-otvori-ulaz>
                <mat-icon svgIcon="lock_open" aria-hidden="true" />Otvori ulaz
              </button>
            }
            @case ('ULAZ') {
              <button matButton="filled" type="button" [disabled]="radi()" (click)="pokreni()" data-pokreni>
                <mat-icon svgIcon="play_arrow" aria-hidden="true" />Pokreni
              </button>
            }
            @case ('U_TOKU') {
              <button matButton="filled" type="button" class="destruktivno" [disabled]="radi()" (click)="zavrsi()" data-zavrsi-smenu>
                <mat-icon svgIcon="stop_circle" aria-hidden="true" />Završi smenu
              </button>
            }
            @case ('ZAVRSEN') {
              <button matButton type="button" [disabled]="radi()" (click)="obrisi()" data-obrisi>
                <mat-icon svgIcon="delete" aria-hidden="true" />Obriši
              </button>
              @if (!t.pregledan) {
                <button matButton="filled" type="button" [disabled]="radi()" (click)="zavrsiEvidentiranje()" data-zavrsi-evidentiranje>
                  <mat-icon svgIcon="check" aria-hidden="true" />Završi evidentiranje
                </button>
              }
            }
          }
        </div>
      </app-page-header>

      @if (t.upozorenja.length) {
        <ul class="upozorenja" data-upozorenja>
          @for (u of t.upozorenja; track $index) { <li>{{ u }}</li> }
        </ul>
      }

      @if (t.stanje === 'ZAVRSEN') {
        <app-objava-testa [testId]="t.testId" [online]="true" [saFajlom]="!!t.fajl" [odmah]="t.prikazPoena === 'ODMAH'" [objavljeno]="t.objavljeno" [tacni]="t.objavaTacni"
                          (promena)="ucitaj()" />
      }

      <nav class="tabovi" aria-label="Delovi testa">
        @for (tb of tabovi(); track tb.id) {
          <button type="button" class="tab" [class.aktivan]="tab() === tb.id" [attr.aria-current]="tab() === tb.id ? 'page' : null"
                  [attr.data-tab]="tb.id" (click)="izaberiTab(tb.id)">{{ tb.naziv }}</button>
        }
      </nav>

      @if (tab() === 'priprema' || (tab() === 'uzivo' && !usko())) {
        <app-podesavanja-testa class="podesavanja" [vrednost]="podesavanja(t)" [zakljucano]="radi()" (promena)="promeniPodesavanja($event)" />
      }

      @switch (tab()) {
        @case ('priprema') { <app-online-priprema [test]="t" (promena)="test.set($event)" /> }
        @case ('uzivo') {
          <app-online-konzola [testId]="t.testId" [stanjeTesta]="t.stanje" [samoRacunar]="t.samoRacunar" [naziv]="t.tipTesta + ' · ' + t.predmet + ' · ' + t.grupa" (promenaStanja)="ucitaj()"
                              [bezPecata]="t.fajl?.bezPecata ?? null" (promenaPecata)="promeniPecat($event)" />
          @if (usko()) {
            <!-- telefon nastavnika (N5): spisak sa „Potvrdi“ prvi, podešavanja ispod i skupljena -->
            <details class="podesavanja-usko" data-podesavanja-sklopljena>
              <summary>Podešavanja testa</summary>
              <app-podesavanja-testa [vrednost]="podesavanja(t)" [zakljucano]="radi()" (promena)="promeniPodesavanja($event)" />
            </details>
          }
        }
        @case ('studenti') { <app-online-rezultati [test]="t" /> }
        @case ('pregled') { @if (t.fajl; as f) { @defer (on immediate) { <app-pregled-fajl-testa [testId]="t.testId" [fajl]="f" (promena)="ucitaj()" /> } @placeholder { <app-skeleton-rows [redovi]="6" /> } } }
        @case ('zadaci') { <app-online-odgovori [testId]="t.testId" /> }
      }
    } @else if (greska(); as g) {
      <app-error-panel naslov="Online test nije učitan." [poruka]="g" (ponovo)="ucitaj()" />
    } @else {
      <app-skeleton-rows [redovi]="6" />
    }
  `,
  styles: `
    :host { display: block; }
    .kontekst { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .kod { font-family: var(--font-mono); }
    .akcije { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .destruktivno { --mat-button-filled-container-color: var(--mat-sys-error); --mat-button-filled-label-text-color: var(--mat-sys-on-error); }
    .upozorenja { margin: 0 0 12px; padding: 10px 12px 10px 28px; border: 1px solid var(--warn); border-radius: var(--radius-sm);
      background: var(--warn-soft); }
    .podesavanja { margin-bottom: 12px; }
    .podesavanja-usko { margin-top: 16px; padding: 8px 12px; border: 1px solid var(--line); border-radius: var(--radius); }
    .podesavanja-usko summary { padding: 12px 0; font-weight: 600; cursor: pointer; }
    .podesavanja-usko summary:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .podesavanja-usko[open] summary { margin-bottom: 8px; }
    .tabovi { display: flex; flex-wrap: wrap; gap: 4px; margin: 12px 0; border-bottom: 1px solid var(--line); }
    .tab { min-height: 44px; padding: 0 16px; border: 0; border-bottom: 3px solid transparent; background: none; color: var(--ink-2);
      font: inherit; font-weight: 600; cursor: pointer; }
    .tab.aktivan { border-bottom-color: var(--primary); color: var(--primary); }
    .tab:focus-visible { outline: 3px solid var(--focus); outline-offset: -3px; }
  `,
})
export class OnlineTestPrikaz {
  readonly testId = input.required<number>();

  private readonly api = inject(OnlineTestoviApi);
  private readonly fajlApi = inject(FajlTestApi);
  private readonly dialog = inject(MatDialog);
  private readonly radnje = inject(RadnjeTesta);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);

  protected readonly tabovi = computed(() => (this.test()?.fajl ? TABOVI_FAJLA : TABOVI));
  /** Telefon nastavnika (isti prag kao meni reda u konzoli): na „Uživo“ spisak ide prvi, podešavanja skupljena ispod (N5). */
  protected readonly usko = toSignal(inject(BreakpointObserver).observe(USKO).pipe(map(r => r.matches)), {
    initialValue: typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(USKO).matches,
  });
  protected readonly test = signal<OnlineTest | null>(null);
  protected readonly greska = signal<string | null>(null);
  protected readonly radi = signal(false);
  protected ulazniKod = false;
  /** Izabran tab stoji u adresi (`?tab=`), pa osvežavanje strane i veza ka radu studenta otvaraju isto mesto. */
  protected readonly izabranTab = signal<TabOnline | null>(tabIzUpita(this.ruta.snapshot.queryParamMap.get('tab')));
  protected readonly tab = computed<TabOnline>(() => this.tabovi().find(t => t.id === this.izabranTab())?.id
    ?? podrazumevaniTab(this.test()?.stanje ?? 'PRIPREMA', !!this.test()?.fajl));
  protected readonly nazivStanja = computed(() => NAZIV_STANJA[this.test()?.stanje ?? 'PRIPREMA']);
  protected readonly opis = computed(() => {
    const t = this.test();
    if (!t) return '';
    const raspodela = t.rezim === 'GRUPE' ? `${t.brojGrupa} ${t.brojGrupa === 1 ? 'grupa' : 'grupe'}` : NAZIV_REZIMA.POJEDINACNO.toLowerCase();
    const sredina = t.fajl ? '' : ` · ${raspodela}`;
    const pocetak = t.smena.pokrenuta ? ` · počeo u ${vremeIzIso(t.smena.pokrenuta)}` : '';
    return `${t.trajanjeMin} min od ulaska · ${formatPoena(t.maxPoena)} poena${sredina} · ${t.studenti} studenata${pocetak}`;
  });
  protected readonly datum = formatDatum;
  private zahtev?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.zahtev?.unsubscribe());
    effect(() => {
      this.testId();
      untracked(() => this.ucitaj());
    });
  }

  ucitaj(): void {
    this.zahtev?.unsubscribe();
    this.zahtev = this.api.online(this.testId(), { tiho: true }).subscribe({
      next: t => {
        this.test.set(t);
        this.greska.set(null);
      },
      error: () => this.greska.set('Proveri vezu i pokušaj ponovo.'),
    });
  }

  protected izaberiTab(tab: TabOnline | null): void {
    this.izabranTab.set(tab);
    void this.router.navigate([], { relativeTo: this.ruta, queryParams: { tab }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private akcija(o: Observable<OnlineTest>): void {
    this.radi.set(true);
    o.subscribe({
      next: t => {
        this.test.set(t);
        this.radi.set(false);
        this.izaberiTab(null);
      },
      error: () => this.radi.set(false),
    });
  }

  protected otvoriUlaz(): void {
    this.akcija(this.api.otvoriUlaz(this.testId(), this.ulazniKod));
  }

  protected pokreni(): void {
    this.radnje.potvrdaPokretanja(this.test()?.trajanjeMin).subscribe(() => this.akcija(this.api.pokreni(this.testId())));
  }

  protected zavrsi(): void {
    this.radnje.potvrdaZavrsetka().subscribe(() => this.akcija(this.api.zavrsi(this.testId())));
  }

  protected zavrsiEvidentiranje(): void {
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Završiti evidentiranje?',
      tekst: this.test()?.fajl
        ? 'Poeni ulaze u ocenjivanje i žalbe se više ne primaju. Sve žalbe moraju biti rešene, a zahtevi bez automatske ocene imati ručne poene.'
        : this.test()?.potvrdaIdentiteta
        ? 'Poeni ulaze u ocenjivanje. Ručno pregledani zadaci moraju imati poene, a svi predati primerci potvrđen indeks.'
        : 'Poeni ulaze u ocenjivanje. Ručno pregledani zadaci moraju imati poene.',
      potvrdi: 'Završi evidentiranje',
    }).pipe(
      filter(Boolean),
      switchMap(() => {
        this.radi.set(true);
        return this.api.zavrsiEvidentiranje(this.testId());
      }),
    ).subscribe({ next: () => { this.radi.set(false); this.ucitaj(); }, error: () => this.radi.set(false) });
  }

  protected podesavanja(t: OnlineTest): PodesavanjaTesta {
    return { samoRacunar: t.samoRacunar, potvrdaIdentiteta: t.potvrdaIdentiteta, prikazPoena: t.prikazPoena, prikazNetacnih: t.prikazNetacnih };
  }

  protected promeniPecat(bezPecata: BezPecata): void {
    this.radi.set(true);
    this.fajlApi.podesavanja(this.testId(), bezPecata).subscribe({
      next: t => { this.test.set(t); this.radi.set(false); },
      error: () => { this.radi.set(false); this.ucitaj(); },
    });
  }

  /** Podešavanja važe odmah (i posle testa); greška ide u traku poruka, a prikaz ostaje na vrednosti servera. */
  protected promeniPodesavanja(p: Partial<PodesavanjaTesta>): void {
    this.radi.set(true);
    this.api.podesavanja(this.testId(), p).subscribe({
      next: t => {
        this.test.set(t);
        this.radi.set(false);
      },
      error: () => {
        this.radi.set(false);
        this.ucitaj();
      },
    });
  }

  /** Brisanje (iz zaglavlja papirnog testa ga nema): samo pre ulaza. */
  protected obrisi(): void {
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Obrisati test?',
      tekst: this.test()?.stanje === 'ZAVRSEN'
        ? 'Brišu se test, radovi studenata i njihovi poeni (i iz predloga ocene). Ovo se ne može vratiti.'
        : 'Test i izvučeni zadaci se brišu.',
      potvrdi: 'Obriši', destruktivno: true,
    })
      .pipe(filter(Boolean), switchMap(() => this.api.obrisiTest(this.testId())))
      .subscribe(() => void this.router.navigate(['/testovi']));
  }
}
