import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { TestoviStudentaApi } from './testovi-studenta.api';

/** Rezultat testa: znak `?pregled=1` šalje samo namerno otvorena strana rezultata (spec podataka o učenju 4.1). */
describe('TestoviStudentaApi.rezultat', () => {
  let api: TestoviStudentaApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(TestoviStudentaApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('rezultat sa pregled dodaje ?pregled=1', () => {
    api.rezultat(11, true).subscribe();
    const req = http.expectOne('api/public/nalog/testovi/11/rezultat?pregled=1');
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
    req.flush(null);
  });

  it('rezultat bez pregled (prikaz posle predaje, osvežavanje) nema parametar', () => {
    api.rezultat(11).subscribe();
    const req = http.expectOne('api/public/nalog/testovi/11/rezultat');
    expect(req.request.params.has('pregled')).toBe(false);
    req.flush(null);
  });
});
