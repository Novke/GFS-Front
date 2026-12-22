import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { LOCAL_ERRORS } from '../../../../core/api/api-error';
import { API_URL } from '../../../../core/api/api-url';
import { IspitStudenta, UlazIspita } from './ispiti-studenta.models';

/**
 * Ispiti studenta (javna ruta `/student`): samo `api/public/nalog/ispiti*`, sve uz kolačić studenta; greške prikazuje strana
 * (`LOCAL_ERRORS`).
 */
@Injectable({ providedIn: 'root' })
export class IspitiStudentaApi {
  private readonly http = inject(HttpClient);
  private readonly lokalneGreske = new HttpContext().set(LOCAL_ERRORS, true);
  private readonly koren = `${API_URL}/public/nalog/ispiti`;

  /** Najavljeni ispiti na čijem je spisku ili gde sme da se prijavi; najbliži prvi, bez datuma na kraju. */
  lista(): Observable<IspitStudenta[]> {
    return this.http.get<IspitStudenta[]>(this.koren, { context: this.lokalneGreske });
  }

  /** Prijava ili izmena prijave (`testIds` bar jedan). 409 `Prijava je zatvorena.`, 400 `Izaberi bar jedan test.` */
  prijavi(id: number, testIds: number[]): Observable<IspitStudenta> {
    return this.http.put<IspitStudenta>(`${this.koren}/${id}/prijava`, { testIds }, { context: this.lokalneGreske });
  }

  odjavi(id: number): Observable<void> {
    return this.http.delete<void>(`${this.koren}/${id}/prijava`, { context: this.lokalneGreske });
  }

  /** Stanje na računaru: telo = čeka (pravi zahtev nastavniku), `null` (204) = može da nastavi. Dozvoljeno i računaru. */
  ulaz(): Observable<UlazIspita | null> {
    return this.http.get<UlazIspita>(`${this.koren}/ulaz`, { context: this.lokalneGreske, observe: 'response' })
      .pipe(map(r => (r.status === 204 ? null : r.body ?? null)));
  }
}
