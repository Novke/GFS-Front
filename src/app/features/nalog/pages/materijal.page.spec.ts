import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FajloviPrezentacije } from '../../../shared/util/fajlovi';
import type { PredmetStudenta } from '../data-access/portal.models';
import { PredmetiStudenta } from '../data-access/predmeti-studenta';
import { PracenjePosete } from '../data-access/ucenje/pracenje-posete';
import { SazetakPosete, UcenjeApi } from '../data-access/ucenje/ucenje.api';
import { MaterijalPage, SANDBOX_MATERIJALA } from './materijal.page';

const PREDMETI = 'api/public/nalog/predmeti';
const FAJLOVI = 'api/public/nalog/predmeti/3/fajlovi';
const PREDMET: PredmetStudenta = { id: 3, naziv: 'Uvod', prisutan: 1, predavanja: 1, tipovaZaVezbanje: 0, ocenaObjavljena: false, sifra: 'UUPR' };

const SPISAK: FajloviPrezentacije[] = [
  { prezentacijaId: 19, naziv: 'Priprema za 1. kolokvijum', odrzana: '2026-12-02T10:00:00', fajlovi: [
    { id: 7, naziv: 'Zadaci.docx', vrsta: 'DOCX', velicina: 20480 },
    { id: 9, naziv: 'Kako se radi – Vežbe 7.html', vrsta: 'HTML', velicina: 4096 },
  ] },
];

/** Stranica HTML materijala (spec HTML materijala 2026-12-05, odluka 6): naziv iz spiska, okvir samo sa `sandbox="allow-scripts"`. */
describe('MaterijalPage', () => {
  let fixture: ComponentFixture<MaterijalPage>;
  let http: HttpTestingController;
  /** Sažeci koje je merač poslao (lažni `UcenjeApi`: nikad mreža). */
  let posete: SazetakPosete[];

  const el = () => fixture.nativeElement as HTMLElement;
  const okvir = () => el().querySelector<HTMLIFrameElement>('iframe');

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Strana kao iz rute `/student/<predmet>/materijal/:fajlId` (šifra ili broj predmeta). */
  async function otvori(fajlId = '9', predmet = 'uupr'): Promise<void> {
    fixture = TestBed.createComponent(MaterijalPage);
    fixture.componentRef.setInput('predmet', predmet);
    fixture.componentRef.setInput('fajlId', fajlId);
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
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    // spisak predmeta je već zapamćen (strana predmeta ili tab Predmeti)
    TestBed.inject(PredmetiStudenta).osvezi().subscribe();
    http.expectOne(PREDMETI).flush([PREDMET]);
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  /** Okvir koji merač strane vidi kao "trenutni" (`OpcijePracenja.okvir`), ili `undefined` bez merača. */
  const okvirMeraca = (): HTMLIFrameElement | null | undefined => {
    const merac = (fixture.componentInstance as unknown as { merac: PracenjePosete | null }).merac;
    return (merac as unknown as { opcije: { okvir?: () => HTMLIFrameElement | null } } | null)?.opcije.okvir?.();
  };

  it('HTML iz spiska: naslov bez .html, okvir sa sandbox="allow-scripts" i ničim više, src = prikaz, „Učitavam…” do učitavanja', async () => {
    await otvori();
    expect(el().querySelector('[data-ucitava]')?.textContent).toContain('Učitavam…');
    expect(okvir()).toBeNull();
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();

    expect(el().querySelector('h1')?.textContent).toBe('Kako se radi – Vežbe 7');
    expect(el().querySelector('[data-nazad]')?.getAttribute('href')).toBe('/student/uupr');
    const iframe = okvir()!;
    expect(SANDBOX_MATERIJALA).toBe('allow-scripts');
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    // tačno ovi atributi (jsdom nema `iframe.sandbox` kao DOMTokenList): bez allow-same-origin, allow, srcdoc...
    expect(iframe.getAttributeNames().sort()).toEqual(['data-materijal', 'referrerpolicy', 'sandbox', 'src', 'title']);
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(iframe.getAttribute('src')).toBe('api/public/nalog/fajlovi/9/prikaz');
    expect(iframe.getAttribute('title')).toBe('Kako se radi – Vežbe 7');
    expect(el().querySelector('[data-ucitava]')).not.toBeNull();

    iframe.dispatchEvent(new Event('load'));
    await stabilno();
    expect(el().querySelector('[data-ucitava]')).toBeNull();
    expect(okvir()).toBe(iframe);
  });

  it.each([
    ['ispiti', '/student/uupr/ispiti'],
    ['vezbanje', '/student/uupr/vezbanje'],
    ['casovi', '/student/uupr'],
    ['nesto', '/student/uupr'],
  ])('„Nazad na predmet” vraća u isti deo Materijala (?deo=%s -> %s)', async (deo, href) => {
    fixture = TestBed.createComponent(MaterijalPage);
    fixture.componentRef.setInput('predmet', '3');
    fixture.componentRef.setInput('fajlId', '9');
    fixture.componentRef.setInput('deo', deo);
    fixture.detectChanges();
    await stabilno();
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();
    expect(el().querySelector('[data-nazad]')?.getAttribute('href')).toBe(href);
  });

  it('drugo učitavanje okvira (materijal je otišao na drugu adresu): okvir se uklanja, „Otvori ponovo” pravi nov', async () => {
    await otvori();
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();
    const prvi = okvir()!;
    prvi.dispatchEvent(new Event('load'));
    prvi.dispatchEvent(new Event('load'));
    await stabilno();
    expect(okvir()).toBeNull();
    expect(el().querySelector('[data-napustio]')?.textContent).toContain('pokušao da otvori drugu stranu');

    el().querySelector<HTMLButtonElement>('[data-napustio] button')!.click();
    await stabilno();
    const drugi = okvir()!;
    expect(drugi).not.toBe(prvi);
    expect(drugi.getAttribute('sandbox')).toBe('allow-scripts');
    expect(drugi.getAttribute('src')).toBe('api/public/nalog/fajlovi/9/prikaz');
  });

  it('fajl nije u spisku, nije HTML ili predmet nije studentov (404 -> prazan spisak): "nije pronađen", bez okvira', async () => {
    await otvori('7');
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();
    expect(el().querySelector('[data-nema]')?.textContent).toContain('Materijal nije pronađen.');
    expect(okvir()).toBeNull();
    fixture.destroy();

    await otvori('99');
    http.expectOne(FAJLOVI).flush({ reason: 'Nije pronađeno.' }, { status: 404, statusText: 'Not Found' });
    await stabilno();
    expect(el().querySelector('[data-nema]')).not.toBeNull();
    expect(okvir()).toBeNull();
    fixture.destroy();

    await otvori('abc');
    http.expectNone(FAJLOVI);
    expect(el().querySelector('[data-nema]')).not.toBeNull();
    expect(el().querySelector('h1')?.textContent).toBe('Materijal');
    fixture.destroy();

    // šifra koje student nema ni u svežem spisku: bez zahteva za fajlove
    await otvori('9', 'fizi');
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectNone(FAJLOVI);
    expect(el().querySelector('[data-nema]')).not.toBeNull();
    expect(okvir()).toBeNull();
  });

  it('adresa sa brojem predmeta koji ima šifru postaje kanonska (replaceUrl), upit ostaje', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/student/3/materijal/9?deo=ispiti');
    await otvori('9', '3');
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();
    const pozivi = vi.mocked(router.navigateByUrl).mock.calls;
    expect(pozivi.map(([u]) => router.serializeUrl(u as never).split('?')[0])).toEqual(['/student/uupr/materijal/9']);
    expect(pozivi[0][1]).toEqual({ replaceUrl: true });
  });

  it('401: prijava sa povratkom na materijal; greška servera: poruka i „Pokušaj ponovo”', async () => {
    const router = TestBed.inject(Router);
    const idi = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/student/uupr/materijal/9');
    await otvori();
    http.expectOne(FAJLOVI).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    await stabilno();
    expect(idi).toHaveBeenCalledWith('student?nazad=student/uupr/materijal/9');
    expect(okvir()).toBeNull();
    fixture.destroy();

    await otvori();
    http.expectOne(FAJLOVI).flush({ reason: 'Sistemska greška.' }, { status: 500, statusText: 'Server Error' });
    await stabilno();
    expect(el().querySelector('[data-greska]')).not.toBeNull();
    el().querySelector<HTMLButtonElement>('[data-greska] button')!.click();
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();
    expect(okvir()?.getAttribute('src')).toBe('api/public/nalog/fajlovi/9/prikaz');
  });

  describe('podaci o učenju (spec 4.2): merač posete HTML', () => {
    it('merač tek kad se okvir učita (server je zabeležio /prikaz); objekat = fajl; okvir() = trenutni iframe', async () => {
      await otvori();
      http.expectOne(FAJLOVI).flush(SPISAK);
      await stabilno();
      expect(posete).toEqual([]);
      const iframe = okvir()!;
      iframe.dispatchEvent(new Event('load'));
      await stabilno();
      expect(posete).toEqual([expect.objectContaining({ vrsta: 'HTML', objekatId: 9, aktivnoSekundi: 0, ukupnoSekundi: 0 })]);
      expect(posete[0].slajdovaUkupno).toBeUndefined();
      expect(okvirMeraca()).toBe(iframe);
    });

    it('materijal je otišao: merač staje sa okvirom; „Otvori ponovo” je nova poseta tek posle učitavanja novog okvira', async () => {
      const zavrsi = vi.spyOn(PracenjePosete.prototype, 'zavrsi');
      await otvori();
      http.expectOne(FAJLOVI).flush(SPISAK);
      await stabilno();
      const prvi = okvir()!;
      prvi.dispatchEvent(new Event('load'));
      prvi.dispatchEvent(new Event('load'));
      await stabilno();
      expect(zavrsi).toHaveBeenCalledTimes(1);
      expect(okvirMeraca()).toBeUndefined();

      el().querySelector<HTMLButtonElement>('[data-napustio] button')!.click();
      await stabilno();
      expect(posete).toHaveLength(1);
      const drugi = okvir()!;
      drugi.dispatchEvent(new Event('load'));
      await stabilno();
      expect(posete).toHaveLength(2);
      expect(posete[1]).toMatchObject({ vrsta: 'HTML', objekatId: 9 });
      expect(posete[1].poseta).not.toBe(posete[0].poseta);
      expect(okvirMeraca()).toBe(drugi);
    });

    it('drugi materijal u istoj strani (promena :fajlId): stari merač se završi pre novog okvira', async () => {
      const zavrsi = vi.spyOn(PracenjePosete.prototype, 'zavrsi');
      const spisak: FajloviPrezentacije[] = [{ ...SPISAK[0], fajlovi: [...SPISAK[0].fajlovi!,
        { id: 10, naziv: 'Drugi.html', vrsta: 'HTML', velicina: 100 }] }];
      await otvori();
      http.expectOne(FAJLOVI).flush(spisak);
      await stabilno();
      okvir()!.dispatchEvent(new Event('load'));
      await stabilno();
      fixture.componentRef.setInput('fajlId', '10');
      fixture.detectChanges();
      await stabilno();
      expect(zavrsi).toHaveBeenCalledTimes(1);
      http.expectOne(FAJLOVI).flush(spisak);
      await stabilno();
      okvir()!.dispatchEvent(new Event('load'));
      await stabilno();
      // jedna poseta po materijalu (završni sažetak stare posete nosi njen id)
      expect([...new Map(posete.map(p => [p.poseta, p.objekatId])).values()]).toEqual([9, 10]);
    });
  });

  it('kraj stranice uklanja okvir', async () => {
    await otvori();
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();
    const iframe = okvir()!;
    expect(iframe.isConnected).toBe(true);
    fixture.destroy();
    expect(iframe.isConnected).toBe(false);
  });
});
