import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { SesijaStudenta } from '../data-access/sesija-studenta';
import { TestNaNalogu } from '../data-access/testovi-studenta.models';
import { TestKarticaComponent } from './test-kartica.component';

const TESTOVI = 'api/public/nalog/testovi';

function test(izmena: Partial<TestNaNalogu> = {}): TestNaNalogu {
  return { testId: 7, naziv: 'Kolokvijum 1', predmet: 'Uvod', datum: '2026-12-09', trajanjeMin: 45, faza: 'ULAZ', trebaKod: true,
    samoRacunar: true, ...izmena };
}

/** Kartica testa: test „samo na računaru“ na telefonu ima uputstvo za `/r` i skener QR-a sa računara, bez ulaza. */
describe('TestKarticaComponent', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function napravi(testovi: TestNaNalogu[], racunar = false) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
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
    expect(el.querySelector('[data-test-racunar]')?.textContent).toContain('/r i skeniraj kod.');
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

  it('predat test „samo na računaru“: „Pogledaj“, bez skenera', () => {
    const el = napravi([test({ faza: 'PREDATO' })]);
    expect(el.querySelector('[data-test-udji]')?.textContent?.trim()).toBe('Pogledaj');
    expect(el.querySelector('[data-test-skener]')).toBeNull();
  });
});
