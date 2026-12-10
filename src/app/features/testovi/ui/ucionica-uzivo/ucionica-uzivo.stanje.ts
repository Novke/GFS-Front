import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Observable, Subscription, defer, finalize } from 'rxjs';

import { TestoviApi } from '../../../../core/api/testovi.api';
import { OnlineTestoviApi } from '../../data-access/online-testovi.api';
import { KonzolaTesta, OnlineTest, StanjeOnline } from '../../data-access/online.models';
import { KONZOLA_MS } from '../../data-access/online.pravila';
import { slovaTestova } from '../kartica-mesta/tekstovi-kartice';
import {
  IzborTestova, SPISAK_MS, TestUcionice, VELICINA_SPISKA, ZbirTesta, danasIso, kandidatiIzSpiska, kratakNaziv, kratkiNazivi, pocetakSmene, prati,
  sacuvajIzbor, spojiPoStudentu, ucitajIzbor, zbirTesta,
} from './ucionica-uzivo.model';

const aktivno = (s: StanjeOnline) => s === 'ULAZ' || s === 'U_TOKU';

/**
 * Stanje strane „Učionica uživo“ (daje ga strana u `providers`): spisak ponuđenih online testova (`GET test/pretraga`, neevidentirani,
 * na `SPISAK_MS`), izbor „prati“ po testu (pamti se u pregledaču) i konzole praćenih testova. Konzole se čitaju **istim mehanizmom i
 * ritmom kao konzola testa** (`OnlineKonzola`): `GET test/{id}/online/konzola` na `KONZOLA_MS` dok je strana vidljiva, odmah po
 * povratku na tab, najviše jedan zahtev po testu u letu. Novog toka događaja nema. Posle svake promene mesta (`promenaMesta`) konzole
 * svih praćenih testova se čitaju odmah (spec 8.3: server prenosi mesto na ostale testove studenta).
 */
@Injectable()
export class UcionicaUzivoStanje {
  private readonly testoviApi = inject(TestoviApi);
  private readonly api = inject(OnlineTestoviApi);
  private readonly dokument = inject(DOCUMENT);

  /** ponuđeni testovi (stanje se ažurira iz konzola i radnji) */
  readonly kandidati = signal<TestUcionice[]>([]);
  readonly spisakUcitan = signal(false);
  readonly greskaSpiska = signal<string | null>(null);
  readonly izbor = signal<IzborTestova>(ucitajIzbor());
  /** testovi viđeni na ovoj strani sa otvorenim ulazom ili u toku: posle kraja smene ostaju praćeni (potvrda indeksa) */
  private readonly videniAktivni = signal<ReadonlySet<number>>(new Set());
  readonly konzole = signal<ReadonlyMap<number, KonzolaTesta>>(new Map());
  /** razlika sata servera i pregledača po testu (ms), iz poslednje konzole */
  readonly pomak = signal<ReadonlyMap<number, number>>(new Map());
  readonly sada = signal(Date.now());

  readonly praceni = computed(() => this.kandidati().filter(t => prati(t, this.izbor(), this.videniAktivni())));
  /**
   * kratki nazivi (oznake): razlikuju se među praćenim testovima, isti kratak naziv dobija vreme početka smene iz konzole („Teorija
   * 10:10“; pre prve konzole važi staro pravilo); nepraćen test ima svoj kratak naziv
   */
  readonly nazivi = computed(() => {
    const konzole = this.konzole();
    const praceni = kratkiNazivi(this.praceni().map(t => ({ ...t, pocetak: pocetakSmene(konzole.get(t.testId)) })));
    return new Map(this.kandidati().map(t => [t.testId, praceni.get(t.testId) ?? kratakNaziv(t.naziv)]));
  });
  /** slova praćenih testova za uske kartice („T“, „T1“ i „T2“ po početku smene) */
  readonly slova = computed(() => {
    const konzole = this.konzole();
    return slovaTestova(this.praceni().map(t => ({ testId: t.testId, kratak: kratakNaziv(t.naziv), pocetak: pocetakSmene(konzole.get(t.testId)) })));
  });
  readonly studenti = computed(() => spojiPoStudentu(
    this.praceni().map(t => ({ testId: t.testId, kratak: this.nazivi().get(t.testId) ?? t.naziv })), this.konzole()));
  /** svi praćeni testovi imaju bar jednu konzolu: tek tada se porede ušli (ponuda „Gde sedi?“), da se ne nude svi pri učitavanju */
  readonly spremno = computed(() => this.praceni().length > 0 && this.praceni().every(t => this.konzole().has(t.testId)));
  /** skup praćenih testova; kad se promeni, ušli se uzimaju kao polazno stanje (bez ponude) */
  readonly osnova = computed(() => this.praceni().map(t => t.testId).join(','));
  readonly zbirovi = computed<ZbirTesta[]>(() => this.praceni().flatMap(t => {
    const k = this.konzole().get(t.testId);
    return k ? [zbirTesta(t.testId, this.nazivi().get(t.testId) ?? t.naziv, k)] : [];
  }));

  private spisak?: Subscription;
  private readonly uLetu = new Map<number, Subscription>();
  /** promene mesta u letu: dok traju, konzole se ne čitaju (odgovor bi mogao biti stariji od promene) */
  private mestaULetu = 0;
  private unisteno = false;

  constructor() {
    const tikKonzola = setInterval(() => this.upitKonzola(), KONZOLA_MS);
    const tikSpisak = setInterval(() => this.osveziSpisak(), SPISAK_MS);
    const sat = setInterval(() => this.sada.set(Date.now()), 1_000);
    const vidljivost = () => {
      this.upitKonzola();
      this.osveziSpisak();
    };
    this.dokument.addEventListener('visibilitychange', vidljivost);
    inject(DestroyRef).onDestroy(() => {
      this.unisteno = true;
      clearInterval(tikKonzola);
      clearInterval(tikSpisak);
      clearInterval(sat);
      this.dokument.removeEventListener('visibilitychange', vidljivost);
      this.spisak?.unsubscribe();
      this.uLetu.forEach(z => z.unsubscribe());
    });
    // novi praćen test (uključen, otvoren ulaz) dobija konzolu odmah, ne tek na sledećem tiku
    effect(() => {
      this.praceni();
      untracked(() => queueMicrotask(() => this.upitKonzola()));
    });
    this.osveziSpisak(true);
  }

  private skriveno(): boolean {
    return this.dokument.visibilityState === 'hidden';
  }

  /** `prvi`: i kad je tab skriven (prvo učitavanje strane). */
  osveziSpisak(prvi = false): void {
    if ((!prvi && this.skriveno()) || (this.spisak && !this.spisak.closed)) return;
    const upit = {
      filteri: { predmet: null, grupa: null, godina: null, status: 'za-evidentiranje' as const, tip: null, od: null, do: null },
      sort: 'datum,desc', strana: 1, velicina: VELICINA_SPISKA,
    };
    this.spisak = this.testoviApi.pretraga(upit, { tiho: true }).subscribe({
      next: s => {
        const novi = kandidatiIzSpiska(s.content, danasIso());
        // stanje iz konzole praćenog testa je svežije od spiska (konzola stiže na 3 s, spisak na 30 s)
        const konzole = this.konzole();
        const praceni = new Set(this.praceni().map(t => t.testId));
        this.kandidati.set(novi.map(t => {
          const k = praceni.has(t.testId) ? konzole.get(t.testId) : undefined;
          return k && k.stanje !== t.stanje ? { ...t, stanje: k.stanje } : t;
        }));
        this.zapamtiAktivne(novi);
        this.spisakUcitan.set(true);
        this.greskaSpiska.set(null);
      },
      error: () => this.greskaSpiska.set('Spisak testova nije učitan. Proveri vezu; strana pokušava ponovo.'),
    });
  }

  private zapamtiAktivne(testovi: readonly Pick<TestUcionice, 'testId' | 'stanje'>[]): void {
    const novi = testovi.filter(t => aktivno(t.stanje) && !this.videniAktivni().has(t.testId));
    if (novi.length) this.videniAktivni.set(new Set([...this.videniAktivni(), ...novi.map(t => t.testId)]));
  }

  upitKonzola(): void {
    if (this.unisteno || this.skriveno()) return;
    for (const t of this.praceni()) this.upitKonzole(t.testId);
  }

  private upitKonzole(testId: number): void {
    const z = this.uLetu.get(testId);
    if (this.mestaULetu > 0 || (z && !z.closed)) return;
    this.uLetu.set(testId, this.api.konzola(testId, { tiho: true }).subscribe({ next: k => this.primi(k), error: () => undefined }));
  }

  /**
   * Promena mesta (`PUT`/`DELETE …/mesto`) pri pretplati: čitanja konzola koja upravo lete se prekidaju (njihov odgovor bi mogao biti
   * stariji), nova se ne šalju dok promena traje, a posle nje (uspeh ili greška) konzole svih praćenih testova se čitaju odmah.
   */
  promenaMesta<T>(zahtev: Observable<T>): Observable<T> {
    return defer(() => {
      this.uLetu.forEach(z => z.unsubscribe());
      this.uLetu.clear();
      this.mestaULetu++;
      return zahtev.pipe(finalize(() => {
        this.mestaULetu--;
        if (this.mestaULetu === 0) this.upitKonzola();
      }));
    });
  }

  /** Nova konzola testa (iz upita ili odgovora radnje): podaci, pomak sata i stanje testa u spisku. */
  primi(k: KonzolaTesta): void {
    this.konzole.set(new Map(this.konzole()).set(k.testId, k));
    this.pomak.set(new Map(this.pomak()).set(k.testId, k.serverVremeMs - Date.now()));
    this.postaviStanje(k.testId, k.stanje);
  }

  /** Odgovor radnje toka (Otvori ulaz, Pokreni, Završi smenu): novo stanje, pa odmah konzola. */
  primiTest(t: OnlineTest): void {
    this.postaviStanje(t.testId, t.stanje);
    this.upitKonzole(t.testId);
  }

  private postaviStanje(testId: number, stanje: StanjeOnline): void {
    const lista = this.kandidati();
    if (lista.some(t => t.testId === testId && t.stanje !== stanje)) {
      this.kandidati.set(lista.map(t => (t.testId === testId ? { ...t, stanje } : t)));
    }
    if (aktivno(stanje)) this.zapamtiAktivne([{ testId, stanje }]);
  }

  /** „Prati“ po testu; pamti se u pregledaču. */
  postaviPracenje(testId: number, da: boolean): void {
    const izbor = { ...this.izbor(), [String(testId)]: da };
    this.izbor.set(izbor);
    sacuvajIzbor(izbor, this.kandidati().map(t => t.testId));
  }

  /** Trenutni sat servera tog testa (lokalni sat plus pomak). */
  serverSada(testId: number): number {
    return this.sada() + (this.pomak().get(testId) ?? 0);
  }

  /** Preostalo vreme po satu servera tog testa. */
  ostatakMs(testId: number, rokMs: number): number {
    return rokMs - (this.sada() + (this.pomak().get(testId) ?? 0));
  }
}
