import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from '../../../../core/api/api-error';
import type { UcionicaInfo } from '../../../../core/api/ucionice.models';
import { IZBOR_KLJUC, ucitajTablu } from './ucionica.model';
import { UCIONICE_MS, UCIONICE_PONOVO_MS, UcioniceStanje } from './ucionice-stanje';

const GLAVNA: UcionicaInfo = { id: 1, naziv: 'Glavna učionica', redovi: 5, kolone: 3, glavna: true, racunara: 0 };
const NOVA: UcionicaInfo = { id: 2, naziv: 'Nova učionica', redovi: 4, kolone: 6, glavna: false, racunara: 3 };
const URL = 'api/ucionice';

describe('UcioniceStanje', () => {
  let http: HttpTestingController;
  let vidljivost: DocumentVisibilityState;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vidljivost = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vidljivost });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), UcioniceStanje] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    localStorage.clear();
    delete (document as unknown as Record<string, unknown>)['visibilityState'];
  });

  function napravi(lista: UcionicaInfo[] = [GLAVNA, NOVA]): UcioniceStanje {
    const st = TestBed.inject(UcioniceStanje);
    const z = http.expectOne(URL);
    expect(z.request.method).toBe('GET');
    z.flush(lista);
    return st;
  }

  it('učitava pri pokretanju; bez izbora važi glavna', () => {
    const st = napravi();
    expect(st.ucionice()).toEqual([GLAVNA, NOVA]);
    expect(st.izabrana()).toEqual(GLAVNA);
  });

  it('izbor se pamti u pregledaču; obrisana učionica daje glavnu', () => {
    const st = napravi();
    st.izaberi(2);
    expect(st.izabrana()).toEqual(NOVA);
    expect(localStorage.getItem(IZBOR_KLJUC)).toBe('2');

    st.ucitaj();
    http.expectOne(URL).flush([GLAVNA]);
    expect(st.izabrana()).toEqual(GLAVNA);
  });

  it('pamćen izbor važi pri sledećem otvaranju', () => {
    localStorage.setItem(IZBOR_KLJUC, '2');
    expect(napravi().izabrana()).toEqual(NOVA);
  });

  it('osvežava na 30 s samo dok je strana vidljiva, tiho i bez dva zahteva u letu', async () => {
    napravi();
    await vi.advanceTimersByTimeAsync(UCIONICE_MS - 1);
    http.expectNone(URL);
    await vi.advanceTimersByTimeAsync(1);
    const z = http.expectOne(URL);
    expect(z.request.context.get(LOCAL_ERRORS)).toBe(true);
    await vi.advanceTimersByTimeAsync(UCIONICE_MS);
    http.expectNone(URL); // prethodni još nije stigao
    z.flush([GLAVNA, NOVA]);

    vidljivost = 'hidden';
    await vi.advanceTimersByTimeAsync(UCIONICE_MS * 3);
    http.expectNone(URL);

    vidljivost = 'visible';
    await vi.advanceTimersByTimeAsync(UCIONICE_MS);
    http.expectOne(URL).flush([GLAVNA, NOVA]);
  });

  it('prvo učitavanje ne uspe: greška, pa tiho ponovo na 3 s dok je strana vidljiva, dok spisak ne stigne; onda samo na 30 s', async () => {
    const st = TestBed.inject(UcioniceStanje);
    const prvi = http.expectOne(URL);
    expect(prvi.request.context.get(LOCAL_ERRORS)).toBe(false); // prvo nije tiho: globalna poruka kaže zašto
    expect(st.greska()).toBe(false);
    prvi.flush({ reason: 'Sistemska greška.' }, { status: 503, statusText: 'Service Unavailable' });
    expect(st.greska()).toBe(true);
    expect(st.izabrana()).toBeNull();

    await vi.advanceTimersByTimeAsync(UCIONICE_PONOVO_MS - 1);
    http.expectNone(URL);
    await vi.advanceTimersByTimeAsync(1);
    const drugi = http.expectOne(URL);
    expect(drugi.request.context.get(LOCAL_ERRORS)).toBe(true);
    drugi.error(new ProgressEvent('error'));
    expect(st.greska()).toBe(true);

    vidljivost = 'hidden';
    await vi.advanceTimersByTimeAsync(UCIONICE_PONOVO_MS * 4);
    http.expectNone(URL);
    vidljivost = 'visible';
    await vi.advanceTimersByTimeAsync(UCIONICE_PONOVO_MS);
    http.expectOne(URL).flush([GLAVNA, NOVA]);
    expect(st.greska()).toBe(false);
    expect(st.izabrana()).toEqual(GLAVNA);

    await vi.advanceTimersByTimeAsync(UCIONICE_MS - UCIONICE_PONOVO_MS * 7 - 1);
    http.expectNone(URL);
    // greška osvežavanja kad spisak već postoji: mreža ostaje, bez poruke i bez bržeg ponavljanja
    await vi.advanceTimersByTimeAsync(UCIONICE_PONOVO_MS * 7 + 1);
    http.expectOne(URL).flush({ reason: 'Sistemska greška.' }, { status: 503, statusText: 'Service Unavailable' });
    expect(st.greska()).toBe(false);
    expect(st.izabrana()).toEqual(GLAVNA);
    await vi.advanceTimersByTimeAsync(UCIONICE_PONOVO_MS * 3);
    http.expectNone(URL);
  });

  it('povratak na karticu: bez spiska učitava odmah, sa spiskom čeka tik od 30 s', async () => {
    const st = TestBed.inject(UcioniceStanje);
    http.expectOne(URL).flush({ reason: 'Sistemska greška.' }, { status: 503, statusText: 'Service Unavailable' });
    vidljivost = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(URL);
    vidljivost = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    const z = http.expectOne(URL);
    expect(z.request.context.get(LOCAL_ERRORS)).toBe(true);
    z.flush([GLAVNA, NOVA]);
    expect(st.izabrana()).toEqual(GLAVNA);

    document.dispatchEvent(new Event('visibilitychange'));
    http.expectNone(URL);
  });

  it('„Pokušaj ponovo“ (ucitaj(true)) šalje odmah i prekida zahtev koji visi', async () => {
    const st = TestBed.inject(UcioniceStanje);
    http.expectOne(URL).flush({ reason: 'Sistemska greška.' }, { status: 503, statusText: 'Service Unavailable' });
    await vi.advanceTimersByTimeAsync(UCIONICE_PONOVO_MS);
    const visi = http.expectOne(URL);
    st.ucitaj(true);
    expect(visi.cancelled).toBe(true);
    http.expectOne(URL).flush([GLAVNA]);
    expect(st.greska()).toBe(false);
  });

  it('posle uništenja nema više osvežavanja', async () => {
    napravi();
    TestBed.resetTestingModule();
    await vi.advanceTimersByTimeAsync(UCIONICE_MS * 2);
    http.expectNone(URL);
  });

  it('izmena: PUT, odgovor servera odmah u spisku, pa novo učitavanje', () => {
    const st = napravi();
    const rez = vi.fn();
    st.izmeni(1, { naziv: 'Glavna učionica', redovi: 8, kolone: 4 }).subscribe(rez);
    const z = http.expectOne(`${URL}/1`);
    expect(z.request.method).toBe('PUT');
    expect(z.request.body).toEqual({ naziv: 'Glavna učionica', redovi: 8, kolone: 4 });
    const posle = { ...GLAVNA, redovi: 8, kolone: 4 };
    z.flush(posle);
    expect(rez).toHaveBeenCalledWith(posle);
    expect(st.izabrana()).toEqual(posle);
    http.expectOne(r => r.url === URL && r.method === 'GET').flush([posle, NOVA]);
    expect(st.ucionice()).toEqual([posle, NOVA]);
  });

  it('sveže stanje pre izmene: GET (nije tih) prekida osvežavanje u letu, spisak odmah u prikazu, vraća učionicu (null kad je nema)', async () => {
    const st = napravi();
    await vi.advanceTimersByTimeAsync(UCIONICE_MS);
    const tik = http.expectOne(URL);
    const rez = vi.fn();
    st.sveza(1).subscribe(rez);
    expect(tik.cancelled).toBe(true);
    const z = http.expectOne(URL);
    expect(z.request.method).toBe('GET');
    expect(z.request.context.get(LOCAL_ERRORS)).toBe(false);
    const promenjena = { ...GLAVNA, naziv: 'Laboratorija A', redovi: 6 };
    z.flush([promenjena, NOVA]);
    expect(rez).toHaveBeenCalledExactlyOnceWith(promenjena);
    expect(st.izabrana()).toEqual(promenjena);

    st.sveza(9).subscribe(rez);
    http.expectOne(URL).flush([GLAVNA]);
    expect(rez).toHaveBeenLastCalledWith(null);

    const greska = vi.fn();
    st.sveza(1).subscribe({ error: greska });
    http.expectOne(URL).flush({ reason: 'Sistemska greška.' }, { status: 503, statusText: 'Service Unavailable' });
    expect(greska).toHaveBeenCalled();
    expect(st.izabrana()).toEqual(GLAVNA);
  });

  it('izmena koju server odbije ne menja ništa', () => {
    const st = napravi();
    const greska = vi.fn();
    st.izmeni(1, { naziv: 'Glavna učionica', redovi: 2, kolone: 3 }).subscribe({ error: greska });
    http.expectOne(`${URL}/1`).flush({ reason: 'Van nove veličine sedi student na testu koji je u toku (Klupa 4 · 1). Prvo ga premesti.' },
      { status: 409, statusText: 'Conflict' });
    expect(greska).toHaveBeenCalled();
    expect(st.izabrana()).toEqual(GLAVNA);
    http.expectNone(URL);
  });

  it('nova učionica: POST, postaje izabrana, pa novo učitavanje', () => {
    const st = napravi([GLAVNA]);
    const lab: UcionicaInfo = { id: 7, naziv: 'Laboratorija', redovi: 4, kolone: 6, glavna: false, racunara: 0 };
    st.napravi({ naziv: 'Laboratorija', redovi: 4, kolone: 6 }).subscribe();
    const z = http.expectOne(URL);
    expect(z.request.method).toBe('POST');
    z.flush(lab, { status: 201, statusText: 'Created' });
    expect(st.izabrana()).toEqual(lab);
    expect(localStorage.getItem(IZBOR_KLJUC)).toBe('7');
    http.expectOne(r => r.url === URL && r.method === 'GET').flush([GLAVNA, lab]);
    expect(st.ucionice()).toEqual([GLAVNA, lab]);
  });

  it('stari raspored iz pregledača: tabla prelazi na glavnu, ponuda veličine, ključevi se brišu posle odgovora', () => {
    localStorage.setItem('gfs.ucionica-uzivo.v1', JSON.stringify({ redovi: 8, kolone: 4, tabla: 'gore', mesta: {} }));
    const st = napravi();
    expect(st.ponudaVelicine()).toEqual({ redovi: 8, kolone: 4 });
    expect(ucitajTablu(1)).toBe('gore');
    expect(localStorage.getItem('gfs.ucionica-uzivo.v1')).not.toBeNull();

    // sledeće osvežavanje ne nudi ponovo
    st.ucitaj();
    http.expectOne(URL).flush([GLAVNA, NOVA]);
    expect(st.ponudaVelicine()).toEqual({ redovi: 8, kolone: 4 });

    st.zatvoriPonudu();
    expect(st.ponudaVelicine()).toBeNull();
    expect(localStorage.getItem('gfs.ucionica-uzivo.v1')).toBeNull();
  });
});
