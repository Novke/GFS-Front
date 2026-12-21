import { HttpClient, HttpContext, HttpEvent } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { LOCAL_ERRORS } from '../../../../core/api/api-error';
import { API_URL } from '../../../../core/api/api-url';
import { preuzetFajl, PreuzetFajl } from '../../../../shared/util/preuzimanje';
import { RezultatTestaStudenta } from '../testovi-studenta.models';
import { FajlPolaganja, VrstaPredatog } from './fajl-test.models';

/** Test sa fajlom, student (spec 9.2): samo `api/public/nalog/testovi/{id}/fajl/**`. Greške prikazuje strana (`LOCAL_ERRORS`). */
@Injectable({ providedIn: 'root' })
export class FajlTestStudentaApi {
  private readonly http = inject(HttpClient);
  private readonly context = new HttpContext().set(LOCAL_ERRORS, true);

  private koren(testId: number): string {
    return `${API_URL}/public/nalog/testovi/${testId}/fajl`;
  }

  /** Opečaćen početni fajl; ponovno preuzimanje daje isti. */
  pocetni(testId: number): Observable<PreuzetFajl> {
    return this.blob(`${this.koren(testId)}/pocetni`, 'test.docx');
  }

  /** `sadrzaj` je već pročitan u memoriju; `izmenjen` je vreme izmene na računaru (ms). Tok nosi i napredak slanja. */
  otpremi(testId: number, vrsta: VrstaPredatog, sadrzaj: Blob, naziv: string, izmenjen: number): Observable<HttpEvent<FajlPolaganja>> {
    const telo = new FormData();
    telo.append('fajl', sadrzaj, naziv);
    telo.append('vrsta', vrsta);
    telo.append('izmenjen', String(izmenjen));
    return this.http.post<FajlPolaganja>(this.koren(testId), telo, { context: this.context, reportProgress: true, observe: 'events' });
  }

  /** Svoj predati fajl, samo posle predaje. */
  predati(testId: number, fajlId: number, naziv: string): Observable<PreuzetFajl> {
    return this.blob(`${this.koren(testId)}/predati/${fajlId}`, naziv);
  }

  /** Jedna žalba po zahtevu; 409 `Rok za žalbe je istekao.` */
  zalba(testId: number, rb: number, tekst: string): Observable<RezultatTestaStudenta> {
    return this.http.post<RezultatTestaStudenta>(`${this.koren(testId)}/zahtevi/${rb}/zalba`, { tekst }, { context: this.context });
  }

  private blob(url: string, zamena: string): Observable<PreuzetFajl> {
    return this.http.get(url, { context: this.context, responseType: 'blob', observe: 'response' })
      .pipe(map(o => preuzetFajl(o, zamena)));
  }
}
