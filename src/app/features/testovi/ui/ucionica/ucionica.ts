import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';

import { StatusChip } from '../../../../shared/ui/status-chip';
import { StanjeOnline, StudentKonzole } from '../../data-access/online.models';
import { NAZIV_STANJA_PRIMERKA, TON_STANJA_PRIMERKA, formatPoena, vremeIzIso } from '../../data-access/online.pravila';
import {
  MAX_DIMENZIJA, MIN_DIMENZIJA, PRAG_NAPOLJU_SEKUNDI, PrikazKonzole, Raspored, dimenzijeEkrana, indeksCeka, kljucMesta, napoljuDugo,
  nazivMesta, nerasporedjeni, ogranici, polozaj, postavi, rotiraj, sacuvajPrikaz, sacuvajRaspored, ucitajRaspored, ukloni,
} from './ucionica.model';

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

/** Esc zatvara režim samo kad nema otvorenog menija ili dijaloga (CDK overlay): njima Esc pripada prvi. */
export function escZatvaraRezim(e: Pick<KeyboardEvent, 'key' | 'defaultPrevented'>, overlayOtvoren: boolean): boolean {
  return e.key === 'Escape' && !e.defaultPrevented && !overlayOtvoren;
}

interface Celija {
  /** klupa (red) i računar (kolona) kako ih numeriše oznaka mesta */
  red: number;
  kolona: number;
  /** mesto u mreži na ekranu, od 1 (zavisi od strane table) */
  ekranRed: number;
  ekranKolona: number;
  kljuc: string;
  naziv: string;
  student: StudentKonzole | null;
}

/**
 * Prikaz **Učionica** kartice Uživo: mreža klupa × računara sa karticom studenta na svakom mestu. Tabla je podrazumevano levo
 * (klupe su kolone, prva uz tablu, računari odozgo nadole), „Rotiraj“ vrti tablu levo → dole → desno → gore; menja se samo prikaz,
 * mesta zadržavaju oznake i studente. „Proširi“ prekriva ceo prozor aplikacije (bez Fullscreen API) i skalira mrežu da sva mesta
 * staju bez skrolovanja. Raspored je samo u pregledaču nastavnika (`localStorage`, po testu), bez API poziva. Radnje ne izvršava
 * sama: javlja ih roditelju (`radnja`), koji zove iste metode kao tabela. Prevlačenje je dodatak; sve radi i tastaturom kroz menije.
 */
@Component({
  selector: 'app-ucionica',
  imports: [MatIcon, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger, StatusChip],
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
                <li draggable="true" (dragstart)="povuci($event, s)" (dragend)="vuceni.set(null)" [attr.data-nerasp]="s.studentId">
                  {{ s.prezime }} {{ s.ime }} <span class="indeks">{{ s.indeks }}</span>
                </li>
              }
            </ul>
          } @else {
            <p class="tiho">Svi studenti sa spiska imaju mesto.</p>
          }
        </section>
      }

      <div class="okvir" [class]="'okvir o-' + raspored().tabla">
        <div class="mreza-okvir">
          <div class="mreza" role="group" aria-label="Učionica" [style.--kolone]="ekran().kolona" [style.--redova]="ekran().redova">
            @for (c of celije(); track c.kljuc) {
              @if (c.student; as s) {
                <button type="button" class="mesto kartica" [class.napolju]="napolju(s)" [class.predao]="s.stanje === 'PREDAO'"
                        [class.nije]="s.stanje === 'NIJE_USAO' || s.stanje === 'PONISTEN'"
                        [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona"
                        [attr.aria-label]="opis(c, s)" [matMenuTriggerFor]="mAkcije" [matMenuTriggerData]="{ c, s }"
                        draggable="true" (dragstart)="povuci($event, s)" (dragend)="vuceni.set(null)"
                        (dragover)="preko($event)" (drop)="spusti($event, c.kljuc)"
                        [attr.data-mesto]="c.kljuc" [attr.data-student]="s.studentId" [attr.data-napolju]="napolju(s) ? '' : null">
                  <span class="kl">{{ c.naziv }}</span>
                  <strong class="ime">{{ s.prezime }} {{ s.ime }}</strong>
                  <span class="indeks">{{ s.indeks }} · grupa {{ s.grupaTesta ?? '—' }}</span>
                  <span class="red"><app-status-chip class="chip" [tekst]="stanje(s)" [ton]="ton(s)" />
                    <span class="broj">{{ vreme()(s) }}</span></span>
                  @if (s.stanje === 'RADI' || s.stanje === 'CEKA' || s.stanje === 'PREDAO') {
                    <span class="popuna"><progress [max]="s.ukupnoPolja || 1" [value]="s.popunjeno" aria-hidden="true"></progress>
                      <span class="broj">{{ s.popunjeno }}/{{ s.ukupnoPolja }}</span></span>
                  }
                  @if (s.napustanja || s.promenaUredjaja || s.drugaMreza) {
                    <span class="znaci">
                      @if (s.napustanja) { <span class="znak" [class.jak]="napolju(s)">izašao {{ s.napustanja }}× ({{ s.napustanjaSekundi }} s)</span> }
                      @if (s.promenaUredjaja) { <span class="znak sporedan">uređaj {{ s.promenaUredjaja }}×</span> }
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
  styles: `
    :host { display: block; }
    .tiho { color: var(--ink-2); }
    .podesavanja { display: flex; flex-wrap: wrap; gap: 16px; margin-bottom: 10px; font-size: 13px; color: var(--ink-2); }
    .podesavanja label { display: flex; align-items: center; gap: 6px; }
    .podesavanja input { width: 56px; padding: 4px 6px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; }
    .nerasp { margin-bottom: 12px; padding: 8px 12px; border: 1px dashed var(--line); border-radius: var(--radius); background: var(--surface); }
    .nerasp h3 { margin: 0 0 6px; font-size: 13px; color: var(--ink-2); }
    .nerasp p { margin: 0; font-size: 13px; }
    .nerasp ul { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .nerasp li { padding: 3px 10px; border: 1px solid var(--line); border-radius: 999px; font-size: 13px; cursor: grab; }
    .indeks { color: var(--ink-2); font-family: var(--font-mono); font-size: 12px; }
    .dugme { padding: 4px 12px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; cursor: pointer; }
    .okvir { display: flex; gap: 10px; }
    .okvir.o-dole { flex-direction: column; }
    .okvir.o-gore { flex-direction: column; }
    .okvir.o-levo .tabla, .okvir.o-gore .tabla { order: -1; }
    .okvir.o-levo .tabla, .okvir.o-desno .tabla { writing-mode: vertical-rl; padding: 8px 10px; }
    .mreza-okvir { flex: 1; min-width: 0; min-height: 0; overflow-x: auto; padding-bottom: 4px; }
    .mreza { display: grid; grid-template-columns: repeat(var(--kolone, 3), minmax(160px, 1fr)); gap: 8px; }
    /* preko celog ekrana (fixed, iznad shell-a; CDK overlay je na 1000): sva mesta staju bez skrolovanja */
    .koren.pun { position: fixed; inset: 0; z-index: 500; display: flex; flex-direction: column; gap: 8px; padding: 8px; background: var(--bg); color: var(--ink); }
    .traka { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; font-size: 14px; }
    .traka .naslov { font-size: 15px; }
    .razmak { flex: 1; }
    .pun .okvir { flex: 1; min-height: 0; }
    .pun .mreza-okvir { overflow: hidden; padding: 0; }
    .pun .mreza { height: 100%; gap: 4px; grid-template-columns: repeat(var(--kolone, 3), minmax(0, 1fr)); grid-template-rows: repeat(var(--redova, 5), minmax(0, 1fr)); }
    .pun .mesto { container-type: size; min-height: 0; min-width: 0; overflow: hidden; gap: 1px; padding: 4px 6px; font-size: clamp(9px, 1.6vmin, 15px); }
    .pun .ime { font-size: clamp(10px, 2vmin, 18px); }
    .pun .tabla { padding-block: 4px; }
    .pun .okvir.o-levo .tabla, .pun .okvir.o-desno .tabla { padding: 8px 4px; }
    @container (max-height: 120px) { .indeks, .chip { display: none; } }
    @container (max-height: 80px) { .kl, .sporedan { display: none; } }
    .mesto { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-height: 76px; padding: 8px 10px; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); color: var(--ink); font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
    .mesto.prazno { align-items: center; justify-content: center; border-style: dashed; background: transparent; }
    .kl { color: var(--ink-2); font-size: 11.5px; }
    .ime { font-size: 14px; overflow-wrap: anywhere; }
    .red, .popuna { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .popuna progress { width: 70px; height: 8px; accent-color: var(--ok); }
    .broj { font-family: var(--font-mono); font-size: 12.5px; }
    .znaci { display: flex; flex-wrap: wrap; gap: 4px; }
    .znak { padding: 1px 6px; border-radius: 999px; background: var(--warn-soft); font-size: 12px; }
    .potvrdjen { color: var(--ok); font-family: var(--font-mono); font-size: 12px; }
    .kartica.predao { border-color: var(--ok); }
    .kartica.nije { opacity: .75; }
    /* ukupno napolju >= PRAG_NAPOLJU_SEKUNDI: narandžasta, debeo okvir i traka sa leve strane (ne samo boja) */
    .kartica.napolju { border: 2px solid var(--warn); border-left-width: 8px; background: var(--warn-soft); box-shadow: 0 0 0 2px var(--warn-soft); }
    .kartica.napolju .znak { background: var(--surface); border: 1px solid var(--warn); }
    .znak.jak { font-weight: 700; border: 1px solid var(--warn); }
    .tabla { padding: 8px; border-radius: var(--radius-sm); background: var(--ink); color: var(--surface); text-align: center;
      font-size: 13px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; }
    .opasno { color: var(--danger); }
    @media (max-width: 600px) { .koren:not(.pun) .mreza { grid-template-columns: repeat(var(--kolone, 3), minmax(140px, 1fr)); } }
  `,
})
export class Ucionica {
  readonly testId = input.required<number>();
  readonly studenti = input.required<readonly StudentKonzole[]>();
  readonly stanjeTesta = input.required<StanjeOnline>();
  readonly potvrdaIdentiteta = input(false);
  /** preostalo vreme studenta, isti sat kao tabela (funkcija roditelja) */
  readonly vreme = input.required<(s: StudentKonzole) => string>();
  /** naziv testa za traku režima „Preko celog ekrana“ */
  readonly naziv = input('');
  readonly zbir = input<UcionicaZbir>({ usli: 0, predalo: 0, ukupno: 0, cekajuPotvrdu: 0 });
  readonly radnja = output<UcionicaRadnja>();

  protected readonly MIN = MIN_DIMENZIJA;
  protected readonly MAX = MAX_DIMENZIJA;
  protected readonly PRAG = PRAG_NAPOLJU_SEKUNDI;
  protected readonly formatPoena = formatPoena;
  protected readonly vremeIzIso = vremeIzIso;
  protected readonly indeksCeka = indeksCeka;
  protected readonly vuceni = signal<number | null>(null);

  /** čita se po testu (i kad se test promeni); piše se samo kroz `postavljen` */
  protected readonly raspored = linkedSignal<Raspored>(() => ucitajRaspored(this.testId()));
  protected readonly nerasp = computed(() => nerasporedjeni(this.studenti(), this.raspored()));
  protected readonly ekran = computed(() => dimenzijeEkrana(this.raspored().tabla, this.raspored().redovi, this.raspored().kolone));
  /** mesta po redosledu čitanja na ekranu (isti redosled je i redosled tastature) */
  protected readonly celije = computed<Celija[]>(() => {
    const r = this.raspored();
    const poId = new Map(this.studenti().map(s => [s.studentId, s]));
    const sva: Celija[] = [];
    for (let red = 1; red <= r.redovi; red++) {
      for (let kolona = 1; kolona <= r.kolone; kolona++) {
        const kljuc = kljucMesta(red, kolona);
        const p = polozaj(r.tabla, red, kolona, r.redovi, r.kolone);
        sva.push({ red, kolona, kljuc, naziv: nazivMesta(red, kolona), student: poId.get(r.mesta[kljuc]) ?? null,
          ekranRed: p.red + 1, ekranKolona: p.kolona + 1 });
      }
    }
    return sva.sort((a, b) => a.ekranRed - b.ekranRed || a.ekranKolona - b.ekranKolona);
  });
  protected readonly izlazili = computed(() => this.studenti().filter(s => s.napustanja > 0).length);
  protected readonly pun = signal(false);
  private readonly dokument = inject(DOCUMENT);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // capture: meni i dijalog (CDK overlay) još postoje kad stigne Esc, pa im on pripada prvi
    const esc = (e: KeyboardEvent) => {
      if (this.pun() && escZatvaraRezim(e, !!this.dokument.querySelector('.cdk-overlay-container .cdk-overlay-pane'))) this.postaviPun(false);
    };
    this.dokument.addEventListener('keydown', esc, true);
    inject(DestroyRef).onDestroy(() => {
      this.dokument.removeEventListener('keydown', esc, true);
      this.vratiNaMesto();
    });
  }

  /** mesto u strani na koje se vraća host posle režima preko celog ekrana */
  private oznaka: Comment | null = null;

  /**
   * Shell (`mat-sidenav-content`) pravi svoj stacking context, pa `position: fixed` iznutra ne može iznad bočne navigacije i gornje
   * trake. Zato se u režimu preko celog ekrana host seli pod `<body>` (Angular i dalje upravlja njegovim sadržajem), a oznaka
   * (komentar) čuva mesto za povratak. CDK overlay (z-index 1000) ostaje iznad sloja (500).
   */
  private odvoji(): void {
    const host = this.el.nativeElement;
    if (this.oznaka || !host.parentNode) return;
    this.oznaka = this.dokument.createComment('ucionica');
    host.parentNode.insertBefore(this.oznaka, host);
    this.dokument.body.appendChild(host);
  }

  private vratiNaMesto(): void {
    const host = this.el.nativeElement;
    const o = this.oznaka;
    this.oznaka = null;
    if (!o) return;
    if (o.parentNode) o.parentNode.insertBefore(host, o);
    else host.remove();
    o.remove();
  }

  protected postaviPun(da: boolean): void {
    if (da) this.odvoji(); else this.vratiNaMesto();
    this.pun.set(da);
    setTimeout(() => this.el.nativeElement.querySelector<HTMLElement>(da ? '[data-zatvori]' : '[data-prosiri]')?.focus());
  }

  protected rotirajTablu(): void {
    this.postavljen({ ...this.raspored(), tabla: rotiraj(this.raspored().tabla) });
  }

  protected stanje(s: StudentKonzole): string { return NAZIV_STANJA_PRIMERKA[s.stanje]; }
  protected ton(s: StudentKonzole) { return TON_STANJA_PRIMERKA[s.stanje]; }
  protected napolju(s: StudentKonzole): boolean { return napoljuDugo(s); }

  protected opis(c: Celija, s: StudentKonzole): string {
    const delovi = [`${c.naziv}: ${s.ime} ${s.prezime}`, s.indeks, `grupa ${s.grupaTesta ?? 'nema'}`, this.stanje(s)];
    if (s.stanje === 'RADI' || s.stanje === 'CEKA' || s.stanje === 'PREDAO') delovi.push(`popunjeno ${s.popunjeno} od ${s.ukupnoPolja}`, this.vreme()(s));
    if (s.napustanja) delovi.push(`izašao ${s.napustanja} puta, ukupno ${s.napustanjaSekundi} sekundi`);
    if (this.napolju(s)) delovi.push('dugo napolju');
    if (s.promenaUredjaja) delovi.push('promenio uređaj');
    if (s.drugaMreza) delovi.push('druga mreža');
    if (this.potvrdaIdentiteta()) delovi.push(s.identitetPotvrdjen ? 'indeks potvrđen' : 'indeks nije potvrđen');
    if (s.prepisivao) delovi.push('označen kao prepisivao');
    return delovi.join(', ') + '. Otvori radnje';
  }

  private postavljen(r: Raspored): void {
    this.raspored.set(r);
    sacuvajRaspored(this.testId(), r);
  }

  protected dimenzija(polje: 'redovi' | 'kolone', el: HTMLInputElement): void {
    const n = ogranici(Number(el.value));
    el.value = String(n);
    this.postavljen({ ...this.raspored(), [polje]: n });
  }

  protected smesti(kljuc: string, s: StudentKonzole): void {
    this.postavljen(postavi(this.raspored(), kljuc, s.studentId));
  }

  protected ukloniSaMesta(kljuc: string): void {
    this.postavljen(ukloni(this.raspored(), kljuc));
  }

  protected povuci(e: DragEvent, s: StudentKonzole): void {
    this.vuceni.set(s.studentId);
    e.dataTransfer?.setData('text/plain', String(s.studentId));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  protected preko(e: DragEvent): void {
    if (this.vuceni() !== null) e.preventDefault();
  }

  /** `kljuc` = mesto, `null` = traka „Nisu raspoređeni“ (skida sa mesta) */
  protected spusti(e: DragEvent, kljuc: string | null): void {
    const id = this.vuceni();
    this.vuceni.set(null);
    if (id === null) return;
    e.preventDefault();
    const r = this.raspored();
    if (kljuc === null) {
      const staro = Object.entries(r.mesta).find(([, sid]) => sid === id)?.[0];
      if (staro) this.postavljen(ukloni(r, staro));
      return;
    }
    this.postavljen(postavi(r, kljuc, id));
  }
}
