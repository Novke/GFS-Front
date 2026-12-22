import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ZahtevUlaza } from '../../core/api/zahtevi-ulaza.api';
import { opisZahteva, ZahteviUlaza } from './zahtevi-ulaza';

function zahtev(id: number, d: Partial<ZahtevUlaza> = {}): ZahtevUlaza {
  return {
    id, ispitId: 3, ispitNaziv: '1. kolokvijum', studentId: 100 + id, ime: `Ime${id}`, prezime: `Prezime${id}`, indeks: `GD${id}`,
    naSpisku: true, smenaStudenta: '11:40', trenutnaSmenaId: 7, trenutnaSmena: '10:10', stanje: 'CEKA', kreirano: '2026-12-22T10:12:00',
    resen: null, ...d,
  };
}

describe('opisZahteva', () => {
  it('raspoređen, bez smene, nije na spisku', () => {
    expect(opisZahteva({ naSpisku: true, smenaStudenta: '11:40' })).toBe('raspoređen u 11:40');
    expect(opisZahteva({ naSpisku: true, smenaStudenta: null })).toBe('bez smene');
    expect(opisZahteva({ naSpisku: false, smenaStudenta: null })).toBe('nije na spisku');
  });
});

describe('ZahteviUlaza (traka)', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  async function napravi(ispitId: number | null = null) {
    const f = TestBed.createComponent(ZahteviUlaza);
    f.componentRef.setInput('ispitId', ispitId);
    f.detectChanges();
    await Promise.resolve();
    return f;
  }

  it('bez zahteva ne crta traku; sa zahtevima broj, ime, indeks i opis; filtrira po ispitu', async () => {
    const f = await napravi(3);
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(1), zahtev(2, { naSpisku: false, smenaStudenta: null }),
      zahtev(3, { ispitId: 9 }), zahtev(4, { stanje: 'PUSTEN' })]);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('h2')!.textContent).toContain('Zahtevi za ulaz (2)');
    expect(el.querySelectorAll('[data-zahtev]').length).toBe(2);
    expect(el.querySelector('[data-zahtev="1"]')!.textContent).toContain('raspoređen u 11:40');
    expect(el.querySelector('[data-zahtev="2"]')!.textContent).toContain('nije na spisku');
    expect(el.querySelector('[data-najava-zahteva]')!.textContent).toContain('Zahteva za ulaz: 2');
  });

  it('„Pusti” studenta sa spiska ide bez tela i javlja promenu', async () => {
    const f = await napravi();
    const promene: ZahtevUlaza[] = [];
    f.componentInstance.promena.subscribe(z => promene.push(z));
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(1)]);
    f.detectChanges();
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-pusti]')!.click();
    const req = http.expectOne(r => r.url.endsWith('ispiti/zahtevi/1/pusti'));
    expect(req.request.body).toBeNull();
    req.flush(zahtev(1, { stanje: 'PUSTEN' }));
    f.detectChanges();
    expect(promene.map(z => z.stanje)).toEqual(['PUSTEN']);
    expect((f.nativeElement as HTMLElement).querySelector('[data-zahtevi-ulaza]')).toBeNull();
  });

  it('student van spiska: prvo izbor testova ispita, pa `{testIds}`', async () => {
    const dialog = TestBed.inject(MatDialog);
    const otvori = vi.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of([11]) } as never);
    const f = await napravi();
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(2, { naSpisku: false, smenaStudenta: null })]);
    f.detectChanges();
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-pusti]')!.click();
    http.expectOne(r => r.url.endsWith('ispiti/3')).flush({ testovi: [{ id: 11, tipTesta: { naziv: 'Teorija' } }, { id: 12, tipTesta: { naziv: 'Zadaci' } }] });
    expect(otvori).toHaveBeenCalled();
    const req = http.expectOne(r => r.url.endsWith('ispiti/zahtevi/2/pusti'));
    expect(req.request.body).toEqual({ testIds: [11] });
    req.flush(zahtev(2, { stanje: 'PUSTEN' }));
  });

  it('409 posle „Odbij”: poruka servera i novo čitanje spiska', async () => {
    const f = await napravi();
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(1)]);
    f.detectChanges();
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-odbij]')!.click();
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi/1/odbij'))
      .flush({ reason: 'Zahtev je već rešen.' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([]);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[data-zahtev-greska]')!.textContent).toContain('Zahtev je već rešen.');
    expect(el.querySelector('[data-zahtevi-ulaza]')).toBeNull();
  });

  it('server promeni smenu zahteva dok čeka: isti red pokazuje svežu trenutnu smenu', async () => {
    const f = await napravi();
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(1)]);
    f.detectChanges();
    const red = () => (f.nativeElement as HTMLElement).querySelector('[data-zahtev="1"]')!;
    expect(red().textContent).toContain('sada smena 10:10');
    f.componentInstance.osvezi();
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(1, { trenutnaSmenaId: 8, trenutnaSmena: '13:00' })]);
    f.detectChanges();
    expect(red().textContent).toContain('sada smena 13:00');
  });

  it('409 posle „Pusti” sa nepoznatim tekstom servera („Ulaz u smenu je zatvoren.”) ide nastavniku doslovno', async () => {
    const f = await napravi();
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(1)]);
    f.detectChanges();
    (f.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-pusti]')!.click();
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi/1/pusti'))
      .flush({ reason: 'Ulaz u smenu je zatvoren.' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(r => r.url.endsWith('ispiti/zahtevi')).flush([zahtev(1)]);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('[data-zahtev-greska]')!.textContent).toContain('Ulaz u smenu je zatvoren.');
  });
});
