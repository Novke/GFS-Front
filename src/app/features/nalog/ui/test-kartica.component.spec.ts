import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { VRSTA_UREDJAJA, VrstaUredjaja } from '../../../shared/util/vrsta-uredjaja';
import { SesijaStudenta } from '../data-access/sesija-studenta';
import { TestNaNalogu } from '../data-access/testovi-studenta.models';
import { TestKarticaComponent } from './test-kartica.component';

const TESTOVI = 'api/public/nalog/testovi';

function test(izmena: Partial<TestNaNalogu> = {}): TestNaNalogu {
  return { testId: 7, naziv: 'Kolokvijum 1', predmet: 'Uvod', datum: '2026-12-09', trajanjeMin: 45, faza: 'ULAZ', trebaKod: true,
    samoRacunar: true, ...izmena };
}

/** `gfs.trif.rs/test` na produ: adresa strane `/test` iz `baseURI` testa, bez šeme. */
const ADRESA_TESTA = new URL('test', document.baseURI).href.replace(/^https?:\/\//u, '');

/**
 * Kartica testa: test „samo na računaru“ na telefonu ima uputstvo za `/test` i skener QR-a sa računara, bez ulaza; na računaru
 * (T21, spec 5.4) samo tekst, jer dugme do QR-a daje kartica „Radiš test u učionici?” u ljusci.
 */
describe('TestKarticaComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  /** `vrsta`: plan 3.5, podrazumevano telefon (jsdom bez zamene bio bi računar). */
  function napravi(testovi: TestNaNalogu[], racunar = false, vrsta: VrstaUredjaja = 'telefon') {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: VRSTA_UREDJAJA, useValue: vrsta }],
    });
    if (racunar) {
      TestBed.inject(SesijaStudenta).ja.set({ nacin: 'RACUNAR' } as never);
    }
    const f = TestBed.createComponent(TestKarticaComponent);
    f.detectChanges();
    TestBed.inject(HttpTestingController).expectOne(TESTOVI).flush(testovi);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('samo na računaru, na telefonu: uputstvo ostaje, pored njega „Skeniraj QR sa računara“, nema „Uđi“', () => {
    const el = napravi([test()]);
    expect(el.querySelector('[data-test-racunar]')?.textContent).toContain('/test i skeniraj kod.');
    expect(el.querySelector('[data-test-racunar] strong')?.textContent).toBe(ADRESA_TESTA);
    expect(el.querySelector('app-skener-qr')?.getAttribute('rezim')).toBe('racunar');
    expect(el.querySelector('[data-samo-racunar-tekst]')).toBeNull();
    expect(el.querySelector('[data-test-skener] [data-skeniraj]')?.textContent?.trim()).toBe('Skeniraj QR sa računara');
    expect(el.querySelector('[data-test-udji]')).toBeNull();
  });

  it('običan test i prijavljen računar: ulaz, bez skenera', () => {
    let el = napravi([test({ samoRacunar: false })]);
    expect(el.querySelector('[data-test-udji]')).not.toBeNull();
    expect(el.querySelector('[data-test-skener]')).toBeNull();
    TestBed.inject(HttpTestingController).verify();
    TestBed.resetTestingModule();
    el = napravi([test()], true);
    expect(el.querySelector('[data-test-udji]')).not.toBeNull();
    expect(el.querySelector('[data-test-skener]')).toBeNull();
  });

  it('dva testa na računaru (zadaci i teorija): jedna kartica i jedno dugme za skeniranje, oba naziva', () => {
    const el = napravi([test({ testId: 7, naziv: 'Zadaci', trajanjeMin: 45 }), test({ testId: 8, naziv: 'Teorija', trajanjeMin: 15, faza: 'U_TOKU' }),
      test({ testId: 9, naziv: 'Domaći test', samoRacunar: false })]);
    expect(el.querySelectorAll('[data-skeniraj]')).toHaveLength(1);
    const kartica = el.querySelector('[data-test-racunar-kartica]')!;
    expect(kartica.querySelector('.tk-oznaka')?.textContent).toContain('Testovi na računaru');
    expect(kartica.querySelector('h2')?.textContent).toContain('Zadaci, Teorija');
    expect(kartica.querySelector('[data-test-stavka="8"]')?.textContent).toContain('Test je u toku');
    expect(kartica.querySelector('[data-test-racunar]')?.textContent).toContain('Jedna prijava je za sve testove.');
    // test koji se ne radi na računaru ima svoju karticu sa ulazom
    expect(el.querySelectorAll('[data-test-kartica]')).toHaveLength(2);
    expect(el.querySelector('[data-test-kartica][data-test-id="9"] [data-test-udji]')).not.toBeNull();
  });

  it('predat test „samo na računaru“: „Pogledaj“, bez skenera', () => {
    const el = napravi([test({ faza: 'PREDATO' })]);
    expect(el.querySelector('[data-test-udji]')?.textContent?.trim()).toBe('Pogledaj');
    expect(el.querySelector('[data-test-skener]')).toBeNull();
  });

  it('samo na računaru, na računaru: samo tekst sa adresom /test, bez skenera i bez dugmeta', () => {
    const el = napravi([test()], false, 'racunar');
    expect(el.querySelector('[data-samo-racunar-tekst]')?.textContent?.trim())
      .toBe(`Test se radi na računaru prijavljenom preko ${ADRESA_TESTA}.`);
    expect(el.querySelector('app-skener-qr')).toBeNull();
    expect(el.querySelector('[data-test-skener]')).toBeNull();
    expect(el.querySelector('[data-test-racunar]')).toBeNull();
    expect(el.querySelector('button, a')).toBeNull();
    expect(el.querySelector('[data-test-kartica] h2')?.textContent).toContain('Kolokvijum 1');
  });

  it('dva testa na računaru, na računaru: jedna kartica sa oba naziva, samo tekst', () => {
    const el = napravi([test({ testId: 7, naziv: 'Zadaci' }), test({ testId: 8, naziv: 'Teorija', faza: 'U_TOKU' })], false, 'racunar');
    expect(el.querySelectorAll('[data-test-kartica]')).toHaveLength(1);
    expect(el.querySelector('[data-test-racunar-kartica] h2')?.textContent).toContain('Zadaci, Teorija');
    expect(el.querySelector('[data-samo-racunar-tekst]')?.textContent).toContain(ADRESA_TESTA);
    expect(el.querySelector('app-skener-qr')).toBeNull();
    expect(el.querySelector('button, a')).toBeNull();
  });

  it('običan i predat test na računaru: ulaz kao i ranije', () => {
    const el = napravi([test({ testId: 7, samoRacunar: false }), test({ testId: 8, faza: 'PREDATO' })], false, 'racunar');
    expect(el.querySelectorAll('[data-test-udji]')).toHaveLength(2);
    expect(el.querySelector('[data-samo-racunar-tekst]')).toBeNull();
  });
});
