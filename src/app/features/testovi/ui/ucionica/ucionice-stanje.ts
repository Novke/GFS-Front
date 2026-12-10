import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, tap } from 'rxjs';

import type { OpcijeZahteva } from '../../../../core/api/opcije-zahteva';
import { UcioniceApi } from '../../../../core/api/ucionice.api';
import type { UcionicaCmd, UcionicaInfo } from '../../../../core/api/ucionice.models';
import { izabranaUcionica, obrisiStareRasporede, preseliStareRasporede, sacuvajIzbor, ucitajIzbor } from './ucionica.model';

/** Osvežavanje spiska učionica dok je strana vidljiva (spec 8.1: druga strana ili drugi nastavnik je mogao da je promeni). */
export const UCIONICE_MS = 30_000;

const ista = (a: UcionicaInfo | null, b: UcionicaInfo | null): boolean =>
  a === b || (!!a && !!b && a.id === b.id && a.naziv === b.naziv && a.redovi === b.redovi && a.kolone === b.kolone
    && a.glavna === b.glavna && a.racunara === b.racunara);

/**
 * Učionice za prikaz „Učionica“ (konzola testa i Učionica uživo; daje ga strana u `providers`): spisak sa servera (`GET ucionice`),
 * izbor učionice (pamti se u pregledaču, nepoznat izbor = glavna) i izmene (`PUT`, `POST`), posle kojih se spisak odmah učitava ponovo.
 * Učitava pri pokretanju i na `UCIONICE_MS` dok je strana vidljiva, tiho i najviše jedan zahtev u letu. Pri prvom spisku jednom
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

  private preseljeno = false;
  private zahtev?: Subscription;

  constructor() {
    const tik = setInterval(() => {
      if (this.dokument.visibilityState === 'visible') this.ucitaj();
    }, UCIONICE_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tik);
      this.zahtev?.unsubscribe();
    });
    this.ucitaj(false, false);
  }

  /**
   * Učitava spisak; dok jedan zahtev leti, novi se ne šalje (osim posle sopstvene izmene: tada stari odgovor može biti zastareo pa se
   * prekida). Greška ostavlja poslednji spisak; prvo učitavanje nije tiho (bez spiska prikaz učionice nema šta da nacrta).
   */
  ucitaj(prinudno = false, tiho = true): void {
    if (this.zahtev && !this.zahtev.closed) {
      if (!prinudno) return;
      this.zahtev.unsubscribe();
    }
    this.zahtev = this.api.spisak({ tiho }).subscribe({
      next: lista => this.primi(lista),
      error: () => undefined,
    });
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
    this.lista.set(lista);
  }
}
