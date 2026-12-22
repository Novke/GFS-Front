import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FazaTesta, PolaganjeStudenta, TestNaNalogu } from '../data-access/testovi-studenta.models';
import { formatSata } from '../data-access/testovi-studenta.pravila';
import { PolaganjeStore } from '../data-access/polaganje.store';
import { TestPage } from './test.page';

const K = 'api/public/nalog';

@Component({ template: '<p>strana</p>' })
class Strana {}

function polaganje(d: Partial<PolaganjeStudenta> = {}): PolaganjeStudenta {
  return {
    testId: 11, naziv: 'Teorija', predmet: 'UPR', faza: 'ULAZ', ime: 'Ana', prezime: 'Kovač', indeks: 'GD5', grupaTesta: 'A',
    rokMs: null, serverVremeMs: Date.now(), maxPoena: 20, zadaci: [], predato: null, racunar: true,
    potvrdaIdentiteta: false, identitetPotvrdjen: false, rezultatDostupan: false, sledeci: null,
    ...d,
  } as PolaganjeStudenta;
}
const naSpisku = (testId: number, faza: FazaTesta = 'ULAZ', trebaKod = false): TestNaNalogu => ({
  testId, naziv: `Test ${testId}`, predmet: 'UPR', datum: '2026-12-09', trajanjeMin: 30, faza, trebaKod, samoRacunar: true,
});

/**
 * Strana testa na računaru u učionici (9.12.2026): sama ulazi u test (konzola odmah vidi studenta), posle predaje nudi
 * „Sledeći test: …“ i prelazi na njega, a sama odjava ne kreće dok sledi još jedan test.
 */
describe('TestPage na računaru', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'student/test', pathMatch: 'full', component: Strana },
          { path: 'student/test/:id', component: TestPage },
          { path: 'student', component: Strana },
          { path: 'r', component: Strana },
        ], withComponentInputBinding()),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  async function otvori(id: number, p: PolaganjeStudenta): Promise<void> {
    await harness.navigateByUrl(`/student/test/${id}`);
    http.expectOne(`${K}/testovi/${id}`).flush(p);
    harness.detectChanges();
  }

  /** Spisak koji čekaonica računara traži za „Ostali testovi“. */
  function ostali(lista: TestNaNalogu[]): void {
    http.expectOne(`${K}/testovi`).flush(lista);
    harness.detectChanges();
  }

  it('„Predaj“ sa tri prazna polja: „Prazna su još 3 polja“', async () => {
    const zadaci = [1, 2, 3].map(id => ({ zadatakId: id, rb: id, naziv: `Zadatak ${id}`, maxPoena: 2, svgId: null, rucno: false,
      polja: [{ kljuc: 'a', oznaka: 'a', tip: 'BROJ', opcije: null, jedinica: null, poeniPolja: 2 }], uneto: null, rev: 0, sacuvano: null }));
    await otvori(11, polaganje({ faza: 'U_TOKU', rokMs: Date.now() + 600_000, zadaci } as never));
    for (const r of http.match(() => true)) r.flush([naSpisku(11, 'U_TOKU')]);
    document.querySelector<HTMLButtonElement>('[data-predaj]')!.click();
    harness.detectChanges();
    expect(document.querySelector('mat-dialog-container')!.textContent).toContain('Prazna su još 3 polja. Posle predaje');
    TestBed.inject(MatDialog).closeAll();
  });

  it('računar ulazi sam jednom, bez koda: konzola odmah vidi studenta', async () => {
    await otvori(11, polaganje());
    http.expectOne(`${K}/testovi`).flush([naSpisku(11), naSpisku(10, 'PREDATO')]);
    const ulaz = http.expectOne(r => r.method === 'POST' && r.url === `${K}/testovi/11/ulaz`);
    expect(ulaz.request.body).toEqual({ kod: null, preuzmi: false });
    ulaz.flush(polaganje({ faza: 'CEKANJE' }));
    harness.detectChanges();
    expect(document.querySelector('[data-cekaonica]')).not.toBeNull();
    ostali([naSpisku(11, 'CEKANJE'), naSpisku(10, 'PREDATO')]);
    expect(document.querySelector('[data-ostali-testovi]')).toBeNull();
  });

  it('više nepredatih: ne ulazi sam ni u test čiju je stranu otvorio, nego nudi izbor', async () => {
    await otvori(11, polaganje());
    http.expectOne(`${K}/testovi`).flush([naSpisku(11), naSpisku(12)]);
    harness.detectChanges();
    ostali([naSpisku(11), naSpisku(12)]);
    http.expectNone(r => r.method === 'POST');
    expect(document.querySelector('[data-udji]')).not.toBeNull();
    expect(document.querySelector('[data-ostali-testovi] [data-izbor="12"]')).not.toBeNull();
  });

  it('iz čekaonice prelazi na pokrenut test', async () => {
    await otvori(11, polaganje({ faza: 'CEKANJE' }));
    ostali([{ ...naSpisku(11, 'CEKANJE'), pokrenut: false }, { ...naSpisku(12), pokrenut: true }]);
    expect(document.querySelector('[data-cekaonica]')).not.toBeNull();
    expect(document.querySelectorAll('[data-ostali-testovi] [data-izbor]')).toHaveLength(1);
    const pocni = document.querySelector<HTMLButtonElement>('[data-ostali-testovi] [data-pocni]')!;
    expect(pocni.textContent).toBe('Počni');
    pocni.click();
    http.expectOne(r => r.method === 'POST' && r.url === `${K}/testovi/12/ulaz`).flush(polaganje({ testId: 12, faza: 'U_TOKU' }));
    await harness.fixture.whenStable();
    expect(router.url).toBe('/student/test/12');
    http.expectOne(`${K}/testovi/12`).flush(polaganje({ testId: 12, faza: 'U_TOKU', rokMs: Date.now() + 600_000 }));
  });

  it('čekaonica: drugi test koji studentu već teče otvara se sam', async () => {
    await otvori(11, polaganje({ faza: 'CEKANJE' }));
    ostali([naSpisku(11, 'CEKANJE'), naSpisku(12, 'U_TOKU')]);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/student/test/12');
    http.expectOne(`${K}/testovi/12`).flush(polaganje({ testId: 12, faza: 'U_TOKU', rokMs: Date.now() + 600_000 }));
  });

  it('posle predaje sa više preostalih testova: na izbor, ne u onaj koji server nudi kao sledeći', async () => {
    await otvori(11, polaganje({
      faza: 'PREDATO', predato: '2026-12-22T10:20:00', sledeci: { testId: 12, naziv: 'Zadaci', ulazOtvoren: true },
    }));
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'PREDATO'), naSpisku(12), naSpisku(13)]);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/student/test');
  });

  it('telefon ne ulazi sam', async () => {
    await otvori(11, polaganje({ racunar: false }));
    http.expectOne(`${K}/testovi`).flush([naSpisku(11)]);
    http.expectNone(`${K}/testovi/11/ulaz`);
    expect(document.querySelector('[data-udji]')).not.toBeNull();
  });

  it('ulazni kod sa table: računar čeka da ga student ukuca', async () => {
    await otvori(11, polaganje());
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'ULAZ', true)]);
    harness.detectChanges();
    ostali([naSpisku(11, 'ULAZ', true)]);
    http.expectNone(`${K}/testovi/11/ulaz`);
    expect(document.querySelector('[data-kod]')).not.toBeNull();
  });

  it('posle predaje: „Sledeći test: …“ i sam prelaz na njega kad mu je ulaz otvoren', async () => {
    await otvori(11, polaganje({
      faza: 'PREDATO', predato: '2026-12-09T10:20:00', sledeci: { testId: 12, naziv: 'Zadaci', ulazOtvoren: true },
    }));
    expect(document.querySelector('[data-sledeci-test]')?.textContent).toContain('Sledeći test: Zadaci');
    expect(document.querySelector('[data-sama-odjava]')).toBeNull();
    // i spisak otvorenih testova (ne oslanja se samo na `sledeci` servera)
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'PREDATO'), naSpisku(12)]);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/student/test/12');
    http.expectOne(`${K}/testovi/12`).flush(polaganje({ testId: 12, naziv: 'Zadaci' }));
    harness.detectChanges();
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'PREDATO'), naSpisku(12)]);
    http.expectOne(r => r.method === 'POST' && r.url === `${K}/testovi/12/ulaz`).flush(polaganje({ testId: 12, faza: 'U_TOKU' }));
  });

  it('sledeći test čeka ulaz: poruka „Sledi …“, sama odjava ne kreće; bez sledećeg kreće', async () => {
    await otvori(11, polaganje({
      faza: 'PREDATO', predato: '2026-12-09T10:20:00', sledeci: { testId: 12, naziv: 'Zadaci', ulazOtvoren: false },
    }));
    expect(document.querySelector('[data-sledeci]')?.textContent).toContain('Sledi: Zadaci');
    expect(document.querySelector('[data-sledeci-test]')).toBeNull();
    expect(document.querySelector('[data-sama-odjava]')).toBeNull();
    // spisak ne nudi drugi test (ulaz zadataka još nije otvoren): strana ostaje
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'PREDATO')]);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/student/test/11');
    await harness.navigateByUrl('/student/test/13');
    http.expectOne(`${K}/testovi/13`).flush(polaganje({ testId: 13, faza: 'PREDATO', predato: '2026-12-09T11:00:00' }));
    harness.detectChanges();
    http.expectOne(`${K}/testovi`).flush([naSpisku(13, 'PREDATO')]);
    expect(document.querySelector('[data-sama-odjava]')?.textContent).toContain('sam odjavljuje');
  });

  it('test.page posle predaje ne šalje pregled: rezultat u učionici nije namerno otvorena strana rezultata', async () => {
    await otvori(11, polaganje({ faza: 'PREDATO', predato: '2026-12-09T10:20:00', rezultatDostupan: true }));
    const rezultat = http.expectOne(r => r.url === `${K}/testovi/11/rezultat`);
    expect(rezultat.request.params.has('pregled')).toBe(false);
    expect(rezultat.request.urlWithParams).toBe(`${K}/testovi/11/rezultat`);
    rezultat.flush({
      testId: 11, tipTesta: 'KOLOKVIJUM', predmet: 'UPR', datum: '2026-12-09', poeni: 12, maxPoena: 20, polozio: null,
      tacniPrikazani: false, zadaci: [], privremeno: true, cekaPregled: 0, detaljiVidljivi: false,
    });
    harness.detectChanges();
    for (const r of http.match(() => true)) r.flush(r.request.url.endsWith('/testovi') ? [naSpisku(11, 'PREDATO')] : []);
    http.expectNone(r => r.params.has('pregled'));
  });

  const drugiUredjaj = { reason: 'Test je otvoren na drugom uređaju.' };

  it('409 već na prvo čitanje (nova prijava računara = nov uređaj): „Nastavi na ovom računaru“ preuzima, strana nije prazna', async () => {
    localStorage.setItem('gfs-racunar', '1');
    await harness.navigateByUrl('/student/test/17');
    http.expectOne(`${K}/testovi/17`).flush(drugiUredjaj, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    const baner = document.querySelector('[data-drugi-uredjaj]');
    expect(baner?.textContent).toContain('Test je otvoren na drugom uređaju.');
    expect(document.querySelector('[data-greska]')).toBeNull();
    const dugme = document.querySelector<HTMLButtonElement>('[data-nastavi-ovde]')!;
    expect(dugme.textContent?.trim()).toBe('Nastavi na ovom računaru');
    dugme.click();
    const ulaz = http.expectOne(r => r.method === 'POST' && r.url === `${K}/testovi/17/ulaz`);
    expect(ulaz.request.body).toEqual({ kod: null, preuzmi: true });
    ulaz.flush(polaganje({ testId: 17, faza: 'CEKANJE' }));
    harness.detectChanges();
    ostali([naSpisku(17, 'CEKANJE')]);
    expect(document.querySelector('[data-drugi-uredjaj]')).toBeNull();
    expect(document.querySelector('[data-cekaonica]')).not.toBeNull();
    localStorage.removeItem('gfs-racunar');
  });

  it('posle predaje: server nudi test bez ulaza (stari redosled), spisak ima teoriju u toku na drugom uređaju: prelaz i „Nastavi…“', async () => {
    await otvori(15, polaganje({
      testId: 15, faza: 'PREDATO', predato: '2026-12-09T10:20:00', sledeci: { testId: 16, naziv: 'Teorija', ulazOtvoren: false },
    }));
    expect(document.querySelector('[data-sledeci]')?.textContent).toContain('Sledi: Teorija');
    http.expectOne(`${K}/testovi`).flush([naSpisku(15, 'PREDATO'), naSpisku(17, 'U_TOKU')]);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/student/test/17');
    http.expectOne(`${K}/testovi/17`).flush(drugiUredjaj, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    // ništa od predatog testa 15 ne ostaje na ekranu; nudi se preuzimanje (polaganje 15 je imalo `racunar`)
    expect(document.querySelector('[data-sledeci]')).toBeNull();
    expect(document.querySelector('[data-nastavi-ovde]')?.textContent?.trim()).toBe('Nastavi na ovom računaru');
  });

  it('„Sledeći“ na skrolovanoj strani vraća je na početak novog zadatka; kad je početak zadatka vidljiv, ne skroluje', async () => {
    const polje = { kljuc: 'a', oznaka: 'a', tip: 'BROJ', odstupanje: null, odstupanjeTip: null, jedinica: null, zanemariVelicinu: null,
      zanemariRazmake: null, opcije: null, poeniPolja: 2 };
    const z = (id: number) => ({ zadatakId: id, rb: id, naziv: `Zadatak ${id}`, maxPoena: 2, svgId: null, rucno: false, polja: [polje],
      uneto: null, rev: 0, sacuvano: null });
    await otvori(11, polaganje({ faza: 'U_TOKU', rokMs: Date.now() + 600_000, zadaci: [z(1), z(2), z(3)] } as never));
    for (const r of http.match(() => true)) r.flush(r.request.url.endsWith('/testovi') ? [naSpisku(11, 'U_TOKU')] : {});
    harness.detectChanges();
    const main = document.querySelector<HTMLElement>('main.zadatak')!;
    const skrol = vi.fn();
    main.scrollIntoView = skrol;
    main.getBoundingClientRect = () => ({ top: -300 } as DOMRect);
    document.querySelector<HTMLButtonElement>('button[data-sledeci]')!.click();
    harness.detectChanges();
    expect(skrol).toHaveBeenCalledWith({ block: 'start' });
    main.getBoundingClientRect = () => ({ top: 40 } as DOMRect);
    document.querySelector<HTMLButtonElement>('button[data-prethodni]')!.click();
    harness.detectChanges();
    expect(skrol).toHaveBeenCalledTimes(1);
    for (const r of http.match(() => true)) r.flush({});
  });

  it('odjava dok sledi još jedan test: potvrda „Imaš još test: …“; Odustani ostavlja stranu, „Ipak se odjavi“ odjavljuje', async () => {
    await otvori(11, polaganje({
      faza: 'PREDATO', predato: '2026-12-09T10:20:00', sledeci: { testId: 12, naziv: 'Teorija', ulazOtvoren: false },
    }));
    http.expectOne(`${K}/testovi`).flush([naSpisku(11, 'PREDATO')]);
    const potvrde = () => document.querySelectorAll<HTMLButtonElement>('[data-potvrdi]');
    document.querySelector<HTMLButtonElement>('[data-odjavi]')!.click();
    await vi.waitFor(() => expect(potvrde()).toHaveLength(1));
    TestBed.tick();
    expect(document.body.textContent).toContain('Imaš još test: Teorija');
    expect(document.body.textContent).toContain('Ne odjavljuj se.');
    document.querySelector<HTMLButtonElement>('[data-odustani]')!.click();
    await vi.waitFor(() => expect(potvrde()).toHaveLength(0));
    http.expectNone(`${K}/odjava`);
    expect(router.url).toBe('/student/test/11');
    document.querySelector<HTMLButtonElement>('[data-odjavi]')!.click();
    await vi.waitFor(() => expect(potvrde()).toHaveLength(1));
    TestBed.tick();
    potvrde()[0].click();
    (await vi.waitFor(() => http.expectOne(r => r.method === 'POST' && r.url === `${K}/odjava`))).flush(null);
    await vi.waitFor(() => expect(router.url).toBe('/r'));
  });

  it('sesija ugašena usred testa: računar na /r (QR), telefon na prijavu sa povratkom', async () => {
    const istekla = () => http.expectOne(`${K}/testovi/11`).flush({ reason: 'Potrebna je prijava.' }, { status: 401, statusText: 'Unauthorized' });
    localStorage.setItem('gfs-racunar', '1');
    await harness.navigateByUrl('/student/test/11');
    istekla();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/r');
    expect(localStorage.getItem('gfs-racunar')).toBeNull();

    await harness.navigateByUrl('/student/test/11');
    istekla();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/student?nazad=student%2Ftest%2F11');
  });

  describe('prekid servera tokom testa', () => {
    const polje = { kljuc: 'a', oznaka: 'a', tip: 'BROJ', odstupanje: null, odstupanjeTip: null, jedinica: null, zanemariVelicinu: null,
      zanemariRazmake: null, opcije: null, poeniPolja: 2 };
    const z = (id: number) => ({ zadatakId: id, rb: id, naziv: `Zadatak ${id}`, maxPoena: 2, svgId: null, rucno: false, polja: [polje],
      uneto: null, rev: 0, sacuvano: null });
    const text = (sel: string) => document.querySelector(sel)?.textContent?.trim().replace(/\s+/g, ' ') ?? null;
    const PUT = (r: { method: string; url: string }) => r.method === 'PUT' && /zadaci\/1$/.test(r.url);

    /** Strana u toku testa (rok za `rokZa` ms), student upiše odgovor, a PUT visi 15 s: prekid. Vreme teče samo kroz `advanceTimersByTime`. */
    async function doPrekida(rokZa: number, svgId: string | null = null): Promise<number> {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
      const rok = Date.now() + rokZa;
      await otvori(11, polaganje({ faza: 'U_TOKU', rokMs: rok, serverVremeMs: Date.now(), zadaci: [{ ...z(1), svgId }, z(2)] } as never));
      for (const r of http.match(() => true)) {
        if (svgId && r.request.url.endsWith(svgId)) r.error(new ProgressEvent('error'));
        else r.flush(r.request.url.endsWith('/testovi') ? [naSpisku(11, 'U_TOKU')] : {});
      }
      harness.detectChanges();
      const unos = document.querySelector<HTMLInputElement>('input[data-polje="a"]')!;
      unos.value = '7';
      unos.dispatchEvent(new Event('input'));
      await new Promise(r => setTimeout(r, 900)); // zadržavanje čuvanja je pravi setTimeout
      expect(http.match(PUT).length).toBe(1);
      vi.advanceTimersByTime(16_000);
      harness.detectChanges();
      return rok;
    }

    afterEach(() => {
      vi.useRealTimers();
      for (const r of http.match(() => true)) r.flush({});
    });

    it('obaveštenje je u zaglavlju, sat stoji, „čeka slanje“ i traka; novo stanje sa pomerenim rokom pušta sat', async () => {
      const rok = await doPrekida(600_000);
      expect(document.querySelector('header.vrh [data-bez-veze]')).not.toBeNull();
      expect(document.querySelector('.veza [data-bez-veze]')).toBeNull();
      expect(document.querySelector('[data-obavestenje]')?.getAttribute('aria-live')).toBe('polite');
      expect(text('[data-bez-veze]')).toContain('Server ne odgovara. Radi dalje: odgovori ostaju na ovom računaru');
      expect(document.querySelector('[data-sat-stoji]')).not.toBeNull();
      expect(document.querySelector('[data-sat]')?.getAttribute('aria-label')).toContain('sat stoji');
      expect(text('[data-cuvanje]')).toBe('Sačuvano na ovom računaru; šalje se kad se veza vrati.');
      expect(text('[data-stavka="1"] .sz')).toBe('čeka slanje');
      expect(text('[data-stavka="2"] .sz')).toBe('prazan');
      expect(text('footer.dno .tiho')).toBe('Čeka slanje: 1 zadatak.');

      const zamrznut = text('[data-sat]');
      vi.advanceTimersByTime(25_000); // ukupno ~41 s: stanje se čita na ~30-35 s od otvaranja, odgovora nema
      harness.detectChanges();
      expect(text('[data-sat]')).toBe(zamrznut);

      // server je odgovorio sa rokom pomerenim za zastoj
      const sada = Date.now();
      const citanje = http.match(r => r.method === 'GET' && r.url === `${K}/testovi/11`);
      expect(citanje.length).toBeGreaterThan(0);
      citanje[0].flush(polaganje({ faza: 'U_TOKU', rokMs: rok + 300_000, serverVremeMs: sada, zadaci: [z(1), z(2)] } as never));
      harness.detectChanges();
      expect(document.querySelector('[data-bez-veze]')).toBeNull();
      expect(document.querySelector('[data-sat-stoji]')).toBeNull();
      expect(text('[data-sat]')).toBe(formatSata(rok + 300_000 - sada));
    });

    it('slika tekućeg zadatka: tokom prekida kaže da čeka vezu, a čim se veza vrati traži se odmah', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.999); // njen sopstveni ponovni pokušaj je tek za ~3 s
      const rok = await doPrekida(600_000, 'svg-1');
      const slika = (r: { url: string }) => r.url === 'api/public/mediji/svg-1';
      expect(text('[data-slika-ceka]')).toBe('Slika zadatka će se učitati kad se veza vrati.');
      expect(http.match(slika)).toEqual([]);
      vi.advanceTimersByTime(25_000);
      const citanje = http.match(r => r.method === 'GET' && r.url === `${K}/testovi/11`);
      citanje[0].flush(polaganje({ faza: 'U_TOKU', rokMs: rok, serverVremeMs: Date.now(),
        zadaci: [{ ...z(1), svgId: 'svg-1' }, z(2)] } as never));
      harness.detectChanges();
      expect(http.match(slika).length).toBe(1);
      expect(text('[data-slika-ceka]')).toBe('Slika zadatka se učitava…');
      vi.restoreAllMocks();
    });

    it('kad pravi rok istekne usred prekida, 0:00 i dalje čuva (logika roka je netaknuta), a prikaz ostaje zamrznut', async () => {
      await doPrekida(18_000); // prekid je otkriven posle ~16 s; pravi rok ističe 2 s kasnije
      const sacuvajSve = vi.spyOn(harness.routeDebugElement!.injector.get(PolaganjeStore), 'sacuvajSve');
      expect(sacuvajSve).not.toHaveBeenCalled();
      const zamrznut = text('[data-sat]');
      expect(zamrznut).not.toBe('0:00');
      vi.advanceTimersByTime(5_000);
      harness.detectChanges();
      expect(sacuvajSve, 'na 0:00 strana poziva sacuvajSve').toHaveBeenCalled();
      expect(http.match(PUT).length, 'i šalje ponovo').toBeGreaterThan(0);
      expect(text('[data-sat]')).toBe(zamrznut);
    });
  });
});
