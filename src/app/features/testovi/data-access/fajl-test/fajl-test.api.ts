import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { LOCAL_ERRORS } from '../../../../core/api/api-error';
import { API_URL } from '../../../../core/api/api-url';
import type { OpcijeZahteva } from '../../../../core/api/opcije-zahteva';
import { preuzetFajl, PreuzetFajl } from '../../../../shared/util/preuzimanje';
import type { KonzolaTesta, OnlineTest } from '../online.models';
import {
  BezPecata, FajlZadatakDetails, FajlZadatakInfo, GrupnaOcenaCmd, IzvestajProvere, NoviFajlTestCmd, OdgovorNaZalbuCmd, PregledFajlTesta,
  PreocenaCmd, PreocenaFajlTesta, PrimerakFajlTesta, RucnaOcenaCmd, UvozFajlZadatka,
} from './fajl-test.models';

/** Zadaci sa fajlom (`fajl-zadaci`) i test sa fajlom (`test/fajl`, `test/{id}/fajl/*`), nastavnik (spec 9.1). */
@Injectable({ providedIn: 'root' })
export class FajlTestApi {
  private readonly http = inject(HttpClient);
  private readonly zadaciUrl = `${API_URL}/fajl-zadaci`;

  private k(o: OpcijeZahteva): { context: HttpContext } {
    return { context: new HttpContext().set(LOCAL_ERRORS, o.tiho ?? false) };
  }

  private test(id: number): string {
    return `${API_URL}/test/${id}/fajl`;
  }

  // ------------------------------------------------------------------------------------------------ zadaci

  /** `null`: zadaci svih predmeta. */
  zadaci(predmetId: number | null, o: OpcijeZahteva = {}): Observable<FajlZadatakInfo[]> {
    const params = predmetId === null ? new HttpParams() : new HttpParams().set('predmetId', predmetId);
    return this.http.get<FajlZadatakInfo[]>(this.zadaciUrl, { params, ...this.k(o) });
  }

  zadatak(id: number, o: OpcijeZahteva = {}): Observable<FajlZadatakDetails> {
    return this.http.get<FajlZadatakDetails>(`${this.zadaciUrl}/${id}`, this.k(o));
  }

  uvezi(predmetId: number, definicija: File, pocetni: File, resenje: File | null, o: OpcijeZahteva = {}): Observable<UvozFajlZadatka> {
    const telo = saDefinicijom(definicija, resenje);
    telo.append('predmetId', String(predmetId));
    telo.append('pocetni', pocetni);
    return this.http.post<UvozFajlZadatka>(this.zadaciUrl, telo, this.k(o));
  }

  izmeni(id: number, definicija: File, resenje: File | null, o: OpcijeZahteva = {}): Observable<UvozFajlZadatka> {
    return this.http.put<UvozFajlZadatka>(`${this.zadaciUrl}/${id}`, saDefinicijom(definicija, resenje), this.k(o));
  }

  zameniPocetni(id: number, fajl: File, o: OpcijeZahteva = {}): Observable<FajlZadatakDetails> {
    return this.http.put<FajlZadatakDetails>(`${this.zadaciUrl}/${id}/pocetni`, saFajlom(fajl), this.k(o));
  }

  pocetni(id: number): Observable<PreuzetFajl> {
    return this.blob(`${this.zadaciUrl}/${id}/pocetni`, 'pocetni.docx');
  }

  /** Isti izveštaj kao u pregledu; ništa se ne čuva. */
  proba(id: number, fajl: File, o: OpcijeZahteva = {}): Observable<IzvestajProvere> {
    return this.http.post<IzvestajProvere>(`${this.zadaciUrl}/${id}/proba`, saFajlom(fajl), this.k(o));
  }

  /** Zadatak koji neki test koristi se arhivira, inače briše. */
  obrisi(id: number, o: OpcijeZahteva = {}): Observable<void> {
    return this.http.delete<void>(`${this.zadaciUrl}/${id}`, this.k(o));
  }

  // ------------------------------------------------------------------------------------------------ test

  napravi(cmd: NoviFajlTestCmd, o: OpcijeZahteva = {}): Observable<OnlineTest> {
    return this.http.post<OnlineTest>(`${API_URL}/test/fajl`, cmd, this.k(o));
  }

  podesavanja(testId: number, bezPecata: BezPecata, o: OpcijeZahteva = {}): Observable<OnlineTest> {
    return this.http.patch<OnlineTest>(`${this.test(testId)}/podesavanja`, { bezPecata }, this.k(o));
  }

  bezPecata(testId: number, primerakId: number, dozvoljeno: boolean, o: OpcijeZahteva = {}): Observable<KonzolaTesta> {
    return this.http.patch<KonzolaTesta>(`${this.test(testId)}/primerci/${primerakId}/bez-pecata`, { dozvoljeno }, this.k(o));
  }

  otpremiUmesto(testId: number, primerakId: number, fajl: File, o: OpcijeZahteva = {}): Observable<PrimerakFajlTesta> {
    return this.http.post<PrimerakFajlTesta>(`${this.test(testId)}/primerci/${primerakId}/fajl`, saFajlom(fajl), this.k(o));
  }

  // ------------------------------------------------------------------------------------------------ pregled

  pregled(testId: number, o: OpcijeZahteva = {}): Observable<PregledFajlTesta> {
    return this.http.get<PregledFajlTesta>(`${this.test(testId)}/pregled`, this.k(o));
  }

  primerak(testId: number, primerakId: number, o: OpcijeZahteva = {}): Observable<PrimerakFajlTesta> {
    return this.http.get<PrimerakFajlTesta>(`${this.test(testId)}/primerci/${primerakId}`, this.k(o));
  }

  fajl(testId: number, primerakId: number, fajlId: number, naziv: string): Observable<PreuzetFajl> {
    return this.blob(`${this.test(testId)}/primerci/${primerakId}/fajlovi/${fajlId}`, naziv);
  }

  oceni(testId: number, primerakId: number, rb: number, cmd: RucnaOcenaCmd, o: OpcijeZahteva = {}): Observable<PrimerakFajlTesta> {
    return this.http.put<PrimerakFajlTesta>(`${this.test(testId)}/primerci/${primerakId}/zahtevi/${rb}`, cmd, this.k(o));
  }

  oceniGrupu(testId: number, rb: number, cmd: GrupnaOcenaCmd, o: OpcijeZahteva = {}): Observable<PregledFajlTesta> {
    return this.http.put<PregledFajlTesta>(`${this.test(testId)}/zahtevi/${rb}/grupa`, cmd, this.k(o));
  }

  odgovoriNaZalbu(testId: number, zalbaId: number, cmd: OdgovorNaZalbuCmd, o: OpcijeZahteva = {}): Observable<PrimerakFajlTesta> {
    return this.http.post<PrimerakFajlTesta>(`${this.test(testId)}/zalbe/${zalbaId}/odgovor`, cmd, this.k(o));
  }

  oceniPonovo(testId: number, cmd: PreocenaCmd, o: OpcijeZahteva = {}): Observable<PreocenaFajlTesta> {
    return this.http.post<PreocenaFajlTesta>(`${this.test(testId)}/oceni-ponovo`, cmd, this.k(o));
  }

  private blob(url: string, zamena: string): Observable<PreuzetFajl> {
    return this.http.get(url, { responseType: 'blob', observe: 'response', ...this.k({ tiho: true }) }).pipe(map(r => preuzetFajl(r, zamena)));
  }
}

function saFajlom(fajl: File): FormData {
  const telo = new FormData();
  telo.append('fajl', fajl);
  return telo;
}

/** Definicija ide kao JSON deo i kad joj je pregledač dao drugi tip (Windows često ne zna `.json`). */
function saDefinicijom(definicija: File, resenje: File | null): FormData {
  const telo = new FormData();
  telo.append('definicija', new Blob([definicija], { type: 'application/json' }), 'definicija.json');
  if (resenje) telo.append('resenje', resenje);
  return telo;
}
