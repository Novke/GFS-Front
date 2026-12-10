import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { EMPTY, Observable, Subscription, defer, finalize, tap } from 'rxjs';

import { NotificationStore } from '../../../core/state/notification.store';
import { StatusChip } from '../../../shared/ui/status-chip';
import { OnlineTestoviApi } from '../data-access/online-testovi.api';
import { KonzolaTesta, PostavljenoMesto, StanjeOnline, StudentKonzole } from '../data-access/online.models';
import {
  KONZOLA_MS, NAZIV_STANJA_PRIMERKA, PRAG_IZLASKA_S, TON_STANJA_PRIMERKA, formatPoena, formatSata, jeVanTestaSada, vanTestaTekst, vremeIzIso,
} from '../data-access/online.pravila';
import { PrimerakDialog } from './primerak-dialog';
import { RacunarDialog } from './racunar-dialog';
import { RadnjeTesta } from './radnje-testa';
import { oznakaTesta, porukaPotvrde } from './ucionica-uzivo/ucionica-uzivo.model';
import { PonudaMesta, SmestiNaMesto } from './ucionica/ponuda-mesta';
import { PrikazKonzole, imaSlobodnihMesta, sacuvajPrikaz, ucitajPrikaz, usliBezMesta } from './ucionica/ucionica.model';
import { Ucionica, UcionicaPrekidac, UcionicaRadnja } from './ucionica/ucionica';
import { UcioniceStanje } from './ucionica/ucionice-stanje';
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
 *
 * Mesta (spec 8.2, 8.3): učionice daje `UcioniceStanje` (jedno za stranu), mesta su u konzoli (`StudentKonzole.mesto`). Smeštanje i
 * uklanjanje idu na server (`PUT`/`DELETE …/mesto`), a odgovor zamenjuje konzolu; greška (npr. 409) ostavlja poslednju konzolu. Dok
 * promena mesta traje, osvežavanje na 3 s se ne šalje.
 */
@Component({
  selector: 'app-online-konzola',
  imports: [MatButton, MatCheckbox, MatIcon, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger, StatusChip, Ucionica, UcionicaPrekidac, PonudaMesta],
  providers: [UcioniceStanje],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (k(); as k) {
      <div class="vrh">
        <p class="zbir" data-zbir>Ušlo {{ k.usli }} · predalo {{ k.predalo }} od {{ k.ukupno }}</p>
        @if (k.potvrdaIdentiteta) {
          <button matButton="outlined" type="button" class="cekaju" [class.ukljuceno]="filter() === 'potvrda'"
                  [attr.aria-pressed]="filter() === 'potvrda'" (click)="prebaci('potvrda')" data-cekaju-potvrdu>
            Čekaju potvrdu: {{ k.cekajuPotvrdu }}
          </button>
        }
        <button matButton="outlined" type="button" class="cekaju" [class.ukljuceno]="filter() === 'izlazili'"
                [attr.aria-pressed]="filter() === 'izlazili'" (click)="prebaci('izlazili')" data-izlazili>
          Izlazili: {{ izlazili() }}
        </button>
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
        <app-ucionica [testId]="testId()" [konzola]="k" [naziv]="naziv()" [tipTesta]="tipTesta()" [sadaMs]="sada() + pomak()" [pracenje]="pracenje()"
                      [postavi]="postaviFn" (radnja)="ucionicaRadnja($event)" />
      } @else {
      <div class="tabela-okvir">
        <table class="tabela">
          <caption class="sr-only">Konzola testa</caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              @if (k.potvrdaIdentiteta) { <th scope="col">Indeks</th> }
              <th scope="col" class="siroko">Grupa</th><th scope="col">Stanje</th><th scope="col" class="siroko">Popunjeno</th>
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
                <td class="siroko">{{ s.grupaTesta ?? '—' }}</td>
                <td><app-status-chip [tekst]="stanjePrimerka(s)" [ton]="ton(s)" /></td>
                <td class="broj siroko">{{ s.popunjeno }}/{{ s.ukupnoPolja }}</td>
                <td class="broj siroko">{{ vreme(s) }}@if (s.produzenjeMin) { <span class="tiho"> (+{{ s.produzenjeMin }})</span> }</td>
                <td class="siroko" data-znaci>
                  <div class="znaci">
                    @if (s.racunar) { <span title="Radi na računaru u laboratoriji">računar</span> }
                    @if (s.napustanja) {
                      <span class="znak" [class.jako]="dugoIzlazio(s)" data-napustanja>@if (dugoIzlazio(s)) {<span aria-hidden="true">⚠ </span>}izašao {{ s.napustanja }}× ({{ s.napustanjaSekundi }} s)</span>
                    }
                    @if (s.promenaUredjaja) { <span class="znak" data-promena-uredjaja>uređaj {{ s.promenaUredjaja }}×</span> }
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
      <app-ponuda-mesta [student]="ponudjen()" [studenti]="k.studenti" [ucionica]="ucioniceStanje.izabrana()" [jos]="josPonude()"
                        (kasnije)="pracenje().skloni($event)" (smesti)="smestiIzPonude($event)" (otvoriUcionicu)="otvoriUcionicu()" />
      }
      <mat-menu #meni="matMenu">
        <ng-template matMenuContent let-s="s">
          @if (s.stanje === 'RADI' || s.stanje === 'CEKA') {
            <button mat-menu-item type="button" (click)="produzi(s)">Produži</button>
          }
          @if (s.stanje === 'PREDAO' && k.stanje === 'U_TOKU') {
            <button mat-menu-item type="button" (click)="vrati(s)">Vrati u rad</button>
          }
          <button mat-menu-item type="button" (click)="prepisivao(s, !s.prepisivao)">
            {{ s.prepisivao ? 'Skini „prepisivao“' : 'Označi „prepisivao“' }}
          </button>
          @if (s.stanje !== 'PONISTEN' && s.stanje !== 'NIJE_USAO') {
            <button mat-menu-item type="button" class="opasno" (click)="ponisti(s)">Poništi</button>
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
  /** tip testa („1. kolokvijum – teorija“): oznaka testa („Teorija“) u Učionici i u poruci „Indeks potvrđen: … (Teorija).“ */
  readonly tipTesta = input('');
  readonly promenaStanja = output<void>();

  private readonly api = inject(OnlineTestoviApi);
  private readonly radnje = inject(RadnjeTesta);
  private readonly dialog = inject(MatDialog);
  private readonly dokument = inject(DOCUMENT);
  private readonly obavestenja = inject(NotificationStore);
  protected readonly ucioniceStanje = inject(UcioniceStanje);
  protected readonly k = signal<KonzolaTesta | null>(null);
  protected readonly pomak = signal(0);
  protected readonly sada = signal(Date.now());
  /** studenti čija izmena mesta upravo traje (dupli klik ili prevlačenje ne šalju drugi zahtev) */
  private readonly menjaMesto = new Set<number>();
  /**
   * `PUT`/`DELETE …/mesto` u letu: dok ih ima, osvežavanje se ne šalje (njegov odgovor bi mogao da pročita stanje pre commit-a, a stigne
   * posle odgovora promene, pa bi vratio staru konzolu)
   */
  private mestaULetu = 0;
  protected readonly formatPoena = formatPoena;
  private zahtev?: Subscription;
  protected readonly stanjePrimerka = (s: StudentKonzole) => NAZIV_STANJA_PRIMERKA[s.stanje];
  protected readonly ton = (s: StudentKonzole) => TON_STANJA_PRIMERKA[s.stanje];
  private readonly rok = computed(() => this.k()?.smena.rokMs ?? null);
  protected readonly vremeIzIso = vremeIzIso;
  protected readonly prikaz = signal<PrikazKonzole>(ucitajPrikaz());
  /** ponuda „Gde sedi?“ (jedna po testu; živi dok je konzola otvorena, i kad se menja prikaz) */
  protected readonly pracenje = computed(() => {
    this.testId();
    return new PracenjeUlazaka();
  });
  /** ušli bez mesta (`mesto == null` ili van veličine izabrane učionice) i ima li slobodnih mesta, pri poslednjoj konzoli */
  private readonly bezMesta = signal<{ ids: readonly number[]; slobodno: boolean }>({ ids: [], slobodno: false });
  private readonly redPonude = computed(() => this.pracenje().aktivni(this.bezMesta().ids));
  /** student kome se u prikazu Tabela nudi mesto (u prikazu Učionica ponudu prikazuje mreža) */
  protected readonly ponudjen = computed(() => {
    const id = this.redPonude()[0];
    if (id === undefined || !this.bezMesta().slobodno) return null;
    return this.k()?.studenti.find(s => s.studentId === id) ?? null;
  });
  protected readonly josPonude = computed(() => (this.ponudjen() ? this.redPonude().length - 1 : 0));
  /** `PUT …/mesto` za dijalog „ko je ovde?“ u Učionici (dijalog sam javlja ishod) */
  protected readonly postaviFn = (studentId: number, red: number, kolona: number, potvrdi: boolean): Observable<PostavljenoMesto> =>
    this.postaviMesto(studentId, red, kolona, potvrdi);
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
    const upit = () => this.upit();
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
    // druga izabrana učionica (ili prvi spisak): ponuda „Gde sedi?“ se računa nad njom
    effect(() => {
      this.ucioniceStanje.izabrana();
      const k = untracked(this.k);
      if (k) untracked(() => this.proveriUlaske(k));
    });
  }

  private upit(): void {
    if (this.dokument.visibilityState === 'hidden' || this.mestaULetu > 0 || (this.zahtev && !this.zahtev.closed)) return;
    this.zahtev = this.api.konzola(this.testId(), { tiho: true }).subscribe({ next: k => this.primi(k), error: () => undefined });
  }

  private primi(k: KonzolaTesta): void {
    this.k.set(k);
    this.proveriUlaske(k);
    this.pomak.set(k.serverVremeMs - Date.now());
    if (k.stanje !== this.stanjeTesta()) {
      this.promenaStanja.emit();
    }
  }

  /** posle svake konzole: ko je ušao bez mesta prvi put (od otvaranja konzole) ide u red ponude „Gde sedi?“; ko dobije mesto ispada */
  private proveriUlaske(k: KonzolaTesta): void {
    const u = this.ucioniceStanje.izabrana();
    const ids = usliBezMesta(k.studenti, u).map(s => s.studentId);
    this.pracenje().azuriraj(ids);
    this.bezMesta.set({ ids, slobodno: u ? imaSlobodnihMesta(u, k.studenti) : false });
  }

  /**
   * Promena mesta (`PUT`/`DELETE …/mesto`) pri pretplati: osvežavanje koje upravo leti se prekida (njegov odgovor bi mogao biti stariji), a
   * novo se ne šalje dok promena ne završi (uspeh ili greška).
   */
  private promenaMesta<T>(zahtev: Observable<T>): Observable<T> {
    return defer(() => {
      this.zahtev?.unsubscribe();
      this.mestaULetu++;
      return zahtev.pipe(finalize(() => this.mestaULetu--));
    });
  }

  /** `PUT …/mesto` na primerak studenta u izabranoj učionici; odgovor zamenjuje konzolu. Bez studenta ili učionice: ništa. */
  private postaviMesto(studentId: number, red: number, kolona: number, potvrdi: boolean): Observable<PostavljenoMesto> {
    const s = this.k()?.studenti.find(x => x.studentId === studentId);
    const u = this.ucioniceStanje.izabrana();
    if (!s || !u) return EMPTY;
    return this.promenaMesta(this.api.postaviMesto(this.testId(), s.primerakId, { ucionicaId: u.id, red, kolona, potvrdi }))
      .pipe(tap(o => this.primi(o.konzola)));
  }

  /** Smeštanje iz ponude, prevlačenja ili „Premesti…“; grešku (npr. 409) javlja interceptor, a mreža ostaje kakvu je dala poslednja konzola. */
  private smesti(studentId: number, red: number, kolona: number, potvrdi: boolean): void {
    if (this.menjaMesto.has(studentId)) return;
    this.menjaMesto.add(studentId);
    this.postaviMesto(studentId, red, kolona, potvrdi).pipe(finalize(() => this.menjaMesto.delete(studentId))).subscribe({
      next: o => {
        if (o.potvrda?.greska) this.obavestenja.greska(`Mesto je sačuvano; indeks nije potvrđen: ${o.potvrda.greska}`);
      },
      error: () => undefined,
    });
  }

  private ukloniMesto(studentId: number): void {
    const s = this.k()?.studenti.find(x => x.studentId === studentId);
    if (!s || this.menjaMesto.has(studentId)) return;
    this.menjaMesto.add(studentId);
    this.promenaMesta(this.api.ukloniMesto(this.testId(), s.primerakId)).pipe(finalize(() => this.menjaMesto.delete(studentId))).subscribe({
      next: k => this.primi(k),
      error: () => undefined,
    });
  }

  protected smestiIzPonude(e: SmestiNaMesto): void {
    this.smesti(e.studentId, e.red, e.kolona, false);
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

  /** Radnje sa kartice i mreže u prikazu „Učionica“: iste metode kao red tabele, plus mesto i pregled primerka. */
  protected ucionicaRadnja(r: UcionicaRadnja): void {
    switch (r.vrsta) {
      case 'potvrdi': this.potvrdiSaUcionice(r.student); break;
      case 'povuci': this.povuci(r.student); break;
      case 'produzi': this.produzi(r.student); break;
      case 'vrati': this.vrati(r.student); break;
      case 'ponisti': this.ponisti(r.student); break;
      case 'prepisivao': this.prepisivao(r.student, r.vrednost); break;
      case 'pogledaj': this.pogledaj(r.student); break;
      case 'smesti': this.smesti(r.studentId, r.red, r.kolona, r.potvrdi); break;
      case 'ukloni-mesto': this.ukloniMesto(r.studentId); break;
    }
  }

  /** „Potvrdi indeks“ sa kartice: isti poziv kao u tabeli, plus poruka „Indeks potvrđen: Ana Kiš (Teorija).“ */
  private potvrdiSaUcionice(s: StudentKonzole): void {
    this.radnje.potvrdi(this.testId(), s, !!this.k()?.smena.zatvorena).subscribe({
      next: k => {
        this.primi(k);
        const ishod = { testId: this.testId(), kratak: oznakaTesta(this.tipTesta(), this.naziv()), greska: null };
        this.obavestenja.uspeh(porukaPotvrde(`${s.ime} ${s.prezime}`, [ishod]).tekst);
      },
      error: () => undefined,
    });
  }

  /** „Pogledaj“ sa raširene kartice: pregled primerka; posle izmene u njemu konzola se odmah osvežava. */
  private pogledaj(s: StudentKonzole): void {
    PrimerakDialog.otvori(this.dialog, this.testId(), s.primerakId).subscribe(izmenjen => {
      if (izmenjen) this.upit();
    });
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
