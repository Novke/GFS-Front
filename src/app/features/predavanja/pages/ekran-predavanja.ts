import { ChangeDetectionStrategy, Component, computed, DestroyRef, DOCUMENT, effect, inject, input, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';

import { KanalEkrana } from '../../../core/ekran/kanal-ekrana';
import { PrezentacijePredavanjaApi } from '../../../core/api/prezentacije-predavanja.api';
import { JE_ID } from '../../../core/route-matchers';
import { AnketaProjektorComponent } from '../../ankete/ui/anketa-projektor.component';
import { PublikaPage } from '../../uzivo/pages/publika.page';
import { preskociPrecicu, prebaciCeoEkran } from '../../uzivo/pages/precice';
import { kljucPrecice } from '../../uzivo/tastatura';
import { PROZOR_PUBLIKE } from '../../uzivo/ui/monitor';
import { EKRAN_PROVERA_MS, EKRAN_UPIT_ROK_MS, KRAJ_NA_EKRANU_MS, Nagovestaj, posleUpita, rezimEkrana } from '../data-access/ekran.pravila';
import { PredavanjeProjektor } from './predavanje-projektor';
import { TablaPublika } from './tabla-publika';

/**
 * Ekran predavanja (`/predavanja/:id/ekran`, spec ekrana predavanja u deploy repou): jedan prozor na projektoru za ceo čas.
 * Bira šta prikazuje i sam prelazi, bez ponovnog učitavanja (pun ekran ostaje):
 * - prezentacija sa ovog predavanja je u toku: ugrađena publika izvođenja (slajdovi, pitanja, Home/Q sa QR-om čekiranja);
 * - inače, dok je tabla predavanja otvorena u ovom pregledaču (kanal Ekrana): publika table, a brza anketa preko nje;
 * - inače: naslov predavanja, broj prisutnih i QR za čekiranje (projektor predavanja), anketa umesto QR-a.
 *
 * Aktivno izvođenje: `GET izvodjenja?predavanjeId` na {@link EKRAN_PROVERA_MS} dok prozor nije skriven (i odmah po
 * povratku), plus kanal (konzola istog pregledača javlja izvođenje čim ga učita, pa je prelaz odmah). Kad ugrađena publika
 * vidi `ZAVRSENO`, Ekran se vraća na predavanje (odmah, a kad je na platnu ostao kraj, postolje ili „Hvala!”, posle
 * {@link KRAJ_NA_EKRANU_MS}; novo izvođenje ga i tada odmah smenjuje) i to izvođenje više ne prihvata ni iz starog
 * odgovora upita. Prozor nosi ime
 * prozora publike, pa ga „Otvori publiku” iz konzole i table samo fokusira. `F` je pun ekran (u prezentaciji i na tabli to
 * rade one same).
 */
@Component({
  selector: 'app-ekran-predavanja',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnketaProjektorComponent, PredavanjeProjektor, PublikaPage, TablaPublika],
  host: { '(document:keydown)': 'tastatura($event)', '[attr.data-rezim]': 'rezim().tip' },
  styles: `
    :host { display: block; }
    .ekran-predavanje { box-sizing: border-box; min-height: 100dvh; padding: 24px; display: flex; flex-direction: column; }
    .ekran-predavanje app-predavanje-projektor { flex: 1; }
  `,
  template: `
    @switch (rezim().tip) {
      @case ('izvodjenje') {
        <app-publika [izvodjenjeId]="izvodjenje()" (zavrseno)="zavrseno($event)" />
      }
      @case ('tabla') {
        <app-tabla-publika [predavanjeId]="pId()" />
        <app-anketa-projektor class="rezim-dan" [predavanjeId]="pId()" />
      }
      @default {
        <div class="ekran-predavanje"><app-predavanje-projektor [id]="id()" [ugradjen]="true" /></div>
      }
    }
  `,
})
export class EkranPredavanja {
  private readonly api = inject(PrezentacijePredavanjaApi);
  private readonly dokument = inject(DOCUMENT);

  readonly id = input.required<string>();
  protected readonly pId = computed(() => (JE_ID.test(this.id()) ? Number(this.id()) : null));

  /** Izvođenje na Ekranu (`null` = nijedno). */
  protected readonly izvodjenje = signal<number | null>(null);
  protected readonly tablaPrikazana = signal(false);
  protected readonly rezim = computed(() => rezimEkrana(this.izvodjenje(), this.tablaPrikazana()));

  /** Izvođenja koja je ugrađena publika videla završena: stari odgovor upita ih ne vraća. */
  private readonly zavrsena = new Set<number>();
  private nagovestaj: Nagovestaj | null = null;
  private kanal: KanalEkrana | null = null;
  private upit: Subscription | null = null;
  /** Kada je krenuo upit u toku: upit koji visi duže od {@link EKRAN_UPIT_ROK_MS} se odbacuje, pa provera ide dalje. */
  private upitOd = 0;
  private interval: ReturnType<typeof setInterval> | null = null;
  /** Završeno izvođenje čiji kraj još stoji na platnu (upit ga ne sklanja do isteka). */
  private krajNaPlatnu: { id: number; tajmer: ReturnType<typeof setTimeout> } | null = null;

  constructor() {
    if (typeof window !== 'undefined') window.name = PROZOR_PUBLIKE;
    effect(() => {
      const id = this.pId();
      untracked(() => this.pokreni(id));
    });
    const povratak = () => {
      if (!this.dokument.hidden) this.proveri();
    };
    this.dokument.addEventListener('visibilitychange', povratak);
    inject(DestroyRef).onDestroy(() => {
      this.dokument.removeEventListener('visibilitychange', povratak);
      this.zaustavi();
    });
  }

  private pokreni(id: number | null): void {
    this.zaustavi();
    this.izvodjenje.set(null);
    this.tablaPrikazana.set(false);
    this.zavrsena.clear();
    this.nagovestaj = null;
    if (id === null) return;
    this.kanal = new KanalEkrana(id);
    const kanal = this.kanal;
    kanal.naPoruku(p => {
      if (p.tip === 'izvodjenje') this.nagovesti(p.id, !p.odgovor);
      else if (p.tip === 'tabla') this.tablaPrikazana.set(p.prikazana);
      else if (p.tip === 'ima-ekrana') kanal.posalji({ tip: 'ekran' });
    });
    this.kanal.posalji({ tip: 'pitaj' });
    this.interval = setInterval(() => this.proveri(), EKRAN_PROVERA_MS);
    this.proveri();
  }

  private zaustavi(): void {
    this.pustiKraj();
    if (this.interval !== null) clearInterval(this.interval);
    this.interval = null;
    this.upit?.unsubscribe();
    this.upit = null;
    this.kanal?.zatvori();
    this.kanal = null;
  }

  /**
   * Upit aktivnih izvođenja; jedan po jedan, i samo dok se prozor vidi. Greška ostavlja ono što je na Ekranu; upit koji
   * visi duže od {@link EKRAN_UPIT_ROK_MS} (mreža zaspala usred zahteva) se odbacuje na sledećoj proveri.
   */
  private proveri(): void {
    const id = this.pId();
    if (id === null || this.dokument.hidden) return;
    if (this.upit) {
      if (Date.now() - this.upitOd < EKRAN_UPIT_ROK_MS) return;
      this.upit.unsubscribe();
      this.upit = null;
    }
    this.upitOd = Date.now();
    this.upit = this.api.izvodjenja(id).subscribe({
      next: lista => {
        this.upit = null;
        const novo = posleUpita(lista, this.nagovestaj, Date.now(), this.zavrsena);
        if (novo === null && this.krajNaPlatnu?.id === this.izvodjenje()) return;   // kraj još stoji
        this.pustiKraj();
        this.izvodjenje.set(novo);
      },
      error: () => {
        this.upit = null;
      },
    });
  }

  /**
   * Konzola ovog pregledača javlja aktivno izvođenje predavanja. Izbor (konzola učitana ili prozor dobio fokus) ide na Ekran
   * odmah i ostaje dok je aktivno; odgovor na `pitaj` samo kad na Ekranu nema izvođenja ili je ovo novije.
   */
  private nagovesti(id: number, izbor: boolean): void {
    if (this.zavrsena.has(id)) return;
    const n = this.nagovestaj;
    if (izbor) this.nagovestaj = { id, vreme: Date.now(), izbor: true };
    else if (n?.id === id) this.nagovestaj = { ...n, vreme: Date.now() };
    else if (!n?.izbor) this.nagovestaj = { id, vreme: Date.now(), izbor: false };   // odgovor ne gazi izbor nastavnika
    const sada = this.izvodjenje();
    const izabrano = this.nagovestaj?.izbor ? this.nagovestaj.id : null;
    const odgovorMenja = (izabrano === null || izabrano === id) && (sada === null || sada < id);
    if (sada !== id && (izbor || odgovorMenja)) {
      this.pustiKraj();
      this.izvodjenje.set(id);
    }
  }

  protected zavrseno(e: { id: number; krajNaPlatnu: boolean }): void {
    this.zavrsena.add(e.id);
    if (this.izvodjenje() !== e.id) return;
    if (e.krajNaPlatnu) {
      this.pustiKraj();
      this.krajNaPlatnu = { id: e.id, tajmer: setTimeout(() => this.naPredavanje(e.id), KRAJ_NA_EKRANU_MS) };
    } else {
      this.naPredavanje(e.id);
    }
  }

  /** Posle kraja izvođenja `id`: nazad na tablu ili predavanje, uz novi upit (možda je već pokrenuto sledeće). */
  private naPredavanje(id: number): void {
    this.pustiKraj();
    if (this.izvodjenje() !== id) return;
    this.izvodjenje.set(null);
    this.upit?.unsubscribe();
    this.upit = null;
    this.proveri();
  }

  private pustiKraj(): void {
    if (this.krajNaPlatnu) clearTimeout(this.krajNaPlatnu.tajmer);
    this.krajNaPlatnu = null;
  }

  protected tastatura(e: KeyboardEvent): void {
    if (this.rezim().tip !== 'predavanje') return;
    if (preskociPrecicu(e, false) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (kljucPrecice(e).toLowerCase() === 'f') {
      e.preventDefault();
      prebaciCeoEkran();
    }
  }
}
