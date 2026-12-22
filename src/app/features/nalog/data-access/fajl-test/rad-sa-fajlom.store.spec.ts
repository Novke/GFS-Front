import { HttpErrorResponse, HttpEventType, HttpResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { PolaganjeStore } from '../polaganje.store';
import { FajlTestStudentaApi } from './fajl-test.api';
import { PORUKA_PREKID } from './fajl-test.pravila';
import { RadSaFajlomStore } from './rad-sa-fajlom.store';

function postavi() {
  const odgovori: Subject<unknown>[] = [];
  const api = { otpremi: vi.fn((testId: number, vrsta: string, sadrzaj: Blob) => { void [testId, vrsta, sadrzaj]; const s = new Subject<unknown>(); odgovori.push(s); return s; }), pocetni: vi.fn() };
  const polaganje = { polaganje: signal({ fajl: null }), primiFajl: vi.fn(), odbijenFajl: vi.fn(), osvezi: vi.fn() };
  TestBed.configureTestingModule({ providers: [RadSaFajlomStore, { provide: FajlTestStudentaApi, useValue: api }, { provide: PolaganjeStore, useValue: polaganje }] });
  return { store: TestBed.inject(RadSaFajlomStore), api, polaganje, odgovori };
}
const docx = (ime = 'rad.docx') => new File(['sadrzaj'], ime, { lastModified: 1000 });

describe('RadSaFajlomStore', () => {
  it('šalje, prati napredak i predaje primljeno stanje testu', async () => {
    const { store, api, polaganje, odgovori } = postavi();
    await store.otpremi(7, 'DOCX', docx(), 1000);
    expect(api.otpremi).toHaveBeenCalledTimes(1);
    odgovori[0].next({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
    expect(store.napredak()).toBe(50);
    const telo = { naziv: 'T' };
    odgovori[0].next(new HttpResponse({ body: telo }));
    expect(polaganje.primiFajl).toHaveBeenCalledWith(7, telo);
    expect(store.salje()).toBeNull();
  });

  it('prekid veze čuva sadržaj za „Pošalji ponovo“', async () => {
    const { store, api, odgovori } = postavi();
    await store.otpremi(7, 'DOCX', docx(), 1000);
    odgovori[0].error(new HttpErrorResponse({ status: 0 }));
    expect(store.greska()?.tekst).toBe(PORUKA_PREKID);
    store.ponovi(7);
    expect(api.otpremi).toHaveBeenCalledTimes(2);
    expect(api.otpremi.mock.calls[1][2]).toBe(api.otpremi.mock.calls[0][2]);
    expect(store.greska()).toBeNull();
  });

  it('odbijen fajl: tekst servera, bez ponovnog slanja istog', async () => {
    const { store, odgovori } = postavi();
    await store.otpremi(7, 'DOCX', docx(), 1000);
    odgovori[0].error(new HttpErrorResponse({ status: 409, error: { reason: 'Ovo nije fajl koji si ti preuzeo.' } }));
    expect(store.greska()?.tekst).toBe('Ovo nije fajl koji si ti preuzeo.');
    expect(store.neposlato()).toBeNull();
  });

  it('pogrešan tip ne ide na server; drugo otpremanje čeka prvo', async () => {
    const { store, api } = postavi();
    await store.otpremi(7, 'DOCX', docx('rad.doc'), 1000);
    expect(api.otpremi).not.toHaveBeenCalled();
    await store.otpremi(7, 'DOCX', docx(), 1000);
    await store.otpremi(7, 'DOCX', docx(), 1000);
    expect(api.otpremi).toHaveBeenCalledTimes(1);
  });
});
