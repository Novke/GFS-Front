import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_ERRORS } from '../../../core/api/api-error';
import type { RacunarInfo, UcionicaInfo } from '../../../core/api/ucionice.models';
import { NotificationStore } from '../../../core/state/notification.store';
import { ConfirmDialog, ConfirmDialogCfg } from '../../../shared/ui/confirm-dialog';
import { NovaUcionicaDialog, NovaUcionicaPodaci } from '../../testovi/ui/ucionica/nova-ucionica.dialog';
import { UcionicePage } from './ucionice.page';

/* Podešavanja → Učionice (spec 8.7): spisak učionica sa izmenom, računari koji su naučili mesto, „Zaboravi računar“, brisanje i nova učionica. */

const SPISAK = 'api/ucionice';
const racunariUrl = (id: number) => `api/ucionice/${id}/racunari`;

const GLAVNA: UcionicaInfo = { id: 1, naziv: 'Glavna učionica', redovi: 5, kolone: 3, glavna: true, racunara: 2 };
const LAB: UcionicaInfo = { id: 2, naziv: 'Lab 2', redovi: 4, kolone: 6, glavna: false, racunara: 0 };

const R23: RacunarInfo = { id: 23, red: 2, kolona: 3, opis: 'Chrome na Windowsu', naucio: '2026-12-09T10:12:04.123', poslednjiPut: '2026-12-10T08:05:00' };
const R51: RacunarInfo = { id: 51, red: 5, kolona: 1, opis: null, naucio: '2026-12-08T09:00:00', poslednjiPut: '2026-12-09T11:40:00' };

const PODNASLOV = 'Sale sa računarima: raspored klupa i računari koji su naučili svoje mesto.';
const NEMA_RACUNARA =
  'Nijedan računar još nije naučio mesto. Računar nauči mesto kad studenta prijavljenog preko /test postaviš na klupu.';
const MESTA_VAN = 'Mesta studenata van nove veličine brišu se sa testova koji nisu u toku.';

const tekst = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/gu, ' ').trim();

describe('UcionicePage', () => {
  let fixture: ComponentFixture<UcionicePage>;
  let http: HttpTestingController;
  let otvori: ReturnType<typeof vi.fn>;
  /** odgovor lažnog dijaloga po komponenti (ConfirmDialog: boolean, NovaUcionicaDialog: nova učionica ili undefined) */
  let odgovorDijaloga: Map<unknown, unknown>;
  let poruke: NotificationStore;

  const el = () => fixture.nativeElement as HTMLElement;
  const kartica = (id: number) => el().querySelector<HTMLElement>(`[data-ucionica="${id}"]`)!;
  const kartice = () => [...el().querySelectorAll<HTMLElement>('[data-ucionica]')];
  const dugme = (koren: ParentNode, tekstDugmeta: string) =>
    [...koren.querySelectorAll<HTMLButtonElement>('button')].find(b => tekst(b).startsWith(tekstDugmeta));
  const polje = (id: number, ime: 'naziv' | 'redovi' | 'kolone') => kartica(id).querySelector<HTMLInputElement>(`input[data-polje-${ime}]`)!;
  const potvrde = () => otvori.mock.calls.filter(c => c[0] === ConfirmDialog).map(c => (c[1] as { data: ConfirmDialogCfg }).data);

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function upisi(id: number, ime: 'naziv' | 'redovi' | 'kolone', vrednost: string): Promise<void> {
    const input = polje(id, ime);
    input.value = vrednost;
    input.dispatchEvent(new Event('input'));
    await stabilno();
  }

  async function sacuvaj(id: number): Promise<void> {
    dugme(kartica(id), 'Sačuvaj')!.click();
    await stabilno();
  }

  function zahtev(url: string, metod = 'GET'): TestRequest {
    return http.expectOne(r => r.url === url && r.method === metod);
  }

  /** „Sačuvaj“ prvo čita sveže stanje (`GET ucionice`, greška u globalnom snackbaru); odgovor su novi objekti, kao iz JSON-a. */
  function sveze(lista: UcionicaInfo[] = [GLAVNA, LAB]): void {
    const s = zahtev(SPISAK);
    expect(s.request.context.get(LOCAL_ERRORS)).toBe(false);
    s.flush(structuredClone(lista));
  }

  async function otvoriStranu(lista: UcionicaInfo[] = [GLAVNA, LAB], racunari: Record<number, RacunarInfo[]> = { 1: [R23, R51] }): Promise<void> {
    fixture = TestBed.createComponent(UcionicePage);
    fixture.detectChanges();
    const s = zahtev(SPISAK);
    expect(s.request.context.get(LOCAL_ERRORS)).toBe(true);
    s.flush(structuredClone(lista));
    await stabilno();
    for (const u of lista) {
      const r = zahtev(racunariUrl(u.id));
      expect(r.request.context.get(LOCAL_ERRORS)).toBe(true);
      r.flush(racunari[u.id] ?? []);
    }
    await stabilno();
  }

  beforeEach(() => {
    odgovorDijaloga = new Map();
    otvori = vi.fn((komponenta: unknown) => ({ afterClosed: () => of(odgovorDijaloga.get(komponenta)) }));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        { provide: MatDialog, useValue: { open: otvori } },
      ],
    });
    vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
      .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
    http = TestBed.inject(HttpTestingController);
    poruke = TestBed.inject(NotificationStore);
    vi.spyOn(poruke, 'uspeh');
    vi.spyOn(poruke, 'greska');
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it('naslov, podnaslov, „Nova učionica“ i kartica po učionici sa poljima, oznakom „Glavna“ i računarima', async () => {
    await otvoriStranu();
    expect(tekst(el().querySelector('h1'))).toBe('Učionice');
    expect(el().textContent).toContain(PODNASLOV);
    expect(dugme(el(), 'Nova učionica')).toBeDefined();
    expect(kartice().map(k => k.getAttribute('data-ucionica'))).toEqual(['1', '2']);

    expect(tekst(kartica(1).querySelector('h2'))).toContain('Glavna učionica');
    expect(kartica(1).querySelector('[data-glavna]')?.textContent).toContain('Glavna');
    expect(kartica(2).querySelector('[data-glavna]')).toBeNull();
    expect(polje(1, 'naziv').value).toBe('Glavna učionica');
    expect(polje(1, 'redovi').value).toBe('5');
    expect(polje(1, 'kolone').value).toBe('3');
    const oznake = [...kartica(1).querySelectorAll('mat-label')].map(tekst);
    expect(oznake).toEqual(['Naziv', 'Redova (klupa)', 'Računara u redu']);
    expect(dugme(kartica(1), 'Sačuvaj')).toBeDefined();

    expect(tekst(kartica(1).querySelector('[data-racunari-naslov]'))).toBe('Računari (2)');
    expect([...kartica(1).querySelectorAll('thead th')].map(tekst)).toEqual(['Mesto', 'Pregledač', 'Naučio', 'Poslednji put', 'Radnja']);
    const redovi = [...kartica(1).querySelectorAll('tbody tr')];
    expect(redovi.map(r => r.getAttribute('data-racunar'))).toEqual(['23', '51']);
    expect([...redovi[0].querySelectorAll('th, td')].slice(0, 4).map(tekst))
      .toEqual(['Klupa 2 · 3', 'Chrome na Windowsu', '9. 12. 2026. 10:12', '10. 12. 2026. 08:05']);
    expect(tekst(redovi[1].querySelectorAll('td')[0])).toBe('—');
    const zaboravi = redovi[0].querySelector<HTMLButtonElement>('[data-zaboravi]')!;
    expect(tekst(zaboravi)).toBe('Zaboravi računar');
    expect(zaboravi.getAttribute('aria-label')).toBe('Zaboravi računar sa mesta Klupa 2 · 3');
    expect(redovi[1].querySelector('[data-zaboravi]')!.getAttribute('aria-label')).toBe('Zaboravi računar sa mesta Klupa 5 · 1');
  });

  it('prazan spisak računara: objašnjenje kako računar uči mesto, bez tabele', async () => {
    await otvoriStranu();
    expect(tekst(kartica(2).querySelector('[data-racunari-naslov]'))).toBe('Računari (0)');
    expect(kartica(2).querySelector('table')).toBeNull();
    expect(tekst(kartica(2).querySelector('[data-nema-racunara]'))).toBe(NEMA_RACUNARA);
  });

  it('greška učitavanja spiska: panel i „Pokušaj ponovo“ učitava ponovo', async () => {
    fixture = TestBed.createComponent(UcionicePage);
    fixture.detectChanges();
    zahtev(SPISAK).flush({ reason: 'Sistemska greška.' }, { status: 500, statusText: 'Server Error' });
    await stabilno();
    expect(el().querySelector('app-error-panel')?.textContent).toContain('Sistemska greška.');
    el().querySelector<HTMLButtonElement>('app-error-panel [data-ponovo]')!.click();
    zahtev(SPISAK).flush([LAB]);
    await stabilno();
    zahtev(racunariUrl(2)).flush([]);
    await stabilno();
    expect(kartice()).toHaveLength(1);
  });

  it('greška učitavanja računara jedne učionice: „Računari nisu učitani.“ i „Pokušaj ponovo“, ostalo se vidi', async () => {
    fixture = TestBed.createComponent(UcionicePage);
    fixture.detectChanges();
    zahtev(SPISAK).flush([GLAVNA, LAB]);
    await stabilno();
    zahtev(racunariUrl(1)).flush({ reason: 'Sistemska greška.' }, { status: 500, statusText: 'Server Error' });
    zahtev(racunariUrl(2)).flush([]);
    await stabilno();
    const panel = kartica(1).querySelector('app-error-panel')!;
    expect(panel.textContent).toContain('Računari nisu učitani.');
    expect(polje(1, 'naziv').value).toBe('Glavna učionica');
    panel.querySelector<HTMLButtonElement>('[data-ponovo]')!.click();
    zahtev(racunariUrl(1)).flush([R23]);
    await stabilno();
    expect(kartica(1).querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('preimenovanje: jedan PUT sa celom učionicom, bez potvrde, poruka „Učionica „…“ je sačuvana.“ i naslov sa servera', async () => {
    await otvoriStranu();
    await upisi(1, 'naziv', '  Lab A  ');
    await sacuvaj(1);
    sveze();
    expect(otvori).not.toHaveBeenCalled();
    const put = zahtev('api/ucionice/1', 'PUT');
    expect(put.request.body).toEqual({ naziv: 'Lab A', redovi: 5, kolone: 3 });
    expect(put.request.context.get(LOCAL_ERRORS)).toBe(false);
    put.flush({ ...GLAVNA, naziv: 'Lab A' });
    await stabilno();
    zahtev(racunariUrl(1)).flush([R23, R51]);
    await stabilno();
    expect(poruke.uspeh).toHaveBeenCalledWith('Učionica „Lab A“ je sačuvana.');
    expect(tekst(kartica(1).querySelector('h2'))).toContain('Lab A');
    expect(polje(1, 'naziv').value).toBe('Lab A');
  });

  it('greške u polju pre slanja: prazan naziv i veličina van 1-10, bez zahteva', async () => {
    await otvoriStranu();
    await upisi(2, 'naziv', '   ');
    await upisi(2, 'redovi', '0');
    await upisi(2, 'kolone', '11');
    await sacuvaj(2);
    expect(tekst(kartica(2).querySelector('[data-greska-naziv]'))).toBe('Naziv učionice je obavezan.');
    expect(tekst(kartica(2).querySelector('[data-greska-redovi]'))).toBe('Broj klupa i računara u redu je od 1 do 10.');
    expect(tekst(kartica(2).querySelector('[data-greska-kolone]'))).toBe('Broj klupa i računara u redu je od 1 do 10.');
    expect(polje(2, 'naziv').getAttribute('aria-invalid')).toBe('true');
    expect(kartica(2).querySelector('[data-greska-naziv]')!.getAttribute('role')).toBe('alert');
    expect(kartica(1).querySelector('[data-greska-naziv]')).toBeNull();
    // kucanje briše greške; decimalan broj nije veličina
    await upisi(2, 'naziv', 'Lab 3');
    expect(kartica(2).querySelector('[data-greska-naziv]')).toBeNull();
    await upisi(2, 'redovi', '2.5');
    await upisi(2, 'kolone', '4');
    await sacuvaj(2);
    expect(tekst(kartica(2).querySelector('[data-greska-redovi]'))).toBe('Broj klupa i računara u redu je od 1 do 10.');
    // http.verify(): nijedan PUT
  });

  it('povećanje ne traži potvrdu', async () => {
    await otvoriStranu();
    await upisi(2, 'redovi', '8');
    await sacuvaj(2);
    sveze();
    expect(otvori).not.toHaveBeenCalled();
    zahtev('api/ucionice/2', 'PUT').flush({ ...LAB, redovi: 8 });
    await stabilno();
    zahtev(racunariUrl(2)).flush([]);
    await stabilno();
    expect(poruke.uspeh).toHaveBeenCalledWith('Učionica „Lab 2“ je sačuvana.');
  });

  it('smanjenje: broj računara van nove veličine sa servera, potvrda iz 8.7, pa PUT', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, true);
    await upisi(1, 'redovi', '4');
    await sacuvaj(1);
    sveze();
    zahtev(racunariUrl(1)).flush([R23, R51]);
    await stabilno();
    expect(potvrde()).toEqual([{
      naslov: 'Smanjiti učionicu?',
      tekst: `Računari na 1 mesta van nove veličine biće zaboravljeni. ${MESTA_VAN}`,
      potvrdi: 'Smanji',
      destruktivno: true,
    }]);
    const put = zahtev('api/ucionice/1', 'PUT');
    expect(put.request.body).toEqual({ naziv: 'Glavna učionica', redovi: 4, kolone: 3 });
    put.flush({ ...GLAVNA, redovi: 4, racunara: 1 });
    await stabilno();
    zahtev(racunariUrl(1)).flush([R23]);
    await stabilno();
    expect(poruke.uspeh).toHaveBeenCalledWith('Učionica „Glavna učionica“ je sačuvana.');
    expect(tekst(kartica(1).querySelector('[data-racunari-naslov]'))).toBe('Računari (1)');
    expect(polje(1, 'redovi').value).toBe('4');
  });

  it('smanjenje bez računara van veličine: samo druga rečenica', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, true);
    await upisi(2, 'kolone', '5');
    await sacuvaj(2);
    sveze();
    zahtev(racunariUrl(2)).flush([]);
    await stabilno();
    expect(potvrde()[0].tekst).toBe(MESTA_VAN);
    zahtev('api/ucionice/2', 'PUT').flush({ ...LAB, kolone: 5 });
    await stabilno();
    zahtev(racunariUrl(2)).flush([]);
    await stabilno();
  });

  it('smanjenje, „Odustani“: bez PUT-a, veličina se vraća u polje, a upisan naziv ostaje', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, false);
    await upisi(1, 'naziv', 'Lab A');
    await upisi(1, 'redovi', '3');
    await upisi(1, 'kolone', '2');
    await sacuvaj(1);
    sveze();
    zahtev(racunariUrl(1)).flush([R23, R51]);
    await stabilno();
    expect(potvrde()).toHaveLength(1);
    expect(polje(1, 'redovi').value).toBe('5');
    expect(polje(1, 'kolone').value).toBe('3');
    expect(polje(1, 'naziv').value).toBe('Lab A');
    expect(poruke.uspeh).not.toHaveBeenCalled();
  });

  it('greška servera pri čuvanju (409): poruku daje globalni snackbar, upisane vrednosti ostaju, dugme opet radi', async () => {
    await otvoriStranu();
    await upisi(2, 'naziv', 'Glavna učionica');
    await sacuvaj(2);
    // drugi klik dok čitanje i zahtev traju ne šalje ništa novo
    await sacuvaj(2);
    sveze();
    await sacuvaj(2);
    zahtev('api/ucionice/2', 'PUT').flush({ reason: 'Učionica „Glavna učionica“ već postoji.' }, { status: 409, statusText: 'Conflict' });
    await stabilno();
    expect(poruke.uspeh).not.toHaveBeenCalled();
    expect(polje(2, 'naziv').value).toBe('Glavna učionica');
    expect(tekst(kartica(2).querySelector('h2'))).toContain('Lab 2');
    expect(dugme(kartica(2), 'Sačuvaj')!.disabled).toBe(false);
  });

  it('brisanje: potvrda sa brojem računara, DELETE, poruka, kartica nestaje i spisak se učitava ponovo', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, true);
    dugme(kartica(1), 'Obriši učionicu')!.click();
    await stabilno();
    expect(potvrde()).toEqual([{
      naslov: 'Obrisati učionicu „Glavna učionica“?',
      tekst: 'Zaboravljaju se računari u njoj (2) i sva mesta studenata u njoj, osim na testu koji je u toku (tada se učionica ne briše).',
      potvrdi: 'Obriši',
      destruktivno: true,
    }]);
    zahtev('api/ucionice/1', 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
    await stabilno();
    expect(poruke.uspeh).toHaveBeenCalledWith('Učionica „Glavna učionica“ je obrisana.');
    expect(kartice().map(k => k.getAttribute('data-ucionica'))).toEqual(['2']);
    zahtev(SPISAK).flush([{ ...LAB, glavna: true }]);
    await stabilno();
    expect(kartice()).toHaveLength(1);
    expect(kartica(2).querySelector('[data-glavna]')).not.toBeNull();
  });

  it('brisanje, „Odustani“: ništa se ne šalje', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, false);
    dugme(kartica(2), 'Obriši učionicu')!.click();
    await stabilno();
    expect(potvrde()[0].tekst).toContain('Zaboravljaju se računari u njoj (0)');
    expect(kartice()).toHaveLength(2);
  });

  it('brisanje koje server odbije (409): kartica ostaje, poruku daje globalni snackbar', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, true);
    dugme(kartica(2), 'Obriši učionicu')!.click();
    await stabilno();
    zahtev('api/ucionice/2', 'DELETE')
      .flush({ reason: 'U ovoj učionici sedi student na testu koji je u toku.' }, { status: 409, statusText: 'Conflict' });
    await stabilno();
    expect(poruke.uspeh).not.toHaveBeenCalled();
    expect(kartice()).toHaveLength(2);
  });

  it('poslednja učionica: „Obriši učionicu“ je onemogućeno uz objašnjenje, klik ne otvara potvrdu', async () => {
    await otvoriStranu([GLAVNA]);
    const obrisi = dugme(kartica(1), 'Obriši učionicu')!;
    expect(obrisi.getAttribute('aria-disabled')).toBe('true');
    const opis = kartica(1).querySelector(`#${obrisi.getAttribute('aria-describedby')}`);
    expect(tekst(opis)).toBe('Mora da postoji bar jedna učionica.');
    obrisi.click();
    await stabilno();
    expect(otvori).not.toHaveBeenCalled();
  });

  it('„Zaboravi računar“: potvrda iz 8.7, DELETE, poruka i spisak računara sa servera', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, true);
    kartica(1).querySelector<HTMLButtonElement>('[data-racunar="23"] [data-zaboravi]')!.click();
    await stabilno();
    expect(potvrde()).toEqual([{
      naslov: 'Zaboraviti računar sa mesta Klupa 2 · 3?',
      tekst: 'Sledeći student na tom računaru neće biti smešten sam. Kad ga postaviš na mesto, računar ponovo nauči mesto.',
      potvrdi: 'Zaboravi',
      destruktivno: true,
    }]);
    zahtev('api/ucionice/1/racunari/23', 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
    await stabilno();
    expect(poruke.uspeh).toHaveBeenCalledWith('Računar sa mesta Klupa 2 · 3 je zaboravljen.');
    zahtev(racunariUrl(1)).flush([R51]);
    await stabilno();
    expect([...kartica(1).querySelectorAll('tbody tr')].map(r => r.getAttribute('data-racunar'))).toEqual(['51']);
    expect(tekst(kartica(1).querySelector('[data-racunari-naslov]'))).toBe('Računari (1)');
  });

  it('„Zaboravi računar“, „Odustani“: ništa se ne šalje', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, false);
    kartica(1).querySelector<HTMLButtonElement>('[data-racunar="51"] [data-zaboravi]')!.click();
    await stabilno();
    expect(potvrde()[0].naslov).toBe('Zaboraviti računar sa mesta Klupa 5 · 1?');
    expect(poruke.uspeh).not.toHaveBeenCalled();
  });

  it('„Zaboravi računar“ koji je već zaboravljen (404): spisak računara se učitava ponovo', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, true);
    kartica(1).querySelector<HTMLButtonElement>('[data-racunar="23"] [data-zaboravi]')!.click();
    await stabilno();
    zahtev('api/ucionice/1/racunari/23', 'DELETE').flush({ reason: 'Računar ne postoji.' }, { status: 404, statusText: 'Not Found' });
    await stabilno();
    expect(poruke.uspeh).not.toHaveBeenCalled();
    zahtev(racunariUrl(1)).flush([R51]);
    await stabilno();
    expect(kartica(1).querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('„Nova učionica“: dijalog pravi učionicu tiho (greška ide u formu), pa se spisak učitava ponovo', async () => {
    await otvoriStranu();
    const nova: UcionicaInfo = { id: 7, naziv: 'Lab 7', redovi: 6, kolone: 4, glavna: false, racunara: 0 };
    odgovorDijaloga.set(NovaUcionicaDialog, nova);
    dugme(el(), 'Nova učionica')!.click();
    await stabilno();
    const [komponenta, cfg] = otvori.mock.calls[0] as [unknown, { data: NovaUcionicaPodaci }];
    expect(komponenta).toBe(NovaUcionicaDialog);
    cfg.data.napravi({ naziv: 'Lab 7', redovi: 6, kolone: 4 }).subscribe();
    const post = zahtev(SPISAK, 'POST');
    expect(post.request.body).toEqual({ naziv: 'Lab 7', redovi: 6, kolone: 4 });
    expect(post.request.context.get(LOCAL_ERRORS)).toBe(true);
    post.flush(nova);

    zahtev(SPISAK).flush([GLAVNA, LAB, nova]);
    await stabilno();
    zahtev(racunariUrl(7)).flush([]);
    await stabilno();
    expect(kartice().map(k => k.getAttribute('data-ucionica'))).toEqual(['1', '2', '7']);
    // postojeće kartice ne učitavaju računare ponovo (http.verify)
  });

  it('„Nova učionica“, „Odustani“: spisak se ne učitava ponovo', async () => {
    await otvoriStranu();
    dugme(el(), 'Nova učionica')!.click();
    await stabilno();
    expect(otvori).toHaveBeenCalledTimes(1);
  });

  /* Ponovno učitavanje spiska daje nove objekte (kao JSON), zato `structuredClone`: isti objekat ne bi ni promenio ulaz kartice. */

  it('upisane, a nesačuvane vrednosti druge kartice ostaju posle ponovnog učitavanja spiska', async () => {
    await otvoriStranu();
    await upisi(2, 'naziv', 'Lab nova');
    await upisi(2, 'redovi', '6');
    const nova: UcionicaInfo = { id: 7, naziv: 'Lab 7', redovi: 5, kolone: 3, glavna: false, racunara: 0 };
    odgovorDijaloga.set(NovaUcionicaDialog, nova);
    dugme(el(), 'Nova učionica')!.click();
    await stabilno();
    zahtev(SPISAK).flush(structuredClone([GLAVNA, LAB, nova]));
    await stabilno();
    zahtev(racunariUrl(7)).flush([]);
    await stabilno();
    expect(polje(2, 'naziv').value).toBe('Lab nova');
    expect(polje(2, 'redovi').value).toBe('6');
    expect(polje(2, 'kolone').value).toBe('6');
  });

  it('posle brisanja glavne druga kartica postaje „Glavna“ (i broj računara se menja), a upisane vrednosti ostaju', async () => {
    await otvoriStranu();
    await upisi(2, 'naziv', 'Lab nova');
    await upisi(2, 'redovi', '7');
    await upisi(2, 'kolone', '2');
    odgovorDijaloga.set(ConfirmDialog, true);
    dugme(kartica(1), 'Obriši učionicu')!.click();
    await stabilno();
    zahtev('api/ucionice/1', 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
    await stabilno();
    zahtev(SPISAK).flush([{ ...LAB, glavna: true, racunara: 3 }]);
    await stabilno();
    expect(kartica(2).querySelector('[data-glavna]')).not.toBeNull();
    expect(polje(2, 'naziv').value).toBe('Lab nova');
    expect(polje(2, 'redovi').value).toBe('7');
    expect(polje(2, 'kolone').value).toBe('2');
  });

  it('vrednost koja se na serveru promenila (drugi uređaj) zamenjuje upisanu samo u svom polju', async () => {
    await otvoriStranu();
    await upisi(2, 'naziv', 'Lab nova');
    await upisi(2, 'redovi', '6');
    odgovorDijaloga.set(NovaUcionicaDialog, { id: 7, naziv: 'Lab 7', redovi: 5, kolone: 3, glavna: false, racunara: 0 });
    dugme(el(), 'Nova učionica')!.click();
    await stabilno();
    zahtev(SPISAK).flush([{ ...GLAVNA }, { ...LAB, naziv: 'Lab B' }, { id: 7, naziv: 'Lab 7', redovi: 5, kolone: 3, glavna: false, racunara: 0 }]);
    await stabilno();
    zahtev(racunariUrl(7)).flush([]);
    await stabilno();
    expect(tekst(kartica(2).querySelector('h2'))).toContain('Lab B');
    expect(polje(2, 'naziv').value).toBe('Lab B');
    expect(polje(2, 'redovi').value).toBe('6');
  });

  /* Strana spisak ne osvežava sama: „Sačuvaj“ (cela zamena) se oslanja na sveže stanje, ne na ono od otvaranja strane. */

  it('zastarela strana: preimenovanje šalje svežu veličinu (promenjenu na drugom uređaju), bez potvrde', async () => {
    await otvoriStranu();
    await upisi(1, 'naziv', 'Lab A');
    await sacuvaj(1);
    sveze([{ ...GLAVNA, redovi: 8, kolone: 4 }, LAB]);
    expect(otvori).not.toHaveBeenCalled();
    const put = zahtev('api/ucionice/1', 'PUT');
    expect(put.request.body).toEqual({ naziv: 'Lab A', redovi: 8, kolone: 4 });
    put.flush({ ...GLAVNA, naziv: 'Lab A', redovi: 8, kolone: 4 });
    await stabilno();
    zahtev(racunariUrl(1)).flush([R23, R51]);
    await stabilno();
    expect(polje(1, 'redovi').value).toBe('8');
    expect(polje(1, 'kolone').value).toBe('4');
  });

  it('zastarela strana: manje od sveže veličine traži potvrdu i kad je više od prikazane; „Odustani“ vraća svežu veličinu', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, false);
    await upisi(1, 'naziv', 'Lab A');
    await upisi(1, 'redovi', '6');
    await sacuvaj(1);
    sveze([{ ...GLAVNA, redovi: 8, kolone: 4 }, LAB]);
    zahtev(racunariUrl(1)).flush([R23, { ...R51, red: 7, kolona: 4 }]);
    await stabilno();
    expect(potvrde()).toEqual([{
      naslov: 'Smanjiti učionicu?',
      tekst: `Računari na 1 mesta van nove veličine biće zaboravljeni. ${MESTA_VAN}`,
      potvrdi: 'Smanji',
      destruktivno: true,
    }]);
    expect(polje(1, 'redovi').value).toBe('8');
    expect(polje(1, 'kolone').value).toBe('4');
    expect(polje(1, 'naziv').value).toBe('Lab A');
    // http.verify(): nijedan PUT
  });

  it('zastarela strana, „Smanji“: PUT sa upisanom veličinom i svežim nediranim poljem', async () => {
    await otvoriStranu();
    odgovorDijaloga.set(ConfirmDialog, true);
    await upisi(1, 'redovi', '6');
    await sacuvaj(1);
    sveze([{ ...GLAVNA, naziv: 'Sala 1', redovi: 8, kolone: 4 }, LAB]);
    zahtev(racunariUrl(1)).flush([R23]);
    await stabilno();
    expect(potvrde()[0].tekst).toBe(MESTA_VAN);
    const put = zahtev('api/ucionice/1', 'PUT');
    expect(put.request.body).toEqual({ naziv: 'Sala 1', redovi: 6, kolone: 4 });
    put.flush({ ...GLAVNA, naziv: 'Sala 1', redovi: 6, kolone: 4 });
    await stabilno();
    zahtev(racunariUrl(1)).flush([R23]);
    await stabilno();
    expect(poruke.uspeh).toHaveBeenCalledWith('Učionica „Sala 1“ je sačuvana.');
  });

  it('greška čitanja svežeg stanja: bez potvrde i PUT-a, upisane vrednosti ostaju, dugme opet radi', async () => {
    await otvoriStranu();
    await upisi(1, 'redovi', '4');
    await sacuvaj(1);
    zahtev(SPISAK).flush({ reason: 'Sistemska greška.' }, { status: 500, statusText: 'Server Error' });
    await stabilno();
    expect(otvori).not.toHaveBeenCalled();
    expect(poruke.uspeh).not.toHaveBeenCalled();
    expect(polje(1, 'redovi').value).toBe('4');
    expect(dugme(kartica(1), 'Sačuvaj')!.disabled).toBe(false);
  });
});

/** Pravi dijalog „Nova učionica“ sa strane: greške u polju pre slanja, poruka servera u formi, uspeh. */
describe('UcionicePage: „Nova učionica“ sa pravim dijalogom', () => {
  let fixture: ComponentFixture<UcionicePage>;
  let http: HttpTestingController;
  let poruke: NotificationStore;

  const overlay = () => document.querySelector<HTMLElement>('.cdk-overlay-container')!;
  const uDijalogu = <T extends Element>(s: string) => overlay().querySelector<T>(s);

  async function stabilno(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function upisi(s: string, vrednost: string): Promise<void> {
    const input = uDijalogu<HTMLInputElement>(s)!;
    input.value = vrednost;
    input.dispatchEvent(new Event('input'));
    await stabilno();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
      .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
    http = TestBed.inject(HttpTestingController);
    poruke = TestBed.inject(NotificationStore);
    vi.spyOn(poruke, 'uspeh');
  });

  afterEach(() => {
    http.verify();
    fixture?.destroy();
    document.querySelectorAll('.cdk-overlay-container').forEach(c => (c.innerHTML = ''));
    vi.restoreAllMocks();
  });

  it('prazan naziv i veličina van opsega su greške u polju; 409 servera u formi; uspeh zatvara dijalog i učitava spisak', async () => {
    fixture = TestBed.createComponent(UcionicePage);
    fixture.detectChanges();
    http.expectOne(SPISAK).flush([GLAVNA]);
    await stabilno();
    http.expectOne(racunariUrl(1)).flush([]);
    await stabilno();

    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(b => tekst(b) === 'Nova učionica')!.click();
    await stabilno();
    expect(tekst(uDijalogu('h2'))).toBe('Nova učionica');

    await upisi('[data-nova-redovi]', '11');
    uDijalogu<HTMLButtonElement>('[data-napravi]')!.click();
    await stabilno();
    expect(tekst(uDijalogu('[data-greska-naziv]'))).toBe('Naziv učionice je obavezan.');
    expect(tekst(uDijalogu('[data-greska-redovi]'))).toBe('Broj klupa i računara u redu je od 1 do 10.');

    await upisi('[data-naziv]', 'Glavna učionica');
    await upisi('[data-nova-redovi]', '6');
    uDijalogu<HTMLButtonElement>('[data-napravi]')!.click();
    await stabilno();
    http.expectOne(r => r.url === SPISAK && r.method === 'POST')
      .flush({ reason: 'Učionica „Glavna učionica“ već postoji.' }, { status: 409, statusText: 'Conflict' });
    await stabilno();
    expect(overlay().textContent).toContain('Učionica „Glavna učionica“ već postoji.');

    await upisi('[data-naziv]', 'Lab 2');
    uDijalogu<HTMLButtonElement>('[data-napravi]')!.click();
    await stabilno();
    const post = http.expectOne(r => r.url === SPISAK && r.method === 'POST');
    expect(post.request.body).toEqual({ naziv: 'Lab 2', redovi: 6, kolone: 3 });
    post.flush({ ...LAB, redovi: 6, kolone: 3 });
    await stabilno();
    expect(poruke.uspeh).toHaveBeenCalledWith('Napravljena je učionica „Lab 2“.');
    http.expectOne(SPISAK).flush([GLAVNA, { ...LAB, redovi: 6, kolone: 3 }]);
    await stabilno();
    http.expectOne(racunariUrl(2)).flush([]);
    await stabilno();
    expect(uDijalogu('[data-napravi]')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-ucionica]')).toHaveLength(2);
  });
});
