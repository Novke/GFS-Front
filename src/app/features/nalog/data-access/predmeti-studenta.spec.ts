import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PredmetStudenta } from './portal.models';
import { PredmetiStudenta } from './predmeti-studenta';

const PREDMETI = 'api/public/nalog/predmeti';
const UUPR: PredmetStudenta = { id: 1, naziv: 'Uvod', prisutan: 1, predavanja: 1, tipovaZaVezbanje: 0, ocenaObjavljena: false, sifra: 'UUPR' };
const BEZ: PredmetStudenta = { id: 2, naziv: 'Bez šifre', prisutan: 1, predavanja: 1, tipovaZaVezbanje: 0, ocenaObjavljena: false };

/** Spisak predmeta studenta u memoriji (spec šifre predmeta 4.2): šifra ili broj iz adrese -> predmet. */
describe('PredmetiStudenta', () => {
  let http: HttpTestingController;
  let predmeti: PredmetiStudenta;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    predmeti = TestBed.inject(PredmetiStudenta);
  });

  afterEach(() => http.verify());

  function razresi(segment: string): PredmetStudenta | null | undefined {
    let rezultat: PredmetStudenta | null | undefined;
    predmeti.razresi(segment).subscribe(p => (rezultat = p));
    return rezultat;
  }

  it('prvi put pita server, posle iz memorije; šifra bez obzira na veličinu slova, broj za predmet bez šifre', () => {
    let p: PredmetStudenta | null | undefined;
    predmeti.razresi('UuPr').subscribe(x => (p = x));
    http.expectOne(PREDMETI).flush([UUPR, BEZ]);
    expect(p).toEqual(UUPR);
    expect(razresi('uupr')).toEqual(UUPR);
    expect(razresi('2')).toEqual(BEZ);
    expect(predmeti.segment(1)).toBe('uupr');
    expect(predmeti.segment(2)).toBe('2');
    expect(predmeti.segment(9)).toBe('9');
  });

  it('nema ga u zapamćenom spisku: pita još jednom; ni tada: null', () => {
    predmeti.osvezi().subscribe();
    http.expectOne(PREDMETI).flush([BEZ]);
    let p: PredmetStudenta | null | undefined;
    predmeti.razresi('fizi').subscribe(x => (p = x));
    http.expectOne(PREDMETI).flush([BEZ]);
    expect(p).toBeNull();
  });

  it('zaboravi (odjava): sledeće razrešavanje pita server', () => {
    predmeti.osvezi().subscribe();
    http.expectOne(PREDMETI).flush(null);
    expect(predmeti.predmeti()).toEqual([]);
    predmeti.zaboravi();
    expect(predmeti.predmeti()).toBeNull();
    predmeti.razresi('uupr').subscribe();
    http.expectOne(PREDMETI).flush([UUPR]);
  });

  it('kanonizuj: menja adresu samo kad se putanja razlikuje, uz replaceUrl', () => {
    const router = TestBed.inject(Router);
    const idi = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/student/uupr?x=1');
    predmeti.kanonizuj('/student/uupr');
    expect(idi).not.toHaveBeenCalled();
    predmeti.kanonizuj('/student/uupr/ispiti');
    expect(idi).toHaveBeenCalledTimes(1);
    expect(router.serializeUrl(idi.mock.calls[0][0] as never)).toBe('/student/uupr/ispiti');
    expect(idi.mock.calls[0][1]).toEqual({ replaceUrl: true });
  });
});
