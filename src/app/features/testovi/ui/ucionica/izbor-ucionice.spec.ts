import { OverlayContainer } from '@angular/cdk/overlay';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UcionicaInfo } from '../../../../core/api/ucionice.models';
import { IzborUcionice, TrakaStarogRasporeda } from './izbor-ucionice';
import { UcioniceStanje } from './ucionice-stanje';

const GLAVNA: UcionicaInfo = { id: 1, naziv: 'Glavna učionica', redovi: 5, kolone: 3, glavna: true, racunara: 0 };
const NOVA: UcionicaInfo = { id: 2, naziv: 'Laboratorija', redovi: 4, kolone: 6, glavna: false, racunara: 3 };

let otvori: ReturnType<typeof vi.fn>;
let potvrda: boolean;

function pripremi(dodatno: unknown[] = []): void {
  potvrda = true;
  otvori = vi.fn(() => ({ afterClosed: () => of(potvrda) }));
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: MatDialog, useValue: { open: otvori } }, ...dodatno],
  });
  vi.spyOn(TestBed.inject(MatIconRegistry), 'getNamedSvgIcon')
    .mockReturnValue(of(document.createElementNS('http://www.w3.org/2000/svg', 'svg')));
}

describe('IzborUcionice', () => {
  let fixture: ComponentFixture<IzborUcionice>;
  const overlay = () => TestBed.inject(OverlayContainer).getContainerElement();

  beforeEach(async () => {
    pripremi();
    fixture = TestBed.createComponent(IzborUcionice);
    fixture.componentRef.setInput('ucionice', [GLAVNA, NOVA]);
    fixture.componentRef.setInput('izabrana', GLAVNA);
    await fixture.whenStable();
  });

  afterEach(() => fixture.destroy());

  const dugme = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-izbor-ucionice]')!;

  async function otvoriMeni(): Promise<void> {
    dugme().click();
    await fixture.whenStable();
  }

  it('dugme nosi naziv izabrane i otvara meni', async () => {
    expect(dugme().textContent!.replace(/\s+/gu, ' ').trim()).toBe('Učionica: Glavna učionica');
    expect(dugme().getAttribute('aria-haspopup')).toBe('menu');
    await otvoriMeni();
    expect(overlay().querySelector('[role="menu"]')).not.toBeNull();
  });

  it('meni: učionice kao menuitemradio sa veličinom, razdelnik, „Nova učionica…“ i veza na Učionice i računare', async () => {
    await otvoriMeni();
    const stavke = [...overlay().querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    expect(stavke.map(s => s.textContent!.replace(/\s+/gu, ' ').trim())).toEqual(['Glavna učionica 5 × 3', 'Laboratorija 4 × 6']);
    expect(stavke.map(s => s.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(stavke[0].querySelector('[data-mat-icon-name="check"]')).not.toBeNull();
    expect(stavke[1].querySelector('[data-mat-icon-name="check"]')).toBeNull();

    expect(overlay().querySelector('[role="separator"]')).not.toBeNull();
    expect(overlay().querySelector('[data-nova-ucionica]')!.textContent).toContain('Nova učionica…');
    const veza = overlay().querySelector<HTMLAnchorElement>('a[data-ucionice-veza]')!;
    expect(veza.getAttribute('href')).toBe('/podesavanja/ucionice');
    expect(veza.textContent).toContain('Učionice i računari');
    expect(veza.querySelector('[data-mat-icon-name="computer"]')).not.toBeNull();

    // redosled: učionice, razdelnik, nova, veza poslednja
    const sve = [...overlay().querySelectorAll('[role="menuitemradio"], [role="separator"], [data-nova-ucionica], [data-ucionice-veza]')];
    expect(sve.at(-1)).toBe(veza);
    expect(sve.at(-2)!.hasAttribute('data-nova-ucionica')).toBe(true);
  });

  it('izbor učionice i „Nova učionica…“ idu napolje', async () => {
    const izabrano = vi.fn();
    const nova = vi.fn();
    fixture.componentInstance.izaberi.subscribe(izabrano);
    fixture.componentInstance.nova.subscribe(nova);
    await otvoriMeni();
    overlay().querySelectorAll<HTMLElement>('[role="menuitemradio"]')[1].click();
    expect(izabrano).toHaveBeenCalledWith(2);

    await otvoriMeni();
    overlay().querySelector<HTMLElement>('[data-nova-ucionica]')!.click();
    expect(nova).toHaveBeenCalledTimes(1);
  });

  it('pre učitavanja spiska dugme ne otvara meni', async () => {
    fixture.componentRef.setInput('ucionice', []);
    fixture.componentRef.setInput('izabrana', null);
    await fixture.whenStable();
    expect(dugme().disabled).toBe(true);
    expect(dugme().textContent!.replace(/\s+/gu, ' ').trim()).toBe('Učionica: …');
  });
});

describe('TrakaStarogRasporeda', () => {
  let fixture: ComponentFixture<TrakaStarogRasporeda>;
  let http: HttpTestingController;
  let stanje: {
    ucionice: ReturnType<typeof signal<UcionicaInfo[]>>;
    ponudaVelicine: ReturnType<typeof signal<{ redovi: number; kolone: number } | null>>;
    izmeni: ReturnType<typeof vi.fn>;
    zatvoriPonudu: ReturnType<typeof vi.fn>;
    sveza: ReturnType<typeof vi.fn>;
  };

  async function napravi(ponuda: { redovi: number; kolone: number } | null): Promise<void> {
    stanje = {
      ucionice: signal([GLAVNA, NOVA]),
      ponudaVelicine: signal(ponuda),
      izmeni: vi.fn(() => of({ ...GLAVNA, ...ponuda })),
      zatvoriPonudu: vi.fn(() => stanje.ponudaVelicine.set(null)),
      sveza: vi.fn((id: number) => of(stanje.ucionice().find(u => u.id === id) ?? null)),
    };
    pripremi([{ provide: UcioniceStanje, useValue: stanje }]);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(TrakaStarogRasporeda);
    await fixture.whenStable();
  }

  afterEach(() => {
    http.verify();
    fixture.destroy();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const klik = async (sel: string) => {
    el().querySelector<HTMLButtonElement>(sel)!.click();
    await fixture.whenStable();
  };

  it('bez ponude se ne vidi', async () => {
    await napravi(null);
    expect(el().querySelector('[data-stari-raspored]')).toBeNull();
  });

  it('nudi staru veličinu glavne učionice; „Postavi“ menja učionicu i zatvara ponudu', async () => {
    await napravi({ redovi: 8, kolone: 4 });
    expect(el().querySelector('[data-stari-raspored]')!.textContent!.replace(/\s+/gu, ' ').trim()).toContain(
      'Ovaj pregledač je pamtio raspored 8 × 4 (klupa × računara u redu). Postavi „Glavna učionica“ na 8 × 4?');
    await klik('[data-stari-postavi]');
    expect(otvori).not.toHaveBeenCalled();
    expect(stanje.izmeni).toHaveBeenCalledWith(1, { naziv: 'Glavna učionica', redovi: 8, kolone: 4 });
    expect(stanje.zatvoriPonudu).toHaveBeenCalledTimes(1);
    expect(el().querySelector('[data-stari-raspored]')).toBeNull();
  });

  it('„Ne“ zatvara ponudu bez izmene', async () => {
    await napravi({ redovi: 8, kolone: 4 });
    await klik('[data-stari-ne]');
    expect(stanje.izmeni).not.toHaveBeenCalled();
    expect(stanje.zatvoriPonudu).toHaveBeenCalledTimes(1);
  });

  it('manja stara veličina traži potvrdu smanjenja; „Odustani“ ostavlja ponudu', async () => {
    await napravi({ redovi: 3, kolone: 2 });
    potvrda = false;
    await klik('[data-stari-postavi]');
    http.expectOne('api/ucionice/1/racunari').flush([]);
    await fixture.whenStable();
    expect(otvori).toHaveBeenCalledTimes(1);
    expect(stanje.izmeni).not.toHaveBeenCalled();
    expect(stanje.zatvoriPonudu).not.toHaveBeenCalled();

    potvrda = true;
    await klik('[data-stari-postavi]');
    http.expectOne('api/ucionice/1/racunari').flush([]);
    expect(stanje.izmeni).toHaveBeenCalledWith(1, { naziv: 'Glavna učionica', redovi: 3, kolone: 2 });
    expect(stanje.zatvoriPonudu).toHaveBeenCalledTimes(1);
  });

  /** drugi uređaj je promenio glavnu učionicu posle poslednjeg osvežavanja: `sveza` je vraća i stavlja u spisak, kao `UcioniceStanje` */
  function serverJe(glavna: UcionicaInfo): void {
    stanje.sveza.mockImplementation(() => {
      stanje.ucionice.set([glavna, NOVA]);
      return of(glavna);
    });
  }

  it('„Postavi“ prvo čita sveže stanje: naziv sa servera, smanjenje prema svežoj veličini traži potvrdu', async () => {
    await napravi({ redovi: 8, kolone: 4 });
    serverJe({ ...GLAVNA, naziv: 'Laboratorija A', redovi: 9 });
    potvrda = false;
    await klik('[data-stari-postavi]');
    expect(stanje.sveza).toHaveBeenCalledExactlyOnceWith(1);
    http.expectOne('api/ucionice/1/racunari').flush([]);
    await fixture.whenStable();
    expect(otvori).toHaveBeenCalledTimes(1);
    expect(stanje.izmeni).not.toHaveBeenCalled();
    expect(el().querySelector('[data-stari-raspored]')).not.toBeNull();

    potvrda = true;
    await klik('[data-stari-postavi]');
    http.expectOne('api/ucionice/1/racunari').flush([]);
    expect(stanje.izmeni).toHaveBeenCalledExactlyOnceWith(1, { naziv: 'Laboratorija A', redovi: 8, kolone: 4 });
    expect(stanje.zatvoriPonudu).toHaveBeenCalledTimes(1);
  });

  it('server već ima tu veličinu: bez potvrde i bez PUT-a, ponuda se zatvara', async () => {
    await napravi({ redovi: 8, kolone: 4 });
    serverJe({ ...GLAVNA, redovi: 8, kolone: 4 });
    await klik('[data-stari-postavi]');
    expect(otvori).not.toHaveBeenCalled();
    expect(stanje.izmeni).not.toHaveBeenCalled();
    expect(stanje.zatvoriPonudu).toHaveBeenCalledTimes(1);
  });

  it('sveže stanje ne stigne: bez PUT-a, ponuda ostaje', async () => {
    await napravi({ redovi: 8, kolone: 4 });
    stanje.sveza.mockReturnValue(throwError(() => ({ status: 503, reason: 'Sistemska greška.' })));
    await klik('[data-stari-postavi]');
    expect(stanje.izmeni).not.toHaveBeenCalled();
    expect(stanje.zatvoriPonudu).not.toHaveBeenCalled();
    expect(el().querySelector<HTMLButtonElement>('[data-stari-postavi]')!.disabled).toBe(false);
  });

  it('greška servera ostavlja ponudu', async () => {
    await napravi({ redovi: 8, kolone: 4 });
    stanje.izmeni.mockReturnValue(throwError(() => ({ status: 409, reason: 'Učionica se upravo menja; pokušaj ponovo.' })));
    await klik('[data-stari-postavi]');
    expect(stanje.zatvoriPonudu).not.toHaveBeenCalled();
    expect(el().querySelector('[data-stari-raspored]')).not.toBeNull();
  });
});
