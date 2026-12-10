import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VRSTA_UREDJAJA, VrstaUredjaja } from '../../../shared/util/vrsta-uredjaja';
import { PrelazNaRacunar } from '../data-access/prelaz-na-racunar';
import { SesijaStudenta } from '../data-access/sesija-studenta';
import type { NacinPrijave, StudentJa } from '../data-access/nalog.models';
import { NalogTabovi, tabIzUrla } from './tabovi.page';

const CAS = 'api/public/nalog/cas';
/** Zvono u zaglavlju (`ZvonoNaloga`, svoj spec) pita samo za sebe; ovde se prazno odgovara na kraju testa. */
const ZVONO = 'api/public/nalog/obavestenja';
/** Kartica „Radiš test u učionici?” u ljusci (T21, spec 5.2): pita samo na računaru, za sesiju koja nije RACUNAR. */
const TEST_U_TOKU = 'api/public/nalog/test-u-toku';
/** Na računaru ljuska sama čita `ja` kad ga nijedna strana još nije pročitala (kartica i traka „Odjavi se” zavise od njega). */
const JA = 'api/public/nalog/ja';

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
  /** Vrsta uređaja za `VRSTA_UREDJAJA` (plan 3.5: podrazumevano telefon); fabrika se zove tek pri pravljenju ljuske. */
  let vrsta: VrstaUredjaja;
  let prelaz: { pokreni: ReturnType<typeof vi.fn>; odjavi: ReturnType<typeof vi.fn> };

  const el = () => harness.routeNativeElement!.closest('app-nalog-tabovi') ?? document.querySelector('app-nalog-tabovi')!;
  const traka = () => document.querySelector('[data-traka]');
  const trakaUToku = () => document.querySelector('[data-traka-u-toku]');
  const tacka = () => document.querySelector('nav.tabovi a[data-tab="cas"] [data-tacka]');
  const aktivan = () => document.querySelector('nav.tabovi a[aria-current="page"]')?.getAttribute('data-tab');

  beforeEach(async () => {
    vrsta = 'telefon';
    prelaz = { pokreni: vi.fn(), odjavi: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: VRSTA_UREDJAJA, useFactory: () => vrsta },
        { provide: PrelazNaRacunar, useValue: prelaz },
        provideRouter([
          {
            path: 'nalog',
            component: NalogTabovi,
            children: [
              { path: 'pocetna', component: Strana },
              { path: 'cas', component: Strana },
              { path: 'predmeti', component: Strana },
              { path: 'predmet/:id', component: Strana },
              { path: 'ja', component: Strana },
            ],
          },
          { path: 'uzivo/:kod', component: Strana },
          { path: 'nalog/test', component: Strana },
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
  });

  it.each([
    ['/nalog/cas', 'cas'],
    ['/nalog/cas/abc.def', 'cas'],
    ['/nalog/predmeti', 'predmeti'],
    ['/nalog/predmet/3?k=istorija', 'predmeti'],
    ['/nalog/prezentacija/7', 'predmeti'],
    ['/nalog/predmet/3/vezbanje/5', 'predmeti'],
    ['/nalog/ja', 'ja'],
    ['/nalog/pocetna', 'pocetna'],
    ['/nalog/pocetna?x=1', 'pocetna'],
  ] as const)('tabIzUrla(%s) = %s', (url, tab) => {
    expect(tabIzUrla(url)).toBe(tab);
  });

  it('tab Čas: ljuska ne pita server i nema trake (Čas pita sam)', async () => {
    await harness.navigateByUrl('/nalog/cas');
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
    await harness.navigateByUrl('/nalog/pocetna');
    expect(aktivan()).toBe('pocetna');
    expect(tacka()).toBeNull();
    http.expectOne(CAS).flush(NA_CASU);
    harness.detectChanges();
    expect(traka()).not.toBeNull();
    expect(tacka()).not.toBeNull();
    expect(document.querySelector('nav.tabovi a[data-tab="cas"]')?.textContent).toContain('(čas je u toku)');
  });

  it('predavanje grupe u toku (nije čekiran): traka "Predavanje je u toku · Čekiraj se" vodi na tab Čas, ritam 30 s', async () => {
    await harness.navigateByUrl('/nalog/pocetna');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    http.expectOne(CAS).flush({ uToku: { predmet: 'Uvod u primenu računara', tema: 'Petlje' } });
    harness.detectChanges();
    expect(traka()).toBeNull();
    expect(trakaUToku()?.textContent).toContain('Predavanje je u toku');
    expect(trakaUToku()?.textContent).toContain('Uvod u primenu računara · Petlje');
    expect(trakaUToku()?.querySelector('a')?.getAttribute('href')).toBe('/nalog/cas');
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
    await harness.navigateByUrl('/nalog/predmeti');
    expect(aktivan()).toBe('predmeti');
    http.expectOne(CAS).flush(NA_CASU);
    harness.detectChanges();
    expect(traka()?.textContent).toContain('Prezentacija je počela');
    expect(traka()?.textContent).toContain('Petlje');
    expect(traka()?.querySelector('a')?.getAttribute('href')).toBe('/uzivo/123456?sa=cas');
    expect(router.url).toBe('/nalog/predmeti');
  });

  it('bez izvođenja nema trake; prelaz na Čas sklanja traku, povratak odmah pita', async () => {
    await harness.navigateByUrl('/nalog/ja');
    http.expectOne(CAS).flush(NA_CASU);
    harness.detectChanges();
    expect(traka()).not.toBeNull();
    await harness.navigateByUrl('/nalog/cas');
    expect(traka()).toBeNull();
    http.expectNone(CAS);
    await harness.navigateByUrl('/nalog/predmeti');
    http.expectOne(CAS).flush({ predavanje: null, izvodjenje: null });
    harness.detectChanges();
    expect(traka()).toBeNull();
  });

  it('ritam: na času 10 s ± 2 s, van časa 60 s', async () => {
    await harness.navigateByUrl('/nalog/predmeti');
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
    await harness.navigateByUrl('/nalog/predmet/3?k=ocena');
    const navigacija = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    http.expectOne(CAS).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    expect(navigacija).toHaveBeenCalledExactlyOnceWith('nalog?nazad=nalog/predmet/3?k=ocena');
  });

  it('ankete iz stanja časa: otvorena bez glasa iskače kao donji list na svakom tabu', async () => {
    await harness.navigateByUrl('/nalog/predmeti');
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
  });
  it('računar u učionici (RACUNAR): bez tabova, zvona, traka i anketa, bez upita, i odmah nazad na test', async () => {
    const ja: StudentJa = {
      indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false, nacin: 'RACUNAR',
    };
    TestBed.inject(SesijaStudenta).ja.set(ja);
    await harness.navigateByUrl('/nalog/predmeti');
    http.expectNone(CAS);
    http.expectNone(ZVONO);
    expect(document.querySelector('nav.tabovi')).toBeNull();
    expect(document.querySelector('[data-tab]')).toBeNull();
    expect(document.querySelector('app-zvono-naloga')).toBeNull();
    expect(document.querySelector('app-anketa-list')).toBeNull();
    expect(document.querySelector('[data-racunar-traka]')?.textContent).toContain('Ana Kovač');
    expect(harness.routeNativeElement?.textContent).toContain('strana');
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/nalog/test');
    localStorage.clear();
  });
  it('računar bez oznake: 403 „Na računaru je dostupan samo test.“ na upitu časa vodi nazad na test', async () => {
    await harness.navigateByUrl('/nalog/predmeti');
    http.expectOne(ZVONO).flush({ novo: false, stavke: [] });
    http.expectOne(CAS).flush({ reason: 'Na računaru je dostupan samo test.' }, { status: 403, statusText: 'Forbidden' });
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/nalog/test');
    expect(TestBed.inject(SesijaStudenta).racunarUPregledacu()).toBe(true);
    localStorage.clear();
  });

  /** Student u ljusci (T21): sesija ovog pregledača sa datim načinom i (ne)kratkom KOD prijavom. */
  const student = (nacin: NacinPrijave | undefined, kratkaSesija = false): StudentJa => ({
    indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false,
    ...(nacin ? { nacin } : {}), kratkaSesija,
  });
  const odjavaTraka = () => document.querySelector<HTMLElement>('[data-odjava-traka]');
  const kartica = () => document.querySelector<HTMLElement>('[data-test-u-toku]');
  /** `a` je u DOM-u pre `b`. */
  const pre = (a: Element | null, b: Element | null) => !!a && !!b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  /** Otvara Početnu sa sesijom; odgovara na upit časa i, na računaru, na `test-u-toku`. */
  async function pocetna(ja: StudentJa, naRacunaru: boolean | null = null): Promise<void> {
    TestBed.inject(SesijaStudenta).ja.set(ja);
    await harness.navigateByUrl('/nalog/pocetna');
    http.expectOne(CAS).flush({});
    if (naRacunaru !== null) {
      http.expectOne(TEST_U_TOKU).flush({ naRacunaru });
    }
    harness.detectChanges();
  }

  describe('traka „Odjavi se” (T21, spec 5.7)', () => {
    it.each(['telefon', 'racunar'] as const)('kratkaSesijaTraka: %s, „Prijavljen: Ime Prezime · do zatvaranja pregledača”', async v => {
      vrsta = v;
      await pocetna(student('KOD', true), v === 'racunar' ? false : null);
      const t = odjavaTraka();
      expect(t?.textContent).toContain('Prijavljen:');
      expect(t?.querySelector('strong')?.textContent?.trim()).toBe('Ana Kovač');
      expect(t?.textContent).toContain('· do zatvaranja pregledača');
      expect(t?.getAttribute('role')).toBeNull();
      expect(t?.getAttribute('aria-live')).toBeNull();
      expect(t?.querySelector('[data-odjavi-se]')?.textContent?.trim()).toBe('Odjavi se');
    });

    it('ltiNaRacunaru: „preko Moodle-a (odjavljuje se posle 12 sati bez korišćenja)”', async () => {
      vrsta = 'racunar';
      await pocetna(student('LTI'), false);
      expect(odjavaTraka()?.textContent).toContain('· preko Moodle-a (odjavljuje se posle 12 sati bez korišćenja)');
    });

    it.each([['KOD'], [undefined]] as const)('dugKodNaRacunaru (%s): „zapamćen na ovom računaru”', async nacin => {
      vrsta = 'racunar';
      await pocetna(student(nacin), false);
      expect(odjavaTraka()?.textContent).toContain('· zapamćen na ovom računaru');
    });

    it.each(['KOD', 'LTI'] as const)('telefon sa dugom %s sesijom: nema trake (odjava je u tabu Ja)', async nacin => {
      await pocetna(student(nacin));
      expect(odjavaTraka()).toBeNull();
      expect(document.querySelector('nav.tabovi')).not.toBeNull();
    });

    it('RACUNAR sesija: nema trake „Odjavi se” (ima svoju traku)', async () => {
      vrsta = 'racunar';
      TestBed.inject(SesijaStudenta).ja.set(student('RACUNAR'));
      await harness.navigateByUrl('/nalog/predmeti');
      expect(odjavaTraka()).toBeNull();
      expect(document.querySelector('[data-racunar-traka]')).not.toBeNull();
      await harness.fixture.whenStable();
      localStorage.clear();
    });

    it('klik na „Odjavi se” zove PrelazNaRacunar.odjavi()', async () => {
      vrsta = 'racunar';
      await pocetna(student('KOD', true), false);
      odjavaTraka()!.querySelector<HTMLButtonElement>('[data-odjavi-se]')!.click();
      expect(prelaz.odjavi).toHaveBeenCalledOnce();
      expect(prelaz.pokreni).not.toHaveBeenCalled();
    });

    it('neuspela odjava: poruka ispod trake (role="alert"), traka i dugme ostaju; nov klik je briše pre novog pokušaja', async () => {
      vrsta = 'racunar';
      await pocetna(student('KOD', true), false);
      const dugme = () => odjavaTraka()!.querySelector<HTMLButtonElement>('[data-odjavi-se]')!;
      const greska = () => document.querySelector<HTMLElement>('[data-odjava-greska]');
      dugme().click();
      const neuspeh = prelaz.odjavi.mock.calls[0][0] as (poruka: string) => void;
      neuspeh('Odjava nije uspela. Pokušaj ponovo.');
      harness.detectChanges();

      expect(greska()?.textContent?.trim()).toBe('Odjava nije uspela. Pokušaj ponovo.');
      expect(greska()?.getAttribute('role')).toBe('alert');
      expect(odjavaTraka()).not.toBeNull();
      expect(dugme().disabled).toBe(false);

      dugme().click();
      harness.detectChanges();
      expect(greska()).toBeNull();
      expect(prelaz.odjavi).toHaveBeenCalledTimes(2);
    });
  });

  describe('karticaULjusci (T21, spec 5.2)', () => {
    it.each(['KOD', 'LTI'] as const)('računar sa %s sesijom i testom u toku: kartica iznad trake i iznad tabova', async nacin => {
      vrsta = 'racunar';
      await pocetna(student(nacin), true);
      expect(kartica()).not.toBeNull();
      expect(kartica()?.querySelector('button[data-test-u-toku-dugme]')?.textContent?.trim()).toBe('Prijavi ovaj računar za test');
      expect(kartica()?.textContent).toContain('Odjavljuje se samo ovaj pregledač; telefon ostaje prijavljen.');
      expect(pre(kartica(), odjavaTraka())).toBe(true);
      expect(pre(kartica(), document.querySelector('nav.tabovi'))).toBe(true);
      expect(pre(kartica(), document.querySelector('.sadrzaj'))).toBe(true);
    });

    it('telefon: nema zahteva test-u-toku i nema kartice', async () => {
      await pocetna(student('KOD', true));
      http.expectNone(TEST_U_TOKU);
      expect(kartica()).toBeNull();
    });

    it('RACUNAR sesija: nema kartice ni zahteva', async () => {
      vrsta = 'racunar';
      TestBed.inject(SesijaStudenta).ja.set(student('RACUNAR'));
      await harness.navigateByUrl('/nalog/predmeti');
      http.expectNone(TEST_U_TOKU);
      expect(document.querySelector('app-test-u-toku-kartica')).toBeNull();
      await harness.fixture.whenStable();
      localStorage.clear();
    });

    it('bez studenta (ja još nije poznat): nema kartice ni zahteva dok ljuska ne sazna ko je prijavljen', async () => {
      vrsta = 'racunar';
      await harness.navigateByUrl('/nalog/predmeti');
      http.expectOne(CAS).flush({});
      http.expectOne(JA).flush(null, { status: 503, statusText: 'Service Unavailable' });
      harness.detectChanges();
      http.expectNone(TEST_U_TOKU);
      expect(document.querySelector('app-test-u-toku-kartica')).toBeNull();
      expect(odjavaTraka()).toBeNull();
    });

    it('naRacunaru false: nema kartice', async () => {
      vrsta = 'racunar';
      await pocetna(student('KOD'), false);
      expect(kartica()).toBeNull();
      expect(odjavaTraka()).not.toBeNull();
    });

    it('klik na „Prijavi ovaj računar za test” zove PrelazNaRacunar.pokreni()', async () => {
      vrsta = 'racunar';
      await pocetna(student('KOD'), true);
      kartica()!.querySelector<HTMLButtonElement>('[data-test-u-toku-dugme]')!.click();
      expect(prelaz.pokreni).toHaveBeenCalledOnce();
      expect(prelaz.odjavi).not.toHaveBeenCalled();
    });
  });

  describe('ljuska sama čita `ja` na računaru (T21: pregledač u učionici vraćen na stranu van Početne i Ja)', () => {
    it.each(['/nalog/predmet/3', '/nalog/cas', '/nalog/predmeti'])('računar, %s: jedan GET ja, pa kartica i traka „Odjavi se”', async url => {
      vrsta = 'racunar';
      await harness.navigateByUrl(url);
      if (url !== '/nalog/cas') {
        http.expectOne(CAS).flush({});
      }
      http.expectOne(JA).flush(student('KOD', true));
      harness.detectChanges();
      http.expectOne(TEST_U_TOKU).flush({ naRacunaru: true });
      harness.detectChanges();
      expect(kartica()).not.toBeNull();
      expect(odjavaTraka()?.textContent).toContain('· do zatvaranja pregledača');
      expect(TestBed.inject(SesijaStudenta).ja()?.ime).toBe('Ana');
      // sledeća strana ljuske ne pita ponovo
      await harness.navigateByUrl('/nalog/predmeti');
      http.match(CAS).forEach(r => r.flush({}));
      http.expectNone(JA);
    });

    it.each(['/nalog/pocetna', '/nalog/ja'])('računar, %s: ljuska ne pita (strana čita `ja` sama)', async url => {
      vrsta = 'racunar';
      await harness.navigateByUrl(url);
      http.expectOne(CAS).flush({});
      http.expectNone(JA);
    });

    it('telefon: ljuska ne pita GET ja (mreža telefona i čekiranje cele učionice ostaju isti)', async () => {
      await harness.navigateByUrl('/nalog/predmet/3');
      http.expectOne(CAS).flush({});
      http.expectNone(JA);
    });

    it('poznat `ja`: ljuska ne pita', async () => {
      vrsta = 'racunar';
      TestBed.inject(SesijaStudenta).ja.set(student('KOD'));
      await harness.navigateByUrl('/nalog/predmet/3');
      http.expectOne(CAS).flush({});
      http.expectOne(TEST_U_TOKU).flush({ naRacunaru: false });
      http.expectNone(JA);
    });

    it('neuspeh (mreža): bez trake, ponovo tek na sledećoj strani ljuske', async () => {
      vrsta = 'racunar';
      await harness.navigateByUrl('/nalog/predmet/3');
      http.expectOne(CAS).flush({});
      http.expectOne(JA).error(new ProgressEvent('error'));
      harness.detectChanges();
      expect(odjavaTraka()).toBeNull();
      http.expectNone(JA);
      await harness.navigateByUrl('/nalog/cas');
      http.expectOne(JA).flush(student('LTI'));
      harness.detectChanges();
      expect(odjavaTraka()?.textContent).toContain('· preko Moodle-a');
      http.expectOne(TEST_U_TOKU).flush({ naRacunaru: false });
    });

    it('RACUNAR bez oznake u pregledaču: odgovor `ja` vodi nazad na test', async () => {
      vrsta = 'racunar';
      await harness.navigateByUrl('/nalog/cas');
      http.expectOne(ZVONO).flush({ novo: false, stavke: [] });
      http.expectOne(JA).flush(student('RACUNAR'));
      await harness.fixture.whenStable();
      expect(TestBed.inject(Router).url).toBe('/nalog/test');
      expect(TestBed.inject(SesijaStudenta).racunarUPregledacu()).toBe(true);
      localStorage.clear();
    });
  });
});
