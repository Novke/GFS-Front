import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FajloviPrezentacije } from '../../../shared/util/fajlovi';
import { MaterijalPage, SANDBOX_MATERIJALA } from './materijal.page';

const FAJLOVI = 'api/public/nalog/predmeti/3/fajlovi';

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

  const el = () => fixture.nativeElement as HTMLElement;
  const okvir = () => el().querySelector<HTMLIFrameElement>('iframe');

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function otvori(fajlId = '9', predmetId = '3'): Promise<void> {
    fixture = TestBed.createComponent(MaterijalPage);
    fixture.componentRef.setInput('predmetId', predmetId);
    fixture.componentRef.setInput('fajlId', fajlId);
    fixture.detectChanges();
    await stabilno();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
  });

  it('HTML iz spiska: naslov bez .html, okvir sa sandbox="allow-scripts" i ničim više, src = prikaz, „Učitavam…” do učitavanja', async () => {
    await otvori();
    expect(el().querySelector('[data-ucitava]')?.textContent).toContain('Učitavam…');
    expect(okvir()).toBeNull();
    http.expectOne(FAJLOVI).flush(SPISAK);
    await stabilno();

    expect(el().querySelector('h1')?.textContent).toBe('Kako se radi – Vežbe 7');
    expect(el().querySelector('[data-nazad]')?.getAttribute('href')).toBe('/nalog/predmet/3');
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
    ['ispiti', '/nalog/predmet/3?deo=ispiti'],
    ['vezbanje', '/nalog/predmet/3?deo=vezbanje'],
    ['casovi', '/nalog/predmet/3'],
    ['nesto', '/nalog/predmet/3'],
  ])('„Nazad na predmet” vraća u isti deo Materijala (?deo=%s -> %s)', async (deo, href) => {
    fixture = TestBed.createComponent(MaterijalPage);
    fixture.componentRef.setInput('predmetId', '3');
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
  });

  it('401: prijava sa povratkom na materijal; greška servera: poruka i „Pokušaj ponovo”', async () => {
    const router = TestBed.inject(Router);
    const idi = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/nalog/predmet/3/materijal/9');
    await otvori();
    http.expectOne(FAJLOVI).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    await stabilno();
    expect(idi).toHaveBeenCalledWith('nalog?nazad=nalog/predmet/3/materijal/9');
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
