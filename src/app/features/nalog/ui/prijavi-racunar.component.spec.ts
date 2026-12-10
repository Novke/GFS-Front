import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VRSTA_UREDJAJA, VrstaUredjaja } from '../../../shared/util/vrsta-uredjaja';
import { PrelazNaRacunar } from '../data-access/prelaz-na-racunar';
import { PrijaviRacunar } from './prijavi-racunar.component';

/** `gfs.trif.rs/test` na produ: adresa strane `/test` iz `baseURI` testa, bez šeme. */
const ADRESA_TESTA = new URL('test', document.baseURI).href.replace(/^https?:\/\//u, '');

/**
 * Strana testa na 403 „Test se radi na računaru u učionici.” (T21, spec 5.5): na računaru dugme „Prijavi ovaj računar”
 * (`PrelazNaRacunar.pokreni`), na telefonu uputstvo za `/test` i skener QR-a sa računara.
 */
describe('PrijaviRacunar', () => {
  afterEach(() => TestBed.resetTestingModule());

  function napravi(vrsta: VrstaUredjaja) {
    const prelaz = { pokreni: vi.fn(), odjavi: vi.fn() };
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: VRSTA_UREDJAJA, useValue: vrsta }, { provide: PrelazNaRacunar, useValue: prelaz }],
    });
    const f = TestBed.createComponent(PrijaviRacunar);
    f.detectChanges();
    return { el: f.nativeElement as HTMLElement, prelaz };
  }

  it('računar: dugme „Prijavi ovaj računar” zove PrelazNaRacunar.pokreni, sitno o odjavi samo ovog pregledača', () => {
    const { el, prelaz } = napravi('racunar');
    const dugme = el.querySelector<HTMLButtonElement>('button[data-prijavi-ovaj-racunar]')!;
    expect(dugme.textContent?.trim()).toBe('Prijavi ovaj računar');
    expect(el.textContent).toContain('Odjavljuje se samo ovaj pregledač; telefon ostaje prijavljen.');
    expect(el.querySelector('app-skener-qr')).toBeNull();
    dugme.click();
    expect(prelaz.pokreni).toHaveBeenCalledTimes(1);
    expect(prelaz.odjavi).not.toHaveBeenCalled();
  });

  it('telefon: uputstvo sa adresom /test iz baseURI i skener u režimu računara, bez dugmeta za odjavu', () => {
    const { el, prelaz } = napravi('telefon');
    expect(el.querySelector('[data-prijavi-ovaj-racunar]')).toBeNull();
    const uputstvo = el.querySelector('[data-racunar-uputstvo]')!;
    expect(uputstvo.textContent?.replace(/\s+/gu, ' ').trim()).toBe(`Na računaru otvori ${ADRESA_TESTA} i skeniraj QR ovim telefonom.`);
    expect(uputstvo.querySelector('strong')?.textContent).toBe(ADRESA_TESTA);
    expect(ADRESA_TESTA.endsWith('/test')).toBe(true);
    const skener = el.querySelector('app-skener-qr');
    expect(skener?.getAttribute('rezim')).toBe('racunar');
    expect(skener?.querySelector('[data-skeniraj]')?.textContent?.trim()).toBe('Skeniraj QR sa računara');
    expect(prelaz.pokreni).not.toHaveBeenCalled();
  });
});
