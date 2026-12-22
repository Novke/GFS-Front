import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IspitiStudenta } from '../../data-access/ispiti/ispiti-studenta.store';
import type { IspitStudenta } from '../../data-access/ispiti/ispiti-studenta.models';
import { IspitiKartica } from './ispiti-kartica.component';

const URL = 'api/public/nalog/ispiti';
const NAPOMENA = 'Ova prijava ne zamenjuje zvaničnu prijavu ispita na fakultetu.';

function ispit(p: Partial<IspitStudenta> = {}): IspitStudenta {
  return {
    id: 3, naziv: '1. kolokvijum', predmet: 'Uvod u primenu računara', datum: '2026-12-22', mesto: 'učionica 12', napomena: null,
    otkazan: false, testovi: [{ id: 1, naziv: 'Teorija' }, { id: 2, naziv: 'Zadaci' }], naSpisku: true, mojiTestovi: [1, 2],
    smena: null, prijava: null, napomenaPrijave: null, ...p,
  };
}

/** Kartica „Ispiti” na Početnoj (spec zakazivanja ispita, odeljak 4). */
describe('IspitiKartica', () => {
  let fixture: ComponentFixture<IspitiKartica>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;

  async function otvori(lista: IspitStudenta[]): Promise<void> {
    fixture = TestBed.createComponent(IspitiKartica);
    fixture.detectChanges();
    http.expectOne(URL).flush(lista);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } }],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    fixture?.destroy();
  });

  it('bez ispita ne crta ništa', async () => {
    await otvori([]);
    expect(el().querySelector('[data-ispiti-kartica]')).toBeNull();
  });

  it('spisak koji je kalendar već pročitao se ne čita drugi put', () => {
    TestBed.inject(IspitiStudenta).ucitaj();
    http.expectOne(URL).flush([ispit({ id: 1 })]);
    fixture = TestBed.createComponent(IspitiKartica);
    fixture.detectChanges();
    http.expectNone(URL);
    expect(el().querySelector('[data-ispit-studenta="1"]')).not.toBeNull();
  });

  it('najavljen bez datuma: „Datum uskoro”; posle objave njegova smena; otkazan stoji kao „Otkazan”', async () => {
    await otvori([ispit({ id: 1, datum: null }), ispit({ id: 2, smena: '10:10' }), ispit({ id: 4, otkazan: true })]);
    expect(el().querySelector('[data-ispit-studenta="1"]')!.textContent).toContain('Datum uskoro');
    expect(el().querySelector('[data-ispit-studenta="2"] [data-moja-smena]')!.textContent).toContain('Tvoja smena 10:10 · učionica 12');
    expect(el().querySelector('[data-ispit-studenta="2"]')!.textContent).toContain('Polažeš: Teorija, Zadaci');
    expect(el().querySelector('[data-ispit-studenta="4"] [data-otkazan]')!.textContent).toContain('Otkazan');
    expect(el().querySelector('[data-ispit-studenta="4"] [data-moja-smena]')).toBeNull();
  });

  it('prijava sa izborom testova (svi označeni), napomena uz prijavu', async () => {
    await otvori([ispit({ naSpisku: false, mojiTestovi: [], prijava: { otvorena: true, rok: '2026-12-20T20:00:00' }, napomenaPrijave: NAPOMENA })]);
    expect(el().querySelector('[data-rok]')!.textContent).toContain('Prijava do nedelja 20. 12. u 20:00');
    expect(el().querySelector('[data-napomena-prijave]')!.textContent).toContain(NAPOMENA);
    el().querySelector<HTMLButtonElement>('[data-prijavi-se]')!.click();
    fixture.detectChanges();
    expect(el().querySelectorAll('[data-test-prijave]').length).toBe(2);
    el().querySelector<HTMLInputElement>('[data-test-prijave="2"] input')!.click();
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('[data-posalji-prijavu]')!.click();
    const req = http.expectOne(`${URL}/3/prijava`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ testIds: [1] });
    req.flush(ispit({ naSpisku: true, mojiTestovi: [1], prijava: { otvorena: true, rok: null }, napomenaPrijave: NAPOMENA }));
    fixture.detectChanges();
    expect(el().textContent).toContain('Prijavljen si.');
    expect(el().querySelector('[data-izmeni-prijavu]')).not.toBeNull();
  });

  it('odjava uz potvrdu; 409 piše poruku servera i čita spisak iznova', async () => {
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(true) } as never);
    await otvori([ispit({ prijava: { otvorena: true, rok: null } })]);
    el().querySelector<HTMLButtonElement>('[data-odjavi-se]')!.click();
    http.expectOne(r => r.method === 'DELETE' && r.url === `${URL}/3/prijava`)
      .flush({ reason: 'Prijava je zatvorena.' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(URL).flush([ispit({ prijava: { otvorena: false, rok: null } })]);
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')!.textContent).toContain('Prijava je zatvorena.');
    expect(el().querySelector('[data-odjavi-se]')).toBeNull();
  });
});
