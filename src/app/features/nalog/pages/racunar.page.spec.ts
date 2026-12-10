import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VRSTA_UREDJAJA, VrstaUredjaja } from '../../../shared/util/vrsta-uredjaja';
import type { NacinPrijave, StudentJa } from '../data-access/nalog.models';
import { NALOG_POCETNA, PORUKA_ODJAVI_NASTAVNIKA } from '../data-access/nalog.pravila';
import { SesijaStudenta } from '../data-access/sesija-studenta';
import type { ZahtevRacunara } from '../data-access/testovi-studenta.models';
import { RacunarPage } from './racunar.page';

const K = 'api/public/nalog';
const STANJE = `${K}/stanje`;
const JA = `${K}/ja`;
const ODJAVA = `${K}/odjava`;
const ZAHTEV = `${K}/racunar/zahtev`;
const KLJUC_RACUNARA = 'gfs-racunar';

const ja = (nacin: NacinPrijave | undefined): StudentJa => ({
  indeks: 'GD12', ime: 'Ana', prezime: 'Kiš', maskaMejla: null, uredjaji: [], moodlePovezan: false,
  ...(nacin ? { nacin } : {}),
});

/** jsdom nema canvas (`test-setup` vraća `null`); paket `qrcode` crta QR preko ovo malo 2D metoda. */
const lazni2d = {
  clearRect: () => undefined,
  createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData: () => undefined,
};

const zahtev = (): ZahtevRacunara => ({ token: 'tok-123', broj: '4827', isticeMs: Date.now() + 120_000, serverVremeMs: Date.now() });

/**
 * Strana `/test` (spec „Prijava na računaru” 5.3 i 5.9): telefon dobija uputstvo i skener umesto QR-a i šalje samo `GET stanje`;
 * student prijavljen kodom ili preko Moodle-a na računaru dobija jedno dugme do QR-a (odjava samo ovog pregledača), a `RACUNAR`
 * sesija ostaje kao ranije; 409 „Odjavi se kao nastavnik.” dobija link „Testovi”.
 */
describe('RacunarPage (/test)', () => {
  let fixture: ComponentFixture<RacunarPage>;
  let http: HttpTestingController;
  let navigacija: ReturnType<typeof vi.spyOn>;
  let vrsta: VrstaUredjaja;

  const el = () => fixture.nativeElement as HTMLElement;
  const tekst = () => el().textContent ?? '';
  const nadji = <T extends Element = HTMLElement>(s: string) => el().querySelector<T>(s);
  const posalji = (url: string) => http.expectOne(r => r.method === 'POST' && r.url === url);

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function otvori(): void {
    fixture = TestBed.createComponent(RacunarPage);
    fixture.detectChanges();
  }

  /** Računar sa sesijom: `stanje` true, pa `ja` sa datim načinom. */
  async function prijavljenNaRacunaru(nacin: NacinPrijave | undefined): Promise<void> {
    otvori();
    http.expectOne(STANJE).flush({ prijavljen: true });
    http.expectOne(JA).flush(ja(nacin));
    await stabilno();
  }

  beforeEach(() => {
    // Samo sekundni otkucaj strane je lažan: bez njega bi QR za 1 s počeo da pita `GET racunar/zahtev` (čekanje odobrenja).
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(lazni2d as never);
    localStorage.clear();
    vrsta = 'racunar';
    TestBed.configureTestingModule({
      // fabrika se zove tek pri pravljenju strane, pa `vrsta` iz ugnežđenog `beforeEach` stiže na vreme
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: VRSTA_UREDJAJA, useFactory: () => vrsta }],
    });
    http = TestBed.inject(HttpTestingController);
    navigacija = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('računar', () => {
    it('racunarBezSesijeQr: stanje bez prijave -> POST zahtev -> QR i broj', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false });
      posalji(ZAHTEV).flush(zahtev());
      await stabilno();
      expect(nadji('[data-qr]')).not.toBeNull();
      expect(nadji('[data-broj]')?.textContent?.trim()).toBe('4827');
      http.expectNone(JA);
    });

    it.each<NacinPrijave | undefined>(['KOD', 'LTI', undefined])(
      'kodILtiSesijaJednoDugmeDoQr (%s): bez „Nastavi kao”, glavno dugme odjavljuje ovaj pregledač i pokazuje QR',
      async nacin => {
        await prijavljenNaRacunaru(nacin);
        expect(nadji('h2')?.textContent?.trim()).toBe('Na ovom računaru je prijavljen');
        expect(nadji('[data-prijavljen]')?.textContent).toContain('Ana Kiš');
        expect(tekst()).toContain('Za test se ovaj računar prijavljuje posebno, preko QR koda. Telefon ostaje prijavljen.');
        expect(nadji('[data-prijavi-racunar]')?.textContent?.trim()).toBe('Prijavi ovaj računar za test');
        expect(nadji('[data-nazad-na-nalog]')?.textContent?.trim()).toBe('Nazad na nalog');
        expect(tekst()).not.toContain('Nastavi kao');
        expect(nadji('[data-nastavi]')).toBeNull();
        expect(nadji('[data-odjavi-prijavi]')).toBeNull();

        nadji<HTMLButtonElement>('[data-prijavi-racunar]')!.click();
        // odjava ide pre zahteva: dok ne stigne odgovor, zahteva za QR nema
        http.expectNone(r => r.method === 'POST' && r.url === ZAHTEV);
        posalji(ODJAVA).flush(null);
        posalji(ZAHTEV).flush(zahtev());
        await stabilno();
        expect(nadji('[data-qr]')).not.toBeNull();
        expect(nadji('[data-broj]')?.textContent?.trim()).toBe('4827');
        expect(TestBed.inject(SesijaStudenta).ja()).toBeNull();
        expect(localStorage.getItem(KLJUC_RACUNARA)).toBeNull();
      },
    );

    it('kodSesija: dvostruki klik na glavno dugme šalje jednu odjavu', async () => {
      await prijavljenNaRacunaru('KOD');
      const dugme = nadji<HTMLButtonElement>('[data-prijavi-racunar]')!;
      dugme.click();
      dugme.click();
      posalji(ODJAVA).flush(null, { status: 401, statusText: 'Unauthorized' });
      posalji(ZAHTEV).flush(zahtev());
      await stabilno();
      expect(nadji('[data-qr]')).not.toBeNull();
    });

    it('racunarSesijaKaoDanas: RACUNAR ima „Nastavi kao” i „Odjavi i prijavi mene”, bez novog dugmeta', async () => {
      await prijavljenNaRacunaru('RACUNAR');
      expect(nadji('[data-nastavi]')?.textContent?.trim()).toBe('Nastavi kao Ana');
      expect(nadji('[data-odjavi-prijavi]')).not.toBeNull();
      expect(nadji('[data-prijavi-racunar]')).toBeNull();
      expect(nadji('[data-nazad-na-nalog]')).toBeNull();
      expect(tekst()).not.toContain('Za test se ovaj računar prijavljuje posebno');
    });

    it('nazadNaNalog: Početna, bez oznake računara', async () => {
      localStorage.setItem(KLJUC_RACUNARA, '1'); // zaostala oznaka sa ranije: izlaz je skida
      await prijavljenNaRacunaru('KOD');
      nadji<HTMLButtonElement>('[data-nazad-na-nalog]')!.click();
      expect(navigacija).toHaveBeenCalledWith(NALOG_POCETNA);
      expect(localStorage.getItem(KLJUC_RACUNARA)).toBeNull();
      http.expectNone(ODJAVA);
    });

    it('nastavnik409DajeLinkTestovi: poruka servera i link „Testovi” na /testovi', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false });
      posalji(ZAHTEV).flush({ reason: PORUKA_ODJAVI_NASTAVNIKA }, { status: 409, statusText: 'Conflict' });
      await stabilno();
      expect(nadji('[data-greska]')?.textContent?.trim()).toBe('Odjavi se kao nastavnik.');
      const link = nadji<HTMLAnchorElement>('a[data-nastavnik-testovi]');
      expect(link?.textContent?.trim()).toBe('Testovi');
      expect(link?.getAttribute('href')).toBe('/testovi');
    });

    it('nastavnik409PosebanKorak: samo poruka i „Testovi”, bez „Kod je istekao”, „Prikaži novi kod” i „Imam kod”', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false });
      posalji(ZAHTEV).flush({ reason: PORUKA_ODJAVI_NASTAVNIKA }, { status: 409, statusText: 'Conflict' });
      await stabilno();
      expect(nadji('[data-novi-kod]')).toBeNull();
      expect(nadji('[data-imam-kod]')).toBeNull();
      expect(nadji('h2')).toBeNull();
      expect(tekst()).not.toContain('Kod je istekao');
      expect(tekst()).not.toContain('Niko nije skenirao');
      expect(el().querySelectorAll('a, button')).toHaveLength(1);
    });

    it('drugaGreskaZahtevaStalo: 429 i dalje daje „Kod je istekao” sa „Prikaži novi kod”', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false });
      posalji(ZAHTEV).flush({ reason: 'Previše zahteva. Pokušaj za minut.' }, { status: 429, statusText: 'Too Many Requests' });
      await stabilno();
      expect(nadji('h2')?.textContent?.trim()).toBe('Kod je istekao');
      expect(nadji('[data-novi-kod]')).not.toBeNull();
    });

    it('drugaGreskaBezLinka: 429 nema link „Testovi”', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false });
      posalji(ZAHTEV).flush({ reason: 'Previše zahteva. Pokušaj za minut.' }, { status: 429, statusText: 'Too Many Requests' });
      await stabilno();
      expect(nadji('[data-greska]')?.textContent?.trim()).toBe('Previše zahteva. Pokušaj za minut.');
      expect(nadji('[data-nastavnik-testovi]')).toBeNull();
    });
  });

  describe('telefon', () => {
    beforeEach(() => {
      vrsta = 'telefon';
    });

    it.each([true, false])('telefonSamoStanje (prijavljen: %s): samo GET stanje, bez zahteva za QR i bez ja; uputstvo', async prijavljen => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen });
      await stabilno();
      http.expectNone(r => r.url === ZAHTEV);
      http.expectNone(JA);
      expect(nadji('[data-telefon-uputstvo]')?.textContent?.trim())
        .toBe('Ovo otvori na računaru u učionici. Na telefonu: Nalog → Skeniraj QR sa računara.');
      expect(nadji('[data-qr]')).toBeNull();
      expect(nadji('[data-broj]')).toBeNull();
      expect(nadji('[data-ipak-kod]')?.textContent?.trim()).toBe('Ipak prikaži kod');
    });

    it('telefonNeprijavljen: „Prijavi se” vodi na /nalog?nazad=test (posle prijave nazad na skener), bez skenera', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false });
      await stabilno();
      const link = nadji<HTMLAnchorElement>('a[data-telefon-prijava]');
      expect(link?.textContent?.trim()).toBe('Prijavi se');
      expect(link?.getAttribute('href')).toBe('/nalog?nazad=test');
      expect(nadji('app-skener-qr')).toBeNull();
      expect(nadji('[data-nastavnik-testovi]')).toBeNull();
    });

    it('telefonNastavnik: stanje sa nastavnik=true daje „Testovi” na /testovi umesto „Prijavi se” (studentska prijava bi dala 409)', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false, nastavnik: true });
      await stabilno();
      const link = nadji<HTMLAnchorElement>('a[data-nastavnik-testovi]');
      expect(link?.textContent?.trim()).toBe('Testovi');
      expect(link?.getAttribute('href')).toBe('/testovi');
      expect(nadji('[data-telefon-prijava]')).toBeNull();
      expect(nadji('[data-telefon-uputstvo]')).not.toBeNull();
      expect(nadji('[data-ipak-kod]')).not.toBeNull();
      expect(nadji('[data-greska]')).toBeNull();
      http.expectNone(r => r.url === ZAHTEV);
    });

    it('telefonNastavnikFalse: nastavnik=false je kao stari backend bez polja („Prijavi se”, bez „Testovi”)', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false, nastavnik: false });
      await stabilno();
      expect(nadji('a[data-telefon-prijava]')).not.toBeNull();
      expect(nadji('[data-nastavnik-testovi]')).toBeNull();
    });

    it('telefonStanjePadne: kao neprijavljen, bez poruke greške', async () => {
      otvori();
      http.expectOne(STANJE).flush(null, { status: 0, statusText: 'Unknown Error' });
      await stabilno();
      expect(nadji('a[data-telefon-prijava]')).not.toBeNull();
      expect(nadji('[data-greska]')).toBeNull();
    });

    it('telefonPrijavljen: skener režima „racunar”, bez „Prijavi se”', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: true });
      await stabilno();
      expect(nadji('app-skener-qr')).not.toBeNull();
      expect(nadji('app-skener-qr [data-skeniraj]')?.textContent?.trim()).toBe('Skeniraj QR sa računara');
      expect(nadji('[data-telefon-prijava]')).toBeNull();
    });

    it('telefonIpakPrikaziKod: današnji tok, stanje -> zahtev -> QR i broj', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: false });
      await stabilno();
      nadji<HTMLButtonElement>('[data-ipak-kod]')!.click();
      http.expectOne(STANJE).flush({ prijavljen: false });
      posalji(ZAHTEV).flush(zahtev());
      await stabilno();
      expect(nadji('[data-qr]')).not.toBeNull();
      expect(nadji('[data-broj]')?.textContent?.trim()).toBe('4827');
      expect(nadji('[data-telefon-uputstvo]')).toBeNull();
    });

    it('telefonIpakPrikaziKodSaSesijom: grana „prijavljen” kao na računaru', async () => {
      otvori();
      http.expectOne(STANJE).flush({ prijavljen: true });
      await stabilno();
      nadji<HTMLButtonElement>('[data-ipak-kod]')!.click();
      http.expectOne(STANJE).flush({ prijavljen: true });
      http.expectOne(JA).flush(ja('KOD'));
      await stabilno();
      expect(nadji('[data-prijavi-racunar]')?.textContent?.trim()).toBe('Prijavi ovaj računar za test');
      expect(nadji('[data-telefon-uputstvo]')).toBeNull();
    });
  });
});
