import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { ObavestenjaApi } from './obavestenja.api';

const CMD = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: 'P256', auth: 'AUTH' };

/**
 * Zvono i push studenta: samo `api/public/nalog/*`, greške lokalne. Podaci o učenju (spec 4.1): tiho usklađivanje
 * pretplate pri učitavanju nosi `?sinhronizacija=1`, studentov dodir („Uključi“, „Isključi“) ne nosi ništa.
 */
describe('ObavestenjaApi', () => {
  let api: ObavestenjaApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ObavestenjaApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each([
    ['zvono', () => api.zvono(), 'GET', 'api/public/nalog/obavestenja', null],
    ['otvoreno', () => api.otvoreno(), 'POST', 'api/public/nalog/obavestenja/otvoreno', null],
    ['stanje', () => api.stanje(), 'GET', 'api/public/nalog/push', null],
    ['pretplati (dodir)', () => api.pretplati(CMD), 'PUT', 'api/public/nalog/push', CMD],
    ['pretplati (dodir, false)', () => api.pretplati(CMD, false), 'PUT', 'api/public/nalog/push', CMD],
    ['pretplati (tiho usklađivanje)', () => api.pretplati(CMD, true), 'PUT', 'api/public/nalog/push?sinhronizacija=1', CMD],
    ['odjavi (dodir)', () => api.odjavi(), 'DELETE', 'api/public/nalog/push', null],
    ['odjavi (dodir, false)', () => api.odjavi(false), 'DELETE', 'api/public/nalog/push', null],
    ['odjavi (tiho usklađivanje)', () => api.odjavi(true), 'DELETE', 'api/public/nalog/push?sinhronizacija=1', null],
    ['proba', () => api.proba(), 'POST', 'api/public/nalog/push/proba', null],
  ] as const)('%s: %s %s', (_ime, poziv, metod, url, telo) => {
    (poziv() as Observable<unknown>).subscribe();
    const req = http.expectOne(r => r.urlWithParams === url);
    expect(req.request.method).toBe(metod);
    expect(req.request.body).toEqual(telo);
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
    req.flush(null);
  });
});
