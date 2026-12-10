import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import { PortalApi } from './portal.api';

/** Nalog studenta, faze 2 i 3: samo `api/public/nalog/*`, svaka greška lokalna (nikad nastavnički snackbar). */
describe('PortalApi', () => {
  let api: PortalApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(PortalApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it.each([
    ['predmeti', () => api.predmeti(), 'GET', 'api/public/nalog/predmeti', null],
    ['prisustvo', () => api.prisustvo(3), 'GET', 'api/public/nalog/predmeti/3/prisustvo', null],
    ['vezbanje', () => api.vezbanje(3), 'GET', 'api/public/nalog/predmeti/3/vezbanje', null],
    ['mojiZadaci', () => api.mojiZadaci(3), 'GET', 'api/public/nalog/predmeti/3/moji-zadaci', null],
    ['prezentacije', () => api.prezentacije(3), 'GET', 'api/public/nalog/predmeti/3/prezentacije', null],
    ['fajlovi', () => api.fajlovi(3), 'GET', 'api/public/nalog/predmeti/3/fajlovi', null],
    ['posaljiFajlMejlom', () => api.posaljiFajlMejlom(5), 'POST', 'api/public/nalog/fajlovi/5/mejl', null],
    ['ocena', () => api.ocena(3), 'GET', 'api/public/nalog/predmeti/3/ocena', null],
    ['pregled', () => api.pregled(9), 'GET', 'api/public/nalog/prezentacije/9', null],
    ['noviZadatak', () => api.noviZadatak(5, 2, false, 'NIVO'), 'POST', 'api/public/nalog/vezbanje', { tipId: 5, nivo: 2, razlog: 'NIVO' }],
    ['noviZadatak svi nivoi', () => api.noviZadatak(5, null, false, 'PRVI'), 'POST', 'api/public/nalog/vezbanje',
      { tipId: 5, nivo: null, razlog: 'PRVI' }],
    ['noviZadatak "Novi zadatak"', () => api.noviZadatak(5, null, true, 'NOVI'), 'POST', 'api/public/nalog/vezbanje',
      { tipId: 5, nivo: null, novi: true, razlog: 'NOVI' }],
    ['podesavanja', () => api.podesavanja(), 'GET', 'api/public/nalog/podesavanja', null],
    ['sacuvajPodesavanja', () => api.sacuvajPodesavanja({ mejlOtkazanCas: false }), 'PUT', 'api/public/nalog/podesavanja',
      { mejlOtkazanCas: false }],
    ['provera', () => api.provera(77, { a: '12', b: [3] }), 'POST', 'api/public/nalog/vezbanje/77/provera', { polja: { a: '12', b: [3] } }],
    ['resenje', () => api.resenje(77), 'POST', 'api/public/nalog/vezbanje/77/resenje', null],
  ] as const)('%s -> %s %s, LOCAL_ERRORS', (_ime, poziv, metod, url, telo) => {
    (poziv() as Observable<unknown>).subscribe();
    const req = http.expectOne(url);
    expect(req.request.method).toBe(metod);
    expect(req.request.body).toEqual(telo);
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
    expect(req.request.url.startsWith('api/public/nalog/')).toBe(true);
    req.flush(null);
  });

  it('noviZadatak šalje razlog PRVI/NIVO/NOVI (spec podataka o učenju 4.3)', () => {
    const tela: unknown[] = [];
    api.noviZadatak(5, null, false, 'PRVI').subscribe();
    api.noviZadatak(5, 2, false, 'NIVO').subscribe();
    api.noviZadatak(5, 2, true, 'NOVI').subscribe();
    for (const req of http.match('api/public/nalog/vezbanje')) {
      tela.push(req.request.body);
      req.flush(null);
    }
    expect(tela).toEqual([
      { tipId: 5, nivo: null, razlog: 'PRVI' },
      { tipId: 5, nivo: 2, razlog: 'NIVO' },
      { tipId: 5, nivo: 2, novi: true, razlog: 'NOVI' },
    ]);
  });

  it('fajlovi: 404 (stari backend) je prazan spisak, ostale greške idu dalje', () => {
    let rezultat: unknown = 'nije stiglo';
    api.fajlovi(3).subscribe(r => (rezultat = r));
    http.expectOne('api/public/nalog/predmeti/3/fajlovi').flush({ reason: 'Nije pronađeno.' }, { status: 404, statusText: 'Not Found' });
    expect(rezultat).toEqual([]);

    let status = 0;
    api.fajlovi(3).subscribe({ error: (e: { status: number }) => (status = e.status) });
    http.expectOne('api/public/nalog/predmeti/3/fajlovi').flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(status).toBe(401);
  });
});
