import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DobrodoslicaPage } from './dobrodoslica.page';

const POZIV = 'api/public/nalog/poziv';
const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345';

/** Javna ruta `student/dobrodoslica#<token>`: otvaranje ne troši token, troši ga samo klik na dugme. */
describe('DobrodoslicaPage', () => {
  let fixture: ComponentFixture<DobrodoslicaPage>;
  let http: HttpTestingController;
  const ruta = { snapshot: { fragment: null as string | null } };
  let navigacija: ReturnType<typeof vi.spyOn>;

  const el = () => fixture.nativeElement as HTMLElement;
  const dugme = () => el().querySelector<HTMLButtonElement>('[data-udji]');

  async function otvori(fragment: string | null): Promise<void> {
    ruta.snapshot.fragment = fragment;
    fixture = TestBed.createComponent(DobrodoslicaPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ActivatedRoute, useValue: ruta }, provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    navigacija = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  });

  afterEach(() => http.verify());

  it('otvaranje ne šalje zahtev i briše token iz adrese', async () => {
    await otvori(TOKEN);
    http.expectNone(POZIV);
    expect(navigacija).toHaveBeenCalledWith([], expect.objectContaining({ replaceUrl: true, fragment: undefined }));
    expect(el().querySelector('h2')?.textContent).toContain('Dobrodošao/la u GFS');
    expect(el().textContent).toContain('Ovaj telefon ili računar će te pamtiti godinu dana.');
    expect(dugme()?.textContent?.trim()).toBe('Uđi u GFS');
  });

  it('klik šalje tačno token iz fragmenta, 204 vodi na Početnu', async () => {
    await otvori(TOKEN);
    dugme()!.click();
    fixture.detectChanges();
    expect(dugme()?.disabled).toBe(true);
    expect(dugme()?.textContent?.trim()).toBe('Ulazim…');
    const z = http.expectOne(POZIV);
    expect(z.request.method).toBe('POST');
    expect(z.request.body).toEqual({ token: TOKEN });
    z.flush(null, { status: 204, statusText: 'No Content' });
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/student/pocetna', { replaceUrl: true });
  });

  it('410 prikazuje poruku i prijavu kodom', async () => {
    await otvori(TOKEN);
    dugme()!.click();
    http.expectOne(POZIV).flush({ reason: 'Link je istekao ili je već iskorišćen.' }, { status: 410, statusText: 'Gone' });
    fixture.detectChanges();
    expect(el().querySelector('[data-istekao]')?.textContent).toContain('Ovaj link je istekao ili je već iskorišćen.');
    expect(el().querySelector<HTMLAnchorElement>('[data-kodom]')?.textContent?.trim()).toBe('Prijavi se kodom');
    expect(dugme()).toBeNull();
  });

  it('bez fragmenta ili sa pogrešnim oblikom odmah poruka, bez zahteva', async () => {
    await otvori(null);
    expect(el().querySelector('[data-istekao]')).not.toBeNull();
    http.expectNone(POZIV);
    await otvori('nesto-kratko');
    expect(el().querySelector('[data-istekao]')).not.toBeNull();
    http.expectNone(POZIV);
  });

  it('druga greška: razlog servera i ponovni pokušaj', async () => {
    await otvori(TOKEN);
    dugme()!.click();
    http.expectOne(POZIV).flush({ reason: 'Odjavi se kao nastavnik.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(el().querySelector('app-form-error-banner')?.textContent).toContain('Odjavi se kao nastavnik.');
    expect(dugme()?.disabled).toBe(false);
    dugme()!.click();
    http.expectOne(POZIV).flush(null, { status: 204, statusText: 'No Content' });
  });
});
