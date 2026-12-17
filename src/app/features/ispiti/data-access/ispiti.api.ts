import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { API_URL } from '../../../core/api/api-url';
import type { OpcijeZahteva } from '../../../core/api/opcije-zahteva';
import {
  DanIspita, IspitDetails, IspitInfo, IzmenaStudentaCmd, KandidatIspita, PripremaTestova, SablonZaIspit, SacuvajIspitCmd, SpisakIspita,
} from './ispiti.models';

/**
 * Zakazivanje ispita, nastavnik (ugovor plana, odeljak 1.3): `api/ispiti/*`, ADMIN. Zahtevi za ulaz (`ispiti/zahtevi*`) su u
 * `core/api/zahtevi-ulaza.api`, jer ih čitaju i konzola testa i Učionica uživo. Greške su 400/409 sa porukom servera.
 */
@Injectable({ providedIn: 'root' })
export class IspitiApi {
  private readonly http = inject(HttpClient);
  private readonly koren = `${API_URL}/ispiti`;

  private k(o: OpcijeZahteva): { context: HttpContext } {
    return { context: new HttpContext().set(LOCAL_ERRORS, o.tiho ?? false) };
  }

  private ispit(id: number): string {
    return `${this.koren}/${id}`;
  }

  /** Šabloni online testa predmeta (nearhivirani), za izbor uz test ispita. */
  sabloni(predmetId: number, o: OpcijeZahteva = {}): Observable<SablonZaIspit[]> {
    const params = new HttpParams().set('predmetId', predmetId).set('arhivirani', false);
    return this.http.get<SablonZaIspit[]>(`${API_URL}/sabloni-testa`, { params, ...this.k(o) });
  }

  /** Najnoviji datum prvi, bez datuma na vrhu. */
  lista(predmetId: number | null, godina: number | null, o: OpcijeZahteva = {}): Observable<IspitInfo[]> {
    let params = new HttpParams();
    if (predmetId !== null) params = params.set('predmetId', predmetId);
    if (godina !== null) params = params.set('godina', godina);
    return this.http.get<IspitInfo[]>(this.koren, { params, ...this.k(o) });
  }

  detalj(id: number, o: OpcijeZahteva = {}): Observable<IspitDetails> {
    return this.http.get<IspitDetails>(this.ispit(id), this.k(o));
  }

  kreiraj(cmd: SacuvajIspitCmd, o: OpcijeZahteva = {}): Observable<IspitDetails> {
    return this.http.post<IspitDetails>(this.koren, cmd, this.k(o));
  }

  izmeni(id: number, cmd: SacuvajIspitCmd, o: OpcijeZahteva = {}): Observable<IspitDetails> {
    return this.http.put<IspitDetails>(this.ispit(id), cmd, this.k(o));
  }

  /** Samo nacrt (409 `Najavljen ispit se ne briše; otkaži ga.`). */
  obrisi(id: number, o: OpcijeZahteva = {}): Observable<void> {
    return this.http.delete<void>(this.ispit(id), this.k(o));
  }

  najavi(id: number, posaljiMejl: boolean, o: OpcijeZahteva = {}): Observable<IspitDetails> {
    return this.http.post<IspitDetails>(`${this.ispit(id)}/najavi`, { posaljiMejl }, this.k(o));
  }

  otkazi(id: number, posaljiMejl: boolean, o: OpcijeZahteva = {}): Observable<IspitDetails> {
    return this.http.post<IspitDetails>(`${this.ispit(id)}/otkazi`, { posaljiMejl }, this.k(o));
  }

  spisak(id: number, o: OpcijeZahteva = {}): Observable<SpisakIspita> {
    return this.http.get<SpisakIspita>(`${this.ispit(id)}/studenti`, this.k(o));
  }

  /** `testIds` `null` = svi testovi ispita. */
  dodajStudenta(id: number, studentId: number, testIds: number[] | null, o: OpcijeZahteva = {}): Observable<SpisakIspita> {
    return this.http.post<SpisakIspita>(`${this.ispit(id)}/studenti`, { studentId, testIds }, this.k(o));
  }

  /** Smena (`null` = bez smene) i izabrani testovi; posle objave rasporeda `posaljiMejl` javlja samo tom studentu. */
  izmeniStudenta(id: number, studentId: number, cmd: IzmenaStudentaCmd, o: OpcijeZahteva = {}): Observable<SpisakIspita> {
    return this.http.put<SpisakIspita>(`${this.ispit(id)}/studenti/${studentId}`, cmd, this.k(o));
  }

  ukloniStudenta(id: number, studentId: number, o: OpcijeZahteva = {}): Observable<SpisakIspita> {
    return this.http.delete<SpisakIspita>(`${this.ispit(id)}/studenti/${studentId}`, this.k(o));
  }

  /** Ko sme na ispit, a nije na spisku. */
  kandidati(id: number, o: OpcijeZahteva = {}): Observable<KandidatIspita[]> {
    return this.http.get<KandidatIspita[]>(`${this.ispit(id)}/kandidati`, this.k(o));
  }

  /** Nasumično i ravnomerno po smenama; 409 posle objave ili kad kapacitet ne staje. */
  rasporedi(id: number, o: OpcijeZahteva = {}): Observable<SpisakIspita> {
    return this.http.post<SpisakIspita>(`${this.ispit(id)}/rasporedi`, null, this.k(o));
  }

  objaviRaspored(id: number, posaljiMejl: boolean, o: OpcijeZahteva = {}): Observable<SpisakIspita> {
    return this.http.post<SpisakIspita>(`${this.ispit(id)}/objavi-raspored`, { posaljiMejl }, this.k(o));
  }

  /** Idempotentno: pravi samo testove koji fale. */
  pripremiTestove(id: number, o: OpcijeZahteva = {}): Observable<PripremaTestova> {
    return this.http.post<PripremaTestova>(`${this.ispit(id)}/pripremi-testove`, null, this.k(o));
  }

  dan(id: number, o: OpcijeZahteva = {}): Observable<DanIspita> {
    return this.http.get<DanIspita>(`${this.ispit(id)}/dan`, this.k(o));
  }

  otvoriUlaz(id: number, smenaId: number, ulazniKod: boolean, o: OpcijeZahteva = {}): Observable<DanIspita> {
    return this.http.post<DanIspita>(`${this.ispit(id)}/smene/${smenaId}/otvori-ulaz`, { ulazniKod }, this.k(o));
  }
}
