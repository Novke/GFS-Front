import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from '../../core/api/api-error';
import { VRSTA_UREDJAJA, VrstaUredjaja } from '../util/vrsta-uredjaja';
import { TestUTokuKartica } from './test-u-toku-kartica.component';

const TEST_U_TOKU = 'api/public/nalog/test-u-toku';
const NASLOV = 'Radiš test u učionici? Ovaj računar se prijavljuje samo preko adrese:';
const DUGME = 'Prijavi ovaj računar za test';
const SITNO_BEZ_SESIJE = 'Prijava kodom na ovom računaru ne otvara test.';
const SITNO_U_NALOGU = 'Odjavljuje se samo ovaj pregledač; telefon ostaje prijavljen.';

/**
 * Kartica „Radiš test u učionici?” (spec „Prijava na računaru” 5.2): na računaru pita `test-u-toku` odmah i na 30 s dok je
 * strana vidljiva, na telefonu ništa; bez sesije dugme je link na `/test`, u nalogu emituje `prijavi`.
 */
describe('TestUTokuKartica', () => {
  let http: HttpTestingController;
  let skriven = false;

  beforeEach(() => {
    vi.useFakeTimers();
    skriven = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => skriven });
  });

  afterEach(() => {
    http?.verify();
    vi.useRealTimers();
    delete (document as unknown as Record<string, unknown>)['hidden'];
  });

  function napravi(vrsta: VrstaUredjaja = 'racunar', uNalogu = false): ComponentFixture<TestUTokuKartica> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: VRSTA_UREDJAJA, useValue: vrsta }],
    });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(TestUTokuKartica);
    if (uNalogu) {
      f.componentRef.setInput('uNalogu', true);
    }
    f.detectChanges();
    return f;
  }

  /** Prva kartica sa odgovorom `naRacunaru` (računar, odmah posle inicijalizacije). */
  function sa(naRacunaru: boolean, uNalogu = false): { f: ComponentFixture<TestUTokuKartica>; el: HTMLElement } {
    const f = napravi('racunar', uNalogu);
    http.expectOne(TEST_U_TOKU).flush({ naRacunaru });
    f.detectChanges();
    return { f, el: f.nativeElement as HTMLElement };
  }

  it('telefonNeSaljeNista', async () => {
    const f = napravi('telefon');
    await vi.advanceTimersByTimeAsync(60_000);
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(TEST_U_TOKU);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-test-u-toku]')).toBeNull();
  });

  it('racunarPitaOdmahPaNa30s', async () => {
    napravi('racunar');
    const prvi = http.expectOne(TEST_U_TOKU);
    expect(prvi.request.method).toBe('GET');
    expect(prvi.request.context.get(LOCAL_ERRORS)).toBe(true);
    prvi.flush({ naRacunaru: false });

    await vi.advanceTimersByTimeAsync(29_999);
    http.expectNone(TEST_U_TOKU);
    await vi.advanceTimersByTimeAsync(1);
    const drugi = http.expectOne(TEST_U_TOKU);
    expect(drugi.request.context.get(LOCAL_ERRORS)).toBe(true);
    drugi.flush({ naRacunaru: false });
  });

  it('skrivenaStranaNePita', async () => {
    skriven = true;
    napravi('racunar');
    http.expectNone(TEST_U_TOKU);
    await vi.advanceTimersByTimeAsync(30_000);
    http.expectNone(TEST_U_TOKU);

    skriven = false;
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne(TEST_U_TOKU).flush({ naRacunaru: false });
  });

  it('povratakNaVidljivuPitaOdmah, a skrivanje ne pita', async () => {
    napravi('racunar');
    http.expectOne(TEST_U_TOKU).flush({ naRacunaru: false });
    skriven = true;
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(TEST_U_TOKU);
    skriven = false;
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectOne(TEST_U_TOKU).flush({ naRacunaru: false });
  });

  it('dokZahtevCekaNovoPitanjeSeNeSalje', async () => {
    napravi('racunar');
    const prvi = http.expectOne(TEST_U_TOKU);
    await vi.advanceTimersByTimeAsync(30_000);
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(TEST_U_TOKU);
    prvi.flush({ naRacunaru: false });
  });

  it('truePokazujeKarticuSaAdresom', () => {
    const { el } = sa(true);
    const kartica = el.querySelector('[data-test-u-toku]');
    expect(kartica).not.toBeNull();
    expect(kartica?.querySelector('h2')?.textContent?.trim()).toBe(NASLOV);
    const adresa = new URL('test', document.baseURI).href.replace(/^https?:\/\//u, '');
    expect(adresa.endsWith('/test')).toBe(true);
    expect(kartica?.querySelector('.tuk-adresa')?.textContent?.trim()).toBe(adresa);
  });

  it('falseNePokazujeNista', () => {
    const { el } = sa(false);
    expect(el.querySelector('[data-test-u-toku]')).toBeNull();
  });

  it('bezSesijeLinkNaTest', () => {
    const { el } = sa(true);
    const link = el.querySelector<HTMLAnchorElement>('a[data-test-u-toku-dugme]');
    expect(link?.textContent?.trim()).toBe(DUGME);
    expect(link?.getAttribute('href')?.endsWith('/test')).toBe(true);
    expect(el.querySelector('button[data-test-u-toku-dugme]')).toBeNull();
    expect(el.querySelector('.tuk-sitno')?.textContent?.trim()).toBe(SITNO_BEZ_SESIJE);
  });

  it('uNaloguDugmeEmitujePrijavi', () => {
    const { f, el } = sa(true, true);
    expect(el.querySelector('a[data-test-u-toku-dugme]')).toBeNull();
    const dugme = el.querySelector<HTMLButtonElement>('button[data-test-u-toku-dugme]');
    expect(dugme?.textContent?.trim()).toBe(DUGME);
    expect(dugme?.getAttribute('type')).toBe('button');
    let prijava = 0;
    f.componentInstance.prijavi.subscribe(() => prijava++);
    dugme?.click();
    expect(prijava).toBe(1);
    expect(el.querySelector('.tuk-sitno')?.textContent?.trim()).toBe(SITNO_U_NALOGU);
  });

  it('greskaNistaNePrikazuje', async () => {
    const f = napravi('racunar');
    http.expectOne(TEST_U_TOKU).flush({ reason: 'x' }, { status: 500, statusText: 'Server Error' });
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test-u-toku]')).toBeNull();

    // posle `true` greška sakriva karticu (upisuje se kao `false`)
    await vi.advanceTimersByTimeAsync(30_000);
    http.expectOne(TEST_U_TOKU).flush({ naRacunaru: true });
    f.detectChanges();
    expect(el.querySelector('[data-test-u-toku]')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(30_000);
    http.expectOne(TEST_U_TOKU).error(new ProgressEvent('error'));
    f.detectChanges();
    expect(el.querySelector('[data-test-u-toku]')).toBeNull();
  });

  it('prestajeKadNestane', async () => {
    const f = napravi('racunar');
    http.expectOne(TEST_U_TOKU).flush({ naRacunaru: true });
    f.destroy();
    await vi.advanceTimersByTimeAsync(30_000);
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(TEST_U_TOKU);
  });
});
