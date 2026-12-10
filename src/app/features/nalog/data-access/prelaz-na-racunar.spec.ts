import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import type { StudentJa } from './nalog.models';
import { PORUKA_ODJAVA_NIJE_USPELA, PrelazNaRacunar } from './prelaz-na-racunar';
import { SesijaStudenta } from './sesija-studenta';

const ODJAVA = 'api/public/nalog/odjava';
/** Posle odjave strana prijave dobija poruku kroz stanje istorije, kao posle odjave na tabu Ja. */
const NA_NALOG = ['nalog', { replaceUrl: true, state: { info: 'Odjavljen si sa ovog uređaja.' } }];

const ja = (dodatak: Partial<StudentJa> = {}): StudentJa => ({
  indeks: 'GD5', ime: 'Ana', prezime: 'Kovač', maskaMejla: null, uredjaji: [], moodlePovezan: false, nacin: 'KOD', ...dodatak,
});

/**
 * Izlaz sa sesije ovog pregledača (T21, spec 5.2 i 5.7): odjava samo ovog uređaja, `ja` na `null`, bez oznake računara, pa `/test`
 * (dugme „Prijavi ovaj računar za test”, greška se ignoriše) ili `/nalog` (traka „Odjavi se”: kao tab Ja, samo uspeh ili 401 znače
 * odjavljen; svaka druga greška ostavlja studenta na strani sa porukom). Nikad ne nastavlja u zatečenoj sesiji.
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
    prelaz.odjavi(vi.fn());
    const req = http.expectOne(ODJAVA);
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(navigacija).toHaveBeenCalledTimes(1);
    expect(navigacija).toHaveBeenCalledWith('test', { replaceUrl: true });
  });

  it('posle završene odjave nov poziv ponovo radi (servis živi koliko i tab)', () => {
    prelaz.pokreni();
    http.expectOne(ODJAVA).flush(null, { status: 204, statusText: 'No Content' });
    sesija.ja.set(ja());
    prelaz.odjavi(vi.fn());
    http.expectOne(ODJAVA).flush(null, { status: 204, statusText: 'No Content' });
    expect(navigacija).toHaveBeenCalledTimes(2);
    expect(navigacija).toHaveBeenLastCalledWith(...NA_NALOG);
  });

  it('odjavi: posle 204 bez sesije i oznake, na nalog sa porukom „Odjavljen si sa ovog uređaja.” (replaceUrl)', () => {
    const neuspeh = vi.fn();
    sesija.oznaciRacunar(true);
    prelaz.odjavi(neuspeh);
    http.expectOne(ODJAVA).flush(null, { status: 204, statusText: 'No Content' });

    expect(sesija.ja()).toBeNull();
    expect(sesija.racunarUPregledacu()).toBe(false);
    expect(navigacija).toHaveBeenCalledExactlyOnceWith(...NA_NALOG);
    expect(neuspeh).not.toHaveBeenCalled();
  });

  it('odjavi: 401 je uspeh (sesije već nema), kao na tabu Ja', () => {
    const neuspeh = vi.fn();
    prelaz.odjavi(neuspeh);
    http.expectOne(ODJAVA).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    expect(sesija.ja()).toBeNull();
    expect(navigacija).toHaveBeenCalledExactlyOnceWith(...NA_NALOG);
    expect(neuspeh).not.toHaveBeenCalled();
  });

  it.each([
    ['500', 500, 'Internal Server Error'],
    ['429', 429, 'Too Many Requests'],
    ['502', 502, 'Bad Gateway'],
  ] as const)('odjavi: %s ostavlja studenta na strani (ja i oznaka ostaju), poruka ide u neuspeh', (_ime, kod, tekst) => {
    const neuspeh = vi.fn();
    sesija.oznaciRacunar(true);
    prelaz.odjavi(neuspeh);
    http.expectOne(ODJAVA).flush('<html>greška</html>', { status: kod, statusText: tekst });

    expect(navigacija).not.toHaveBeenCalled();
    expect(sesija.ja()).toEqual(ja());
    expect(sesija.racunarUPregledacu()).toBe(true);
    expect(neuspeh).toHaveBeenCalledExactlyOnceWith(PORUKA_ODJAVA_NIJE_USPELA);
    expect(PORUKA_ODJAVA_NIJE_USPELA).toBe('Odjava nije uspela. Pokušaj ponovo.');
  });

  it('odjavi: mrežna greška isto ostaje na strani; ponovni klik šalje novu odjavu i posle uspeha ide na nalog', () => {
    const neuspeh = vi.fn();
    prelaz.odjavi(neuspeh);
    http.expectOne(ODJAVA).error(new ProgressEvent('error'));
    expect(navigacija).not.toHaveBeenCalled();
    expect(sesija.ja()).not.toBeNull();
    expect(neuspeh).toHaveBeenCalledOnce();

    prelaz.odjavi(neuspeh);
    http.expectOne(ODJAVA).flush(null, { status: 204, statusText: 'No Content' });
    expect(sesija.ja()).toBeNull();
    expect(navigacija).toHaveBeenCalledExactlyOnceWith(...NA_NALOG);
    expect(neuspeh).toHaveBeenCalledOnce();
  });

  it('pokreni: i posle 500 ide na test (strana /test sama ponovo proverava sesiju)', () => {
    prelaz.pokreni();
    http.expectOne(ODJAVA).flush(null, { status: 500, statusText: 'Internal Server Error' });
    expect(sesija.ja()).toBeNull();
    expect(navigacija).toHaveBeenCalledExactlyOnceWith('test', { replaceUrl: true });
  });
});
