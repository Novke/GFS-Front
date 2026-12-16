import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { StanjePrelaza, animacijaPrelaza, napredNaSlajd } from '../data-access/platno-koraci';
import { odgovorili } from '../data-access/izvodjenje-pravila';
import { PoteziCrteza } from '../data-access/potezi-crteza';
import { ServerskiSat } from '../data-access/sat';
import { Faza, NastavnickiZadatak, NastavnickoStanje, Prelaz, Rezultat, SlajdDetails } from '../data-access/uzivo.models';
import type { FajloviSlajda } from '../../../shared/util/fajlovi';
import { FajloviTrakaComponent } from '../ui/fajlovi-izvodjenja.component';
import { bezProtokola, kodSaRazmakom } from '../ui/format';
import { smanjenoKretanje } from '../ui/kretanje';
import { PostoljeComponent } from '../ui/postolje.component';
import { kadroviPrelaza } from '../ui/prelaz-slajda';
import { PokretPrelaza, PrelazDirective } from '../ui/prelaz.directive';
import { CekiranjeQr, PrijavaEkranComponent, pozivCekiranja, tekstBezQr } from '../ui/prijava-ekran.component';
import { QrKodComponent } from '../ui/qr-kod.component';
import { RangListaComponent } from '../ui/rang-lista.component';
import { RangTacnostiProjektorComponent } from '../ui/rang-tacnosti-projektor.component';
import { KodTraka, SlajdPrikazComponent, TajmerUlaz } from '../ui/slajd-prikaz.component';
import { vazecaTema } from '../ui/teme';
import type { ElementCrteza, StanjeAlata } from '../crtanje/crtanje.models';
import type { PrikazCrteza } from '../crtanje/crtac';
import { SlojCrtezaComponent } from '../crtanje/sloj-crteza.component';

/** `<host><base>` bez protokola i kose crte na kraju (za traku "host/uzivo · kod"). */
export function hostAplikacije(base: string = document.baseURI): string {
  return bezProtokola(new URL('.', base).href);
}

/** Ulazi `SlajdPrikazComponent` za slajd iz jednog snimka (ulazni slajd i zapamćena slika odlaznog). */
export interface UlaziSlajda {
  slajd: SlajdDetails;
  korak: number;
  postepeno: boolean;
  faza: Faza | null;
  rezultat: Rezultat | null;
  prikaziRezultat: boolean;
  tacanPrikazan: boolean;
  brojOdgovora: number | null;
  /** Zadatak slajd: imenilac "Odgovorilo x od y" (isti kao "Odgovorili x/y" u konzoli), inače `null`. */
  odgovoriliOd: number | null;
  /** Zadatak slajd (inače `null`): prikaz iz njega čita samo `javniRezultat`. */
  zadatak: NastavnickiZadatak | null;
  tajmer: TajmerUlaz | null;
  /** Traka "host/uzivo · kod" na slajdu; `null` u izvođenju sa predavanja (tamo se ulazi samo čekiranjem). */
  kodTraka: KodTraka | null;
}

/** Javne projekcije snimka za prikaz slajda (`javniRezultat`, nikad nastavnički `rezultat`; Zadatak: `zadatak.javniRezultat`). */
export function ulaziSlajda(s: NastavnickoStanje, sat: ServerskiSat | null, host: string): UlaziSlajda | null {
  const sl = s.trenutniSlajd;
  if (!sl) return null;
  return {
    slajd: sl, korak: s.korak, postepeno: sl.postepeno, faza: s.faza, rezultat: s.javniRezultat,
    prikaziRezultat: s.rezultatiPrikazani, tacanPrikazan: s.tacanPrikazan,
    brojOdgovora: (sl.tip === 'PITANJE' || sl.tip === 'ZADATAK') && s.runda && s.faza !== 'CEKA' ? s.brojOdgovora : null,
    odgovoriliOd: sl.tip === 'ZADATAK' && s.runda && s.faza !== 'CEKA' ? odgovorili(s).od : null,
    zadatak: sl.tip === 'ZADATAK' ? s.zadatak ?? null : null,
    tajmer: s.faza === 'OTVORENO' && s.runda && sat ? { rokMs: s.runda.rokMs, preostaloMs: s.runda.preostaloMs, sat } : null,
    kodTraka: s.izvodjenje.predavanje ? null : { host, kod: s.izvodjenje.kod },
  };
}

/** Prelaz koji je počeo sa snimkom `kljuc` (verzija): efekat ulaznog slajda i slika odlaznog (`null`: sa prijave). */
interface PrelazSlajda { kljuc: number; prelaz: Prelaz; odlazni: UlaziSlajda | null; }

/** Omotač slajda u sceni (`.uz-scena-ulazni` ili `.uz-scena-odlazni`); `u` je `null` kad slajda više nema. */
interface Omotac {
  id: number | null; odlazni: boolean; pokret: PokretPrelaza | null;
  animacija: { kljuc: number; grupa: number } | null; u: UlaziSlajda | null;
  /** Odlazni slajd nosi svoj crtež (zapamćen dok je bio na ekranu). */
  crtez: readonly ElementCrteza[] | null;
}

/** Koliko poslednjih crteža slajdova scena pamti za odlazni slajd prelaza. */
const PAMTI_CRTEZA = 4;

/**
 * Ono što projektor prikazuje, na 16:9 platnu (širinu daje roditelj): prijava, slajd, kraj (postolje ili "Hvala!"),
 * pa slojevi rang-liste (`L`), QR-a (`Q`) i crnog/belog ekrana. Ista komponenta je prikaz za publiku i umanjeni
 * "trenutni" prikaz u konzoli, pa nastavnik vidi tačno ono što vidi sala. Rezultat i rang-lista (i postolje) su javne
 * projekcije sa servera (`javniRezultat`, `javnaRangLista`: isto što telefoni dobijaju u `JavnoStanje`, bez sakrivenih
 * tekstova, tačnosti i poena trenutne runde pre `C`); nastavnički `rezultat` i `rangLista` se ovde nikad ne prikazuju.
 * Animacija PLATNO slajda (`animiraj`, samo prozor publike): scena pamti prethodni snimak i pita `animacijaPrelaza`;
 * prvi snimak (kasno otvoren prozor, ponovo učitana stranica), skok i korak nazad crtaju krajnje stanje bez animacije.
 * Prethodni snimak se pamti za svaki prikaz (i prijavu i kraj), ne samo dok je na ekranu slajd.
 * Snimak ne nosi poteze crteža: scena ih traži za trenutni i sledeći slajd (`PoteziCrteza`, keš prozora) i prikazu daje
 * `trenutni()` (slajd sa potezima iz keša); dok potezi ne stignu ili posle greške CRTEZ se crta kao slika.
 * Prelaz slajda (faza 5, odluka 12, samo uz `animiraj` i bez smanjenog kretanja): za tačno jedan slajd napred
 * (`napredNaSlajd`) odlazni slajd (slika iz prethodnog snimka, sa svim njegovim ulazima) i ulazni se crtaju jedan preko
 * drugog u `uz-scena-slajdovi`, a omotači se animiraju (`PrelazDirective`, `kadroviPrelaza`). Grupa 0 PLATNO slajda
 * kreće tek posle prelaza: dok traje, ulazni se crta na koraku -1. Snimak koji ne menja prikaz, slajd ni korak prelaz ne
 * prekida; svaki drugi ga prekida (krajnje stanje), a nov prelaz ne počinje dok prethodni traje (brzo prelistavanje).
 * Crtež (`crtez`, crtanje u izvođenju, spec 5.2): sloj preko slajda (i rezultata), ispod QR-a, ranga i crnog/belog ekrana,
 * samo kad je ključ strane baš trenutni slajd; na crnom ekranu se ne vidi, a beli ekran crta belu stranu (`stanje.crtez`).
 * Odlazni slajd prelaza nosi crtež koji je imao dok je bio na ekranu.
 */
@Component({
  selector: 'app-publika-scena',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FajloviTrakaComponent, PostoljeComponent, PrelazDirective, PrijavaEkranComponent, QrKodComponent, RangListaComponent,
    RangTacnostiProjektorComponent, SlajdPrikazComponent, SlojCrtezaComponent,
  ],
  host: { class: 'uz-scena rezim-dan uz-dan', '[class.uz-scena--fajlovi]': '!!trakaFajlova()' },
  // Prelaz slajda (faza 5): odlazni i ulazni u istoj ćeliji, ulazni iznad; bez prelaza samo ulazni (izgled isti). U
  // komponenti, ne u globalnom `uzivo-izvodjenje.css`: početni paket (i telefon) ga ne dobija (recenzija F17, Minor 3;
  // isto i rang tačnosti: budžet početnog zatvorenja u e2e/lenji-editor.spec.ts).
  styles: `
    .uz-scena-slajdovi { display: grid; grid-template-columns: minmax(0, 1fr); overflow: hidden; }
    /* fajlovi za vežbu: traka je ispod slajda (5,4 % širine), pa je projektor za toliko sužava da slajd i traka staju u ekran */
    :host(.uz-pub-scena.uz-scena--fajlovi) { width: min(100vw, calc(100dvh / (9 / 16 + 0.054))); }
    .uz-scena-slajdovi > * { grid-area: 1 / 1; min-width: 0; }
    .uz-scena-ulazni { position: relative; z-index: 1; }
    .uz-scena-odlazni { position: relative; }
    /* bela strana: 16:9 od vrha (i kad je ispod trake fajlova) */
    .uz-scena-bela-strana { position: absolute; top: 0; left: 0; width: 100%; aspect-ratio: 16 / 9; }
    /* rang tačnosti (L / Shift+L): cela širina, od vrha; slova postavlja komponenta, natpis u gornjem desnom uglu */
    .uz-scena-rang--tacnost { justify-content: flex-start; gap: 1.2cqw; }
    .uz-scena-rang--tacnost .uz-scena-naslov { font-size: 3.4cqw; }
    .uz-scena-rang .uz-rang.uz-rt { width: 100%; }
    /* Q ekran: link za fajlove ispod koda za ulazak, za kasnioce (manji od koda, da kod ostane glavni) */
    .uz-scena-qr-fajlovi { margin: 1.5cqw 0 0; font-size: 2.2cqw; font-weight: 600; color: var(--muted); }
    .uz-scena-qr-fajlovi strong { display: block; font-family: var(--font-mono); font-size: 3.2cqw; color: var(--ink); }
    /* Q u izvođenju sa predavanja: jedan QR, čekiranje (spec ekrana predavanja), bez /uzivo i koda */
    .uz-scena-qr--cekiranje .uz-scena-qr-kod { width: 44cqw; }
    .uz-scena-qr-mesto { position: relative; }
    .uz-scena-qr-ucitava { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; color: var(--muted); font-size: 2.2cqw; }
    .uz-scena-qr-ucitava[data-zatvoreno] { color: var(--ink); font-size: 3.2cqw; font-weight: 600; }
    .uz-scena-qr-poziv { margin: 0; max-width: 34cqw; font-size: 3.6cqw; font-weight: 700; line-height: 1.15; }
    .uz-scena-qr-cekirano { margin: 0; font-size: 3.2cqw; font-weight: 600; }
    .uz-scena-qr-cekirano strong { color: var(--primary); font-size: 7cqw; font-variant-numeric: tabular-nums; }
    .uz-scena-qr-datum { margin: 0; max-width: 34cqw; padding: 0.8cqw 1.2cqw; border: 0.25cqw solid currentColor; border-radius: 0.8cqw;
      color: var(--warn); font-size: 2.2cqw; font-weight: 600; }
    .uz-scena-ugao { position: absolute; top: 1.4cqw; right: 2cqw; max-width: 45%; overflow: hidden; text-overflow: ellipsis;
      white-space: nowrap; color: var(--muted); font-size: 1.6cqw; font-weight: 600; }
  `,
  template: `
    @let s = stanje();
    @switch (s.prikaz) {
      @case ('PRIJAVA') {
        <app-prijava-ekran [kod]="s.izvodjenje.kod" [link]="joinLink()" [qr]="qrSadrzaj()" [cekiranje]="cekiranje()"
                           [imena]="imena()" [broj]="s.ucesnici.length" />
        <!-- fajlovi uz celu prezentaciju: link dok se studenti okupljaju (i na K) -->
        @if (trakaFajlova(); as fajlovi) { <app-fajlovi-traka [fajlovi]="fajlovi" /> }
      }
      @case ('SLAJD') {
        <div class="uz-scena-slajdovi">
          <!-- track po id-ju slajda: slajd sa ekrana postaje odlazni u ISTOJ instanci (formule, slike i potezi ostaju nacrtani) -->
          @for (o of omotaci(); track o.id) {
            <div [class]="o.odlazni ? 'uz-scena-odlazni' : 'uz-scena-ulazni'" [attr.aria-hidden]="o.odlazni ? 'true' : null"
                 [appPrelaz]="o.pokret" [appPrelazZadrzi]="o.odlazni" (appPrelazKraj)="o.odlazni || krajPrelaza($event)">
              @if (o.u; as u) {
                <app-slajd-prikaz [slajd]="u.slajd" [korak]="u.korak" [postepeno]="u.postepeno" [faza]="u.faza"
                                  [rezultat]="u.rezultat" [prikaziRezultat]="u.prikaziRezultat" [tacanPrikazan]="u.tacanPrikazan"
                                  [brojOdgovora]="u.brojOdgovora" [odgovoriliOd]="u.odgovoriliOd" [zadatak]="u.zadatak" [tajmer]="u.tajmer" [kodTraka]="u.kodTraka"
                                  [tema]="tema()" [animacija]="o.animacija" />
              } @else {
                <div class="uz-okvir"><section class="uz-platno uz-scena-poruka"><p>Slajd više ne postoji.</p></section></div>
              }
              @if (o.odlazni) {
                @if (o.crtez) { <app-sloj-crteza [elementi]="o.crtez" /> }
              } @else if (crtezSlajda(); as c) {
                <app-sloj-crteza [elementi]="c.elementi" [uToku]="c.uToku" [alati]="alatiCrtanja()" />
              }
            </div>
          }
        </div>
        <!-- fajlovi za vežbu: link ispod slajda, ne preko podnožja; samo gde server kaže (fajloviNaTabli) -->
        @if (trakaFajlova(); as fajlovi) { <app-fajlovi-traka [fajlovi]="fajlovi" /> }
      }
      @case ('KRAJ') {
        <div class="uz-okvir">
          <section class="uz-platno uz-scena-kraj">
            @if (s.takmicenje && s.javnaRangLista?.length) {
              <h1 class="uz-scena-naslov">Pobednici</h1>
              <app-postolje class="uz-scena-postolje" [stavke]="s.javnaRangLista ?? []" />
            } @else {
              <h1 class="uz-scena-hvala">Hvala!</h1>
              <p class="uz-scena-podnaslov">{{ s.izvodjenje.prezentacija.naziv }}</p>
            }
          </section>
        </div>
      }
    }
    @if (s.rangListaPrikazana && s.javniRangTacnosti) {
      <!-- rang tačnosti (L van takmičenja, Shift+L uvek): i na kraju, preko "Hvala!" -->
      <div class="uz-okvir uz-scena-sloj">
        <section class="uz-platno uz-scena-rang uz-scena-rang--tacnost" [attr.aria-label]="naslovRanga()">
          <p class="uz-scena-ugao">{{ ugaoRanga() }}</p>
          <h1 class="uz-scena-naslov">{{ naslovRanga() }}</h1>
          <app-rang-tacnosti-projektor [stavke]="s.javniRangTacnosti" />
        </section>
      </div>
    } @else if (s.rangListaPrikazana && s.prikaz !== 'KRAJ') {
      <div class="uz-okvir uz-scena-sloj">
        <section class="uz-platno uz-scena-rang" aria-label="Rang-lista">
          <h1 class="uz-scena-naslov">Rang-lista</h1>
          <app-rang-lista [stavke]="s.javnaRangLista ?? []" />
        </section>
      </div>
    }
    @if (s.qrPrikazan) {
      <div class="uz-okvir uz-scena-sloj">
        @if (cekiranje(); as c) {
          <section class="uz-platno uz-scena-qr uz-scena-qr--cekiranje" aria-label="QR kod za čekiranje">
            <div class="uz-scena-qr-kod uz-scena-qr-mesto">
              <app-qr-kod [tekst]="qrSadrzaj()" [velicina]="900" />
              @if (!qrSadrzaj()) { <p class="uz-scena-qr-ucitava" role="status" [attr.data-zatvoreno]="c.zatvoreno ? '' : null">{{ bezQr(c) }}</p> }
            </div>
            <div class="uz-scena-qr-info" data-cekiranje>
              <p class="uz-scena-qr-poziv">{{ poziv(c) }}</p>
              <p class="uz-scena-qr-cekirano" data-cekirano>Čekirano: <strong>{{ c.broj }}</strong></p>
              @if (c.datum) {
                <p class="uz-scena-qr-datum" role="alert" data-drugi-datum>Ovo predavanje je od {{ c.datum }} Da li si hteo novo predavanje?</p>
              }
              @if (s.fajlovi; as fajlovi) {
                <p class="uz-scena-qr-fajlovi" data-qr-fajlovi>Fajlovi za vežbu: <strong>{{ fajlovi.link }}</strong></p>
              }
            </div>
          </section>
        } @else {
        <section class="uz-platno uz-scena-qr" aria-label="QR kod za prijavu">
          <app-qr-kod class="uz-scena-qr-kod" [tekst]="qrSadrzaj()" [velicina]="900" />
          <div class="uz-scena-qr-info">
            <p class="uz-scena-qr-link">{{ host() }}/uzivo</p>
            <p class="uz-scena-qr-kod-tekst">{{ kod() }}</p>
            @if (s.fajlovi; as fajlovi) {
              <p class="uz-scena-qr-fajlovi" data-qr-fajlovi>Fajlovi za vežbu: <strong>{{ fajlovi.link }}</strong></p>
            }
          </div>
        </section>
        }
      </div>
    }
    @if (s.ekran !== 'NORMALAN') {
      <div class="uz-scena-ekran" [class.uz-scena-ekran--beo]="s.ekran === 'BEO'"
           [attr.aria-label]="s.ekran === 'BEO' ? 'Beo ekran' : 'Crn ekran'" role="img">
        @if (crtezBele(); as c) {
          <div class="uz-scena-bela-strana"><app-sloj-crteza [elementi]="c.elementi" [uToku]="c.uToku" [alati]="alatiCrtanja()" /></div>
        }
        @if (umanjeno() && !(crtezBele()?.elementi?.length || crtezBele()?.uToku)) {
          <span>{{ s.ekran === 'BEO' ? 'Beo ekran' : 'Crn ekran' }}</span>
        }
      </div>
    }
  `,
})
export class PublikaScenaComponent {
  readonly stanje = input.required<NastavnickoStanje>();
  readonly joinLink = input.required<string>();
  /**
   * Sadržaj QR-a (`IzvodjenjeStore.qrLink`). Bez `cekiranje`: prazno = `joinLink`, tekst je kod. Uz `cekiranje` (izvođenje sa
   * predavanja) to je samo link čekiranja; prazno znači da tokena još nema (mesto za QR i „Učitavam QR…”, nikad ulaz kodom).
   */
  readonly qrLink = input<string>('');
  /** `IzvodjenjeStore.cekiranjeQr`: izvođenje sa predavanja ima jedan QR, čekiranje (prijava i `Q`); `null` = ulaz kodom. */
  readonly cekiranje = input<CekiranjeQr | null>(null);
  protected readonly bezQr = tekstBezQr;
  protected readonly poziv = pozivCekiranja;
  protected readonly qrSadrzaj = computed(() => (this.cekiranje() ? this.qrLink() : this.qrLink() || this.joinLink()));
  protected readonly naslovRanga = computed(() => this.stanje().rangPrikaz === 'PREDAVANJE' ? 'Rang predavanja' : 'Rang-lista');
  /** Natpis u uglu ranga: koja prezentacija, ili koje predavanje (Shift+L). */
  protected readonly ugaoRanga = computed(() => {
    const s = this.stanje();
    const p = s.izvodjenje.predavanje;
    if (s.rangPrikaz === 'PREDAVANJE' && p) return `Predavanje ${p.rb}.${p.tema ? ' ' + p.tema : ''} · sve prezentacije`;
    return `Prezentacija: ${s.izvodjenje.prezentacija.naziv}`;
  });
  readonly sat = input<ServerskiSat | null>(null);
  /** Umanjen prikaz u konzoli: crn/beo ekran dobija natpis da se zna šta je na projektoru. */
  readonly umanjeno = input<boolean>(false);
  /** Pušta animacije koraka PLATNO slajda (prozor publike); umanjeni prikaz u konzoli crta samo krajnje stanje. */
  readonly animiraj = input<boolean>(false);
  /**
   * Broj prekida veze (raste kad veza padne). Snimak posle ponovnog povezivanja se ne poredi sa snimkom pre prekida:
   * korak ili slajd napred tokom prekida crta se kao krajnje stanje, bez animacije (spec 5).
   */
  readonly epohaVeze = input<number>(0);
  /** Crtež trenutne strane (konzola: svoj, publika: iz kanala ili sa servera); `null` = bez sloja. */
  readonly crtez = input<PrikazCrteza | null>(null);
  /** Traka alata na projektoru (konzola crta i nastavnik je uključio „oko”). */
  readonly alatiCrtanja = input<StanjeAlata | null>(null);

  /** Crtež slajda: samo strana baš ovog slajda, i ne na crnom ekranu. */
  protected readonly crtezSlajda = computed(() => {
    const c = this.crtez();
    const s = this.stanje();
    return c && c.kljuc.pozadina === 'SLAJD' && s.ekran === 'NORMALAN' && s.prikaz === 'SLAJD' && c.kljuc.slajdId === s.trenutniSlajd?.id
      ? c : null;
  });
  /** Crtež bele strane na belom ekranu: strana (`bela_slajd_id`, BELA) iz snimka. */
  protected readonly crtezBele = computed(() => {
    const c = this.crtez();
    const s = this.stanje();
    return c && s.ekran === 'BEO' && c.kljuc.pozadina === 'BELA' && s.crtez?.pozadina === 'BELA' && s.crtez.slajdId === c.kljuc.slajdId
      ? c : null;
  });
  /** Poslednji crteži slajdova (id slajda -> elementi), za odlazni slajd prelaza. */
  private readonly zapamceniCrtezi = new Map<number, readonly ElementCrteza[]>();

  private readonly potezi = inject(PoteziCrteza);
  /** Trenutni slajd sa potezima crteža iz keša; `prelaz`/`animacijaPrelaza` i dalje čitaju snimak (treba im id i tip). */
  protected readonly trenutni = computed(() => this.potezi.saPotezima(this.stanje().trenutniSlajd));

  private readonly izvor = computed(() => ({ stanje: this.stanje(), epoha: this.epohaVeze() }));
  /** Ključ (verzija) prelaza čiji je ulazni omotač javio kraj. */
  private readonly zavrsen = signal<number | null>(null);
  /**
   * Poslednji snimak (kao `StanjePrelaza`), epoha veze u kojoj je stigao, grupa za animaciju prelaza sa prethodnog
   * snimka na njega (ključ je `verzija`), ulazi slajda iz tog snimka (`slika`, za odlazni slajd sledećeg prelaza) i prelaz
   * slajda koji je počeo (`prelazSlajda`). Promena same epohe (veza pala, snimak isti) ne menja zapamćeni snimak ni
   * njegovu epohu, pa se prvi snimak posle ponovnog povezivanja ne poredi sa onim pre prekida; prelaz koji traje se tada
   * prekida. `zavrsen` se čita `untracked`: kraj prelaza ne sme ponovo da izračuna ovo (grana "isti snimak" bi obrisala
   * grupu 0 baš kad treba da krene).
   */
  private readonly prelaz = linkedSignal<
    { stanje: NastavnickoStanje; epoha: number },
    { stanje: StanjePrelaza; epoha: number; grupa: number | null; slika: UlaziSlajda | null; prelazSlajda: PrelazSlajda | null }
  >({
    source: this.izvor,
    computation: ({ stanje: s, epoha }, prethodni) => {
      if (prethodni && prethodni.source.stanje === s) {
        return { ...prethodni.value, grupa: null, prelazSlajda: null };
      }
      const sada: StanjePrelaza = {
        verzija: s.verzija, prikaz: s.prikaz, indeks: s.indeks, slajdId: s.trenutniSlajd?.id ?? null,
        tip: s.trenutniSlajd?.tip ?? null, korak: s.korak,
      };
      const pre = prethodni && prethodni.value.epoha === epoha ? prethodni.value.stanje : null;
      const slika = s.prikaz === 'SLAJD' ? ulaziSlajda(s, untracked(this.sat), untracked(this.host)) : null;
      const t = prethodni?.value.prelazSlajda;
      const tece = !!t && untracked(this.zavrsen) !== t.kljuc;
      // Nepovezan snimak usred prelaza (prijava učesnika, nov odgovor): isti prikaz, slajd i korak -> prelaz i grupa ostaju.
      if (tece && pre && sada.prikaz === pre.prikaz && sada.slajdId === pre.slajdId && sada.korak === pre.korak) {
        return { stanje: sada, epoha, grupa: prethodni!.value.grupa, slika, prelazSlajda: t };
      }
      // Prelaz se pravi samo kad će se zaista pustiti (inače bi "traje" važilo zauvek), i nikad usred drugog prelaza.
      const p = s.trenutniSlajd?.prelaz;
      const prelazSlajda = p && !tece && untracked(this.animiraj) && !smanjenoKretanje() && napredNaSlajd(pre, sada)
        ? { kljuc: s.verzija, prelaz: p, odlazni: pre?.prikaz === 'SLAJD' ? prethodni!.value.slika : null }
        : null;
      return { stanje: sada, epoha, grupa: animacijaPrelaza(pre, sada), slika, prelazSlajda };
    },
  });
  /** Prelaz koji upravo traje: samo prozor publike, dok ulazni omotač ne javi kraj. */
  private readonly prelazUToku = computed(() => {
    const t = this.prelaz().prelazSlajda;
    return t && this.animiraj() && this.zavrsen() !== t.kljuc ? t : null;
  });
  protected readonly ulazniPokret = computed<PokretPrelaza | null>(() => {
    const t = this.prelazUToku();
    return t ? { kljuc: t.kljuc, kadrovi: kadroviPrelaza(t.prelaz).ulazni, trajanjeMs: t.prelaz.trajanjeMs } : null;
  });
  protected readonly odlazni = computed(() => {
    const t = this.prelazUToku();
    if (!t?.odlazni) return null;
    const k = kadroviPrelaza(t.prelaz).odlazni;
    return {
      ...t.odlazni, slajd: this.potezi.saPotezima(t.odlazni.slajd) ?? t.odlazni.slajd,
      pokret: k ? { kljuc: t.kljuc, kadrovi: k, trajanjeMs: t.prelaz.trajanjeMs } : null,
    };
  });
  /** Grupa 0 kreće posle prelaza (odluka 12): dok traje, ključ animacije je null, a slajd se crta na koraku -1. */
  protected readonly animacija = computed(() => {
    const p = this.prelaz();
    return this.animiraj() && p.grupa !== null && !this.prelazUToku() ? { kljuc: p.stanje.verzija, grupa: p.grupa } : null;
  });
  protected readonly korakPrikaza = computed(() => (this.prelazUToku() && this.prelaz().grupa === 0 ? -1 : this.stanje().korak));
  /**
   * Omotači u sceni: bez prelaza samo ulazni, a dok prelaz traje [odlazni, ulazni]. `track` po id-ju slajda, pa slajd koji
   * je bio na ekranu postaje odlazni u istoj instanci prikaza: njegove formule, slike i potezi ostaju nacrtani i u prvom
   * kadru prelaza (nova instanca bi bar jedan kadar pokazala LaTeX izvor; recenzija F17, Minor 1).
   */
  protected readonly omotaci = computed<Omotac[]>(() => {
    const sl = this.trenutni(), u = this.ulazi();
    const ulazni: Omotac = {
      id: sl?.id ?? null, odlazni: false, pokret: this.ulazniPokret(), animacija: this.animacija(),
      u: sl && u ? { ...u, slajd: sl, korak: this.korakPrikaza(), postepeno: sl.postepeno, kodTraka: this.kodTraka() } : null,
      crtez: null,
    };
    const o = this.odlazni();
    const crtez = o ? this.zapamceniCrtezi.get(o.slajd.id) ?? null : null;
    return o ? [{ id: o.slajd.id, odlazni: true, pokret: o.pokret, animacija: null, u: o, crtez }, ulazni] : [ulazni];
  });
  protected readonly tema = computed(() => vazecaTema(this.stanje().tema));

  protected readonly host = computed(() => hostAplikacije());
  protected readonly kod = computed(() => kodSaRazmakom(this.stanje().izvodjenje.kod));
  protected readonly imena = computed(() => this.stanje().ucesnici.map(u => u.ime));
  /** Ulazi trenutnog slajda; `kodTraka` je poseban, da ne bude nov objekat sa svakim snimkom. */
  protected readonly ulazi = computed(() => ulaziSlajda(this.stanje(), this.sat(), this.host()));
  /**
   * Traka sa linkom za fajlove (ispod slajda ili ekrana za prijavu; scena je tada viša, projektor je sužava, vidi stilove):
   * samo kad server kaže `fajloviNaTabli`. Stari backend to polje ne šalje: tada kao pre, na svakom slajdu sa fajlovima.
   */
  protected readonly trakaFajlova = computed<FajloviSlajda | null>(() => {
    const s = this.stanje();
    if (!s.fajlovi || (s.prikaz !== 'SLAJD' && s.prikaz !== 'PRIJAVA')) return null;
    return (s.fajloviNaTabli ?? s.prikaz === 'SLAJD') ? s.fajlovi : null;
  });
  protected readonly kodTraka = computed<KodTraka | null>(() =>
    this.stanje().izvodjenje.predavanje ? null : { host: this.host(), kod: this.stanje().izvodjenje.kod });

  protected krajPrelaza(kljuc: number): void {
    this.zavrsen.set(kljuc);
  }

  constructor() {
    // `prelaz` je lenj (`linkedSignal`), a šablon ga čita samo u grani SLAJD: bez ovog čitanja snimak prijave ili kraja
    // nikad ne bi postao "prethodni", pa → sa prijave na prvi slajd ne bi pustio grupu 0. Efekat ga čita pri svakom
    // novom snimku ili epohi, bez obzira na prikaz.
    effect(() => {
      this.prelaz();
    });
    // Crtež slajda koji je na ekranu: kad krene prelaz, odlazni slajd ga nosi.
    effect(() => {
      const c = this.crtezSlajda();
      if (!c || c.kljuc.slajdId === null) return;
      this.zapamceniCrtezi.delete(c.kljuc.slajdId);
      this.zapamceniCrtezi.set(c.kljuc.slajdId, c.elementi);
      if (this.zapamceniCrtezi.size > PAMTI_CRTEZA) this.zapamceniCrtezi.delete(this.zapamceniCrtezi.keys().next().value!);
    });
    // Konzola ima i umanjenu scenu i panel "Sledeće": ovde se traže trenutni i sledeći, panel samo čita keš.
    effect(() => {
      const s = this.stanje();
      this.potezi.ucitaj(s.trenutniSlajd);
      this.potezi.ucitaj(s.sledeciSlajd);
    });
  }
}
