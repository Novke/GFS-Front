import {
  ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, effect, inject, input, output, signal, untracked, viewChild,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';

import { NotificationStore } from '../../../../core/state/notification.store';
import { PostavljenoMesto } from '../../data-access/online.models';
import { vanTestaTekst } from '../../data-access/online.pravila';
import { KarticaMesta } from '../kartica-mesta/kartica-mesta';
import { otvoriRasirenuKarticu, type RadnjaKartice } from '../kartica-mesta/otvori-rasirenu-karticu';
import { KarticaPodaci } from '../kartica-mesta/tekstovi-kartice';
import { otvoriDodajKoJeOvde, trebaPotvrdaPriSmestanju } from '../ucionica/dodaj-ko-je-ovde.dialog';
import { FlipRotacija } from '../ucionica/flip-rotacija';
import { IzborUcionice, TrakaStarogRasporeda } from '../ucionica/izbor-ucionice';
import { NovaUcionicaDialog } from '../ucionica/nova-ucionica.dialog';
import { UcionicaPonuda } from '../ucionica/ponuda-mesta';
import { PunEkran } from '../ucionica/pun-ekran';
import { PORUKA_KARTICA_NIJE_UCITANA, PORUKA_NEMA_SLOBODNOG } from '../ucionica/ucionica';
import { CelijaMreze, MAX_DIMENZIJA, MIN_DIMENZIJA, celijeMreze, dimenzijeEkrana } from '../ucionica/ucionica.model';
import { STIL_PONUDE, STIL_TRAKE, STIL_UCIONICE } from '../ucionica/ucionica.stil';
import { UcioniceStanje } from '../ucionica/ucionice-stanje';
import { PracenjeUlazaka } from '../ucionica/ulasci';
import { UredjivanjeRasporeda, VAZI_ZA_SVE_TESTOVE } from '../ucionica/uredjivanje-rasporeda';
import {
  NaMestu, RedTesta, StudentUcionice, ZbirTesta, bezMesta, kandidatiZaMesto, karticaPodaci, mestaUcionice, mestoStudenta, uDrugojUcionici,
  vanSada, vodeciRed,
} from './ucionica-uzivo.model';

/**
 * Radnja Učionice uživo; strana je izvršava. `potvrdi-sve` važi za sve praćene testove studenta (`ciljeviPotvrde`); test radnje za jedan
 * test (`red`); `smesti` ide na ciljni primerak studenta (`ciljniRed`), `ukloni-mesto` na vodeći (`vodeciRed`), oba u izabranoj učionici.
 */
export type RadnjaUzivo =
  | { vrsta: 'potvrdi-sve'; student: StudentUcionice }
  | { vrsta: 'povuci' | 'produzi' | 'vrati' | 'ponisti' | 'pogledaj'; student: StudentUcionice; red: RedTesta }
  | { vrsta: 'prepisivao'; student: StudentUcionice; red: RedTesta; vrednost: boolean }
  | { vrsta: 'smesti'; student: StudentUcionice; red: number; kolona: number; potvrdi: boolean }
  | { vrsta: 'ukloni-mesto'; student: StudentUcionice };

/** Ćelija mreže sa onim što je na mestu (`null` = prazno mesto) i podacima kartice prikazanog studenta. */
type Celija = CelijaMreze<never> & { na: NaMestu | null; podaci: KarticaPodaci | null };

/** Mesto na kome je student bio kad je počelo „Premesti…“ (`ucionicaId:red-kolona`). */
const oznakaMesta = (st: StudentUcionice): string | null => {
  const m = mestoStudenta(st);
  return m ? `${m.ucionicaId}:${m.red}-${m.kolona}` : null;
};

/** Zbir jednog testa u traci punog ekrana: „Zadaci: ušlo 3 · predalo 1 od 4 · čeka potvrdu 2 · izlazili 1“, završen „Teorija: završen“. */
function opisZbira(z: ZbirTesta): string {
  if (z.zavrsen) return `${z.kratak}: završen`;
  const d = [`ušlo ${z.usli}`, `predalo ${z.predalo} od ${z.ukupno}`];
  if (z.potvrdaIdentiteta) d.push(`čeka potvrdu ${z.cekajuPotvrdu}`);
  if (z.izlazili) d.push(`izlazili ${z.izlazili}`);
  return `${z.kratak}: ${d.join(' · ')}`;
}

/** Visina ćelije u običnom prikazu (rem) za `n` redova testova na kartici (spec 8.4: kao do sada). */
const visinaRem = (n: number) => 6.5 + 1.9 * n;

/**
 * Mreža strane „Učionica uživo“ (spec 8.3): ista mreža kao Učionica jednog testa (izabrana učionica iz `UcioniceStanje`, koje daje
 * strana; mesta sa servera), ali je kartica **student spojen preko svih praćenih testova** (`app-kartica-mesta`, red po testu). Mreža
 * učionice crta samo studente čiji je vodeći primerak u njoj; na mestu sa više studenata kartica pokazuje jednog i nosi „+N“, ostali su u
 * raširenoj kartici („Na ovom mestu je i“). Klik, Enter ili Space otvaraju raširenu karticu, prazno mesto „ko je ovde?“ (ili smeštanje dok
 * traje „Gde sedi?“ / „Premesti…“). Radnje ne izvršava sama: javlja ih strani (`radnja`); mreža se menja tek kad stigne nova konzola.
 */
@Component({
  selector: 'app-mreza-uzivo',
  imports: [IzborUcionice, KarticaMesta, TrakaStarogRasporeda, UcionicaPonuda],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koren" [class.pun]="pun()" [attr.data-pun]="pun() ? '' : null">
      @if (pun()) {
        <header class="traka" data-traka>
          <strong class="naslov" title="Učionica uživo">Učionica uživo</strong>
          <span class="zbirovi" data-zbir-ucionica [attr.title]="zbirTekst()">{{ zbirTekst() }}</span>
          <app-izbor-ucionice [ucionice]="stanje.ucionice()" [izabrana]="u()" (izaberi)="stanje.izaberi($event)" (nova)="novaUcionica()" />
          <button type="button" class="dugme" (click)="izmene.rotirajTablu()" data-rotiraj>Rotiraj (tabla: {{ izmene.tabla() }})</button>
          <button type="button" class="dugme" (click)="punEkran.postavi(false)" data-zatvori>Zatvori</button>
        </header>
      } @else {
        <div class="podesavanja">
          <app-izbor-ucionice [ucionice]="stanje.ucionice()" [izabrana]="u()" (izaberi)="stanje.izaberi($event)" (nova)="novaUcionica()" />
          @if (u(); as u) {
            <label>Redova (klupa)
              <input type="number" [min]="MIN" [max]="MAX" [value]="u.redovi" (blur)="dimenzija('redovi', $event)"
                     (keydown.enter)="dimenzija('redovi', $event)" aria-describedby="ucionica-uzivo-napomena" data-redovi />
            </label>
            <label>Računara u redu
              <input type="number" [min]="MIN" [max]="MAX" [value]="u.kolone" (blur)="dimenzija('kolone', $event)"
                     (keydown.enter)="dimenzija('kolone', $event)" aria-describedby="ucionica-uzivo-napomena" data-kolone />
            </label>
          }
          <button type="button" class="dugme" (click)="izmene.rotirajTablu()" data-rotiraj>Rotiraj (tabla: {{ izmene.tabla() }})</button>
          <button type="button" class="dugme" (click)="punEkran.postavi(true)" data-prosiri>Proširi</button>
          <p id="ucionica-uzivo-napomena" class="napomena" data-napomena>{{ VAZI }}</p>
        </div>
        <app-traka-starog-rasporeda />

        <section class="nerasp" aria-labelledby="nerasp-uzivo-naslov" (dragover)="izmene.preko($event)" (drop)="spustiNaTraku($event)" data-nerasporedjeni>
          <h3 id="nerasp-uzivo-naslov">Nisu raspoređeni ({{ nerasp().length }})</h3>
          @if (nerasp().length) {
            <ul>
              @for (s of nerasp(); track s.studentId) {
                <li draggable="true" (dragstart)="izmene.povuci($event, s.studentId)" (dragend)="izmene.vuceni.set(null)" [attr.data-nerasp]="s.studentId"
                    [class.novo]="jeNov(s.studentId) && !van(s)" [attr.data-novo]="jeNov(s.studentId) ? '' : null"
                    [class.van]="van(s)" [attr.data-van-testa]="van(s) ? '' : null">
                  @if (jeNov(s.studentId)) { <span class="oznaka-novo">novo</span> }
                  {{ s.prezime }} {{ s.ime }} <span class="indeks">{{ s.indeks }}</span>
                  @if (van(s)) { <span class="van-sada" data-van-sada><span aria-hidden="true">● </span>{{ vanTekst(s) }}</span> }
                </li>
              }
            </ul>
          } @else {
            <p class="tiho">Svi koji su ušli u test imaju mesto.</p>
          }
        </section>
        @for (d of drugeUcionice(); track d.id) {
          <p class="druga" [attr.data-druga-ucionica]="d.id">
            U učionici „{{ d.naziv }}“: {{ d.broj }}
            <button type="button" class="dugme" (click)="stanje.izaberi(d.id)" data-prikazi-ucionicu>Prikaži</button>
          </p>
        }
      }
      <app-ucionica-ponuda [student]="ponuda()" [jos]="premesta() ? 0 : jos()" [rezim]="premesta() ? 'premesti' : 'gde-sedi'"
                           (kasnije)="pracenje.skloni($event)" (odustani)="premestanje.set(null)" />

      @if (u(); as u) {
        <div class="okvir" [class]="'okvir o-' + izmene.tabla()">
          <div class="mreza-okvir">
            <div #mreza class="mreza" role="group" aria-label="Učionica uživo" [style.--kolone]="ekran().kolona" [style.--redova]="ekran().redova"
                 [style.--visina-mesta]="visinaMesta()">
              @for (c of celije(); track c.kljuc) {
                @if (c.na && c.podaci) {
                  <div class="mesto" [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona" [attr.data-mesto]="c.kljuc"
                       [attr.data-student]="c.na.prikazan.studentId" (dragstart)="izmene.povuci($event, c.na.prikazan.studentId)"
                       (dragend)="izmene.vuceni.set(null)" (dragover)="izmene.preko($event)" (drop)="spusti($event, c)">
                    <app-kartica-mesta [podaci]="c.podaci" [visina]="mera().visina" [sirina]="mera().sirina" [nMax]="nMax()" [pun]="pun()"
                                       [prevlaciva]="true" (otvori)="otvoriKarticu(c)" (potvrdi)="potvrdiSaKartice(c)" />
                  </div>
                } @else {
                  <button type="button" class="mesto prazno" [class.cilj]="!!ponuda()" [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona"
                          [attr.aria-label]="opisPraznog(c)" [attr.data-mesto]="c.kljuc" [attr.data-cilj]="ponuda() ? '' : null"
                          (click)="praznoMesto(c)" (dragover)="izmene.preko($event)" (drop)="spusti($event, c)">
                    <span class="kl">{{ c.naziv }}</span>
                    <span class="tiho">{{ ponuda() ? 'ovde' : 'slobodno' }}</span>
                  </button>
                }
              }
            </div>
          </div>
          <div class="tabla" data-tabla>Tabla</div>
        </div>
      } @else if (stanje.greska()) {
        <p class="tiho" data-greska-ucionica>
          Spisak učionica nije stigao; pokušavam ponovo.
          <button type="button" class="dugme" (click)="stanje.ucitaj(true)" data-ucionice-ponovo>Pokušaj ponovo</button>
        </p>
      } @else {
        <p class="tiho" data-ucitavanje-ucionica>Učitavanje učionica…</p>
      }
    </div>
  `,
  styles: [STIL_UCIONICE, STIL_PONUDE, STIL_TRAKE],
})
export class MrezaUzivo {
  /** studenti spojeni preko praćenih testova (`UcionicaUzivoStanje.studenti`) */
  readonly studenti = input.required<readonly StudentUcionice[]>();
  readonly zbirovi = input<readonly ZbirTesta[]>([]);
  /** oznaka testa po id-u („Teorija 10:10“; `UcionicaUzivoStanje.nazivi`) */
  readonly oznake = input<ReadonlyMap<number, string>>(new Map());
  /** slovo testa po id-u za uske kartice (`UcionicaUzivoStanje.slova`) */
  readonly slova = input<ReadonlyMap<number, string>>(new Map());
  /** sat servera testa (epoch ms; `UcionicaUzivoStanje.serverSada`) */
  readonly sada = input<(testId: number) => number>(() => Date.now());
  /** svi praćeni testovi su učitani (strana): tek tada se porede ušli između dva osvežavanja */
  readonly spremno = input(false);
  /** skup praćenih testova (strana); kad se promeni, ušli se uzimaju kao polazno stanje, bez ponude */
  readonly osnova = input('');
  /** `PUT …/mesto` za dijalog „ko je ovde?“ (dijalog sam javlja ishod); strana zamenjuje konzolu odgovorom */
  readonly postavi = input.required<(st: StudentUcionice, red: number, kolona: number, potvrdi: boolean) => Observable<PostavljenoMesto>>();
  readonly radnja = output<RadnjaUzivo>();

  protected readonly stanje = inject(UcioniceStanje);
  private readonly dialog = inject(MatDialog);
  private readonly obavestenja = inject(NotificationStore);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly MIN = MIN_DIMENZIJA;
  protected readonly MAX = MAX_DIMENZIJA;
  protected readonly VAZI = VAZI_ZA_SVE_TESTOVE;
  protected readonly u = this.stanje.izabrana;

  /** „Proširi“: host preko celog prozora */
  protected readonly punEkran = new PunEkran();
  protected readonly pun = this.punEkran.pun;
  private readonly flip = new FlipRotacija();
  /** veličina izabrane učionice (server), strana table (pregledač) i prevlačenje */
  protected readonly izmene = new UredjivanjeRasporeda(this.stanje, p => this.flip.izvedi(p));
  /** ponuda „Gde sedi?“: ko uđe između dva osvežavanja ide u red; nudi se jedan po jedan */
  protected readonly pracenje = new PracenjeUlazaka();
  private poslednjaOsnova: string | null = null;

  /** najveći broj redova testova na jednoj kartici (ista osnova za sve kartice) */
  protected readonly nMax = computed(() => Math.max(1, ...this.studenti().map(s => s.redovi.length)));
  /** sva mesta iste visine; kartica ima red po testu, pa je mesto više kad se prati više testova */
  protected readonly visinaMesta = computed(() => `${visinaRem(this.nMax())}rem`);
  private readonly naMestima = computed(() => {
    const u = this.u();
    return u ? mestaUcionice(this.studenti(), u) : new Map<string, NaMestu>();
  });
  protected readonly ekran = computed(() => {
    const u = this.u();
    return u ? dimenzijeEkrana(this.izmene.tabla(), u.redovi, u.kolone) : { redova: 0, kolona: 0 };
  });
  /** mesta po redosledu čitanja na ekranu (isti redosled je i redosled tastature) */
  protected readonly celije = computed<Celija[]>(() => {
    const u = this.u();
    if (!u) return [];
    const na = this.naMestima();
    const sada = this.sada();
    return celijeMreze<never>({ redovi: u.redovi, kolone: u.kolone, tabla: this.izmene.tabla(), mesta: {} }, []).map(c => {
      const n = na.get(c.kljuc) ?? null;
      const podaci = n
        ? karticaPodaci(n.prikazan, c, n.ostali.length, this.oznake(), this.slova(), sada(vodeciRed(n.prikazan)?.testId ?? 0))
        : null;
      return { ...c, na: n, podaci };
    });
  });

  /** veličina ćelije (jedan `ResizeObserver` na mreži); daje je svim karticama; do prvog merenja visina iz `visinaRem` */
  private readonly izmereno = signal<{ visina: number; sirina: number } | null>(null);
  protected readonly mera = computed(() => this.izmereno() ?? { visina: visinaRem(this.nMax()) * 16, sirina: 160 });
  private readonly mreza = viewChild<ElementRef<HTMLElement>>('mreza');

  /** ušli bez mesta (vodeći primerak nema mesto ili je van veličine izabrane učionice) */
  private readonly bez = computed(() => {
    const u = this.u();
    return u ? bezMesta(this.studenti(), u) : this.studenti().filter(s => s.usao && !mestoStudenta(s));
  });
  /** traka „Nisu raspoređeni“: novi (red ponude „Gde sedi?“) prvi */
  protected readonly nerasp = computed(() => {
    const bez = this.bez();
    const red = this.pracenje.aktivni(bez.map(s => s.studentId));
    const poId = new Map(bez.map(s => [s.studentId, s]));
    return [...red.map(id => poId.get(id)!), ...bez.filter(s => !red.includes(s.studentId))];
  });
  private readonly noviRed = computed(() => this.pracenje.aktivni(this.nerasp().map(s => s.studentId)));
  /** studenti koji sede u drugoj učionici (ispod trake: „U učionici „…“: N“ i „Prikaži“) */
  protected readonly drugeUcionice = computed(() => {
    const u = this.u();
    if (!u) return [];
    return [...uDrugojUcionici(this.studenti(), u.id)].map(([id, st]) => ({
      id, broj: st.length, naziv: this.stanje.ucionice().find(x => x.id === id)?.naziv ?? mestoStudenta(st[0])?.ucionica ?? '',
    }));
  });

  /** „Premesti…“ sa raširene kartice: student i mesto sa kog kreće */
  readonly premestanje = signal<{ studentId: number; pocetak: string } | null>(null);
  /** student koji se premešta, dok je i dalje na polaznom mestu (posle uspeha, nestanka ili druge promene režim se završava) */
  protected readonly premesta = computed(() => {
    const p = this.premestanje();
    if (!p) return null;
    const st = this.studenti().find(s => s.studentId === p.studentId);
    return st && oznakaMesta(st) === p.pocetak ? st : null;
  });
  private readonly imaPraznih = computed(() => this.celije().some(c => !c.na));
  /** student kome se sada nudi mesto („Gde sedi?“ čeka dok traje „Premesti…“); nema ponude bez slobodnog mesta */
  private readonly gdeSedi = computed(() => {
    const id = this.noviRed()[0];
    if (this.premesta() || id === undefined || !this.imaPraznih()) return null;
    return this.nerasp().find(s => s.studentId === id) ?? null;
  });
  /** traka ponude i prazna mesta kao cilj za jedan klik */
  protected readonly ponuda = computed(() => (this.imaPraznih() ? this.premesta() : null) ?? this.gdeSedi());
  protected readonly jos = computed(() => (this.gdeSedi() ? this.noviRed().length - 1 : 0));

  /** zbirovi u traci punog ekrana kao jedan tekst (skraćuje se sa „…“, pun u `title`): testovi u toku prvi, završeni na kraju */
  protected readonly zbirTekst = computed(() => {
    const z = this.zbirovi();
    return [...z.filter(x => !x.zavrsen), ...z.filter(x => x.zavrsen)].map(opisZbira).join('; ');
  });

  constructor() {
    effect(onCleanup => {
      const el = this.mreza()?.nativeElement;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => this.izmeri());
      ro.observe(el);
      onCleanup(() => ro.disconnect());
    });
    afterRenderEffect(() => {
      this.ekran();
      this.pun();
      this.visinaMesta();
      this.mreza();
      this.izmeri();
    });
    // ponuda „Gde sedi?“: posle svakog osvežavanja ušli bez mesta idu u red; nov skup testova (ili druga učionica) je polazno stanje
    effect(() => {
      const u = this.u();
      if (!this.spremno() || !u) return;
      const osnova = `${this.osnova()}|${u.id}`;
      const ids = this.bez().map(s => s.studentId);
      untracked(() => {
        if (osnova === this.poslednjaOsnova) this.pracenje.azuriraj(ids);
        else this.pracenje.upoznaj(ids);
        this.poslednjaOsnova = osnova;
      });
    });
    // „Premesti…“ se završava kad student dobije drugo mesto, ostane bez mesta ili nestane, i kad se učionica popuni
    effect(() => {
      if (!this.premestanje()) return;
      if (!this.premesta()) untracked(() => this.premestanje.set(null));
      else if (!this.imaPraznih()) untracked(() => this.nemaSlobodnog());
    });
  }

  private izmeri(): void {
    const c = this.mreza()?.nativeElement.querySelector(':scope > .mesto');
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const m = this.izmereno();
    if (!m || Math.abs(m.visina - r.height) >= 0.5 || Math.abs(m.sirina - r.width) >= 0.5) this.izmereno.set({ visina: r.height, sirina: r.width });
  }

  protected van(s: StudentUcionice): boolean {
    return vanSada(s);
  }

  /** „Van testa 0:42“ po satu servera testa na kome je sada napolju */
  protected vanTekst(s: StudentUcionice): string {
    const r = s.redovi.find(x => x.s.napoljuOdMs != null);
    const sada = this.sada()(r?.testId ?? 0);
    return vanTestaTekst(r?.s.napoljuOdMs ?? sada, sada);
  }

  protected jeNov(studentId: number): boolean {
    return this.noviRed().includes(studentId);
  }

  protected dimenzija(polje: 'redovi' | 'kolone', e: Event): void {
    this.izmene.dimenzija(polje, e.target as HTMLInputElement);
  }

  protected opisPraznog(c: Celija): string {
    const p = this.ponuda();
    if (!p) return `${c.naziv}: slobodno mesto. Ko je ovde?`;
    return this.premesta() ? `${c.naziv}: slobodno mesto. Premesti ${p.ime} ${p.prezime} ovde` : `${c.naziv}: slobodno mesto. Postavi ${p.ime} ${p.prezime}`;
  }

  /** Tap na prazno mesto: smešta studenta iz ponude („Gde sedi?“ ili „Premesti…“), inače otvara „ko je ovde?“. */
  protected praznoMesto(c: Celija): void {
    const p = this.ponuda();
    if (p) {
      this.radnja.emit({ vrsta: 'smesti', student: p, red: c.red, kolona: c.kolona, potvrdi: false });
      return;
    }
    const u = this.u();
    if (!u || this.dialog.openDialogs.length) return;
    otvoriDodajKoJeOvde(this.dialog, {
      naziv: c.naziv, ucionicaId: u.id, red: c.red, kolona: c.kolona,
      kandidati: computed(() => kandidatiZaMesto(this.studenti(), u, this.noviRed())),
      nekoJeUsao: computed(() => this.studenti().some(s => s.usao)),
      potvrdaPotrebna: trebaPotvrdaPriSmestanju,
      // student iz poslednje konzole (dijalog drži spisak sa trenutka crtanja)
      postavi: (s, potvrdi) => this.postavi()(this.studenti().find(x => x.studentId === s.studentId) ?? s, c.red, c.kolona, potvrdi),
    });
  }

  /** Klik, Enter ili Space na karticu: raširena kartica prikazanog studenta (blok po praćenom testu). */
  protected async otvoriKarticu(c: Celija): Promise<void> {
    const u = this.u();
    const na = c.na;
    const okidac = this.kartica(c.kljuc);
    if (!u || !na || !okidac) return;
    const id = na.prikazan.studentId;
    const kljuc = c.kljuc;
    let ref: Awaited<ReturnType<typeof otvoriRasirenuKarticu>>;
    try {
      ref = await otvoriRasirenuKarticu(this.dialog, {
        studentId: id,
        student: computed(() => this.studenti().find(s => s.studentId === id) ?? null),
        mesto: { ucionicaId: u.id, red: c.red, kolona: c.kolona, naziv: u.naziv },
        ostali: computed(() => this.naMestima().get(kljuc)?.ostali ?? []),
        oznake: this.oznake,
        jedanTest: false,
        izvorFlip: (okidac.closest('[data-mesto]') ?? okidac).getBoundingClientRect(),
        sada: testId => this.sada()(testId),
        svi: this.studenti,
      }, okidac);
    } catch {
      this.obavestenja.greska(PORUKA_KARTICA_NIJE_UCITANA);
      return;
    }
    if (!ref) return;
    const pretplata = ref.componentInstance.radnja.subscribe(r => this.radnjaKartice(r));
    ref.afterClosed().subscribe(() => pretplata.unsubscribe());
  }

  private radnjaKartice(r: RadnjaKartice): void {
    const st = r.student;
    switch (r.vrsta) {
      case 'potvrdi':
        this.radnja.emit({ vrsta: 'potvrdi-sve', student: st });
        break;
      case 'premesti': {
        const pocetak = oznakaMesta(st);
        if (!pocetak) break;
        if (this.imaPraznih()) this.premestanje.set({ studentId: st.studentId, pocetak });
        else this.nemaSlobodnog();
        break;
      }
      case 'ukloni-mesto':
        this.radnja.emit({ vrsta: 'ukloni-mesto', student: st });
        break;
      case 'prepisivao':
        this.radnja.emit({ vrsta: 'prepisivao', student: st, red: r.red, vrednost: !r.red.s.prepisivao });
        break;
      default:
        this.radnja.emit({ vrsta: r.vrsta, student: st, red: r.red });
    }
  }

  /** „Premesti…“ bez slobodnog mesta: režim se ne uključuje (ili se gasi) i nastavnik dobija poruku. */
  private nemaSlobodnog(): void {
    this.premestanje.set(null);
    this.obavestenja.info(PORUKA_NEMA_SLOBODNOG);
  }

  /** Dugme „Potvrdi indeks“ na kartici: fokus ostaje na kartici tog mesta (dugme posle potvrde nestaje). */
  protected potvrdiSaKartice(c: Celija): void {
    this.kartica(c.kljuc)?.focus();
    if (c.na) this.radnja.emit({ vrsta: 'potvrdi-sve', student: c.na.prikazan });
  }

  protected spusti(e: DragEvent, c: Celija): void {
    const p = this.izmene.spusti(e, { red: c.red, kolona: c.kolona });
    if (p?.vrsta !== 'smesti') return;
    const u = this.u();
    const st = this.studenti().find(s => s.studentId === p.studentId);
    if (!st) return;
    const m = mestoStudenta(st);
    if (m && u && m.ucionicaId === u.id && m.red === p.red && m.kolona === p.kolona) return; // spušten na svoje mesto
    this.radnja.emit({ vrsta: 'smesti', student: st, red: p.red, kolona: p.kolona, potvrdi: false });
  }

  /** Spušten na traku „Nisu raspoređeni“: skida sa mesta (student bez mesta: ništa). */
  protected spustiNaTraku(e: DragEvent): void {
    const p = this.izmene.spusti(e, null);
    if (p?.vrsta !== 'ukloni-mesto') return;
    const st = this.studenti().find(s => s.studentId === p.studentId);
    if (st && mestoStudenta(st)) this.radnja.emit({ vrsta: 'ukloni-mesto', student: st });
  }

  protected novaUcionica(): void {
    if (this.dialog.openDialogs.length) return;
    NovaUcionicaDialog.otvori(this.dialog, { napravi: cmd => this.stanje.napravi(cmd, { tiho: true }) }).subscribe();
  }

  private kartica(kljuc: string): HTMLElement | null {
    return this.el.nativeElement.querySelector<HTMLElement>(`[data-mesto="${kljuc}"] .kartica`);
  }
}
