import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';

import { StatusChip } from '../../../../shared/ui/status-chip';
import { oznakeFajla, tokFajla } from '../../data-access/fajl-test/fajl-test.pravila';
import { StanjeOnline, StudentKonzole } from '../../data-access/online.models';
import { formatPoena, jeVanTestaSada, stanjeUKonzoli, vanTestaTekst, vremeIzIso } from '../../data-access/online.pravila';
import {
  CelijaMreze, MAX_DIMENZIJA, MIN_DIMENZIJA, PrikazKonzole, Raspored, celijeMreze, dimenzijeEkrana, indeksCeka, napoljuDugo,
  sacuvajPrikaz, sacuvajRaspored, ucitajRaspored, usliBezMesta,
} from './ucionica.model';
import { FajlUKonzoli } from '../fajl-test/fajl-u-konzoli';
import { FlipRotacija } from './flip-rotacija';
import { UcionicaPonuda } from './ponuda-mesta';
import { PunEkran } from './pun-ekran';
import { PracenjeUlazaka } from './ulasci';
import { UredjivanjeRasporeda } from './uredjivanje-rasporeda';
import { STIL_PONUDE, STIL_UCIONICE } from './ucionica.stil';

/** Radnja nad studentom sa kartice; roditelj (`OnlineKonzola`) je izvršava istim metodama kao red tabele. */
export interface UcionicaRadnja {
  vrsta: 'potvrdi' | 'povuci' | 'produzi' | 'vrati' | 'ponisti' | 'prepisivao';
  student: StudentKonzole;
  /** samo za `prepisivao` */
  vrednost?: boolean;
}

/** Prekidač „Tabela / Učionica“ kartice Uživo; izbor pamti u pregledaču. */
@Component({
  selector: 'app-ucionica-prekidac',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="prekidac" role="group" aria-label="Prikaz konzole">
      <button type="button" [class.ukljuceno]="prikaz() === 'tabela'" [attr.aria-pressed]="prikaz() === 'tabela'" (click)="izaberi('tabela')"
              data-prikaz-tabela>Tabela</button>
      <button type="button" [class.ukljuceno]="prikaz() === 'ucionica'" [attr.aria-pressed]="prikaz() === 'ucionica'" (click)="izaberi('ucionica')"
              data-prikaz-ucionica>Učionica</button>
    </div>
  `,
  styles: `
    .prekidac { display: inline-flex; border: 1px solid var(--line); border-radius: var(--radius-sm); overflow: hidden; }
    button { padding: 6px 14px; border: 0; background: var(--surface); color: var(--ink); font: inherit; font-size: 14px; cursor: pointer; }
    button + button { border-left: 1px solid var(--line); }
    button.ukljuceno { background: var(--ink); color: var(--surface); font-weight: 600; }
  `,
})
export class UcionicaPrekidac {
  readonly prikaz = input.required<PrikazKonzole>();
  readonly promena = output<PrikazKonzole>();

  protected izaberi(p: PrikazKonzole): void {
    sacuvajPrikaz(p);
    this.promena.emit(p);
  }
}

/** Brojači u traci režima „Preko celog ekrana“ (isti kao u zaglavlju konzole). */
export interface UcionicaZbir { usli: number; predalo: number; ukupno: number; cekajuPotvrdu: number; }

export { escZatvaraRezim } from './pun-ekran';

type Celija = CelijaMreze<StudentKonzole>;

/**
 * Prikaz **Učionica** kartice Uživo: mreža klupa × računara sa karticom studenta na svakom mestu. Tabla je podrazumevano levo
 * (klupe su kolone, prva uz tablu, računari odozgo nadole), „Rotiraj“ vrti tablu levo → dole → desno → gore; menja se samo prikaz,
 * mesta zadržavaju oznake i studente. „Proširi“ prekriva ceo prozor aplikacije (bez Fullscreen API) i skalira mrežu da sva mesta
 * staju bez skrolovanja. Raspored je samo u pregledaču nastavnika (`localStorage`, po testu), bez API poziva. Radnje ne izvršava
 * sama: javlja ih roditelju (`radnja`), koji zove iste metode kao tabela. Prevlačenje je dodatak; sve radi i tastaturom kroz menije.
 */
@Component({
  selector: 'app-ucionica',
  imports: [FajlUKonzoli, MatIcon, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger, StatusChip, UcionicaPonuda],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koren" [class.pun]="pun()" [attr.data-pun]="pun() ? '' : null">
      @if (pun()) {
        <header class="traka" data-traka>
          <strong class="naslov">{{ naziv() }}</strong>
          <span data-zbir-ucionica>Ušlo {{ zbir().usli }} · predalo {{ zbir().predalo }} od {{ zbir().ukupno }}</span>
          @if (potvrdaIdentiteta()) { <span>Čekaju potvrdu: {{ zbir().cekajuPotvrdu }}</span> }
          @if (izlazili() > 0) { <span>Izlazili: {{ izlazili() }}</span> }
          <span class="razmak"></span>
          <button type="button" class="dugme" (click)="rotirajTablu()" data-rotiraj>Rotiraj (tabla: {{ raspored().tabla }})</button>
          <button type="button" class="dugme" (click)="postaviPun(false)" data-zatvori>Zatvori</button>
        </header>
      } @else {
        <div class="podesavanja">
          <label>Redova (klupa)
            <input type="number" [min]="MIN" [max]="MAX" [value]="raspored().redovi" (change)="dimenzija('redovi', $any($event.target))" data-redovi />
          </label>
          <label>Računara u redu
            <input type="number" [min]="MIN" [max]="MAX" [value]="raspored().kolone" (change)="dimenzija('kolone', $any($event.target))" data-kolone />
          </label>
          <button type="button" class="dugme" (click)="rotirajTablu()" data-rotiraj>Rotiraj (tabla: {{ raspored().tabla }})</button>
          <button type="button" class="dugme" (click)="postaviPun(true)" data-prosiri>Proširi</button>
        </div>

        <section class="nerasp" aria-labelledby="nerasp-naslov" (dragover)="preko($event)" (drop)="spusti($event, null)" data-nerasporedjeni>
          <h3 id="nerasp-naslov">Nisu raspoređeni ({{ nerasp().length }})</h3>
          @if (nerasp().length) {
            <ul>
              @for (s of nerasp(); track s.studentId) {
                <li draggable="true" (dragstart)="povuci($event, s)" (dragend)="vuceni.set(null)" [attr.data-nerasp]="s.studentId"
                    [class.novo]="jeNov(s.studentId) && !van(s)" [attr.data-novo]="jeNov(s.studentId) ? '' : null"
                    [class.van]="van(s)" [attr.data-van-testa]="van(s) ? '' : null">
                  @if (jeNov(s.studentId)) { <span class="oznaka-novo">novo</span> }
                  {{ s.prezime }} {{ s.ime }} <span class="indeks">{{ s.indeks }}</span>
                  @if (van(s)) { <span class="van-sada" data-van-sada><span aria-hidden="true">● </span>{{ vanTekst()(s) }}</span> }
                </li>
              }
            </ul>
          } @else {
            <p class="tiho">Svi koji su ušli imaju mesto.</p>
          }
        </section>
      }
      <app-ucionica-ponuda [student]="aktivni()" [jos]="jos()" (kasnije)="kasnije($event)" />

      <div class="okvir" [class]="'okvir o-' + raspored().tabla">
        <div class="mreza-okvir">
          <div class="mreza" role="group" aria-label="Učionica" [style.--kolone]="ekran().kolona" [style.--redova]="ekran().redova">
            @for (c of celije(); track c.kljuc) {
              @if (c.student; as s) {
                <button type="button" class="mesto kartica" [class.napolju]="napolju(s) && !van(s)" [class.van]="van(s)" [class.predao]="s.stanje === 'PREDAO'"
                        [class.nije]="s.stanje === 'NIJE_USAO' || s.stanje === 'PONISTEN'"
                        [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona"
                        [attr.aria-label]="opis(c, s)" [matMenuTriggerFor]="mAkcije" [matMenuTriggerData]="{ c, s }"
                        draggable="true" (dragstart)="povuci($event, s)" (dragend)="vuceni.set(null)"
                        (dragover)="preko($event)" (drop)="spusti($event, c.kljuc)"
                        [attr.data-mesto]="c.kljuc" [attr.data-student]="s.studentId" [attr.data-napolju]="napolju(s) ? '' : null" [attr.data-van-testa]="van(s) ? '' : null">
                  <span class="kl">{{ c.naziv }}</span>
                  <strong class="ime">{{ s.prezime }} {{ s.ime }}</strong>
                  <span class="indeks">{{ s.indeks }}@if (!s.fajl) { · grupa {{ s.grupaTesta ?? '—' }} }</span>
                  @if (van(s)) { <span class="van-sada" data-van-sada><span aria-hidden="true">● </span>{{ vanTekst()(s) }}</span> }
                  <span class="red"><app-status-chip class="chip" [tekst]="stanje(s).tekst" [ton]="stanje(s).ton" />
                    <span class="broj">{{ vreme()(s) }}</span></span>
                  @if (s.fajl; as f) {
                    @if (s.stanje !== 'NIJE_USAO') { <app-fajl-u-konzoli [fajl]="f" /> }
                  } @else if (s.stanje === 'RADI' || s.stanje === 'CEKA' || s.stanje === 'PREDAO') {
                    <span class="popuna"><progress [max]="s.ukupnoPolja || 1" [value]="s.popunjeno" aria-hidden="true"></progress>
                      <span class="broj">{{ s.popunjeno }}/{{ s.ukupnoPolja }}</span></span>
                  }
                  @if (s.napustanja || noviUredjaji(s) || s.drugaMreza) {
                    <span class="znaci">
                      @if (s.napustanja) { <span class="znak" [class.jak]="napolju(s)">izašao {{ s.napustanja }}× ({{ s.napustanjaSekundi }} s)</span> }
                      @if (noviUredjaji(s)) { <span class="znak sporedan">uređaj {{ s.promenaUredjaja }}×</span> }
                      @if (s.drugaMreza) { <span class="znak sporedan">druga mreža</span> }
                    </span>
                  }
                  @if (potvrdaIdentiteta()) {
                    <span class="identitet sporedan">@if (s.identitetPotvrdjen; as t) { <span class="potvrdjen">indeks ✓ {{ vremeIzIso(t) }}</span> }
                      @else if (s.stanje !== 'NIJE_USAO' && s.stanje !== 'PONISTEN') { <span class="znak">indeks nije potvrđen</span> }</span>
                  }
                  @if (stanjeTesta() === 'ZAVRSEN' && s.poeni !== null) { <span class="broj">{{ formatPoena(s.poeni) }} poena</span> }
                  @if (s.prepisivao) { <span class="znak jak sporedan">prepisivao</span> }
                </button>
              } @else if (aktivni(); as a) {
                <!-- ponuda „Gde sedi?“: jedan klik postavlja novog studenta -->
                <button type="button" class="mesto prazno cilj" [attr.aria-label]="c.naziv + ': slobodno mesto. Postavi ' + a.ime + ' ' + a.prezime"
                        [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona" (click)="smesti(c.kljuc, a)"
                        (dragover)="preko($event)" (drop)="spusti($event, c.kljuc)" [attr.data-mesto]="c.kljuc" data-cilj>
                  <span class="kl">{{ c.naziv }}</span>
                  <span class="tiho">ovde</span>
                </button>
              } @else {
                <button type="button" class="mesto prazno" [attr.aria-label]="c.naziv + ': slobodno mesto. Izaberi studenta'"
                        [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona"
                        [matMenuTriggerFor]="mSlobodno" [matMenuTriggerData]="{ c }" (dragover)="preko($event)" (drop)="spusti($event, c.kljuc)"
                        [attr.data-mesto]="c.kljuc">
                  <span class="kl">{{ c.naziv }}</span>
                  <span class="tiho">slobodno</span>
                </button>
              }
            }
          </div>
        </div>
        <div class="tabla" data-tabla>Tabla</div>
      </div>
    </div>

    <mat-menu #mSlobodno="matMenu">
      <ng-template matMenuContent let-c="c">
        @for (s of nerasp(); track s.studentId) {
          <button mat-menu-item type="button" (click)="smesti(c.kljuc, s)" [attr.data-smesti]="s.studentId">{{ s.prezime }} {{ s.ime }} · {{ s.indeks }}</button>
        } @empty {
          <button mat-menu-item type="button" disabled>Nema studenata bez mesta</button>
        }
      </ng-template>
    </mat-menu>

    <mat-menu #mAkcije="matMenu">
      <ng-template matMenuContent let-c="c" let-s="s">
        @if (potvrdaIdentiteta()) {
          @if (s.identitetPotvrdjen) {
            <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'povuci', student: s })">Povuci potvrdu indeksa</button>
          } @else if (indeksCeka(s)) {
            <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'potvrdi', student: s })" data-akcija-potvrdi>Potvrdi indeks</button>
          }
        }
        @if (s.stanje === 'RADI' || s.stanje === 'CEKA') {
          <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'produzi', student: s })">Produži</button>
        }
        @if (s.stanje === 'PREDAO' && stanjeTesta() === 'U_TOKU') {
          <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'vrati', student: s })">Vrati u rad</button>
        }
        <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'prepisivao', student: s, vrednost: !s.prepisivao })">
          {{ s.prepisivao ? 'Skini „prepisivao“' : 'Označi „prepisivao“' }}
        </button>
        @if (s.stanje !== 'PONISTEN' && s.stanje !== 'NIJE_USAO') {
          <button mat-menu-item type="button" class="opasno" (click)="radnja.emit({ vrsta: 'ponisti', student: s })">Poništi</button>
        }
        <button mat-menu-item type="button" (click)="ukloniSaMesta(c.kljuc)" data-ukloni-sa-mesta>
          <mat-icon svgIcon="close" aria-hidden="true" />Ukloni sa mesta
        </button>
      </ng-template>
    </mat-menu>
  `,
  styles: [STIL_UCIONICE, STIL_PONUDE],
})
export class Ucionica {
  readonly testId = input.required<number>();
  readonly studenti = input.required<readonly StudentKonzole[]>();
  readonly stanjeTesta = input.required<StanjeOnline>();
  readonly potvrdaIdentiteta = input(false);
  readonly samoRacunar = input(false);
  /** preostalo vreme studenta, isti sat kao tabela (funkcija roditelja) */
  readonly vreme = input.required<(s: StudentKonzole) => string>();
  /** „Van testa 0:42“ po satu servera (funkcija roditelja); bez nje lokalni sat */
  readonly vanTekst = input<(s: StudentKonzole) => string>(s => vanTestaTekst(s.napoljuOdMs ?? Date.now(), Date.now()));
  /** naziv testa za traku režima „Preko celog ekrana“ */
  readonly naziv = input('');
  readonly zbir = input<UcionicaZbir>({ usli: 0, predalo: 0, ukupno: 0, cekajuPotvrdu: 0 });
  readonly radnja = output<UcionicaRadnja>();
  /** ponuda „Gde sedi?“ (konzola je pravi i hrani, da red preživi promenu prikaza); bez nje nema ponude */
  readonly pracenje = input<PracenjeUlazaka | null>(null);

  protected readonly MIN = MIN_DIMENZIJA;
  protected readonly MAX = MAX_DIMENZIJA;
  protected readonly formatPoena = formatPoena;
  protected readonly vremeIzIso = vremeIzIso;
  protected readonly indeksCeka = indeksCeka;

  /** čita se po testu (i kad se test promeni); piše se samo kroz `postavljen` */
  protected readonly raspored = linkedSignal<Raspored>(() => ucitajRaspored(this.testId()));
  /** ušli bez mesta; novi (red ponude „Gde sedi?“) prvi */
  protected readonly nerasp = computed(() => {
    const bez = usliBezMesta(this.studenti(), this.raspored());
    const red = this.pracenje()?.aktivni(bez.map(s => s.studentId)) ?? [];
    const poId = new Map(bez.map(s => [s.studentId, s]));
    return [...red.map(id => poId.get(id)!), ...bez.filter(s => !red.includes(s.studentId))];
  });
  /** red ponude među ušlima bez mesta */
  private readonly noviRed = computed(() => this.pracenje()?.aktivni(this.nerasp().map(s => s.studentId)) ?? []);
  /** student kome se sada nudi mesto (prazna mesta su tada „ovde“, jedan klik); nema ponude bez slobodnog mesta */
  protected readonly aktivni = computed(() => {
    const id = this.noviRed()[0];
    if (id === undefined || !this.celije().some(c => c.student === null)) return null;
    return this.nerasp().find(s => s.studentId === id) ?? null;
  });
  protected readonly jos = computed(() => (this.aktivni() ? this.noviRed().length - 1 : 0));
  protected readonly ekran = computed(() => dimenzijeEkrana(this.raspored().tabla, this.raspored().redovi, this.raspored().kolone));
  /** mesta po redosledu čitanja na ekranu (isti redosled je i redosled tastature) */
  protected readonly celije = computed<Celija[]>(() => celijeMreze(this.raspored(), this.studenti()));
  protected readonly izlazili = computed(() => this.studenti().filter(s => s.napustanja > 0).length);
  /** „Proširi“: host preko celog prozora (deljeno sa Učionicom uživo) */
  private readonly punEkran = new PunEkran();
  protected readonly pun = this.punEkran.pun;

  protected postaviPun(da: boolean): void {
    this.punEkran.postavi(da);
  }

  protected rotirajTablu(): void {
    this.izmene.rotirajTablu();
  }

  protected readonly stanje = stanjeUKonzoli;
  protected napolju(s: StudentKonzole): boolean { return napoljuDugo(s); }
  /** Oznaka „uređaj N×“ ima smisla samo na testu koji sme i na telefonu. */
  protected noviUredjaji(s: StudentKonzole): boolean { return s.promenaUredjaja > 0 && !this.samoRacunar(); }
  protected van(s: StudentKonzole): boolean { return jeVanTestaSada(s); }

  protected opis(c: Celija, s: StudentKonzole): string {
    const delovi = [`${c.naziv}: ${s.ime} ${s.prezime}`, s.indeks, `grupa ${s.grupaTesta ?? 'nema'}`, this.stanje(s).tekst];
    if (s.fajl) {
      if (s.stanje !== 'NIJE_USAO') delovi.push(tokFajla(s.fajl), ...oznakeFajla(s.fajl).map(o => o.tekst), this.vreme()(s));
    } else if (s.stanje === 'RADI' || s.stanje === 'CEKA' || s.stanje === 'PREDAO') delovi.push(`popunjeno ${s.popunjeno} od ${s.ukupnoPolja}`, this.vreme()(s));
    if (s.napustanja) delovi.push(`izašao ${s.napustanja} puta, ukupno ${s.napustanjaSekundi} sekundi`);
    if (this.van(s)) delovi.push(`SADA van testa, ${this.vanTekst()(s).replace('Van testa ', '')}`);
    if (this.napolju(s)) delovi.push('dugo napolju');
    if (this.noviUredjaji(s)) delovi.push('promenio uređaj');
    if (s.drugaMreza) delovi.push('druga mreža');
    if (this.potvrdaIdentiteta()) delovi.push(s.identitetPotvrdjen ? 'indeks potvrđen' : 'indeks nije potvrđen');
    if (s.prepisivao) delovi.push('označen kao prepisivao');
    return delovi.join(', ') + '. Otvori radnje';
  }

  /** dimenzije, rotacija, smeštanje i prevlačenje (deljeno sa Učionicom uživo); raspored se pamti po testu */
  private readonly flip = new FlipRotacija();
  private readonly izmene = new UredjivanjeRasporeda(this.raspored, r => sacuvajRaspored(this.testId(), r), p => this.flip.izvedi(p));
  protected readonly vuceni = this.izmene.vuceni;

  protected dimenzija(polje: 'redovi' | 'kolone', el: HTMLInputElement): void {
    this.izmene.dimenzija(polje, el);
  }

  protected smesti(kljuc: string, s: StudentKonzole): void {
    this.izmene.smesti(kljuc, s.studentId);
    this.pracenje()?.skloni(s.studentId);
  }

  protected jeNov(studentId: number): boolean {
    return this.noviRed().includes(studentId);
  }

  /** „Kasnije“: student ostaje u traci, bez novog iskakanja */
  protected kasnije(studentId: number): void {
    this.pracenje()?.skloni(studentId);
  }

  protected ukloniSaMesta(kljuc: string): void {
    this.izmene.ukloniSaMesta(kljuc);
  }

  protected povuci(e: DragEvent, s: StudentKonzole): void {
    this.izmene.povuci(e, s.studentId);
  }

  protected preko(e: DragEvent): void {
    this.izmene.preko(e);
  }

  /** `kljuc` = mesto, `null` = traka „Nisu raspoređeni“ (skida sa mesta) */
  protected spusti(e: DragEvent, kljuc: string | null): void {
    this.izmene.spusti(e, kljuc);
  }
}
