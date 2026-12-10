import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, catchError, of, throwError } from 'rxjs';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { API_URL } from '../../../core/api/api-url';
import { FajloviPrezentacije, MejlFajlaOdgovor } from '../../../shared/util/fajlovi';
import { VrednostPolja } from '../../uzivo/ui/polja-zadatka';
import {
  MojZadatak, OcenaStudenta, PodesavanjaNaloga, PredmetStudenta, PregledPrezentacije, PrezentacijaStudenta, PrisustvoStudenta,
  ProveraVezbanja, RazlogIzvlacenja, ResenjeVezbanja, TemaVezbanja, ZadatakVezbanja,
} from './portal.models';

/**
 * Nalog studenta, faze 2 i 3 (tabovi Predmeti i Ja, strana predmeta, vežbanje, pregled prezentacije): samo
 * `api/public/nalog/*`. Server uzima studenta iz kolačića `gfs_student` (401 bez njega) i daje 404 za tuđe ili nepostojeće.
 * Greške prikazuje stranica (`LOCAL_ERRORS`), nikad nastavnički snackbar.
 */
@Injectable({ providedIn: 'root' })
export class PortalApi {
  private readonly http = inject(HttpClient);
  private readonly lokalneGreske = new HttpContext().set(LOCAL_ERRORS, true);
  private readonly koren = `${API_URL}/public/nalog`;

  predmeti(): Observable<PredmetStudenta[]> {
    return this.http.get<PredmetStudenta[]>(`${this.koren}/predmeti`, { context: this.lokalneGreske });
  }

  prisustvo(predmetId: number): Observable<PrisustvoStudenta> {
    return this.http.get<PrisustvoStudenta>(`${this.predmet(predmetId)}/prisustvo`, { context: this.lokalneGreske });
  }

  vezbanje(predmetId: number): Observable<TemaVezbanja[]> {
    return this.http.get<TemaVezbanja[]>(`${this.predmet(predmetId)}/vezbanje`, { context: this.lokalneGreske });
  }

  mojiZadaci(predmetId: number): Observable<MojZadatak[]> {
    return this.http.get<MojZadatak[]>(`${this.predmet(predmetId)}/moji-zadaci`, { context: this.lokalneGreske });
  }

  prezentacije(predmetId: number): Observable<PrezentacijaStudenta[]> {
    return this.http.get<PrezentacijaStudenta[]>(`${this.predmet(predmetId)}/prezentacije`, { context: this.lokalneGreske });
  }

  /** Fajlovi uz prezentacije predmeta; stari backend (404) = nema fajlova, odeljak se ne prikazuje. */
  fajlovi(predmetId: number): Observable<FajloviPrezentacije[]> {
    return this.http.get<FajloviPrezentacije[]>(`${this.predmet(predmetId)}/fajlovi`, { context: this.lokalneGreske }).pipe(
      catchError((e: unknown) => (e instanceof HttpErrorResponse && e.status === 404 ? of([]) : throwError(() => e))),
    );
  }

  /** „Pošalji mi na mejl”: 202 `{poslatoNa}`; 404, 409, 429 i 503 nose poruku u `reason`. */
  posaljiFajlMejlom(fajlId: number): Observable<MejlFajlaOdgovor> {
    return this.http.post<MejlFajlaOdgovor>(`${this.koren}/fajlovi/${fajlId}/mejl`, null, { context: this.lokalneGreske });
  }

  ocena(predmetId: number): Observable<OcenaStudenta> {
    return this.http.get<OcenaStudenta>(`${this.predmet(predmetId)}/ocena`, { context: this.lokalneGreske });
  }

  pregled(prezentacijaId: number): Observable<PregledPrezentacije> {
    return this.http.get<PregledPrezentacije>(`${this.koren}/prezentacije/${prezentacijaId}`, { context: this.lokalneGreske });
  }

  /**
   * Zadatak tipa (`nivo` `null` = svi nivoi). Bez `novi` server vraća netaknut zadatak istog tipa i nivoa iz poslednjih 10
   * minuta (osvežavanje strane, promena nivoa); `novi: true` je dugme "Novi zadatak". 409 kad nema zadataka (tog nivoa) ili su
   * upravo na času, 429 preko 60 novih na sat, 404 kad tip nije otvoren. `razlog` (spec podataka o učenju 4.3) kaže zašto
   * strana traži zadatak: `PRVI` sama pri otvaranju, `NIVO` promena nivoa, `NOVI` dugme; server ga upisuje samo uz novo izvlačenje.
   * Obavezan je, da nijedan poziv ne izvlači zadatak bez razloga.
   */
  noviZadatak(tipId: number, nivo: number | null, novi = false, razlog: RazlogIzvlacenja): Observable<ZadatakVezbanja> {
    const telo = { tipId, nivo, ...(novi ? { novi: true } : {}), razlog };
    return this.http.post<ZadatakVezbanja>(`${this.koren}/vezbanje`, telo, { context: this.lokalneGreske });
  }

  provera(pokusajId: number, polja: Record<string, VrednostPolja>): Observable<ProveraVezbanja> {
    return this.http.post<ProveraVezbanja>(`${this.koren}/vezbanje/${pokusajId}/provera`, { polja }, { context: this.lokalneGreske });
  }

  resenje(pokusajId: number): Observable<ResenjeVezbanja> {
    return this.http.post<ResenjeVezbanja>(`${this.koren}/vezbanje/${pokusajId}/resenje`, null, { context: this.lokalneGreske });
  }

  podesavanja(): Observable<PodesavanjaNaloga> {
    return this.http.get<PodesavanjaNaloga>(`${this.koren}/podesavanja`, { context: this.lokalneGreske });
  }

  sacuvajPodesavanja(p: PodesavanjaNaloga): Observable<PodesavanjaNaloga> {
    return this.http.put<PodesavanjaNaloga>(`${this.koren}/podesavanja`, p, { context: this.lokalneGreske });
  }

  private predmet(id: number): string {
    return `${this.koren}/predmeti/${id}`;
  }
}
