import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { OnlineTestoviApi } from './online-testovi.api';
import type { DetaljiPrimerka, KonzolaTesta, PostavljenoMesto } from './online.models';

describe('OnlineTestoviApi: mesto i detalji primerka', () => {
  let http: HttpTestingController;
  let api: OnlineTestoviApi;

  const konzola = { testId: 5, studenti: [] } as unknown as KonzolaTesta;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(OnlineTestoviApi);
  });

  afterEach(() => http.verify());

  it('postaviMesto: PUT api/test/5/online/primerci/41/mesto sa telom', () => {
    const rez = vi.fn();
    api.postaviMesto(5, 41, { ucionicaId: 1, red: 2, kolona: 3, potvrdi: true }).subscribe(rez);
    const req = http.expectOne('api/test/5/online/primerci/41/mesto');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ ucionicaId: 1, red: 2, kolona: 3, potvrdi: true });
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(false);
    const odgovor: PostavljenoMesto = { konzola, potvrda: { greska: 'Student još nije ušao u test.' } };
    req.flush(odgovor);
    expect(rez).toHaveBeenCalledWith(odgovor);
  });

  it('ukloniMesto: DELETE api/test/5/online/primerci/41/mesto vraća konzolu', () => {
    const rez = vi.fn();
    api.ukloniMesto(5, 41).subscribe(rez);
    const req = http.expectOne('api/test/5/online/primerci/41/mesto');
    expect(req.request.method).toBe('DELETE');
    req.flush(konzola);
    expect(rez).toHaveBeenCalledWith(konzola);
  });

  it('detaljiPrimerka(5, 41, {tiho: true}): GET …/41/detalji sa LOCAL_ERRORS', () => {
    const rez = vi.fn();
    api.detaljiPrimerka(5, 41, { tiho: true }).subscribe(rez);
    const req = http.expectOne('api/test/5/online/primerci/41/detalji');
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
    const detalji: DetaljiPrimerka = {
      primerakId: 41, usao: '2026-12-09T10:12:04', predato: null, nacinPredaje: null,
      uredjaj: { nacin: 'RACUNAR', opis: 'Chrome na Windowsu', racunar: { ucionicaId: 1, ucionica: 'Glavna učionica', red: 2, kolona: 3 } },
      dogadjaji: [{ vreme: '2026-12-09T11:31:07.412', vrsta: 'NAPUSTIO', detalj: null }],
    };
    req.flush(detalji);
    expect(rez).toHaveBeenCalledWith(detalji);
  });

  it('postaviMesto i ukloniMesto tiho: LOCAL_ERRORS', () => {
    const greska = { error: () => undefined };
    api.postaviMesto(5, 41, { ucionicaId: 1, red: 2, kolona: 3 }, { tiho: true }).subscribe(greska);
    api.ukloniMesto(5, 41, { tiho: true }).subscribe(greska);
    const zahtevi = http.match('api/test/5/online/primerci/41/mesto');
    expect(zahtevi.map(r => r.request.method)).toEqual(['PUT', 'DELETE']);
    for (const req of zahtevi) {
      expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
      req.flush({ reason: 'Mesto se upravo menja; pokušaj ponovo.' }, { status: 409, statusText: 'Conflict' });
    }
  });
});
