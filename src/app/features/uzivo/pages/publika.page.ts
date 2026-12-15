import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { pratiNovoIzvodjenje } from '../data-access/novo-izvodjenje';
import { pratiPovratak } from '../data-access/povratak';
import { ispravanIndeks } from '../data-access/izvodjenje-pravila';
import { IzvodjenjeStore, Veza } from '../data-access/izvodjenje.store';
import { NastavnickoStanje } from '../data-access/uzivo.models';
import { TasterAkcija } from '../tastatura';
import { PROZOR_KONZOLE, PROZOR_PUBLIKE, otvoriIliFokusiraj } from '../ui/monitor';
import { UzivoPutanje } from '../uzivo-putanje';
import { CrtanjeApi } from '../crtanje/crtanje.api';
import { Gledalac } from '../crtanje/gledalac';
import { kanalIzvodjenja } from '../crtanje/kanal-crtanja';
import {
  fontoviZaPrikaz, preducitajFontove, preducitajFormule, preducitajSlike, sacekajFontove, slikeSlajda,
} from '../ui/preducitavanje';
import { otvoriPomoc } from './pomoc-precice.dialog';
import { DvaputR, TastaturaIzvodjenja, prebaciCeoEkran } from './precice';
import { PublikaScenaComponent } from './publika-scena.component';
import { AnketaProjektorComponent } from '../../ankete/ui/anketa-projektor.component';

/**
 * Šta scena prikazuje: aktivno izvođenje uvek svoj snimak; posle "Završi" ostaje poslednji prikaz KRAJ (postolje ili
 * "Hvala!"), da pobednici ne nestanu sa platna (bez čuvanja server do tada obriše i učesnike). Završeno izvođenje
 * otvoreno iz nekog drugog prikaza (ili tek učitano) nema scenu.
 */
export function scenaPosle(s: NastavnickoStanje | null, prethodna: NastavnickoStanje | null): NastavnickoStanje | null {
  if (!s) return null;
  if (s.izvodjenje.status !== 'ZAVRSENO') return s;
  return prethodna?.prikaz === 'KRAJ' && prethodna.izvodjenje.id === s.izvodjenje.id ? prethodna : null;
}

/**
 * Prikaz za publiku (spec 6.4): ceo prozor, scena 16:9 centrirana sa crnim ivicama (letterbox), uvek dnevne boje.
 * Vodi se tastaturom ili daljinskim (iste prečice kao konzola); komande koje u ovoj fazi ne važe se tiho preskaču, da
 * projektor ne prikazuje greške. Indikator veze u uglu samo dok veza nije uspostavljena (i samo kad ima stanja: za
 * nepostojeće izvođenje se veza i ne otvara).
 * Prvi snimak se crta tek kad stignu fontovi trenutnog i sledećeg slajda i teme (najviše 3 s, do tada "Učitavanje…"),
 * da prvi slajd ne "skoči"; posle svakog snimka se unapred učitavaju slike i fontovi sledećeg slajda. Animacije koraka
 * PLATNO slajda pušta samo ovaj prozor (`animiraj`).
 * Crtež (spec crtanja 5.5, `Gledalac`): dok stiže puls konzole istog pregledača, samo iz kanala (i element u nastajanju,
 * i traka alata kad je nastavnik uključi); bez pulsa sa servera, kad se u snimku promeni strana ili verzija, posle
 * povezivanja i posle povratka iz sna. `D` ovde ne radi ništa (crta se samo u konzoli).
 *
 * Ugrađena u Ekran predavanja (`izvodjenjeId` zadat): id ne čita iz adrese (tamo je id predavanja), ne prelazi sama na
 * novo izvođenje (Ekran bira šta prikazuje) i javlja `zavrseno` čim snimak kaže `ZAVRSENO`.
 */
@Component({
  selector: 'app-publika',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IzvodjenjeStore],
  imports: [AnketaProjektorComponent, PublikaScenaComponent],
  host: {
    class: 'uz-pub',
    lang: 'sr-Latn',
    '[class.uz-pub--beo]': 'store.stanje()?.ekran === "BEO"',
    '(document:keydown)': 'tastatura($event)',
    '(document:keyup)': 'tast.pusten($event)',
  },
  template: `
    @if (store.stanje() && fontoviSpremni()) {
      @if (scena(); as sc) {
        <app-publika-scena class="uz-pub-scena" [stanje]="sc" [joinLink]="store.joinLink()" [qrLink]="store.qrLink()" [cekiranje]="store.cekiranjeQr()" [sat]="store.sat()" [animiraj]="true"
                            [epohaVeze]="epohaVeze()" [crtez]="gledalac()?.prikaz() ?? null" [alatiCrtanja]="gledalac()?.alati() ?? null" />
      } @else {
        <div class="uz-pub-poruka rezim-dan uz-dan"><p>Izvođenje je završeno. Hvala!</p></div>
      }
    } @else if (store.greska(); as g) {
      <div class="uz-pub-poruka rezim-dan uz-dan" role="alert"><p>{{ g }}</p></div>
    } @else {
      <div class="uz-pub-poruka rezim-dan uz-dan" role="status"><p>Učitavanje…</p></div>
    }
    <app-anketa-projektor class="rezim-dan" [predavanjeId]="anketaPredavanje()" />
    @if (store.stanje() && store.veza() !== 'povezan') {
      <p class="uz-pub-veza" role="status">
        {{ store.veza() === 'prekinut' ? 'Veza prekinuta, povezujem…' : 'Povezivanje…' }}
      </p>
    }
    @if (tast.gotoUnos() !== null) {
      <p class="uz-pub-natpis" role="status">Idi na: <strong>{{ tast.gotoUnos() || '_' }}</strong></p>
    } @else if (ponovi.ceka()) {
      <p class="uz-pub-natpis" role="status">Pritisni R ponovo da ponoviš pitanje</p>
    }
  `,
})
export class PublikaPage {
  /** Ekran predavanja zadaje izvođenje; samostalna stranica ga čita iz adrese (`izvodjenja/:id/publika`). */
  readonly izvodjenjeId = input<number | null>(null);
  /**
   * Snimak je prvi put rekao `ZAVRSENO`: id izvođenja i da li na platnu ostaje kraj (postolje ili „Hvala!”, kad je
   * izvođenje završeno sa ekrana kraja). Ekran se tada vraća na predavanje (posle kraja malo kasnije).
   */
  readonly zavrseno = output<{ id: number; krajNaPlatnu: boolean }>();
  protected readonly store = inject(IzvodjenjeStore);
  private readonly dialog = inject(MatDialog);
  protected readonly tast = new TastaturaIzvodjenja();
  protected readonly ponovi = new DvaputR();
  private readonly crtanjeApi = inject(CrtanjeApi);
  protected readonly gledalac = signal<Gledalac | null>(null);
  protected readonly scena = linkedSignal<NastavnickoStanje | null, NastavnickoStanje | null>({
    source: this.store.stanje,
    computation: (s, prethodno) => scenaPosle(s, prethodno?.value ?? null),
  });
  /** +1 svaki put kad veza padne (`povezan` -> drugo): scena ne animira prvi snimak posle ponovnog povezivanja. */
  protected readonly epohaVeze = linkedSignal<Veza, number>({
    source: this.store.veza,
    computation: (v, pre) => (pre ? pre.value + (pre.source === 'povezan' && v !== 'povezan' ? 1 : 0) : 0),
  });
  /** Brza anketa preko slajda (spec brze ankete 6.2): samo dok izvođenje sa predavanjem traje. */
  protected readonly anketaPredavanje = computed(() => {
    const iz = this.store.stanje()?.izvodjenje;
    return iz?.status === 'AKTIVNO' ? (iz.predavanje?.id ?? null) : null;
  });
  /** Fontovi prvog snimka su stigli (ili je prošlo 3 s). Pregledač bez `document.fonts` ne čeka. */
  protected readonly fontoviSpremni = signal(typeof (document as { fonts?: { load?: unknown } }).fonts?.load !== 'function');

  constructor() {
    window.name = PROZOR_PUBLIKE;
    let cekaPrvi = true;
    effect(() => {
      const s = this.store.stanje();
      if (!s) return;
      untracked(() => {
        if (cekaPrvi) {
          cekaPrvi = false;
          if (!this.fontoviSpremni()) {
            void sacekajFontove(fontoviZaPrikaz(s.tema, [s.trenutniSlajd, s.sledeciSlajd]))
              .then(() => this.fontoviSpremni.set(true));
          }
        }
        preducitajSlike(slikeSlajda(s.sledeciSlajd));
        preducitajFontove(fontoviZaPrikaz(s.tema, [s.sledeciSlajd]));
        // formule bez slike (MathLive, CSS, KaTeX fontovi) za trenutni i sledeći slajd (odluka 32)
        preducitajFormule(s.trenutniSlajd, s.sledeciSlajd);
      });
    });
    let izvodjenjeId = 0;
    const izAdrese = toSignal(inject(ActivatedRoute).paramMap.pipe(map(p => Number(p.get('id')))), { initialValue: 0 });
    const id = computed(() => this.izvodjenjeId() ?? izAdrese());
    effect(() => {
      const novi = id();
      if (!(novi > 0) || novi === izvodjenjeId) return;
      untracked(() => {
        izvodjenjeId = novi;
        this.store.init(novi);
        this.gledalac()?.unisti();
        this.gledalac.set(new Gledalac({ ucitaj: k => this.crtanjeApi.strana(novi, k) }, kanalIzvodjenja(novi)));
      });
    });
    let javljenKraj = 0;
    effect(() => {
      const iz = this.store.stanje()?.izvodjenje;
      if (iz?.status === 'ZAVRSENO' && iz.id === izvodjenjeId && javljenKraj !== iz.id) {
        javljenKraj = iz.id;
        untracked(() => this.zavrseno.emit({ id: iz.id, krajNaPlatnu: this.scena() !== null }));
      }
    });
    // Strana crteža iz snimka (kraj bez belog ekrana: nema strane).
    effect(() => {
      const g = this.gledalac();
      const c = this.store.stanje()?.crtez ?? null;
      if (g) untracked(() => g.postavi(c ? { slajdId: c.slajdId, pozadina: c.pozadina } : null, c?.verzija ?? 0));
    });
    // Posle (ponovnog) povezivanja crtež sa servera, ako konzola ovog pregledača ne šalje puls.
    let veza: Veza | null = null;
    effect(() => {
      const v = this.store.veza();
      const g = this.gledalac();
      untracked(() => {
        if (v === 'povezan' && veza !== 'povezan') g?.osvezi();
        veza = v;
      });
    });
    const destroyRef = inject(DestroyRef);
    // Konzola je posle kraja pokrenula novo izvođenje: ovaj prozor prelazi na njega (isti dokument, pa ostaje ceo ekran).
    const router = inject(Router);
    destroyRef.onDestroy(pratiNovoIzvodjenje(p => {
      // samostalna stranica: ulaz nije zadat (ruta ga postavlja na `undefined`, `withComponentInputBinding`, a ne na `null`)
      if (this.izvodjenjeId() == null && p.staro === izvodjenjeId) void router.navigate(['/' + UzivoPutanje.izvodjenjePublika(p.novo)], { replaceUrl: true });
    }));
    // Projektor koji je spavao: stanje odmah, a posle dužeg skrivanja i nova STOMP veza.
    destroyRef.onDestroy(pratiPovratak(document, window, ms => {
      this.store.posleVracanja(ms);
      this.gledalac()?.osvezi();
    }));
    destroyRef.onDestroy(() => {
      this.tast.unisti();
      this.ponovi.unisti();
      this.gledalac()?.unisti();
    });
  }

  protected tastatura(e: KeyboardEvent): void {
    const s = this.store.stanje();
    const a = this.tast.akcija(e, s?.brojSlajdova ?? 0, this.dialog.openDialogs.length > 0);
    if (a) this.izvrsi(a);
  }

  private izvrsi(a: TasterAkcija): void {
    if ('lokalno' in a) {
      switch (a.lokalno) {
        case 'CEO_EKRAN': prebaciCeoEkran(); break;
        case 'KONZOLA': otvoriIliFokusiraj(this.store.konzolaLink(), PROZOR_KONZOLE); break;
        case 'POMOC': otvoriPomoc(this.dialog, 'publika'); break;
        case 'ANKETA': break; // panel ankete je u konzoli; projektor samo prikazuje anketu
      }
      return;
    }
    if (!this.store.dozvoljene().has(a.komanda)) return;
    if (a.komanda === 'IDI_NA' && !ispravanIndeks(a.vrednost, this.store.stanje()?.brojSlajdova ?? 0)) return;
    if (a.komanda === 'PONOVI') {
      if (!this.ponovi.pritisni()) return;
    } else {
      this.ponovi.prekini();
    }
    this.store.komanda(a.komanda, a.vrednost);
  }
}
