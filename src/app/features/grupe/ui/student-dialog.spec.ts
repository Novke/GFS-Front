import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { StudentInfo } from '../../../core/api/grupe.models';
import { StudentDialog, StudentDialogCfg } from './student-dialog';

const student: StudentInfo = {
  id: 7,
  ime: 'Ana',
  vokativ: 'Ano',
  prezime: 'Anić',
  godina: 2025,
  indeks: 'GD12',
  brojTelefona: '064 111 222',
  email: 'ana@example.com',
  datumRodjenja: '2004-05-06',
  opstina: 'Subotica',
};

const grupe = [
  { id: 4, naziv: 'GD-2025', godinaUpisa: 2025, brojStudenata: 30 },
  { id: 5, naziv: 'AR-2025', godinaUpisa: 2025, brojStudenata: 20 },
  { id: 6, naziv: 'GD-2024', godinaUpisa: 2024, brojStudenata: 25 },
];

describe('StudentDialog', () => {
  let http: HttpTestingController;
  const zatvori = vi.fn();

  function napravi(cfg: StudentDialogCfg) {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: cfg },
        { provide: MatDialogRef, useValue: { close: zatvori } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(StudentDialog);
    f.detectChanges();
    return f;
  }

  beforeEach(() => zatvori.mockReset());
  afterEach(() => http.verify());

  it('premeštanje ne nudi trenutnu grupu i šalje pun zapis sa novom grupom', { timeout: 15_000 }, async () => {
    const f = napravi({ nacin: 'premesti', grupa: { id: 4, naziv: 'GD-2025', godinaUpisa: 2025 }, student });
    http.expectOne('api/predmeti').flush([]);
    http.expectOne('api/grupe').flush(grupe);
    f.detectChanges();
    await f.whenStable();

    const el = f.nativeElement as HTMLElement;
    (el.querySelector('[data-grupa] .mat-mdc-select-trigger') as HTMLElement).click();
    f.detectChanges();
    const opcije = [...document.querySelectorAll('mat-option')].map(o => o.textContent?.trim());
    expect(opcije).toEqual(['AR-2025', 'GD-2024']);
    expect(opcije).not.toContain('GD-2025');

    (document.querySelectorAll('mat-option')[0] as HTMLElement).click();
    f.detectChanges();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const req = http.expectOne('api/studenti/7');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      grupaId: 5,
      ime: 'Ana',
      vokativ: 'Ano',
      prezime: 'Anić',
      indeks: 'GD12',
      godina: 2025,
      email: 'ana@example.com',
      brojTelefona: '064 111 222',
      datumRodjenja: '2004-05-06',
      opstina: 'Subotica',
    });
    req.flush({ ...student, id: 7 });
    expect(zatvori).toHaveBeenCalledWith({ ...student, id: 7 });
  });

  it('dodavanje ide u grupu dijaloga sa godinom upisa grupe; greška servera ostaje u dijalogu', () => {
    const f = napravi({ nacin: 'dodaj', grupa: { id: 4, naziv: 'GD-2025', godinaUpisa: 2023 } });
    const el = f.nativeElement as HTMLElement;
    const upisi = (sel: string, v: string) => {
      const i = el.querySelector(sel) as HTMLInputElement;
      i.value = v;
      i.dispatchEvent(new Event('input'));
    };
    expect((el.querySelector('[data-godina]') as HTMLInputElement).value).toBe('2023');
    upisi('[data-ime]', ' Marko ');
    upisi('[data-prezime]', 'Ručni');
    upisi('[data-indeks]', 'GD99');
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const req = http.expectOne('api/studenti');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ grupaId: 4, ime: 'Marko', prezime: 'Ručni', indeks: 'GD99', godina: 2023, email: null });
    expect((req.request.body as { vokativ: string | null }).vokativ).toBeNull(); // prazno polje: bez vokativa
    req.flush({ reason: 'Student sa ovim indeksom već postoji.' }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(el.textContent).toContain('Student sa ovim indeksom već postoji.');
    expect(zatvori).not.toHaveBeenCalled();
  });

  it('dodavanje šalje vokativ očišćen od razmaka', () => {
    const f = napravi({ nacin: 'dodaj', grupa: { id: 4, naziv: 'GD-2025', godinaUpisa: 2023 } });
    const el = f.nativeElement as HTMLElement;
    const upisi = (sel: string, v: string) => {
      const i = el.querySelector(sel) as HTMLInputElement;
      i.value = v;
      i.dispatchEvent(new Event('input'));
    };
    upisi('[data-ime]', 'Ivan');
    upisi('[data-vokativ]', ' Ivane ');
    upisi('[data-prezime]', 'Ivić');
    upisi('[data-indeks]', 'GD98');
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    const req = http.expectOne('api/studenti');
    expect(req.request.body).toMatchObject({ ime: 'Ivan', vokativ: 'Ivane' });
    req.flush({ ...student, id: 8 });
  });
  describe('vokativ u izmeni', () => {
    const cfg = { nacin: 'izmena', grupa: { id: 4, naziv: 'GD-2025', godinaUpisa: 2025 } } as const;

    async function otvoriIzmenu(s: StudentInfo) {
      const f = napravi({ ...cfg, student: s });
      for (const r of http.match(() => true)) {
        r.flush(r.request.url.endsWith('grupe') ? grupe : []);
      }
      f.detectChanges();
      await f.whenStable();
      return f;
    }

    function posalji(el: HTMLElement) {
      (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
      return http.expectOne('api/studenti/7');
    }

    it('obrisan vokativ šalje prazan tekst, da ga server obriše', async () => {
      const f = await otvoriIzmenu(student);
      const el = f.nativeElement as HTMLElement;
      const polje = el.querySelector('[data-vokativ]') as HTMLInputElement;
      expect(polje.value).toBe('Ano');
      polje.value = '';
      polje.dispatchEvent(new Event('input'));
      const req = posalji(el);
      expect(req.request.method).toBe('PUT');
      expect((req.request.body as { vokativ?: string | null }).vokativ).toBe('');
      req.flush(student);
    });

    it('student bez polja vokativ (stariji server) i netaknuto polje: vokativ se ne šalje', async () => {
      const bez: StudentInfo = { ...student };
      delete bez.vokativ;
      const f = await otvoriIzmenu(bez);
      const req = posalji(f.nativeElement as HTMLElement);
      expect(JSON.stringify(req.request.body)).not.toContain('vokativ'); // undefined ne ide na mrežu
      req.flush(bez);
    });
  });
});
