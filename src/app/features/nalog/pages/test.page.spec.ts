import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { FazaTesta, PolaganjeStudenta, TestNaNalogu } from '../data-access/testovi-studenta.models';
import { TestPage } from './test.page';

const K = 'api/public/nalog';

@Component({ template: '<p>strana</p>' })
class Strana {}

function polaganje(d: Partial<PolaganjeStudenta> = {}): PolaganjeStudenta {
  return {
    testId: 11, naziv: 'Teorija', predmet: 'UPR', faza: 'ULAZ', ime: 'Ana', prezime: 'Kovač', indeks: 'GD5', grupaTesta: 'A',
    rokMs: null, serverVremeMs: Date.now(), maxPoena: 20, zadaci: [], predato: null, racunar: true,
    potvrdaIdentiteta: false, identitetPotvrdjen: false, rezultatDostupan: false, sledeci: null,
    ...d,
  } as PolaganjeStudenta;
}
const naSpisku = (testId: number, faza: FazaTesta = 'ULAZ', trebaKod = false): TestNaNalogu => ({
  testId, naziv: `Test ${testId}`, predmet: 'UPR', datum: '2026-12-09', trajanjeMin: 30, faza, trebaKod, samoRacunar: true,
});

/**
 * Strana testa na računaru u učionici (9.12.2026): sama ulazi u test (konzola odmah vidi studenta), posle predaje nudi
 * „Sledeći test: …“ i prelazi na njega, a sama odjava ne kreće dok sledi još jedan test.
 */
describe('TestPage na računaru', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'nalog/test/:id', component: TestPage },
          { path: 'nalog', component: Strana },
          { path: 'r', component: Strana },
        ], withComponentInputBinding()),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  async function otvori(id: number, p: PolaganjeStudenta): Promise<void> {
    await harness.navigateByUrl(`/nalog/test/${id}`);
    http.expectOne(`${K}/testovi/${id}`).flush(p);
    harness.detectChanges();
  }

  it('računar ulazi sam jednom, bez koda: konzola odmah vidi studenta', async () => {
    await otvori(11, polaganje());
    http.expectOne(`${K}/testovi`).flush([naSpisku(11), naSpisku(12)]);
    const ulaz = http.expectOne(r => r.method === 'POST' && r.url === `${K}/testovi/11/ulaz`);
    expect(ulaz.request.body).toEqual({ kod: null, preuzmi: false });
    ulaz.flush(polaganje({ faza: 'CEKANJE' }));
    harness.detectChanges();
    expect(document.querySelector('[data-cekaonica]')).not.toBeNull();
    // drugi test se ne dira (ulaz pokreće studentov sat)
    http.expectNone(`${K}/testovi/12/ulaz`);
  });

  it('telefon ne ulazi sam', async () => {
    await otvori(11, polaganje({ racunar: false }));
    http.expectOne(`${K}/testovi`).flush([naSpisku(11)]);
    http.expectNone(`${K}/testovi/11/ulaz`);
    expect(document.querySelector('[data-udji]')).not.toBeNull();
  });

  it('ulazni kod sa table: računar čeka da ga student ukuca', async () => {
    await otvori(11, polaganje());
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'ULAZ', true)]);
    harness.detectChanges();
    http.expectNone(`${K}/testovi/11/ulaz`);
    expect(document.querySelector('[data-kod]')).not.toBeNull();
  });

  it('posle predaje: „Sledeći test: …“ i sam prelaz na njega kad mu je ulaz otvoren', async () => {
    await otvori(11, polaganje({
      faza: 'PREDATO', predato: '2026-12-09T10:20:00', sledeci: { testId: 12, naziv: 'Zadaci', ulazOtvoren: true },
    }));
    expect(document.querySelector('[data-sledeci-test]')?.textContent).toContain('Sledeći test: Zadaci');
    expect(document.querySelector('[data-sama-odjava]')).toBeNull();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/nalog/test/12');
    http.expectOne(`${K}/testovi/12`).flush(polaganje({ testId: 12, naziv: 'Zadaci' }));
    harness.detectChanges();
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'PREDATO'), naSpisku(12)]);
    http.expectOne(r => r.method === 'POST' && r.url === `${K}/testovi/12/ulaz`).flush(polaganje({ testId: 12, faza: 'U_TOKU' }));
  });

  it('sledeći test čeka ulaz: poruka „Sledi …“, sama odjava ne kreće; bez sledećeg kreće', async () => {
    await otvori(11, polaganje({
      faza: 'PREDATO', predato: '2026-12-09T10:20:00', sledeci: { testId: 12, naziv: 'Zadaci', ulazOtvoren: false },
    }));
    expect(document.querySelector('[data-sledeci]')?.textContent).toContain('Sledi: Zadaci');
    expect(document.querySelector('[data-sledeci-test]')).toBeNull();
    expect(document.querySelector('[data-sama-odjava]')).toBeNull();
    expect(router.url).toBe('/nalog/test/11');
    await harness.navigateByUrl('/nalog/test/13');
    http.expectOne(`${K}/testovi/13`).flush(polaganje({ testId: 13, faza: 'PREDATO', predato: '2026-12-09T11:00:00' }));
    harness.detectChanges();
    expect(document.querySelector('[data-sama-odjava]')?.textContent).toContain('sam odjavljuje');
  });
});
