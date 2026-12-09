import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { RezultatTestaStudenta } from '../data-access/testovi-studenta.models';
import { RezultatTesta, ishodPolja } from './rezultat-testa.component';

function rezultat(d: Partial<RezultatTestaStudenta> = {}): RezultatTestaStudenta {
  return {
    testId: 41, tipTesta: '1. kolokvijum', predmet: 'Uvod u primenu računara', datum: '2026-12-09', poeni: 52, maxPoena: 64,
    polozio: null, tacniPrikazani: false, zadaci: [], privremeno: true, cekaPregled: 0, detaljiVidljivi: false, ...d,
  };
}

const ZADATAK = {
  rb: 3, naziv: 'Teorija, više tačnih', svgId: 'svg-3', poeni: 1, maxPoena: 2,
  polja: [
    { kljuc: 'a', oznaka: 'Izbor', tip: 'VISE_TACNIH' as const, opcije: [{ id: 1, tekst: 'B' }, { id: 2, tekst: 'C' }, { id: 3, tekst: 'D' }],
      jedinica: null, uneto: [1, 2, 3], udeo: 0.5 },
    { kljuc: 'b', oznaka: 'Broj', tip: 'BROJ' as const, opcije: null, jedinica: null, uneto: '2F5', udeo: 1 },
    { kljuc: 'c', oznaka: 'Ostatak', tip: 'BROJ' as const, opcije: null, jedinica: null, uneto: '7', udeo: 0 },
  ],
};

/** Rezultat posle predaje (spec 24.4): zbir, „privremeno“, poeni na pregledu, ✓ / ✗ bez tačnih vrednosti. */
describe('RezultatTesta', () => {
  let fixture: ComponentFixture<RezultatTesta>;
  const el = () => fixture.nativeElement as HTMLElement;

  function prikazi(r: RezultatTestaStudenta): void {
    fixture = TestBed.createComponent(RezultatTesta);
    fixture.componentRef.setInput('rezultat', r);
    fixture.componentRef.setInput('saSlikom', false);
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  it('ishod polja: ceo udeo ✓, nula ✗, između delimično', () => {
    expect(ishodPolja(1)).toBe('tacno');
    expect(ishodPolja(0)).toBe('netacno');
    expect(ishodPolja(0.5)).toBe('delimicno');
    expect(ishodPolja(null)).toBe('netacno');
  });

  it('privremeni zbir: natpis i poeni koji čekaju pregled, bez tabele', () => {
    prikazi(rezultat({ cekaPregled: 10 }));
    expect(el().querySelector('[data-ukupno]')!.textContent).toContain('Osvojio si 52 od 64');
    expect(el().querySelector('[data-privremeno-natpis]')!.textContent).toContain('Privremeno: konačan rezultat stiže kad nastavnik objavi.');
    expect(el().querySelector('[data-ceka-pregled]')!.textContent).toContain('Još 10 poena čeka pregled.');
    expect(el().querySelector('[data-zadatak]')).toBeNull();
  });

  it('detalji: unos i ✓ / ✗ po polju, nikad tačna vrednost pre objave sa tačnima', () => {
    prikazi(rezultat({ detaljiVidljivi: true, zadaci: [ZADATAK] }));
    const polja = [...el().querySelectorAll<HTMLElement>('[data-ishod]')].map(p => p.dataset['ishod']);
    expect(polja).toEqual(['delimicno', 'tacno', 'netacno']);
    expect(el().textContent).toContain('B, C, D');
    expect(el().querySelector('[data-tacno]')).toBeNull();
  });

  it('objavljeno: bez natpisa „privremeno“', () => {
    prikazi(rezultat({ privremeno: false, polozio: true }));
    expect(el().querySelector('[data-privremeno]')).toBeNull();
    expect(el().textContent).toContain('položeno');
  });

  it('zbir sa procentom: „52 od 64 · 81 %“, decimalni poeni, bez procenta (i bez NaN) kad je maksimum 0', () => {
    prikazi(rezultat());
    expect(el().querySelector('[data-ukupno]')!.textContent).toBe('Osvojio si 52 od 64 · 81 %');
    fixture.componentRef.setInput('rezultat', rezultat({ poeni: 12.5, maxPoena: 20 }));
    fixture.detectChanges();
    expect(el().querySelector('[data-ukupno]')!.textContent).toBe('Osvojio si 12,5 od 20 · 63 %');
    fixture.componentRef.setInput('rezultat', rezultat({ poeni: 0, maxPoena: 0 }));
    fixture.detectChanges();
    expect(el().querySelector('[data-ukupno]')!.textContent).toBe('Osvojio si 0 od 0');
    expect(el().textContent).not.toContain('NaN');
  });

  it('položeno / nije položeno ostaje uz zbir', () => {
    prikazi(rezultat({ polozio: false }));
    expect(el().querySelector('[data-polozio]')!.textContent).toBe('nije položeno');
  });
});
