import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NacinPrijave, StudentJa } from '../data-access/nalog.models';
import { samoTestNaRacunaru } from '../data-access/racunar.guard';
import { SesijaStudenta } from '../data-access/sesija-studenta';
import type { FazaTesta, TestNaNalogu } from '../data-access/testovi-studenta.models';
import { NEMA_OTVORENOG_TESTA } from '../data-access/testovi-studenta.pravila';
import { TestNaRacunaruPage } from './test-na-racunaru.page';

const K = 'api/public/nalog';

@Component({ template: '<p>strana</p>' })
class Strana {}

const ja = (nacin: NacinPrijave): StudentJa => ({
  indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false, nacin,
});
const test = (testId: number, faza: FazaTesta, trebaKod = false): TestNaNalogu => ({
  testId, naziv: `Test ${testId}`, predmet: 'UPR', datum: '2026-12-09', trajanjeMin: 30, faza, trebaKod, samoRacunar: true,
});

/** Računar u učionici vidi samo test (9.12.2026): čuvar ruta naloga i strana izbora testa `student/test`. */
describe('računar u učionici: samo test', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;
  let sesija: SesijaStudenta;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'student/test', pathMatch: 'full', component: TestNaRacunaruPage },
          { path: 'student/test/:id', component: Strana },
          { path: 'student/predmet/:predmetId/materijal/:fajlId', canActivate: [samoTestNaRacunaru], component: Strana },
          {
            path: 'student',
            canActivateChild: [samoTestNaRacunaru],
            children: [
              { path: 'pocetna', component: Strana },
              { path: 'predmeti', component: Strana },
              { path: 'ja', component: Strana },
            ],
          },
          { path: 'r', component: Strana },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    sesija = TestBed.inject(SesijaStudenta);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
    localStorage.clear();
  });

  const tekst = () => document.body.textContent ?? '';

  describe('čuvar ruta naloga', () => {
    it.each(['/student/predmeti', '/student/pocetna', '/student/ja', '/student/predmet/3/materijal/9'])(
      'RACUNAR: %s vodi na izbor testa',
      async url => {
        sesija.ja.set(ja('RACUNAR'));
        const p = harness.navigateByUrl(url);
        await p.catch(() => undefined);
        expect(router.url).toBe('/student/test');
        http.expectOne(`${K}/testovi`).flush([]);
      },
    );

    it('telefon (KOD) ostaje na svojoj strani', async () => {
      sesija.ja.set(ja('KOD'));
      await harness.navigateByUrl('/student/predmeti');
      expect(router.url).toBe('/student/predmeti');
    });

    it('bez poznatog ja: oznaka računara sa /r vodi na test; telefon (bez oznake) ne pita ništa', async () => {
      await harness.navigateByUrl('/student/predmeti');
      expect(router.url).toBe('/student/predmeti');
      http.expectNone(`${K}/ja`);
      sesija.oznaciRacunar(true);
      await harness.navigateByUrl('/student/pocetna').catch(() => undefined);
      expect(router.url).toBe('/student/test');
      // izbor testa proverava sesiju
      http.expectOne(`${K}/ja`).flush(ja('RACUNAR'));
      http.expectOne(`${K}/testovi`).flush([]);
    });
  });

  describe('izbor testa (nalog/test)', () => {
    it('dva otvorena testa: ulazi samo u onaj sa najmanjim id-jem', async () => {
      sesija.ja.set(ja('RACUNAR'));
      await harness.navigateByUrl('/student/test');
      http.expectOne(`${K}/testovi`).flush([test(12, 'ULAZ'), test(11, 'ULAZ')]);
      await harness.fixture.whenStable();
      expect(router.url).toBe('/student/test/11');
    });

    it('prvi predat: ulazi u drugi; svi predati: poslednji (rezultat i sama odjava)', async () => {
      sesija.ja.set(ja('RACUNAR'));
      await harness.navigateByUrl('/student/test');
      http.expectOne(`${K}/testovi`).flush([test(11, 'PREDATO'), test(12, 'ULAZ')]);
      await harness.fixture.whenStable();
      expect(router.url).toBe('/student/test/12');
      await harness.navigateByUrl('/student/test');
      http.expectOne(`${K}/testovi`).flush([test(11, 'PREDATO'), test(12, 'PREDATO')]);
      await harness.fixture.whenStable();
      expect(router.url).toBe('/student/test/12');
    });

    it('bez otvorenog testa: poruka, pita na 5 s i sam ulazi kad se ulaz otvori', async () => {
      sesija.ja.set(ja('RACUNAR'));
      await harness.navigateByUrl('/student/test');
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      http.expectOne(`${K}/testovi`).flush([]);
      harness.detectChanges();
      expect(document.querySelector('[data-nema-testa]')?.textContent).toContain(NEMA_OTVORENOG_TESTA);
      expect(tekst()).toContain('Ana Kovač');
      // nema tabova ni Početne: samo ime, poruka i „Odjavi se“
      expect(document.querySelector('[data-tab]')).toBeNull();
      expect(document.querySelector('[data-racunar-odjavi]')?.textContent).toContain('Odjavi se');
      vi.advanceTimersByTime(4_999);
      http.expectNone(`${K}/testovi`);
      vi.advanceTimersByTime(1);
      http.expectOne(`${K}/testovi`).flush([]);
      vi.advanceTimersByTime(5_000);
      vi.useRealTimers();
      http.expectOne(`${K}/testovi`).flush([test(11, 'ULAZ')]);
      await harness.fixture.whenStable();
      expect(router.url).toBe('/student/test/11');
    });

    it('telefon (KOD) ide na Početnu, ne bira test, i skida zastarelu oznaku računara', async () => {
      sesija.oznaciRacunar(true);
      await harness.navigateByUrl('/student/test');
      http.expectOne(`${K}/ja`).flush(ja('KOD'));
      await harness.fixture.whenStable();
      http.expectNone(`${K}/testovi`);
      expect(router.url).toBe('/student/pocetna');
      expect(sesija.racunarUPregledacu()).toBe(false);
    });

    it('bez sesije (401): na prijavu računara', async () => {
      await harness.navigateByUrl('/student/test');
      http.expectOne(`${K}/ja`).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
      await harness.fixture.whenStable();
      expect(router.url).toBe('/r');
      expect(sesija.ja()).toBeNull();
    });

    it('„Odjavi se“: odjava ovog računara i nazad na /r', async () => {
      sesija.ja.set(ja('RACUNAR'));
      await harness.navigateByUrl('/student/test');
      http.expectOne(`${K}/testovi`).flush([]);
      harness.detectChanges();
      expect(sesija.racunarUPregledacu()).toBe(true);
      document.querySelector<HTMLButtonElement>('[data-racunar-odjavi]')!.click();
      http.expectOne(r => r.method === 'POST' && r.url === `${K}/odjava`).flush(null);
      await harness.fixture.whenStable();
      expect(router.url).toBe('/r');
      expect(sesija.ja()).toBeNull();
      expect(sesija.racunarUPregledacu()).toBe(false);
    });
  });
});
