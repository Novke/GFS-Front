import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { LOCAL_ERRORS } from './api-error';
import { API_URL } from './api-url';

/**
 * Zahtev za ulaz van smene (spec zakazivanja ispita, odeljak 6; ugovor plana 1.3): student je na računaru u smeni koja nije njegova
 * (ili nije na spisku) i čeka nastavnika. Ogleda backend `ZahtevUlaza`; vremena smena `HH:mm`, `kreirano`/`resen` ISO bez zone.
 */
export interface ZahtevUlaza {
  id: number;
  ispitId: number;
  ispitNaziv: string;
  studentId: number;
  ime: string;
  prezime: string;
  indeks: string;
  naSpisku: boolean;
  /** Smena u koju je student raspoređen (`11:40`), `null` = nije na spisku ili nema smenu. */
  smenaStudenta: string | null;
  trenutnaSmenaId: number;
  trenutnaSmena: string;
  /** `ZATVOREN` = student više nema šta da čeka (ili je ispit otkazan); traka prikazuje samo `CEKA`. */
  stanje: 'CEKA' | 'PUSTEN' | 'ODBIJEN' | 'ZATVOREN';
  kreirano: string;
  resen: string | null;
}

/** Test ispita za izbor pri „Pusti“ studenta koji nije na spisku. */
export interface TestZaUlaz { id: number; naziv: string }

/**
 * Zahtevi za ulaz (ADMIN, `api/ispiti/zahtevi*`). U `core`, jer ih prikazuju konzola online testa, Učionica uživo i ekran ispita
 * (zajednička traka `shared/ui/zahtevi-ulaza`). Sve tiho: traka sama javlja grešku.
 */
@Injectable({ providedIn: 'root' })
export class ZahteviUlazaApi {
  private readonly http = inject(HttpClient);
  private readonly tiho = { context: new HttpContext().set(LOCAL_ERRORS, true) };
  private readonly koren = `${API_URL}/ispiti`;

  /** Svi koji danas čekaju, najstariji prvi. */
  zahtevi(): Observable<ZahtevUlaza[]> {
    return this.http.get<ZahtevUlaza[]>(`${this.koren}/zahtevi`, this.tiho);
  }

  /**
   * „Pusti u ovu smenu“. `testIds` samo za studenta van spiska (dopuna ugovora: izbor testova ispita); za studenta sa spiska bez
   * tela. 409 `Zahtev je već rešen.` ili `Student je već radio test ovog ispita.`
   */
  pusti(id: number, testIds: number[] | null): Observable<ZahtevUlaza> {
    return this.http.post<ZahtevUlaza>(`${this.koren}/zahtevi/${id}/pusti`, testIds ? { testIds } : null, this.tiho);
  }

  odbij(id: number): Observable<ZahtevUlaza> {
    return this.http.post<ZahtevUlaza>(`${this.koren}/zahtevi/${id}/odbij`, null, this.tiho);
  }

  /** Testovi ispita (iz `GET ispiti/{id}`), za izbor pri puštanju studenta van spiska. */
  testoviIspita(ispitId: number): Observable<TestZaUlaz[]> {
    return this.http.get<{ testovi?: { id: number; tipTesta: { naziv: string } }[] }>(`${this.koren}/${ispitId}`, this.tiho)
      .pipe(map(d => (d.testovi ?? []).map(t => ({ id: t.id, naziv: t.tipTesta.naziv }))));
  }
}
