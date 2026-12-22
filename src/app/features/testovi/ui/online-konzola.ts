import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { Observable, Subscription } from 'rxjs';

import { StatusChip } from '../../../shared/ui/status-chip';
import { ZahteviUlaza } from '../../../shared/ui/zahtevi-ulaza';
import { BezPecata } from '../data-access/fajl-test/fajl-test.models';
import { jeTestSaFajlom } from '../data-access/fajl-test/fajl-test.pravila';
import { OnlineTestoviApi } from '../data-access/online-testovi.api';
import { KonzolaTesta, StanjeOnline, StudentKonzole } from '../data-access/online.models';
import {
  KONZOLA_MS, PRAG_IZLASKA_S, formatPoena, formatSata, jeVanTestaSada, stanjeUKonzoli, vanTestaTekst, vremeIzIso,
} from '../data-access/online.pravila';
import { FajlUKonzoli } from './fajl-test/fajl-u-konzoli';
import { RadnjeFajla } from './fajl-test/radnje-fajla';
import { RacunarDialog } from './racunar-dialog';
import { RadnjeTesta } from './radnje-testa';
import { PonudaMesta } from './ucionica/ponuda-mesta';
import {
  PrikazKonzole, imaSlobodnihMesta, rasporedKljuc, sacuvajPrikaz, ucitajPrikaz, ucitajRaspored, usliBezMesta,
} from './ucionica/ucionica.model';
import { Ucionica, UcionicaPrekidac, UcionicaRadnja } from './ucionica/ucionica';
import { PracenjeUlazaka } from './ucionica/ulasci';

/** Ušao, nije poništen, a indeks nije potvrđen (isto što broji server u `cekajuPotvrdu`). */
export function cekaPotvrdu(s: StudentKonzole): boolean {
  return s.identitetPotvrdjen === null && s.stanje !== 'NIJE_USAO' && s.stanje !== 'PONISTEN';
}

/** Bio je van testa ukupno bar `PRAG_IZLASKA_S` sekundi: red je narandžast, oznaka „izašao“ istaknuta. */
/** Student je SADA van testa (server: `napoljuOdMs`). */
export function vanSada(s: StudentKonzole): boolean {
  return jeVanTestaSada(s);
}

export function dugoIzlazio(s: StudentKonzole): boolean {
  return s.napustanjaSekundi >= PRAG_IZLASKA_S;
}

/** Filter konzole: samo nepotvrđeni indeksi ili samo oni koji su izlazili sa testa (bar jednom). */
type FilterKonzole = 'potvrda' | 'izlazili' | null;

/**
 * Tab **Uživo** online testa (spec 12, plan 4.3): konzola na 3 s dok je strana vidljiva. Po studentu stanje, popunjenost, preostalo
 * vreme, meki znaci (napuštanja, promena uređaja, druga mreža, računar) i radnje: produži (jednom ili svima), vrati predat
 * primerak, poništi (sa napomenom), prepisivao. Kad se stanje testa promeni (pokrenut, završen), javlja roditelju.
 *
 * Potvrda indeksa (spec 24.3): kolona „Indeks“ sa „Potvrdi“ ili „✓ 10:12“ (klik nudi „Povuci“), brojač „Čekaju potvrdu: N“ koji
 * i filtrira, i „Prijavi računar umesto studenta“. Na telefonu nastavnika (do 600 px) ostaju ime, indeks, stanje i „Potvrdi“, a
 * ostale radnje su u meniju reda.
 *
 * Izlasci: red studenta koji je ukupno bio van testa bar `PRAG_IZLASKA_S` s je narandžast (tokeni upozorenja), a oznaka
 * „⚠ izašao N× (X s)“ podebljana; brojač „Izlazili: N“ (bar jedan izlazak) filtrira kao „Čekaju potvrdu“.
 */
@Component({
  selector: 'app-online-konzola',
  imports: [FajlUKonzoli, MatButton, MatButtonToggle, MatButtonToggleGroup, MatCheckbox, MatIcon, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger, StatusChip, Ucionica, UcionicaPrekidac, PonudaMesta, ZahteviUlaza],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- zakazivanje ispita: studenti van svoje smene čekaju ovde (traka se ne crta bez zahteva) -->
    <app-zahtevi-ulaza (promena)="posleZahteva()" />
    @if (k(); as k) {
      <div class="vrh">
        <p class="zbir" data-zbir>Ušlo {{ k.usli }} · predalo {{ k.predalo }} od {{ k.ukupno }}</p>
        @if (k.potvrdaIdentiteta) {
          <button matButton="outlined" type="button" class="cekaju" [class.ukljuceno]="filter() === 'potvrda'"
                  [attr.aria-pressed]="filter() === 'potvrda'" (click)="prebaci('potvrda')" data-cekaju-potvrdu>
            Čekaju potvrdu: {{ k.cekajuPotvrdu }}
          </button>
        }
        @if (!saFajlom()) {
        <button matButton="outlined" type="button" class="cekaju" [class.ukljuceno]="filter() === 'izlazili'"
                [attr.aria-pressed]="filter() === 'izlazili'" (click)="prebaci('izlazili')" data-izlazili>
          Izlazili: {{ izlazili() }}
        </button>
        } @else if (bezPecata(); as b) {
          <mat-button-toggle-group class="pecat" [value]="b" (change)="promenaPecata.emit($event.value)" aria-label="Fajl bez pečata"
                                   [hideSingleSelectionIndicator]="true" data-bez-pecata>
            <span class="pecat-naziv" aria-hidden="true">Fajl bez pečata:</span>
            <mat-button-toggle value="PRIMI_SA_OZNAKOM" data-pecat-primi>primi sa oznakom</mat-button-toggle>
            <mat-button-toggle value="ODBIJ" data-pecat-odbij>odbij</mat-button-toggle>
          </mat-button-toggle-group>
        }
        <span class="razmak"></span>
        <app-ucionica-prekidac [prikaz]="prikaz()" (promena)="prikaz.set($event)" />
        @if (k.stanje !== 'ZAVRSEN') {
          <button matButton="outlined" type="button" (click)="prijaviRacunar()" data-prijavi-racunar>
            <mat-icon svgIcon="computer" aria-hidden="true" />Prijavi računar umesto studenta
          </button>
        }
        @if (k.stanje === 'U_TOKU') {
          <button matButton="outlined" type="button" (click)="produzi(null)" data-produzi-svima>
            <mat-icon svgIcon="timer" aria-hidden="true" />Produži svima
          </button>
        }
      </div>
      @if (prikaz() === 'ucionica') {
        <app-ucionica [testId]="testId()" [studenti]="k.studenti" [stanjeTesta]="k.stanje" [potvrdaIdentiteta]="k.potvrdaIdentiteta"
                      [vreme]="vremeStudenta" [vanTekst]="vanTekstStudenta" [naziv]="naziv()" [zbir]="k" [pracenje]="pracenje()" [samoRacunar]="samoRacunar()" (radnja)="ucionicaRadnja($event)" />
      } @else {
      <div class="tabela-okvir">
        <table class="tabela">
          <caption class="sr-only">Konzola testa</caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              @if (k.potvrdaIdentiteta) { <th scope="col">Indeks</th> }
              @if (!saFajlom()) { <th scope="col" class="siroko">Grupa</th> }<th scope="col">Stanje</th><th scope="col" class="siroko">{{ saFajlom() ? 'Fajl' : 'Popunjeno' }}</th>
              <th scope="col" class="siroko">Vreme</th><th scope="col" class="siroko">Znaci</th><th scope="col" class="siroko">Prepisivao</th>
              @if (k.stanje === 'ZAVRSEN') { <th scope="col" class="siroko">Poeni</th> }
              <th scope="col"><span class="sr-only">Radnje</span></th>
            </tr>
          </thead>
          <tbody>
            @for (s of prikazani(); track s.primerakId) {
              <tr [attr.data-primerak]="s.primerakId" [class.izlazio]="dugoIzlazio(s) && !vanSada(s)" [class.van]="vanSada(s)" [attr.data-dugo-izlazio]="dugoIzlazio(s) || null" [attr.data-van-testa]="vanSada(s) || null">
                <td class="student">{{ s.prezime }} {{ s.ime }} <span class="indeks">{{ s.indeks }}</span>@if (vanSada(s)) { <span class="van-sada" data-van-sada><span aria-hidden="true">● </span>{{ vanTekst(s) }}</span> }</td>
                @if (k.potvrdaIdentiteta) {
                  <td class="identitet">
                    @if (s.identitetPotvrdjen; as t) {
                      <button matButton type="button" class="potvrdjen" (click)="povuci(s)"
                              [attr.aria-label]="'Indeks potvrđen u ' + vremeIzIso(t) + ': ' + s.ime + ' ' + s.prezime + '. Povuci potvrdu'"
                              data-potvrdjen>✓ {{ vremeIzIso(t) }}</button>
                    } @else if (s.stanje !== 'NIJE_USAO' && s.stanje !== 'PONISTEN') {
                      <button matButton="filled" type="button" (click)="potvrdi(s)" [attr.aria-label]="'Potvrdi indeks: ' + s.ime + ' ' + s.prezime"
                              data-potvrdi-identitet>Potvrdi</button>
                    } @else {
                      <span class="tiho">—</span>
                    }
                  </td>
                }
                @if (!saFajlom()) { <td class="siroko">{{ s.grupaTesta ?? '—' }}</td> }
                <td><app-status-chip [tekst]="stanje(s).tekst" [ton]="stanje(s).ton" /></td>
                @if (s.fajl; as f) { <td class="siroko"><app-fajl-u-konzoli [fajl]="f" /></td> }
                @else { <td class="broj siroko">{{ s.popunjeno }}/{{ s.ukupnoPolja }}</td> }
                <td class="broj siroko">{{ vreme(s) }}@if (s.produzenjeMin) { <span class="tiho"> (+{{ s.produzenjeMin }})</span> }</td>
                <td class="siroko" data-znaci>
                  <div class="znaci">
                    @if (s.racunar) { <span title="Radi na računaru u laboratoriji">računar</span> }
                    @if (s.napustanja) {
                      <span class="znak" [class.jako]="dugoIzlazio(s)" data-napustanja>@if (dugoIzlazio(s)) {<span aria-hidden="true">⚠ </span>}izašao {{ s.napustanja }}× ({{ s.napustanjaSekundi }} s)</span>
                    }
                    @if (s.promenaUredjaja && !samoRacunar()) { <span class="znak" data-promena-uredjaja>uređaj {{ s.promenaUredjaja }}×</span> }
                    @if (s.drugaMreza) { <span class="znak" data-druga-mreza>druga mreža</span> }
                  </div>
                </td>
                <td class="siroko"><mat-checkbox [checked]="s.prepisivao" (change)="prepisivao(s, $event.checked)"
                                  [aria-label]="'Prepisivao: ' + s.ime + ' ' + s.prezime" data-prepisivao /></td>
                @if (k.stanje === 'ZAVRSEN') { <td class="broj siroko">{{ formatPoena(s.poeni) }}</td> }
                <td class="radnje siroko">
                  @if (s.stanje === 'RADI' || s.stanje === 'CEKA') {
                    <button matButton type="button" (click)="produzi(s)" data-produzi>Produži</button>
                  }
                  @if (s.stanje === 'PREDAO' && k.stanje === 'U_TOKU') {
                    <button matButton type="button" (click)="vrati(s)" data-vrati>Vrati</button>
                  }
                  @if (s.fajl) {
                    <button matButton type="button" [matMenuTriggerFor]="meniFajla" [matMenuTriggerData]="{ s }"
                            [attr.aria-label]="'Fajl: ' + s.ime + ' ' + s.prezime" data-meni-fajla>Fajl ▾</button>
                  }
                  @if (s.stanje !== 'PONISTEN' && s.stanje !== 'NIJE_USAO') {
                    <button matButton type="button" class="opasno" (click)="ponisti(s)" data-ponisti>Poništi</button>
                  }
                </td>
                <td class="meni-reda">
                  <button matIconButton type="button" [matMenuTriggerFor]="meni" [matMenuTriggerData]="{ s }"
                          [attr.aria-label]="'Radnje: ' + s.ime + ' ' + s.prezime" data-meni-reda>
                    <mat-icon svgIcon="more_vert" aria-hidden="true" />
                  </button>
                </td>
              </tr>
            } @empty {
              <tr><td class="tiho" colspan="12">{{ filter() === 'potvrda' ? 'Niko ne čeka potvrdu.' : filter() === 'izlazili' ? 'Niko nije izlazio sa testa.' : 'Nema studenata.' }}</td></tr>
            }
          </tbody>
        </table>
      </div>
      <!-- ponuda „Gde sedi?“ u prikazu Tabela: neblokirajući pop-up u uglu, ne uzima fokus -->
      <app-ponuda-mesta [student]="ponudjen()" [studenti]="k.studenti" [kljuc]="rasporedKljuc(testId())" [jos]="josPonude()"
                        (kasnije)="pracenje().skloni($event)" (postavljen)="postavljenIzPonude($event)" (otvoriUcionicu)="otvoriUcionicu()" />
      }
      <mat-menu #meni="matMenu">
        <ng-template matMenuContent let-s="s">
          @if (s.stanje === 'RADI' || s.stanje === 'CEKA') {
            <button mat-menu-item type="button" (click)="produzi(s)">Produži</button>
          }
          @if (s.stanje === 'PREDAO' && k.stanje === 'U_TOKU') {
            <button mat-menu-item type="button" (click)="vrati(s)">Vrati u rad</button>
          }
          @if (s.fajl) { <button mat-menu-item type="button" [matMenuTriggerFor]="meniFajla" [matMenuTriggerData]="{ s }">Fajl</button> }
          <button mat-menu-item type="button" (click)="prepisivao(s, !s.prepisivao)">
            {{ s.prepisivao ? 'Skini „prepisivao“' : 'Označi „prepisivao“' }}
          </button>
          @if (s.stanje !== 'PONISTEN' && s.stanje !== 'NIJE_USAO') {
            <button mat-menu-item type="button" class="opasno" (click)="ponisti(s)">Poništi</button>
          }
        </ng-template>
      </mat-menu>
      <mat-menu #meniFajla="matMenu">
        <ng-template matMenuContent let-s="s">
          <button mat-menu-item type="button" (click)="otpremiUmesto(s)" data-otpremi-umesto>Otpremi umesto studenta</button>
          @if (bezPecata() === 'ODBIJ' || s.fajl.bezPecataDozvoljeno) {
            <button mat-menu-item type="button" (click)="dozvoliBezPecata(s, !s.fajl.bezPecataDozvoljeno)" data-dozvoli-bez-pecata>
              {{ s.fajl.bezPecataDozvoljeno ? 'Povuci dozvolu bez pečata' : 'Dozvoli bez pečata' }}
            </button>
          }
        </ng-template>
      </mat-menu>
    } @else {
      <p class="tiho">Učitavanje konzole…</p>
    }
  `,
  styles: `
    :host { display: block; }
    .vrh { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
    .zbir { margin: 0; font-size: 18px; font-weight: 600; }
    .tiho { color: var(--ink-2); }
    .tabela-okvir { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); }
    .tabela { width: 100%; border-collapse: collapse; font-size: 14px; }
    .tabela th { padding: 8px 10px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: 12px; text-align: left; white-space: nowrap; }
    .tabela td { padding: 6px 10px; border-bottom: 1px solid var(--line); vertical-align: middle; }
    .broj { font-family: var(--font-mono); white-space: nowrap; }
    /* flex na unutrašnjem div-u, ne na td: ćelija ostaje table-cell (granice i visina kao u ostalim kolonama) */
    .znaci { display: flex; flex-wrap: wrap; gap: 4px; font-size: 12.5px; }
    .znak { padding: 1px 6px; border-radius: 999px; background: var(--warn-soft); }
    .radnje { white-space: nowrap; }
    .razmak { flex: 1; }
    .pecat { align-items: center; }
    .pecat-naziv { padding: 0 8px 0 12px; font-size: 14px; }
    .cekaju.ukljuceno { background: var(--warn-soft); }
    .izlazio td { background: var(--warn-soft); }
    .izlazio td:first-child { box-shadow: inset 4px 0 var(--warn); }
    /* SADA van testa: crveno ispred narandžastog, široka leva traka i tekst (ne samo boja) */
    .van td { background: var(--danger-soft); }
    .van td:first-child { box-shadow: inset 8px 0 var(--danger); }
    .van-sada { margin-left: 6px; padding: 1px 6px; border-radius: var(--radius-sm); background: var(--danger); color: var(--danger-ink); font-size: 12px; font-weight: 700; white-space: nowrap; }
    .znak.jako { border: 1px solid var(--warn); font-weight: 700; }
    .indeks { color: var(--ink-2); font-family: var(--font-mono); }
    .identitet { white-space: nowrap; }
    .potvrdjen { color: var(--ok); font-family: var(--font-mono); }
    .meni-reda { display: none; }
    @media (max-width: 600px) {
      .vrh { gap: 8px; }
      .razmak { display: none; }
      .siroko { display: none; }
      .meni-reda { display: table-cell; width: 40px; padding: 0 4px; }
      .tabela td, .tabela th { padding: 6px 6px; }
      .student { overflow-wrap: anywhere; }
      .indeks { display: block; }
    }
    .opasno { color: var(--danger); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
})
export class OnlineKonzola {
  readonly testId = input.required<number>();
  readonly stanjeTesta = input.required<StanjeOnline>();
  /** naziv testa za traku prikaza „Učionica“ preko celog ekrana */
  readonly naziv = input('');
  /** Test samo na računaru: nova prijava na računaru je nov uređaj, pa broj uređaja ništa ne govori (ostaje u dnevniku primerka). */
  readonly samoRacunar = input(false);
  readonly promenaStanja = output<void>();
  /** Test sa fajlom: šta server radi sa fajlom bez pečata. */
  readonly bezPecata = input<BezPecata | null>(null);
  readonly promenaPecata = output<BezPecata>();

  private readonly api = inject(OnlineTestoviApi);
  private readonly radnje = inject(RadnjeTesta);
  private readonly radnjeFajla = inject(RadnjeFajla);
  private readonly dialog = inject(MatDialog);
  private readonly dokument = inject(DOCUMENT);
  protected readonly k = signal<KonzolaTesta | null>(null);
  private readonly pomak = signal(0);
  private readonly sada = signal(Date.now());
  protected readonly formatPoena = formatPoena;
  private zahtev?: Subscription;
  protected readonly stanje = stanjeUKonzoli;
  private readonly rok = computed(() => this.k()?.smena.rokMs ?? null);
  protected readonly vremeIzIso = vremeIzIso;
  protected readonly prikaz = signal<PrikazKonzole>(ucitajPrikaz());
  protected readonly rasporedKljuc = rasporedKljuc;
  /** ponuda „Gde sedi?“ (jedna po testu; živi dok je konzola otvorena, i kad se menja prikaz) */
  protected readonly pracenje = computed(() => {
    this.testId();
    return new PracenjeUlazaka();
  });
  /** ušli bez mesta i ima li slobodnih mesta, po rasporedu iz pregledača pri poslednjem osvežavanju */
  private readonly bezMesta = signal<{ ids: readonly number[]; slobodno: boolean }>({ ids: [], slobodno: false });
  private readonly redPonude = computed(() => this.pracenje().aktivni(this.bezMesta().ids));
  /** student kome se u prikazu Tabela nudi mesto (u prikazu Učionica ponudu prikazuje mreža) */
  protected readonly ponudjen = computed(() => {
    const id = this.redPonude()[0];
    if (id === undefined || !this.bezMesta().slobodno) return null;
    return this.k()?.studenti.find(s => s.studentId === id) ?? null;
  });
  protected readonly josPonude = computed(() => (this.ponudjen() ? this.redPonude().length - 1 : 0));
  protected readonly vremeStudenta = (s: StudentKonzole): string => this.vreme(s);
  protected readonly vanTekstStudenta = (s: StudentKonzole): string => this.vanTekst(s);
  /** Test sa fajlom: student mora u Word, pa izlasci nisu znak (spec 7.2). */
  protected readonly saFajlom = computed(() => jeTestSaFajlom(this.k()?.studenti ?? []));
  protected readonly dugoIzlazio = dugoIzlazio;
  protected readonly vanSada = vanSada;
  /** filter „Čekaju potvrdu“ ili „Izlazili“ (jedan u isto vreme; drugi klik na isti ga skida) */
  protected readonly filter = signal<FilterKonzole>(null);
  protected readonly izlazili = computed(() => this.k()?.studenti.filter(s => s.napustanja > 0).length ?? 0);
  protected readonly prikazani = computed(() => {
    const k = this.k();
    if (!k) return [];
    const f = this.filter();
    return f === 'potvrda' ? k.studenti.filter(s => cekaPotvrdu(s)) : f === 'izlazili' ? k.studenti.filter(s => s.napustanja > 0) : k.studenti;
  });

  protected prebaci(f: Exclude<FilterKonzole, null>): void {
    this.filter.set(this.filter() === f ? null : f);
  }

  constructor() {
    const upit = () => {
      if (this.dokument.visibilityState === 'hidden' || (this.zahtev && !this.zahtev.closed)) return;
      this.zahtev = this.api.konzola(this.testId(), { tiho: true }).subscribe({ next: k => this.primi(k), error: () => undefined });
    };
    const t = setInterval(upit, KONZOLA_MS);
    const tik = setInterval(() => this.sada.set(Date.now()), 1_000);
    const slusalac = () => upit();
    this.dokument.addEventListener('visibilitychange', slusalac);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(t);
      clearInterval(tik);
      this.dokument.removeEventListener('visibilitychange', slusalac);
      this.zahtev?.unsubscribe();
    });
    effect(() => {
      this.testId();
      queueMicrotask(upit);
    });
  }

  /** Posle „Pusti u ovu smenu” konzola odmah čita novi primerak. */
  protected posleZahteva(): void {
    this.api.konzola(this.testId(), { tiho: true }).subscribe({ next: k => this.primi(k), error: () => undefined });
  }

  private primi(k: KonzolaTesta): void {
    this.k.set(k);
    this.proveriUlaske(k);
    this.pomak.set(k.serverVremeMs - Date.now());
    if (k.stanje !== this.stanjeTesta()) {
      this.promenaStanja.emit();
    }
  }

  /** posle svakog osvežavanja: ko je ušao bez mesta prvi put (od otvaranja konzole) ide u red ponude „Gde sedi?“ */
  private proveriUlaske(k: KonzolaTesta): void {
    const r = ucitajRaspored(this.testId());
    const ids = usliBezMesta(k.studenti, r).map(s => s.studentId);
    this.pracenje().azuriraj(ids);
    this.bezMesta.set({ ids, slobodno: imaSlobodnihMesta(r, k.studenti) });
  }

  protected postavljenIzPonude(studentId: number): void {
    this.pracenje().skloni(studentId);
    const k = this.k();
    if (k) this.proveriUlaske(k);
  }

  protected otvoriUcionicu(): void {
    this.prikaz.set('ucionica');
    sacuvajPrikaz('ucionica');
  }

  protected vreme(s: StudentKonzole): string {
    if (s.stanje === 'PREDAO') return s.predato ? `predao ${vremeIzIso(s.predato)}` : 'predao';
    const rok = s.rokMs ?? this.rok();
    if (rok === null || (s.stanje !== 'RADI' && s.stanje !== 'CEKA')) return '—';
    return formatSata(rok - (this.sada() + this.pomak()));
  }

  /** „Van testa 0:42“ po satu servera (isti sat kao kolona „Vreme“) */
  protected vanTekst(s: StudentKonzole): string {
    return vanTestaTekst(s.napoljuOdMs ?? 0, this.sada() + this.pomak());
  }

  private akcija(o: Observable<KonzolaTesta>): void {
    o.subscribe(k => this.primi(k));
  }

  // Dijalozi i pozivi radnji su u `RadnjeTesta` (isti i za Učionicu uživo); odustajanje ne šalje ništa.
  protected produzi(s: StudentKonzole | null): void {
    this.akcija(this.radnje.produzi(this.testId(), s));
  }

  protected vrati(s: StudentKonzole): void {
    this.akcija(this.radnje.vrati(this.testId(), s));
  }

  protected ponisti(s: StudentKonzole): void {
    this.akcija(this.radnje.ponisti(this.testId(), s));
  }

  protected prepisivao(s: StudentKonzole, da: boolean): void {
    this.akcija(this.radnje.prepisivao(this.testId(), s, da));
  }

  /** Potvrda indeksa; posle zatvaranja smene (student je otišao) traži napomenu. */
  protected potvrdi(s: StudentKonzole): void {
    this.akcija(this.radnje.potvrdi(this.testId(), s, !!this.k()?.smena.zatvorena));
  }

  protected povuci(s: StudentKonzole): void {
    this.akcija(this.radnje.povuci(this.testId(), s));
  }

  /** Radnje sa kartice u prikazu „Učionica“: iste metode kao red tabele. */
  protected ucionicaRadnja(r: UcionicaRadnja): void {
    switch (r.vrsta) {
      case 'potvrdi': this.potvrdi(r.student); break;
      case 'povuci': this.povuci(r.student); break;
      case 'produzi': this.produzi(r.student); break;
      case 'vrati': this.vrati(r.student); break;
      case 'ponisti': this.ponisti(r.student); break;
      case 'prepisivao': this.prepisivao(r.student, r.vrednost ?? false); break;
    }
  }

  protected otpremiUmesto(s: StudentKonzole): void {
    this.radnjeFajla.otpremiUmesto(this.testId(), s, s.stanje === 'PREDAO').subscribe(() => this.osvezi());
  }

  protected dozvoliBezPecata(s: StudentKonzole, da: boolean): void {
    this.akcija(this.radnjeFajla.bezPecata(this.testId(), s.primerakId, da));
  }

  /** Posle radnje čiji odgovor nije konzola: čitaj odmah, ne tek na 3 s. */
  private osvezi(): void {
    this.zahtev?.unsubscribe();
    this.zahtev = this.api.konzola(this.testId(), { tiho: true }).subscribe({ next: k => this.primi(k), error: () => undefined });
  }

  protected prijaviRacunar(): void {
    const k = this.k();
    if (!k) return;
    RacunarDialog.otvori(this.dialog, {
      testId: this.testId(),
      studenti: k.studenti.filter(s => s.stanje !== 'PONISTEN' && s.stanje !== 'PREDAO'),
      potvrdaIdentiteta: k.potvrdaIdentiteta,
    }).subscribe(nova => {
      if (nova) this.primi(nova);
    });
  }
}
