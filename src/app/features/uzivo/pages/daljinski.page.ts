import {
  ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, computed, effect, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { distinctUntilChanged, filter, map } from 'rxjs';

import { napraviBudanEkran } from '../data-access/budan-ekran';
import { prihvatiDodir, vibriraj } from '../data-access/dodir';
import { odgovorili, oznakaDalje, oznakaOtvoriZatvori, oznakaPolozajaKratko } from '../data-access/izvodjenje-pravila';
import { IzvodjenjeStore } from '../data-access/izvodjenje.store';
import { pratiPovratak } from '../data-access/povratak';
import { TipKomande } from '../data-access/uzivo.models';
import { FajloviKarticaComponent } from '../ui/fajlovi-izvodjenja.component';
import { BeleskePanelComponent } from './beleske-panel.component';
import { VremeIzvodjenjaComponent } from './vreme-izvodjenja.component';
import { otvoriAnketu, registrujIkoneAnkete } from '../../ankete/ui/otvori-anketu';
import { istiKontekst, kontekstAnketeIzvodjenja } from './anketa-kontekst';

/** Dok STOMP nije povezan, stanje se osvežava GET-om (komande sa laptopa se vide i bez WebSocket-a na telefonu). */
export const OSVEZI_BEZ_VEZE_MS = 5_000;
/** Koliko dugo se razlog neuspele komande vidi u traci na vrhu (snackbar na dnu delimično pokriva dugmad). */
export const PRIKAZ_GRESKE_MS = 6_000;

const PRAZNO_PRIJAVA = 'Prijava studenata. „Napred“ prikazuje prvi slajd.';
const PRAZNO_KRAJ = 'Kraj prezentacije. Izvođenje se završava u konzoli („Završi“).';
const PRAZNO_SLAJD = 'Nema beležaka za ovaj slajd.';

/**
 * Daljinski na telefonu nastavnika (`izvodjenja/:id/daljinski`, iza basic-auth-a, prati dan/noć): gore štoperica, sat,
 * položaj i veza, u sredini beleške (skroluju same), dole velika dugmad Nazad/Napred (svako pola širine, bar 25% visine),
 * a na pitanju još red Otvori/Zatvori, Rezultati, Tačan (na Zadatak slajdu i Rešenje). Ekran se drži budnim (Wake Lock), dodir vibrira, odskok prsta u
 * 300 ms se ignoriše (monotoni sat). Posle buđenja: `posleVracanja`; dok veza nije tu, `GET stanje` na 5 s. Greška
 * komande se vidi u traci (6 s); završeno izvođenje: poruka, bez dugmadi i bez navigacije. `ZAVRSI` namerno nije ovde.
 */
@Component({
  selector: 'app-daljinski',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [IzvodjenjeStore],
  imports: [BeleskePanelComponent, FajloviKarticaComponent, VremeIzvodjenjaComponent],
  host: { class: 'uz-dalj', lang: 'sr-Latn' },
  // red sa linkom za fajlove: kartica levo, prekidač trake na tabli (K) desno; u komponenti, ne u globalnom CSS-u (početni budžet)
  styles: `
    .uz-dalj-fajlovi { display: flex; align-items: center; gap: 8px; padding-right: 12px; }
    .uz-dalj-fajlovi app-fajlovi-kartica { flex: 1 1 auto; min-width: 0; }
    .uz-dalj-fajlovi-dugme { flex: none; min-height: 44px; padding: 0 14px; border: 1px solid var(--line); border-radius: 10px;
      background: var(--surface); color: var(--ink); font: 600 15px/1.2 var(--font); touch-action: manipulation; user-select: none; }
    .uz-dalj-anketa { min-height: 40px; padding: 0 14px; border: 1px solid var(--primary); border-radius: 10px; background: var(--primary);
      color: var(--primary-ink); font: 600 15px/1.2 var(--font); touch-action: manipulation; }
    .uz-dalj-fajlovi-dugme[aria-pressed='true'] { background: var(--primary-soft); border-color: var(--primary); color: var(--primary-soft-ink); }
  `,
  template: `
    @if (store.stanje(); as s) {
      @if (zavrseno()) {
        <div class="uz-dalj-kraj" role="status"><p>Izvođenje je završeno.</p></div>
      } @else {
        <header class="uz-dalj-traka">
          <app-vreme-izvodjenja [izvodjenjeId]="s.izvodjenje.id" [pocetakMs]="s.pocetakMs" [sat]="store.sat()" [kompaktno]="true" />
          <span class="uz-dalj-polozaj">{{ polozaj() }}</span>
          @if ((s.brojCekiranih ?? null) !== null) { <span class="uz-dalj-cekirano">čekirano {{ s.brojCekiranih }}</span> }
          <span class="uz-dalj-veza" [class.uz-dalj-veza--ok]="store.veza() === 'povezan'" role="status">{{ vezaTekst() }}</span>
          <button type="button" class="uz-dalj-anketa" (click)="anketa()" data-anketa-otvori>Anketa</button>
        </header>
        <div class="uz-dalj-upozorenja">
          @if (prikazGreske(); as g) {
            <p class="uz-dalj-greska" role="alert">{{ g }}</p>
          }
          @switch (budan.stanje()) {
            @case ('nepodrzano') {
              <p class="uz-dalj-budnost" role="status">Ovaj pregledač ne može da drži ekran upaljenim. Produži vreme gašenja ekrana u podešavanjima telefona.</p>
            }
            @case ('odbijeno') {
              <p class="uz-dalj-budnost" role="status">
                Ekran može da se ugasi: pregledač nije dozvolio da ostane upaljen.
                <button type="button" class="uz-dalj-ponovo" (click)="budan.ukljuci()">Pokušaj ponovo</button>
              </p>
            }
          }
        </div>
        @if (s.fajlovi; as fajlovi) {
          <div class="uz-dalj-fajlovi">
            <app-fajlovi-kartica [fajlovi]="fajlovi" [kompaktno]="true" />
            <button type="button" class="uz-dalj-fajlovi-dugme" [disabled]="!ima('FAJLOVI')" [attr.aria-pressed]="s.fajloviNaTabli ?? true"
                    (click)="dodir('FAJLOVI')">{{ (s.fajloviNaTabli ?? true) ? 'Skloni link' : 'Link na tablu' }}</button>
          </div>
        }
        <app-beleske-panel class="uz-dalj-beleske" [tekst]="s.trenutniSlajd?.beleske ?? null"
                           [kljucSlajda]="s.trenutniSlajd?.id ?? s.prikaz" [prazno]="prazno()" />
        @if (runda(); as vrsta) {
          <div class="uz-dalj-pitanje" role="group" [attr.aria-label]="vrsta">
            <button type="button" [disabled]="!ima('OTVORI_ZATVORI')" (click)="dodir('OTVORI_ZATVORI')">{{ otvoriZatvori() }}</button>
            <button type="button" [disabled]="!ima('REZULTATI')" [attr.aria-pressed]="s.rezultatiPrikazani" (click)="dodir('REZULTATI')">Rezultati</button>
            <button type="button" [disabled]="!ima('TACAN')" [attr.aria-pressed]="s.tacanPrikazan" (click)="dodir('TACAN')">Tačan</button>
            @if (ima('PRESKOCI')) {
              <!-- sledeći slajd bez otvaranja: preskočeno pitanje ili zadatak ne ulazi u rang i „Tačno x od y” -->
              <button type="button" data-preskoci (click)="dodir('PRESKOCI')">Preskoči</button>
            }
            @if (vrsta === 'Zadatak') {
              <button type="button" [disabled]="!ima('RESENJE')" [attr.aria-pressed]="s.zadatak?.resenjePrikazano ?? false"
                      (click)="dodir('RESENJE')">Rešenje</button>
            }
            @if (s.runda) {
              @let o = odgovoriliSu();
              <p class="uz-dalj-odgovorili">Odgovorili <strong>{{ o?.broj }}/{{ o?.od }}</strong></p>
            }
          </div>
        }
        <nav class="uz-dalj-dugmad" aria-label="Nazad i napred">
          <button type="button" class="uz-dalj-nazad" [disabled]="!ima('PRETHODNI')" (click)="dodir('PRETHODNI')">
            <span class="uz-dalj-glavno"><span aria-hidden="true">◀</span> Nazad</span>
          </button>
          <button type="button" class="uz-dalj-napred" [disabled]="!ima('SLEDECI')" [attr.aria-label]="'Napred: ' + dalje()"
                  (click)="dodir('SLEDECI')">
            <span class="uz-dalj-glavno">Napred <span aria-hidden="true">▶</span></span>
            <span class="uz-dalj-oznaka">{{ dalje() }}</span>
          </button>
        </nav>
      }
    } @else if (store.greska(); as g) {
      <div class="uz-dalj-kraj" role="alert"><p>{{ g }}</p></div>
    } @else {
      <div class="uz-dalj-kraj" role="status"><p>Učitavanje…</p></div>
    }
  `,
})
export class DaljinskiPage {
  protected readonly store = inject(IzvodjenjeStore);
  protected readonly budan = napraviBudanEkran();
  private readonly dialog = inject(MatDialog);
  private readonly kontekstAnkete = computed(() => kontekstAnketeIzvodjenja(this.store.stanje()), { equal: istiKontekst });
  private readonly doc = inject(DOCUMENT);
  private readonly poslednjiDodir = new Map<TipKomande, number>();

  protected readonly prikazGreske = signal<string | null>(null);
  private readonly status = computed(() => this.store.stanje()?.izvodjenje.status ?? null);
  protected readonly zavrseno = computed(() => this.status() === 'ZAVRSENO');
  /**
   * Stanje je učitano, a STOMP nije povezan. Bez učitanog stanja (404/410 pri otvaranju) se ne osvežava: store tada ni
   * ne otvara STOMP, pa bi GET na 5 s trajao zauvek.
   */
  private readonly bezVeze = computed(() =>
    this.store.veza() !== 'povezan' && !this.zavrseno() && this.store.stanje() !== null);

  protected readonly polozaj = computed(() => {
    const s = this.store.stanje();
    return s ? oznakaPolozajaKratko(s) : '';
  });
  protected readonly dalje = computed(() => {
    const s = this.store.stanje();
    return s ? oznakaDalje(s) : '';
  });
  protected readonly otvoriZatvori = computed(() => {
    const s = this.store.stanje();
    return s ? oznakaOtvoriZatvori(s) : '';
  });
  protected readonly odgovoriliSu = computed(() => {
    const s = this.store.stanje();
    return s ? odgovorili(s) : null;
  });
  /** Slajd sa rundama: red komandi "Pitanje" ili "Zadatak" (zadatak ima još Rešenje), inače `null`. */
  protected readonly runda = computed<'Pitanje' | 'Zadatak' | null>(() => {
    const s = this.store.stanje();
    if (s?.prikaz !== 'SLAJD') return null;
    const tip = s.trenutniSlajd?.tip;
    return tip === 'PITANJE' ? 'Pitanje' : tip === 'ZADATAK' ? 'Zadatak' : null;
  });
  protected readonly prazno = computed(() => {
    const p = this.store.stanje()?.prikaz;
    return p === 'PRIJAVA' ? PRAZNO_PRIJAVA : p === 'KRAJ' ? PRAZNO_KRAJ : PRAZNO_SLAJD;
  });
  protected readonly vezaTekst = computed(() => ({
    povezan: 'Povezano', povezivanje: 'Povezivanje…', prekinut: 'Veza prekinuta, povezujem…',
  })[this.store.veza()]);

  /** Brza anketa: panel preko celog ekrana; zatvaranje vraća daljinski. */
  protected anketa(): void {
    void otvoriAnketu(this.dialog, this.kontekstAnkete);
  }

  constructor() {
    registrujIkoneAnkete(); // ikone dugmeta "Anketa" i panela (van početnog paketa)
    inject(ActivatedRoute).paramMap.pipe(
      map(p => Number(p.get('id'))), filter(id => id > 0), distinctUntilChanged(), takeUntilDestroyed(),
    ).subscribe(id => this.store.init(id));
    // Telefon koji je spavao: stanje odmah, a posle dužeg skrivanja i nova STOMP veza.
    inject(DestroyRef).onDestroy(pratiPovratak(this.doc, window, ms => this.store.posleVracanja(ms)));

    // Budan ekran samo dok izvođenje traje (status, ne svaki snimak: odbijen zahtev se ne ponavlja na svaku komandu).
    effect(() => {
      const st = this.status();
      untracked(() => {
        if (st === 'AKTIVNO') this.budan.ukljuci();
        else if (st === 'ZAVRSENO') this.budan.iskljuci();
      });
    });

    // Završeno izvođenje ne menja se više: STOMP veza se zatvara, završni ekran koristi poslednje stanje.
    effect(() => {
      if (this.zavrseno()) untracked(() => this.store.zatvori());
    });

    // Razlog neuspele komande u traci 6 s. Store ne menja `greska` kad ista komanda ponovo ne uspe, pa se prikaz
    // obnavlja i kad se red komandi isprazni (`salje` -> false) uz grešku; uspešna komanda grešku briše odmah.
    // Zato se greška vidi tek kad red stane: komanda koja još čeka iza neuspele odlaže prikaz (njen ishod ga i odredi).
    effect(onCleanup => {
      const g = this.store.greska();
      const salje = this.store.salje();
      if (!g) {
        this.prikazGreske.set(null);
        return;
      }
      if (salje) return;
      this.prikazGreske.set(g);
      const t = setTimeout(() => this.prikazGreske.set(null), PRIKAZ_GRESKE_MS);
      onCleanup(() => clearTimeout(t));
    });

    // Bez STOMP veze (npr. pregledač ne šalje basic-auth na WebSocket): GET stanje na 5 s, samo dok je stranica vidljiva.
    effect(onCleanup => {
      if (!this.bezVeze()) return;
      const t = setInterval(() => {
        if (this.doc.visibilityState === 'visible') this.store.osvezi();
      }, OSVEZI_BEZ_VEZE_MS);
      onCleanup(() => clearInterval(t));
    });
  }

  protected ima(tip: TipKomande): boolean {
    return this.store.dozvoljene().has(tip);
  }

  /** Drugi dodir istog dugmeta pre 300 ms je odskok prsta; meri se monotonim satom (ne pomera ga promena sata telefona). */
  protected dodir(tip: TipKomande): void {
    if (!this.ima(tip)) return;
    const sada = performance.now();
    if (!prihvatiDodir(this.poslednjiDodir.get(tip), sada)) return;
    this.poslednjiDodir.set(tip, sada);
    vibriraj();
    this.store.komanda(tip);
  }
}
