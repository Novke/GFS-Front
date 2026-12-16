import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, map, of, tap } from 'rxjs';

import { uAdresu } from '../../../shared/util/sifra-predmeta';
import { bezUpita, nadjiPredmet } from './adresa-predmeta';
import { PortalApi } from './portal.api';
import { PredmetStudenta } from './portal.models';

/**
 * Spisak predmeta studenta (`GET api/public/nalog/predmeti`) u memoriji dok je nalog otvoren (spec šifre predmeta 4.2): iz njega se
 * šifra ili broj iz adrese (`/student/uupr`, `/student/1`) prevodi u predmet, jer studentski API ostaje po broju predmeta. Tab
 * Predmeti uvek traži svež spisak ({@link osvezi}); strane predmeta uzimaju zapamćen, a kad u njemu nema traženog (šifra je
 * možda upravo dodata ili promenjena) pitaju server još jednom. Šifra koje ni tada nema je „nije pronađeno“, kao tuđ broj.
 * Odjava i nova prijava ga brišu ({@link zaboravi}).
 */
@Injectable({ providedIn: 'root' })
export class PredmetiStudenta {
  private readonly api = inject(PortalApi);
  private readonly router = inject(Router);
  private readonly lista = signal<readonly PredmetStudenta[] | null>(null);
  /** Poslednji spisak sa servera (`null` dok ga nema). */
  readonly predmeti = this.lista.asReadonly();

  /** Svež spisak sa servera; pamti ga. */
  osvezi(): Observable<PredmetStudenta[]> {
    return this.api.predmeti().pipe(
      map(l => l ?? []),
      tap(l => this.lista.set(l)),
    );
  }

  /** Predmet po segmentu adrese (šifra bez obzira na veličinu slova, ili broj); `null` kad ga student nema. Greške servera prolaze. */
  razresi(segment: string | number): Observable<PredmetStudenta | null> {
    const zapamcen = this.lista();
    const p = zapamcen ? nadjiPredmet(zapamcen, segment) : null;
    return p ? of(p) : this.osvezi().pipe(map(l => nadjiPredmet(l, segment)));
  }

  /** Segment adrese predmeta iz zapamćenog spiska (šifra malim slovima), a dok ga nema broj (strana predmeta ga ispravi). */
  segment(id: number): string {
    const p = this.lista()?.find(x => x.id === id);
    return uAdresu(p?.sifra, id);
  }

  zaboravi(): void {
    this.lista.set(null);
  }

  /**
   * Kanonska adresa (spec 4.1): kad se trenutna putanja razlikuje od `putanja` (broj umesto šifre, velika slova, `/casovi`),
   * zamenjuje je (`replaceUrl`), sa istim upitom i hešom. Neuspela navigacija se ne prijavljuje: strana radi i na staroj adresi.
   */
  kanonizuj(putanja: string): void {
    if (bezUpita(this.router.url) === putanja) {
      return;
    }
    const cilj = this.router.createUrlTree([putanja], { queryParamsHandling: 'preserve', preserveFragment: true });
    this.router.navigateByUrl(cilj, { replaceUrl: true }).catch(() => false);
  }
}
