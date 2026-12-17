import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatIconRegistry } from '@angular/material/icon';
import { FakeMatIconRegistry } from '@angular/material/icon/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MojZadatak, PredmetStudenta, TemaVezbanja } from '../data-access/portal.models';
import { PredmetiStudenta } from '../data-access/predmeti-studenta';
import { PredmetPage } from './predmet.page';

const PREDMETI = 'api/public/nalog/predmeti';
const P = 'api/public/nalog/predmeti/3';

/** Predmet bez šifre (adresa sa brojem, `/student/3`); {@link SA_SIFROM} je isti predmet sa šifrom. */
const PREDMET: PredmetStudenta = { id: 3, naziv: 'Uvod u primenu računara', prisutan: 2, predavanja: 3, tipovaZaVezbanje: 1, ocenaObjavljena: false };
const SA_SIFROM: PredmetStudenta = { ...PREDMET, sifra: 'UUPR' };

const MOJ: MojZadatak = {
  rundaId: 8, vreme: '2026-10-28T10:20:00', prezentacijaId: 4, prezentacija: 'Vežbe 3', slajdId: 30, slajd: 'Konverzija',
  tip: 'Binarni u dekadni', svgId: 'z-8', resenjeSvgId: 'r-8',
  polja: [{ kljuc: 'a', oznaka: 'a) vrednost', tip: 'BROJ', odstupanje: null, odstupanjeTip: null, jedinica: null,
    zanemariVelicinu: null, zanemariRazmake: null, opcije: null }],
  uneto: { a: '45' }, ishod: { a: true }, tacno: true,
  tacneVrednosti: { a: { broj: 45, prihvatljivi: null, tacna: null, tacne: null } }, tipId: 5, vezbanjeOtvoreno: true,
};

const TEME: TemaVezbanja[] = [
  { naziv: 'Konverzije', tipovi: [
    { tipId: 5, naziv: 'Binarni u dekadni', putanja: [], poNivou: [1, 2, 0], ukupno: 3, papir: false, provereno: 2, tacno: 1 }] },
  { naziv: 'Aritmetika', tipovi: [
    { tipId: 6, naziv: 'Sabiranje', putanja: [], poNivou: [1, 0, 0], ukupno: 1, papir: false, provereno: 0, tacno: 0 }] },
];

/**
 * Strana predmeta (spec studentskog dela 12.2): kartice Materijali, Istorija, Ocena; ništa o oceni pre objave. Materijali u tri
 * dela (spec materijala 2026-12-07, odeljak 7): Časovi, Ispiti, Vežbanje.
 */
describe('PredmetPage', () => {
  let fixture: ComponentFixture<PredmetPage>;
  let http: HttpTestingController;

  const el = () => fixture.nativeElement as HTMLElement;

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const dugme = (deo: string) => el().querySelector<HTMLElement>(`[data-deo="${deo}"]`)!;

  /** Strana kao iz rute `/student/<predmet>[/<odeljak>]` (`withComponentInputBinding`). */
  async function otvori(odeljak: string | null = null, predmet = '3'): Promise<void> {
    fixture = TestBed.createComponent(PredmetPage);
    fixture.componentRef.setInput('predmet', predmet);
    fixture.componentRef.setInput('odeljak', odeljak);
    fixture.detectChanges();
    await stabilno();
  }

  beforeEach(() => {
    // ponedeljak 7. 12. 2026. u 9:00 (ispiti su predstojeći ili prošli prema današnjem danu); samo Date je lažan
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 7, 9, 0));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: MatIconRegistry, useClass: FakeMatIconRegistry },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
    vi.useRealTimers();
  });

  it('Materijali: tri dugmeta sa brojevima, podrazumevano Časovi (pregled prezentacije); Vežbanje kroz /vezbanje', async () => {
    await otvori();
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/prezentacije`).flush([{ id: 4, naziv: 'Vežbe 3', odrzana: '2026-10-28T11:30:00', slajdova: 12 }]);
    http.expectOne(`${P}/fajlovi`).flush([]);
    http.expectOne(`${P}/vezbanje`).flush(TEME);
    http.expectNone(`${P}/ocena`);
    http.expectNone(`${P}/prisustvo`);
    await stabilno();
    expect(el().querySelector('h1')?.textContent).toContain('Uvod u primenu računara');
    expect(dugme('casovi').textContent).toContain('Časovi · 1');
    expect(dugme('casovi').getAttribute('aria-current')).toBe('page');
    expect(dugme('ispiti').textContent?.trim()).toBe('Ispiti');
    expect(dugme('ispiti').querySelector('[data-tacka-ispita]')).toBeNull();
    // broj tipova (kao „n tipova za vežbanje” na tabu Predmeti), ne broj tema
    expect(dugme('vezbanje').textContent).toContain('Vežbanje · 2');
    expect(el().querySelector('[data-prezentacija="4"]')?.getAttribute('href')).toBe('/student/prezentacija/4');
    expect(el().querySelector('[data-cas="4"]')?.textContent).toContain('održana 28. 10. · 12 slajdova');
    expect(el().querySelector('[data-tip]')).toBeNull();
    expect(el().textContent).not.toMatch(/banka/i);

    fixture.componentRef.setInput('odeljak', 'vezbanje');
    await stabilno();
    expect(dugme('vezbanje').getAttribute('aria-current')).toBe('page');
    expect(el().querySelector('[data-cas]')).toBeNull();
    const tip = el().querySelector('[data-tip="5"]')!;
    expect(tip.getAttribute('href')).toBe('/student/3/vezbanje/5');
    expect(tip.textContent).toContain('1 od 2 tačno');
    // ista kartica, bez novog zahteva
    http.expectNone(`${P}/prezentacije`);
  });

  it('Časovi: unija spiskova po prezentaciji, od najnovije (otvorena), fajlovi u svom redu, Preuzmi i „Pošalji mi na mejl”', async () => {
    await otvori();
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/prezentacije`).flush([
      { id: 2, naziv: 'Vežbe 1', odrzana: '2026-10-14T10:00:00', slajdova: 24, vezba: 1, ispit: null, ispitDatum: null },
      { id: 4, naziv: 'Vežbe 3', odrzana: '2026-10-28T11:30:00', slajdova: 12, vezba: 3, ispit: null, ispitDatum: null },
    ]);
    http.expectOne(`${P}/vezbanje`).flush([]);
    http.expectOne(`${P}/fajlovi`).flush([
      { prezentacijaId: 4, naziv: 'Vežbe 3', odrzana: '2026-10-28T11:30:00', vezba: 3, ispit: null, ispitDatum: null, fajlovi: [
        { id: 7, naziv: 'Zadaci.docx', vrsta: 'DOCX', velicina: 20480 }, { id: 8, naziv: 'Podaci.xlsx', vrsta: 'XLSX', velicina: 2048 },
        { id: 9, naziv: 'Kako se radi.html', vrsta: 'HTML', velicina: 4096 }] },
      // samo u spisku fajlova (bez pregleda)
      { prezentacijaId: 3, naziv: 'Vežbe 2', odrzana: '2026-10-21T10:00:00', fajlovi: [{ id: 6, naziv: 'Tabela.xlsx', vrsta: 'XLSX', velicina: 999 }] },
    ]);
    await stabilno();
    const redovi = [...el().querySelectorAll<HTMLDetailsElement>('details[data-cas]')];
    expect(redovi.map(r => r.dataset['cas'])).toEqual(['4', '3', '2']);
    expect(redovi.map(r => r.open)).toEqual([true, false, false]);
    expect(dugme('casovi').textContent).toContain('Časovi · 3');
    expect(redovi[0].querySelector('[data-broj-vezbe]')?.textContent).toBe('3');
    expect(redovi[0].querySelector('[data-broj-fajlova]')?.textContent?.replace(/\s+/gu, ' ').trim()).toBe('3 fajla');
    expect(redovi[2].querySelector('[data-broj-fajlova]')).toBeNull();
    // red samo iz spiska fajlova nema „Pogledaj prezentaciju”
    expect(redovi[1].querySelector('[data-prezentacija]')).toBeNull();
    expect(redovi[1].querySelector('[data-fajl="6"]')).not.toBeNull();
    expect(redovi[2].querySelector('[data-prezentacija="2"]')?.getAttribute('href')).toBe('/student/prezentacija/2');

    // HTML: „Otvori” vodi na stranicu materijala ovog predmeta; Word i Excel nemaju „Otvori”
    const prvi = redovi[0];
    expect(prvi.querySelector('[data-fajl="9"] [data-otvori]')?.getAttribute('href')).toBe('/student/3/materijal/9');
    expect(prvi.querySelector('[data-fajl="9"] [data-preuzmi]')?.getAttribute('href')).toBe('api/public/nalog/fajlovi/9');
    expect(prvi.querySelectorAll('[data-otvori]')).toHaveLength(1);
    expect(prvi.querySelector('[data-fajl="7"] [data-preuzmi]')?.getAttribute('href')).toBe('api/public/nalog/fajlovi/7');
    prvi.querySelector<HTMLButtonElement>('[data-fajl="7"] [data-mejl]')!.click();
    const r = http.expectOne('api/public/nalog/fajlovi/7/mejl');
    expect(r.request.method).toBe('POST');
    r.flush({ poslatoNa: 'n•••@gmail.com' }, { status: 202, statusText: 'Accepted' });
    await stabilno();
    expect(el().querySelector('[data-fajl="7"] [data-poruka]')?.textContent).toBe('Poslato na n•••@gmail.com.');
    prvi.querySelector<HTMLButtonElement>('[data-fajl="8"] [data-mejl]')!.click();
    http.expectOne('api/public/nalog/fajlovi/8/mejl')
      .flush({ reason: 'Već si poslao dosta fajlova. Pokušaj ponovo za sat.' }, { status: 429, statusText: 'Too Many Requests' });
    await stabilno();
    expect(el().querySelector('[data-fajl="8"] [data-poruka]')?.textContent).toContain('Već si poslao dosta fajlova.');
  });

  it('Materijali: stari backend (404 na fajlove, bez novih polja): Časovi bez spajalice, Ispiti prazni, ostalo radi', async () => {
    await otvori();
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/prezentacije`).flush([{ id: 4, naziv: 'Vežbe 3', odrzana: '2026-10-28T11:30:00', slajdova: 12 }]);
    http.expectOne(`${P}/vezbanje`).flush([]);
    http.expectOne(`${P}/fajlovi`).flush({ reason: 'Nije pronađeno.' }, { status: 404, statusText: 'Not Found' });
    await stabilno();
    expect(el().querySelector('[data-fajl]')).toBeNull();
    expect(el().querySelector('[data-broj-fajlova]')).toBeNull();
    expect(el().querySelector('[data-prezentacija="4"]')).not.toBeNull();
    fixture.componentRef.setInput('odeljak', 'ispiti');
    await stabilno();
    expect(el().querySelector('[data-nema-ispita]')?.textContent).toBe('Ovde će biti priprema za kolokvijume i ispite kad je nastavnik objavi.');
  });

  it('Ispiti: kartica po pripremi, predstojeći po datumu pa bez datuma, pa „Prošli ispiti”; održana priprema nije pod Časovima', async () => {
    await otvori('ispiti');
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/prezentacije`).flush([
      { id: 4, naziv: 'Vežbe 3', odrzana: '2026-10-28T11:30:00', slajdova: 12, vezba: 3, ispit: null, ispitDatum: null },
      // održana priprema: pod Ispitima, sa pregledom
      { id: 19, naziv: 'Priprema za 1. kolokvijum', odrzana: '2026-12-02T10:00:00', slajdova: 39, vezba: null,
        ispit: '1. kolokvijum', ispitDatum: '2026-12-09' },
      { id: 12, naziv: 'Stari rok', odrzana: '2026-06-01T10:00:00', slajdova: 5, vezba: null, ispit: 'Junski rok', ispitDatum: '2026-06-10' },
    ]);
    http.expectOne(`${P}/vezbanje`).flush([]);
    http.expectOne(`${P}/fajlovi`).flush([
      { prezentacijaId: 19, naziv: 'Priprema za 1. kolokvijum', odrzana: '2026-12-02T10:00:00', vezba: null, ispit: '1. kolokvijum',
        ispitDatum: '2026-12-09', fajlovi: [
          { id: 31, naziv: 'Skripta.html', vrsta: 'HTML', velicina: 40960 }, { id: 32, naziv: 'Kako se radi.html', vrsta: 'HTML', velicina: 30720 },
          { id: 33, naziv: 'Stari rokovi.pdf', vrsta: 'PDF', velicina: 204800 }] },
      // neodržana priprema (samo fajlovi), bez datuma
      { prezentacijaId: 20, naziv: 'Teorija – pitanja', odrzana: null, vezba: null, ispit: 'Teorija', ispitDatum: null,
        fajlovi: [{ id: 41, naziv: 'Pitanja.html', vrsta: 'HTML', velicina: 1024 }] },
      // neodržana priprema, sutra
      { prezentacijaId: 21, naziv: 'Probni zadaci', odrzana: null, vezba: null, ispit: 'Word', ispitDatum: '2026-12-08', fajlovi: [] },
    ]);
    await stabilno();
    expect(dugme('ispiti').getAttribute('aria-current')).toBe('page');
    expect(dugme('ispiti').querySelector('[data-tacka-ispita]')).not.toBeNull();
    expect(dugme('casovi').textContent).toContain('Časovi · 1');
    const kartice = [...el().querySelectorAll<HTMLElement>('[data-ispit]')];
    expect(kartice.map(k => k.dataset['ispit'])).toEqual(['21', '19', '20', '12']);
    expect(kartice.map(k => k.querySelector('h3, h4')?.textContent)).toEqual(['Word', '1. kolokvijum', 'Teorija', 'Junski rok']);
    expect(kartice.map(k => k.querySelector('[data-kada]')?.textContent ?? null))
      .toEqual(['utorak 8. 12. · sutra', 'sreda 9. 12. · za 2 dana', null, 'sreda 10. 6.']);
    // „Prošli ispiti” tačno ispred prve prošle
    expect(el().querySelector('[data-prosli]')?.nextElementSibling).toBe(kartice[3]);
    expect(kartice[3].querySelector('h4')).not.toBeNull();

    const kol = kartice[1];
    expect(kol.textContent).toContain('Priprema za 1. kolokvijum');
    const velika = [...kol.querySelectorAll('[data-otvori-veliko]')];
    expect(velika.map(a => a.getAttribute('href'))).toEqual([
      '/student/3/materijal/31?deo=ispiti', '/student/3/materijal/32?deo=ispiti']);
    expect(velika[0].textContent).toContain('Skripta');
    expect(velika[0].textContent).not.toContain('.html');
    // HTML nije i u spisku; PDF je u spisku sa Preuzmi
    expect(kol.querySelector('[data-fajl="31"]')).toBeNull();
    expect(kol.querySelector('[data-fajl="33"] [data-preuzmi]')?.getAttribute('href')).toBe('api/public/nalog/fajlovi/33');
    expect(kol.querySelector('[data-prezentacija="19"]')?.getAttribute('href')).toBe('/student/prezentacija/19');
    // neodržana priprema: fajlovi da, „Pogledaj prezentaciju” ne
    expect(kartice[2].querySelector('[data-otvori-veliko="41"]')).not.toBeNull();
    expect(kartice[2].querySelector('[data-prezentacija]')).toBeNull();

    fixture.componentRef.setInput('odeljak', null);
    await stabilno();
    expect([...el().querySelectorAll<HTMLElement>('[data-cas]')].map(r => r.dataset['cas'])).toEqual(['4']);
  });

  it('Ispiti bez predstojećeg nemaju tačku; adresa je kanonska pa nema navigacije', async () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/student/3');
    const navigacija = vi.spyOn(router, 'navigateByUrl');
    await otvori();
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/prezentacije`).flush([
      { id: 12, naziv: 'Stari rok', odrzana: '2026-06-01T10:00:00', slajdova: 5, vezba: null, ispit: 'Junski rok', ispitDatum: '2026-06-10' },
    ]);
    http.expectOne(`${P}/vezbanje`).flush([]);
    http.expectOne(`${P}/fajlovi`).flush([]);
    await stabilno();
    expect(dugme('casovi').getAttribute('aria-current')).toBe('page');
    expect(el().querySelector('[data-nema-casova]')?.textContent).toContain('Prezentacija se pojavi ovde posle časa');
    expect(dugme('ispiti').querySelector('[data-tacka-ispita]')).toBeNull();
    expect(navigacija).not.toHaveBeenCalled();
  });

  it.each([
    ['3', null, '/student/3', '/student/uupr'],
    ['UuPr', 'casovi', '/student/UuPr/casovi', '/student/uupr'],
    ['3', 'ispiti', '/student/3/ispiti', '/student/uupr/ispiti'],
  ] as const)('šifra u adresi (spec 4.1): /student/%s/%s se zamenjuje kanonskom (replaceUrl), bez novog učitavanja', async (seg, odeljak, url, cilj) => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue(url);
    const navigacija = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await otvori(odeljak, seg);
    http.expectOne(PREDMETI).flush([SA_SIFROM]);
    await stabilno();
    expect(navigacija).toHaveBeenCalledTimes(1);
    const [stablo, opcije] = navigacija.mock.calls[0];
    expect(router.serializeUrl(stablo as never)).toBe(cilj);
    expect(opcije).toEqual({ replaceUrl: true });
    // kanonski segment iste strane ne traži predmet ni kartice ponovo
    fixture.componentRef.setInput('predmet', 'uupr');
    fixture.componentRef.setInput('odeljak', odeljak === 'casovi' ? null : odeljak);
    await stabilno();
    http.expectNone(PREDMETI);
    http.match(() => true).forEach(r => r.flush([]));
    await stabilno();
  });

  it('šifra koje student nema (ni posle svežeg spiska): "Predmet nije pronađen."', async () => {
    TestBed.inject(PredmetiStudenta).zaboravi();
    await otvori(null, 'fizi');
    http.expectOne(PREDMETI).flush([SA_SIFROM]);
    await stabilno();
    expect(el().querySelector('[data-nema]')).not.toBeNull();
  });

  it('zapamćen spisak bez tražene šifre (upravo dodata): pita server još jednom', async () => {
    const predmeti = TestBed.inject(PredmetiStudenta);
    predmeti.osvezi().subscribe();
    http.expectOne(PREDMETI).flush([PREDMET]);
    await otvori(null, 'uupr');
    http.expectOne(PREDMETI).flush([SA_SIFROM]);
    await stabilno();
    expect(el().querySelector('[data-nema]')).toBeNull();
    expect(el().querySelector('h1')?.textContent).toContain('Uvod u primenu računara');
    http.match(() => true).forEach(r => r.flush([]));
    await stabilno();
  });

  it('Istorija: prisustvo (bez bodova) i moji zadaci sa časa sa "Vežbaj ovaj tip"', async () => {
    await otvori('istorija');
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/prisustvo`).flush({ prisutan: 1, ukupno: 2, predavanja: [
      { id: 11, datum: '2026-10-28', redniBroj: 2, tema: 'Petlje', grupa: 'GD-2025', svojaGrupa: true, aktivnost: 'ZADATAK', cekiranU: null },
      { id: 10, datum: '2026-10-21', redniBroj: 1, tema: null, grupa: 'GD-2024', svojaGrupa: false, aktivnost: null, cekiranU: null },
    ] });
    http.expectOne(`${P}/moji-zadaci`).flush([MOJ]);
    await stabilno();
    expect(el().querySelector('[data-prisustvo]')?.textContent).toContain('Prisutan na 1 od 2');
    expect(el().querySelector('[data-predavanje="10"]')?.textContent).toContain('sa grupom GD-2024');
    expect(el().querySelector('[data-predavanje="10"]')?.textContent).toContain('Nije bio');
    const moj = el().querySelector('[data-moj-zadatak="8"]')!;
    expect(moj.textContent).toContain('45');
    expect(moj.querySelector('[data-tacno]')).toBeNull();
    expect(moj.querySelector('[data-vezbaj]')?.getAttribute('href')).toBe('/student/3/vezbanje/5');
    [...moj.querySelectorAll('button')].find(b => b.textContent?.includes('Prikaži rešenje'))!.click();
    fixture.detectChanges();
    expect(moj.querySelector('[data-tacno]')?.textContent).toContain('45');
    expect(moj.querySelector('img[data-svg="resenje"]')?.getAttribute('src')).toBe('api/public/mediji/r-8');
  });

  it('Ocena pre objave: samo poruka, nijedan broj', async () => {
    await otvori('ocena');
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/ocena`).flush({ objavljeno: false, objavljenoU: null, ocena: null });
    await stabilno();
    expect(el().querySelector('[data-nije-objavljeno]')).not.toBeNull();
    expect(el().querySelector('[data-ocena]')).toBeNull();
  });

  it('Ocena posle objave: predlog, delovi i testovi iz snimka', async () => {
    await otvori('ocena');
    http.expectOne(PREDMETI).flush([{ ...PREDMET, ocenaObjavljena: true }]);
    await stabilno();
    http.expectOne(`${P}/ocena`).flush({ objavljeno: true, objavljenoU: '2026-10-29T10:00:00', ocena: {
      predlogOcene: 8, ukupno: 71.5, poeniPredispitne: 40, poeniAktivnost: 10, poeniDomaci: 30,
      testovi: [{ naziv: 'Kolokvijum 1', poeni: 31.5 }, { naziv: 'Kolokvijum 2', poeni: null }] } });
    await stabilno();
    expect(el().querySelector('[data-ocena]')?.textContent).toContain('8');
    const tekst = el().textContent!;
    expect(tekst).toContain('Kolokvijum 1');
    expect(tekst).toContain('31,5');
    expect(tekst).toContain('71,5');
  });

  it('predmet koji student ne sluša: "Predmet nije pronađen.", bez zahteva kartica', async () => {
    await otvori(null, '9');
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    expect(el().querySelector('[data-nema]')).not.toBeNull();
    http.expectNone(`api/public/nalog/predmeti/9/prezentacije`);
  });

  it('404 kartice (predmet više nije dostupan): poruka; 401: prijava sa povratkom', async () => {
    await otvori('ocena');
    http.expectOne(PREDMETI).flush([PREDMET]);
    await stabilno();
    http.expectOne(`${P}/ocena`).flush({ reason: 'Nije pronađeno.' }, { status: 404, statusText: 'Not Found' });
    await stabilno();
    expect(el().querySelector('[data-nema]')).not.toBeNull();

    fixture.destroy();
    TestBed.inject(PredmetiStudenta).zaboravi();
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/student/3/ocena');
    const navigacija = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await otvori('ocena');
    http.expectOne(PREDMETI).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    await stabilno();
    expect(navigacija).toHaveBeenCalledExactlyOnceWith('student?nazad=student/3/ocena');
  });
});
