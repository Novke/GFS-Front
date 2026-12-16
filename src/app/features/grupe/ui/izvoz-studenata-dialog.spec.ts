import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GrupaStudentStat } from '../../../core/api/grupe.models';
import { IZVOZ_KLJUC } from '../data-access/izvoz-studenata';
import { IzvozStudenataCfg, IzvozStudenataDialog } from './izvoz-studenata-dialog';

function red(id: number, ime: string, indeks: string): GrupaStudentStat {
  return {
    student: { id, ime, prezime: 'Prezime', godina: 2025, indeks, brojTelefona: null, email: `${ime.toLowerCase()}@primer.rs`, datumRodjenja: null, opstina: null },
    prisutan: 1, predavanja: 2, domaciUradjeno: 0, domaciUkupno: 0, poslednjiTest: null,
  };
}

const REDOVI = [red(1, 'Ana', 'GD5'), red(2, 'Bojan', 'GD6'), red(3, 'Ceca', 'GD7'), red(4, 'Dule', 'GD8')];

describe('IzvozStudenataDialog', () => {
  let f: ComponentFixture<IzvozStudenataDialog>;
  const zatvori = vi.fn();

  function napravi(cfg: Partial<IzvozStudenataCfg> = {}): HTMLElement {
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { grupa: 'GD-2025', redovi: REDOVI, ukupno: 4, ...cfg } },
        { provide: MatDialogRef, useValue: { close: zatvori } },
      ],
    });
    f = TestBed.createComponent(IzvozStudenataDialog);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  async function osvezi(): Promise<void> {
    f.detectChanges();
    await f.whenStable();
    f.detectChanges();
  }

  const pregled = (el: HTMLElement) => el.querySelector('[data-pregled]')?.textContent ?? null;
  const klikni = (el: HTMLElement, sel: string) => el.querySelector<HTMLElement>(sel)!.click();
  const cekiraj = (el: HTMLElement, polje: string) => klikni(el, `[data-polje="${polje}"] input`);
  const format = (el: HTMLElement, fmt: string) => klikni(el, `[data-format="${fmt}"] input`);

  beforeEach(() => {
    zatvori.mockReset();
    localStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('podrazumevano: CSV sa imenom, prezimenom i indeksom, pregled prva tri reda', () => {
    const el = napravi();
    expect(el.querySelector('[data-uvod]')!.textContent).toContain('Izvozi se 4 studenta, redom kao u tabeli.');
    expect(pregled(el)).toBe('Ime;Prezime;Indeks\r\nAna;Prezime;GD5/2025\r\nBojan;Prezime;GD6/2025\r\nCeca;Prezime;GD7/2025');
  });

  it('pretraga sužava: napomena kaže koliko od ukupno', () => {
    const el = napravi({ redovi: REDOVI.slice(0, 1), ukupno: 4 });
    expect(el.querySelector('[data-uvod]')!.textContent).toContain('Izvozi se 1 student od 4');
  });

  it('polja, prečice i format menjaju pregled; izbor se pamti', async () => {
    const el = napravi();
    cekiraj(el, 'email');
    await osvezi();
    expect(pregled(el)!.split('\r\n')[0]).toBe('Ime;Prezime;Indeks;Email');

    klikni(el, '[data-precica="Samo ime"]');
    await osvezi();
    expect(pregled(el)!.split('\r\n')[0]).toBe('Ime;Prezime');

    format(el, 'json');
    await osvezi();
    expect(JSON.parse(pregled(el)!)[0]).toEqual({ ime: 'Ana', prezime: 'Prezime' });
    expect(el.querySelector('[data-razdvajac]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(IZVOZ_KLJUC)!)).toEqual({ format: 'json', razdvajac: ';', polja: ['ime', 'prezime'] });
  });

  it('bez polja nema pregleda i dugmad su isključena', async () => {
    const el = napravi();
    klikni(el, '[data-precica="Samo ime"]');
    await osvezi();
    cekiraj(el, 'ime');
    cekiraj(el, 'prezime');
    await osvezi();
    expect(el.querySelector('[data-bez-polja]')).not.toBeNull();
    expect(el.querySelector<HTMLButtonElement>('[data-kopiraj]')!.disabled).toBe(true);
    expect(el.querySelector<HTMLButtonElement>('[data-sacuvaj]')!.disabled).toBe(true);
  });

  it('Kopiraj u clipboard: ceo spisak (ne samo pregled), pa zatvara sa ishodom', async () => {
    const spy = vi.fn<(t: string) => Promise<void>>(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: spy }, configurable: true });
    const el = napravi();
    klikni(el, '[data-kopiraj]');
    await osvezi();
    expect(spy.mock.calls[0][0].split('\r\n')).toHaveLength(5);
    expect(spy.mock.calls[0][0]).toContain('Dule;Prezime;GD8/2025');
    expect(zatvori).toHaveBeenCalledWith({ nacin: 'kopirano', format: 'csv', broj: 4 });
  });

  it('neuspelo kopiranje ostavlja dijalog otvoren sa porukom', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('ne')) }, configurable: true });
    Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true });
    const el = napravi();
    klikni(el, '[data-kopiraj]');
    await vi.waitFor(() => {
      f.detectChanges();
      expect(el.querySelector('[data-greska]')).not.toBeNull();
    });
    expect(zatvori).not.toHaveBeenCalled();
    expect(el.querySelector('[data-greska]')!.textContent).toContain('Kopiranje nije uspelo');
  });

  it('Sačuvaj fajl: Blob sa BOM-om za CSV, ime fajla, link se klikne', async () => {
    const blobovi: Blob[] = [];
    const createObjectURL = vi.fn((b: Blob) => {
      blobovi.push(b);
      return 'blob:izvoz';
    });
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    let preuzeto: string | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      preuzeto = this.download;
    });
    const el = napravi();
    format(el, 'xml');
    await osvezi();
    klikni(el, '[data-sacuvaj]');
    expect(preuzeto).toMatch(/^studenti-GD-2025-\d{4}-\d{2}-\d{2}\.xml$/);
    expect(blobovi[0].type).toBe('application/xml;charset=utf-8');
    expect(await blobovi[0].text()).toMatch(/^<\?xml/);
    expect(zatvori).toHaveBeenCalledWith({ nacin: 'sacuvano', format: 'xml', broj: 4 });
    await new Promise(r => setTimeout(r, 0));
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:izvoz');

    blobovi.length = 0;
    format(el, 'csv');
    await osvezi();
    klikni(el, '[data-sacuvaj]');
    const bajtovi = new Uint8Array(await blobovi[0].arrayBuffer());
    expect([...bajtovi.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
});
