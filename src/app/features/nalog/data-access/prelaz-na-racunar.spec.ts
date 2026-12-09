import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import type { StudentJa } from './nalog.models';
import { PrelazNaRacunar } from './prelaz-na-racunar';
import { SesijaStudenta } from './sesija-studenta';

const ODJAVA = 'api/public/nalog/odjava';

const ja = (dodatak: Partial<StudentJa> = {}): StudentJa => ({
  indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false, nacin: 'KOD', ...dodatak,
});

/**
 * Izlaz sa sesije ovog pregledača (T21, spec 5.2 i 5.7): odjava samo ovog uređaja (greška se ignoriše), `ja` na `null`, bez oznake
 * računara, pa `/test` (dugme „Prijavi ovaj računar za test”) ili `/nalog` (traka „Odjavi se”). Nikad ne nastavlja u zatečenoj sesiji.
 */
describe('PrelazNaRacunar', () => {
  let prelaz: PrelazNaRacunar;
  let http: HttpTestingController;
  let sesija: SesijaStudenta;
  let navigacija: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    prelaz = TestBed.inject(PrelazNaRacunar);
    http = TestBed.inject(HttpTestingController);
    sesija = TestBed.inject(SesijaStudenta);
    navigacija = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    sesija.ja.set(ja());
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('pokreni: POST odjava, pa posle 204 bez sesije i oznake, na test (replaceUrl)', () => {
    sesija.oznaciRacunar(true);
    prelaz.pokreni();
    const req = http.expectOne(ODJAVA);
    expect(req.request.method).toBe('POST');
    expect(req.request.context.get(LOCAL_ERRORS)).toBe(true);
    expect(navigacija).not.toHaveBeenCalled();

    req.flush(null, { status: 204, statusText: 'No Content' });

    expect(sesija.ja()).toBeNull();
    expect(sesija.racunar()).toBe(false);
    expect(sesija.racunarUPregledacu()).toBe(false);
    expect(navigacija).toHaveBeenCalledTimes(1);
    expect(navigacija).toHaveBeenCalledWith('test', { replaceUrl: true });
  });

  it('pokreni: isto i posle 401 (greška odjave se ignoriše)', () => {
    sesija.ja.set(ja({ nacin: 'LTI' }));
    sesija.oznaciRacunar(true);
    prelaz.pokreni();
    http.expectOne(ODJAVA).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });

    expect(sesija.ja()).toBeNull();
    expect(sesija.racunar()).toBe(false);
    expect(sesija.racunarUPregledacu()).toBe(false);
    expect(navigacija).toHaveBeenCalledWith('test', { replaceUrl: true });
  });

  it('dva brza poziva šalju jedan zahtev i navigiraju jednom', () => {
    prelaz.pokreni();
    prelaz.pokreni();
    prelaz.odjavi();
    const req = http.expectOne(ODJAVA);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(navigacija).toHaveBeenCalledTimes(1);
    expect(navigacija).toHaveBeenCalledWith('test', { replaceUrl: true });
  });

  it('posle završene odjave nov poziv ponovo radi (servis živi koliko i tab)', () => {
    prelaz.pokreni();
    http.expectOne(ODJAVA).flush(null, { status: 204, statusText: 'No Content' });
    sesija.ja.set(ja());
    prelaz.odjavi();
    http.expectOne(ODJAVA).flush(null, { status: 204, statusText: 'No Content' });
    expect(navigacija).toHaveBeenCalledTimes(2);
    expect(navigacija).toHaveBeenLastCalledWith('nalog', { replaceUrl: true });
  });

  it('odjavi: ista tri koraka, pa na nalog (replaceUrl)', () => {
    sesija.oznaciRacunar(true);
    prelaz.odjavi();
    http.expectOne(ODJAVA).flush(null, { status: 204, statusText: 'No Content' });

    expect(sesija.ja()).toBeNull();
    expect(sesija.racunarUPregledacu()).toBe(false);
    expect(navigacija).toHaveBeenCalledWith('nalog', { replaceUrl: true });
  });

  it('odjavi: i posle mrežne greške', () => {
    prelaz.odjavi();
    http.expectOne(ODJAVA).error(new ProgressEvent('error'));
    expect(sesija.ja()).toBeNull();
    expect(navigacija).toHaveBeenCalledWith('nalog', { replaceUrl: true });
  });
});
