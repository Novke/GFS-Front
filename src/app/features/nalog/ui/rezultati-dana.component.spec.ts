import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { RezultatTestaKratko, RezultatTestaStudenta, TestNaNalogu } from '../data-access/testovi-studenta.models';
import { RezultatiDana } from './rezultati-dana.component';

const K = 'api/public/nalog';

function trenutni(d: Partial<RezultatTestaStudenta> = {}): RezultatTestaStudenta {
  return {
    testId: 9, tipTesta: 'Zadaci', predmet: 'UPR', datum: '2026-12-09', poeni: 45, maxPoena: 50, polozio: null, tacniPrikazani: false,
    zadaci: [], privremeno: true, cekaPregled: 0, detaljiVidljivi: false, ...d,
  };
}
const kratko = (testId: number, poeni: number | null, datum = '2026-12-09'): RezultatTestaKratko => ({
  testId, datum, tipTesta: `Teorija ${testId}`, poeni, maxPoena: 20, polozio: null, racunaSe: false, online: true, privremeno: true,
});
const otvoren = (testId: number): TestNaNalogu => ({
  testId, naziv: 'x', predmet: 'UPR', datum: '2026-12-09', trajanjeMin: 30, faza: 'PREDATO', trebaKod: false, samoRacunar: true,
});

/** Ostali testovi istog dana ispod rezultata: male kartice sa procentom i „Ukupno“ samo kad su svi rezultati tu. */
describe('RezultatiDana', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  function napravi(r: RezultatTestaStudenta, rezultati: RezultatTestaKratko[], testovi: TestNaNalogu[], josTestova = false) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(RezultatiDana);
    f.componentRef.setInput('rezultat', r);
    f.componentRef.setInput('josTestova', josTestova);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne(`${K}/predmeti`).flush([{ id: 3, naziv: 'UPR' }, { id: 4, naziv: 'Drugi' }]);
    http.expectOne(`${K}/testovi`).flush(testovi);
    http.expectOne(`${K}/predmeti/3/testovi`).flush(rezultati);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('više testova: ostali u svojim karticama (bez trenutnog i drugih dana), pa ukupno sa procentom', () => {
    const el = napraviSaTri();
    expect([...el.querySelectorAll('[data-rezultat-dana]')].map(x => x.getAttribute('data-rezultat-dana'))).toEqual(['7']);
    expect(el.querySelector('[data-rezultat-dana="7"]')!.textContent).toContain('18 od 20 · 90 %');
    expect(el.querySelector('[data-ukupno-dana]')!.textContent).toContain('Ukupno63 od 70 · 90 %');
  });

  function napraviSaTri() {
    return napravi(trenutni(), [kratko(9, 45), kratko(7, 18), kratko(5, 10, '2026-12-01')], [otvoren(9), otvoren(7)]);
  }

  it('bez ukupnog kad test tog dana još nema rezultat, kad sledi još jedan test ili kad poena nema', () => {
    let el = napravi(trenutni(), [kratko(7, 18)], [otvoren(9), otvoren(7), otvoren(8)]);
    expect(el.querySelector('[data-rezultat-dana="7"]')).not.toBeNull();
    expect(el.querySelector('[data-ukupno-dana]')).toBeNull();
    TestBed.resetTestingModule();
    el = napravi(trenutni(), [kratko(7, 18)], [], true);
    expect(el.querySelector('[data-ukupno-dana]')).toBeNull();
    TestBed.resetTestingModule();
    el = napravi(trenutni({ poeni: null }), [kratko(7, 18)], []);
    expect(el.querySelector('[data-ukupno-dana]')).toBeNull();
  });

  it('predmetId iz rezultata: bez GET predmeti (sesija RACUNAR ga ne vidi)', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const f = TestBed.createComponent(RezultatiDana);
    f.componentRef.setInput('rezultat', trenutni({ predmetId: 3 }));
    f.componentRef.setInput('josTestova', false);
    f.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http.expectNone(`${K}/predmeti`);
    http.expectOne(`${K}/testovi`).flush([otvoren(9), otvoren(7)]);
    http.expectOne(`${K}/predmeti/3/testovi`).flush([kratko(9, 45), kratko(7, 18)]);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-rezultat-dana="7"]')).not.toBeNull();
    expect(el.querySelector('[data-ukupno-dana]')!.textContent).toContain('Ukupno63 od 70 · 90 %');
  });

  it('samo trenutni test: ne crta ništa', () => {
    const el = napravi(trenutni(), [kratko(9, 45)], [otvoren(9)]);
    expect(el.querySelector('[data-rezultati-dana]')).toBeNull();
  });
});
