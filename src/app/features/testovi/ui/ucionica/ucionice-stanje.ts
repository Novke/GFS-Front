import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, map, tap } from 'rxjs';

import type { OpcijeZahteva } from '../../../../core/api/opcije-zahteva';
import { UcioniceApi } from '../../../../core/api/ucionice.api';
import type { UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { izabranaUcionica, obrisiStareRasporede, preseliStareRasporede, sacuvajIzbor, ucitajIzbor } from './ucionica.model';

/** Osvežavanje spiska učionica dok je strana vidljiva (spec 8.1: druga strana ili drugi nastavnik je mogao da je promeni). */
export const UCIONICE_MS = 30_000;
/**
 * Dok spisak još nije stigao (prvo učitavanje nije uspelo, npr. server se diže posle prekida), pokušava se ovoliko često, kao tik
 * konzole: bez spiska mreža nema nijedno mesto.
 */
export const UCIONICE_PONOVO_MS = 3_000;

const ista = (a: UcionicaInfo | null, b: UcionicaInfo | null): boolean =>
  a === b || (!!a && !!b && a.id === b.id && a.naziv === b.naziv && a.redovi === b.redovi && a.kolone === b.kolone
    && a.glavna === b.glavna && a.racunara === b.racunara);

/**
 * Učionice za prikaz „Učionica“ (konzola testa i Učionica uživo; daje ga strana u `providers`): spisak sa servera (`GET ucionice`),
 * izbor učionice (pamti se u pregledaču, nepoznat izbor = glavna) i izmene (`PUT`, `POST`), posle kojih se spisak odmah učitava ponovo;
 * pre izmene veličine prikaz čita sveže stanje (`sveza`).
 * Učitava pri pokretanju i na `UCIONICE_MS` dok je strana vidljiva, tiho i najviše jedan zahtev u letu; dok prvi spisak ne stigne, i na
 * `UCIONICE_PONOVO_MS` i odmah pri povratku na karticu (`greska` tada nudi „Pokušaj ponovo“). Pri prvom spisku jednom
 * prenosi stari raspored iz pregledača (spec 8.8, `preseliStareRasporede`); ponuda veličine ostaje u `ponudaVelicine` dok je
 * nastavnik ne prihvati ili odbije (`zatvoriPonudu`).
 */
@Injectable()
export class UcioniceStanje {
  private readonly api = inject(UcioniceApi);
  private readonly dokument = inject(DOCUMENT);

  private readonly lista = signal<UcionicaInfo[]>([]);
  readonly ucionice = this.lista.asReadonly();
  private readonly izbor = signal<number | null>(ucitajIzbor());
  /** `null` dok spisak nije učitan; isti sadržaj ne menja vrednost (osvežavanje ne crta mrežu ponovo) */
  readonly izabrana = computed(() => izabranaUcionica(this.lista(), this.izbor()), { equal: ista });
  /** veličina iz starog rasporeda ovog pregledača za glavnu učionicu (8.8), dok nastavnik ne kaže „Postavi“ ili „Ne“ */
  readonly ponudaVelicine = signal<{ redovi: number; kolone: number } | null>(null);
  /** prvo učitavanje (i svako ponavljanje do prvog spiska) nije uspelo; prikaz tada umesto „Učitavanje…“ nudi „Pokušaj ponovo“ */
  private readonly neuspeh = signal(false);
  readonly greska = this.neuspeh.asReadonly();

  private preseljeno = false;
  /** stigao je bar jedan spisak */
  private ucitano = false;
  private zahtev?: Subscription;

  constructor() {
    const vidljiva = () => this.dokument.visibilityState === 'visible';
    const tik = setInterval(() => {
      if (vidljiva()) this.ucitaj();
    }, UCIONICE_MS);
    const ponovo = setInterval(() => {
      if (!this.ucitano && vidljiva()) this.ucitaj();
    }, UCIONICE_PONOVO_MS);
    // povratak na karticu bez spiska ne čeka sledeći tik
    const povratak = () => {
      if (!this.ucitano && vidljiva()) this.ucitaj();
    };
    this.dokument.addEventListener('visibilitychange', povratak);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tik);
      clearInterval(ponovo);
      this.dokument.removeEventListener('visibilitychange', povratak);
      this.zahtev?.unsubscribe();
    });
    this.ucitaj(false, false);
  }

  /**
   * Učitava spisak; dok jedan zahtev leti, novi se ne šalje (osim posle sopstvene izmene ili „Pokušaj ponovo“: tada se stari prekida).
   * Greška ostavlja poslednji spisak; dok spiska nema, postavlja `greska` (ponavljanje ide na `UCIONICE_PONOVO_MS`). Prvo učitavanje
   * nije tiho (bez spiska prikaz učionice nema šta da nacrta, a globalna poruka kaže zašto); ponavljanja jesu.
   */
  ucitaj(prinudno = false, tiho = true): void {
    if (this.zahtev && !this.zahtev.closed) {
      if (!prinudno) return;
      this.zahtev.unsubscribe();
    }
    this.zahtev = this.api.spisak({ tiho }).subscribe({
      next: lista => this.primi(lista),
      error: () => {
        if (!this.ucitano) this.neuspeh.set(true);
      },
    });
  }

  /**
   * Sveže stanje pre izmene (spec 8.1: učionicu je možda u međuvremenu promenio drugi uređaj ili druga kartica, a spisak se osvežava
   * na 30 s): `GET ucionice` (nije tih: grešku čitanja kaže globalni snackbar), prekida osvežavanje u letu, spisak odmah ide u prikaz.
   * Vraća učionicu `id`, ili `null` kad je više nema; greška čitanja ne menja ništa.
   */
  sveza(id: number): Observable<UcionicaInfo | null> {
    this.zahtev?.unsubscribe();
    return this.api.spisak().pipe(
      tap(lista => this.primi(lista)),
      map(lista => lista.find(u => u.id === id) ?? null),
    );
  }

  izaberi(id: number): void {
    sacuvajIzbor(id);
    this.izbor.set(id);
  }

  /**
   * `PUT ucionice/{id}`: odgovor odmah u spisku, pa novo učitavanje. Greška (409 i dr.) ne menja ništa; poruku servera daje globalni
   * snackbar, osim uz `{tiho: true}` (tada pozivalac).
   */
  izmeni(id: number, cmd: UcionicaCmd, o: OpcijeZahteva = {}): Observable<UcionicaInfo> {
    return this.api.izmeni(id, cmd, o).pipe(tap(u => {
      this.lista.update(l => l.map(x => (x.id === u.id ? u : x)));
      this.ucitaj(true);
    }));
  }

  /** `POST ucionice`: nova učionica postaje izabrana, pa novo učitavanje. Greške kao kod `izmeni`. */
  napravi(cmd: UcionicaCmd, o: OpcijeZahteva = {}): Observable<UcionicaInfo> {
    return this.api.napravi(cmd, o).pipe(tap(u => {
      this.lista.update(l => [...l.filter(x => x.id !== u.id), u]);
      this.izaberi(u.id);
      this.ucitaj(true);
    }));
  }

  /** Posle „Postavi“ ili „Ne“ na ponudi veličine: stari ključevi rasporeda se brišu (8.8, korak 3). */
  zatvoriPonudu(): void {
    obrisiStareRasporede();
    this.ponudaVelicine.set(null);
  }

  private primi(lista: UcionicaInfo[]): void {
    if (!this.preseljeno) {
      const glavna = lista.find(u => u.glavna) ?? lista[0];
      if (glavna) {
        this.preseljeno = true;
        this.ponudaVelicine.set(preseliStareRasporede(glavna));
      }
    }
    this.ucitano = true;
    this.neuspeh.set(false);
    this.lista.set(lista);
  }
}
