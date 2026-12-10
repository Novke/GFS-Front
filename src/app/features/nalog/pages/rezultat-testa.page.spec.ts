import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RezultatTestaStudenta } from '../data-access/testovi-studenta.models';
import { PracenjePosete } from '../data-access/ucenje/pracenje-posete';
import { SazetakPosete, UcenjeApi } from '../data-access/ucenje/ucenje.api';
import { RezultatTestaPage } from './rezultat-testa.page';

const REZULTAT: RezultatTestaStudenta = {
  testId: 11, tipTesta: 'KOLOKVIJUM', predmet: 'UPR', datum: '2026-12-09', poeni: 12, maxPoena: 20, polozio: null,
  tacniPrikazani: false, zadaci: [], privremeno: true, cekaPregled: 0, detaljiVidljivi: false,
};

/**
 * Strana rezultata (`nalog/test/:id/rezultat`): namerno otvoren rezultat šalje `?pregled=1` (server tada beleži
 * `REZULTAT_TESTA`), pa merač posete `REZULTAT_TESTA` (objekat = test) kreće posle uspešnog odgovora (spec podataka o učenju 4.1, 4.2).
 */
describe('RezultatTestaPage', () => {
  let fixture: ComponentFixture<RezultatTestaPage>;
  let http: HttpTestingController;
  let posete: SazetakPosete[];

  const el = () => fixture.nativeElement as HTMLElement;

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function otvori(id = '11'): Promise<void> {
    fixture = TestBed.createComponent(RezultatTestaPage);
    fixture.componentRef.setInput('id', id);
    fixture.detectChanges();
    await stabilno();
  }

  beforeEach(() => {
    posete = [];
    const ucenje: Pick<UcenjeApi, 'posaljiPosetu' | 'javiDogadjaj'> = {
      posaljiPosetu: async t => { posete.push(structuredClone(t)); return true; },
      javiDogadjaj: async () => true,
    };
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: UcenjeApi, useValue: ucenje }],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it('strana rezultata šalje ?pregled=1 i posle uspeha pravi merač REZULTAT_TESTA (objekat = test)', async () => {
    await otvori();
    expect(posete).toEqual([]);
    http.expectOne('api/public/nalog/testovi/11/rezultat?pregled=1').flush(REZULTAT);
    await stabilno();
    expect(el().querySelector('app-rezultat-testa')).not.toBeNull();
    expect(posete).toEqual([expect.objectContaining({ vrsta: 'REZULTAT_TESTA', objekatId: 11, aktivnoSekundi: 0, ukupnoSekundi: 0 })]);
    expect(posete[0].slajdovaUkupno).toBeUndefined();
  });

  it('404 (rezultat nije objavljen): poruka, bez merača', async () => {
    await otvori();
    http.expectOne('api/public/nalog/testovi/11/rezultat?pregled=1')
      .flush({ reason: 'Nije pronađeno.' }, { status: 404, statusText: 'Not Found' });
    await stabilno();
    expect(el().querySelector('[data-greska]')?.textContent).toContain('Rezultat još nije objavljen.');
    expect(posete).toEqual([]);
  });

  it('drugi test u istoj strani (promena :id): stari merač se završi pre nego što nastane nov', async () => {
    const zavrsi = vi.spyOn(PracenjePosete.prototype, 'zavrsi');
    await otvori();
    http.expectOne('api/public/nalog/testovi/11/rezultat?pregled=1').flush(REZULTAT);
    await stabilno();
    fixture.componentRef.setInput('id', '12');
    fixture.detectChanges();
    await stabilno();
    expect(zavrsi).toHaveBeenCalledTimes(1);
    http.expectOne('api/public/nalog/testovi/12/rezultat?pregled=1').flush({ ...REZULTAT, testId: 12 });
    await stabilno();
    expect([...new Map(posete.map(p => [p.poseta, p.objekatId])).values()]).toEqual([11, 12]);
  });
});
