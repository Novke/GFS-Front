import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PredmetStudenta, TemaVezbanja, ZadatakVezbanja } from '../data-access/portal.models';
import { PredmetiStudenta } from '../data-access/predmeti-studenta';
import { PracenjePosete } from '../data-access/ucenje/pracenje-posete';
import { SazetakPosete, UcenjeApi } from '../data-access/ucenje/ucenje.api';
import { VezbanjePage } from './vezbanje.page';

const PREDMETI = 'api/public/nalog/predmeti';
const STABLO = 'api/public/nalog/predmeti/3/vezbanje';
const PREDMET: PredmetStudenta = { id: 3, naziv: 'Uvod', prisutan: 1, predavanja: 1, tipovaZaVezbanje: 1, ocenaObjavljena: false, sifra: 'UUPR' };
const NOVI = 'api/public/nalog/vezbanje';

const TEME: TemaVezbanja[] = [{
  naziv: 'Konverzije',
  tipovi: [{ tipId: 5, naziv: 'Binarni u dekadni', putanja: ['Brojni sistemi'], poNivou: [2, 3, 0], ukupno: 5, papir: false, provereno: 4, tacno: 3 }],
}];

const ZADATAK: ZadatakVezbanja = {
  pokusajId: 41, tipId: 5, tip: 'Binarni u dekadni', tema: 'Konverzije', nivo: 2, svgId: 'svg-41',
  polja: [{ kljuc: 'a', oznaka: 'vrednost', tip: 'BROJ', odstupanje: null, odstupanjeTip: null, jedinica: null,
    zanemariVelicinu: null, zanemariRazmake: null, opcije: null }],
};

/** Vežbanje tipa (spec studentskog dela 5.4): bez bodova, tip mora biti otvoren grupi studenta. */
describe('VezbanjePage', () => {
  let fixture: ComponentFixture<VezbanjePage>;
  let http: HttpTestingController;
  /** Sažeci koje je merač poslao (lažni `UcenjeApi`: nikad mreža). */
  let posete: SazetakPosete[];

  const el = () => fixture.nativeElement as HTMLElement;

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Strana kao iz rute `/student/uupr/vezbanje/:tipId`; spisak predmeta je već zapamćen (tab Predmeti ili strana predmeta). */
  async function otvori(tipId = '5', nivo: string | null = null): Promise<void> {
    TestBed.inject(PredmetiStudenta).osvezi().subscribe();
    http.expectOne(PREDMETI).flush([PREDMET]);
    fixture = TestBed.createComponent(VezbanjePage);
    fixture.componentRef.setInput('predmet', 'uupr');
    fixture.componentRef.setInput('tipId', tipId);
    fixture.componentRef.setInput('nivo', nivo);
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
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it('otvoren tip: naziv, učinak, nivoi sa brojem; odmah izvuče zadatak svih nivoa', async () => {
    await otvori();
    http.expectOne(STABLO).flush(TEME);
    const req = http.expectOne(NOVI);
    expect(req.request.body).toEqual({ tipId: 5, nivo: null, razlog: 'PRVI' });
    req.flush(ZADATAK);
    await stabilno();
    expect(el().querySelector('h2')?.textContent).toBe('Binarni u dekadni');
    // povratak i kanonska adresa sa šifrom predmeta (spec šifre 4.1)
    expect(el().querySelector('a.nazad')?.getAttribute('href')).toBe('/student/uupr');
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith(expect.anything(), { replaceUrl: true });
    expect(el().querySelector('[data-ucinak]')?.textContent).toContain('3 od 4 tačno');
    expect(el().querySelector<HTMLButtonElement>('[data-nivo="3"]')!.disabled).toBe(true);
    expect(el().querySelector('img[data-svg="zadatak"]')).not.toBeNull();
  });

  it('tip koji nije otvoren grupi: poruka, bez zahteva za zadatak', async () => {
    await otvori('99');
    http.expectOne(STABLO).flush(TEME);
    await stabilno();
    expect(el().querySelector('[data-nije-otvoren]')?.textContent).toContain('nije otvoren za vežbanje');
    http.expectNone(NOVI);
  });

  it('neispravan id u ruti: poruka bez ijednog zahteva', async () => {
    await otvori('abc');
    http.expectNone(STABLO);
    expect(el().querySelector('[data-nije-otvoren]')).not.toBeNull();
  });

  it('nivo iz upita ide u zahtev; promena nivoa izvlači novi zadatak tog nivoa', async () => {
    await otvori('5', '1');
    http.expectOne(STABLO).flush(TEME);
    http.expectOne(NOVI).flush({ ...ZADATAK, nivo: 1 });
    await stabilno();
    el().querySelector<HTMLButtonElement>('[data-nivo="2"]')!.click();
    const req = http.expectOne(NOVI);
    expect(req.request.body).toEqual({ tipId: 5, nivo: 2, razlog: 'NIVO' });
    req.flush({ ...ZADATAK, pokusajId: 42 });
  });

  it('provera i rešenje idu preko id-ja pokušaja; prva provera ulazi u učinak', async () => {
    await otvori();
    http.expectOne(STABLO).flush(TEME);
    http.expectOne(NOVI).flush(ZADATAK);
    await stabilno();
    const input = el().querySelector<HTMLInputElement>('input[data-polje="a"]')!;
    input.value = '42';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('[data-proveri]')!.click();
    const p = http.expectOne('api/public/nalog/vezbanje/41/provera');
    expect(p.request.body).toEqual({ polja: { a: '42' } });
    p.flush({ tacno: true, ishod: { a: true } });
    await stabilno();
    expect(el().querySelector('[data-ucinak]')?.textContent).toContain('4 od 5 tačno');
    el().querySelector<HTMLButtonElement>('[data-resenje]')!.click();
    http.expectOne('api/public/nalog/vezbanje/41/resenje').flush({ resenjeSvgId: 'r-41', tacneVrednosti: {} });
    await stabilno();
    expect(el().querySelector('img[data-svg="resenje"]')).not.toBeNull();
  });

  it('"Sledeći zadatak" traži novo izvlačenje (novi: true); otvaranje strane ne', async () => {
    await otvori();
    http.expectOne(STABLO).flush(TEME);
    const prvi = http.expectOne(NOVI);
    expect(prvi.request.body).toEqual({ tipId: 5, nivo: null, razlog: 'PRVI' });
    prvi.flush(ZADATAK);
    await stabilno();
    el().querySelector<HTMLButtonElement>('[data-sledeci]')!.click();
    const req = http.expectOne(NOVI);
    expect(req.request.body).toEqual({ tipId: 5, nivo: null, novi: true, razlog: 'NOVI' });
    req.flush({ ...ZADATAK, pokusajId: 42 });
  });

  it('zadatak na času (409 na proveri): poruka servera, zadatak ostaje', async () => {
    await otvori();
    http.expectOne(STABLO).flush(TEME);
    http.expectOne(NOVI).flush(ZADATAK);
    await stabilno();
    el().querySelector<HTMLButtonElement>('[data-resenje]')!.click();
    http.expectOne('api/public/nalog/vezbanje/41/resenje')
      .flush({ reason: 'Ovaj zadatak je upravo na času; pokušaj posle.' }, { status: 409, statusText: 'Conflict' });
    await stabilno();
    expect(el().querySelector('[data-greska]')?.textContent).toContain('upravo na času');
    expect(el().querySelector('img[data-svg="zadatak"]')).not.toBeNull();
  });

  it('provera posle rešenja ne ulazi u učinak sesije', async () => {
    await otvori();
    http.expectOne(STABLO).flush(TEME);
    http.expectOne(NOVI).flush(ZADATAK);
    await stabilno();
    const pre = el().querySelector('[data-ucinak]')?.textContent;
    el().querySelector<HTMLButtonElement>('[data-resenje]')!.click();
    http.expectOne('api/public/nalog/vezbanje/41/resenje').flush({ resenjeSvgId: 'r-41', tacneVrednosti: {} });
    await stabilno();
    const input = el().querySelector<HTMLInputElement>('input[data-polje="a"]')!;
    input.value = '42';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('[data-proveri]')!.click();
    http.expectOne('api/public/nalog/vezbanje/41/provera').flush({ tacno: true, ishod: { a: true } });
    await stabilno();
    expect(el().querySelector('[data-ucinak]')?.textContent).toBe(pre);
  });

  it('409 (nema zadataka tog nivoa): poruka servera i "Novi zadatak" (razlog NOVI); bez izvučenog zadatka nema merača', async () => {
    await otvori('5', '2');
    http.expectOne(STABLO).flush(TEME);
    http.expectOne(NOVI).flush({ reason: 'Za ovaj nivo nema zadataka.' }, { status: 409, statusText: 'Conflict' });
    await stabilno();
    expect(el().querySelector('[data-greska]')?.textContent).toContain('Za ovaj nivo nema zadataka.');
    expect(el().textContent).toContain('Novi zadatak');
    expect(posete).toEqual([]);
    [...el().querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent?.includes('Novi zadatak'))!.click();
    const req = http.expectOne(NOVI);
    expect(req.request.body).toEqual({ tipId: 5, nivo: 2, novi: true, razlog: 'NOVI' });
    req.flush(ZADATAK);
    await stabilno();
    expect(posete).toEqual([expect.objectContaining({ vrsta: 'VEZBANJE', objekatId: 5 })]);
  });

  it('merač VEZBANJE (objekat = tip) kreće posle prvog izvlačenja; promena nivoa i "Sledeći" ga ne prave ponovo', async () => {
    await otvori();
    http.expectOne(STABLO).flush(TEME);
    await stabilno();
    expect(posete).toEqual([]); // server prihvata posetu tek uz izvučen zadatak tog tipa
    http.expectOne(NOVI).flush(ZADATAK);
    await stabilno();
    expect(posete).toEqual([expect.objectContaining({ vrsta: 'VEZBANJE', objekatId: 5, aktivnoSekundi: 0, ukupnoSekundi: 0 })]);
    expect(posete[0].slajdovaUkupno).toBeUndefined();

    const zavrsi = vi.spyOn(PracenjePosete.prototype, 'zavrsi');
    el().querySelector<HTMLButtonElement>('[data-nivo="2"]')!.click();
    http.expectOne(NOVI).flush({ ...ZADATAK, pokusajId: 42 });
    await stabilno();
    el().querySelector<HTMLButtonElement>('[data-sledeci]')!.click();
    http.expectOne(NOVI).flush({ ...ZADATAK, pokusajId: 43 });
    await stabilno();
    expect(zavrsi).not.toHaveBeenCalled();
    expect(new Set(posete.map(p => p.poseta)).size).toBe(1);

    fixture.destroy();
    expect(zavrsi).toHaveBeenCalledTimes(1);
  });

  it('404 na proveri (tip zatvoren u međuvremenu): poruka "nije otvoren"', async () => {
    await otvori();
    http.expectOne(STABLO).flush(TEME);
    http.expectOne(NOVI).flush(ZADATAK);
    await stabilno();
    el().querySelector<HTMLButtonElement>('[data-resenje]')!.click();
    const zavrsi = vi.spyOn(PracenjePosete.prototype, 'zavrsi');
    http.expectOne('api/public/nalog/vezbanje/41/resenje').flush({ reason: 'Nije pronađeno.' }, { status: 404, statusText: 'Not Found' });
    await stabilno();
    expect(el().querySelector('[data-nije-otvoren]')).not.toBeNull();
    expect(el().querySelector('img[data-svg="zadatak"]')).toBeNull();
    // tip je zatvoren: vreme na poruci "nije otvoren" nije vežbanje
    expect(zavrsi).toHaveBeenCalledTimes(1);
  });
});
