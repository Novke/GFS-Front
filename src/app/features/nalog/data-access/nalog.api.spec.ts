import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { NalogApi } from './nalog.api';

/** Indeks u tri dela ide kao par: kanonski indeks i godina upisa. */
const S = { indeks: 'GD12', godina: 2026 };

/** Javni nalog studenta: samo `api/public/nalog/*` i `api/public/lti/povezi*`, svaka greška lokalna (nikad nastavnički snackbar). */
describe('NalogApi', () => {
  let api: NalogApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(NalogApi);
    http = TestBed.inject(HttpTestingController);
  });

  it.each([
    ['posaljiKod', () => api.posaljiKod(S), 'POST', 'api/public/nalog/kod', { indeks: 'GD12', godina: 2026 }],
    ['prijavi', () => api.prijavi(S, '123456'), 'POST', 'api/public/nalog/prijava', { indeks: 'GD12', godina: 2026, kod: '123456' }],
    ['stanje', () => api.stanje(), 'GET', 'api/public/nalog/stanje', null],
    ['ja', () => api.ja(), 'GET', 'api/public/nalog/ja', null],
    ['odjavi', () => api.odjavi(), 'POST', 'api/public/nalog/odjava', null],
    ['odjaviSvuda', () => api.odjaviSvuda(), 'POST', 'api/public/nalog/odjava-svuda', null],
    ['pomoc', () => api.pomoc(S), 'POST', 'api/public/nalog/pomoc', { indeks: 'GD12', godina: 2026 }],
    ['povezivanje', () => api.povezivanje(), 'GET', 'api/public/lti/povezivanje', null],
    ['poveziMoodle', () => api.poveziMoodle(), 'POST', 'api/public/lti/povezi', null],
  ] as const)('%s -> %s %s, LOCAL_ERRORS', (_ime, poziv, metod, url, telo) => {
    (poziv() as Observable<unknown>).subscribe();
    const req = http.expectOne(url);
    expect(req.request.method).toBe(metod);
    expect(req.request.body).toEqual(telo);
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
    req.flush(null);
    http.verify();
  });

  /** „Zapamti me na ovom uređaju” (T21, spec 5.6): ključ `zapamti` ide u telo samo kad je izbor poznat; `racunar: true` je kao ranije. */
  describe('prijavi i zapamti', () => {
    const telo = (poziv: () => Observable<void>): Record<string, unknown> => {
      poziv().subscribe();
      const req = http.expectOne('api/public/nalog/prijava');
      const b = req.request.body as Record<string, unknown>;
      req.flush(null);
      http.verify();
      return b;
    };

    it('bez izbora telo nema ključ zapamti (stari tok i prijava računara)', () => {
      const b = telo(() => api.prijavi(S, '123456'));
      expect('zapamti' in b).toBe(false);
      expect(b).toEqual({ indeks: 'GD12', godina: 2026, kod: '123456' });
    });

    it('zapamti false ide u telo', () => {
      expect(telo(() => api.prijavi(S, '123456', false, false))).toEqual({ indeks: 'GD12', godina: 2026, kod: '123456', zapamti: false });
    });

    it('zapamti true ide u telo', () => {
      expect(telo(() => api.prijavi(S, '123456', false, true))).toEqual({ indeks: 'GD12', godina: 2026, kod: '123456', zapamti: true });
    });

    it('racunar true: telo kao ranije, bez zapamti', () => {
      const b = telo(() => api.prijavi(S, '123456', true));
      expect('zapamti' in b).toBe(false);
      expect(b).toEqual({ indeks: 'GD12', godina: 2026, kod: '123456', racunar: true });
    });
  });
});
