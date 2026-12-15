import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IzvodjenjeNaPredavanju } from '../../../core/api/prezentacije-predavanja.api';
import { LazniKanal, prisluskuj } from '../../uzivo/crtanje/kanal.testing';
import { EKRAN_PROVERA_MS, EKRAN_UPIT_ROK_MS, KRAJ_NA_EKRANU_MS, NAGOVESTAJ_MS } from '../data-access/ekran.pravila';
import { EkranPredavanja } from './ekran-predavanja';

@Component({ selector: 'app-publika', template: '' })
class LaznaPublika {
  readonly izvodjenjeId = input<number | null>(null);
  readonly zavrseno = output<{ id: number; krajNaPlatnu: boolean }>();
}
@Component({ selector: 'app-tabla-publika', template: '' })
class LaznaTabla {
  readonly predavanjeId = input<number | null>(null);
}
@Component({ selector: 'app-predavanje-projektor', template: '' })
class LazniProjektor {
  readonly id = input.required<string>();
  readonly ugradjen = input(false);
}
@Component({ selector: 'app-anketa-projektor', template: '' })
class LaznaAnketa {
  readonly predavanjeId = input<number | null>(null);
}

const iz = (id: number, status: 'AKTIVNO' | 'ZAVRSENO' = 'AKTIVNO'): IzvodjenjeNaPredavanju => ({
  id, status, prezentacija: { id: 1, naziv: 'P' }, pocetak: '2026-12-16T10:00:00', kraj: null, brojUcesnika: 0, brojPitanja: 0, cuvanje: true,
});

describe('EkranPredavanja', () => {
  let http: HttpTestingController;
  let f: ComponentFixture<EkranPredavanja>;
  let skriven = false;

  beforeEach(() => {
    vi.useFakeTimers();
    skriven = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => skriven);
    LazniKanal.otvoreni = [];
    vi.stubGlobal('BroadcastChannel', LazniKanal);
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.overrideComponent(EkranPredavanja, { set: { imports: [LaznaPublika, LaznaTabla, LazniProjektor, LaznaAnketa] } });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    f?.destroy();
    http.verify();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Upiti Ekrana koji još čekaju odgovor (otkazani, npr. pri povratku sa kraja, se ne broje). */
  const upiti = () => http.match(r => r.url === 'api/izvodjenja' && r.params.get('predavanjeId') === '17').filter(u => !u.cancelled);
  const jedanUpit = (): TestRequest => {
    const u = upiti();
    expect(u).toHaveLength(1);
    return u[0];
  };
  const rezim = () => (f.nativeElement as HTMLElement).getAttribute('data-rezim');
  const publika = () => f.debugElement.query(By.directive(LaznaPublika))?.componentInstance as LaznaPublika | undefined;

  async function osvezi(): Promise<void> {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  }

  async function otvori(id = '17'): Promise<void> {
    f = TestBed.createComponent(EkranPredavanja);
    f.componentRef.setInput('id', id);
    await osvezi();
  }

  async function protekne(ms: number): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    await osvezi();
  }

  it('bez aktivnog izvođenja: projektor predavanja (ugrađen), prozor se zove kao prozor publike, pita kanal', async () => {
    const kanal = prisluskuj('gfs-ekran-17');
    await otvori();
    expect(window.name).toBe('gfs-publika');
    expect(kanal).toEqual([{ tip: 'pitaj' }]);
    jedanUpit().flush([iz(3, 'ZAVRSENO')]);
    await osvezi();
    expect(rezim()).toBe('predavanje');
    const p = f.debugElement.query(By.directive(LazniProjektor)).componentInstance as LazniProjektor;
    expect(p.id()).toBe('17');
    expect(p.ugradjen()).toBe(true);
  });

  it('upit na 3 s nalazi aktivno izvođenje (najnovije), Ekran prelazi na njegovu publiku bez novog učitavanja', async () => {
    await otvori();
    jedanUpit().flush([]);
    await protekne(EKRAN_PROVERA_MS);
    jedanUpit().flush([iz(40), iz(41), iz(39, 'ZAVRSENO')]);
    await osvezi();
    expect(rezim()).toBe('izvodjenje');
    expect(publika()?.izvodjenjeId()).toBe(41);
  });

  it('jedan upit u isto vreme; skriven prozor ne pita, povratak pita odmah', async () => {
    await otvori();
    const prvi = jedanUpit();
    await protekne(EKRAN_PROVERA_MS * 2);
    expect(upiti()).toHaveLength(0);   // dok prvi nije odgovoren, nema drugog
    prvi.flush([]);
    await osvezi();
    skriven = true;
    await protekne(EKRAN_PROVERA_MS * 3);
    expect(upiti()).toHaveLength(0);
    skriven = false;
    document.dispatchEvent(new Event('visibilitychange'));
    jedanUpit().flush([]);
  });

  it('greška upita ostavlja ono što je na Ekranu', async () => {
    await otvori();
    jedanUpit().flush([iz(41)]);
    await osvezi();
    await protekne(EKRAN_PROVERA_MS);
    jedanUpit().flush({ reason: 'x' }, { status: 503, statusText: 'Nedostupno' });
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(41);
  });

  it('konzola javi izvođenje kroz kanal: prelaz odmah; stariji odgovor upita ga kratko ne poništava', async () => {
    await otvori();
    const prvi = jedanUpit();
    new LazniKanal('gfs-ekran-17').postMessage({ tip: 'izvodjenje', id: 42 });
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(42);
    prvi.flush([]);   // upit je krenuo pre pokretanja
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(42);
    // posle isteka nagoveštaja odlučuje upit
    await protekne(NAGOVESTAJ_MS);
    for (const u of upiti()) u.flush([]);
    await osvezi();
    expect(rezim()).toBe('predavanje');
  });

  it('dva aktivna izvođenja: konzola koju nastavnik koristi vraća starije na Ekran i ono ostaje; odgovor na „pitaj” ga ne menja', async () => {
    await otvori();
    jedanUpit().flush([iz(5), iz(7)]);
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(7);   // bez izbora: najnovije
    const konzola5 = new LazniKanal('gfs-ekran-17');
    konzola5.postMessage({ tip: 'izvodjenje', id: 5 });   // fokus na konzolu izvođenja 5
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(5);
    new LazniKanal('gfs-ekran-17').postMessage({ tip: 'izvodjenje', id: 7, odgovor: true });
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(5);
    await protekne(NAGOVESTAJ_MS + EKRAN_PROVERA_MS);
    for (const u of upiti()) u.flush([iz(5), iz(7)]);
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(5);   // izbor traje dok je aktivno
    await protekne(EKRAN_PROVERA_MS);
    for (const u of upiti()) u.flush([iz(5, 'ZAVRSENO'), iz(7)]);
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(7);
  });

  it('odgovor na „pitaj” prebacuje samo na novije izvođenje', async () => {
    await otvori();
    jedanUpit().flush([iz(7)]);
    await osvezi();
    const konzola = new LazniKanal('gfs-ekran-17');
    konzola.postMessage({ tip: 'izvodjenje', id: 5, odgovor: true });
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(7);
    konzola.postMessage({ tip: 'izvodjenje', id: 9, odgovor: true });
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(9);
  });

  it('upit koji visi se odbacuje posle roka, pa provera ide dalje', async () => {
    await otvori();
    const prvi = jedanUpit();
    await protekne(EKRAN_PROVERA_MS * 2);
    expect(prvi.cancelled).toBe(false);
    expect(upiti()).toHaveLength(0);   // dok ne istekne rok: jedan po jedan (prvi je već preuzet iz kontrolera)
    await protekne(EKRAN_UPIT_ROK_MS);
    expect(prvi.cancelled).toBe(true);
    const drugi = jedanUpit();
    drugi.flush([iz(3)]);
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(3);
  });

  it('konzola ili tabla pita „ima li Ekrana” (pre „Na monitor”): Ekran odgovara', async () => {
    const kanal = prisluskuj('gfs-ekran-17');
    await otvori();
    jedanUpit().flush([]);
    new LazniKanal('gfs-ekran-17').postMessage({ tip: 'ima-ekrana' });
    expect(kanal).toContainEqual({ tip: 'ekran' });
  });

  it('kraj izvođenja: nazad na predavanje odmah i novi upit; stari odgovor sa AKTIVNO ga ne vraća', async () => {
    await otvori();
    jedanUpit().flush([iz(41)]);
    await osvezi();
    publika()!.zavrseno.emit({ id: 41, krajNaPlatnu: false });
    await osvezi();
    expect(rezim()).toBe('predavanje');
    jedanUpit().flush([iz(41)]);   // server još nije upisao kraj
    await osvezi();
    expect(rezim()).toBe('predavanje');
    // kasno nagoveštavanje istog izvođenja se takođe odbija
    new LazniKanal('gfs-ekran-17').postMessage({ tip: 'izvodjenje', id: 41 });
    await osvezi();
    expect(rezim()).toBe('predavanje');
  });

  it('kraj sa postoljem ili „Hvala!” na platnu ostaje 20 s (upit ga ne sklanja), novo izvođenje ga smenjuje odmah', async () => {
    await otvori();
    jedanUpit().flush([iz(41)]);
    await osvezi();
    publika()!.zavrseno.emit({ id: 41, krajNaPlatnu: true });
    await protekne(EKRAN_PROVERA_MS);
    jedanUpit().flush([]);
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(41);
    await protekne(KRAJ_NA_EKRANU_MS - EKRAN_PROVERA_MS);
    for (const u of upiti()) u.flush([]);
    await osvezi();
    expect(rezim()).toBe('predavanje');

    // drugi put: novo izvođenje dok kraj stoji
    await protekne(EKRAN_PROVERA_MS);
    jedanUpit().flush([iz(50)]);
    await osvezi();
    publika()!.zavrseno.emit({ id: 50, krajNaPlatnu: true });
    await osvezi();
    new LazniKanal('gfs-ekran-17').postMessage({ tip: 'izvodjenje', id: 51 });
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(51);
    await protekne(KRAJ_NA_EKRANU_MS);
    for (const u of upiti()) u.flush([iz(51)]);
    await osvezi();
    expect(publika()?.izvodjenjeId()).toBe(51);   // istek kraja 50 ne dira izvođenje 51
  });

  it('tabla javlja da je prikazana: Ekran pokazuje tablu i anketu preko nje; izvođenje ima prednost', async () => {
    await otvori();
    jedanUpit().flush([]);
    const tabla = new LazniKanal('gfs-ekran-17');
    tabla.postMessage({ tip: 'tabla', prikazana: true });
    await osvezi();
    expect(rezim()).toBe('tabla');
    expect((f.debugElement.query(By.directive(LaznaTabla)).componentInstance as LaznaTabla).predavanjeId()).toBe(17);
    expect((f.debugElement.query(By.directive(LaznaAnketa)).componentInstance as LaznaAnketa).predavanjeId()).toBe(17);

    tabla.postMessage({ tip: 'izvodjenje', id: 60 });
    await osvezi();
    expect(rezim()).toBe('izvodjenje');
    publika()!.zavrseno.emit({ id: 60, krajNaPlatnu: false });
    await osvezi();
    expect(rezim()).toBe('tabla');
    for (const u of upiti()) u.flush([]);

    tabla.postMessage({ tip: 'tabla', prikazana: false });
    await osvezi();
    expect(rezim()).toBe('predavanje');
  });

  it('F je pun ekran samo dok je na Ekranu predavanje', async () => {
    await otvori();
    jedanUpit().flush([]);
    await osvezi();
    const ceo = vi.fn(() => Promise.resolve());
    document.documentElement.requestFullscreen = ceo;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true }));
    expect(ceo).toHaveBeenCalledTimes(1);

    new LazniKanal('gfs-ekran-17').postMessage({ tip: 'izvodjenje', id: 5 });
    await osvezi();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true, cancelable: true }));
    expect(ceo).toHaveBeenCalledTimes(1);   // u prezentaciji F radi publika sama
  });

  it('uništenje zatvara kanal i zaustavlja upit', async () => {
    await otvori();
    jedanUpit().flush([]);
    f.destroy();
    expect(LazniKanal.otvoreni.filter(k => k.name === 'gfs-ekran-17')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(EKRAN_PROVERA_MS * 2);
    expect(upiti()).toHaveLength(0);
  });

  it('id koji nije broj: projektor predavanja (sam kaže da predavanje ne postoji), bez upita i kanala', async () => {
    await otvori('abc');
    expect(upiti()).toHaveLength(0);
    expect(LazniKanal.otvoreni).toHaveLength(0);
    expect(rezim()).toBe('predavanje');
  });
});
