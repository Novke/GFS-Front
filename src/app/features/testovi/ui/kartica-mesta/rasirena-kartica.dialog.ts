import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, Signal, afterNextRender, afterRenderEffect, computed, effect, inject,
  linkedSignal, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogConfig, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Subject, Subscription } from 'rxjs';

import { OnlineTestoviApi } from '../../data-access/online-testovi.api';
import type { DetaljiPrimerka, NacinPredaje, UredjajPrimerka } from '../../data-access/online.models';
import { formatPoena, formatSata, vremeIzIso } from '../../data-access/online.pravila';
import {
  RedTesta, StudentUcionice, ciljeviPotvrde, ciljniRed, imaRadnji, karticaPodaci, mestoStudenta, vodeciRed,
} from '../ucionica-uzivo/ucionica-uzivo.model';
import { pomakFlip, smanjenoKretanje } from '../ucionica/flip-rotacija';
import { indeksCeka, kljucMesta, nazivMesta } from '../ucionica/ucionica.model';
import { izlasciIzProzora } from './izlasci-iz-prozora';
import { redKartice } from './tekstovi-kartice';

/*
 * Raširena kartica (spec 8.5): dijalog sa svim što se zna o studentu na mestu, živ (signal strane, 3 s), sa detaljima sa servera po
 * testu, nizom izlazaka iz prozora, blokom po testu i radnjama umesto menija kartice. Lenji chunk: otvara ga samo
 * `otvori-rasirenu-karticu.ts` kroz `import()`.
 */

/** Pravougaonik mesta (FLIP i položaj panela); `DOMRect` odgovara. */
export type Pravougaonik = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** Ulaz strane. `student` i `ostali` su živi (osvežavaju se sa konzolama); `svi` (po želji) nalazi studenta prikazanog iz „Na ovom mestu je i“. */
export interface RasirenaKarticaPodaci {
  studentId: number;
  student: Signal<StudentUcionice | null>;
  /** mesto sa kog je otvorena; `naziv` je naziv učionice („Glavna učionica“) */
  mesto: { ucionicaId: number; red: number; kolona: number; naziv: string };
  /** ostali studenti na tom mestu (`NaMestu`) */
  ostali: Signal<readonly StudentUcionice[]>;
  /** puna oznaka testa po id-u („Teorija 10:10“); test bez nje: kratak naziv reda */
  oznake: Signal<ReadonlyMap<number, string>>;
  /** Učionica jednog testa: „Potvrdi indeks“ bez broja testova */
  jedanTest: boolean;
  /** pravougaonik mesta pri otvaranju (FLIP i položaj kad okidača više nema) */
  izvorFlip: Pravougaonik | null;
  /** sat servera testa (epoch ms); bez njega lokalni sat */
  sada?: (testId: number) => number;
  /** svi praćeni studenti: student prikazan iz „Na ovom mestu je i“ se traži ovde, pa i kad promeni mesto */
  svi?: Signal<readonly StudentUcionice[]>;
}

/** Radnja kartice; strana je izvršava. `student` je student prikazan u kartici (posle „Na ovom mestu je i“ to nije uvek otvoreni). */
export type RadnjaKartice =
  | { vrsta: VrstaStudenta; student: StudentUcionice }
  | { vrsta: VrstaTesta; student: StudentUcionice; red: RedTesta };

/** Radnje za studenta (ispod glave). */
export type VrstaStudenta = 'potvrdi' | 'premesti' | 'ukloni-mesto';
/** Radnje u bloku testa; `prepisivao` menja oznaku u suprotnu (`!red.s.prepisivao`). */
export type VrstaTesta = 'povuci' | 'produzi' | 'vrati' | 'ponisti' | 'prepisivao' | 'pogledaj';

/** Podaci dijaloga: ulaz strane i ono što je otvaranje izračunalo. */
export interface PodaciDijaloga extends RasirenaKarticaPodaci {
  okidac: HTMLElement | null;
  donjiList: boolean;
  flip: boolean;
}

export const NASLOV_KARTICE_ID = 'rasirena-kartica-naslov';
/** Do ove širine kartica je donji list (telefon). */
export const DONJI_LIST = '(max-width: 600px)';
const TRAJANJE_FLIP_MS = 200;
const KRIVA = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
/** Koliko izlazaka se vidi pre „Prikaži sve“. */
const PRVIH_IZLAZAKA = 50;

/** Centar panela što bliže centru mesta, a ceo panel bar `rub` px od ivica prozora (veći od prozora: leva i gornja ivica). */
export function polozajPanela(mesto: Pravougaonik, panel: { width: number; height: number }, prozor: { width: number; height: number }, rub = 16):
  { left: number; top: number } {
  const osa = (pocetak: number, velicina: number, p: number, ukupno: number) =>
    Math.round(Math.max(rub, Math.min(pocetak + velicina / 2 - p / 2, ukupno - rub - p)));
  return { left: osa(mesto.left, mesto.width, panel.width, prozor.width), top: osa(mesto.top, mesto.height, panel.height, prozor.height) };
}

/** Podešavanje `MatDialog`-a: desktop panel (FLIP: bez Material ulaza, izlaz 200 ms) ili donji list na telefonu. */
export function konfiguracijaKartice(p: RasirenaKarticaPodaci, okidac: HTMLElement | null, donjiList: boolean, flip: boolean):
  MatDialogConfig<PodaciDijaloga> {
  const zajedno: MatDialogConfig<PodaciDijaloga> = {
    data: { ...p, okidac, donjiList, flip }, ariaLabelledBy: NASLOV_KARTICE_ID, autoFocus: 'first-heading', restoreFocus: okidac ?? true,
  };
  if (donjiList) {
    return { ...zajedno, width: '100vw', maxWidth: '100vw', maxHeight: '85vh', position: { bottom: '0' }, panelClass: 'gfs-donji-list' };
  }
  return {
    ...zajedno, width: 'min(480px, 100vw - 32px)', maxWidth: 'calc(100vw - 32px)', maxHeight: '80vh', panelClass: 'gfs-rasirena-kartica',
    ...(flip ? { enterAnimationDuration: 0, exitAnimationDuration: TRAJANJE_FLIP_MS } : {}),
  };
}

/**
 * Otvara karticu (poziva je `otvoriRasirenuKarticu` posle `import()`). Okidač nacrtan ponovo dok je kartica bila otvorena (mreža se
 * osvežava): fokus ide na `.kartica` istog mesta.
 */
export function otvoriKarticu(dialog: MatDialog, podaci: RasirenaKarticaPodaci, okidac: HTMLElement): MatDialogRef<RasirenaKarticaDialog> {
  const donjiList = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(DONJI_LIST).matches;
  const flip = !donjiList && !!podaci.izvorFlip && !smanjenoKretanje() && typeof HTMLElement.prototype.animate === 'function';
  const ref = dialog.open<RasirenaKarticaDialog, PodaciDijaloga>(RasirenaKarticaDialog, konfiguracijaKartice(podaci, okidac, donjiList, flip));
  const kljuc = kljucMesta(podaci.mesto.red, podaci.mesto.kolona);
  ref.afterClosed().subscribe(() => {
    if (okidac.isConnected) return;
    const aktivan = document.activeElement;
    if (aktivan && aktivan !== document.body && aktivan.isConnected) return;
    document.querySelector<HTMLElement>(`[data-mesto="${kljuc}"] .kartica`)?.focus();
  });
  return ref;
}

const dva = (n: number) => String(n).padStart(2, '0');

/** „11:31:07“ po lokalnom satu. */
function satMs(ms: number): string {
  const d = new Date(ms);
  return `${dva(d.getHours())}:${dva(d.getMinutes())}:${dva(d.getSeconds())}`;
}

/** „10:12:04“ iz ISO vremena servera (bez zone). */
function satIzIso(iso: string | null | undefined): string {
  const m = /T(\d{2}:\d{2}:\d{2})/u.exec(iso ?? '');
  return m ? m[1] : vremeIzIso(iso);
}

/** „1 izlazak“, „3 izlaska“, „12 izlazaka“. */
function izlazaka(n: number): string {
  const d = n % 10;
  const s = n % 100;
  if (d === 1 && s !== 11) return `${n} izlazak`;
  return d >= 2 && d <= 4 && (s < 12 || s > 14) ? `${n} izlaska` : `${n} izlazaka`;
}

const PREDAJA: Record<NacinPredaje, string> = { STUDENT: 'Predao u', ISTEK: 'Isteklo u', NASTAVNIK: 'Zatvorio nastavnik u' };
const KRAJ: Record<'vratio' | 'drugi-uredjaj' | 'test-zavrsen', string> = { vratio: '', 'drugi-uredjaj': ' · prešao na drugi uređaj', 'test-zavrsen': ' · test je završen' };

/**
 * Tekst uređaja (spec 8.5). KOD kratke sesije (`kratka`, paket B: prijava kodom bez „Zapamti me“) je najverovatnije računar u učionici
 * na testu bez „samo na računaru“; nema oznaku računara, pa ga učionica ne uči, ali nastavnik ne treba da traži telefon.
 */
function tekstUredjaja(u: UredjajPrimerka | null): string {
  if (!u) return 'Uređaj: —';
  if (u.nacin === 'KOD') {
    return u.kratka === true ? 'Uređaj: prijava kodom, kratka sesija (verovatno računar)' : 'Uređaj: Telefon ili lični uređaj (kod)';
  }
  if (u.nacin === 'LTI') return 'Uređaj: Moodle';
  const mesto = u.racunar ? `${nazivMesta(u.racunar.red, u.racunar.kolona)} (${u.racunar.ucionica})` : 'mesto nije naučeno';
  return `Računar: ${[u.opis, mesto].filter(Boolean).join(' · ')}`;
}

/** Potpis reda: kad se promeni, detalji tog testa se traže ponovo (spec 8.5). */
function potpisReda(r: RedTesta): string {
  const s = r.s;
  const m = r.mesto;
  return [s.stanje, s.napustanja, s.napoljuOdMs ?? '', s.promenaUredjaja, s.identitetPotvrdjen ?? '', s.predato ?? '',
    m ? `${m.ucionicaId}-${m.red}-${m.kolona}-${m.postavio}-${m.postavljeno}` : ''].join('|');
}

interface StanjeDetalja { d: DetaljiPrimerka | null; greska: boolean; potpis: string; }

interface BlokTesta {
  r: RedTesta;
  oznaka: string;
  stanje: string;
  stavke: { kljuc: string; tekst: string }[];
  greska: boolean;
  akcije: { vrsta: VrstaTesta; tekst: string }[];
}

@Component({
  selector: 'app-rasirena-kartica',
  imports: [MatButtonModule, MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:resize)': 'postavi()', '(focusin)': 'zapamtiFokus($event)' },
  template: `
    @let k = kartica();
    <header class="glava">
      <div class="red-glave">
        <span data-mesto-kartice>{{ mestoTekst }}</span>
        @if (naMestu().length) {
          <button type="button" class="jos" data-jos [attr.aria-label]="'+' + naMestu().length + ', na ovom mestu je i'" (click)="naOstale()">+{{ naMestu().length }}</button>
        }
        <span class="razmak"></span>
        <button matIconButton type="button" class="zatvori" aria-label="Zatvori" data-zatvori-karticu (click)="zatvori()"><mat-icon svgIcon="close" aria-hidden="true" /></button>
      </div>
      @if (k?.identitet === 'potvrdjen') {
        <p class="identitet ok" data-identitet>Indeks potvrđen{{ k?.potvrdjenU ? ' u ' + k?.potvrdjenU : '' }}</p>
      } @else if (k?.identitet === 'ceka') {
        <p class="identitet ceka" data-identitet>Indeks nije potvrđen</p>
      }
      <h2 #naslov [id]="naslovId" tabindex="-1">{{ k?.imeRecenica ?? '—' }}</h2>
      @if (k) { <p class="tiho" data-indeks-grupa>{{ k.indeks }}{{ k.grupa ? ' · ' + k.grupa : '' }}</p> }
      @if (sadaMesto(); as t) { <p class="sada-mesto" data-sada>{{ t }}</p> }
      @if (nestao()) { <p class="nestao" role="status" data-nestao>Student više nije na praćenim testovima.</p> }
    </header>

    <div class="telo" #telo>
      @if (radnjeStudenta().length) {
        <div class="dugmad">
          @for (a of radnjeStudenta(); track a.vrsta) {
            @if (a.vrsta === 'potvrdi') {
              <button matButton="filled" type="button" class="potvrdi" data-radnja="potvrdi" (click)="radiStudent('potvrdi')">{{ a.tekst }}</button>
            } @else {
              <button matButton="outlined" type="button" [attr.data-radnja]="a.vrsta" (click)="radiStudent(a.vrsta)">
                @if (a.vrsta === 'ukloni-mesto') { <mat-icon svgIcon="close" aria-hidden="true" /> }{{ a.tekst }}
              </button>
            }
          }
        </div>
      }

      <section class="odeljak" data-izlasci>
        <h3 tabindex="-1">Izlasci iz prozora</h3>
        @for (t of napoljuSada(); track t.testId) { <p class="sada" data-napolju-sada>{{ t.tekst }}</p> }
        @if (zbir(); as z) { <p data-zbir-izlazaka>{{ z }}</p> }
        @if (redoviIzlazaka().length) {
          <ol class="izlasci">
            @for (i of redoviIzlazaka(); track i.kljuc) {
              <li data-izlazak [class.sada]="i.sada">{{ i.tekst }}@if (i.sada) {<span class="sr-only"> još je napolju</span>}</li>
            }
          </ol>
          @if (!sviIzlasci() && izlasci().length > prvih) {
            <button matButton type="button" class="prikazi-sve" data-prikazi-sve (click)="sviIzlasci.set(true)">Prikaži sve ({{ izlasci().length }})</button>
          }
        } @else if (nijeIzlazio()) {
          <p class="tiho" data-nije-izlazio>Nije izlazio iz prozora.</p>
        }
      </section>

      @for (b of blokovi(); track b.r.testId) {
        <section class="odeljak" [attr.data-blok-testa]="b.r.testId">
          <h3 tabindex="-1">{{ b.oznaka }}</h3>
          <p class="stanje" data-stanje-testa>{{ b.stanje }}</p>
          <ul class="stavke">
            @for (s of b.stavke; track s.kljuc) { <li [attr.data-stavka]="s.kljuc">{{ s.tekst }}</li> }
          </ul>
          @if (b.greska) {
            <p class="greska" role="status" data-greska-detalja>
              Detalji nisu učitani.
              <button matButton type="button" data-pokusaj-ponovo (click)="ucitaj(b.r)">Pokušaj ponovo</button>
            </p>
          }
          @if (b.akcije.length) {
            <div class="dugmad">
              @for (a of b.akcije; track a.vrsta) {
                <button matButton="outlined" type="button" [class.opasno]="a.vrsta === 'ponisti'" [attr.data-akcija]="a.vrsta"
                        (click)="radiTest(a.vrsta, b.r)">{{ a.tekst }}</button>
              }
            </div>
          }
        </section>
      }

      @if (ostaliRedovi().length) {
        <section class="odeljak" data-ostali>
          <h3 #naslovOstalih tabindex="-1">Na ovom mestu je i</h3>
          <ul class="ostali">
            @for (o of ostaliRedovi(); track o.id) {
              <li>
                <button type="button" class="ostali-red" [attr.data-na-mestu]="o.id" (click)="prikazi(o.id)">
                  <span class="ostali-tekst"><span data-ime><strong>{{ o.ime }}</strong> · {{ o.indeks }}</span><span class="tiho" data-opis>{{ o.opis }}</span></span>
                  <span class="strelica" aria-hidden="true">›</span>
                </button>
              </li>
            }
          </ul>
        </section>
      }
    </div>
  `,
  // Host nema `display`: Material mu daje `display: contents` (`mat-mdc-dialog-component-host`), pa su `.glava` i `.telo` deca
  // površine dijaloga (flex kolona sa `max-height`) i skroluje se samo `.telo`, a glava sa X ostaje vidljiva.
  styles: `
    .glava { padding: 8px 8px 12px 20px; border-bottom: 1px solid var(--line); }
    .red-glave { display: flex; align-items: center; gap: 8px; color: var(--ink-2); font-size: 13px; }
    .razmak { flex: 1; }
    .zatvori { --mat-icon-button-state-layer-size: 44px; }
    .jos { min-height: 44px; min-width: 44px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface-2); color: var(--ink);
      font: inherit; font-weight: 700; cursor: pointer; }
    h2 { margin: 2px 0 0; font-size: 22px; line-height: 1.25; }
    h3 { margin: 0 0 6px; font-size: 15px; }
    p { margin: 2px 0 0; }
    .tiho { color: var(--ink-2); }
    .identitet { font-size: 13px; font-weight: 600; }
    .ceka, .sada-mesto { color: var(--warn); font-weight: 600; }
    .ok { color: var(--ok); }
    .nestao, .sada, .greska { color: var(--danger); font-weight: 600; }
    .telo { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 12px 20px 20px; }
    .dugmad { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
    .dugmad button, .greska button, .prikazi-sve { min-height: 44px; }
    .dugmad .potvrdi { min-height: 48px; }
    .opasno { --mat-button-outlined-label-text-color: var(--danger); color: var(--danger); }
    .odeljak { margin-top: 20px; }
    .izlasci { margin: 8px 0 0; padding: 0; list-style: none; font-family: var(--font-mono); font-size: 13px; }
    .izlasci li { padding: 3px 0; border-bottom: 1px solid var(--line); }
    .stanje { font-family: var(--font-mono); font-weight: 600; }
    .stavke { margin: 6px 0 0; padding-left: 18px; }
    .greska { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
    .ostali { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
    .ostali-red { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; padding: 6px 12px; border: 1px solid var(--line);
      border-radius: var(--radius); background: var(--surface); color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
    .ostali-tekst { flex: 1; display: grid; }
    .strelica { font-size: 22px; color: var(--ink-2); }
    ::ng-deep .gfs-donji-list .mat-mdc-dialog-surface { border-radius: 16px 16px 0 0; }
  `,
})
export class RasirenaKarticaDialog {
  private readonly p = inject<PodaciDijaloga>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<RasirenaKarticaDialog>>(MatDialogRef);
  private readonly api = inject(OnlineTestoviApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /** Radnje za stranu; dijalog ostaje otvoren, osim za „Premesti…“ i „Ukloni sa mesta“. */
  readonly radnja = new Subject<RadnjaKartice>();
  readonly naslovId = NASLOV_KARTICE_ID;
  readonly prvih = PRVIH_IZLAZAKA;
  readonly mestoTekst = `${nazivMesta(this.p.mesto.red, this.p.mesto.kolona)} · ${this.p.mesto.naziv}`;

  private readonly naslov = viewChild<ElementRef<HTMLElement>>('naslov');
  private readonly naslovOstalih = viewChild<ElementRef<HTMLElement>>('naslovOstalih');
  private readonly telo = viewChild<ElementRef<HTMLElement>>('telo');

  /** Otkucaj sata (1 s): preostalo vreme i trajanje izlaska koji traje. */
  private readonly tik = signal(0);
  private readonly prikazanId = signal(this.p.studentId);
  private readonly detalji = signal<ReadonlyMap<number, StanjeDetalja>>(new Map());
  private readonly zahtevi = new Map<number, Subscription>();
  /** Poslednji element sa fokusom u kartici i njegov odeljak: radnja koja ga ukloni vraća fokus na naslov odeljka (ne na `body`). */
  private fokus: { el: HTMLElement; odeljak: HTMLElement | null } | null = null;

  private readonly ziv = computed(() => this.pronadji(this.prikazanId()));
  /** Prikazan student; kad nestane iz konzola, ostaje poslednji poznat. */
  readonly pokazan = linkedSignal<{ id: number; st: StudentUcionice | null }, StudentUcionice | null>({
    source: () => ({ id: this.prikazanId(), st: this.ziv() }),
    computation: (izvor, pre) => izvor.st ?? (pre?.value?.studentId === izvor.id ? pre.value : null),
  });
  readonly nestao = computed(() => this.ziv() === null);
  readonly sviIzlasci = linkedSignal({ source: this.prikazanId, computation: () => false });

  /** Ostali studenti čije je mesto ovo mesto (bez prikazanog). */
  readonly naMestu = computed(() => {
    const id = this.prikazanId();
    const m = this.p.mesto;
    const s = this.p.student();
    const vidjeni = new Set([id]);
    const lista: StudentUcionice[] = [];
    for (const x of [...(s ? [s] : []), ...this.p.ostali(), ...(this.p.svi?.() ?? [])]) {
      if (vidjeni.has(x.studentId)) continue;
      vidjeni.add(x.studentId);
      const mx = mestoStudenta(x);
      if (mx && mx.ucionicaId === m.ucionicaId && mx.red === m.red && mx.kolona === m.kolona) lista.push(x);
    }
    return lista;
  });

  readonly kartica = computed(() => {
    const st = this.pokazan();
    return st ? karticaPodaci(st, this.p.mesto, this.naMestu().length, this.p.oznake(), new Map(), 0) : null;
  });

  readonly sadaMesto = computed(() => {
    const st = this.pokazan();
    if (!st || this.nestao()) return null;
    const m = mestoStudenta(st);
    const d = this.p.mesto;
    if (!m) return 'Sada bez mesta';
    if (m.ucionicaId === d.ucionicaId && m.red === d.red && m.kolona === d.kolona) return null;
    return `Sada: ${nazivMesta(m.red, m.kolona)}${m.ucionicaId === d.ucionicaId ? '' : ` · ${m.ucionica}`}`;
  });

  readonly radnjeStudenta = computed(() => {
    const st = this.pokazan();
    const r: { vrsta: VrstaStudenta; tekst: string }[] = [];
    if (!st || this.nestao()) return r;
    const n = ciljeviPotvrde(st).length;
    if (n) r.push({ vrsta: 'potvrdi', tekst: n > 1 && !this.p.jedanTest ? `Potvrdi indeks (na ${n} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'testa' : 'testova'})` : 'Potvrdi indeks' });
    if (ciljniRed(st)) r.push({ vrsta: 'premesti', tekst: 'Premesti…' });
    if (mestoStudenta(st)) r.push({ vrsta: 'ukloni-mesto', tekst: 'Ukloni sa mesta' });
    return r;
  });

  /** Svi izlasci (najnoviji prvi); trajanje izlaska koji traje se računa u `redoviIzlazaka`, pa se niz ne pravi na svaki otkucaj. */
  readonly izlasci = computed(() => {
    const st = this.pokazan();
    if (!st) return [];
    const mapa = this.detalji();
    return izlasciIzProzora(st.redovi.map(r => ({
      testId: r.testId, oznaka: this.oznaka(r), dogadjaji: mapa.get(r.primerakId)?.d?.dogadjaji ?? [], radi: r.s.stanje === 'RADI',
      napoljuOdMs: r.s.napoljuOdMs ?? null,
    })), untracked(() => this.sadaZa(st.redovi[0]?.testId ?? 0)));
  });

  readonly redoviIzlazaka = computed(() => {
    const st = this.pokazan();
    const sve = this.izlasci();
    const vidljivi = this.sviIzlasci() ? sve : sve.slice(0, PRVIH_IZLAZAKA);
    return vidljivi.map(i => {
      const pocetak = `${satMs(i.vremeMs)} · ${i.oznaka}`;
      if (i.kraj === 'sada') {
        const od = st?.redovi.find(r => r.testId === i.testId)?.s.napoljuOdMs ?? i.vremeMs;
        return { kljuc: `${i.testId}-${i.redosled}`, sada: true, tekst: `${pocetak} · napolju ${formatSata(this.sadaZa(i.testId) - od)} (sada)` };
      }
      const tekst = i.kraj === 'nije-zabelezen' || i.trajanjeMs === null
        ? `${pocetak} · kraj nije zabeležen`
        : `${pocetak} · ${formatSata(i.trajanjeMs)}${KRAJ[i.kraj]}`;
      return { kljuc: `${i.testId}-${i.redosled}`, sada: false, tekst };
    });
  });

  readonly napoljuSada = computed(() => (this.pokazan()?.redovi ?? []).flatMap(r => {
    const od = r.s.napoljuOdMs;
    return od == null ? [] : [{ testId: r.testId, tekst: `Napolju je sada od ${satMs(od)} (${formatSata(this.sadaZa(r.testId) - od)}) · ${this.oznaka(r)}` }];
  }));

  readonly zbir = computed(() => {
    const st = this.pokazan();
    return st && st.napustanja > 0 ? `${izlazaka(st.napustanja)} · ${st.napustanjaSekundi} s` : null;
  });

  readonly nijeIzlazio = computed(() => (this.pokazan()?.napustanja ?? 0) === 0 && !this.izlasci().length && !this.napoljuSada().length);

  readonly blokovi = computed((): BlokTesta[] => {
    const st = this.pokazan();
    if (!st) return [];
    const mapa = this.detalji();
    const nestao = this.nestao();
    return st.redovi.map(r => this.blok(r, mapa.get(r.primerakId) ?? null, nestao));
  });

  readonly ostaliRedovi = computed(() => this.naMestu().map(o => {
    const v = vodeciRed(o);
    const zavrseni = o.redovi.filter(r => r.zavrsenTest).length;
    const status = zavrseni && zavrseni === o.redovi.length
      ? (zavrseni === 1 ? 'test završen' : zavrseni === 2 ? 'oba testa završena' : 'svi testovi završeni')
      : 'u toku';
    const m = mestoStudenta(o);
    const opis = [v?.pocetak ? `termin ${vremeIzIso(v.pocetak)}` : '', status, m ? `postavljen u ${vremeIzIso(m.postavljeno)}` : '']
      .filter(Boolean).join(' · ');
    return { id: o.studentId, ime: `${o.prezime} ${o.ime}`, indeks: o.indeks, opis };
  }));

  constructor() {
    const sat = setInterval(() => this.tik.update(n => n + 1), 1000);
    this.destroyRef.onDestroy(() => {
      clearInterval(sat);
      this.zahtevi.forEach(z => z.unsubscribe());
      this.radnja.complete();
    });

    // detalji: pri otvaranju po jedan zahtev po testu, posle samo za test čiji se potpis promenio
    effect(() => {
      const st = this.pokazan();
      if (!st || this.nestao()) return;
      untracked(() => st.redovi.forEach(r => {
        if (this.detalji().get(r.primerakId)?.potpis !== potpisReda(r)) this.ucitaj(r);
      }));
    });

    afterNextRender(() => {
      this.postavi();
      this.flipUlaz();
      const pane = this.panel();
      if (pane && !this.p.donjiList && typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => this.postavi());
        ro.observe(pane);
        this.destroyRef.onDestroy(() => ro.disconnect());
      }
    });

    this.ref.beforeClosed().pipe(takeUntilDestroyed()).subscribe(() => this.flipIzlaz());

    // posle „Potvrdi indeks“, „Povuci potvrdu indeksa“, „Vrati u rad“, „Poništi“, „Pokušaj ponovo“ ili „Prikaži sve“ dugme nestane, a
    // dijalog ostaje otvoren: fokus bi pao na `body` (zamka fokusa ga ne vraća), pa ide na naslov odeljka ili kartice (spec 8.6)
    afterRenderEffect(() => {
      this.radnjeStudenta();
      this.blokovi();
      this.sviIzlasci();
      this.vratiFokus();
    });
  }

  zapamtiFokus(e: FocusEvent): void {
    const el = e.target instanceof HTMLElement ? e.target : null;
    this.fokus = el ? { el, odeljak: el.closest<HTMLElement>('section') } : null;
  }

  /** Traži detalje primerka (i „Pokušaj ponovo“); greška ostavlja poslednje učitane i ne ponavlja se sama do nove promene potpisa. */
  ucitaj(r: RedTesta): void {
    const pid = r.primerakId;
    const potpis = potpisReda(r);
    this.zahtevi.get(pid)?.unsubscribe();
    const staro = this.detalji().get(pid)?.d ?? null;
    this.postaviDetalje(pid, { d: staro, greska: false, potpis });
    const z = this.api.detaljiPrimerka(r.testId, pid, { tiho: true }).subscribe({
      next: d => this.postaviDetalje(pid, { d, greska: false, potpis }),
      error: () => this.postaviDetalje(pid, { d: this.detalji().get(pid)?.d ?? null, greska: true, potpis }),
    });
    if (!z.closed) this.zahtevi.set(pid, z);
  }

  /**
   * Centar panela što bliže centru mesta (desktop). Mera panela je `offsetWidth`/`offsetHeight` (bez transformacije): prva mera
   * ResizeObserver-a stiže usred FLIP ulaza, kad je `getBoundingClientRect` panela umanjen na mesto, pa bi panel ostao u uglu mesta.
   */
  postavi(): void {
    const pane = this.panel();
    const izvor = this.izvor();
    if (this.p.donjiList || !pane || !izvor) return;
    const panel = { width: pane.offsetWidth, height: pane.offsetHeight };
    if (!panel.width || !panel.height) return;
    const { left, top } = polozajPanela(izvor, panel, { width: window.innerWidth, height: window.innerHeight });
    this.ref.updatePosition({ left: `${left}px`, top: `${top}px` });
  }

  /** Prikaže drugog studenta sa ovog mesta u istoj kartici; fokus na novi naslov. */
  prikazi(id: number): void {
    // fokus ovde vodi sam (na novi naslov), ne `vratiFokus` (red sa kog je kliknuto nestaje)
    this.fokus = null;
    this.prikazanId.set(id);
    const telo = this.telo()?.nativeElement;
    if (telo) telo.scrollTop = 0;
    afterNextRender(() => this.naslov()?.nativeElement.focus(), { injector: this.injector });
  }

  naOstale(): void {
    this.naslovOstalih()?.nativeElement.focus();
  }

  zatvori(): void {
    this.ref.close();
  }

  radiStudent(vrsta: VrstaStudenta): void {
    const st = this.pokazan();
    if (!st || this.nestao()) return;
    this.radnja.next({ vrsta, student: st });
    if (vrsta !== 'potvrdi') this.ref.close();
  }

  radiTest(vrsta: VrstaTesta, red: RedTesta): void {
    const st = this.pokazan();
    if (!st || this.nestao()) return;
    this.radnja.next({ vrsta, student: st, red });
  }

  private pronadji(id: number): StudentUcionice | null {
    if (id === this.p.studentId) return this.p.student();
    const svi: readonly (StudentUcionice | null)[] = this.p.svi?.() ?? [this.p.student(), ...this.p.ostali()];
    return svi.find(s => s?.studentId === id) ?? null;
  }

  /** Fokus je bio u kartici na elementu koji je nestao, a nije otišao drugde: naslov odeljka (`h3`, ako odeljak postoji) ili `h2`. */
  private vratiFokus(): void {
    const f = this.fokus;
    if (!f || f.el.isConnected) return;
    this.fokus = null;
    const aktivan = document.activeElement;
    if (aktivan && aktivan !== document.body && aktivan.isConnected) return;
    const h3 = f.odeljak?.isConnected ? f.odeljak.querySelector<HTMLElement>(':scope > h3') : null;
    (h3 ?? this.naslov()?.nativeElement)?.focus();
  }

  private sadaZa(testId: number): number {
    this.tik();
    return this.p.sada?.(testId) ?? Date.now();
  }

  private oznaka(r: RedTesta): string {
    return this.p.oznake().get(r.testId) ?? r.kratak;
  }

  private postaviDetalje(pid: number, s: StanjeDetalja): void {
    this.detalji.update(m => new Map(m).set(pid, s));
  }

  /**
   * Blok testa (spec 8.5, tačka 4). Odstupanje od teksta speca, namerno: stavke indeksa, uređaja i mesta imaju prefiks („Indeks: Potvrđen
   * u 10:14“, „Uređaj: Moodle“, „Uređaj: —“, „Mesto: Klupa 2 · 3 · postavio nastavnik u 10:12:04“), po uzoru na „Računar: …“ iz spec
   * 11.3, jer bez njega stavka u spisku nije jasna („Potvrđen u 10:14“, „—“).
   */
  private blok(r: RedTesta, det: StanjeDetalja | null, nestao: boolean): BlokTesta {
    const s = r.s;
    const d = det?.d ?? null;
    const sada = this.sadaZa(r.testId);
    const vreme = s.stanje === 'RADI' && r.rokMs !== null ? formatSata(r.rokMs - sada) : '';
    const stavke: BlokTesta['stavke'] = [];
    const dodaj = (kljuc: string, tekst: string) => stavke.push({ kljuc, tekst });
    if (vreme) dodaj('preostalo', `Preostalo ${vreme}`);
    if (d?.usao) dodaj('usao', `Ušao u ${satIzIso(d.usao)}`);
    if (s.predato) dodaj('predaja', `${PREDAJA[r.nacinPredaje ?? d?.nacinPredaje ?? 'STUDENT']} ${satIzIso(s.predato)}`);
    if (s.produzenjeMin > 0) dodaj('produzeno', `Produženo +${s.produzenjeMin} min`);
    if (s.stanje !== 'NIJE_USAO') dodaj('popunjeno', `Popunjeno ${s.popunjeno} od ${s.ukupnoPolja}`);
    if (s.stanje === 'PREDAO' && s.poeni != null) dodaj('poeni', `Poeni ${formatPoena(s.poeni)} od ${formatPoena(r.maxPoena)}`);
    if (s.grupaTesta) dodaj('grupa', `Grupa ${s.grupaTesta}`);
    if (r.potvrdaIdentiteta && s.identitetPotvrdjen) {
      const napomena = d?.dogadjaji.filter(x => x.vrsta === 'IDENTITET_POTVRDJEN').at(-1)?.detalj?.trim();
      dodaj('indeks', `Indeks: Potvrđen u ${vremeIzIso(s.identitetPotvrdjen)}${napomena ? ` · ${napomena}` : ''}`);
    } else if (r.potvrdaIdentiteta && indeksCeka(s)) {
      dodaj('indeks', 'Indeks: Nije potvrđen');
    }
    if (d) dodaj('uredjaj', tekstUredjaja(d.uredjaj));
    if (s.promenaUredjaja > 0) dodaj('promena', `Promenio uređaj ${s.promenaUredjaja}×`);
    if (s.drugaMreza) dodaj('mreza', 'Druga mreža');
    if (s.prepisivao) dodaj('prepisivao', 'Prepisivao');
    const m = r.mesto;
    if (m) {
      const ucionica = m.ucionicaId === this.p.mesto.ucionicaId ? '' : ` (${m.ucionica})`;
      const ko = m.postavio === 'RACUNAR' ? 'smestio računar' : 'postavio nastavnik';
      dodaj('mesto', `Mesto: ${nazivMesta(m.red, m.kolona)}${ucionica} · ${ko} u ${satIzIso(m.postavljeno)}`);
    } else {
      dodaj('mesto', 'Na ovom testu bez mesta');
    }

    const akcije: BlokTesta['akcije'] = [];
    if (!nestao && imaRadnji(r)) {
      akcije.push({ vrsta: 'pogledaj', tekst: 'Pogledaj rad' });
      if (r.potvrdaIdentiteta && s.identitetPotvrdjen) akcije.push({ vrsta: 'povuci', tekst: 'Povuci potvrdu indeksa' });
      if (s.stanje === 'RADI' || s.stanje === 'CEKA') akcije.push({ vrsta: 'produzi', tekst: 'Produži' });
      if (s.stanje === 'PREDAO' && r.stanjeTesta === 'U_TOKU') akcije.push({ vrsta: 'vrati', tekst: 'Vrati u rad' });
      akcije.push({ vrsta: 'prepisivao', tekst: s.prepisivao ? 'Skini „prepisivao“' : 'Označi „prepisivao“' });
      akcije.push({ vrsta: 'ponisti', tekst: 'Poništi' });
    }
    return {
      r, oznaka: this.oznaka(r), stanje: redKartice(r, this.oznaka(r), '', null, vreme).nivoi[0].stanje, stavke, greska: !!det?.greska, akcije,
    };
  }

  private panel(): HTMLElement | null {
    return this.host.nativeElement.closest<HTMLElement>('.cdk-overlay-pane');
  }

  /** Pravougaonik mesta: okidač dok je u stranici i ima veličinu, inače onaj sa otvaranja. */
  private izvor(): Pravougaonik | null {
    const o = this.p.okidac;
    if (o?.isConnected) {
      const r = o.getBoundingClientRect();
      if (r.width && r.height) return r;
    }
    return this.p.izvorFlip;
  }

  /** FLIP ulaz: panel krene iz pravougaonika mesta. */
  private flipUlaz(): void {
    const pane = this.panel();
    const izvor = this.izvor();
    if (!this.p.flip || !pane || !izvor || typeof pane.animate !== 'function') return;
    const d = pomakFlip(izvor, pane.getBoundingClientRect());
    if (!d) return;
    pane.animate([
      { transformOrigin: '0 0', transform: `translate(${d.dx}px, ${d.dy}px) scale(${d.sx}, ${d.sy})`, opacity: 0 },
      { transformOrigin: '0 0', transform: 'none', opacity: 1 },
    ], { duration: TRAJANJE_FLIP_MS, easing: KRIVA });
  }

  /** FLIP izlaz: panel se vrati u mesto (Material drži panel `exitAnimationDuration`). */
  private flipIzlaz(): void {
    const pane = this.panel();
    const izvor = this.izvor();
    if (!this.p.flip || !pane || !izvor || typeof pane.animate !== 'function') return;
    const d = pomakFlip(izvor, pane.getBoundingClientRect());
    if (!d) return;
    pane.animate([
      { transformOrigin: '0 0', transform: 'none', opacity: 1 },
      { transformOrigin: '0 0', transform: `translate(${d.dx}px, ${d.dy}px) scale(${d.sx}, ${d.sy})`, opacity: 0 },
    ], { duration: TRAJANJE_FLIP_MS, easing: KRIVA, fill: 'forwards' });
  }
}
