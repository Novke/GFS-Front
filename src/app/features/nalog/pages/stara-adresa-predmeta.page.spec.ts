import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PredmetStudenta } from '../data-access/portal.models';
import { StaraAdresaPredmetaPage } from './stara-adresa-predmeta.page';

const PREDMETI = 'api/public/nalog/predmeti';
const UUPR: PredmetStudenta = { id: 1, naziv: 'Uvod', prisutan: 1, predavanja: 1, tipovaZaVezbanje: 1, ocenaObjavljena: false, sifra: 'UUPR' };
const BEZ: PredmetStudenta = { id: 2, naziv: 'Ocena', prisutan: 1, predavanja: 1, tipovaZaVezbanje: 0, ocenaObjavljena: true, sifra: null };

/** Stare adrese predmeta (spec šifre predmeta 4.3-4.4): `/student/predmet/:id[...]` -> kanonska adresa, uz zamenu u istoriji. */
describe('StaraAdresaPredmetaPage', () => {
  let fixture: ComponentFixture<StaraAdresaPredmetaPage>;
  let http: HttpTestingController;
  let router: Router;
  let idi: ReturnType<typeof vi.spyOn>;

  const el = () => fixture.nativeElement as HTMLElement;

  async function otvori(ulazi: Record<string, string | null>): Promise<void> {
    fixture = TestBed.createComponent(StaraAdresaPredmetaPage);
    for (const [k, v] of Object.entries(ulazi)) {
      fixture.componentRef.setInput(k, v);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const cilj = () => {
    const [stablo, opcije] = idi.mock.calls.at(-1)!;
    return { url: router.serializeUrl(stablo as never), opcije };
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    idi = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
  });

  it.each([
    [{ id: '1', deo: 'ispiti' }, '/student/uupr/ispiti'],
    [{ id: '1', k: 'ocena' }, '/student/uupr/ocena'],
    [{ id: '1', tipId: '5', nivo: '3' }, '/student/uupr/vezbanje/5?nivo=3'],
    [{ id: '1', fajlId: '9', deo: 'ispiti' }, '/student/uupr/materijal/9?deo=ispiti'],
    [{ id: '2', deo: 'ispiti' }, '/student/2/ispiti'],
    [{ id: '2' }, '/student/2'],
  ])('%j -> %s (replaceUrl)', async (ulazi, url) => {
    await otvori(ulazi);
    http.expectOne(PREDMETI).flush([UUPR, BEZ]);
    await fixture.whenStable();
    expect(cilj()).toEqual({ url, opcije: { replaceUrl: true } });
  });

  it('predmet koji student nema: „Predmet nije pronađen.“, bez navigacije', async () => {
    await otvori({ id: '9' });
    http.expectOne(PREDMETI).flush([UUPR]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().querySelector('[data-nema]')?.textContent).toBe('Predmet nije pronađen.');
    expect(idi).not.toHaveBeenCalled();
  });

  it('neispravan broj: odmah „nije pronađen“, bez zahteva', async () => {
    await otvori({ id: 'abc' });
    fixture.detectChanges();
    expect(el().querySelector('[data-nema]')).not.toBeNull();
  });

  it('401: prijava sa povratkom na staru adresu; greška servera: „Pokušaj ponovo“', async () => {
    vi.spyOn(router, 'url', 'get').mockReturnValue('/student/predmet/1?deo=ispiti');
    await otvori({ id: '1', deo: 'ispiti' });
    http.expectOne(PREDMETI).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();
    expect(idi).toHaveBeenCalledWith('student?nazad=student/predmet/1?deo=ispiti');
    fixture.destroy();

    idi.mockClear();
    await otvori({ id: '1' });
    http.expectOne(PREDMETI).flush({ reason: 'Sistemska greška.' }, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el().textContent).toContain('Pokušaj ponovo');
    [...el().querySelectorAll('button')].find(b => b.textContent?.includes('Pokušaj ponovo'))!.click();
    http.expectOne(PREDMETI).flush([UUPR]);
    await fixture.whenStable();
    expect(cilj().url).toBe('/student/uupr');
  });
});
