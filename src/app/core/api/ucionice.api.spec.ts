import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from './api-error';
import { UcioniceApi } from './ucionice.api';
import type { RacunarInfo, UcionicaCmd, UcionicaInfo } from './ucionice.models';

describe('UcioniceApi', () => {
  let http: HttpTestingController;
  let api: UcioniceApi;

  const glavna: UcionicaInfo = { id: 3, naziv: 'Glavna učionica', redovi: 5, kolone: 3, glavna: true, racunara: 2 };
  const cmd: UcionicaCmd = { naziv: 'Laboratorija', redovi: 4, kolone: 6 };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(UcioniceApi);
  });

  afterEach(() => http.verify());

  it('spisak: GET api/ucionice', () => {
    const rez = vi.fn();
    api.spisak().subscribe(rez);
    const req = http.expectOne('api/ucionice');
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(false);
    req.flush([glavna]);
    expect(rez).toHaveBeenCalledWith([glavna]);
  });

  it('napravi: POST api/ucionice sa telom', () => {
    const rez = vi.fn();
    api.napravi(cmd).subscribe(rez);
    const req = http.expectOne('api/ucionice');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(cmd);
    const nova: UcionicaInfo = { id: 4, naziv: 'Laboratorija', redovi: 4, kolone: 6, glavna: false, racunara: 0 };
    req.flush(nova);
    expect(rez).toHaveBeenCalledWith(nova);
  });

  it('izmeni: PUT api/ucionice/3 sa celim telom', () => {
    api.izmeni(3, cmd).subscribe();
    const req = http.expectOne('api/ucionice/3');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(cmd);
    req.flush(glavna);
  });

  it('obrisi: DELETE api/ucionice/3', () => {
    const rez = vi.fn();
    api.obrisi(3).subscribe({ complete: rez });
    const req = http.expectOne('api/ucionice/3');
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toBeNull();
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(rez).toHaveBeenCalled();
  });

  it('racunari: GET api/ucionice/3/racunari', () => {
    const rez = vi.fn();
    api.racunari(3).subscribe(rez);
    const req = http.expectOne('api/ucionice/3/racunari');
    expect(req.request.method).toBe('GET');
    const r: RacunarInfo = {
      id: 9, red: 2, kolona: 3, opis: 'Chrome na Windowsu', naucio: '2026-12-09T10:12:04.123', poslednjiPut: '2026-12-09T11:40:00',
    };
    req.flush([r]);
    expect(rez).toHaveBeenCalledWith([r]);
  });

  it('zaboravi(3, 9): DELETE api/ucionice/3/racunari/9', () => {
    api.zaboravi(3, 9).subscribe();
    const req = http.expectOne('api/ucionice/3/racunari/9');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('tiho: greška ne ide u snackbar (LOCAL_ERRORS) na svakom metodu', () => {
    const greska = { error: () => undefined };
    api.spisak({ tiho: true }).subscribe(greska);
    api.napravi(cmd, { tiho: true }).subscribe(greska);
    api.izmeni(3, cmd, { tiho: true }).subscribe(greska);
    api.obrisi(3, { tiho: true }).subscribe(greska);
    api.racunari(3, { tiho: true }).subscribe(greska);
    api.zaboravi(3, 9, { tiho: true }).subscribe(greska);
    const zahtevi = [
      ...http.match('api/ucionice'),
      ...http.match('api/ucionice/3'),
      ...http.match('api/ucionice/3/racunari'),
      ...http.match('api/ucionice/3/racunari/9'),
    ];
    expect(zahtevi.length).toBe(6);
    for (const req of zahtevi) {
      expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
      req.flush({ reason: 'Učionica ne postoji.' }, { status: 404, statusText: 'Not Found' });
    }
  });
});
