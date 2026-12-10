import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { EMPTY, Observable, finalize, of, switchMap, tap } from 'rxjs';

import { NotificationStore } from '../../../core/state/notification.store';
import { EmptyState, SkeletonRows } from '../../../shared/ui/list-states';
import { PageHeader } from '../../../shared/ui/page-header';
import { OnlineTestoviApi } from '../data-access/online-testovi.api';
import { KonzolaTesta, OnlineTest, PostavljenoMesto } from '../data-access/online.models';
import { PrimerakDialog } from '../ui/primerak-dialog';
import { RadnjeTesta } from '../ui/radnje-testa';
import { UcioniceStanje } from '../ui/ucionica/ucionice-stanje';
import { MrezaUzivo, RadnjaUzivo } from '../ui/ucionica-uzivo/mreza-uzivo';
import { potvrdiNaSvim } from '../ui/ucionica-uzivo/potvrda-svuda';
import { TrakaTesta } from '../ui/ucionica-uzivo/traka-testa';
import {
  RedTesta, StudentUcionice, TestUcionice, ciljeviPotvrde, ciljniRed, danasIso, porukaPotvrde, vodeciRed,
} from '../ui/ucionica-uzivo/ucionica-uzivo.model';
import { UcionicaUzivoStanje } from '../ui/ucionica-uzivo/ucionica-uzivo.stanje';

/**
 * **Učionica uživo** (`/testovi/ucionica`): više online testova istog termina na jednom ekranu (npr. „1. kolokvijum – zadaci“ i
 * „1. kolokvijum – teorija“, svaki sa svojim satom od ulaska studenta). Gore traka po ponuđenom testu (prati, stanje, brojači, tok:
 * Otvori ulaz, Pokreni, Produži svima, Završi smenu), ispod mreža učionice sa karticom po studentu spojenom preko praćenih testova.
 * Radnje idu istim dijalozima i pozivima kao konzola testa (`RadnjeTesta`); „Potvrdi indeks“ sa kartice potvrđuje na svim
 * praćenim testovima na kojima student čeka potvrdu. Mesta su na serveru (izabrana učionica iz `UcioniceStanje`): smeštanje ide na
 * ciljni primerak studenta (`ciljniRed`), uklanjanje na vodeći (`vodeciRed`), a posle svake promene mesta odmah se osvežavaju konzole
 * svih praćenih testova. Konzole se čitaju kao u konzoli testa (3 s, dok je strana vidljiva).
 */
@Component({
  selector: 'app-ucionica-uzivo',
  imports: [EmptyState, MatButton, MrezaUzivo, PageHeader, RouterLink, SkeletonRows, TrakaTesta],
  providers: [UcionicaUzivoStanje, UcioniceStanje],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header naslov="Učionica uživo" podnaslov="Online testovi koji su u toku, na jednom ekranu: kartica po studentu, red po testu">
      <a akcije matButton="outlined" routerLink="/testovi">Svi testovi</a>
    </app-page-header>

    @if (stanje.greskaSpiska(); as g) { <p class="greska" role="alert" data-greska-spiska>{{ g }}</p> }

    @if (!stanje.spisakUcitan()) {
      @if (!stanje.greskaSpiska()) { <app-skeleton-rows [redovi]="3" /> }
    } @else if (stanje.kandidati().length === 0) {
      <app-empty-state naslov="Nema online testova u toku" ikona="computer"
        tekst="Ovde su online testovi sa otvorenim ulazom ili u toku, i današnji u pripremi. Napravi online test ili otvori ulaz na testu.">
        <a matButton="outlined" routerLink="/testovi">Svi testovi</a>
      </app-empty-state>
    } @else {
      <section class="testovi" aria-label="Testovi" data-testovi>
        @for (t of vidljivi(); track t.testId) {
          <app-traka-testa [test]="t" [kratak]="stanje.nazivi().get(t.testId) ?? t.naziv" [prati]="prati(t)" [danas]="danas"
                           [konzola]="stanje.konzole().get(t.testId) ?? null" [radi]="radi() === t.testId"
                           (pracenje)="stanje.postaviPracenje(t.testId, $event)" (otvoriUlaz)="otvoriUlaz(t, $event)"
                           (pokreni)="pokreni(t)" (produziSvima)="produziSvima(t)" (zavrsi)="zavrsi(t)" />
        }
      </section>
      @if (skriveniZavrseni() > 0 || prikaziZavrsene()) {
        <button type="button" matButton class="zavrseni" (click)="prikaziZavrsene.set(!prikaziZavrsene())" data-prikazi-zavrsene
                [attr.aria-expanded]="prikaziZavrsene()">
          {{ prikaziZavrsene() ? 'Sakrij završene' : 'Prikaži završene (' + skriveniZavrseni() + ')' }}
        </button>
      }
      @if (stanje.praceni().length === 0) {
        <p class="tiho" data-nista-ne-prati>Nijedan test se ne prati: uključi „Prati“ na testu koji hoćeš u mreži.</p>
      }
    }

    <app-mreza-uzivo [studenti]="stanje.studenti()" [zbirovi]="stanje.zbirovi()" [oznake]="stanje.nazivi()" [slova]="stanje.slova()"
                     [sada]="sada" [spremno]="stanje.spremno()" [osnova]="stanje.osnova()" [postavi]="postavi" (radnja)="radnja($event)" />
  `,
  styles: `
    :host { display: block; }
    .testovi { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
    .tiho { color: var(--ink-2); }
    .zavrseni { margin: -6px 0 10px; }
    .greska { padding: 8px 12px; border: 1px solid var(--danger); border-radius: var(--radius-sm); background: var(--danger-soft);
      color: var(--danger-ink); }
  `,
})
export class UcionicaUzivoStrana {
  protected readonly stanje = inject(UcionicaUzivoStanje);
  private readonly api = inject(OnlineTestoviApi);
  private readonly radnje = inject(RadnjeTesta);
  private readonly obavestenja = inject(NotificationStore);
  private readonly dialog = inject(MatDialog);
  private readonly ucionice = inject(UcioniceStanje);
  /** studenti čija promena mesta upravo traje (drugi klik dok PUT/DELETE leti se ne šalje) */
  private readonly menjaMesto = new Set<number>();

  protected readonly danas = danasIso();
  /** Završeni testovi se ne nude dok ih nastavnik ne otvori ovim dugmetom (praćen završen test ostaje: njegovi studenti su u mreži). */
  protected readonly prikaziZavrsene = signal(false);
  protected readonly vidljivi = computed(() => {
    const praceni = new Set(this.stanje.praceni().map(t => t.testId));
    const svi = this.prikaziZavrsene();
    return this.stanje.kandidati().filter(t => svi || t.stanje !== 'ZAVRSEN' || praceni.has(t.testId));
  });
  protected readonly skriveniZavrseni = computed(() => this.stanje.kandidati().length - this.vidljivi().length);
  /** test čija radnja toka je u toku (dugmad trake su tada isključena) */
  protected readonly radi = signal<number | null>(null);

  /** sat servera testa za kartice (epoch ms) */
  protected readonly sada = (testId: number): number => this.stanje.serverSada(testId);

  /** „ko je ovde?“ u mreži: dijalog sam javlja ishod, strana samo šalje poziv i prima konzolu */
  protected readonly postavi = (st: StudentUcionice, red: number, kolona: number, potvrdi: boolean): Observable<PostavljenoMesto> =>
    this.postaviMesto(st, red, kolona, potvrdi);

  protected prati(t: TestUcionice): boolean {
    return this.stanje.praceni().some(x => x.testId === t.testId);
  }

  private tok(t: TestUcionice, o: Observable<OnlineTest>): void {
    this.radi.set(t.testId);
    o.subscribe({
      next: n => {
        this.radi.set(null);
        this.stanje.primiTest(n);
      },
      error: () => this.radi.set(null),
    });
  }

  /** „Otvori ulaz“ odavde (bez potvrde, kao u zaglavlju testa); test se odmah prati. */
  protected otvoriUlaz(t: TestUcionice, saKodom: boolean): void {
    this.stanje.postaviPracenje(t.testId, true);
    this.tok(t, this.api.otvoriUlaz(t.testId, saKodom));
  }

  protected pokreni(t: TestUcionice): void {
    const trajanje = this.stanje.konzole().get(t.testId)?.trajanjeMin;
    this.radnje.potvrdaPokretanja(trajanje).subscribe(() => this.tok(t, this.api.pokreni(t.testId)));
  }

  protected zavrsi(t: TestUcionice): void {
    this.radnje.potvrdaZavrsetka().subscribe(() => this.tok(t, this.api.zavrsi(t.testId)));
  }

  protected produziSvima(t: TestUcionice): void {
    this.konzola(this.radnje.produzi(t.testId, null));
  }

  private konzola(o: Observable<KonzolaTesta>): void {
    o.subscribe(k => this.stanje.primi(k));
  }

  /** Radnje sa kartice i mreže: po testu istim metodama kao konzola; „Potvrdi indeks“ na svim testovima; mesta na serveru. */
  protected radnja(r: RadnjaUzivo): void {
    switch (r.vrsta) {
      case 'potvrdi-sve': this.potvrdiSve(r.student); break;
      case 'smesti': this.smesti(r.student, r.red, r.kolona, r.potvrdi); break;
      case 'ukloni-mesto': this.ukloniMesto(r.student); break;
      case 'pogledaj': this.pogledaj(r.red); break;
      case 'povuci': this.konzola(this.radnje.povuci(r.red.testId, r.red.s)); break;
      case 'produzi': this.konzola(this.radnje.produzi(r.red.testId, r.red.s)); break;
      case 'vrati': this.konzola(this.radnje.vrati(r.red.testId, r.red.s)); break;
      case 'ponisti': this.konzola(this.radnje.ponisti(r.red.testId, r.red.s)); break;
      case 'prepisivao': this.konzola(this.radnje.prepisivao(r.red.testId, r.red.s, r.vrednost)); break;
    }
  }

  /**
   * `PUT …/mesto` na ciljni primerak studenta (spec 8.3) u izabranoj učionici; odgovor zamenjuje konzolu tog testa, a posle promene se
   * osvežavaju konzole svih praćenih testova (`promenaMesta`). Bez ciljnog primerka ili učionice: ništa.
   */
  private postaviMesto(st: StudentUcionice, red: number, kolona: number, potvrdi: boolean): Observable<PostavljenoMesto> {
    const r = ciljniRed(st);
    const u = this.ucionice.izabrana();
    if (!r || !u) return EMPTY;
    return this.stanje.promenaMesta(this.api.postaviMesto(r.testId, r.primerakId, { ucionicaId: u.id, red, kolona, potvrdi }))
      .pipe(tap(o => this.stanje.primi(o.konzola)));
  }

  /** Smeštanje iz ponude, prevlačenja ili „Premesti…“; grešku (npr. 409) javlja interceptor, a mreža ostaje kakvu je dala poslednja konzola. */
  private smesti(st: StudentUcionice, red: number, kolona: number, potvrdi: boolean): void {
    if (this.menjaMesto.has(st.studentId)) return;
    this.menjaMesto.add(st.studentId);
    this.postaviMesto(st, red, kolona, potvrdi).pipe(finalize(() => this.menjaMesto.delete(st.studentId))).subscribe({
      next: o => {
        if (o.potvrda?.greska) this.obavestenja.greska(`Mesto je sačuvano; indeks nije potvrđen: ${o.potvrda.greska}`);
      },
      error: () => undefined,
    });
  }

  /** `DELETE …/mesto` na vodeći primerak (onaj čije mesto kartica pokazuje); posle se osvežavaju sve praćene konzole. */
  private ukloniMesto(st: StudentUcionice): void {
    const r = vodeciRed(st);
    if (!r?.mesto || this.menjaMesto.has(st.studentId)) return;
    this.menjaMesto.add(st.studentId);
    this.stanje.promenaMesta(this.api.ukloniMesto(r.testId, r.primerakId)).pipe(finalize(() => this.menjaMesto.delete(st.studentId))).subscribe({
      next: k => this.stanje.primi(k),
      error: () => undefined,
    });
  }

  /** „Pogledaj“ sa raširene kartice: pregled primerka tog testa; posle izmene u njemu konzole se odmah osvežavaju. */
  private pogledaj(red: RedTesta): void {
    PrimerakDialog.otvori(this.dialog, red.testId, red.primerakId).subscribe(izmenjen => {
      if (izmenjen) this.stanje.upitKonzola();
    });
  }

  /**
   * Potvrda indeksa na svim praćenim testovima na kojima je student ušao, a nije potvrđen (jedan zahtev po testu, redom). Ako je
   * na nekom smena zatvorena, napomena se traži jednom (isti dijalog kao u konzoli) i ide samo tim testovima. Posle: jedna poruka,
   * a pri delimičnoj grešci imenuje test koji nije uspeo.
   */
  protected potvrdiSve(st: StudentUcionice): void {
    const ciljevi = ciljeviPotvrde(st);
    if (!ciljevi.length) return;
    const napomena: Observable<string | null> = ciljevi.some(r => r.smenaZatvorena) ? this.radnje.napomenaPotvrde(st) : of(null);
    napomena.pipe(switchMap(n => (ciljevi.length ? potvrdiNaSvim(this.api, ciljevi, n) : EMPTY))).subscribe(rez => {
      for (const x of rez) if (x.konzola) this.stanje.primi(x.konzola);
      const p = porukaPotvrde(`${st.ime} ${st.prezime}`, rez.map(x => x.ishod));
      if (p.tip === 'uspeh') this.obavestenja.uspeh(p.tekst);
      else this.obavestenja.greska(p.tekst);
    });
  }
}
