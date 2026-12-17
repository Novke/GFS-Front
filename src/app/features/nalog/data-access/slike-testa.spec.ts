import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SlikeTesta } from './slike-testa';

const M = 'api/public/mediji/';

/**
 * Slike online testa (zastoj servera, učionica iza jedne adrese): trenutna odmah, ostale jedna po jedna u razmaku, skok na
 * zadatak koji student otvori, ponavljanje posle 429 sa rasipanjem, nikad dva zahteva za istu sliku. `Math.random` = 0:
 * prva iz reda posle 2 s, razmak 8 s, rasipanje 0,5x.
 */
describe('SlikeTesta', () => {
  let http: HttpTestingController;
  let slike: SlikeTesta;
  let napravljene: number;
  const oslobodjene: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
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
  const nista = () => expect(http.match(r => r.url.startsWith(M))).toEqual([]);

  it('trenutna odmah, ostale jedna po jedna: prva posle 2 s, sledeća tek 8 s posle prethodne', () => {
    slike.trazi('a');
    slike.ucitaj(['a', 'b', 'c', 'd']);
    http.expectOne(M + 'a').flush(svg());
    expect(slike.adresa('a')).toBe('blob:slika-1');
    vi.advanceTimersByTime(1_999);
    nista();
    vi.advanceTimersByTime(1);
    const b = http.expectOne(M + 'b');
    vi.advanceTimersByTime(60_000); // dok b visi, red ne šalje ništa drugo
    nista();
    b.flush(svg());
    vi.advanceTimersByTime(7_999);
    nista();
    vi.advanceTimersByTime(1);
    http.expectOne(M + 'c').flush(svg());
    vi.advanceTimersByTime(8_000);
    http.expectOne(M + 'd').flush(svg());
    vi.advanceTimersByTime(120_000);
    nista();
    expect(['a', 'b', 'c', 'd'].map(x => slike.adresa(x))).toEqual(['blob:slika-1', 'blob:slika-2', 'blob:slika-3', 'blob:slika-4']);
    slike.ucitaj(['a', 'b']); // ponovljen poziv (prelaz na drugi zadatak): ništa novo
    slike.trazi('c');
    vi.advanceTimersByTime(60_000);
    nista();
  });

  it('prelaz na zadatak čija slika nije stigla: skače red, a red je posle preskače', () => {
    slike.trazi('a');
    slike.ucitaj(['a', 'b', 'c']);
    http.expectOne(M + 'a').flush(svg());
    slike.trazi('c');
    http.expectOne(M + 'c').flush(svg());
    vi.advanceTimersByTime(2_000);
    http.expectOne(M + 'b').flush(svg());
    vi.advanceTimersByTime(60_000);
    nista();
  });

  it('nikad dva zahteva za istu sliku: student otvori sliku koju red upravo preuzima; neuspeh je tada ponavlja kao trenutnu', () => {
    slike.ucitaj(['a', 'b']);
    vi.advanceTimersByTime(2_000);
    const a = http.expectOne(M + 'a');
    slike.trazi('a');
    slike.trazi('a');
    nista();
    a.flush(new Blob([]), { status: 429, statusText: 'Too Many Requests' });
    // trenutna: posle 2 s x 0,5 (rasipanje), ne čeka red
    vi.advanceTimersByTime(999);
    nista();
    vi.advanceTimersByTime(1);
    http.expectOne(M + 'a').flush(svg());
    expect(slike.adresa('a')).toBe('blob:slika-1');
    // red je posle neuspeha produžio razmak (8 s + 1 s) i sad uzima b
    vi.advanceTimersByTime(8_000);
    http.expectOne(M + 'b').flush(svg());
  });

  it('429 i prekid na trenutnoj: ponavlja sa rastućim odlaganjem i rasipanjem dok ne uspe', () => {
    slike.trazi('a');
    http.expectOne(M + 'a').flush(new Blob([]), { status: 429, statusText: 'Too Many Requests' });
    vi.advanceTimersByTime(1_000);
    http.expectOne(M + 'a').error(new ProgressEvent('error'));
    vi.advanceTimersByTime(1_999);
    nista();
    vi.advanceTimersByTime(1);
    http.expectOne(M + 'a').flush(new Blob([]), { status: 503, statusText: 'Unavailable' });
    vi.advanceTimersByTime(4_000);
    http.expectOne(M + 'a').flush(svg());
    expect(slike.adresa('a')).toBe('blob:slika-1');
    vi.mocked(Math.random).mockReturnValue(0.999);
    slike.trazi('b');
    http.expectOne(M + 'b').flush(new Blob([]), { status: 429, statusText: 'Too Many Requests' });
    vi.advanceTimersByTime(2_997); // 2 s x ~1,5: drugi klijent u drugom trenutku
    nista();
    vi.advanceTimersByTime(1);
    http.expectOne(M + 'b').flush(svg());
  });

  it('neuspela slika iz reda ide na kraj reda, da ne zadržava ostale', () => {
    slike.ucitaj(['a', 'b']);
    vi.advanceTimersByTime(2_000);
    http.expectOne(M + 'a').error(new ProgressEvent('error'));
    vi.advanceTimersByTime(9_000); // 8 s + odlaganje 2 s x 0,5
    http.expectOne(M + 'b').flush(svg());
    vi.advanceTimersByTime(8_000);
    http.expectOne(M + 'a').flush(svg());
    expect(slike.adresa('a')).toBe('blob:slika-2');
  });

  it('404 se ne ponavlja: slika ostaje na mrežnoj adresi', () => {
    slike.trazi('n');
    http.expectOne(M + 'n').flush(new Blob([]), { status: 404, statusText: 'Not Found' });
    expect(slike.adresa('n')).toBe(M + 'n');
    vi.advanceTimersByTime(120_000);
    nista();
  });

  it('veza se vratila: trenutna odmah, bez čekanja odlaganja; i na zadatak na koji student pređe', () => {
    vi.mocked(Math.random).mockReturnValue(0.999);
    for (const id of ['a', 'b']) {
      slike.trazi(id);
      http.expectOne(M + id).error(new ProgressEvent('error'));
    }
    slike.vezaVracena('a');
    http.expectOne(M + 'a').flush(svg());
    slike.trazi('b');
    http.expectOne(M + 'b').flush(svg());
    vi.advanceTimersByTime(120_000);
    nista();
  });

  it('veza se vratila: zahtev koji je visio kroz prekid se ponavlja, a red nastavlja istim razmakom', () => {
    slike.ucitaj(['a', 'b', 'c']);
    vi.advanceTimersByTime(2_000);
    const visi = http.expectOne(M + 'a'); // zahtev iz reda, bez odgovora
    slike.trazi('b');
    const visiB = http.expectOne(M + 'b');
    slike.vezaVracena('b');
    expect(visi.cancelled).toBe(true);
    expect(visiB.cancelled).toBe(true);
    http.expectOne(M + 'b').flush(svg()); // samo slika koju student gleda ide odmah
    vi.advanceTimersByTime(7_999);
    nista();
    vi.advanceTimersByTime(1);
    http.expectOne(M + 'a').flush(svg());
    vi.advanceTimersByTime(8_000);
    http.expectOne(M + 'c').flush(svg());
  });

  it('kad se strana zatvori: oslobodi adrese i prekini ponavljanje i red', () => {
    slike.trazi('a');
    slike.trazi('b');
    slike.ucitaj(['a', 'b', 'c']);
    http.expectOne(M + 'a').flush(svg());
    http.expectOne(M + 'b').error(new ProgressEvent('error'));
    TestBed.resetTestingModule();
    expect(oslobodjene).toEqual(['blob:slika-1']);
    vi.advanceTimersByTime(120_000);
    expect(napravljene).toBe(1);
  });
});
