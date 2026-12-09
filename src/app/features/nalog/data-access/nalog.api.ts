import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { API_URL } from '../../../core/api/api-url';
import { IndeksIGodina, KodOdgovor, OdjavaSvudaOdgovor, PomocOdgovor, PovezivanjeOdgovor, StanjeNaloga, StudentJa } from './nalog.models';

/**
 * Jedini API javnih ruta `/nalog` i `/nalog/moodle` (student na telefonu, bez sesije nastavnika): samo `api/public/nalog/*` i
 * `api/public/lti/povezi` i `api/public/lti/povezivanje`. Svaki drugi `/api/*` je zaključan (401 bi studentu otvorio dijalog za lozinku), zato ovde nema
 * ničeg drugog. Greške prikazuje sama stranica (`LOCAL_ERRORS`), nikad nastavnički snackbar.
 */
@Injectable({ providedIn: 'root' })
export class NalogApi {
  private readonly http = inject(HttpClient);
  private readonly lokalneGreske = new HttpContext().set(LOCAL_ERRORS, true);
  private readonly koren = `${API_URL}/public/nalog`;

  /** Kod na mejl studenta; isti odgovor i za nepostojeći indeks. 429 i 503 nose tekst servera. */
  posaljiKod(s: IndeksIGodina): Observable<KodOdgovor> {
    return this.http.post<KodOdgovor>(`${this.koren}/kod`, { indeks: s.indeks, godina: s.godina }, { context: this.lokalneGreske });
  }

  /**
   * 204 + kolačić `gfs_student` (365 dana); 401 "Kod nije ispravan ili je istekao.", 429. `racunar: true` (strana `/test`, „Imam
   * kod“) daje kratku sesiju računara (`RACUNAR`, 4 h) umesto uređaja od 365 dana; bez njega telo je kao ranije.
   * `zapamti` (kvačica „Zapamti me na ovom uređaju”, T21) ide u telo samo kad je definisan: `false` daje kratku KOD sesiju (sesijski
   * kolačić, najviše 12 h), `true` uređaj od 365 dana; bez njega (strana `/test`, stari pozivi) server radi kao ranije.
   */
  prijavi(s: IndeksIGodina, kod: string, racunar = false, zapamti?: boolean): Observable<void> {
    const telo: { indeks: string; godina: number; kod: string; racunar?: true; zapamti?: boolean } = racunar
      ? { indeks: s.indeks, godina: s.godina, kod, racunar: true }
      : { indeks: s.indeks, godina: s.godina, kod };
    if (zapamti !== undefined) {
      telo.zapamti = zapamti;
    }
    return this.http.post<void>(`${this.koren}/prijava`, telo, { context: this.lokalneGreske });
  }

  stanje(): Observable<StanjeNaloga> {
    return this.http.get<StanjeNaloga>(`${this.koren}/stanje`, { context: this.lokalneGreske });
  }

  ja(): Observable<StudentJa> {
    return this.http.get<StudentJa>(`${this.koren}/ja`, { context: this.lokalneGreske });
  }

  /** Odjava ovog uređaja. */
  odjavi(): Observable<void> {
    return this.http.post<void>(`${this.koren}/odjava`, null, { context: this.lokalneGreske });
  }

  /** Odjava svih uređaja studenta (i ovog). */
  odjaviSvuda(): Observable<OdjavaSvudaOdgovor> {
    return this.http.post<OdjavaSvudaOdgovor>(`${this.koren}/odjava-svuda`, null, { context: this.lokalneGreske });
  }

  /**
   * Veza Moodle naloga sa prijavljenim studentom (kolačići `gfs_student` i `__Host-gfs_lti_par` iz ulaska iz Moodle-a): 204; 409
   * "Ovaj Moodle nalog je već povezan sa drugim studentom. ..."; 410 kad veze iz Moodle-a nema, istekla je ili je iskorišćena;
   * 401 bez sesije studenta.
   */
  poveziMoodle(): Observable<void> {
    return this.http.post<void>(`${API_URL}/public/lti/povezi`, null, { context: this.lokalneGreske });
  }

  /**
   * Ime Moodle naloga iz ulaska (kolačić `__Host-gfs_lti_par`), da student na zajedničkom računaru vidi koji nalog povezuje. Samo čita,
   * ne troši vezu. 410 kad veze iz Moodle-a nema, istekla je ili je iskorišćena; 404 dok server ne zna za tačku (stari backend).
   */
  povezivanje(): Observable<PovezivanjeOdgovor> {
    return this.http.get<PovezivanjeOdgovor>(`${API_URL}/public/lti/povezivanje`, { context: this.lokalneGreske });
  }

  /** "Ne stiže mi kod": obaveštenje nastavniku. */
  pomoc(s: IndeksIGodina): Observable<PomocOdgovor> {
    return this.http.post<PomocOdgovor>(`${this.koren}/pomoc`, { indeks: s.indeks, godina: s.godina }, { context: this.lokalneGreske });
  }
}
