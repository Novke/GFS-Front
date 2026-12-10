import {
  ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, effect, inject, input, output, signal, untracked, viewChild,
} from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Observable } from 'rxjs';

import { NotificationStore } from '../../../../core/state/notification.store';
import { KonzolaTesta, PostavljenoMesto, StudentKonzole } from '../../data-access/online.models';
import { vanTestaTekst } from '../../data-access/online.pravila';
import { otvoriRasirenuKarticu, type RadnjaKartice } from '../kartica-mesta/otvori-rasirenu-karticu';
import { KarticaMesta } from '../kartica-mesta/kartica-mesta';
import { KarticaPodaci, slovaTestova } from '../kartica-mesta/tekstovi-kartice';
import {
  NaMestu, StudentUcionice, bezMesta, kandidatiZaMesto, karticaPodaci, mestaUcionice, mestoStudenta, oznakaTesta, pocetakSmene, spojiPoStudentu,
  uDrugojUcionici, vanSada,
} from '../ucionica-uzivo/ucionica-uzivo.model';
import { otvoriDodajKoJeOvde, trebaPotvrdaPriSmestanju } from './dodaj-ko-je-ovde.dialog';
import { FlipRotacija } from './flip-rotacija';
import { IzborUcionice, TrakaStarogRasporeda } from './izbor-ucionice';
import { NovaUcionicaDialog } from './nova-ucionica.dialog';
import { UcionicaPonuda } from './ponuda-mesta';
import { PunEkran } from './pun-ekran';
import { CelijaMreze, MAX_DIMENZIJA, MIN_DIMENZIJA, PrikazKonzole, celijeMreze, dimenzijeEkrana, sacuvajPrikaz } from './ucionica.model';
import { STIL_PONUDE, STIL_TRAKE, STIL_UCIONICE } from './ucionica.stil';
import { UcioniceStanje } from './ucionice-stanje';
import { PracenjeUlazaka } from './ulasci';
import { UredjivanjeRasporeda, VAZI_ZA_SVE_TESTOVE } from './uredjivanje-rasporeda';

/**
 * Radnja sa kartice, raširene kartice ili mreže; roditelj (`OnlineKonzola`) je izvršava (iste metode kao red tabele, a mesto kroz
 * `PUT …/mesto` / `DELETE …/mesto`). `smesti`: student na (red, kolona) izabrane učionice; `ukloni-mesto`: skida ga sa mesta.
 */
export type UcionicaRadnja =
  | { vrsta: 'potvrdi' | 'povuci' | 'produzi' | 'vrati' | 'ponisti' | 'pogledaj'; student: StudentKonzole }
  | { vrsta: 'prepisivao'; student: StudentKonzole; vrednost: boolean }
  | { vrsta: 'smesti'; studentId: number; red: number; kolona: number; potvrdi: boolean }
  | { vrsta: 'ukloni-mesto'; studentId: number };

/** Poruka kad se kod raširene kartice ne učita (lenji chunk, npr. posle novog izdanja). */
export const PORUKA_KARTICA_NIJE_UCITANA = 'Kartica nije učitana. Osveži stranicu i pokušaj ponovo.';
/** „Premesti…“ kad u učionici nema slobodnog mesta (spec 8.5: zauzeto mesto se ne nudi, zamena je prevlačenje). */
export const PORUKA_NEMA_SLOBODNOG = 'Nema slobodnog mesta u ovoj učionici. Zameni mesta prevlačenjem kartice.';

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

export { escZatvaraRezim, overlayUzimaEsc } from './pun-ekran';

/** Ćelija mreže sa onim što je na mestu (`null` = prazno mesto) i podacima kartice prikazanog studenta. */
type Celija = CelijaMreze<never> & { na: NaMestu | null; podaci: KarticaPodaci | null };

/** Mesto na koje je student bio kad je počelo „Premesti…“ (`ucionicaId:red-kolona`). */
const oznakaMesta = (st: StudentUcionice): string | null => {
  const m = mestoStudenta(st);
  return m ? `${m.ucionicaId}:${m.red}-${m.kolona}` : null;
};

/**
 * Prikaz **Učionica** kartice Uživo (spec 8.2): mreža izabrane učionice (`UcioniceStanje`, daje ga strana) sa mestima sa servera
 * (`konzola.studenti[].mesto`). Zauzeto mesto crta `app-kartica-mesta` (jedan red testa, `spojiPoStudentu` nad ovim testom); klik, Enter ili
 * Space otvaraju raširenu karticu, prazno mesto „ko je ovde?“ (ili smeštanje dok traje „Gde sedi?“ / „Premesti…“). Tabla je podrazumevano
 * levo; „Rotiraj“ menja samo prikaz (po učionici, u pregledaču). „Proširi“ prekriva ceo prozor. Radnje ne izvršava sama: javlja ih
 * roditelju (`radnja`); mreža se menja tek kad stigne nova konzola.
 */
@Component({
  selector: 'app-ucionica',
  imports: [IzborUcionice, KarticaMesta, TrakaStarogRasporeda, UcionicaPonuda],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="koren" [class.pun]="pun()" [attr.data-pun]="pun() ? '' : null">
      @if (pun()) {
        <header class="traka" data-traka>
          <strong class="naslov" [attr.title]="naziv()">{{ naziv() }}</strong>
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
                     (keydown.enter)="dimenzija('redovi', $event)" aria-describedby="ucionica-napomena" data-redovi />
            </label>
            <label>Računara u redu
              <input type="number" [min]="MIN" [max]="MAX" [value]="u.kolone" (blur)="dimenzija('kolone', $event)"
                     (keydown.enter)="dimenzija('kolone', $event)" aria-describedby="ucionica-napomena" data-kolone />
            </label>
          }
          <button type="button" class="dugme" (click)="izmene.rotirajTablu()" data-rotiraj>Rotiraj (tabla: {{ izmene.tabla() }})</button>
          <button type="button" class="dugme" (click)="punEkran.postavi(true)" data-prosiri>Proširi</button>
          <p id="ucionica-napomena" class="napomena" data-napomena>{{ VAZI }}</p>
        </div>
        <app-traka-starog-rasporeda />

        <section class="nerasp" aria-labelledby="nerasp-naslov" (dragover)="izmene.preko($event)" (drop)="spustiNaTraku($event)" data-nerasporedjeni>
          <h3 id="nerasp-naslov">Nisu raspoređeni ({{ nerasp().length }})</h3>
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
            <p class="tiho">Svi koji su ušli imaju mesto.</p>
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
                           (kasnije)="kasnije($event)" (odustani)="premestanje.set(null)" />

      @if (u(); as u) {
        <div class="okvir" [class]="'okvir o-' + izmene.tabla()">
          <div class="mreza-okvir">
            <div #mreza class="mreza" role="group" aria-label="Učionica" [style.--kolone]="ekran().kolona" [style.--redova]="ekran().redova">
              @for (c of celije(); track c.kljuc) {
                @if (c.na && c.podaci) {
                  <div class="mesto" [style.grid-row]="c.ekranRed" [style.grid-column]="c.ekranKolona" [attr.data-mesto]="c.kljuc"
                       [attr.data-student]="c.na.prikazan.studentId" (dragstart)="izmene.povuci($event, c.na.prikazan.studentId)"
                       (dragend)="izmene.vuceni.set(null)" (dragover)="izmene.preko($event)" (drop)="spusti($event, c)">
                    <app-kartica-mesta [podaci]="c.podaci" [visina]="mera().visina" [sirina]="mera().sirina" [nMax]="1" [pun]="pun()"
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
export class Ucionica {
  readonly testId = input.required<number>();
  /** poslednja konzola testa (mesta, stanja, sat servera) */
  readonly konzola = input.required<KonzolaTesta>();
  /** pun naziv u traci punog ekrana (strana: „{tip} · {predmet} · {grupa}“) */
  readonly naziv = input('');
  /** tip testa („1. kolokvijum – teorija“): iz njega je oznaka testa („Teorija“) na kartici, u raširenoj kartici i u zbiru */
  readonly tipTesta = input('');
  /** sat servera (epoch ms): vreme do roka i koliko je sada napolju */
  readonly sadaMs = input.required<number>();
  /** ponuda „Gde sedi?“ (konzola je pravi i hrani, da red preživi promenu prikaza); bez nje nema ponude */
  readonly pracenje = input<PracenjeUlazaka | null>(null);
  /** `PUT …/mesto` za dijalog „ko je ovde?“ (dijalog sam javlja ishod); roditelj zamenjuje konzolu odgovorom */
  readonly postavi = input.required<(studentId: number, red: number, kolona: number, potvrdi: boolean) => Observable<PostavljenoMesto>>();
  readonly radnja = output<UcionicaRadnja>();

  protected readonly stanje = inject(UcioniceStanje);
  private readonly dialog = inject(MatDialog);
  private readonly obavestenja = inject(NotificationStore);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly MIN = MIN_DIMENZIJA;
  protected readonly MAX = MAX_DIMENZIJA;
  protected readonly VAZI = VAZI_ZA_SVE_TESTOVE;
  protected readonly u = this.stanje.izabrana;

  /** „Proširi“: host preko celog prozora (deljeno sa Učionicom uživo) */
  protected readonly punEkran = new PunEkran();
  protected readonly pun = this.punEkran.pun;
  private readonly flip = new FlipRotacija();
  /** veličina izabrane učionice (server), strana table (pregledač) i prevlačenje (deljeno sa Učionicom uživo) */
  protected readonly izmene = new UredjivanjeRasporeda(this.stanje, p => this.flip.izvedi(p));

  private readonly kratak = computed(() => oznakaTesta(this.tipTesta(), this.naziv()));
  /** studenti ovog testa u obliku kartice (jedan red testa) */
  protected readonly studenti = computed(() =>
    spojiPoStudentu([{ testId: this.testId(), kratak: this.kratak() }], new Map([[this.testId(), this.konzola()]])));
  private readonly oznake = computed<ReadonlyMap<number, string>>(() => new Map([[this.testId(), this.kratak()]]));
  private readonly slova = computed(() => slovaTestova([{ testId: this.testId(), kratak: this.kratak(), pocetak: pocetakSmene(this.konzola()) }]));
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
    const sada = this.sadaMs();
    return celijeMreze<never>({ redovi: u.redovi, kolone: u.kolone, tabla: this.izmene.tabla(), mesta: {} }, []).map(c => {
      const n = na.get(c.kljuc) ?? null;
      return {
        ...c, na: n,
        podaci: n ? karticaPodaci(n.prikazan, c, n.ostali.length, this.oznake(), this.slova(), sada) : null,
      };
    });
  });

  /** veličina ćelije (jedan `ResizeObserver` na mreži); daje je svim karticama */
  protected readonly mera = signal({ visina: 152, sirina: 160 });
  private readonly mreza = viewChild<ElementRef<HTMLElement>>('mreza');

  /** ušli bez mesta (`mesto == null` ili van veličine izabrane učionice); novi (red ponude „Gde sedi?“) prvi */
  protected readonly nerasp = computed(() => {
    const u = this.u();
    const bez = u ? bezMesta(this.studenti(), u) : this.studenti().filter(s => s.usao && !mestoStudenta(s));
    const red = this.pracenje()?.aktivni(bez.map(s => s.studentId)) ?? [];
    const poId = new Map(bez.map(s => [s.studentId, s]));
    return [...red.map(id => poId.get(id)!), ...bez.filter(s => !red.includes(s.studentId))];
  });
  /** red ponude među ušlima bez mesta */
  private readonly noviRed = computed(() => this.pracenje()?.aktivni(this.nerasp().map(s => s.studentId)) ?? []);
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

  /** pun tekst zbirova u traci punog ekrana (jedan element, skraćuje se sa „…“) */
  protected readonly zbirTekst = computed(() => {
    const k = this.konzola();
    if (k.stanje === 'ZAVRSEN') return `${this.kratak()}: završen`;
    const delovi = [`Ušlo ${k.usli} · predalo ${k.predalo} od ${k.ukupno}`];
    if (k.potvrdaIdentiteta) delovi.push(`Čekaju potvrdu: ${k.cekajuPotvrdu}`);
    const izlazili = k.studenti.filter(s => s.napustanja > 0).length;
    if (izlazili > 0) delovi.push(`Izlazili: ${izlazili}`);
    return delovi.join(' · ');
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
      this.mreza();
      this.izmeri();
    });
    // „Premesti…“ se završava kad student dobije drugo mesto, ostane bez mesta ili nestane iz konzole, i kad se učionica popuni (inače bi
    // traka iskočila bez povoda kad se neko mesto kasnije oslobodi)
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
    const m = this.mera();
    if (Math.abs(m.visina - r.height) >= 0.5 || Math.abs(m.sirina - r.width) >= 0.5) this.mera.set({ visina: r.height, sirina: r.width });
  }

  protected van(s: StudentUcionice): boolean {
    return vanSada(s);
  }

  protected vanTekst(s: StudentUcionice): string {
    const od = s.redovi.find(r => r.s.napoljuOdMs != null)?.s.napoljuOdMs ?? this.sadaMs();
    return vanTestaTekst(od, this.sadaMs());
  }

  protected jeNov(studentId: number): boolean {
    return this.noviRed().includes(studentId);
  }

  /** „Kasnije“: student ostaje u traci, bez novog iskakanja */
  protected kasnije(studentId: number): void {
    this.pracenje()?.skloni(studentId);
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
      this.radnja.emit({ vrsta: 'smesti', studentId: p.studentId, red: c.red, kolona: c.kolona, potvrdi: false });
      return;
    }
    const u = this.u();
    if (!u || this.dialog.openDialogs.length) return;
    const kandidati = computed(() => kandidatiZaMesto(this.studenti(), u, this.noviRed()));
    otvoriDodajKoJeOvde(this.dialog, {
      naziv: c.naziv, ucionicaId: u.id, red: c.red, kolona: c.kolona, kandidati,
      nekoJeUsao: computed(() => this.studenti().some(s => s.usao)),
      potvrdaPotrebna: trebaPotvrdaPriSmestanju,
      postavi: (s, potvrdi) => this.postavi()(s.studentId, c.red, c.kolona, potvrdi),
    });
  }

  /** Klik, Enter ili Space na karticu: raširena kartica prikazanog studenta (jedan blok testa). */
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
        jedanTest: true,
        izvorFlip: (okidac.closest('[data-mesto]') ?? okidac).getBoundingClientRect(),
        sada: () => this.sadaMs(),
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
      case 'potvrdi': {
        const s = this.redOvogTesta(st);
        if (s) this.radnja.emit({ vrsta: 'potvrdi', student: s });
        break;
      }
      case 'premesti': {
        const pocetak = oznakaMesta(st);
        if (!pocetak) break;
        if (this.imaPraznih()) this.premestanje.set({ studentId: st.studentId, pocetak });
        else this.nemaSlobodnog();
        break;
      }
      case 'ukloni-mesto':
        this.radnja.emit({ vrsta: 'ukloni-mesto', studentId: st.studentId });
        break;
      case 'prepisivao':
        this.radnja.emit({ vrsta: 'prepisivao', student: r.red.s, vrednost: !r.red.s.prepisivao });
        break;
      default:
        this.radnja.emit({ vrsta: r.vrsta, student: r.red.s });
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
    const s = c.na ? this.redOvogTesta(c.na.prikazan) : null;
    if (s) this.radnja.emit({ vrsta: 'potvrdi', student: s });
  }

  protected spusti(e: DragEvent, c: Celija): void {
    const p = this.izmene.spusti(e, { red: c.red, kolona: c.kolona });
    if (p?.vrsta !== 'smesti') return;
    const u = this.u();
    const st = this.studenti().find(s => s.studentId === p.studentId);
    const m = st ? mestoStudenta(st) : null;
    if (m && u && m.ucionicaId === u.id && m.red === p.red && m.kolona === p.kolona) return; // spušten na svoje mesto
    this.radnja.emit({ ...p, potvrdi: false });
  }

  /** Spušten na traku „Nisu raspoređeni“: skida sa mesta (student bez mesta: ništa). */
  protected spustiNaTraku(e: DragEvent): void {
    const p = this.izmene.spusti(e, null);
    if (p?.vrsta !== 'ukloni-mesto') return;
    const st = this.studenti().find(s => s.studentId === p.studentId);
    if (st && mestoStudenta(st)) this.radnja.emit(p);
  }

  protected novaUcionica(): void {
    if (this.dialog.openDialogs.length) return;
    NovaUcionicaDialog.otvori(this.dialog, { napravi: cmd => this.stanje.napravi(cmd, { tiho: true }) }).subscribe();
  }

  private redOvogTesta(st: StudentUcionice): StudentKonzole | null {
    return st.redovi.find(r => r.testId === this.testId())?.s ?? null;
  }

  private kartica(kljuc: string): HTMLElement | null {
    return this.el.nativeElement.querySelector<HTMLElement>(`[data-mesto="${kljuc}"] .kartica`);
  }
}
