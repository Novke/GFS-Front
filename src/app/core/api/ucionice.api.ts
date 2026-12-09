import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { LOCAL_ERRORS } from './api-error';
import { API_URL } from './api-url';
import type { OpcijeZahteva } from './opcije-zahteva';
import type { RacunarInfo, UcionicaCmd, UcionicaInfo } from './ucionice.models';

/**
 * Učionice i računari koji pamte mesto (`api/ucionice`, backend `UcionicaRest`, samo uz sesiju nastavnika; spec 7.2). Greške:
 * 400 `Naziv učionice je obavezan.`, `Naziv je predugačak (najviše 60 znakova).`, `Broj klupa i računara u redu je od 1 do 10.`;
 * 404 `Učionica ne postoji.`, `Računar ne postoji.`; 409 `Učionica „…“ već postoji.`, `Najviše 20 učionica.`, `Mora da postoji bar
 * jedna učionica.`, `U ovoj učionici sedi student na testu koji je u toku.`, `Van nove veličine sedi student na testu koji je u toku
 * (Klupa r · k). Prvo ga premesti.`, `Učionica se upravo menja; pokušaj ponovo.` U `core/api`, jer ga koriste `testovi` i `podesavanja`.
 */
@Injectable({ providedIn: 'root' })
export class UcioniceApi {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_URL}/ucionice`;

  private k(o: OpcijeZahteva): { context: HttpContext } {
    return { context: new HttpContext().set(LOCAL_ERRORS, o.tiho ?? false) };
  }

  /** Sve učionice po `id` (prva je glavna). */
  spisak(o: OpcijeZahteva = {}): Observable<UcionicaInfo[]> {
    return this.http.get<UcionicaInfo[]>(this.url, this.k(o));
  }

  /** 201 sa novom učionicom. */
  napravi(cmd: UcionicaCmd, o: OpcijeZahteva = {}): Observable<UcionicaInfo> {
    return this.http.post<UcionicaInfo>(this.url, cmd, this.k(o));
  }

  /** Cela zamena (naziv i veličina); smanjenje zaboravlja računare van nove veličine. */
  izmeni(id: number, cmd: UcionicaCmd, o: OpcijeZahteva = {}): Observable<UcionicaInfo> {
    return this.http.put<UcionicaInfo>(`${this.url}/${id}`, cmd, this.k(o));
  }

  /** 204; zaboravlja računare i mesta studenata u njoj (osim kad je test u toku: tada 409). */
  obrisi(id: number, o: OpcijeZahteva = {}): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`, this.k(o));
  }

  /** Računari sa naučenim mestom, po redu pa koloni. */
  racunari(id: number, o: OpcijeZahteva = {}): Observable<RacunarInfo[]> {
    return this.http.get<RacunarInfo[]>(`${this.url}/${id}/racunari`, this.k(o));
  }

  /** „Zaboravi računar“: 204. */
  zaboravi(id: number, racunarId: number, o: OpcijeZahteva = {}): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}/racunari/${racunarId}`, this.k(o));
  }
}
