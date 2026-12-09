import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SlikeTesta } from './slike-testa';

/** Slike zadataka unapred (zastoj servera usred testa): jednom po slici, ponavljanje posle greške, oslobađanje na kraju. */
describe('SlikeTesta', () => {
  let http: HttpTestingController;
  let slike: SlikeTesta;
  let napravljene: number;
  const oslobodjene: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    napravljene = 0;
    oslobodjene.length = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:slika-${++napravljene}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(a => { oslobodjene.push(a); });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), SlikeTesta] });
    http = TestBed.inject(HttpTestingController);
    slike = TestBed.inject(SlikeTesta);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const svg = () => new Blob(['<svg/>'], { type: 'image/svg+xml' });

  it('preuzme svaku sliku jednom i daje blob: adresu', () => {
    slike.ucitaj(['a', 'b', null, 'a']);
    http.expectOne('api/public/mediji/a').flush(svg());
    http.expectOne('api/public/mediji/b').flush(svg());
    expect(slike.adresa('a')).toBe('blob:slika-1');
    expect(slike.adresa('b')).toBe('blob:slika-2');
    expect(slike.adresa('c')).toBeNull();
    slike.ucitaj(['a', 'b']);
    http.expectNone('api/public/mediji/a');
  });

  it('server ne odgovara: ponavlja (2, 4 s) dok ne uspe; 404 se ne ponavlja', () => {
    slike.ucitaj(['a', 'n']);
    http.expectOne('api/public/mediji/a').error(new ProgressEvent('error'));
    http.expectOne('api/public/mediji/n').flush(new Blob([]), { status: 404, statusText: 'Not Found' });
    vi.advanceTimersByTime(1_999);
    http.expectNone('api/public/mediji/a');
    vi.advanceTimersByTime(1);
    http.expectOne('api/public/mediji/a').flush(new Blob([]), { status: 502, statusText: 'Bad Gateway' });
    vi.advanceTimersByTime(4_000);
    http.expectOne('api/public/mediji/a').flush(svg());
    expect(slike.adresa('a')).toBe('blob:slika-1');
    vi.advanceTimersByTime(60_000);
    http.expectNone('api/public/mediji/n');
    expect(slike.adresa('n')).toBeNull();
  });

  it('kad se strana zatvori: oslobodi adrese i prekini ponavljanje', () => {
    slike.ucitaj(['a', 'b']);
    http.expectOne('api/public/mediji/a').flush(svg());
    http.expectOne('api/public/mediji/b').error(new ProgressEvent('error'));
    TestBed.resetTestingModule();
    expect(oslobodjene).toEqual(['blob:slika-1']);
    vi.advanceTimersByTime(60_000);
    expect(napravljene).toBe(1);
  });
});
