import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { filter } from 'rxjs';

import { ConfirmDialog } from '../../../../shared/ui/confirm-dialog';
import { FlipRotacija } from '../ucionica/flip-rotacija';
import { UcionicaPonuda } from '../ucionica/ponuda-mesta';
import { PunEkran } from '../ucionica/pun-ekran';
import {
  CelijaMreze, MAX_DIMENZIJA, MIN_DIMENZIJA, Raspored, celijeMreze, dimenzijeEkrana, nerasporedjeni, prazanRaspored, sacuvajRasporedPoKljucu,
  ucitajRasporedPoKljucu,
} from '../ucionica/ucionica.model';
import { PracenjeUlazaka } from '../ucionica/ulasci';
import { jeVanTestaSada, vanTestaTekst } from '../../data-access/online.pravila';
import { STIL_PONUDE, STIL_UCIONICE } from '../ucionica/ucionica.stil';
import { UredjivanjeRasporeda } from '../ucionica/uredjivanje-rasporeda';
import {
  RASPORED_KLJUC, RedTesta, StudentUcionice, ZbirTesta, ciljeviPotvrde, deloviReda, grupeStudenta, imaRadnji, napoljuUkupno, vanSada,
  stanjeIndeksa,
} from './ucionica-uzivo.model';

/** Radnja sa spojene kartice: `potvrdi-sve` važi za sve praćene testove studenta, ostale za jedan test (`red`). */
export interface RadnjaUzivo {
  vrsta: 'potvrdi-sve' | 'povuci' | 'produzi' | 'vrati' | 'ponisti' | 'prepisivao';
  student: StudentUcionice;
  red?: RedTesta;
  /** samo za `prepisivao` */
  vrednost?: boolean;
}

type Celija = CelijaMreze<StudentUcionice>;

/**
 * Mreža strane „Učionica uživo“: isti izgled i ponašanje kao prikaz Učionica jednog testa (deli stil, „Proširi“, izmene rasporeda i
 * raspored mesta iz `ucionica/`), ali je kartica **student spojen preko svih praćenih testova**: ime, indeks i grupa, pa po red za
 * svaki test („Zadaci · 7/13 · 23:10“, „Teorija · predao · 18/20“, „Teorija · nije ušao“); test na kome sada radi je istaknut.
 * Kartica je narandžasta kad je student ukupno van testova bar `PRAG_IZLASKA_S` s. Raspored je po studentu i jedan za sve testove
 * (`RASPORED_KLJUC`), pa se studenti drugog termina samo dopune. U traci „Nisu raspoređeni“ su oni koji su ušli u bar jedan test.
 * Radnje javlja strani (`radnja`); meni kartice: „Potvrdi indeks“ (svi testovi), pa radnje grupisane po testu, pa „Ukloni sa mesta“.
 */
@Component({
  selector: 'app-mreza-uzivo',
  imports: [MatIcon, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger, UcionicaPonuda],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koren" [class.pun]="pun()" [attr.data-pun]="pun() ? '' : null">
      @if (pun()) {
        <header class="traka" data-traka>
          <strong class="naslov">Učionica uživo</strong>
          @for (z of zbirovi(); track z.testId) {
            <span class="zbir-testa" [attr.data-zbir-testa]="z.testId"><strong>{{ z.kratak }}:</strong> {{ opisZbira(z) }}</span>
          }
          <span class="razmak"></span>
          <button type="button" class="dugme" (click)="rotirajTablu()" data-rotiraj>Rotiraj (tabla: {{ raspored().tabla }})</button>
          <button type="button" class="dugme" (click)="postaviPun(false)" data-zatvori>Zatvori</button>
        </header>
      } @else {
        <div class="podesavanja">
          <label>Redova (klupa)
            <input type="number" [min]="MIN" [max]="MAX" [value]="raspored().redovi" (change)="izmene.dimenzija('redovi', $any($event.target))" data-redovi />
          </label>
          <label>Računara u redu
            <input type="number" [min]="MIN" [max]="MAX" [value]="raspored().kolone" (change)="izmene.dimenzija('kolone', $any($event.target))" data-kolone />
          </label>
          <button type="button" class="dugme" (click)="rotirajTablu()" data-rotiraj>Rotiraj (tabla: {{ raspored().tabla }})</button>
          <button type="button" class="dugme" (click)="postaviPun(true)" data-prosiri>Proširi</button>
          <button type="button" class="dugme" (click)="isprazni()" data-isprazni>Isprazni raspored</button>
        </div>

        <section class="nerasp" aria-labelledby="nerasp-uzivo-naslov" (dragover)="izmene.preko($event)" (drop)="izmene.spusti($event, null)" data-nerasporedjeni>
          <h3 id="nerasp-uzivo-naslov">Nisu raspoređeni ({{ nerasp().length }})</h3>
          @if (nerasp().length) {
            <ul>
              @for (s of nerasp(); track s.studentId) {
                <li draggable="true" (dragstart)="izmene.povuci($event, s.studentId)" (dragend)="izmene.vuceni.set(null)" [attr.data-nerasp]="s.studentId"
                    [class.novo]="jeNov(s.studentId) && !van(s)" [attr.data-novo]="jeNov(s.studentId) ? '' : null"
                    [class.van]="van(s)" [attr.data-van-testa]="van(s) ? '' : null">
                  @if (jeNov(s.studentId)) { <span class="oznaka-novo">novo</span> }
                  {{ s.prezime }} {{ s.ime }} <span class="indeks">{{ s.indeks }}</span>
                  @for (r of s.redovi; track $index) {
                    @if (jeVanTestaSada(r.s)) { <span class="van-sada" data-van-sada><span aria-hidden="true">● </span>{{ vanTekst()(r) }}</span> }
                  }
                </li>
              }
            </ul>
          } @else {
            <p class="tiho">Svi koji su ušli u test imaju mesto.</p>
          }
        </section>
      }
      <app-ucionica-ponuda [student]="aktivni()" [jos]="jos()" (kasnije)="pracenje.skloni($event)" />

      <div class="okvir" [class]="'okvir o-' + raspored().tabla">
        <div class="mreza-okvir">
          <div class="mreza" role="group" aria-label="Učionica uživo" [style.--kolone]="ekran().kolona" [style.--redova]="ekran().redova"
               [style.--visina-mesta]="visinaMesta()">
            @for (c of celije(); track c.kljuc) {
              @if (c.student; as s) {
                <button type="button" class="mesto kartica" [class.napolju]="napolju(s) && !van(s)" [class.van]="van(s)" [class.predao]="sviPredali(s)" [class.nije]="!s.usao"
                        [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona"
                        [attr.aria-label]="opis(c, s)" [matMenuTriggerFor]="mAkcije" [matMenuTriggerData]="{ c, s }"
                        draggable="true" (dragstart)="izmene.povuci($event, s.studentId)" (dragend)="izmene.vuceni.set(null)"
                        (dragover)="izmene.preko($event)" (drop)="izmene.spusti($event, c.kljuc)"
                        [attr.data-mesto]="c.kljuc" [attr.data-student]="s.studentId" [attr.data-napolju]="napolju(s) ? '' : null" [attr.data-van-testa]="van(s) ? '' : null">
                  <span class="kl">{{ c.naziv }}</span>
                  <strong class="ime">{{ s.prezime }} {{ s.ime }}</strong>
                  <span class="indeks">{{ indeksIGrupa(s) }}</span>
                  @for (r of s.redovi; track r.testId) {
                    <span class="red-testa" [class.radi]="r.s.stanje === 'RADI'" [class.ugaseno]="r.s.stanje === 'NIJE_USAO' || r.s.stanje === 'PONISTEN'"
                          [attr.data-red-testa]="r.testId">
                      <span class="kratak">{{ r.kratak }}</span>
                      @for (d of delovi(r); track $index) { <span class="deo">· {{ d }}</span> }
                      @if (jeVanTestaSada(r.s)) { <span class="van-sada" data-van-sada><span aria-hidden="true">● </span>{{ vanTekst()(r) }}</span> }
                      @if (r.s.napustanja) { <span class="znak sporedan" [class.jak]="napolju(s)">izašao {{ r.s.napustanja }}× ({{ r.s.napustanjaSekundi }} s)</span> }
                      @if (r.s.prepisivao) { <span class="znak jak sporedan">prepisivao</span> }
                    </span>
                  }
                  @if (napolju(s) && brojTestovaSaIzlaskom(s) > 1) { <span class="znak jak" data-ukupno-napolju>⚠ ukupno napolju {{ s.napustanjaSekundi }} s</span> }
                  @switch (indeks(s)) {
                    @case ('potvrdjen') { <span class="potvrdjen sporedan" data-indeks="potvrdjen">indeks ✓</span> }
                    @case ('ceka') { <span class="znak sporedan" data-indeks="ceka">indeks nije potvrđen</span> }
                  }
                </button>
              } @else if (aktivni(); as a) {
                <!-- ponuda „Gde sedi?“: jedan klik postavlja novog studenta -->
                <button type="button" class="mesto prazno cilj" [attr.aria-label]="c.naziv + ': slobodno mesto. Postavi ' + a.ime + ' ' + a.prezime"
                        [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona" (click)="smesti(c.kljuc, a.studentId)"
                        (dragover)="izmene.preko($event)" (drop)="izmene.spusti($event, c.kljuc)" [attr.data-mesto]="c.kljuc" data-cilj>
                  <span class="kl">{{ c.naziv }}</span>
                  <span class="tiho">ovde</span>
                </button>
              } @else {
                <button type="button" class="mesto prazno" [attr.aria-label]="c.naziv + ': slobodno mesto. Izaberi studenta'"
                        [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona"
                        [matMenuTriggerFor]="mSlobodno" [matMenuTriggerData]="{ c }" (dragover)="izmene.preko($event)" (drop)="izmene.spusti($event, c.kljuc)"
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
          <button mat-menu-item type="button" (click)="smesti(c.kljuc, s.studentId)" [attr.data-smesti]="s.studentId">{{ s.prezime }} {{ s.ime }} · {{ s.indeks }}</button>
        } @empty {
          <button mat-menu-item type="button" disabled>Nema studenata bez mesta</button>
        }
      </ng-template>
    </mat-menu>

    <mat-menu #mAkcije="matMenu" class="meni-uzivo">
      <ng-template matMenuContent let-c="c" let-s="s">
        @if (ciljevi(s).length) {
          <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'potvrdi-sve', student: s })" data-akcija-potvrdi-sve>
            {{ ciljevi(s).length > 1 ? 'Potvrdi indeks (na ' + ciljevi(s).length + ' testa)' : 'Potvrdi indeks' }}
          </button>
        }
        @for (r of s.redovi; track r.testId) {
          @if (imaRadnji(r)) {
            <div role="group" class="grupa-menija" [attr.aria-label]="r.kratak" [attr.data-grupa-testa]="r.testId">
              <div class="naslov-grupe" aria-hidden="true">{{ r.kratak }}</div>
              @if (r.potvrdaIdentiteta && r.s.identitetPotvrdjen) {
                <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'povuci', student: s, red: r })" data-akcija="povuci">Povuci potvrdu indeksa</button>
              }
              @if (r.s.stanje === 'RADI' || r.s.stanje === 'CEKA') {
                <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'produzi', student: s, red: r })" data-akcija="produzi">Produži</button>
              }
              @if (r.s.stanje === 'PREDAO' && r.stanjeTesta === 'U_TOKU') {
                <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'vrati', student: s, red: r })" data-akcija="vrati">Vrati u rad</button>
              }
              <button mat-menu-item type="button" (click)="radnja.emit({ vrsta: 'prepisivao', student: s, red: r, vrednost: !r.s.prepisivao })" data-akcija="prepisivao">
                {{ r.s.prepisivao ? 'Skini „prepisivao“' : 'Označi „prepisivao“' }}
              </button>
              <button mat-menu-item type="button" class="opasno" (click)="radnja.emit({ vrsta: 'ponisti', student: s, red: r })" data-akcija="ponisti">Poništi</button>
            </div>
          }
        }
        <button mat-menu-item type="button" (click)="izmene.ukloniSaMesta(c.kljuc)" data-ukloni-sa-mesta>
          <mat-icon svgIcon="close" aria-hidden="true" />Ukloni sa mesta
        </button>
      </ng-template>
    </mat-menu>
  `,
  styles: [STIL_UCIONICE, STIL_PONUDE, `
    .red-testa { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 5px; width: 100%; padding: 1px 4px; border-left: 3px solid transparent;
      border-radius: var(--radius-sm); font-size: 12.5px; }
    .red-testa .kratak { font-weight: 600; }
    .red-testa .deo { font-family: var(--font-mono); }
    .red-testa.radi { border-left-color: var(--primary); background: var(--primary-soft); color: var(--primary-soft-ink); font-weight: 600; }
    .red-testa.ugaseno { color: var(--ink-2); }
    .pun .red-testa { font-size: clamp(9px, 1.5vmin, 14px); }
    .zbir-testa { white-space: nowrap; }
    @container (max-height: 120px) { .red-testa .znak { display: none; } }
  `, `
    ::ng-deep .meni-uzivo .grupa-menija { border-top: 1px solid var(--line); }
    ::ng-deep .meni-uzivo .naslov-grupe { padding: 8px 16px 2px; color: var(--ink-2); font-size: 12px; font-weight: 700; letter-spacing: .04em;
      text-transform: uppercase; }
  `],
})
export class MrezaUzivo {
  readonly studenti = input.required<readonly StudentUcionice[]>();
  readonly zbirovi = input<readonly ZbirTesta[]>([]);
  /** preostalo vreme reda (sat servera tog testa); funkcija strane */
  readonly vreme = input.required<(r: RedTesta) => string>();
  /** „Van testa 0:42“ za red (sat servera tog testa); funkcija strane, bez nje lokalni sat */
  readonly vanTekst = input<(r: RedTesta) => string>(r => vanTestaTekst(r.s.napoljuOdMs ?? Date.now(), Date.now()));
  readonly radnja = output<RadnjaUzivo>();
  /** svi praćeni testovi su učitani (strana): tek tada se porede ušli između dva osvežavanja */
  readonly spremno = input(false);
  /** skup praćenih testova (strana); kad se promeni, ušli se uzimaju kao polazno stanje, bez ponude */
  readonly osnova = input('');

  protected readonly MIN = MIN_DIMENZIJA;
  protected readonly MAX = MAX_DIMENZIJA;
  private readonly dialog = inject(MatDialog);

  /** jedan raspored za sve testove (mesto -> student), u pregledaču nastavnika */
  protected readonly raspored = signal<Raspored>(ucitajRasporedPoKljucu(RASPORED_KLJUC));
  private readonly flip = new FlipRotacija();
  protected readonly izmene = new UredjivanjeRasporeda(this.raspored, r => sacuvajRasporedPoKljucu(RASPORED_KLJUC, r), p => this.flip.izvedi(p));
  /** ponuda „Gde sedi?“: ko uđe između dva osvežavanja ide u red; nudi se jedan po jedan */
  protected readonly pracenje = new PracenjeUlazaka();
  private poslednjaOsnova: string | null = null;
  /** ušli u bar jedan praćen test bez mesta; novi (red ponude) prvi */
  protected readonly nerasp = computed(() => {
    const bez = nerasporedjeni(this.studenti().filter(s => s.usao), this.raspored());
    const red = this.pracenje.aktivni(bez.map(s => s.studentId));
    const poId = new Map(bez.map(s => [s.studentId, s]));
    return [...red.map(id => poId.get(id)!), ...bez.filter(s => !red.includes(s.studentId))];
  });
  private readonly noviRed = computed(() => this.pracenje.aktivni(this.nerasp().map(s => s.studentId)));
  /** student kome se sada nudi mesto; nema ponude bez slobodnog mesta */
  protected readonly aktivni = computed(() => {
    const id = this.noviRed()[0];
    if (id === undefined || !this.celije().some(c => c.student === null)) return null;
    return this.nerasp().find(s => s.studentId === id) ?? null;
  });
  protected readonly jos = computed(() => (this.aktivni() ? this.noviRed().length - 1 : 0));
  /** sva mesta iste visine; kartica ima po red za svaki test, pa je mesto više kad se prati više testova */
  protected readonly visinaMesta = computed(() => {
    const n = Math.max(1, ...this.studenti().map(s => s.redovi.length));
    return `${6.5 + 1.9 * n}rem`;
  });
  protected readonly ekran = computed(() => dimenzijeEkrana(this.raspored().tabla, this.raspored().redovi, this.raspored().kolone));
  protected readonly celije = computed<Celija[]>(() => celijeMreze(this.raspored(), this.studenti()));
  private readonly punEkran = new PunEkran();
  protected readonly pun = this.punEkran.pun;

  protected readonly imaRadnji = imaRadnji;
  protected readonly ciljevi = ciljeviPotvrde;
  protected readonly indeks = stanjeIndeksa;
  protected readonly napolju = napoljuUkupno;
  protected readonly jeVanTestaSada = jeVanTestaSada;
  protected readonly van = vanSada;

  constructor() {
    effect(() => {
      if (!this.spremno()) return;
      const osnova = this.osnova();
      const ids = nerasporedjeni(this.studenti().filter(s => s.usao), this.raspored()).map(s => s.studentId);
      untracked(() => {
        if (osnova === this.poslednjaOsnova) this.pracenje.azuriraj(ids);
        else this.pracenje.upoznaj(ids);
        this.poslednjaOsnova = osnova;
      });
    });
  }

  protected jeNov(studentId: number): boolean {
    return this.noviRed().includes(studentId);
  }

  /** smeštanje kroz meni ili ponudu: postavljen student izlazi iz reda ponude */
  protected smesti(kljuc: string, studentId: number): void {
    this.izmene.smesti(kljuc, studentId);
    this.pracenje.skloni(studentId);
  }

  protected postaviPun(da: boolean): void {
    this.punEkran.postavi(da);
  }

  protected rotirajTablu(): void {
    this.izmene.rotirajTablu();
  }

  /** „Isprazni raspored“: sva mesta slobodna, dimenzije i strana table ostaju; uz potvrdu. */
  protected isprazni(): void {
    ConfirmDialog.otvori(this.dialog, {
      naslov: 'Isprazniti raspored?',
      tekst: 'Svi studenti ostaju bez mesta (vraćaju se u „Nisu raspoređeni“). Broj klupa i računara i strana table ostaju.',
      potvrdi: 'Isprazni', destruktivno: true,
    }).pipe(filter(Boolean)).subscribe(() => {
      const r = this.raspored();
      this.izmene.postavljen({ ...prazanRaspored(), redovi: r.redovi, kolone: r.kolone, tabla: r.tabla });
    });
  }

  protected opisZbira(z: ZbirTesta): string {
    const d = [`ušlo ${z.usli}`, `predalo ${z.predalo} od ${z.ukupno}`];
    if (z.potvrdaIdentiteta) d.push(`čeka potvrdu ${z.cekajuPotvrdu}`);
    if (z.izlazili) d.push(`izlazili ${z.izlazili}`);
    return d.join(' · ');
  }

  protected indeksIGrupa(s: StudentUcionice): string {
    const g = grupeStudenta(s);
    return g ? `${s.indeks} · ${g}` : s.indeks;
  }

  protected delovi(r: RedTesta): string[] {
    return deloviReda(r, this.vreme()(r));
  }

  protected sviPredali(s: StudentUcionice): boolean {
    const usli = s.redovi.filter(r => r.s.stanje !== 'NIJE_USAO');
    return usli.length > 0 && usli.every(r => r.s.stanje === 'PREDAO');
  }

  protected brojTestovaSaIzlaskom(s: StudentUcionice): number {
    return s.redovi.filter(r => r.s.napustanja > 0).length;
  }

  protected opis(c: Celija, s: StudentUcionice): string {
    const delovi = [`${c.naziv}: ${s.ime} ${s.prezime}`, s.indeks];
    const g = grupeStudenta(s);
    if (g) delovi.push(g);
    for (const r of s.redovi) {
      const red = [r.kratak, ...this.delovi(r)];
      if (r.s.stanje === 'RADI') red.push('radi sada');
      if (jeVanTestaSada(r.s)) red.push(`SADA van testa, ${this.vanTekst()(r).replace('Van testa ', '')}`);
      if (r.s.napustanja) red.push(`izašao ${r.s.napustanja} puta, ${r.s.napustanjaSekundi} sekundi`);
      if (r.s.prepisivao) red.push('označen kao prepisivao');
      delovi.push(red.join(' '));
    }
    if (this.napolju(s)) delovi.push(`dugo napolju, ukupno ${s.napustanjaSekundi} sekundi`);
    const i = stanjeIndeksa(s);
    if (i) delovi.push(i === 'potvrdjen' ? 'indeks potvrđen' : 'indeks nije potvrđen');
    return delovi.join(', ') + '. Otvori radnje';
  }
}
