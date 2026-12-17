import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SesijaStudenta } from '../data-access/sesija-studenta';
import type { StudentJa } from '../data-access/nalog.models';
import { KLJUC_DANA_APLIKACIJE, zaboraviUcitavanjeZaTest } from '../data-access/ucenje/dogadjaji-naloga';
import { UcenjeApi } from '../data-access/ucenje/ucenje.api';
import { NalogTabovi, tabIzUrla } from './tabovi.page';

const CAS = 'api/public/nalog/cas';
/** Zvono u zaglavlju (`ZvonoNaloga`, svoj spec) pita samo za sebe; ovde se prazno odgovara na kraju testa. */
const ZVONO = 'api/public/nalog/obavestenja';

@Component({ template: '<h2>strana</h2>' })
class Strana {}

const NA_CASU = {
  predavanje: { id: 17, predmet: 'Uvod', datum: '2026-10-29', rb: 3, tema: null, zavrseno: false },
  cekiranU: '2026-10-29T10:00:00',
  izvodjenje: { kod: '123456', naziv: 'Petlje' },
};

/** Ljuska tabova (spec studentskog dela 12.1): tabovi, trake "Prezentacija je počela" i "Predavanje je u toku", ritam upita. */
describe('NalogTabovi', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  /** Podaci o učenju (spec 4.1): događaji aplikacije idu kroz `UcenjeApi.javiDogadjaj` (fetch keepalive), ovde lažni. */
  let ucenje: { javiDogadjaj: ReturnType<typeof vi.fn> };

  const el = () => harness.routeNativeElement!.closest('app-nalog-tabovi') ?? document.querySelector('app-nalog-tabovi')!;
  const traka = () => document.querySelector('[data-traka]');
  const trakaUToku = () => document.querySelector('[data-traka-u-toku]');
  const tacka = () => document.querySelector('nav.tabovi a[data-tab="cas"] [data-tacka]');
  const aktivan = () => document.querySelector('nav.tabovi a[aria-current="page"]')?.getAttribute('data-tab');

  beforeEach(async () => {
    zaboraviUcitavanjeZaTest();
    localStorage.removeItem(KLJUC_DANA_APLIKACIJE);
    ucenje = { javiDogadjaj: vi.fn(async () => true) };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UcenjeApi, useValue: ucenje },
        provideRouter([
          {
            path: 'student',
            component: NalogTabovi,
            children: [
              { path: 'pocetna', component: Strana },
              { path: 'cas', component: Strana },
              { path: 'predmeti', component: Strana },
              { path: 'ja', component: Strana },
              { path: ':predmet/:odeljak', component: Strana },
            ],
          },
          { path: 'uzivo/:kod', component: Strana },
          { path: 'student/test', component: Strana },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    vi.useRealTimers();
    http.match(ZVONO).forEach(r => r.flush({ novo: false, stavke: [] }));
    http.verify();
    vi.unstubAllGlobals();
    localStorage.removeItem(KLJUC_DANA_APLIKACIJE);
    zaboraviUcitavanjeZaTest();
  });

  /** Instalirana aplikacija (`display-mode: standalone`); jsdom nema `matchMedia`, pa je bez ovoga obična kartica. */
  const uAplikaciji = () =>
    vi.stubGlobal('matchMedia', (upit: string) => ({ matches: upit === '(display-mode: standalone)', media: upit }));
  const prijavljen = async () => {
    http.expectOne(ZVONO).flush({ novo: false, stavke: [] });
    await harness.fixture.whenStable();
  };

  it.each([
    ['/student/cas', 'cas'],
    ['/student/cas/abc.def', 'cas'],
    ['/student/predmeti', 'predmeti'],
    ['/student/uupr/istorija', 'predmeti'],
    ['/student/3', 'predmeti'],
    ['/student/prezentacija/7', 'predmeti'],
    ['/student/uupr/vezbanje/5?nivo=2', 'predmeti'],
    ['/student/uupr/materijal/9', 'predmeti'],
    ['/nalog/cas', 'cas'],
    ['/student/ja', 'ja'],
    ['/student/pocetna', 'pocetna'],
    ['/student/pocetna?x=1', 'pocetna'],
  ] as const)('tabIzUrla(%s) = %s', (url, tab) => {
    expect(tabIzUrla(url)).toBe(tab);
  });

  it('tab Čas: ljuska ne pita server i nema trake (Čas pita sam)', async () => {
    await harness.navigateByUrl('/student/cas');
    http.expectNone(CAS);
    expect(aktivan()).toBe('cas');
    expect(traka()).toBeNull();
    expect([...el().querySelectorAll('nav.tabovi a')].map(a => a.getAttribute('data-tab'))).toEqual(['pocetna', 'cas', 'predmeti', 'ja']);
    expect(tacka()).toBeNull();
    // zvono je u ljusci na svakom tabu
    expect(el().querySelector('app-zvono-naloga')).not.toBeNull();
    http.expectOne(ZVONO).flush({ novo: false, stavke: [] });
  });

  it('Početna: aktivan tab, traka i tačka na tabu Čas dok traje izvođenje', async () => {
    await harness.navigateByUrl('/student/pocetna');
    expect(aktivan()).toBe('pocetna');
    expect(tacka()).toBeNull();
    http.expectOne(CAS).flush(NA_CASU);
    harness.detectChanges();
    expect(traka()).not.toBeNull();
    expect(tacka()).not.toBeNull();
    expect(document.querySelector('nav.tabovi a[data-tab="cas"]')?.textContent).toContain('(čas je u toku)');
  });

  it('predavanje grupe u toku (nije čekiran): traka "Predavanje je u toku · Čekiraj se" vodi na tab Čas, ritam 30 s', async () => {
    await harness.navigateByUrl('/student/pocetna');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    http.expectOne(CAS).flush({ uToku: { predmet: 'Uvod u primenu računara', tema: 'Petlje' } });
    harness.detectChanges();
    expect(traka()).toBeNull();
    expect(trakaUToku()?.textContent).toContain('Predavanje je u toku');
    expect(trakaUToku()?.textContent).toContain('Uvod u primenu računara · Petlje');
    expect(trakaUToku()?.querySelector('a')?.getAttribute('href')).toBe('/student/cas');
    expect(tacka()).not.toBeNull();
    vi.advanceTimersByTime(29_999);
    http.expectNone(CAS);
    vi.advanceTimersByTime(1);
    http.expectOne(CAS).flush({});
    harness.detectChanges();
    expect(trakaUToku()).toBeNull();
    expect(tacka()).toBeNull();
  });

  it('tab Predmeti dok traje izvođenje sa časa: traka "Prezentacija je počela · Uđi" (samo dugme, bez skoka)', async () => {
    const router = TestBed.inject(Router);
    await harness.navigateByUrl('/student/predmeti');
    expect(aktivan()).toBe('predmeti');
    http.expectOne(CAS).flush(NA_CASU);
    harness.detectChanges();
    expect(traka()?.textContent).toContain('Prezentacija je počela');
    expect(traka()?.textContent).toContain('Petlje');
    expect(traka()?.querySelector('a')?.getAttribute('href')).toBe('/uzivo/123456?sa=cas');
    expect(router.url).toBe('/student/predmeti');
  });

  it('bez izvođenja nema trake; prelaz na Čas sklanja traku, povratak odmah pita', async () => {
    await harness.navigateByUrl('/student/ja');
    http.expectOne(CAS).flush(NA_CASU);
    harness.detectChanges();
    expect(traka()).not.toBeNull();
    await harness.navigateByUrl('/student/cas');
    expect(traka()).toBeNull();
    http.expectNone(CAS);
    await harness.navigateByUrl('/student/predmeti');
    http.expectOne(CAS).flush({ predavanje: null, izvodjenje: null });
    harness.detectChanges();
    expect(traka()).toBeNull();
  });

  it('ritam: na času 10 s ± 2 s, van časa 60 s', async () => {
    await harness.navigateByUrl('/student/predmeti');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    http.expectOne(CAS).flush(NA_CASU);
    vi.advanceTimersByTime(9_999);
    http.expectNone(CAS);
    vi.advanceTimersByTime(1);
    http.expectOne(CAS).flush({ predavanje: null, izvodjenje: null });
    vi.advanceTimersByTime(59_999);
    http.expectNone(CAS);
    vi.advanceTimersByTime(1);
    http.expectOne(CAS).flush({ predavanje: null, izvodjenje: null });
  });

  it('401: prijava sa povratkom na trenutnu stranu', async () => {
    await harness.navigateByUrl('/student/uupr/ocena');
    const navigacija = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    http.expectOne(CAS).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    expect(navigacija).toHaveBeenCalledExactlyOnceWith('student?nazad=student/uupr/ocena');
  });

  it('403 „Nemaš pristup.” (u pregledaču je nastavnik): prijava sa povratkom i oznakom za stranu prijave', async () => {
    await harness.navigateByUrl('/student/uupr/ocena');
    const navigacija = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    http.expectOne(CAS).flush({ reason: 'Nemaš pristup.' }, { status: 403, statusText: 'Forbidden' });
    expect(navigacija).toHaveBeenCalledExactlyOnceWith('student?nazad=student/uupr/ocena', { state: { nastavnik: true } });
  });

  it('ankete iz stanja časa: otvorena bez glasa iskače kao prozor na svakom tabu', async () => {
    await harness.navigateByUrl('/student/predmeti');
    const anketa = {
      id: 9, pitanje: 'Kolokvijum 1: koji datum?', opcije: ['Sreda', 'Petak'], viseOdgovora: false, publika: 'GRUPA',
      rokMs: null, otvorena: true, mojGlas: null, rezultat: null, sadaMs: 0,
    };
    http.expectOne(CAS).flush({ ankete: [anketa] });
    harness.detectChanges();
    expect(document.querySelector('[data-anketa-list]')?.textContent).toContain('Kolokvijum 1: koji datum?');
    document.querySelector<HTMLButtonElement>('[data-anketa-skloni]')!.click();
    harness.detectChanges();
    expect(document.querySelector('[data-anketa-list]')).toBeNull();
    // bez glasa ostaje crvena traka; "Glasaj" vraća prozor i skriva traku
    expect(document.querySelector('[data-anketa-traka]')?.textContent).toContain('Anketa čeka tvoj glas');
    document.querySelector<HTMLButtonElement>('[data-anketa-traka-glasaj]')!.click();
    harness.detectChanges();
    expect(document.querySelector('[data-anketa-list]')).not.toBeNull();
    expect(document.querySelector('[data-anketa-traka]')).toBeNull();
  });

  describe('podaci o učenju: aplikacija (spec 4.1)', () => {
    it('APLIKACIJA tek kad zvono potvrdi prijavu, jednom dnevno (ni posle povratka u prvi plan)', async () => {
      uAplikaciji();
      await harness.navigateByUrl('/student/pocetna');
      http.expectOne(CAS).flush({});
      await harness.fixture.whenStable();
      expect(ucenje.javiDogadjaj).not.toHaveBeenCalled();
      await prijavljen();
      expect(ucenje.javiDogadjaj.mock.calls).toEqual([['APLIKACIJA']]);
      document.dispatchEvent(new Event('visibilitychange'));
      http.expectOne(CAS).flush({});
      await harness.fixture.whenStable();
      expect(ucenje.javiDogadjaj).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem(KLJUC_DANA_APLIKACIJE)).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
    });

    it('povratak u prvi plan novog dana (aplikacija ostala otvorena): javlja ponovo', async () => {
      uAplikaciji();
      localStorage.setItem(KLJUC_DANA_APLIKACIJE, '2000-01-01');
      await harness.navigateByUrl('/student/pocetna');
      http.expectOne(CAS).flush({});
      await prijavljen();
      expect(ucenje.javiDogadjaj).toHaveBeenCalledTimes(1);
      // simulacija novog dana: ono što je ovo učitavanje zapamtilo se briše
      zaboraviUcitavanjeZaTest();
      localStorage.setItem(KLJUC_DANA_APLIKACIJE, '2000-01-01');
      document.dispatchEvent(new Event('visibilitychange'));
      http.expectOne(CAS).flush({});
      await harness.fixture.whenStable();
      expect(ucenje.javiDogadjaj.mock.calls).toEqual([['APLIKACIJA'], ['APLIKACIJA']]);
    });

    it('zvono dobije 401 (student nije prijavljen): ništa se ne javlja', async () => {
      uAplikaciji();
      await harness.navigateByUrl('/student/predmeti');
      http.expectOne(ZVONO).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      http.expectOne(CAS).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
      await harness.fixture.whenStable();
      window.dispatchEvent(new Event('appinstalled'));
      expect(ucenje.javiDogadjaj).not.toHaveBeenCalled();
    });

    it('obična kartica pregledača (nije aplikacija): APLIKACIJA se ne javlja', async () => {
      await harness.navigateByUrl('/student/pocetna');
      http.expectOne(CAS).flush({});
      await prijavljen();
      expect(ucenje.javiDogadjaj).not.toHaveBeenCalled();
    });

    it('appinstalled posle prijave javlja APLIKACIJA_INSTALIRANA; posle izlaska iz naloga više ne', async () => {
      await harness.navigateByUrl('/student/pocetna');
      http.expectOne(CAS).flush({});
      window.dispatchEvent(new Event('appinstalled'));
      expect(ucenje.javiDogadjaj).not.toHaveBeenCalled();
      await prijavljen();
      window.dispatchEvent(new Event('appinstalled'));
      expect(ucenje.javiDogadjaj.mock.calls).toEqual([['APLIKACIJA_INSTALIRANA']]);
      await harness.navigateByUrl('/uzivo/123456');
      window.dispatchEvent(new Event('appinstalled'));
      expect(ucenje.javiDogadjaj).toHaveBeenCalledTimes(1);
    });

    it('računar sa oznakom u pregledaču: ni posle zvona ništa (server ionako odbija sve van testa)', async () => {
      uAplikaciji();
      TestBed.inject(SesijaStudenta).oznaciRacunar(true);
      await harness.navigateByUrl('/student/pocetna');
      http.expectOne(CAS).flush({});
      await prijavljen();
      window.dispatchEvent(new Event('appinstalled'));
      expect(ucenje.javiDogadjaj).not.toHaveBeenCalled();
      localStorage.clear();
    });
  });

  it('računar u učionici (RACUNAR): bez tabova, zvona, traka i anketa, bez upita, i odmah nazad na test', async () => {
    const ja: StudentJa = {
      indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false, nacin: 'RACUNAR',
    };
    TestBed.inject(SesijaStudenta).ja.set(ja);
    await harness.navigateByUrl('/student/predmeti');
    http.expectNone(CAS);
    http.expectNone(ZVONO);
    expect(document.querySelector('nav.tabovi')).toBeNull();
    expect(document.querySelector('[data-tab]')).toBeNull();
    expect(document.querySelector('app-zvono-naloga')).toBeNull();
    expect(document.querySelector('app-anketa-list')).toBeNull();
    expect(document.querySelector('[data-racunar-traka]')?.textContent).toContain('Ana Kovač');
    expect(harness.routeNativeElement?.textContent).toContain('strana');
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/student/test');
    window.dispatchEvent(new Event('appinstalled'));
    expect(ucenje.javiDogadjaj).not.toHaveBeenCalled();
    localStorage.clear();
  });
  it('računar bez oznake: 403 „Na računaru je dostupan samo test.“ na upitu časa vodi nazad na test', async () => {
    await harness.navigateByUrl('/student/predmeti');
    http.expectOne(ZVONO).flush({ novo: false, stavke: [] });
    http.expectOne(CAS).flush({ reason: 'Na računaru je dostupan samo test.' }, { status: 403, statusText: 'Forbidden' });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/student/test');
    expect(TestBed.inject(SesijaStudenta).racunarUPregledacu()).toBe(true);
    localStorage.clear();
  });
});
