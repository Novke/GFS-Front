import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PredmetInfo } from '../data-access/predmeti.models';
import { PredmetDialog } from './predmet-dialog';
import { SifraDialog } from './sifra-dialog';

/** Šifra predmeta na strani nastavnika (spec šifre predmeta 3.3): „Nov predmet“ i „Dodaj/Promeni šifru“. */
describe('šifra predmeta u dijalozima', () => {
  let http: HttpTestingController;
  const zatvori = vi.fn();

  function podesi(data: PredmetInfo | null = null): void {
    zatvori.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: zatvori } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  }

  afterEach(() => http.verify());

  const el = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const polje = (f: ComponentFixture<unknown>, ime: string) => el(f).querySelector<HTMLInputElement>(`[data-${ime}]`)!;
  function kucaj(f: ComponentFixture<unknown>, ime: string, v: string): void {
    const i = polje(f, ime);
    i.value = v;
    i.dispatchEvent(new Event('input'));
    f.detectChanges();
  }
  function sacuvaj(f: ComponentFixture<unknown>): void {
    el(f).querySelector<HTMLButtonElement>('[data-sacuvaj]')!.click();
    f.detectChanges();
  }
  const adresa = (f: ComponentFixture<unknown>) => el(f).querySelector('[data-adresa-studenta]')?.textContent?.trim();

  describe('Nov predmet', () => {
    beforeEach(() => podesi());

    it('šifra se predlaže iz naziva dok je nastavnik sam ne izmeni; adresa za studente ispod polja', () => {
      const f = TestBed.createComponent(PredmetDialog);
      f.detectChanges();
      kucaj(f, 'naziv', 'Uvod u primenu računara');
      expect(polje(f, 'sifra').value).toBe('UUPR');
      expect(adresa(f)).toMatch(/^Adresa za studente: .*\/student\/uupr$/u);
      // ručna izmena: predlog više ne menja polje
      kucaj(f, 'sifra', 'uvod');
      kucaj(f, 'naziv', 'Uvod u primenu računara 2');
      expect(polje(f, 'sifra').value).toBe('uvod');
      sacuvaj(f);
      const req = http.expectOne('api/predmeti');
      expect(req.request.body).toEqual({ naziv: 'Uvod u primenu računara 2', sifra: 'UVOD' });
      req.flush({ id: 9, naziv: 'Uvod u primenu računara 2', sifra: 'UVOD' });
      expect(zatvori).toHaveBeenCalledWith({ id: 9, naziv: 'Uvod u primenu računara 2', sifra: 'UVOD' });
    });

    it.each([
      ['', 'Šifra je obavezna.'],
      ['U', 'Šifra ima 2 do 6 znakova: slova A-Z i cifre, bar jedno slovo.'],
      ['12', 'Šifra ima 2 do 6 znakova: slova A-Z i cifre, bar jedno slovo.'],
      ['ČAS', 'Šifra ima 2 do 6 znakova: slova A-Z i cifre, bar jedno slovo.'],
      ['test', 'Šifra TEST je rezervisana.'],
    ])('neispravna šifra „%s“ se ne šalje, poruka ispod polja', (sifra, poruka) => {
      const f = TestBed.createComponent(PredmetDialog);
      f.detectChanges();
      kucaj(f, 'naziv', 'Statika');
      kucaj(f, 'sifra', sifra);
      sacuvaj(f);
      http.expectNone(() => true);
      expect(el(f).querySelector('[data-greska-sifre]')?.textContent?.trim()).toBe(poruka);
    });

    it('zauzeta šifra (409 servera) stoji ispod polja, ne u baneru', () => {
      const f = TestBed.createComponent(PredmetDialog);
      f.detectChanges();
      kucaj(f, 'naziv', 'Statika');
      sacuvaj(f);
      http.expectOne('api/predmeti').flush({ reason: 'Šifra STAT je zauzeta.' }, { status: 409, statusText: 'Conflict' });
      f.detectChanges();
      expect(el(f).querySelector('[data-greska-sifre]')?.textContent?.trim()).toBe('Šifra STAT je zauzeta.');
      expect(el(f).querySelector('app-form-error-banner')?.textContent).not.toContain('Šifra STAT');
      expect(zatvori).not.toHaveBeenCalled();
    });
  });

  describe('Dodaj / Promeni šifru', () => {
    it('predmet bez šifre: „Dodaj šifru“, predlog iz naziva, bez upozorenja; PATCH predmeti/{id}/sifra', () => {
      podesi({ id: 4, naziv: 'Digitalna kartografija', sifra: null });
      const f = TestBed.createComponent(SifraDialog);
      f.detectChanges();
      expect(el(f).querySelector('h2')?.textContent?.trim()).toBe('Dodaj šifru');
      expect(el(f).querySelector('[data-upozorenje-sifre]')).toBeNull();
      expect(polje(f, 'sifra').value).toBe('DK');
      sacuvaj(f);
      const req = http.expectOne('api/predmeti/4/sifra');
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ sifra: 'DK' });
      req.flush({ id: 4, naziv: 'Digitalna kartografija', sifra: 'DK' });
      expect(zatvori).toHaveBeenCalledWith({ id: 4, naziv: 'Digitalna kartografija', sifra: 'DK' });
    });

    it('predmet sa šifrom: „Promeni šifru“ sa upozorenjem o starim linkovima; greška servera ispod polja', () => {
      podesi({ id: 1, naziv: 'Uvod u primenu računara', sifra: 'UUPR' });
      const f = TestBed.createComponent(SifraDialog);
      f.detectChanges();
      expect(el(f).querySelector('h2')?.textContent?.trim()).toBe('Promeni šifru');
      expect(el(f).querySelector('[data-upozorenje-sifre]')?.textContent?.replace(/\s+/gu, ' ').trim()).toBe(
        'Linkovi sa starom šifrom (/student/uupr) prestaju da rade. Linkovi iz obaveštenja i mejlova rade i dalje.');
      expect(polje(f, 'sifra').value).toBe('UUPR');
      kucaj(f, 'sifra', ' upr ');
      expect(adresa(f)).toMatch(/\/student\/upr$/u);
      sacuvaj(f);
      const req = http.expectOne('api/predmeti/1/sifra');
      expect(req.request.body).toEqual({ sifra: 'UPR' });
      req.flush({ reason: 'Šifra UPR je zauzeta.' }, { status: 409, statusText: 'Conflict' });
      f.detectChanges();
      expect(el(f).querySelector('[data-greska-sifre]')?.textContent?.trim()).toBe('Šifra UPR je zauzeta.');
      expect(zatvori).not.toHaveBeenCalled();
    });

    it('druga greška servera ide u baner forme', () => {
      podesi({ id: 1, naziv: 'Uvod', sifra: 'UUPR' });
      const f = TestBed.createComponent(SifraDialog);
      f.detectChanges();
      sacuvaj(f);
      http.expectOne('api/predmeti/1/sifra').flush({ reason: 'Predmet nije pronađen.' }, { status: 404, statusText: 'Not Found' });
      f.detectChanges();
      expect(el(f).querySelector('app-form-error-banner')?.textContent).toContain('Predmet nije pronađen.');
      expect(el(f).querySelector('[data-greska-sifre]')).toBeNull();
    });
  });
});
